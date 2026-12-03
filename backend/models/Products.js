import mongoose from "mongoose";

const productSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
    },
    team: {
      type: String,
      required: true,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    stock: {
      type: Number,
      default: null, // null = untracked inventory
    },
    quality: {
      type: String,
      enum: ["Sublimation", "Embroidery", "Other"],
      default: "Sublimation",
    },
    fitType: {
      type: String,
      enum: ["Normal", "Oversize", "Full Sleeve", "Other"],
      default: "Normal",
    },
    collarType: {
      type: String,
      enum: ["Collar", "Round Neck"],
      default: "Round Neck",
    },
    categories: {
      type: [String],
      required: true,
    },
    sizes: {
      type: [String], // Array of strings like ['S', 'M', 'L']
      required: true,
    },
    images: {
      type: [String],
      required: true, // Multiple images (first one used as thumbnail)
    },
    lastVerifiedDate: {
      type: Date,
      default: Date.now, // Verified timestamp: >30 days shows unverified banner, >60 days archived from public catalog
    },
    description: {
      type: String,
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

const Product = mongoose.model("Product", productSchema);

export default Product;
