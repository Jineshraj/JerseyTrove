import { googleSetupId } from "../services/googleMail.service.js";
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

import { isAdminEmail, hasAdminAccess } from "../utils/admin.js";

const router = express.Router();

// A reset requested before a URL or signing key change cannot activate checkout.
const resetHash = (token) => crypto.createHash("sha256")
  .update((googleSetupId() || "") + token).digest("hex");

const RESET_SUCCESS_MESSAGE =
  "If an account with that email exists, a reset token has been sent to it.";

const REGISTER_SUCCESS_MESSAGE =
  "If registration was successful, please sign in with your email and password.";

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

    if (req.app.locals.mailSetup && !isAdminEmail(cleanEmail)) {
      return res.json({ success: true, message: REGISTER_SUCCESS_MESSAGE });
    }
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

    // Create new User in MongoDB
    const newUser = new User({
      name: name.trim(),
      email: cleanEmail,
      password: hashedPassword,
      isAdmin: false,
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

    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is not configured");
    }

    // Sign JWT token
    const token = jwt.sign({ userId: user._id, sessionVersion: user.sessionVersion }, process.env.JWT_SECRET, {
      expiresIn: "7d",
    });

    return res.status(200).json({
      success: true,
      message: "Login successful!",
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        isAdmin: hasAdminAccess(user),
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
    if (!user || (req.app.locals.mailSetup && !isAdminEmail(cleanEmail))) {
      return res.status(200).json({
        success: true,
        message: RESET_SUCCESS_MESSAGE,
      });
    }

    // Generate random 32-byte hex token
    const rawResetToken = crypto.randomBytes(32).toString("hex");
    const hashedToken = resetHash(rawResetToken);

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

    const hashedToken = resetHash(String(token).trim());

    const filter = {
      resetPasswordToken: hashedToken,
      resetPasswordExpires: { $gt: new Date() },
    };
    const account = await User.findOne(filter);
    if (!account || (req.app.locals.mailSetup && !isAdminEmail(account.email))) {
      return res.status(400).json({ success: false, message: "Invalid or expired password reset token" });
    }

    // Consume the emailed token once and invalidate every previous session.
    const password = await bcrypt.hash(newPassword, 10);
    const admin = isAdminEmail(account.email);
    const result = await User.updateOne(
      { ...filter, _id: account._id, resetPasswordExpires: { $gt: new Date() } },
      {
        $set: {
          password,
          resetPasswordToken: null,
          resetPasswordExpires: null,
          adminVerifiedAt: admin ? new Date() : null,
          isAdmin: admin,
          ...(admin && googleSetupId() ? { verifiedMailSetupId: googleSetupId() } : {}),
        },
        $inc: { sessionVersion: 1 },
      },
    );
    if (!result.modifiedCount) {
      return res.status(400).json({ success: false, message: "Invalid or expired password reset token" });
    }

    if (admin && googleSetupId()) req.app.locals.onMailVerified?.();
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

    const result = await User.updateOne(
      { _id: user._id, password: user.password },
      {
        $set: {
          password: await bcrypt.hash(newPassword, 10),
          resetPasswordToken: null,
          resetPasswordExpires: null,
        },
        $inc: { sessionVersion: 1 },
      },
    );
    if (!result.modifiedCount) {
      return res.status(401).json({ success: false, message: "Please sign in again" });
    }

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
