import { test } from "node:test";
import assert from "node:assert/strict";
import { mockGoogle } from "../scripts/mock-google.mjs";
import { googleSetupId, sendGoogleReset } from "../services/googleMail.service.js";

const key = "a".repeat(64);
const url = "https://script.google.com/macros/s/local-test-script/exec";
const token = "c".repeat(64);

test("Only a deployed Google web app with a valid key is eligible", () => {
  process.env.GMAIL_SCRIPT_SECRET = key;
  for (const value of ["", url + "?extra", url.replace("/exec", "/dev"), url.replace(".com/", ".com.example/")]) {
    process.env.GMAIL_SCRIPT_URL = value;
    assert.equal(googleSetupId(), null);
  }
  process.env.GMAIL_SCRIPT_URL = url;
  const id = googleSetupId();
  assert.ok(id);
  process.env.GMAIL_SCRIPT_SECRET = "b".repeat(64);
  assert.notEqual(googleSetupId(), id);
});

test("Wrong receiver only gets a probe with no token or email", async t => {
  Object.assign(process.env, { GMAIL_SCRIPT_URL: url, GMAIL_SCRIPT_SECRET: key });
  const google = mockGoogle("d".repeat(64));
  t.mock.method(globalThis, "fetch", google.fetch);
  await assert.rejects(sendGoogleReset("test@example.test", token), /Google mail failed/);
  assert.equal(google.inbox.length, 0);
  assert.equal(google.requests.length, 1);
  assert.doesNotMatch(google.requests[0], /example\.test|c{64}|a{64}/);
});

test("Script accepts signed mail once and rejects tampering, multiple recipients and exhausted quota", async t => {
  Object.assign(process.env, { GMAIL_SCRIPT_URL: url, GMAIL_SCRIPT_SECRET: key });
  const google = mockGoogle(key);
  t.mock.method(globalThis, "fetch", google.fetch);
  assert.equal(await sendGoogleReset("test@example.test", token), true);
  assert.equal(google.inbox[0].to, "test@example.test");
  assert.ok(google.inbox[0].body.includes(token));
  const request = google.requests.at(-1);
  assert.deepEqual(JSON.parse(google.post(request)), {});
  assert.deepEqual(JSON.parse(google.post(request.replace("test@", "other@"))), {});
  await assert.rejects(sendGoogleReset("a@b.test,c@d.test", token));
  google.mail.getRemainingDailyQuota = () => 0;
  await assert.rejects(sendGoogleReset("test@example.test", token));
  assert.equal(google.inbox.length, 1);
});
