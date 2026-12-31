import { googleSetupId } from "./services/googleMail.service.js";
import User from "./models/User.js";
import express from "express";
import mongoose from "mongoose";
import dotenv from "dotenv";
import cors from "cors";
import helmet from "helmet";
import { isEmailConfigured } from "./services/mailer.service.js";
import { globalLimiter } from "./middleware/rateLimiter.js";
import productRoutes from "./routes/product.route.js";
import userRoutes from "./routes/user.route.js";
import Order from "./models/Orders.js";
import { expireReservations } from "./services/reservation.service.js";
import orderRoutes from "./routes/order.route.js";
import { initTelegramBot, stopTelegramBot } from "./services/telegram.service.js";
import { logger, requestLogger } from "./utils/logger.js";

if (process.env.NODE_ENV !== "test") dotenv.config();

const fatal = (message) => {
  logger.error(message);
  process.exit(1);
};

// Verify essential environment variables at startup
if (!process.env.MONGO_URI) {
  fatal("FATAL: MONGO_URI is not defined in environment variables.");
}

if (!process.env.JWT_SECRET) {
  fatal("FATAL: JWT_SECRET is not defined in environment variables.");
}

if (!(process.env.ADMIN_UPI_IDS || process.env.ADMIN_UPI_ID || "").trim()) {
  fatal(
    "FATAL: ADMIN_UPI_IDS (or legacy ADMIN_UPI_ID) is not defined in environment variables.",
  );
}

if (
  process.env.NODE_ENV === "production" &&
  !(process.env.CORS_ORIGIN || "").trim()
) {
  fatal("FATAL: CORS_ORIGIN must be set when NODE_ENV is production.");
}

const setupId = googleSetupId();
const catalogOnly = process.env.ALLOW_CATALOG_ONLY === "true" && !isEmailConfigured();
if (process.env.NODE_ENV === "production") {
  if (!catalogOnly && !isEmailConfigured()) {
    fatal("FATAL: Configure email for password reset and admin verification.");
  }
  if (!process.env.ADMIN_EMAILS?.split(",").some((entry) => entry.trim())) {
    fatal("FATAL: Set ADMIN_EMAILS to a store owner inbox.");
  }
  if (Buffer.byteLength(process.env.JWT_SECRET) < 32) {
    fatal("FATAL: Set JWT_SECRET to a random secret of at least 32 bytes.");
  }
}

// Optional error tracking. The SDK is not required; structured logs are the
// baseline. If SENTRY_DSN is set and @sentry/node is installed, use it.
const initErrorTracking = async () => {
  if (!process.env.SENTRY_DSN) {
    logger.warn("SENTRY_DSN is not set; error tracking disabled.");
    return null;
  }

  try {
    const sentry = await import("@sentry/node");
    sentry.init({
      dsn: process.env.SENTRY_DSN,
      environment: process.env.NODE_ENV || "development",
      tracesSampleRate: 0,
    });
    logger.info("Sentry error tracking initialized.");
    return sentry;
  } catch (err) {
    logger.warn(
      "SENTRY_DSN is set but @sentry/node is unavailable; error tracking disabled.",
      { error: err.message },
    );
    return null;
  }
};

const Sentry = await initErrorTracking();

const app = express();
let ready = false;
app.locals.mailSetup = Boolean(setupId);
app.locals.onMailVerified = () => {
  if (!app.locals.mailSetup) return;
  app.locals.mailSetup = false;
  if (process.env.NODE_ENV !== "test") initTelegramBot();
};
let expiryTimer;

// Only enable proxy trust when deployed behind Railway/Render (one trusted proxy).
if (process.env.TRUST_PROXY === "1") {
  app.set("trust proxy", 1);
}
const PORT = process.env.PORT || 5000;

app.disable("x-powered-by");
app.use(helmet());
app.use(express.json());
app.use(requestLogger);
app.use("/api", globalLimiter);

const allowedOrigins = (process.env.CORS_ORIGIN || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : "http://localhost:5173",
    credentials: true,
  }),
);

app.get("/", (req, res) => {
  res.send("The Jersey Trove Backend is running");
});

// Unauthenticated liveness/readiness probe. A live server with a dead database
// must not report healthy.
app.get("/health", (req, res) => {
  const connected = ready && mongoose.connection.readyState === 1;
  return res.status(connected ? 200 : 503).json({
    ok: connected,
    db: connected ? "connected" : "disconnected",
    uptime: Number(process.uptime().toFixed(3)),
  });
});

app.use("/api", (req, res, next) => {
  if (!ready) return res.status(503).json({ success: false, message: "Store starting up" });
  next();
});

app.get("/api/config/store", (req, res) => {
  res.set("Cache-Control", "no-store").json({
    catalogOnly: catalogOnly || app.locals.mailSetup,
    mailSetup: app.locals.mailSetup,
  });
});

if (catalogOnly || setupId) {
  app.use("/api", (req, res, next) => {
    if (!catalogOnly && !app.locals.mailSetup) return next();
    if (app.locals.mailSetup && req.method === "POST" &&
        /^\/users\/(register|forgot-password|reset-password)\/?$/.test(req.path)) return next();
    if (req.method === "GET" && /^\/products(?:\/|$)/.test(req.path)) return next();
    return res.status(503).json({ success: false, message: "Browsing only. Accounts and checkout are temporarily unavailable." });
  });
}

// Mounted Routes
app.use("/api/products", productRoutes);
app.use("/api/users", userRoutes);
app.use("/api/orders", orderRoutes); // Mounted order routes (C2)

// API Config Endpoint (returns dynamic UPI VPAs from .env)
app.get("/api/config/upi", (req, res) => {
  const upiIds = (process.env.ADMIN_UPI_IDS || process.env.ADMIN_UPI_ID)
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean);

  return res.json({
    success: true,
    primaryUpiId: upiIds[0],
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
  logger.error("Unhandled request error", {
    error: err.message,
    method: req.method,
    path: (req.originalUrl || req.url || "").split("?")[0],
  });
  if (Sentry) {
    Sentry.captureException(err);
  }

  const status = err.status || 500;
  if (process.env.NODE_ENV === "production" && status >= 500) {
    return res.status(500).json({ success: false, message: "Server Error" });
  }
  return res.status(status).json({
    success: false,
    message: err.message || "Internal Server Error",
  });
});

// Start accepting requests first so /health can report the database state,
// then connect with exponential backoff instead of exiting on a blip.
const server = app.listen(PORT, process.env.NODE_ENV === "test" ? "127.0.0.1" : undefined, () => {
  logger.info("Server listening", { port: server.address().port });
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const connectWithRetry = async () => {
  const maxAttempts = 5;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await mongoose.connect(process.env.MONGO_URI);
      const hello = await mongoose.connection.db.admin().command({ hello: 1 });
      if (!hello.setName && hello.msg !== "isdbgrid") {
        throw new Error("Checkout requires a replica set or sharded cluster");
      }
      await Order.init();
      if (setupId) {
        const admins = (process.env.ADMIN_EMAILS || "").toLowerCase().split(",").map(s => s.trim());
        app.locals.mailSetup = !(await User.exists({
          email: { $in: admins }, verifiedMailSetupId: setupId, adminVerifiedAt: { $ne: null },
        }));
      }
      await expireReservations();
      logger.info("MongoDB connected", { attempt });
      return true;
    } catch (err) {
      const retryInMs = 1000 * 2 ** (attempt - 1); // 1s, 2s, 4s, 8s, 16s
      logger.error("MongoDB connection attempt failed", {
        attempt,
        maxAttempts,
        retryInMs,
        error: err.message,
      });
      await sleep(retryInMs);
    }
  }

  logger.error("MongoDB connection failed after all retries; exiting.");
  return false;
};

connectWithRetry().then((connected) => {
  if (!connected) process.exit(1);
  ready = true;
  if (process.env.NODE_ENV === "test") return;
  if (!catalogOnly && !app.locals.mailSetup) initTelegramBot();
  const sweep = async () => {
    try {
      await expireReservations();
    } catch (err) {
      logger.error("Reservation expiry failed", { error: err.message });
    } finally {
      if (!shuttingDown) expiryTimer = setTimeout(sweep, 30000).unref();
    }
  };
  expiryTimer = setTimeout(sweep, 30000).unref();
});

let shuttingDown = false;

const shutdown = async (signal) => {
  if (shuttingDown) return;
  shuttingDown = true;
  ready = false;
  clearTimeout(expiryTimer);
  logger.info("Graceful shutdown started", { signal });

  const forceExit = setTimeout(() => {
    logger.error("Graceful shutdown timed out; forcing exit.");
    process.exit(1);
  }, 10000);
  forceExit.unref();

  await new Promise((resolve) => server.close(resolve));

  try {
    await mongoose.connection.close();
    logger.info("MongoDB connection closed.");
  } catch (err) {
    logger.error("MongoDB connection close failed", { error: err.message });
  }

  try {
    await stopTelegramBot();
  } catch (err) {
    logger.error("Telegram bot stop failed", { error: err.message });
  }

  clearTimeout(forceExit);
  logger.info("Graceful shutdown complete", { signal });
  process.exit(0);
};

process.on("SIGTERM", () => {
  shutdown("SIGTERM");
});
process.on("SIGINT", () => {
  shutdown("SIGINT");
});

export { app, server, connectWithRetry };
