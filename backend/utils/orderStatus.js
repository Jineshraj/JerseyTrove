import { logger } from "./logger.js";
import { restoreOrderStock } from "../services/stock.service.js";

export const ORDER_STATUSES = [
  "AWAITING_PAYMENT",
  "EXPIRED",
  "PENDING_VERIFICATION",
  "CONFIRMED",
  "REJECTED",
  "SHIPPED",
  "DELIVERED",
];

const TRANSITIONS = {
  AWAITING_PAYMENT: ["PENDING_VERIFICATION"],
  PENDING_VERIFICATION: ["CONFIRMED", "REJECTED"],
  CONFIRMED: ["SHIPPED", "REJECTED"],
  SHIPPED: ["DELIVERED"],
  DELIVERED: [],
  REJECTED: [],
  EXPIRED: [],
};

export const canTransition = (from, to) =>
  Boolean(TRANSITIONS[from]?.includes(to));

export const applyOrderStatus = async (
  order,
  nextStatus,
  {
    by = "SYSTEM",
    note = "",
    allowAwaitingConfirm = false,
    ProductModel,
    session,
  } = {},
) => {
  const current = order.paymentStatus;

  if (!ORDER_STATUSES.includes(nextStatus)) {
    return { ok: false, status: 400, message: "Invalid status value" };
  }

  if (current === nextStatus) {
    return {
      ok: false,
      status: 409,
      message: `Order is already ${current}`,
    };
  }

  if (
    current === "AWAITING_PAYMENT" &&
    nextStatus === "PENDING_VERIFICATION" &&
    !allowAwaitingConfirm
  ) {
    return {
      ok: false,
      status: 409,
      message:
        "AWAITING_PAYMENT orders can only move to PENDING_VERIFICATION through the payment confirmation endpoint",
    };
  }

  if (!canTransition(current, nextStatus)) {
    return {
      ok: false,
      status: 409,
      message: `Invalid status transition from ${current} to ${nextStatus}`,
    };
  }

  const cleanNote = String(note || "").trim();

  if (current === "CONFIRMED" && nextStatus === "REJECTED" && !cleanNote) {
    return {
      ok: false,
      status: 400,
      message: "A refund reason is required to reject a confirmed order",
    };
  }

  if (
    nextStatus === "REJECTED" &&
    ["PENDING_VERIFICATION", "CONFIRMED"].includes(current)
  ) {
    await restoreOrderStock(
      order.reservedItems ?? (order.statusHistory?.some((entry) =>
        entry.status === "PENDING_VERIFICATION") ? order.items : []),
      { ProductModel, session },
    );
  }

  order.paymentStatus = nextStatus;
  if (nextStatus !== "PENDING_VERIFICATION") {
    order.verifiedBy = by;
  }
  if (cleanNote) {
    order.notes = cleanNote;
  }

  order.statusHistory = order.statusHistory || [];
  order.statusHistory.push({
    status: nextStatus,
    at: new Date(),
    by,
    ...(cleanNote ? { note: cleanNote } : {}),
  });

  logger.info("Order status changed", {
    orderId: order.orderId,
    from: current,
    to: nextStatus,
    by,
  });

  return { ok: true };
};

export default applyOrderStatus;
