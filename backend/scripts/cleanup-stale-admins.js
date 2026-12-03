import mongoose from "mongoose";
import dotenv from "dotenv";
import User from "../models/User.js";
import { logger } from "../utils/logger.js";

dotenv.config();

if (!process.env.MONGO_URI) {
  logger.error("MONGO_URI is not set; refusing to run cleanup.");
  process.exit(1);
}

const adminEmails = (process.env.ADMIN_EMAILS || "")
  .split(",")
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean);

if (adminEmails.length === 0) {
  logger.error("ADMIN_EMAILS is empty; refusing to demote every admin.");
  process.exit(1);
}

const cleanup = async () => {
  await mongoose.connect(process.env.MONGO_URI);

  const result = await User.updateMany(
    { email: { $nin: adminEmails }, isAdmin: true },
    { $set: { isAdmin: false } },
  );

  const remaining = await User.countDocuments({
    email: { $nin: adminEmails },
    isAdmin: true,
  });

  logger.info("Stale admin cleanup complete", {
    demoted: result.modifiedCount,
    remainingNonAllowlistAdmins: remaining,
  });

  await mongoose.disconnect();
};

cleanup().catch(async (error) => {
  logger.error("Admin cleanup failed", { error: error.message });
  await mongoose.disconnect();
  process.exit(1);
});
