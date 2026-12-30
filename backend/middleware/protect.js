import jwt from "jsonwebtoken";
import { hasAdminAccess } from "../utils/admin.js";
import User from "../models/User.js";
import { logger } from "../utils/logger.js";

const getSessionUser = async (token) => {
  const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
  const user = await User.findById(decoded.userId)
    .select("_id name email sessionVersion adminVerifiedAt");
  if (!user || decoded.sessionVersion !== user.sessionVersion) return null;
  user.isAdmin = hasAdminAccess(user);
  return user;
};

/**
 * Middleware to verify JWT authentication token
 */
export const protect = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ")
      ? authHeader.split(" ")[1]
      : null;

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Not authorized, token missing",
      });
    }

    if (!process.env.JWT_SECRET) {
      logger.error("FATAL: JWT_SECRET environment variable is not configured.");
      return res.status(500).json({
        success: false,
        message: "Server authentication configuration error",
      });
    }

    const user = await getSessionUser(token);

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "User not found or account removed",
      });
    }

    req.userId = user._id;
    req.user = user;
    next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: "Not authorized, token invalid or expired",
    });
  }
};

/**
 * Middleware to ensure authenticated user has admin privileges
 */
export const adminOnly = (req, res, next) => {
  if (req.user && req.user.isAdmin) {
    return next();
  }
  return res.status(403).json({
    success: false,
    message: "Access denied. Admin privileges required.",
  });
};

/**
 * Optional authentication: attaches user if token is provided, otherwise continues as guest
 */
export const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ")
      ? authHeader.split(" ")[1]
      : null;

    if (token && process.env.JWT_SECRET) {
      const user = await getSessionUser(token);
      if (user) {
        req.userId = user._id;
        req.user = user;
      }
    }
  } catch {
    // Continue without user
  }
  next();
};

export default protect;
