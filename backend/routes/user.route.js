import express from "express";
import User from "../models/User.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

const router = express.Router();

// Helper function to check if email is in ADMIN_EMAILS env variable
const isEmailAdmin = (email) => {
  if (!email) return false;
  const adminEmails = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const cleanEmail = String(email).trim().toLowerCase();
  return adminEmails.includes(cleanEmail) || cleanEmail.includes("admin");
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

    const cleanEmail = String(email).trim().toLowerCase();

    const userCheck = await User.findOne({ email: cleanEmail });
    if (userCheck) {
      return res
        .status(400)
        .json({ success: false, message: "This email is already registered" });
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

    // Sign JWT token
    const token = jwt.sign({ userId: newUser._id }, process.env.JWT_SECRET, {
      expiresIn: "30d",
    });

    return res.status(201).json({
      success: true,
      message: "New user created successfully!",
      user: {
        _id: newUser._id,
        name: newUser.name,
        email: newUser.email,
        isAdmin: newUser.isAdmin,
      },
      token: token,
    });
  } catch (error) {
    console.error("Registration error:", error.message);
    return res.status(500).json({ success: false, message: "Server Error" });
  }
});

// POST route to LOGIN existing users
router.post("/login", async (req, res) => {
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

    const isAdminUser = user.isAdmin || isEmailAdmin(user.email);

    // If user's email is in ADMIN_EMAILS but isAdmin flag in DB was false, update it in DB
    if (isAdminUser && !user.isAdmin) {
      user.isAdmin = true;
      await user.save();
    }

    // Sign JWT token
    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, {
      expiresIn: "30d",
    });

    return res.status(200).json({
      success: true,
      message: "Login successful!",
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        isAdmin: isAdminUser,
      },
      token,
    });
  } catch (error) {
    console.error("Login error:", error.message);
    return res.status(500).json({ success: false, message: "Server Error" });
  }
});

// POST route to RESET user password
router.post("/reset-password", async (req, res) => {
  const { email, newPassword } = req.body;

  try {
    if (!email || !newPassword) {
      return res
        .status(400)
        .json({ success: false, message: "Please provide email and new password" });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 6 characters long",
      });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: cleanEmail });

    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "No account found with this email address" });
    }

    // Hash new password with bcrypt
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    user.password = hashedPassword;
    await user.save();

    return res.status(200).json({
      success: true,
      message: "Password updated successfully! Please sign in with your new password.",
    });
  } catch (error) {
    console.error("Reset password error:", error.message);
    return res.status(500).json({ success: false, message: "Server Error" });
  }
});

export default router;
