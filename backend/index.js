import express from "express";
import mongoose from "mongoose";
import dotenv from "dotenv";
import cors from "cors";
import productRoutes from "./routes/product.route.js";
import userRoutes from "./routes/user.route.js";
import orderRoutes from "./routes/order.route.js";
import { initTelegramBot } from "./services/telegram.service.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(express.json());
app.use(cors({
  origin: process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(",").map(o => o.trim())
    : "http://localhost:5173",
  credentials: true,
}));

//connect to mongodb
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => console.log("✅ Connected to MongoDB successfully!"))
  .catch((err) => console.log("❌ MongoDB connection failed:", err.message));

app.get("/", (req, res) => {
  res.send("The Jersey Trove Backend is running");
});

//dealing with Products
app.use("/api/products", productRoutes);

//dealing with Users
app.use("/api/users", userRoutes);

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

app.listen(PORT, () => {
  console.log(`The server is running on PORT ${PORT}`);
  // Initialize Telegram Bot for Admin product uploads
  initTelegramBot();
});

