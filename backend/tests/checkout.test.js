import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { resolve } from "node:path";
import express from "express";
import mongoose from "mongoose";
import nodemailer from "nodemailer";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import products from "../routes/product.route.js";
import users from "../routes/user.route.js";
import orders from "../routes/order.route.js";
import Order from "../models/Orders.js";
import User from "../models/User.js";
import Product from "../models/Products.js";
import { expireReservations, updateOrderStatus } from "../services/reservation.service.js";

let db, server, base, buyer, other, admin, resetToken;
const adminEmail = "owner@example.test";
const customer = {
  fullName: "Test Buyer", email: "other@example.test", primaryPhone: "9000000000",
  streetColony: "Test Street", cityTown: "Test City", pincode: "682001", state: "Kerala",
};
const request = async (path, token, body, method = body ? "POST" : "GET") => {
  const response = await fetch(base + path, {
    method, headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, ...await response.json() };
};
const register = async (email) => {
  const data = { name: "Tester", email, password: "UniquePass-123" };
  assert.equal((await request("/users/register", null, data)).status, 200);
  const result = await request("/users/login", null, data);
  assert.equal(result.status, 200);
  assert.equal(result.user.isAdmin, false);
  return result.token;
};
const product = (stock) => Product.create({
  name: "Test kit", team: "Test", categories: ["Clubs"], sizes: ["S", "M"],
  images: ["https://example.test/kit"], description: "Test kit", price: 500, stock,
});
const payload = (item, orderId) => ({
  customer, orderId, totalAmount: 550, items: [{ id: item.id, size: "S", qty: 1 }],
});
const confirm = (id, token, upiUtr) =>
  request("/orders/" + id + "/confirm", token, { upiUtr }, "PATCH");
const stock = async (item) => (await Product.findById(item.id)).stock;

before(async () => {
  // Never load .env or use an external database, email provider or bot.
  Object.assign(process.env, {
    JWT_SECRET: "temporary-local-integration-test-secret", ADMIN_EMAILS: adminEmail,
    GMAIL_SCRIPT_URL: "", GMAIL_SCRIPT_SECRET: "", RESEND_API_KEY: "", SMTP_HOST: "example.test", SMTP_PORT: "587", SMTP_FROM: adminEmail,
    SMTP_USER: "test", SMTP_PASS: "test",
    MONGOMS_DOWNLOAD_DIR: resolve("node_modules/.cache/mongodb-binaries"),
  });
  nodemailer.createTransport = () => ({
    sendMail: async ({ text }) => { resetToken = text.match(/[a-f0-9]{64}/)[0]; },
  });
  db = await MongoMemoryReplSet.create({
    binary: { version: process.env.MONGOMS_VERSION || "7.0.24" },
    replSet: { count: 1 },
  });
  await mongoose.connect(db.getUri());
  await Promise.all([Order.init(), User.init(), Product.init()]);
  const app = express();
  app.use(express.json());
  app.use("/users", users);
  app.use("/products", products);
  app.use("/orders", orders);
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port;
  buyer = await register("buyer@example.test");
  other = await register(customer.email);
  const unverified = await register(adminEmail);
  assert.equal((await request("/orders/invalid/status", unverified, {}, "PATCH")).status, 403);
  const reset = await request("/users/forgot-password", null, { email: adminEmail });
  assert.equal(reset.status, 200);
  assert.ok(resetToken && !JSON.stringify(reset).includes(resetToken));
  const change = { token: resetToken, newPassword: "NewPassword-12345" };
  const attempts = await Promise.all([1, 2].map(() => request("/users/reset-password", null, change)));
  assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 400]);
  assert.equal((await request("/users/me", unverified)).status, 401);
  const login = await request("/users/login", null, { email: adminEmail, password: change.newPassword });
  assert.equal(login.user.isAdmin, true);
  admin = login.token;
});

after(async () => {
  if (server) await new Promise((done) => server.close(done));
  await mongoose.disconnect();
  await db?.stop();
});

test("admin removal applies on the next request", async () => {
  process.env.ADMIN_EMAILS = "";
  try {
    assert.equal((await request("/users/me", admin)).user.isAdmin, false);
  } finally {
    process.env.ADMIN_EMAILS = adminEmail;
  }
});

test("checkout, refresh, duplicate UTR submission and concurrent rejection", async () => {
  const kit = await product(1);
  const body = payload(kit, "JT-TEST1");
  assert.equal((await request("/orders", null, body)).status, 401);
  assert.equal((await request("/orders", buyer, { ...body, upiUtr: "123456789012" })).status, 400);
  assert.equal((await request("/orders/quote", buyer, {
    items: [...body.items, { ...body.items[0], size: "M" }], state: "Kerala",
  })).status, 409);
  assert.equal((await request("/orders/quote", buyer, { items: body.items, state: "Kerala" })).totalAmount, 550);
  const created = await request("/orders", buyer, body);
  assert.equal(created.status, 201);
  assert.equal(await stock(kit), 0);
  const id = created.order._id;
  assert.equal((await request("/products/" + kit.id, admin, { stock: 1, expectedStock: 1 }, "PUT")).status, 409);
  assert.equal((await request("/orders", buyer, { ...body, orderId: "JT-SECOND" })).status, 409);
  assert.equal((await request("/orders", buyer, body)).order._id, id);
  assert.equal((await request("/orders?mine=true", buyer)).orders[0].activeHold, true);
  assert.equal((await request("/orders", other)).orders.length, 0);
  assert.equal((await confirm(id, other, "123456789012")).status, 404);
  const submits = await Promise.all([1, 2].map(() => confirm(id, buyer, "123456789012")));
  assert.deepEqual(submits.map((r) => r.status), [200, 200]);
  assert.equal((await confirm(id, buyer, "123456789013")).status, 409);
  assert.equal(await stock(kit), 0);
  const rejects = await Promise.all([
    request("/orders/" + id + "/status", admin, { status: "REJECTED" }, "PATCH"),
    updateOrderStatus({ _id: id }, "REJECTED", { by: "TELEGRAM_BOT" }),
  ]);
  assert.equal(rejects.filter((r) => r.ok || r.success).length, 1);
  assert.equal(await stock(kit), 1);
});

test("last unit has a single winner and expiry returns it exactly once", async () => {
  const kit = await product(1);
  const attempts = await Promise.all([buyer, other].map((token, i) =>
    request("/orders", token, payload(kit, "JT-RACE" + i))));
  assert.deepEqual(attempts.map((r) => r.status).sort(), [201, 409]);
  assert.equal(await stock(kit), 0);
  const winner = attempts.findIndex((r) => r.status === 201);
  const id = attempts[winner].order._id;
  await Order.updateOne({ _id: id }, { reservationExpiresAt: new Date(0) });
  await Promise.all([expireReservations(), expireReservations()]);
  assert.equal((await confirm(id, [buyer, other][winner], "123456789014")).status, 409);
  assert.equal((await Order.findById(id)).paymentStatus, "EXPIRED");
  assert.equal(await stock(kit), 1);
});

test("duplicate order rolls back the debit, repeated UTR cannot consume another hold", async () => {
  const kit = await product(3);
  const body = payload(kit, "JT-ROLLBACK");
  const first = await request("/orders", buyer, body);
  assert.equal((await request("/orders", other, body)).status, 409);
  assert.equal(await stock(kit), 2);
  const id = first.order._id;
  assert.equal((await confirm(id, buyer, "123456789012")).status, 409);
  assert.equal((await Order.findById(id)).activeHold, true);
  assert.equal((await confirm(id, buyer, "123456789015")).status, 200);
  for (const status of ["CONFIRMED", "SHIPPED", "DELIVERED"]) {
    assert.equal((await request("/orders/" + id + "/status", admin, { status }, "PATCH")).status, 200);
  }
  assert.equal(await stock(kit), 2);
});

test("expired checkout cannot confirm before the sweeper runs", async () => {
  const kit = await product(1);
  const { order } = await request("/orders", buyer, payload(kit, "JT-LATE"));
  await Order.updateOne({ _id: order._id }, { reservationExpiresAt: new Date(0) });
  assert.equal((await confirm(order._id, buyer, "123456789017")).status, 409);
  assert.equal(await stock(kit), 1);
  assert.equal((await Order.findById(order._id)).paymentStatus, "EXPIRED");
});

test("password change revokes current and previous tokens", async () => {
  const result = await request("/users/change-password", buyer, {
    currentPassword: "UniquePass-123", newPassword: "NewPassword-12345",
  });
  assert.equal(result.status, 200);
  assert.equal((await request("/orders", buyer)).status, 401);
});
