import express from "express";
import crypto from "crypto";
import User from "../models/User.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import protect from "../middleware/protect.js";
import { sendResetEmail } from "../services/mailer.service.js";
import { logger } from "../utils/logger.js";
import {
  loginLimiter,
  forgotPasswordLimiter,
  resetPasswordLimiter,
} from "../middleware/rateLimiter.js";
import { validatePassword } from "../utils/validation.js";

const router = express.Router();

const RESET_SUCCESS_MESSAGE =
  "If an account with that email exists, a reset token has been sent to it.";

const REGISTER_SUCCESS_MESSAGE =
  "If registration was successful, please sign in with your email and password.";

// Helper function to check if email is strictly in ADMIN_EMAILS env variable
const isEmailAdmin = (email) => {
  if (!email) return false;
  const adminEmails = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const cleanEmail = String(email).trim().toLowerCase();
  return adminEmails.includes(cleanEmail);
};

// POST route for REGISTER new users
router.post("/register", async (req, res) => {
  const { name, email, password } = req.body;

  try {
    if (!name || !email || !password) {
      return res
        .status(400)
        .json({ success: false, message: "Please fill all fields" });
    }

    const passwordCheck = validatePassword(password);
    if (!passwordCheck.ok) {
      return res
        .status(400)
        .json({ success: false, message: passwordCheck.message });
    }

    const cleanEmail = String(email).trim().toLowerCase();

    const userCheck = await User.findOne({ email: cleanEmail });
    if (userCheck) {
      // Do not reveal whether the email exists, and never log the caller in.
      return res.status(200).json({
        success: true,
        message: REGISTER_SUCCESS_MESSAGE,
      });
    }

    // Hash password with bcrypt
    const hashedPassword = await bcrypt.hash(password, 10);
    const isAdminUser = isEmailAdmin(cleanEmail);

    // Create new User in MongoDB
    const newUser = new User({
      name: name.trim(),
      email: cleanEmail,
      password: hashedPassword,
      isAdmin: isAdminUser,
    });

    await newUser.save();

    return res.status(200).json({
      success: true,
      message: REGISTER_SUCCESS_MESSAGE,
    });
  } catch (error) {
    if (error.code === 11000) {
      // Duplicate-key races must look identical to the existing-email path.
      return res.status(200).json({
        success: true,
        message: REGISTER_SUCCESS_MESSAGE,
      });
    }
    logger.error("Registration error", { error: error.message });
    return res.status(500).json({ success: false, message: "Server Error" });
  }
});

// POST route to LOGIN existing users
router.post("/login", loginLimiter, async (req, res) => {
  const { email, password } = req.body;

  try {
    if (!email || !password) {
      return res
        .status(400)
        .json({ success: false, message: "Please provide email and password" });
    }

    const cleanEmail = String(email).trim().toLowerCase();

    const user = await User.findOne({ email: cleanEmail });
    if (!user) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid credentials" });
    }

    // Compare password hash with bcrypt
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid credentials" });
    }

    // Sync admin status strictly from ADMIN_EMAILS allowlist (both directions)
    const shouldBeAdmin = isEmailAdmin(user.email);
    if (shouldBeAdmin && !user.isAdmin) {
      user.isAdmin = true;
      await user.save();
    } else if (!shouldBeAdmin && user.isAdmin) {
      user.isAdmin = false;
      await user.save();
    }

    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is not configured");
    }

    // Sign JWT token
    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, {
      expiresIn: "7d",
    });

    return res.status(200).json({
      success: true,
      message: "Login successful!",
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        isAdmin: user.isAdmin,
      },
      token,
    });
  } catch (error) {
    logger.error("Login error", { error: error.message });
    return res.status(500).json({ success: false, message: "Server Error" });
  }
});

// POST route to request password reset token
router.post("/forgot-password", forgotPasswordLimiter, async (req, res) => {
  const { email } = req.body;

  try {
    if (!email) {
      return res
        .status(400)
        .json({ success: false, message: "Please provide an email address" });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: cleanEmail });

    // For security, always return success even if user not found to prevent user enumeration
    if (!user) {
      return res.status(200).json({
        success: true,
        message: RESET_SUCCESS_MESSAGE,
      });
    }

    // Generate random 32-byte hex token
    const rawResetToken = crypto.randomBytes(32).toString("hex");
    const hashedToken = crypto.createHash("sha256").update(rawResetToken).digest("hex");

    user.resetPasswordToken = hashedToken;
    user.resetPasswordExpires = Date.now() + 15 * 60 * 1000; // 15 minutes expiry
    await user.save();

    await sendResetEmail(user.email, rawResetToken);

    return res.status(200).json({
      success: true,
      message: RESET_SUCCESS_MESSAGE,
    });
  } catch (error) {
    logger.error("Forgot password error", { error: error.message });
    return res.status(500).json({ success: false, message: "Server Error" });
  }
});

// POST route to RESET user password with verified token
router.post("/reset-password", resetPasswordLimiter, async (req, res) => {
  const { token, newPassword } = req.body;

  try {
    if (!token || !newPassword) {
      return res.status(400).json({
        success: false,
        message: "Password reset token and new password are required",
      });
    }

    const passwordCheck = validatePassword(newPassword);
    if (!passwordCheck.ok) {
      return res
        .status(400)
        .json({ success: false, message: passwordCheck.message });
    }

    const hashedToken = crypto.createHash("sha256").update(String(token).trim()).digest("hex");

    const user = await User.findOne({
      resetPasswordToken: hashedToken,
      resetPasswordExpires: { $gt: Date.now() },
    });

    if (!user) {
      return res.status(400).json({
        success: false,
        message: "Invalid or expired password reset token",
      });
    }

    // Hash new password with bcrypt
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    user.password = hashedPassword;
    user.resetPasswordToken = null;
    user.resetPasswordExpires = null;
    await user.save();

    return res.status(200).json({
      success: true,
      message: "Password updated successfully! Please sign in with your new password.",
    });
  } catch (error) {
    logger.error("Reset password error", { error: error.message });
    return res.status(500).json({ success: false, message: "Server Error" });
  }
});

// POST route to change an authenticated user's password
router.post("/change-password", protect, loginLimiter, async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  try {
    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: "Current password and new password are required",
      });
    }

    const passwordCheck = validatePassword(newPassword);
    if (!passwordCheck.ok) {
      return res
        .status(400)
        .json({ success: false, message: passwordCheck.message });
    }

    const user = await User.findById(req.userId);
    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res
        .status(400)
        .json({ success: false, message: "Current password is incorrect" });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    await user.save();

    return res.status(200).json({
      success: true,
      message: "Password updated successfully",
    });
  } catch (error) {
    logger.error("Change password error", { error: error.message });
    return res.status(500).json({ success: false, message: "Server Error" });
  }
});

// GET route for authenticated user profile
router.get("/me", protect, async (req, res) => {
  return res.status(200).json({
    success: true,
    user: {
      _id: req.user._id,
      name: req.user.name,
      email: req.user.email,
      isAdmin: req.user.isAdmin,
    },
  });
});

export default router;
