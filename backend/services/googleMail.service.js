import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";

const urlPattern = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{15,}\/exec$/;

// Changing the receiver or key requires fresh proof of inbox access.
export function googleSetupId() {
  const url = process.env.GMAIL_SCRIPT_URL?.trim();
  const key = process.env.GMAIL_SCRIPT_SECRET?.trim();
  if (!urlPattern.test(url) || !/^[a-f0-9]{64}$/.test(key)) return null;
  return createHash("sha256").update(url + ":" + key).digest("hex");
}

let checkedSetup;
async function request(action, fields = {}) {
  const key = process.env.GMAIL_SCRIPT_SECRET.trim();
  const sign = (value) => createHmac("sha256", key).update(value).digest("base64");
  const nonce = randomUUID();
  const payload = JSON.stringify({ action, at: Date.now(), nonce, ...fields });
  const signal = AbortSignal.timeout(20000);
  let response = await fetch(process.env.GMAIL_SCRIPT_URL.trim(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ payload, signature: sign(payload) }),
    redirect: "manual",
    signal,
  });
  // ContentService serves the result on a separate host. Never forward the POST.
  if ([302, 303].includes(response.status)) {
    const location = new URL(response.headers.get("location"));
    if (location.origin !== "https://script.googleusercontent.com" ||
        location.pathname !== "/macros/echo") throw new Error("Unexpected redirect");
    response = await fetch(location, { redirect: "error", signal });
  }
  if (!response.ok) throw new Error("Script unavailable");
  const result = await response.json();
  const expected = Buffer.from(sign("ok:" + nonce));
  const receipt = Buffer.from(typeof result?.receipt === "string" ? result.receipt : "");
  if (receipt.length !== expected.length || !timingSafeEqual(receipt, expected)) {
    throw new Error("Invalid receipt");
  }
}

export async function sendGoogleReset(to, token) {
  const id = googleSetupId();
  if (!id) return false;
  try {
    if (checkedSetup !== id) {
      await request("check");
      checkedSetup = id;
    }
    await request("reset", { to, token });
    return true;
  } catch {
    checkedSetup = undefined;
    // Keep provider responses, addresses, URLs and tokens out of logs.
    throw new Error("Google mail failed. Check the web app deployment, script property and quota.");
  }
}
