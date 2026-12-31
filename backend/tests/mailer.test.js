import { test } from "node:test";
import assert from "node:assert/strict";
import { isEmailConfigured, sendResetEmail } from "../services/mailer.service.js";

test("Resend uses HTTPS and sends reset tokens only to the requested inbox", async (t) => {
  process.env.GMAIL_SCRIPT_URL = "";
  process.env.RESEND_API_KEY = "test-key";
  process.env.SMTP_FROM = "store@example.test";
  assert.equal(isEmailConfigured(), true);
  const send = t.mock.method(globalThis, "fetch", async () => ({ ok: true }));
  assert.equal(await sendResetEmail("buyer@example.test", "test-token"), true);
  const [url, options] = send.mock.calls[0].arguments;
  assert.equal(url, "https://api.resend.com/emails");
  assert.equal(options.headers.Authorization, "Bearer test-key");
  const message = JSON.parse(options.body);
  assert.deepEqual(message.to, ["buyer@example.test"]);
  assert.match(message.text, /test-token/);
  assert.equal(message.from, "store@example.test");
});
