import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

// Run the deployable script with local substitutes for Google services.
export function mockGoogle(key) {
  const inbox = [], cache = new Map(), requests = [];
  const context = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => key }) },
    Utilities: {
      Charset: { UTF_8: "utf8" },
      computeHmacSha256Signature: (data, secret) => createHmac("sha256", secret).update(data).digest(),
      base64Encode: bytes => bytes.toString("base64"),
    },
    CacheService: { getScriptCache: () => ({ get: id => cache.get(id), put: id => cache.set(id, true) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    MailApp: { getRemainingDailyQuota: () => 100, sendEmail: msg => inbox.push(msg) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: json => ({ setMimeType: () => json }) },
  };
  runInNewContext(readFileSync(new URL("../google/Code.gs", import.meta.url), "utf8"), context);
  const post = contents => context.doPost({ postData: { contents } });
  const localFetch = globalThis.fetch;
  let result;
  const fetch = async (url, options) => {
    if (String(url).startsWith("http://127.0.0.1:")) return localFetch(url, options);
    if (String(url) === "https://script.googleusercontent.com/macros/echo" && !options.body) {
      return new Response(result);
    }
    if (url !== process.env.GMAIL_SCRIPT_URL) throw new Error("Unexpected external request");
    requests.push(options.body);
    result = post(options.body);
    return Response.redirect("https://script.googleusercontent.com/macros/echo", 302);
  };
  return { fetch, inbox, post, requests, mail: context.MailApp };
}
