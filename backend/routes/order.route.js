import express from "express";
import Order from "../models/Orders.js";
import { sendTelegramOrderNotification } from "../services/telegram.service.js";

const router = express.Router();

// Generate unique order ID format: JT-XXXX
const generateOrderId = () => {
  const randomDigits = Math.floor(1000 + Math.random() * 9000);
  return `JT-${randomDigits}`;
};

// GET all orders
router.get("/", async (req, res) => {
  try {
    const orders = await Order.find().sort({ createdAt: -1 });
    return res.status(200).json({
      success: true,
      orders,
    });
  } catch (error) {
    console.error("Fetch orders error:", error.message);
    return res.status(500).json({ success: false, message: "Failed to fetch orders" });
  }
});

// POST place new order
router.post("/", async (req, res) => {
  try {
    const { customer, items, subtotal, shippingFee, totalAmount, paymentMethod, upiVpa, user } = req.body;

    if (!customer || !items || items.length === 0 || !totalAmount) {
      return res.status(400).json({
        success: false,
        message: "Missing required order details or empty items",
      });
    }

    let uniqueOrderId = generateOrderId();
    let isUnique = false;
    let attempts = 0;

    while (!isUnique && attempts < 10) {
      const existing = await Order.findOne({ orderId: uniqueOrderId });
      if (!existing) {
        isUnique = true;
      } else {
        uniqueOrderId = generateOrderId();
        attempts++;
      }
    }

    const newOrder = new Order({
      orderId: uniqueOrderId,
      user: user || null,
      customer,
      items,
      subtotal: subtotal || totalAmount - (shippingFee || 50),
      shippingFee: shippingFee || 50,
      totalAmount,
      paymentMethod: paymentMethod || "UPI",
      upiVpa: upiVpa || "",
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
      details: error.message,
    });
  }
});

// PATCH update order status (Accept / Reject)
router.patch("/:id/status", async (req, res) => {
  try {
    const { status, verifiedBy } = req.body;
    const { id } = req.params;

    if (!["PENDING_VERIFICATION", "CONFIRMED", "REJECTED", "SHIPPED", "DELIVERED"].includes(status)) {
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
