import { test, describe } from "node:test";
import assert from "node:assert";
import {
  decrementOrderStock,
  restoreOrderStock,
} from "../services/stock.service.js";

const createFakeProductModel = (stockById) => {
  const updates = [];

  return {
    updates,
    async findById(id) {
      if (!(id in stockById)) return null;
      return { _id: id, name: id, stock: stockById[id] };
    },
    async findOneAndUpdate(query, update) {
      const id = query._id;
      const qty = -update.$inc.stock;
      const current = stockById[id];

      if (typeof current !== "number" || current < qty) return null;

      stockById[id] = current - qty;
      updates.push({ id, delta: update.$inc.stock });
      return { _id: id, stock: stockById[id] };
    },
    async updateOne(query, update) {
      const id = query._id;
      if (query.stock?.$type === "number" && typeof stockById[id] !== "number") {
        return { modifiedCount: 0 };
      }
      stockById[id] = (stockById[id] || 0) + update.$inc.stock;
      updates.push({ id, delta: update.$inc.stock });
      return { modifiedCount: 1 };
    },
  };
};

describe("Atomic stock reservation", () => {
  test("decrements tracked stock only", async () => {
    const stock = { A: 5, B: null };
    const ProductModel = createFakeProductModel(stock);

    const result = await decrementOrderStock(
      [
        { id: "A", qty: 2, name: "A" },
        { id: "B", qty: 9, name: "B" },
      ],
      { ProductModel },
    );

    assert.strictEqual(result.ok, true);
    assert.strictEqual(stock.A, 3);
    assert.strictEqual(stock.B, null);
  });

  test("fails with 409 when the last unit is already gone", async () => {
    const stock = { A: 1 };
    const ProductModel = createFakeProductModel(stock);

    const result = await decrementOrderStock(
      [{ id: "A", qty: 1, name: "A" }],
      { ProductModel },
    );

    assert.strictEqual(result.ok, true);
    assert.strictEqual(stock.A, 0);

    const second = await decrementOrderStock(
      [{ id: "A", qty: 1, name: "A" }],
      { ProductModel },
    );

    assert.strictEqual(second.ok, false);
    assert.strictEqual(second.status, 409);
    assert.strictEqual(stock.A, 0);
  });

  test("rolls back earlier decrements when a later item is short", async () => {
    const stock = { A: 5, B: 0 };
    const ProductModel = createFakeProductModel(stock);

    const result = await decrementOrderStock(
      [
        { id: "A", qty: 3, name: "A" },
        { id: "B", qty: 1, name: "B" },
      ],
      { ProductModel },
    );

    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.status, 409);
    assert.strictEqual(stock.A, 5);
    assert.strictEqual(stock.B, 0);
  });

  test("restores stock on rejection", async () => {
    const stock = { A: 2 };
    const ProductModel = createFakeProductModel(stock);

    await restoreOrderStock([{ id: "A", qty: 2 }], { ProductModel });

    assert.strictEqual(stock.A, 4);
  });
});
