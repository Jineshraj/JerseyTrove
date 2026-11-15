import express from "express";
import crypto from "crypto";
import mongoose from "mongoose";
import Order from "../models/Orders.js";
import Product from "../models/Products.js";
import { protect, adminOnly, optionalAuth } from "../middleware/protect.js";
import { sendTelegramOrderNotification } from "../services/telegram.service.js";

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

    // Regular Customer: view only their own orders
    const userOrders = await Order.find({
      $or: [
        { user: req.userId },
        { "customer.email": req.user.email.toLowerCase() },
      ],
    }).sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      orders: userOrders,
    });
  } catch (error) {
    console.error("Fetch orders error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to fetch orders" });
  }
});

// POST place new order (Validates prices, quantities, and totals server-side)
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
    if (
      !customer ||
      !customer.fullName?.trim() ||
      !customer.email?.trim() ||
      !customer.primaryPhone?.trim() ||
      !customer.streetColony?.trim() ||
      !customer.cityTown?.trim() ||
      !customer.pincode?.trim() ||
      !customer.state?.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Missing required customer address or contact details",
      });
    }

    // Default flatBuilding if empty string
    const flatBuilding = customer.flatBuilding?.trim() || "N/A";

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Order must contain at least one item",
      });
    }

    // Server-side verification of items and prices against MongoDB
    let verifiedSubtotal = 0;
    const verifiedItems = [];

    for (const item of items) {
      const productId = item.id || item._id;
      if (!productId || !mongoose.Types.ObjectId.isValid(productId)) {
        return res.status(400).json({
          success: false,
          message: `Invalid product ID: ${productId}`,
        });
      }

      const product = await Product.findById(productId);
      if (!product) {
        return res.status(400).json({
          success: false,
          message: `Product not found: ${item.name || productId}`,
        });
      }

      const qty = parseInt(item.qty, 10);
      if (isNaN(qty) || qty < 1) {
        return res.status(400).json({
          success: false,
          message: `Invalid quantity for item ${product.name}`,
        });
      }

      const selectedSize = String(item.size || "M").trim();
      if (Array.isArray(product.sizes) && product.sizes.length > 0 && !product.sizes.includes(selectedSize)) {
        return res.status(400).json({
          success: false,
          message: `Invalid size '${selectedSize}' for product ${product.name}. Available: ${product.sizes.join(", ")}`,
        });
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

    // Authoritative server-side shipping fee and total calculation
    const calculatedShipping = calculateShippingFee(customer.state);
    const calculatedTotal = verifiedSubtotal + calculatedShipping;

    // Prevent client price tampering
    if (totalAmount && Math.abs(Number(totalAmount) - calculatedTotal) > 1) {
      return res.status(400).json({
        success: false,
        message: `Total amount mismatch: submitted ₹${totalAmount}, expected ₹${calculatedTotal}`,
      });
    }

    // Order ID: Use requested ID if valid and not taken, otherwise generate new one
    let finalOrderId;
    if (requestedOrderId && /^JT-[A-Z0-9]{4,12}$/i.test(requestedOrderId)) {
      const existing = await Order.findOne({ orderId: requestedOrderId.toUpperCase() });
      if (!existing) {
        finalOrderId = requestedOrderId.toUpperCase();
      }
    }
    if (!finalOrderId) {
      finalOrderId = await generateUniqueOrderId();
    }

    const newOrder = new Order({
      orderId: finalOrderId,
      user: req.userId || null,
      customer: {
        fullName: customer.fullName.trim(),
        email: customer.email.trim().toLowerCase(),
        primaryPhone: customer.primaryPhone.trim(),
        altPhone: customer.altPhone?.trim() || "",
        flatBuilding,
        streetColony: customer.streetColony.trim(),
        cityTown: customer.cityTown.trim(),
        pincode: customer.pincode.trim(),
        state: customer.state.trim(),
      },
      items: verifiedItems,
      subtotal: verifiedSubtotal,
      shippingFee: calculatedShipping,
      totalAmount: calculatedTotal,
      paymentMethod: paymentMethod || "UPI",
      upiVpa: upiVpa || "",
      upiUtr: upiUtr ? String(upiUtr).trim() : "",
      paymentStatus: "PENDING_VERIFICATION",
    });

    const savedOrder = await newOrder.save();

    // Dispatch real-time notification to Telegram Admin Bot asynchronously
    sendTelegramOrderNotification(savedOrder).catch((err) =>
      console.error("Async Telegram order notification error:", err.message)
    );

    return res.status(201).json({
      success: true,
      message: "Order placed successfully! Verification in progress.",
      order: savedOrder,
    });
  } catch (error) {
    console.error("Order creation error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Failed to place order",
    });
  }
});

// PATCH update order status (Admin only)
router.patch("/:id/status", protect, adminOnly, async (req, res) => {
  try {
    const { status, verifiedBy } = req.body;
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "Invalid order ID format" });
    }

    const allowedStatuses = ["PENDING_VERIFICATION", "CONFIRMED", "REJECTED", "SHIPPED", "DELIVERED"];
    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid status value" });
    }

    const order = await Order.findById(id);
    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    order.paymentStatus = status;
    if (verifiedBy) {
      order.verifiedBy = verifiedBy;
    }
    await order.save();

    return res.status(200).json({
      success: true,
      message: `Order status updated to ${status}`,
      order,
    });
  } catch (error) {
    console.error("Update order status error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to update status" });
  }
});

export default router;
