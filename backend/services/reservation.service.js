import mongoose from "mongoose";
import Order from "../models/Orders.js";
import { restoreOrderStock } from "./stock.service.js";
import { applyOrderStatus } from "../utils/orderStatus.js";

export const HOLD_MS = 15 * 60 * 1000;

export const expireReservation = async (order, session) => {
  if (!order.activeHold || order.paymentStatus !== "AWAITING_PAYMENT" ||
      order.reservationExpiresAt > new Date()) return false;

  await restoreOrderStock(order.reservedItems, { session });
  order.activeHold = false;
  order.paymentStatus = "EXPIRED";
  order.statusHistory.push({ status: "EXPIRED", by: "SYSTEM" });
  await order.save({ session });
  return true;
};

// Polling is restart-safe. Mongo retries a conflicting write with a fresh read.
export const expireReservations = async () => {
  const due = await Order.find({
    activeHold: true,
    reservationExpiresAt: { $lte: new Date() },
  }).select("_id").limit(100).lean();
  for (const { _id } of due) {
    await mongoose.connection.transaction(async (session) => {
      const order = await Order.findById(_id).session(session);
      if (order) await expireReservation(order, session);
    });
  }
};

// Both Telegram and web admins must commit stock and status together.
export const updateOrderStatus = (filter, status, options) =>
  mongoose.connection.transaction(async (session) => {
    const order = await Order.findOne(filter).session(session);
    if (!order) return { ok: false, status: 404, message: "Order not found" };
    const result = await applyOrderStatus(order, status, { ...options, session });
    if (!result.ok) return result;
    await order.save({ session });
    return { ok: true, order };
  });
