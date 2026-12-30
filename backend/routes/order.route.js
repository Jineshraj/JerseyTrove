import express from "express";
import crypto from "crypto";
import mongoose from "mongoose";
import Order from "../models/Orders.js";
import Product from "../models/Products.js";
import { protect, adminOnly } from "../middleware/protect.js";
import { notifyOrderWithRetry } from "../services/telegram.service.js";
import { logger } from "../utils/logger.js";
import {
  checkStock,
  resolveConfirmIntent,
  validateItemQuantity,
} from "../utils/validation.js";
import { applyOrderStatus } from "../utils/orderStatus.js";
import { decrementOrderStock } from "../services/stock.service.js";
import { expireReservation, HOLD_MS, updateOrderStatus } from "../services/reservation.service.js";

const router = express.Router();

// Authoritative server-side shipping calculator
export const calculateShippingFee = (state) => {
  switch (state) {
    case "Kerala":
      return 50;
    case "Tamil Nadu":
      return 60;
    case "Karnataka":
    case "Andhra Pradesh":
    case "Telangana":
      return 70;
    default:
      return 80;
  }
};

// Shared item verification used by both the quote endpoint and order creation
const verifyOrderItems = async (items, session = null) => {
  if (!items || !Array.isArray(items) || items.length === 0 || items.length > 50) {
    return {
      ok: false,
      message: "Order must contain between 1 and 50 items",
    };
  }

  let verifiedSubtotal = 0;
  const verifiedItems = [];
  const requested = new Map();

  for (const item of items) {
    const productId = item?.id || item?._id;
    if (!productId || !mongoose.isObjectIdOrHexString(productId)) {
      return {
        ok: false,
        message: `Invalid product ID: ${productId}`,
      };
    }

    const product = await Product.findById(productId).session(session);
    if (!product) {
      return {
        ok: false,
        message: `Product not found: ${item.name || productId}`,
      };
    }

    const qtyCheck = validateItemQuantity(item.qty);
    if (!qtyCheck.ok) {
      return {
        ok: false,
        status: 400,
        message: `${qtyCheck.message} for item ${product.name}`,
      };
    }
    const qty = qtyCheck.qty;

    const key = String(product._id);
    const quantity = (requested.get(key) || 0) + qty;
    requested.set(key, quantity);
    const stockCheck = checkStock(product.stock, quantity);
    if (!stockCheck.ok) {
      return {
        ok: false,
        status: 409,
        message: `${stockCheck.message} for ${product.name}`,
      };
    }

    const selectedSize = String(item.size || "M").trim();
    if (
      Array.isArray(product.sizes) &&
      product.sizes.length > 0 &&
      !product.sizes.includes(selectedSize)
    ) {
      return {
        ok: false,
        message: `Invalid size '${selectedSize}' for product ${product.name}. Available: ${product.sizes.join(", ")}`,
      };
    }

    const serverPrice = product.price;
    verifiedSubtotal += serverPrice * qty;

    verifiedItems.push({
      id: String(product._id),
      name: product.name,
      price: serverPrice,
      qty,
      size: selectedSize,
      image: product.images?.[0] || "",
    });
  }

  return { ok: true, verifiedItems, verifiedSubtotal };
};

const normalizeCustomer = (customer) => ({
  fullName: customer.fullName.trim(),
  email: customer.email.trim().toLowerCase(),
  primaryPhone: customer.primaryPhone.trim(),
  altPhone: customer.altPhone?.trim() || "",
  flatBuilding: customer.flatBuilding?.trim() || "N/A",
  streetColony: customer.streetColony.trim(),
  cityTown: customer.cityTown.trim(),
  pincode: customer.pincode.trim(),
  state: customer.state.trim(),
});

const hasRequiredCustomerFields = (customer) => {
  const required = ["fullName", "email", "primaryPhone", "streetColony", "cityTown", "pincode", "state"];
  if (!customer || !required.every((field) =>
    typeof customer[field] === "string" && customer[field].trim() && customer[field].length <= 300
  )) return false;
  return ["altPhone", "flatBuilding"].every((field) => customer[field] == null ||
    (typeof customer[field] === "string" && customer[field].length <= 300)) &&
    /^\S+@\S+\.\S+$/.test(customer.email.trim()) &&
    /^[6-9]\d{9}$/.test(customer.primaryPhone.trim()) &&
    /^\d{6}$/.test(customer.pincode.trim());
};

// GET orders (Protected: Admin gets all, customer gets only their own)
router.get("/", protect, async (req, res) => {
  try {
    const { page, limit, status } = req.query;

    if (req.user.isAdmin && req.query.mine !== "true") {
      // Admin: View all orders with pagination
      const query = {};
      if (status) {
        query.paymentStatus = status;
      }

      const pageNum = parseInt(page, 10) > 0 ? parseInt(page, 10) : 1;
      const limitNum = parseInt(limit, 10) > 0 ? Math.min(parseInt(limit, 10), 100) : 0;

      const queryBuilder = Order.find(query).sort({ createdAt: -1 });

      if (limitNum > 0) {
        const totalCount = await Order.countDocuments(query);
        const orders = await queryBuilder.skip((pageNum - 1) * limitNum).limit(limitNum);
        return res.status(200).json({
          success: true,
          orders,
          total: totalCount,
          page: pageNum,
          totalPages: Math.ceil(totalCount / limitNum),
        });
      }

      const orders = await queryBuilder;
      return res.status(200).json({
        success: true,
        orders,
        count: orders.length,
      });
    }

    // Regular Customer: view only their own orders (paginated)
    const pageNum = parseInt(page, 10) > 0 ? parseInt(page, 10) : 1;
    const limitNum =
      parseInt(limit, 10) > 0 ? Math.min(parseInt(limit, 10), 100) : 0;

    const customerQuery = { user: req.userId };

    const customerQueryBuilder = Order.find(customerQuery).select("-notes -verifiedBy -statusHistory -reservedItems").sort({
      createdAt: -1,
    });

    if (limitNum > 0) {
      const totalCount = await Order.countDocuments(customerQuery);
      const userOrders = await customerQueryBuilder
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum);

      return res.status(200).json({
        success: true,
        orders: userOrders,
        total: totalCount,
        page: pageNum,
        totalPages: Math.ceil(totalCount / limitNum),
      });
    }

    const userOrders = await customerQueryBuilder;

    return res.status(200).json({
      success: true,
      orders: userOrders,
    });
  } catch (error) {
    logger.error("Fetch orders error", { error: error.message });
    return res.status(500).json({ success: false, message: "Failed to fetch orders" });
  }
});

// POST quote order totals (display only; order creation re-verifies everything)
router.post("/quote", protect, async (req, res) => {
  try {
    const { items, state } = req.body;

    const verification = await verifyOrderItems(items);
    if (!verification.ok) {
      return res
        .status(verification.status || 400)
        .json({ success: false, message: verification.message });
    }

    const shippingFee = calculateShippingFee(state);
    const totalAmount = verification.verifiedSubtotal + shippingFee;

    return res.status(200).json({
      success: true,
      subtotal: verification.verifiedSubtotal,
      shippingFee,
      totalAmount,
    });
  } catch (error) {
    logger.error("Order quote error", { error: error.message });
    return res.status(500).json({ success: false, message: "Failed to calculate order quote" });
  }
});

class CheckoutError extends Error {
  constructor(message, status = 409) {
    super(message);
    this.status = status;
  }
}

const checkoutFailure = (res, error) => {
  if (error instanceof CheckoutError) {
    return res.status(error.status).json({ success: false, message: error.message });
  }
  if (error.code === 11000) {
    const message = error.keyPattern?.upiUtr
      ? "This UTR has already been submitted. Check My Orders before retrying."
      : "A checkout already exists. Open My Orders to resume it.";
    return res.status(409).json({ success: false, message });
  }
  logger.error("Checkout transaction failed", { error: error.message });
  return res.status(500).json({ success: false, message: "Check My Orders before retrying." });
};

const lineKey = (item) => [String(item.id || item._id), item.size || "M", Number(item.qty)];

// The order and its hold are immutable. Retrying a lost response never changes
// a QR that may already have been scanned in another tab.
router.post("/", protect, async (req, res) => {
  try {
    const { customer, items, totalAmount, upiUtr, orderId } = req.body;
    if (upiUtr != null) {
      throw new CheckoutError("Submit the UTR through payment confirmation only.", 400);
    }
    if (!hasRequiredCustomerFields(customer) || !Array.isArray(items) ||
        items.length < 1 || items.length > 50 || items.some((item) => !item) || !Number.isFinite(totalAmount)) {
      throw new CheckoutError("Check your address, items and total.", 400);
    }
    const address = normalizeCustomer(customer);
    const ref = orderId || "JT-" + crypto.randomBytes(6).toString("hex").toUpperCase();
    if (typeof ref !== "string" || !/^JT-[A-Z0-9]{4,12}$/.test(ref)) {
      throw new CheckoutError("Invalid order ID.", 400);
    }
    const result = await mongoose.connection.transaction(async (session) => {
      const active = await Order.findOne({ user: req.userId, activeHold: true }).session(session);
      if (active && !(await expireReservation(active, session))) {
        if (active.orderId === ref && active.totalAmount === totalAmount &&
            Object.entries(address).every(([key, value]) => active.customer[key] === value) &&
            JSON.stringify(active.items.map(lineKey)) === JSON.stringify(items.map(lineKey))) {
          return { order: active, created: false };
        }
        throw new CheckoutError("You have a reserved order. Resume it in My Orders or wait for its hold to expire.");
      }
      const verification = await verifyOrderItems(items, session);
      if (!verification.ok) {
        throw new CheckoutError(verification.message, verification.status || 400);
      }
      const { verifiedItems, verifiedSubtotal } = verification;
      const shippingFee = calculateShippingFee(address.state);
      if (totalAmount !== verifiedSubtotal + shippingFee) {
        throw new CheckoutError("Your total has changed. Refresh checkout before paying.");
      }
      const stock = await decrementOrderStock(verifiedItems, { session });
      if (!stock.ok) throw new CheckoutError(stock.message);

      const order = new Order({
        orderId: ref, user: req.userId, customer: address, items: verifiedItems,
        subtotal: verifiedSubtotal, shippingFee, totalAmount,
        activeHold: true, reservedItems: stock.decremented,
        reservationExpiresAt: new Date(Date.now() + HOLD_MS),
        statusHistory: [{ status: "AWAITING_PAYMENT", by: "CUSTOMER" }],
      });
      await order.save({ session });
      return { order, created: true };
    });
    return res.status(result.created ? 201 : 200).json({ success: true, order: result.order });
  } catch (error) {
    return checkoutFailure(res, error);
  }
});

router.patch("/:id/confirm", protect, async (req, res) => {
  try {
    const { id } = req.params;
    const utr = typeof req.body?.upiUtr === "string" ? req.body.upiUtr.trim() : "";
    if (!/^\d{12}$/.test(utr)) {
      throw new CheckoutError("UPI UTR must be exactly 12 digits", 400);
    }
    const result = await mongoose.connection.transaction(async (session) => {
      const key = mongoose.isObjectIdOrHexString(id) ? { _id: id } : { orderId: id };
      const order = await Order.findOne({ ...key, user: req.userId }).session(session);
      if (!order) throw new CheckoutError("Order not found", 404);

      const intent = resolveConfirmIntent(order.upiUtr, utr, order.paymentStatus);
      if (intent.action === "noop") return { order, notify: false };
      if (intent.action === "conflict") throw new CheckoutError("A different UTR is already recorded.");
      if (order.paymentStatus !== "AWAITING_PAYMENT" || !order.activeHold ||
          await expireReservation(order, session)) {
        return { expired: true };
      }
      order.upiUtr = utr;
      order.activeHold = false;
      const change = await applyOrderStatus(order, "PENDING_VERIFICATION", {
        by: "CUSTOMER", allowAwaitingConfirm: true, session,
      });
      if (!change.ok) throw new CheckoutError(change.message);
      await order.save({ session });
      return { order, notify: true };
    });

    if (result.expired) {
      throw new CheckoutError("Reservation expired. If you paid, contact support with your order ID and UTR. Do not pay again.");
    }
    if (result.notify) {
      notifyOrderWithRetry(result.order._id).catch((err) =>
        logger.error("Telegram notification failed", { error: err.message }));
    }
    return res.json({ success: true, order: {
      _id: result.order._id, orderId: result.order.orderId, paymentStatus: result.order.paymentStatus,
    } });
  } catch (error) {
    return checkoutFailure(res, error);
  }
});

router.patch("/:id/status", protect, adminOnly, async (req, res) => {
  try {
    const { status, note, reason } = req.body;
    const { id } = req.params;
    if (!mongoose.isObjectIdOrHexString(id)) {
      throw new CheckoutError("Invalid order ID format", 400);
    }
    const result = await updateOrderStatus({ _id: id }, status, {
      by: req.user.email, note: note || reason || "",
    });
    if (!result.ok) throw new CheckoutError(result.message, result.status);
    return res.json({ success: true, order: result.order });
  } catch (error) {
    return checkoutFailure(res, error);
  }
});

export default router;
