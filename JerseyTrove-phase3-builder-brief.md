# JerseyTrove — Phase 3 Builder Brief (make it solid)

For the builder agent. Repo: https://github.com/Jineshraj/JerseyTrove, branch `main`.
Source audit: `JerseyTrove-production-audit-2026-11-19.md` (19 Nov 2026).

**Goal:** the app can be deployed repeatably, watched, and trusted under real load — stock, order status, search input and the database all stop being able to break it silently.
**Estimated effort:** ~1–2 days.

**Prerequisites — read before starting:**
- **Phase 0, Phase 1 and Phase 2 must be done and green first.** Phase 3 builds on them: the status machine in item 4 must include Phase 2's `AWAITING_PAYMENT` state, and the tests in item 6 cover Phase 2's confirm endpoint. The remote was checked 23 Nov 2026 and is still at `08ef682` — Phase 0/1/2 have not landed yet. Do not start Phase 3 on the old HEAD.
- **The Telegram token revoke + history purge (user-only) must happen before the builder starts.** The purge rewrites history; a builder clone made before it will diverge.
- **Deploy targets are already decided:** frontend on **Vercel**, backend on **Railway** (both named in the `.env.example` comments). Do not switch providers in this phase.

---

## Item 1 — Deployment config + runbook (2 hours)

**Where:** new files `vercel.json` (repo root or `frontend/`), `railway.json` or `Procfile` (`backend/`), `DEPLOY.md` (repo root). Code points: `frontend/src/utils/api.js:2` (`VITE_API_URL` falls back to `http://localhost:5000`), `backend/index.js:29–31` (CORS falls back to `http://localhost:5173`).

**What is wrong:** there is no deployment config for either tier — no `vercel.json`, `render.yaml`, `railway.json`, `Dockerfile`, `Procfile` or deploy doc. Targets exist only as comments in `.env.example` files. Two silent-failure traps: `VITE_API_URL` is **build-time** (Vite inlines `VITE_*` at build), so a production build without it bakes in `localhost:5000` and every API call fails in the deployed app; and CORS defaults to `localhost:5173` when `CORS_ORIGIN` is unset.

**Fix:**
1. **`vercel.json`** (frontend): SPA fallback rewrites so client-side routes (`/orders`, `/product/:id`, `/admin`) serve `index.html` instead of 404ing on refresh.
2. **`railway.json` or `Procfile`** (backend): start command `node index.js` (or `npm start`), Node 22 (see item 7).
3. **`DEPLOY.md`** (repo root): step-by-step for each tier — where each is hosted, which env vars each needs (point at the `.env.example` files, do not paste values), how to set `VITE_API_URL` in the Vercel project **before** building, how to set `CORS_ORIGIN` to the Vercel URL, and how to verify the deploy (open the site, check `/health` from item 2, place a test order).
4. **Fail loudly instead of falling back to localhost in production:**
   - Frontend: add a `prebuild` script (`node scripts/check-env.mjs`) that exits 1 if `VITE_API_URL` is unset when building for production. A build that would bake in `localhost` must not succeed.
   - Backend: throw on startup if `CORS_ORIGIN` is unset when `NODE_ENV === "production"` (same fail-fast pattern as the existing `MONGO_URI`/`JWT_SECRET` checks).

**Acceptance:**
- A fresh deploy from the docs works: Vercel build succeeds with `VITE_API_URL` set, Railway starts the backend, the live site loads and `/health` (item 2) answers.
- `VITE_API_URL` unset + production build → the build fails with a clear error, not a localhost build.
- `CORS_ORIGIN` unset + `NODE_ENV=production` → the backend refuses to start.

## Item 2 — `/health` endpoint, structured logging, error tracking (1 hour)

**Where:** `backend/index.js:65–95` (error handler, `mongoose.connect`, `app.listen`). There is currently no `/health` route anywhere (verified by grep), 30+ `console.log/error` call sites, and no error tracker.

**What is wrong:** there is no way to know the backend is up, or to be alerted when it is not. Logs are unstructured `console.*` lines.

**Fix:**
1. **`GET /health`** (no auth): returns `{ ok: true, db: "connected" | "disconnected", uptime: <seconds> }`. The DB field must reflect `mongoose.connection.readyState` — a live HTTP server with a dead database must not report healthy. Keep the response free of versions, paths and env values.
2. **Structured logging:** replace `console.log/error` in `backend/` with a small JSON logger (one shared module, e.g. `backend/utils/logger.js`, or `pino` — one dependency, your call, but pick one and use it everywhere). Log lines carry a timestamp, level and message; request logs carry method, path and status. Do not log tokens, passwords, UTRs or full request bodies.
3. **Error tracker (optional, do not block the deploy on it):** Sentry, initialised only when `SENTRY_DSN` is set; if unset, the app runs without it and logs a one-line warning at startup. If the owner has no Sentry account, skip the SDK and note it in `DEPLOY.md` — the structured logs are the Phase 3 bar.

**Acceptance:**
- `curl /health` returns `ok: true` with `db: "connected"` while MongoDB is up, and `db: "disconnected"` (with a non-200 status) when it is down.
- Server logs are JSON lines with timestamp, level and message; no token, password or UTR appears in them.
- Sentry, if configured, receives an exception; if not configured, the app still starts.

## Item 3 — Stock model, quantity caps, price floor (2 hours)

**Where:**
- `backend/models/Products.js` (no `stock` field; `price` has no `min`)
- `backend/routes/order.route.js:130–193` (order route validates qty only as `>= 1`)
- `frontend/src/context/CartContext.jsx` (`addToCart`/`updateQty` never check stock)
- `backend/services/textParser.service.js` (`Number(parsed.price) || 399` does not reject negatives)
- `frontend/src/components/admin/JerseyFormModal.jsx:86–92` (Price input, no `min`)

**What is wrong:** there is no inventory at all. Qty 1,000,000 is accepted; a negative price (via the Gemini/admin path) can make the subtotal negative; a user can add 99× of a 1-unit item.

**Fix:**
1. **Schema:** add `stock: { type: Number, default: null }` to `Products.js` — `null` means untracked (existing products keep working without a migration). Add `min: 0` to `price`.
2. **Atomic decrement:** in the order route, when `stock` is a number, decrement it with a single atomic update that only succeeds when `stock >= qty` (e.g. `findOneAndUpdate({ _id, stock: { $gte: qty } }, { $inc: { stock: -qty } })`). If it fails, reject the order with 409 "Insufficient stock" — do not create the order. Do this inside the same server-side verification that already recomputes totals.
3. **Quantity cap:** max 10 per line item, enforced server-side (reject above 10 with 400) and in `CartContext.addToCart`/`updateQty` (clamp + toast).
4. **Price floor:** reject a negative or non-finite price server-side on product create/update (400); in `textParser.service.js`, if the parsed price is not a finite number greater than 0, fall back to 399 with a warning log — never store a negative price. Add `min="0"` to the Price input in `JerseyFormModal.jsx`.
5. **Admin UI:** show the stock number on the product form and in the admin product list; an out-of-stock product (stock `0`) shows as unavailable on the storefront instead of being buyable.

**Acceptance:**
- Order 11× of one item → 400; order more than the stocked quantity → 409 and no order created; two simultaneous orders for the last unit → exactly one succeeds.
- A product with a negative price cannot be created via the API, the admin form, or Gemini ingestion.
- An out-of-stock product cannot be added to the cart.

## Item 4 — Order-status state machine (1 hour)

**Where:**
- `backend/routes/order.route.js:266–278` (status PATCH only checks the target is in the enum, then sets it unconditionally — a `DELIVERED` order can go back to `PENDING_VERIFICATION`)
- `backend/services/telegram.service.js:196–235` (accept/reject callback sets `CONFIRMED`/`REJECTED` unconditionally)
- `backend/models/Orders.js:43–50` (`paymentStatus` enum; add a history field here)

**What is wrong:** there is no state machine. Any status can move to any other status from either the dashboard or the Telegram buttons.

**Fix:**
1. **Allowed transitions** (enforce in one shared helper used by both the status PATCH and the Telegram callback):
   - `AWAITING_PAYMENT` → `PENDING_VERIFICATION` (only via the confirm endpoint from Phase 2, not via the status PATCH)
   - `PENDING_VERIFICATION` → `CONFIRMED` | `REJECTED`
   - `CONFIRMED` → `SHIPPED`
   - `SHIPPED` → `DELIVERED`
   - Everything else → **409** with a message naming the current and requested statuses.
2. **Telegram callback:** accept/reject only from `PENDING_VERIFICATION`. Any other current status → answer the callback query with an error ("Order is already CONFIRMED") and change nothing.
3. **Audit log:** add `statusHistory: [{ status, at, by }]` to the Orders model; append an entry on every transition (`by` is `"WEB_ADMIN"`, `"TELEGRAM_BOT"` or the admin's email). Do not overwrite history on update.

**Acceptance:**
- `PATCH` a `DELIVERED` order back to `PENDING_VERIFICATION` → 409, status unchanged.
- Telegram accept on an already-`CONFIRMED` order → callback error, status unchanged.
- Every status change appears in `statusHistory` with a timestamp and actor.

## Item 5 — Escape user input before `RegExp` (30 min)

**Where:** `backend/routes/product.route.js:81` (`search`), `:93` (`category`), `:97` (`team`) — all go straight into `new RegExp(...)`.

**What is wrong:** `(` in a search box throws a 500; a pattern like `(a+)+$` can pin the event loop (ReDoS).

**Fix:** add a shared `escapeRegExp` helper (escape all regex metacharacters) and apply it to `search`, `category` and `team` before constructing the `RegExp`. Cap each input at 100 characters (400 above that). Do not change the search behaviour for normal input — a search for `real madrid` must still match.

**Acceptance:**
- Searching for `(` returns results (or an empty list), not a 500.
- Searching for `(a+)+$` returns quickly, not a hung request.
- Normal searches behave exactly as before.

## Item 6 — Tests for pricing, auth and guards; fix lint (half day)

**Where:** `backend/tests/order-shipping.test.js` (the only test file — 4 shipping-fee assertions); the frontend has no test script at all; `npm run lint` reports 11 errors, 1 warning in the frontend.

**What is wrong:** the 4 passing tests cover one helper. Nothing tests order pricing, auth, or admin guards — the exact areas that broke in `d2c652a`.

**Fix:**
1. **Backend tests** (add files under `backend/tests/`):
   - Order pricing: server recomputes totals from DB prices (a client total that differs by more than ₹1 → 400); shipping table (Kerala 50, Tamil Nadu 60, Karnataka/Andhra/Telangana 70, default 80); quantity cap and insufficient-stock 409 (item 3).
   - Auth: `protect` rejects a missing token (401) and an invalid token (401); `adminOnly` rejects a non-admin (403).
   - Status machine: illegal transition → 409 (item 4); confirm endpoint idempotency from Phase 2 (same UTR twice → 200, no duplicate).
2. **Frontend tests:** add `vitest` + `@testing-library/react` to `frontend/`, with at least a smoke test that the app renders and a test that the UPI modal renders the locally generated QR (Phase 2) instead of an external image URL. Do not gold-plate the frontend suite in this phase — the backend coverage is the bar.
3. **Fix the 11 lint errors** (and the 1 warning) so `npm run lint` is clean. Do not weaken the lint config to make it pass.
4. CI already runs `npm test` and `npm run lint` (Phase 0) — the new tests are automatically gated; verify the CI run is green on the PR.

**Acceptance:**
- `cd backend && npm test` passes with the new suites (pricing, auth, status machine, confirm idempotency).
- `cd frontend && npm test` runs the smoke tests and passes.
- `cd frontend && npm run lint` reports 0 errors, 0 warnings.
- CI is green on the PR.

## Item 7 — Node 22 pin + `engines` (15 min)

**Where:** `.nvmrc` (currently `20`), `package.json` (root, `frontend/`, `backend/` — none has an `engines` field).

**What is wrong:** Node 20 maintenance LTS ended 2026-04-30, and Vite 7 needs Node `^20.19.0 || >=22.12.0` — a bare `20` can resolve to an incompatible 20.x.

**Fix:** set `.nvmrc` to `22`; add `"engines": { "node": ">=22.12.0" }` to all three `package.json` files. Phase 0's CI already uses Node 22 — confirm the versions match and note the consistency in the PR description.

**Acceptance:** `node --version` on a fresh checkout (via `nvm use`) is 22.x; `npm install` warns on Node < 22.12.0.

## Item 8 — MongoDB retry + backups (30 min)

**Where:** `backend/index.js:76–89` — a single `mongoose.connect()`; failure → `process.exit(1)`.

**What is wrong:** one transient database blip at startup kills the backend permanently, and there is no backup story.

**Fix:**
1. Retry `mongoose.connect()` with backoff (5 attempts, exponential 1s → 16s) before giving up and exiting. Log each attempt.
2. **Owner step (document in `DEPLOY.md`, do not do it in code):** verify Atlas backups are enabled for the production cluster and note the retention. If they are not enabled, the owner enables them — the builder only verifies and documents.

**Acceptance:** with MongoDB briefly unavailable at startup, the backend connects on a retry instead of exiting immediately; `DEPLOY.md` states the Atlas backup status.

## Item 9 — Telegram alert retry (1 hour)

**Where:** `backend/routes/order.route.js:235–238` (fire-and-forget `sendTelegramOrderNotification` with only `console.error` on failure).

**What is wrong:** if Telegram is down when an order lands, the admin's only fallback is the dashboard polling every 15 seconds — and nothing records that the alert never went out.

**Fix:**
1. Persist notification status on the order: `telegramNotified: { type: Boolean, default: false }` and `telegramNotifiedAt: Date` on the Orders model. Set them when the notification succeeds.
2. Retry the send up to 3 times with backoff on failure (do not block the order response — the order is already saved; the retry runs in the background).
3. Surface failures in the admin dashboard: an order whose notification failed shows a "Telegram alert failed" badge on its row.

**Acceptance:**
- With Telegram unreachable, the order is still saved; the order record shows the alert as failed; the dashboard shows the badge.
- When Telegram recovers, a retry delivers the alert and the record flips to notified.

## Item 10 — Graceful shutdown + photo download cap (30 min)

**Where:** `backend/index.js` (no `SIGTERM`/`SIGINT` handler for the server or Mongoose — only the bot stops itself); `backend/services/telegram.service.js:40–55` (photos downloaded into memory with no size cap).

**What is wrong:** a deploy restart can drop in-flight requests and leave the Mongoose connection hanging; an oversized photo upload can exhaust memory.

**Fix:**
1. Add `SIGTERM`/`SIGINT` handlers: stop accepting new connections, close the HTTP server, close Mongoose, stop the Telegram bot, then exit. Log the shutdown.
2. Cap Telegram photo downloads at 10 MB (reject larger files with a message to the admin instead of downloading them into memory).

**Acceptance:** sending `SIGTERM` to the running backend exits cleanly (exit code 0, no hanging process); a photo over 10 MB is rejected without being downloaded.

---

## Do NOT do in this phase

- Do not change the payment flow, the order totals logic, or the shipping table values — Phase 2 owns the payment flow; this phase reuses it.
- Do not change auth, JWT, the admin allowlist, or any Phase 1 item.
- Do not switch hosting providers, add a CDN, or introduce Redis — none of those is needed for this phase.
- Do not gold-plate the frontend test suite — the backend coverage in item 6 is the bar.
- Do not commit any `.env` file or real credential, token, password, or app password. `.env.example` files only, placeholders only.

## Final acceptance checklist (all must pass before this phase is called done)

- [ ] Fresh deploy from `DEPLOY.md` works on Vercel + Railway; `/health` answers with a real DB status
- [ ] Production build without `VITE_API_URL` fails; backend without `CORS_ORIGIN` in production refuses to start
- [ ] Stock enforced atomically; qty cap 10; no negative prices via API, admin form or Gemini
- [ ] Illegal status transition → 409 from both the dashboard and Telegram; `statusHistory` records every change
- [ ] Search input `(` and `(a+)+$` return cleanly, no 500, no hang
- [ ] Backend tests (pricing, auth, status machine, confirm idempotency) pass; frontend smoke tests pass; lint 0 errors
- [ ] `.nvmrc` is 22; `engines` present in all three `package.json` files
- [ ] MongoDB retry works; Atlas backup status documented; Telegram alert retry + dashboard badge work
- [ ] `SIGTERM` exits cleanly; photos over 10 MB rejected
- [ ] `npm run build` exits 0; `npm run lint` 0 errors; `npm test` passes; CI green on the PR
- [ ] `git status` shows no `.env` file staged; no secret values in the diff

## Sources checked

- `backend/index.js:25–35, 65–95` (CORS fallback, error handler returning `err.message`, single-attempt `mongoose.connect`), `backend/routes/product.route.js:64–100` (unauthenticated `includeArchived`, unsanitised `RegExp`), `backend/routes/order.route.js:14–40, 130–193, 235–238, 266–278`, `backend/models/Products.js` (no `stock`, no price `min`), `backend/models/Orders.js:43–50`, `backend/services/telegram.service.js:196–235`, `backend/tests/` (only `order-shipping.test.js`), `frontend/src/utils/api.js` (localhost fallback, no timeout), `.nvmrc` (`20`), `package.json` files (no `engines`), `vercel.json` / `render.yaml` / `railway.json` / `Procfile` / `DEPLOY.md` (all absent). All verified 23 Nov 2026 at HEAD `08ef682`. Remote checked the same day: still at `08ef682`, no builder push since 15 Nov.
