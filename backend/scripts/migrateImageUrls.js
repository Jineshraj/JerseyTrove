import mongoose from "mongoose";
import dotenv from "dotenv";
import { logger } from "../utils/logger.js";

dotenv.config();

const run = async () => {
  try {
    if (!process.env.MONGO_URI) {
      throw new Error("MONGO_URI is missing in .env");
    }

    await mongoose.connect(process.env.MONGO_URI);

    const collection = mongoose.connection.db.collection("products");

    const result = await collection.updateMany(
      {
        $and: [
          { imageUrl: { $type: "string" } },
          {
            $or: [
              { images: { $exists: false } },
              { images: { $size: 0 } },
            ],
          },
        ],
      },
      [
        {
          $set: {
            images: ["$imageUrl"],
          },
        },
        {
          $unset: "imageUrl",
        },
      ],
    );

    logger.info("Image URL migration complete", {
      migrated: result.modifiedCount,
    });
  } catch (error) {
    logger.error("Migration failed", { error: error.message });
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

run();
