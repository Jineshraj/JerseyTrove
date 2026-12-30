import { test, describe } from "node:test";
import assert from "node:assert";
import {
  applyOrderStatus,
  canTransition,
} from "../utils/orderStatus.js";

const createOrder = (paymentStatus) => ({
  orderId: "JT-TEST",
  paymentStatus,
  items: [{ id: "A", qty: 2, name: "A" }],
  reservedItems: [{ id: "A", qty: 2 }],
  statusHistory: [],
  verifiedBy: "",
});

const createFakeProductModel = (stockById) => ({
  async findById(id) {
    return { _id: id, stock: stockById[id] };
  },
  async findOneAndUpdate() {
    return null;
  },
  async updateOne(query, update) {
    const id = query._id;
    if (typeof stockById[id] !== "number") return { modifiedCount: 0 };
    stockById[id] += update.$inc.stock;
    return { modifiedCount: 1 };
  },
});

describe("Order status state machine", () => {
  test("allows only the documented transitions", () => {
    assert.strictEqual(
      canTransition("PENDING_VERIFICATION", "CONFIRMED"),
      true,
    );
    assert.strictEqual(canTransition("PENDING_VERIFICATION", "REJECTED"), true);
    assert.strictEqual(canTransition("CONFIRMED", "SHIPPED"), true);
    assert.strictEqual(canTransition("CONFIRMED", "REJECTED"), true);
    assert.strictEqual(canTransition("SHIPPED", "DELIVERED"), true);
    assert.strictEqual(canTransition("DELIVERED", "PENDING_VERIFICATION"), false);
    assert.strictEqual(canTransition("REJECTED", "CONFIRMED"), false);
    assert.strictEqual(canTransition("AWAITING_PAYMENT", "SHIPPED"), false);
  });

  test("rejects illegal transitions with 409 and leaves the order unchanged", async () => {
    const order = createOrder("DELIVERED");

    const result = await applyOrderStatus(order, "PENDING_VERIFICATION", {
      by: "WEB_ADMIN",
    });

    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.status, 409);
    assert.strictEqual(order.paymentStatus, "DELIVERED");
    assert.deepStrictEqual(order.statusHistory, []);
  });

  test("does not allow AWAITING_PAYMENT through the admin status route", async () => {
    const order = createOrder("AWAITING_PAYMENT");

    const result = await applyOrderStatus(order, "PENDING_VERIFICATION", {
      by: "WEB_ADMIN",
    });

    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.status, 409);
    assert.strictEqual(order.paymentStatus, "AWAITING_PAYMENT");
  });

  test("requires a refund reason for CONFIRMED -> REJECTED", async () => {
    const order = createOrder("CONFIRMED");

    const result = await applyOrderStatus(order, "REJECTED", {
      by: "WEB_ADMIN",
    });

    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.status, 400);
    assert.strictEqual(order.paymentStatus, "CONFIRMED");
  });

  test("records history on every successful transition", async () => {
    const order = createOrder("PENDING_VERIFICATION");

    const result = await applyOrderStatus(order, "CONFIRMED", {
      by: "admin@example.com",
    });

    assert.strictEqual(result.ok, true);
    assert.strictEqual(order.paymentStatus, "CONFIRMED");
    assert.strictEqual(order.statusHistory.length, 1);
    assert.strictEqual(order.statusHistory[0].status, "CONFIRMED");
    assert.strictEqual(order.statusHistory[0].by, "admin@example.com");
    assert.ok(order.statusHistory[0].at instanceof Date);
  });

  test("refund rejection stores the reason and restores stock", async () => {
    const order = createOrder("CONFIRMED");
    order.statusHistory.push({
      status: "CONFIRMED",
      at: new Date(),
      by: "WEB_ADMIN",
    });
    const stock = { A: 1 };
    const ProductModel = createFakeProductModel(stock);

    const result = await applyOrderStatus(order, "REJECTED", {
      by: "WEB_ADMIN",
      note: "Customer refunded via UPI",
      ProductModel,
    });

    assert.strictEqual(result.ok, true);
    assert.strictEqual(order.paymentStatus, "REJECTED");
    assert.strictEqual(order.notes, "Customer refunded via UPI");
    assert.strictEqual(stock.A, 3);
    assert.strictEqual(order.statusHistory.length, 2);
    assert.strictEqual(
      order.statusHistory[1].note,
      "Customer refunded via UPI",
    );
  });

  test("legacy direct UTR orders cannot create phantom stock", async () => {
    const order = createOrder("PENDING_VERIFICATION");
    delete order.reservedItems;
    const stock = { A: 1 };
    const result = await applyOrderStatus(order, "REJECTED", {
      ProductModel: createFakeProductModel(stock),
    });
    assert.ok(result.ok);
    assert.equal(stock.A, 1);
  });

  test("REJECTED is terminal", async () => {
    const order = createOrder("REJECTED");

    const result = await applyOrderStatus(order, "CONFIRMED", {
      by: "WEB_ADMIN",
    });

    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.status, 409);
  });
});
