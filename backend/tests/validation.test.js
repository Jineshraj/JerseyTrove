import { test, describe } from "node:test";
import assert from "node:assert";
import {
  MAX_ITEM_QTY,
  MAX_QUERY_LENGTH,
  checkStock,
  escapeRegExp,
  isValidProductPrice,
  isValidStockValue,
  resolveConfirmIntent,
  validateItemQuantity,
} from "../utils/validation.js";

describe("Product price floor", () => {
  test("accepts zero and positive numbers", () => {
    assert.strictEqual(isValidProductPrice(0), true);
    assert.strictEqual(isValidProductPrice(399), true);
  });

  test("rejects negative, non-finite and non-numeric values", () => {
    assert.strictEqual(isValidProductPrice(-1), false);
    assert.strictEqual(isValidProductPrice(Number.NaN), false);
    assert.strictEqual(isValidProductPrice(Infinity), false);
    assert.strictEqual(isValidProductPrice("399"), false);
  });

  test("validates stock as a whole non-negative number or null", () => {
    assert.strictEqual(isValidStockValue(0), true);
    assert.strictEqual(isValidStockValue(12), true);
    assert.strictEqual(isValidStockValue(-1), false);
    assert.strictEqual(isValidStockValue(1.5), false);
  });
});

describe("Quantity cap and stock availability", () => {
  test("accepts 1..10 and rejects above the cap", () => {
    assert.strictEqual(validateItemQuantity(1).ok, true);
    assert.strictEqual(validateItemQuantity(MAX_ITEM_QTY).ok, true);
    assert.strictEqual(validateItemQuantity(MAX_ITEM_QTY + 1).ok, false);
    assert.strictEqual(validateItemQuantity(0).ok, false);
    assert.strictEqual(validateItemQuantity("abc").ok, false);
  });

  test("untracked stock never blocks an order", () => {
    assert.strictEqual(checkStock(null, 999).ok, true);
    assert.strictEqual(checkStock(undefined, 999).ok, true);
  });

  test("tracked stock blocks quantities above what is left", () => {
    assert.strictEqual(checkStock(5, 5).ok, true);
    const short = checkStock(2, 3);
    assert.strictEqual(short.ok, false);
    assert.match(short.message, /Insufficient stock/);
  });
});

describe("Confirm idempotency intent", () => {
  test("same UTR is a no-op", () => {
    assert.deepStrictEqual(
      resolveConfirmIntent("412345678901", "412345678901", "PENDING_VERIFICATION"),
      { action: "noop" },
    );
  });

  test("a different UTR conflicts", () => {
    assert.deepStrictEqual(
      resolveConfirmIntent("412345678901", "412345678902", "PENDING_VERIFICATION"),
      { action: "conflict" },
    );
  });

  test("only awaiting orders can transition", () => {
    assert.deepStrictEqual(
      resolveConfirmIntent(undefined, "412345678901", "AWAITING_PAYMENT"),
      { action: "transition" },
    );
    assert.deepStrictEqual(
      resolveConfirmIntent(undefined, "412345678901", "CONFIRMED"),
      { action: "invalid" },
    );
  });
});

describe("Search input escaping", () => {
  test("escapes regex metacharacters without changing normal searches", () => {
    assert.strictEqual(escapeRegExp("real madrid"), "real madrid");
    assert.strictEqual(new RegExp(escapeRegExp("("), "i").test("("), true);
    assert.strictEqual(new RegExp(escapeRegExp("(a+)+$"), "i").test("(a+)+$"), true);
    assert.strictEqual(escapeRegExp("a.b*c?"), "a\\.b\\*c\\?");
  });

  test("query cap is 100 characters", () => {
    assert.strictEqual(MAX_QUERY_LENGTH, 100);
  });
});
