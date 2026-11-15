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
    paymentMethod: { type: String, default: "UPI" },
    upiVpa: { type: String, default: "" },
    upiUtr: { type: String, default: "" }, // 12-digit UPI transaction reference / UTR
    paymentStatus: {
      type: String,
      enum: ["PENDING_VERIFICATION", "CONFIRMED", "REJECTED", "SHIPPED", "DELIVERED"],
      default: "PENDING_VERIFICATION",
    },
    verifiedBy: {
      type: String,
      default: "", // "WEB_ADMIN" or "TELEGRAM_BOT"
    },
    notes: { type: String, default: "" },
  },
  {
    timestamps: true,
  },
);

const Order = mongoose.model("Order", orderSchema);

export default Order;
