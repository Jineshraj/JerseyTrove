import express from "express";
import mongoose from "mongoose";
import dotenv from "dotenv";
import cors from "cors";
import productRoutes from "./routes/product.route.js";
import userRoutes from "./routes/user.route.js";
import orderRoutes from "./routes/order.route.js";
import { initTelegramBot } from "./services/telegram.service.js";

dotenv.config();

// Verify essential environment variables at startup
if (!process.env.MONGO_URI) {
  console.error("❌ FATAL: MONGO_URI is not defined in environment variables.");
  process.exit(1);
}

if (!process.env.JWT_SECRET) {
  console.error("❌ FATAL: JWT_SECRET is not defined in environment variables.");
  process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 5000;

app.use(express.json());
app.use(
  cors({
    origin: process.env.CORS_ORIGIN
      ? process.env.CORS_ORIGIN.split(",").map((o) => o.trim())
      : "http://localhost:5173",
    credentials: true,
  })
);

app.get("/", (req, res) => {
  res.send("The Jersey Trove Backend is running");
});

// Mounted Routes
app.use("/api/products", productRoutes);
app.use("/api/users", userRoutes);
app.use("/api/orders", orderRoutes); // Mounted order routes (C2)

// API Config Endpoint (returns dynamic UPI VPAs from .env)
app.get("/api/config/upi", (req, res) => {
  const upiIds = (process.env.ADMIN_UPI_IDS || process.env.ADMIN_UPI_ID || "jineshr101@okaxis")
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean);

  return res.json({
    success: true,
    primaryUpiId: upiIds[0] || "jineshr101@okaxis",
    upiIds,
  });
});

// 404 Route Handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Cannot ${req.method} ${req.originalUrl}`,
  });
});

// Central Error Handler Middleware
app.use((err, req, res, next) => {
  console.error("Unhandled error:", err);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || "Internal Server Error",
  });
});

// Connect to MongoDB and start listening
const startServer = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log("✅ Connected to MongoDB successfully!");
    app.listen(PORT, () => {
      console.log(`The server is running on PORT ${PORT}`);
      // Initialize Telegram Bot for Admin product uploads and notifications
      initTelegramBot();
    });
  } catch (err) {
    console.error("❌ MongoDB connection failed:", err.message);
    process.exit(1);
  }
};

startServer();
