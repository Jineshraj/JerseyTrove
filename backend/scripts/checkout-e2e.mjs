import { mockGoogle } from "./mock-google.mjs";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as pause } from "node:timers/promises";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import mongoose from "mongoose";
import { chromium } from "playwright-core";
import Product from "../models/Products.js";
import Order from "../models/Orders.js";

const frontend = resolve("../frontend");
const requireFrontend = createRequire(resolve(frontend, "package.json"));
const { createServer } = await import(pathToFileURL(requireFrontend.resolve("vite")));
process.env.MONGOMS_DOWNLOAD_DIR = resolve("node_modules/.cache/mongodb-binaries");
const db = await MongoMemoryReplSet.create({
  binary: { version: process.env.MONGOMS_VERSION || "7.0.24" },
  replSet: { count: 1 },
});
let api, vite, browser;
const localFetch = globalThis.fetch;
const owner = "owner@example.test";
try {
  // Real routes on loopback, fresh data, no real payment or external services.
  const origin = "http://127.0.0.1:5189";
  Object.assign(process.env, {
    NODE_ENV: "test", PORT: "0", MONGO_URI: db.getUri(), JWT_SECRET: "isolated-test-secret",
    CORS_ORIGIN: origin, ADMIN_UPI_IDS: "sandbox@example", TELEGRAM_BOT_TOKEN: "",
    SENTRY_DSN: "", ADMIN_EMAILS: owner, SMTP_HOST: "", TRUST_PROXY: "0",
    ALLOW_CATALOG_ONLY: "true", RESEND_API_KEY: "",
    GMAIL_SCRIPT_URL: "https://script.google.com/macros/s/local-test-script/exec",
    GMAIL_SCRIPT_SECRET: "b".repeat(64),
  });
  const google = mockGoogle(process.env.GMAIL_SCRIPT_SECRET);
  globalThis.fetch = google.fetch;
  ({ server: api } = await import("../index.js"));
  while (!api.listening) await pause(50);
  const backend = "http://127.0.0.1:" + api.address().port;
  for (let i = 0; i < 100; i++) {
    if ((await fetch(backend + "/health")).ok) break;
    await pause(100);
  }
  assert.equal((await fetch(backend + "/health")).status, 200);
  const email = "buyer@example.test";
  const password = "Checkout-Test-789";
  assert.equal((await fetch(backend + "/api/config/upi")).status, 503);
  const product = await Product.create({
    name: "Test Kit", team: "Test", description: "Local checkout test",
    price: 500, stock: 1, sizes: ["M"], images: [], categories: ["Clubs"],
  });

  process.env.VITE_API_URL = backend;
  vite = await createServer({
    root: frontend, envDir: false, server: { host: "127.0.0.1", port: 5189, strictPort: true },
  });
  await vite.listen();
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if ([origin, backend].includes(url.origin)) return route.continue();
    if (url.hostname === "api.postalpincode.in") return route.fulfill({ json: [] });
    return route.abort();
  });
  await page.goto(origin + "/signup");
  await page.locator("#name").fill("Test Owner");
  await page.locator("#email").fill(owner);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: /register/i }).click();
  await page.waitForURL(origin + "/forgot-password");
  await page.getByRole("button", { name: /send reset token/i }).click();
  const input = page.getByPlaceholder(/64-char/);
  await input.waitFor();
  assert.equal(google.inbox.length, 1);
  assert.equal(google.inbox[0].to, owner);
  assert.equal((await fetch(backend + "/api/config/upi")).status, 503);
  await input.fill(google.inbox[0].body.match(/[a-f0-9]{64}/)[0]);
  await page.locator("#newPassword").fill("NewOwnerPassword-456");
  await page.getByRole("button", { name: /confirm new password/i }).click();
  await page.waitForURL(origin + "/login");
  assert.equal((await fetch(backend + "/api/config/upi")).status, 200);
  console.log("Owner verification and checkout activation passed.");
  const registration = await fetch(backend + "/api/users/register", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Test Buyer", email, password }),
  });
  assert.equal(registration.status, 200);
  await page.locator("input[type=email]").fill(email);
  await page.locator("input[type=password]").fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(origin + "/");
  await page.goto(origin + "/product/" + product.id);
  await page.getByRole("button", { name: /buy now/i }).click();
  for (const [name, value] of Object.entries({
    customerName: "Test Buyer", email, mobileNumber: "9000000000",
    streetAddress: "Test Street", pincode: "682001", city: "Kochi",
  })) await page.locator("input[name=" + name + "]").fill(value);
  await page.getByRole("button", { name: /proceed to pay/i }).click();
  const qr = page.getByAltText("Scan to Pay UPI QR Code");
  assert.match(await qr.getAttribute("src"), /^data:image\/png/);
  assert.equal((await Product.findById(product.id)).stock, 0);
  const href = await page.getByRole("link", { name: /open mobile upi/i }).getAttribute("href");
  assert.equal(Number(new URL(href).searchParams.get("am")), 550);
  await page.reload();
  await page.getByRole("link", { name: /resume in my orders/i }).click();
  await page.getByRole("button", { name: /resume payment/i }).click();
  assert.equal(await qr.count(), 0);
  await page.locator("#upi-utr").fill("123456789012");
  await page.getByRole("button", { name: /i have paid/i }).click();
  await page.getByText(/verification in progress/i).first().waitFor();
  await page.reload();
  await page.getByText(/UTR: 123456789012/).waitFor();
  assert.equal(await Order.countDocuments(), 1);
  assert.equal((await Order.findOne()).paymentStatus, "PENDING_VERIFICATION");
  assert.equal((await Product.findById(product.id)).stock, 0);
  assert.deepEqual(errors, []);
  console.log("Mobile checkout, UPI QR, reload, UTR recovery and stock checks passed.");
} finally {
  globalThis.fetch = localFetch;
  await browser?.close();
  await vite?.close();
  if (api) await new Promise((done) => api.close(done));
  await mongoose.disconnect();
  await db.stop();
}
