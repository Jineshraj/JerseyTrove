import mongoose from "mongoose";

const orderSchema = new mongoose.Schema(
  {
    orderId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      required: false,
      ref: "User",
      index: true,
    },
    customer: {
      fullName: { type: String, required: true },
      email: { type: String, required: true, lowercase: true, trim: true },
      primaryPhone: { type: String, required: true },
      altPhone: { type: String, default: "" },
      flatBuilding: { type: String, required: true },
      streetColony: { type: String, required: true },
      cityTown: { type: String, required: true },
      pincode: { type: String, required: true },
      state: { type: String, required: true },
    },
    items: [
      {
        id: { type: String, required: true },
        name: { type: String, required: true },
        price: { type: Number, required: true },
        qty: { type: Number, required: true, default: 1 },
        size: { type: String, required: true, default: "M" },
        image: { type: String, default: "" },
      },
    ],
    subtotal: { type: Number, required: true },
    shippingFee: { type: Number, required: true, default: 50 },
    totalAmount: { type: Number, required: true },
    // Only tracked lines actually decremented at checkout can be restored.
    reservedItems: {
      type: [{ _id: false, id: String, qty: Number }],
      default: undefined,
    },
    reservationExpiresAt: Date,
    activeHold: Boolean,
    paymentMethod: { type: String, default: "UPI" },
    upiVpa: { type: String, default: "" },
    upiUtr: {
      type: String,
      default: undefined,
      index: {
        unique: true,
        partialFilterExpression: { upiUtr: { $gt: "" } },
      },
    }, // 12-digit UPI transaction reference / UTR
    paymentStatus: {
      type: String,
      enum: [
        "AWAITING_PAYMENT",
        "EXPIRED",
        "PENDING_VERIFICATION",
        "CONFIRMED",
        "REJECTED",
        "SHIPPED",
        "DELIVERED",
      ],
      default: "AWAITING_PAYMENT",
    },
    verifiedBy: {
      type: String,
      default: "", // "WEB_ADMIN", "TELEGRAM_BOT" or the admin email
    },
    statusHistory: [
      {
        status: {
          type: String,
          enum: [
            "AWAITING_PAYMENT",
            "EXPIRED",
            "PENDING_VERIFICATION",
            "CONFIRMED",
            "REJECTED",
            "SHIPPED",
            "DELIVERED",
          ],
          required: true,
        },
        at: { type: Date, default: Date.now },
        by: { type: String, default: "SYSTEM" },
        note: { type: String, default: "" },
      },
    ],
    telegramNotified: { type: Boolean, default: false },
    telegramNotifiedAt: { type: Date, default: null },
    notes: { type: String, default: "" },
  },
  {
    timestamps: true,
  },
);

orderSchema.index({ user: 1, activeHold: 1 }, {
  unique: true,
  partialFilterExpression: { activeHold: true },
});
orderSchema.index({ activeHold: 1, reservationExpiresAt: 1 });

const Order = mongoose.model("Order", orderSchema);

export default Order;
