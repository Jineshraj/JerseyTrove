// JerseyTrove — paste this file into a new standalone Google Apps Script.
// Set GMAIL_SCRIPT_SECRET in Project Settings > Script Properties. Keep it out of the code.
function doPost(e) {
  try {
    const key = PropertiesService.getScriptProperties().getProperty("GMAIL_SCRIPT_SECRET");
    if (!/^[a-f0-9]{64}$/.test(key)) return reply_({});
    const { payload, signature } = JSON.parse(e.postData.contents);
    if (typeof payload !== "string" || payload.length > 1024 ||
        !matches_(sign_(payload, key), signature)) return reply_({});

    const { action, at, nonce, to, token } = JSON.parse(payload);
    if (!Number.isFinite(at) || Math.abs(Date.now() - at) > 120000 ||
        !/^[a-f0-9-]{36}$/.test(nonce)) return reply_({});
    if (action !== "check" && action !== "reset") return reply_({});
    if (action === "reset" && (typeof to !== "string" || to.length > 254 ||
        !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(to) ||
        !/^[a-f0-9]{64}$/.test(token))) return reply_({});

    const lock = LockService.getScriptLock();
    if (!lock.tryLock(5000)) return reply_({});
    try {
      const cache = CacheService.getScriptCache();
      if (cache.get(nonce)) return reply_({});
      cache.put(nonce, "used", 300);
    } finally {
      lock.releaseLock();
    }
    if (MailApp.getRemainingDailyQuota() < 1) return reply_({});
    if (action === "reset") {
      MailApp.sendEmail({
        to: to,
        name: "JerseyTrove",
        subject: "JerseyTrove password reset",
        body: "Paste this code into step 2 of the JerseyTrove password reset page.\n\n" +
          token + "\n\nThis code expires in 15 minutes. Never share it with anyone.\n" +
          "If you did not request this reset, ignore this email."
      });
    }
    return reply_({ receipt: sign_("ok:" + nonce, key) });
  } catch (error) {
    return reply_({});
  }
}

function sign_(value, key) {
  return Utilities.base64Encode(
    Utilities.computeHmacSha256Signature(value, key, Utilities.Charset.UTF_8)
  );
}

function matches_(expected, actual) {
  if (typeof actual !== "string" || actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ actual.charCodeAt(i);
  }
  return diff === 0;
}

function reply_(result) {
  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}
