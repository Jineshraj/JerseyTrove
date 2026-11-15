import { test, describe } from "node:test";
import assert from "node:assert";
import { calculateShippingFee } from "../routes/order.route.js";

describe("Order Shipping Calculation", () => {
  test("calculates Kerala shipping as 50", () => {
    assert.strictEqual(calculateShippingFee("Kerala"), 50);
  });

  test("calculates Tamil Nadu shipping as 60", () => {
    assert.strictEqual(calculateShippingFee("Tamil Nadu"), 60);
  });

  test("calculates Karnataka, Andhra Pradesh, Telangana as 70", () => {
    assert.strictEqual(calculateShippingFee("Karnataka"), 70);
    assert.strictEqual(calculateShippingFee("Andhra Pradesh"), 70);
    assert.strictEqual(calculateShippingFee("Telangana"), 70);
  });

  test("calculates other states as 80", () => {
    assert.strictEqual(calculateShippingFee("Maharashtra"), 80);
    assert.strictEqual(calculateShippingFee("Delhi"), 80);
    assert.strictEqual(calculateShippingFee("West Bengal"), 80);
  });
});
