# JerseyTrove — Phase 1 Builder Brief (security hardening)

For the builder agent. Repo: https://github.com/Jineshraj/JerseyTrove, branch `main`.
Source audit: `JerseyTrove-production-audit-2026-11-19.md` (19 Nov 2026).
Prerequisite: **Phase 0 must be done and green first** (build, lint, tests, CI). Do not start this phase on a broken tree.

**Goal:** close the account-takeover hole properly, add the missing abuse protections, and remove the hardcoded fallbacks that silently route real money and uploads to personal accounts.
**Estimated effort:** ~1 day.

**User steps needed (flag these to the store owner, do not wait silently):**
1. **SMTP credentials** — password reset needs a real email channel (item 1). The owner must provide a Gmail app password (or another SMTP account) as env vars. Until then, item 5 of Phase 0 must not be deployed on its own.
2. **Telegram token revoke** — still user-only (BotFather + history purge). Separate from this brief, but it is still the standing blocker alongside this phase.

---

## Item 1 — Deliver reset tokens by email (SMTP) (half day)

**Where:**
- `backend/routes/user.route.js:165–196` (forgot-password handler)
- `frontend/src/pages/ForgotPassword.jsx:28–51` (step-1 copy)
- New: `backend/services/mailer.service.js` (or equivalent)
- `backend/.env.example` (new vars)

**What is wrong:** the reset token is correctly generated (32-byte random, SHA-256 hashed, 15-minute expiry) but has no delivery channel — that is why Phase 0 item 5 had to remove it from the API response. Without a channel, password reset does not work at all.

**Fix:**
1. Install `nodemailer` in `backend/`.
2. Add `backend/services/mailer.service.js` with a single `sendResetEmail(to, rawToken)` function using SMTP from env:
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
   - Suggested values for Gmail: host `smtp.gmail.com`, port `587`, user = the store Gmail address, pass = a Gmail **app password** (not the account password).
   - The email contains a reset link/token and the 15-minute expiry notice. Do not include anything else sensitive.
3. In the forgot-password handler, after saving the hashed token, call `sendResetEmail(user.email, rawResetToken)`. If sending fails, log the error (without the token) and still return the generic success response — do not leak whether the email exists or the send failed.
4. If SMTP env vars are **not** configured, the handler must still return the generic success response and log a warning (`"SMTP not configured — password reset email not sent"`). It must NEVER fall back to returning or logging the token.
5. Frontend: step-1 success copy becomes "If an account with that email exists, a reset token has been sent to it." Step 2 stays as-is (user pastes the token from the email).

**Acceptance:**
- End-to-end reset works using only the emailed token: request → email arrives → paste token → new password → login with the new password.
- `POST /api/users/forgot-password` response body contains no `resetToken` field (re-check after this ships).
- Server logs contain no raw token after a test reset (grep — zero matches).
- With SMTP vars unset, the endpoint still returns generic success and the token appears nowhere.

## Item 2 — Rate limiting (30 min)

**Where:** `backend/index.js`, `backend/package.json`

**What is wrong:** no `express-rate-limit` in deps or code; `/register`, `/login`, `/forgot-password`, `/reset-password` and order endpoints have no throttling or lockout.

**Fix:**
1. Install `express-rate-limit` in `backend/`.
2. Add a global limiter: 100 requests / 15 minutes / IP, applied to all `/api/*` routes.
3. Add a strict auth limiter on `/api/users/*`: 5 login attempts / 15 min / IP, 3 forgot-password requests / hour / IP, 5 reset-password attempts / hour / IP. Return `429` with a generic message (no per-account detail).
4. `app.set("trust proxy", 1)` — ONLY if the backend runs behind a proxy (Railway/Render). Add a code comment saying so; do not enable it for local dev without a proxy.

**Acceptance:**
- 6 rapid login attempts from one IP → 6th returns 429.
- 4 forgot-password requests in an hour from one IP → 4th returns 429.
- Normal use is unaffected.

## Item 3 — Helmet + generic error messages (15 min)

**Where:** `backend/index.js:26–36, 69–76`, `backend/package.json`

**What is wrong:** responses carry Express defaults including `X-Powered-By`; no `helmet` in deps. The central error handler returns `err.message` verbatim, and product POST/PUT return Mongoose `ValidationError` text in `details`.

**Fix:**
1. Install `helmet` in `backend/`. Add `app.use(helmet())` and `app.disable("x-powered-by")` before the routes.
2. Error handler: in production (`NODE_ENV === "production"`), return a generic `{ success: false, message: "Server Error" }` for 500s and log the real error server-side only. Keep detailed messages in development.
3. Product POST/PUT: do not return raw Mongoose validation text in `details` in production — return a generic validation message.

**Acceptance:**
- `curl -i` on any API route shows security headers (e.g. `X-Content-Type-Options`, `X-Frame-Options`) and no `X-Powered-By`.
- Triggering a 500 in production returns the generic message; the real error is in the server log only.

## Item 4 — JWT hardening (1 hour)

**Where:**
- `backend/routes/user.route.js:67–68` (register) and `:133–134` (login) — `expiresIn: "30d"`
- `backend/middleware/protect.js:27` — `jwt.verify(token, process.env.JWT_SECRET)`
- `frontend/src/utils/api.js` — `apiFetch`
- `frontend/src/context/AuthContext.jsx` — load/validate stored auth

**What is wrong:** 30-day tokens with no revocation (only rotating `JWT_SECRET` invalidates them), stored in localStorage (XSS-stealable). No code checks expiry; a repo-wide grep for `401` in `frontend/src` finds nothing — an expired token fails silently and `Orders.jsx` renders "No active orders".

**Fix:**
1. Change `expiresIn` from `"30d"` to `"7d"` at both sign sites.
2. Pin the algorithm in `jwt.verify`: `jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] })`.
3. Frontend: in `apiFetch`, on a 401 response, clear `jt_auth` from localStorage and redirect to `/login`. On app load, decode the stored token's `exp` and discard it if expired instead of sending it.
4. **Out of scope for this phase (note, do not build it here):** full refresh-token rotation with httpOnly cookies. That is a larger change; 7-day expiry + 401 handling is the Phase 1 bar.

**Acceptance:**
- New logins receive a token expiring in 7 days (decode the JWT to check `exp`).
- An expired/old token hitting any protected route returns 401, the frontend clears auth and redirects to `/login` instead of showing an empty list.
- `jwt.verify` rejects a token signed with a different algorithm.

## Item 5 — UTR validation + uniqueness (30 min)

**Where:**
- `backend/routes/order.route.js:227–230` (stores `upiUtr` verbatim, trim only)
- `backend/models/Orders.js:56` (comment promises "12-digit UPI transaction reference", validates nothing)
- `frontend/src/components/checkout/UpiPaymentModal.jsx` (label says "12-Digit UPI Transaction ID / UTR" but only enforces `length < 6`, `maxLength={22}`)

**What is wrong:** a fabricated or reused UTR can be pasted across many orders; there is no way to tell a real payment from a made-up reference.

**Fix:**
1. Backend: validate `upiUtr` against `/^\d{12}$/` when provided; reject anything else with 400. (Keep it optional at order creation if the current flow allows empty UTR — validate only when non-empty.)
2. Backend: add a unique sparse index on `upiUtr` in the Orders model. A duplicate UTR → 400 with "This UTR has already been used for another order."
3. Frontend: enforce the same rule in the modal — exactly 12 digits, `maxLength={12}`, pattern validation, clear error message. Do not accept letters.

**Acceptance:**
- Submitting a UTR of `12345` or `abcdefghijkl` → 400 / form error.
- Submitting the same valid 12-digit UTR on a second order → 400.
- A valid unused 12-digit UTR → order created normally.

## Item 6 — Admin demotion + one-off stale-admin cleanup (30 min)

**Where:** `backend/routes/user.route.js:119–126` (login sync)

**What is wrong:** login sync only upgrades (`if (shouldBeAdmin && !user.isAdmin)`). There is no downgrade branch and no admin-management route, so accounts wrongly upgraded before `d2c652a` keep `isAdmin: true` until the DB is edited directly.

**Fix:**
1. Mirror the branch: `if (!shouldBeAdmin && user.isAdmin) { user.isAdmin = false; await user.save(); }` — sync both directions from the `ADMIN_EMAILS` allowlist on every login.
2. One-off cleanup (run once against the production DB, after the code ships): set `isAdmin: false` for every user whose email is NOT in the current `ADMIN_EMAILS` allowlist. Example shape (fill the allowlist from the env value at run time, do not hardcode emails in the repo):
   ```js
   db.users.updateMany(
     { email: { $nin: ["<admin email from ADMIN_EMAILS>"] }, isAdmin: true },
     { $set: { isAdmin: false } }
   );
   ```
   Run it, verify the count of changed documents, and report the count — do not run it blind.

**Acceptance:**
- An account removed from `ADMIN_EMAILS` loses admin on next login.
- After the cleanup, no user outside the allowlist has `isAdmin: true` (verify with a DB query).

## Item 7 — Remove hardcoded fallbacks (fail fast) (30 min)

**Where:**
- `backend/index.js:46–57` — `/api/config/upi`: `(process.env.ADMIN_UPI_IDS || process.env.ADMIN_UPI_ID || "jineshr101@okaxis")`, and `upiIds[0] || "jineshr101@okaxis"` in the response.
- `frontend/src/components/checkout/UpiPaymentModal.jsx:10,11,37` — hardcoded VPA in `useState` fallbacks.
- `frontend/src/utils/cloudinary.js:1–2` — `import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "<hardcoded>"`, same for the upload preset.

**What is wrong:** a misconfigured deploy silently routes real customer money to a personal VPA and silently uploads to the real Cloudinary account instead of failing. Anyone can also extract the unsigned Cloudinary preset from the public bundle and upload arbitrary images to the store's account.

**Fix:**
1. Backend: fail startup if neither `ADMIN_UPI_IDS` nor `ADMIN_UPI_ID` is set (throw, same as the existing `MONGO_URI`/`JWT_SECRET` fail-fast). Remove the hardcoded VPA fallback from the endpoint entirely — if the env is missing the server should not have started.
2. Frontend UPI modal: remove the hardcoded VPA fallbacks. If `/api/config/upi` returns no UPI IDs, block checkout with a visible error ("Payment configuration missing — please contact support") instead of showing a QR.
3. Cloudinary: remove the hardcoded cloud-name/preset fallbacks in `cloudinary.js`. The `throw new Error("Cloudinary configuration missing ...")` already exists — keep it; it should now actually trigger when env is missing.
4. Cloudinary console (manual step, note it for the owner): restrict the unsigned upload preset — allowed formats, max file size, fixed upload folder.

**Acceptance:**
- With `ADMIN_UPI_IDS`/`ADMIN_UPI_ID` unset, the backend refuses to start with a clear error.
- With the VITE Cloudinary vars unset, an admin upload attempt throws the configuration error instead of uploading.
- With a correct env, checkout and admin upload work exactly as before.

## Item 8 — Document the env vars (15 min)

**Where:** `backend/.env.example`, `frontend/.env.example`, root `README.md`

**What is wrong:** `ADMIN_UPI_IDS` (and the legacy `ADMIN_UPI_ID`) are missing from `backend/.env.example`; the new `SMTP_*` vars from item 1 are undocumented; `VITE_*` vars appear nowhere in either README.

**Fix:** add every variable the code actually reads, with a one-line comment each: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `ADMIN_UPI_IDS` (+ `ADMIN_UPI_ID` marked legacy), and all `VITE_*` vars. Remove any documented var the code no longer reads.

**Acceptance:** a fresh clone can be configured from the `.env.example` files + README alone, with no guessing.

---

## Do NOT do in this phase

- Do not change order pricing, shipping, totals, or the UPI/QR flow — that is Phase 2 (Qraft patch + server-authoritative totals).
- Do not weaken the `ADMIN_EMAILS` exact-match allowlist, and do not reintroduce any `.includes("admin")` logic.
- Do not return or log the raw reset token through any channel (response, log, Telegram message, query param).
- Do not build refresh-token rotation / httpOnly-cookie auth here — noted as follow-up, not Phase 1.
- Do not change the Telegram bot's admin-chat-ID allowlist behaviour.
- Do not commit any `.env` file or real credential, token, password, or app password. `.env.example` files only, placeholders only.

## Final acceptance checklist (all must pass before this phase is called done)

- [ ] Full password reset works end to end via email; token appears nowhere in responses or logs
- [ ] 6th rapid login from one IP → 429; 4th forgot-password in an hour → 429
- [ ] Security headers present; no `X-Powered-By`; production 500s are generic
- [ ] New tokens expire in 7 days; expired token → 401 → frontend clears auth and redirects to `/login`
- [ ] Non-12-digit UTR rejected; duplicate UTR rejected
- [ ] Removed-from-allowlist account loses admin on next login; stale-admin cleanup run and verified
- [ ] Backend refuses to start without UPI env; checkout blocks cleanly with no UPI config; Cloudinary upload throws without its env
- [ ] All env vars documented; `.env.example` files complete
- [ ] `npm run build` exits 0; `npm run lint` 0 errors; `npm test` passes; CI green on the PR
- [ ] `git status` shows no `.env` file staged; no secret values in the diff

## Sources checked

- `backend/routes/user.route.js:38–44, 67–68, 115–135, 165–235, 247–253`, `backend/middleware/protect.js:1–60`, `backend/index.js:26–36, 46–76`, `backend/routes/order.route.js:220–240, 266–278`, `backend/models/Orders.js:56`, `backend/models/User.js:15–18`, `backend/package.json` (no helmet/rate-limit/nodemailer), `frontend/src/utils/api.js`, `frontend/src/context/AuthContext.jsx`, `frontend/src/components/checkout/UpiPaymentModal.jsx:10,11,28–45`, `frontend/src/utils/cloudinary.js:1–2`. All verified 19 Nov 2026 at HEAD `08ef682`.
