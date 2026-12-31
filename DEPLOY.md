# JerseyTrove Deployment Guide

Targets are fixed for this phase: **frontend on Vercel**, **backend on Railway**.
Do not switch providers in this phase.

## 1. Prerequisites

- Node `>=22.12.0` (the repo ships `.nvmrc` with `22`; run `nvm use`).
- A MongoDB Atlas replica set or sharded cluster with transaction support. A standalone MongoDB server cannot accept checkout.
- A working transactional email provider. Every store administrator must complete the email reset flow once after this upgrade.
- The backend `.env` values from `backend/.env.example`.
- The frontend values from `frontend/.env.example`.
- Telegram bot token and admin chat id(s) for order alerts.

No secret values belong in this repository. Set every value in the hosting
provider's environment settings.

### Upgrade checklist

1. Before upgrading, review existing unpaid orders and reconcile any transfers already received. Older orders without a hold cannot resume checkout. Keep a backup and verify it can be restored.
2. Revoke the previously exposed Telegram token in BotFather and configure the replacement in Railway. Never send a token in chat, a commit or a screenshot. Confirm the new bot can notify the intended private admin chats.
3. Use a random JWT secret of at least 32 bytes. Rotate it through Railway's secret settings. This release also invalidates pre-upgrade sessions. Deploy both apps in the same maintenance window.
4. Configure the owner inbox in `ADMIN_EMAILS` and test email delivery. Register the owner account if needed. Use **Forgot Password** and the code delivered to that inbox, then sign in with the new password. Legacy admin flags do not grant access. Removing an address from the allowlist takes effect on the next request after the service reloads.
5. Confirm the database account may build indexes. Startup checks the database topology, initializes the order indexes and processes overdue holds before reporting ready. If an old UTR index conflicts, inspect duplicates and back up the collection before any migration. Do not drop indexes to bypass startup checks.

## 2. Backend on Railway

1. Create a Railway service from the `backend/` directory (root directory
   `backend`).
2. Railway uses `backend/railway.json`:
   - build: Railpack installs dependencies from the backend lockfile automatically
   - start: `npm start` (`node index.js`)
   - health check: `/health`
3. Set these variables in the Railway service (from `backend/.env.example`):
   - `MONGO_URI`
   - `JWT_SECRET`
   - `ADMIN_UPI_IDS` (or legacy `ADMIN_UPI_ID`)
   - `ADMIN_EMAILS`
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_UPLOAD_PRESET`
   - `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_CHAT_ID`
   - For Gmail over HTTPS, follow the [Apps Script setup](#gmail-via-google-apps-script) below.
   - Alternatively, use `RESEND_API_KEY` with `SMTP_FROM` set to an address on a verified Resend domain. Set the key only in the Railway service.
   - For SMTP on Railway Pro or higher, omit the Resend key and set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`.
   - `ALLOW_CATALOG_ONLY=true` allows browsing when no provider is configured. Payments, orders and the bot stay disabled. Check `/api/config/store` for the active mode.
   - `GEMINI_API_KEY`
   - `CORS_ORIGIN` — the exact Vercel URL, for example
     `https://jerseytrove.vercel.app` (comma-separate multiple origins)
   - `NODE_ENV=production`
   - `TRUST_PROXY=1` (Railway runs behind a reverse proxy)
   - `PORT` is set by Railway automatically; do not hardcode it in production.
4. **Fail-fast behaviour:** with `NODE_ENV=production`, the backend refuses to
   start if `CORS_ORIGIN` is unset. It also refuses to start without
   `MONGO_URI`, `JWT_SECRET` or `ADMIN_UPI_IDS`. Production additionally requires mail configuration for checkout, a non-empty admin allowlist and a JWT secret of at least 32 bytes.
5. Confirm the deploy: `GET https://<railway-domain>/health` must return
   `{ "ok": true, "db": "connected", "uptime": ... }`. A live server with a dead
   database returns HTTP 503 and `"db": "disconnected"`.
6. The backend retries MongoDB five times with exponential backoff (1s, 2s, 4s,
   8s, 16s) before exiting.
7. **Keep the Telegram bot on a single backend instance.** Multi-photo album
   grouping uses an in-memory `mediaGroupMap` in `backend/services/telegram.service.js`.
   If Railway scales to multiple replicas, album parts can land on different
   instances and fail to group. Keep one replica while the bot is enabled.

### Gmail via Google Apps Script

1. Sign in to the sender account at [Apps Script](https://script.google.com/home), create a standalone project, replace the contents of Code.gs with [the mail script](backend/google/Code.gs) and save. Restrict project edit access to trusted operators.
2. Use the same private `GMAIL_SCRIPT_SECRET` in Railway and **Project Settings → Script Properties**. For a fresh install generate 32 random bytes as 64 lowercase hex characters. Keep this value out of source, Vercel and chat.
3. Choose **Deploy → New deployment → Web app**, execute as **Me** and grant **Anyone** access so Railway can POST without a Google login. Authorize sending mail. The script accepts only signed, recent requests and sends a fixed password reset message. A browser GET does not test this endpoint.
4. Set `GMAIL_SCRIPT_URL` to the deployed HTTPS link ending in `/exec` on Railway. Deploy the variable changes. With `mailSetup: true`, only the approved owner registration and password reset flow is available alongside the catalog.
5. Open `/signup` on the storefront with an address in `ADMIN_EMAILS`, or go straight to `/forgot-password` for an existing owner. Request a token, check the inbox and spam, then enter the token and a new password within 15 minutes. This opens checkout, enables the bot and persists verification for the current URL and key. A new URL or key requires verification again.
6. If email fails, check the current deployed version, public access, property name, matching key, sender authorization and [Apps Script quotas](https://developers.google.com/apps-script/guides/services/quotas). The reset page intentionally does not disclose whether an address is registered. Quota exhaustion after activation can delay resets and does not close checkout.

## 3. Frontend on Vercel

1. Import the repository into Vercel and set the project root to `frontend/`.
2. Framework preset: Vite. Build command: `npm run build`. Output: `dist`.
3. **Before the first build**, add the environment variable `VITE_API_URL` to
   the Vercel project (Production and Preview) and set it to the Railway backend
   origin, for example `https://jerseytrove-backend.up.railway.app`.
   `VITE_*` values are inlined at build time, so changing this later requires a
   redeploy.
4. `frontend/vercel.json` rewrites all client-side routes to `index.html`, so
   `/orders`, `/product/:id`, `/cart` and `/admin` survive a page refresh.
5. The `prebuild` step (`frontend/scripts/check-env.mjs`) fails the build if
   `VITE_API_URL` is missing, malformed, uses HTTP or points at localhost. A production
   build must never bake in `http://localhost:5000`.
6. Other frontend variables (from `frontend/.env.example`):
   - `VITE_CLOUDINARY_CLOUD_NAME`
   - `VITE_CLOUDINARY_UPLOAD_PRESET`
   - `VITE_STORE_WHATSAPP`

Local production builds also need a non-localhost `VITE_API_URL`, for example:

```powershell
$env:VITE_API_URL="https://api.example.com"; npm run build
```

`npm run dev` is unaffected by the prebuild check.

## 4. CI

`.github/workflows/ci.yml` runs:

- frontend: `npm ci`, `npm run lint`, `npm test`, `npm run build` with the
  build-time placeholder `VITE_API_URL: https://api.example.com` (the
  placeholder only satisfies the prebuild check; production uses the real URL).
- backend: `npm ci`, `npm test`, then `npm run test:e2e` with the frontend dependencies and Chrome installed.

Both backend test commands use a temporary, local MongoDB replica set. The first run downloads MongoDB into the backend dependency cache unless `MONGOMS_SYSTEM_BINARY` points to a compatible local binary. The Chrome test uses port 5189, a test payment address and a synthetic UTR. It sends no money.

Both jobs use Node 22, matching `engines.node` in all three `package.json` files.

## 5. Verification checklist after deploy

1. Open the Vercel site and refresh a client-side route (for example `/orders`)
   to verify the SPA rewrite.
2. `GET /health` on Railway returns `ok: true` and `db: "connected"`.
3. Use a staging account and a test product. Check that stock falls when the QR appears. Reload the page and open My Orders. Resume with the existing order ID and submit the staging UTR once. Check that inventory stays unchanged on submission. In a separate test let the hold expire and confirm stock returns. Never use synthetic references for live settlement.
4. Confirm the order appears in the admin dashboard and the Telegram alert
   arrives (or the dashboard shows the "Telegram alert failed" badge).
5. Ask the owner to verify the payment, then move the order through
   `CONFIRMED → SHIPPED → DELIVERED`.

## 6. MongoDB Atlas backups (owner step)

**Status: not verifiable from this repository.** The builder did not have
access to the production Atlas cluster, so this must be confirmed by the owner.

Owner action: open Atlas → Cluster → Backup and confirm that cloud backups are
enabled, then record the retention window here or in the owner's runbook. If
backups are disabled, enable them before taking real orders. The backend code
cannot turn Atlas backups on.

## 7. Error tracking (optional)

Structured JSON logs (timestamp, level, message, request method/path/status) are
the Phase 3 baseline. Sentry is optional:

- If `SENTRY_DSN` is unset, the backend starts normally and logs a one-line
  warning that error tracking is disabled.
- To enable Sentry, set `SENTRY_DSN` and add the SDK in `backend/`:

  ```powershell
  cd backend
  npm install @sentry/node
  ```

  `backend/index.js` already loads `@sentry/node` dynamically when the DSN is
  present and captures unhandled request errors. Without the SDK installed, the
  app still starts and logs that error tracking is unavailable.

## 8. Operations

See `OPS.md` for the manual UPI verification runbook, order status meanings,
refund handling, and the daily reconciliation steps.

## 9. Single-instance constraint (Telegram bot)

Run the Railway backend as a **single instance** (`replicas = 1`):

- `backend/services/telegram.service.js` stores `mediaGroupMap` **in memory** to
  collect multi-photo Telegram albums before parsing and uploading them. Running
  multiple backend instances would split album updates across processes (and
  cause competing Telegram bot polling).
- Do not scale the backend horizontally until `mediaGroupMap` (and bot update
  coordination) is moved to an external store such as Redis.
