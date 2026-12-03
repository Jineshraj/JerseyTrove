import Product from "../models/Products.js";
import { logger } from "../utils/logger.js";

const rollbackDecrements = async (decremented, ProductModel) => {
  for (const entry of decremented) {
    try {
      await ProductModel.updateOne(
        { _id: entry.id, stock: { $type: "number" } },
        { $inc: { stock: entry.qty } },
      );
    } catch (err) {
      logger.error("Stock rollback failed", {
        productId: String(entry.id),
        error: err.message,
      });
    }
  }
};

// Atomically decrements tracked stock for every line item. Any failure rolls
// back all earlier decrements so an order is never left half-reserved.
export const decrementOrderStock = async (
  items = [],
  { ProductModel = Product } = {},
) => {
  const decremented = [];

  for (const item of items) {
    let product = null;
    try {
      product = await ProductModel.findById(item.id);
    } catch {
      product = null;
    }

    if (!product) {
      await rollbackDecrements(decremented, ProductModel);
      return {
        ok: false,
        status: 409,
        message: `Product is no longer available: ${item.name || item.id}`,
      };
    }

    if (typeof product.stock !== "number") {
      continue;
    }

    const updated = await ProductModel.findOneAndUpdate(
      { _id: item.id, stock: { $gte: item.qty } },
      { $inc: { stock: -item.qty } },
      { new: true },
    );

    if (!updated) {
      await rollbackDecrements(decremented, ProductModel);
      return {
        ok: false,
        status: 409,
        message: `Insufficient stock for ${item.name || item.id}`,
      };
    }

    decremented.push({ id: item.id, qty: item.qty });
  }

  return { ok: true, decremented };
};

export const restoreOrderStock = async (
  items = [],
  { ProductModel = Product } = {},
) => {
  for (const item of items) {
    if (!item?.id || !item?.qty) continue;

    try {
      await ProductModel.updateOne(
        { _id: item.id, stock: { $type: "number" } },
        { $inc: { stock: item.qty } },
      );
    } catch (err) {
      logger.error("Stock restore failed", {
        productId: String(item.id),
        error: err.message,
      });
    }
  }
};

export default decrementOrderStock;
