import { test, describe, before, after } from "node:test";
import assert from "node:assert";
import { protect, adminOnly } from "../middleware/protect.js";

const createResponse = () => {
  const response = {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return response;
};

describe("Auth middleware", () => {
  const originalSecret = process.env.JWT_SECRET;

  before(() => {
    process.env.JWT_SECRET = "phase3-test-secret";
  });

  after(() => {
    if (originalSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalSecret;
    }
  });

  test("protect rejects a missing token with 401", async () => {
    const req = { headers: {} };
    const res = createResponse();
    let nextCalled = false;

    await protect(req, res, () => {
      nextCalled = true;
    });

    assert.strictEqual(nextCalled, false);
    assert.strictEqual(res.statusCode, 401);
    assert.strictEqual(res.body.success, false);
  });

  test("protect rejects an invalid token with 401", async () => {
    const req = { headers: { authorization: "Bearer not-a-real-token" } };
    const res = createResponse();
    let nextCalled = false;

    await protect(req, res, () => {
      nextCalled = true;
    });

    assert.strictEqual(nextCalled, false);
    assert.strictEqual(res.statusCode, 401);
    assert.strictEqual(res.body.success, false);
  });

  test("adminOnly rejects a non-admin with 403", () => {
    const req = { user: { isAdmin: false } };
    const res = createResponse();
    let nextCalled = false;

    adminOnly(req, res, () => {
      nextCalled = true;
    });

    assert.strictEqual(nextCalled, false);
    assert.strictEqual(res.statusCode, 403);
    assert.strictEqual(res.body.success, false);
  });

  test("adminOnly allows an admin", () => {
    const req = { user: { isAdmin: true } };
    const res = createResponse();
    let nextCalled = false;

    adminOnly(req, res, () => {
      nextCalled = true;
    });

    assert.strictEqual(nextCalled, true);
    assert.strictEqual(res.statusCode, null);
  });
});
