import express from "express";
import crypto from "crypto";
import mongoose from "mongoose";
import Order from "../models/Orders.js";
import Product from "../models/Products.js";
import { protect, adminOnly, optionalAuth } from "../middleware/protect.js";
import { notifyOrderWithRetry } from "../services/telegram.service.js";
import { logger } from "../utils/logger.js";
import {
  checkStock,
  resolveConfirmIntent,
  validateItemQuantity,
} from "../utils/validation.js";
import { applyOrderStatus } from "../utils/orderStatus.js";
import {
  decrementOrderStock,
  restoreOrderStock,
} from "../services/stock.service.js";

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

// Cryptographically secure Order ID generator
const generateUniqueOrderId = async () => {
  for (let attempt = 0; attempt < 5; attempt++) {
    const randomHex = crypto.randomBytes(4).toString("hex").toUpperCase();
    const candidateId = `JT-${randomHex}`;
    const exists = await Order.findOne({ orderId: candidateId });
    if (!exists) {
      return candidateId;
    }
  }
  throw new Error("Failed to generate a unique order ID");
};

// Shared item verification used by both the quote endpoint and order creation
const verifyOrderItems = async (items) => {
  if (!items || !Array.isArray(items) || items.length === 0) {
    return {
      ok: false,
      message: "Order must contain at least one item",
    };
  }

  let verifiedSubtotal = 0;
  const verifiedItems = [];

  for (const item of items) {
    const productId = item.id || item._id;
    if (!productId || !mongoose.Types.ObjectId.isValid(productId)) {
      return {
        ok: false,
        message: `Invalid product ID: ${productId}`,
      };
    }

    const product = await Product.findById(productId);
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

    const stockCheck = checkStock(product.stock, qty);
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
      image: product.images?.[0] || item.image || "",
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

const hasRequiredCustomerFields = (customer) =>
  Boolean(
    customer &&
      customer.fullName?.trim() &&
      customer.email?.trim() &&
      customer.primaryPhone?.trim() &&
      customer.streetColony?.trim() &&
      customer.cityTown?.trim() &&
      customer.pincode?.trim() &&
      customer.state?.trim(),
  );

// GET orders (Protected: Admin gets all, customer gets only their own)
router.get("/", protect, async (req, res) => {
  try {
    const { page, limit, status } = req.query;

    if (req.user.isAdmin) {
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

    const customerQuery = {
      $or: [
        { user: req.userId },
        // Guest orders are linked by the checkout email. This intentionally
        // lets a later login with the same address see those orders; it is not
        // proof of email ownership, so treat order access as email-based.
        { "customer.email": req.user.email.toLowerCase() },
      ],
    };

    const customerQueryBuilder = Order.find(customerQuery).sort({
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

// POST place new order (creates an AWAITING_PAYMENT order at "Proceed to Pay")
router.post("/", optionalAuth, async (req, res) => {
  try {
    const {
      customer,
      items,
      totalAmount,
      paymentMethod,
      upiVpa,
      upiUtr,
      orderId: requestedOrderId,
    } = req.body;

    // Validate customer fields
    if (!hasRequiredCustomerFields(customer)) {
      return res.status(400).json({
        success: false,
        message: "Missing required customer address or contact details",
      });
    }

    const normalizedCustomer = normalizeCustomer(customer);

    // Server-side verification of items and prices against MongoDB
    const verification = await verifyOrderItems(items);
    if (!verification.ok) {
      return res
        .status(verification.status || 400)
        .json({ success: false, message: verification.message });
    }
    const { verifiedItems, verifiedSubtotal } = verification;

    // Authoritative server-side shipping fee and total calculation
    const calculatedShipping = calculateShippingFee(normalizedCustomer.state);
    const calculatedTotal = verifiedSubtotal + calculatedShipping;

    // Prevent client price tampering
    if (totalAmount && Math.abs(Number(totalAmount) - calculatedTotal) > 1) {
      return res.status(400).json({
        success: false,
        message: `Total amount mismatch: submitted ₹${totalAmount}, expected ₹${calculatedTotal}`,
      });
    }

    const cleanUtr = upiUtr ? String(upiUtr).trim() : "";
    if (cleanUtr && !/^\d{12}$/.test(cleanUtr)) {
      return res.status(400).json({
        success: false,
        message: "UPI UTR must be exactly 12 digits",
      });
    }

    if (cleanUtr) {
      const existingUtr = await Order.findOne({ upiUtr: cleanUtr });
      if (existingUtr) {
        return res.status(400).json({
          success: false,
          message: "This UTR has already been used for another order.",
        });
      }
    }

    // New checkout flow creates an unpaid order first (empty UTR); a UTR sent
    // with a legacy create request still moves straight to verification.
    const initialPaymentStatus = cleanUtr ? "PENDING_VERIFICATION" : "AWAITING_PAYMENT";

    // Order ID handling: reuse the client-requested ID for an in-progress order
    let finalOrderId;
    if (requestedOrderId && /^JT-[A-Z0-9]{4,12}$/i.test(requestedOrderId)) {
      finalOrderId = requestedOrderId.toUpperCase();
      const existing = await Order.findOne({ orderId: finalOrderId });

      if (existing) {
        const sameOwner =
          (req.userId && existing.user && existing.user.equals(req.userId)) ||
          existing.customer.email === normalizedCustomer.email;

        if (!sameOwner) {
          return res.status(409).json({
            success: false,
            message: "This order ID is already in use. Please try again.",
          });
        }

        if (existing.paymentStatus !== "AWAITING_PAYMENT") {
          return res.status(409).json({
            success: false,
            message: "This order has already been submitted for verification.",
          });
        }

        // Update the in-progress order instead of duplicating it
        existing.customer = normalizedCustomer;
        existing.items = verifiedItems;
        existing.subtotal = verifiedSubtotal;
        existing.shippingFee = calculatedShipping;
        existing.totalAmount = calculatedTotal;
        existing.paymentMethod = paymentMethod || "UPI";
        if (upiVpa) existing.upiVpa = upiVpa;
        if (cleanUtr) {
          existing.upiUtr = cleanUtr;
          existing.paymentStatus = "PENDING_VERIFICATION";
        }
        if (req.userId && !existing.user) existing.user = req.userId;

        const updatedOrder = await existing.save();
        return res.status(200).json({
          success: true,
          message: "Order updated. Please complete payment.",
          order: updatedOrder,
        });
      }
    }
    if (!finalOrderId) {
      finalOrderId = await generateUniqueOrderId();
    }

    const newOrder = new Order({
      orderId: finalOrderId,
      user: req.userId || null,
      customer: normalizedCustomer,
      items: verifiedItems,
      subtotal: verifiedSubtotal,
      shippingFee: calculatedShipping,
      totalAmount: calculatedTotal,
      paymentMethod: paymentMethod || "UPI",
      upiVpa: upiVpa || "",
      upiUtr: cleanUtr || undefined,
      paymentStatus: initialPaymentStatus,
    });

    const savedOrder = await newOrder.save();

    // Telegram alerts are dispatched on UTR confirmation, not on order creation
    return res.status(201).json({
      success: true,
      message: "Order created. Please complete payment.",
      order: savedOrder,
    });
  } catch (error) {
    logger.error("Order creation error", { error: error.message });
    if (error.code === 11000 && error.keyPattern?.upiUtr) {
      return res.status(400).json({
        success: false,
        message: "This UTR has already been used for another order.",
      });
    }
    if (error.code === 11000 && error.keyPattern?.orderId) {
      return res.status(409).json({
        success: false,
        message: "This order ID is already in use. Please try again.",
      });
    }
    return res.status(500).json({
      success: false,
      message: "Failed to place order",
    });
  }
});

// PATCH confirm UPI payment for an order (owner only)
router.patch("/:id/confirm", protect, async (req, res) => {
  try {
    const { id } = req.params;
    const { upiUtr } = req.body;

    const cleanUtr = upiUtr ? String(upiUtr).trim() : "";
    if (!/^\d{12}$/.test(cleanUtr)) {
      return res.status(400).json({
        success: false,
        message: "UPI UTR must be exactly 12 digits",
      });
    }

    const isObjectId = mongoose.Types.ObjectId.isValid(id);
    const order = await Order.findOne(
      isObjectId ? { $or: [{ _id: id }, { orderId: id }] } : { orderId: id },
    );

    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    const ownerById = Boolean(
      req.userId && order.user && order.user.equals(req.userId),
    );
    const ownerByEmail =
      order.customer?.email?.toLowerCase() === req.user?.email?.toLowerCase();

    if (!ownerById && !ownerByEmail) {
      return res.status(403).json({
        success: false,
        message: "Not authorized to confirm this order",
      });
    }

    // Idempotency: same UTR is a no-op, a different UTR is a conflict
    const intent = resolveConfirmIntent(
      order.upiUtr,
      cleanUtr,
      order.paymentStatus,
    );

    if (intent.action === "noop") {
      return res.status(200).json({
        success: true,
        message: "Payment already submitted. Verification in progress.",
        order,
      });
    }

    if (intent.action === "conflict") {
      return res.status(409).json({
        success: false,
        message: "A different UTR is already recorded for this order.",
      });
    }

    if (intent.action === "invalid") {
      return res.status(409).json({
        success: false,
        message: "This order is not awaiting payment confirmation.",
      });
    }

    const existingUtr = await Order.findOne({
      upiUtr: cleanUtr,
      _id: { $ne: order._id },
    });
    if (existingUtr) {
      return res.status(409).json({
        success: false,
        message: "This UTR has already been used for another order.",
      });
    }

    const wasAwaitingPayment = order.paymentStatus === "AWAITING_PAYMENT";
    order.upiUtr = cleanUtr;
    let decrementedItems = [];

    if (wasAwaitingPayment) {
      // Reserve inventory only at the moment the UTR is submitted. Quote and
      // order creation merely check availability.
      const stockResult = await decrementOrderStock(order.items);
      if (!stockResult.ok) {
        return res.status(stockResult.status || 409).json({
          success: false,
          message: stockResult.message,
        });
      }
      decrementedItems = stockResult.decremented;

      const historyResult = await applyOrderStatus(
        order,
        "PENDING_VERIFICATION",
        { by: "CUSTOMER", allowAwaitingConfirm: true },
      );

      if (!historyResult.ok) {
        if (decrementedItems.length > 0) {
          await restoreOrderStock(decrementedItems);
        }
        return res.status(historyResult.status || 409).json({
          success: false,
          message: historyResult.message,
        });
      }
    }

    try {
      await order.save();
    } catch (saveError) {
      if (decrementedItems.length > 0) {
        await restoreOrderStock(decrementedItems);
      }
      throw saveError;
    }

    // Notify admins only when the order actually enters the verification queue.
    // The retry runs in the background so the confirm response is not blocked.
    if (wasAwaitingPayment) {
      notifyOrderWithRetry(order._id).catch((err) =>
        logger.error("Async Telegram order notification error", {
          error: err.message,
        }),
      );
    }

    return res.status(200).json({
      success: true,
      message: "Payment UTR submitted. Verification in progress.",
      order,
    });
  } catch (error) {
    logger.error("Confirm order error", { error: error.message });
    if (error.code === 11000 && error.keyPattern?.upiUtr) {
      return res.status(409).json({
        success: false,
        message: "This UTR has already been used for another order.",
      });
    }
    return res.status(500).json({ success: false, message: "Failed to confirm order" });
  }
});

// PATCH update order status (Admin only)
router.patch("/:id/status", protect, adminOnly, async (req, res) => {
  try {
    const { status, verifiedBy, note, reason } = req.body;
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "Invalid order ID format" });
    }

    const order = await Order.findById(id);
    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    const result = await applyOrderStatus(order, status, {
      by: req.user?.email || verifiedBy || "WEB_ADMIN",
      note: note || reason || "",
    });

    if (!result.ok) {
      return res
        .status(result.status || 409)
        .json({ success: false, message: result.message });
    }

    await order.save();

    return res.status(200).json({
      success: true,
      message: `Order status updated to ${status}`,
      order,
    });
  } catch (error) {
    logger.error("Update order status error", { error: error.message });
    return res.status(500).json({ success: false, message: "Failed to update status" });
  }
});

export default router;
