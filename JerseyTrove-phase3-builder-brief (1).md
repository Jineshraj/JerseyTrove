# JerseyTrove — Phase 3 Builder Brief (make it solid)

For the builder agent. Repo: https://github.com/Jineshraj/JerseyTrove, branch `main`.
Source audit: `JerseyTrove-production-audit-2026-11-19.md` (19 Nov 2026).

**Goal:** the app can be deployed repeatably, watched, and trusted under real load — stock, order status, search input and the database all stop being able to break it silently.
**Estimated effort:** ~1–2 days.

**Prerequisites — read before starting:**
- **Phase 0, Phase 1 and Phase 2 must be done and green first.** Phase 3 builds on them: the status machine in item 4 must include Phase 2's `AWAITING_PAYMENT` state, and the tests in item 6 cover Phase 2's confirm endpoint. **Status update 3 Dec 2026: Phases 0/1 are implemented locally in the owner's workspace but uncommitted — the remote is still at `08ef682` and `main` is the only branch. Commit Phases 0–2 first, then run Phase 3 on the new HEAD.** Do not start Phase 3 on the old HEAD.
- **The Telegram token revoke + history purge (user-only) must happen before the builder starts.** The purge rewrites history; a builder clone made before it will diverge.
- **Deploy targets are already decided:** frontend on **Vercel**, backend on **Railway** (both named in the `.env.example` comments). Do not switch providers in this phase.
- **Line numbers in this brief are anchored to HEAD `08ef682`.** Phases 0–2 shifted lines in the files below, so match by symbol/code content, not by line number.
- **Corrections 3 Dec 2026:** this brief was cross-checked against the code by a second agent and five gaps were fixed — stock decrement timing vs Phase 2 (item 3), the missing `stock` allowlist entry (item 3), the prebuild check breaking Phase 0 CI (item 1), the status machine vs OPS.md refunds and the admin UI (item 4), and the Telegram retry wiring plus the stale lint count (items 6, 9). Each fix is marked **[fixed 3 Dec]**.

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
5. **Do not break Phase 0 CI with the prebuild check [fixed 3 Dec].** Phase 0's CI runs `npm run build` in `frontend/` with no env vars set — the new `prebuild` script would exit 1 there and turn CI red. Update `.github/workflows/ci.yml` in the same change: give the frontend `build` step a build-time placeholder, `VITE_API_URL: https://api.example.com` (env on the step, not a committed value — the placeholder only satisfies the check; the real URL is set in Vercel). The check must only run for production builds, so a local `vite build` without the var still fails loudly while `vite dev` is unaffected.

**Acceptance:**
- A fresh deploy from the docs works: Vercel build succeeds with `VITE_API_URL` set, Railway starts the backend, the live site loads and `/health` (item 2) answers.
- `VITE_API_URL` unset + production build → the build fails with a clear error, not a localhost build.
- `CORS_ORIGIN` unset + `NODE_ENV=production` → the backend refuses to start.
- CI stays green: the frontend `build` step runs with the `VITE_API_URL` placeholder and the `prebuild` check passes.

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
2. **Allowlist first [fixed 3 Dec]:** add `"stock"` to `ALLOWED_PRODUCT_FIELDS` in `backend/routes/product.route.js:8–20`. `sanitizeProductInput` strips any field not in that list, so without this step the admin POST/PUT would silently drop `stock` even though the model and the form both accept it.
3. **Check availability early, decrement late [fixed 3 Dec].** This is the correction to the original draft of this item, which said to decrement "inside the same server-side verification that already recomputes totals". That verification is a **shared helper** after Phase 2 — `POST /api/orders/quote` calls it too — so a decrement inside it would burn inventory every time a customer changes their shipping state dropdown. And `POST /api/orders` runs **before payment** (the order is `AWAITING_PAYMENT` and can be re-POSTed when the user edits cart/address), so decrementing there would double-decrement on retries and permanently lock stock on abandoned checkouts. The corrected flow:
   - **Availability check (no decrement):** both `POST /api/orders/quote` and `POST /api/orders` check `stock >= qty` for every line item when `stock` is a number; if any item is short, return 409 "Insufficient stock" and create nothing.
   - **Atomic decrement at confirm:** only `PATCH /api/orders/:id/confirm` (Phase 2 — the moment the UTR is submitted and the order moves to `PENDING_VERIFICATION`) decrements, item by item, with a single atomic update per item that only succeeds when `stock >= qty` (e.g. `findOneAndUpdate({ _id, stock: { $gte: qty } }, { $inc: { stock: -qty } })`). If any item fails, **roll back** the items already decremented with compensating `$inc: { stock: +qty }` and return 409 — the order stays `AWAITING_PAYMENT` and nothing is half-decremented.
   - **Restore on rejection:** when an order moves to `REJECTED` (item 4's refund path), restore the decremented quantities with `$inc: { stock: +qty }` for each line item. Orders that never leave `AWAITING_PAYMENT` never decremented anything, so there is nothing to restore for abandoned checkouts.
4. **Quantity cap:** max 10 per line item, enforced server-side (reject above 10 with 400) and in `CartContext.addToCart`/`updateQty` (clamp + toast).
5. **Price floor [fixed 3 Dec]:** reject a negative or non-finite price server-side on product create/update (400). Note the existing guard `if (!productData.name || !productData.price)` (`product.route.js:38`) treats `0` as missing, so the floor needs an **explicit numeric check** on both POST and PUT (`typeof price !== "number" || !Number.isFinite(price) || price < 0` → 400) — do not rely on the truthiness check. In `textParser.service.js`, if the parsed price is not a finite number greater than 0, fall back to 399 with a warning log — never store a negative price. Add `min="0"` to the Price input in `JerseyFormModal.jsx`.
6. **Admin UI:** show the stock number on the product form and in the admin product list; an out-of-stock product (stock `0`) shows as unavailable on the storefront instead of being buyable.

**Acceptance:**
- Order 11× of one item → 400; order more than the stocked quantity → 409 and no order created.
- Two simultaneous confirms for the last unit → exactly one succeeds; the other gets 409 and its order stays `AWAITING_PAYMENT`.
- Changing the shipping state dropdown (quote calls) never changes any product's stock.
- Re-POSTing an `AWAITING_PAYMENT` order and then abandoning it leaves stock untouched.
- A multi-item confirm where the last item is short → 409 and **all** earlier items' stock is restored.
- Rejecting a confirmed order (refund path, item 4) restores its stock.
- Setting `stock` via the admin form/API actually persists (no silent drop); a product with price `0` is accepted, a negative price is rejected with 400 on both POST and PUT.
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
   - `CONFIRMED` → `SHIPPED` | `REJECTED` **(with a required note/reason — refund path) [fixed 3 Dec]**
   - `SHIPPED` → `DELIVERED`
   - Everything else → **409** with a message naming the current and requested statuses.
   - **Why `CONFIRMED` → `REJECTED` is allowed:** Phase 2's `OPS.md` instructs the owner to mark refunded orders `REJECTED` (manual UPI refund, then mark the order). The original draft of this item forbade that transition outright, which would have made the documented refund flow impossible. The correction: the transition is allowed **only** with a note/reason recorded on the order, and it triggers the stock restoration from item 3. A `REJECTED` order is terminal — it cannot move anywhere afterwards.
2. **Telegram callback:** accept/reject only from `PENDING_VERIFICATION`. Any other current status → answer the callback query with an error ("Order is already CONFIRMED") and change nothing.
3. **Audit log:** add `statusHistory: [{ status, at, by }]` to the Orders model; append an entry on every transition (`by` is `"WEB_ADMIN"`, `"TELEGRAM_BOT"` or the admin's email). Do not overwrite history on update. The refund note/reason from step 1 is stored on the order alongside the history entry.
4. **Admin UI controls [fixed 3 Dec]:** `AdminOrdersSection.jsx` currently only renders Accept/Reject buttons for `PENDING_VERIFICATION` — there is no way in the UI to move an order forward after that. Add a "Mark Shipped" control for `CONFIRMED` orders and a "Mark Delivered" control for `SHIPPED` orders, both calling the existing status PATCH endpoint (`/api/orders/:id/status`). The Reject control on a `CONFIRMED` order must prompt for the refund reason/note before sending.

**Acceptance:**
- `PATCH` a `DELIVERED` order back to `PENDING_VERIFICATION` → 409, status unchanged.
- Telegram accept on an already-`CONFIRMED` order → callback error, status unchanged.
- Every status change appears in `statusHistory` with a timestamp and actor.
- A `CONFIRMED` order can be marked `REJECTED` with a reason; the reason is stored and the stock is restored (item 3). A `REJECTED` order cannot move again.
- The admin dashboard shows Ship / Deliver buttons on the right orders, and rejecting a confirmed order asks for the reason first.

## Item 5 — Escape user input before `RegExp` (30 min)

**Where:** `backend/routes/product.route.js:81` (`search`), `:93` (`category`), `:97` (`team`) — all go straight into `new RegExp(...)`.

**What is wrong:** `(` in a search box throws a 500; a pattern like `(a+)+$` can pin the event loop (ReDoS).

**Fix:** add a shared `escapeRegExp` helper (escape all regex metacharacters) and apply it to `search`, `category` and `team` before constructing the `RegExp`. Cap each input at 100 characters (400 above that). Do not change the search behaviour for normal input — a search for `real madrid` must still match.

**Acceptance:**
- Searching for `(` returns results (or an empty list), not a 500.
- Searching for `(a+)+$` returns quickly, not a hung request.
- Normal searches behave exactly as before.

## Item 6 — Tests for pricing, auth and guards; fix lint (half day)

**Where:** `backend/tests/order-shipping.test.js` (the only test file — 4 shipping-fee assertions); the frontend has no test script at all; `npm run lint` in the frontend.

**What is wrong:** the 4 passing tests cover one helper. Nothing tests order pricing, auth, or admin guards — the exact areas that broke in `d2c652a`.

**Fix:**
1. **Backend tests** (add files under `backend/tests/`):
   - Order pricing: server recomputes totals from DB prices (a client total that differs by more than ₹1 → 400); shipping table (Kerala 50, Tamil Nadu 60, Karnataka/Andhra/Telangana 70, default 80); quantity cap and insufficient-stock 409 (item 3).
   - Auth: `protect` rejects a missing token (401) and an invalid token (401); `adminOnly` rejects a non-admin (403).
   - Status machine: illegal transition → 409 (item 4); confirm endpoint idempotency from Phase 2 (same UTR twice → 200, no duplicate).
   - Stock (item 3): quote calls never change stock; confirm decrements atomically; multi-item failure rolls back; rejection restores stock.
2. **Frontend tests:** add `vitest` + `@testing-library/react` to `frontend/`, with at least a smoke test that the app renders and a test that the UPI modal renders the locally generated QR (Phase 2) instead of an external image URL. Do not gold-plate the frontend suite in this phase — the backend coverage is the bar.
3. **Lint [fixed 3 Dec]:** verify `npm run lint` is clean rather than re-doing old work. Phase 0's CI already gates on 0 lint errors, so the 11 errors from the 19 Nov audit should already be gone — do not re-list them as open work. Fix any **remaining** errors or warnings, and do not weaken the lint config to make it pass. Note: the one remaining warning at audit time was in `useProductFilters.js`, which Phase 4 deletes — if it is still the only warning, leave it for Phase 4 rather than fixing a file that is about to be deleted.
4. CI already runs `npm test` and `npm run lint` (Phase 0) — the new tests are automatically gated; verify the CI run is green on the PR.

**Acceptance:**
- `cd backend && npm test` passes with the new suites (pricing, auth, status machine, confirm idempotency, stock).
- `cd frontend && npm test` runs the smoke tests and passes.
- `cd frontend && npm run lint` reports 0 errors (and no warnings other than the `useProductFilters.js` one, if it still exists).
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

**Where:** `backend/routes/order.route.js` — after Phase 2, `sendTelegramOrderNotification` no longer lives in `POST /api/orders`; it is called from `PATCH /api/orders/:id/confirm` when the order moves to `PENDING_VERIFICATION`.

**What is wrong:** if Telegram is down when an order is confirmed, the admin's only fallback is the dashboard polling every 15 seconds — and nothing records that the alert never went out.

**Fix:**
1. Persist notification status on the order: `telegramNotified: { type: Boolean, default: false }` and `telegramNotifiedAt: Date` on the Orders model. Set them when the notification succeeds.
2. Retry the send up to 3 times with backoff on failure, **wired into the confirm path** (where Phase 2 moved the send) — not the order POST. Do not block the confirm response; the order is already saved and the retry runs in the background.
3. Surface failures in the admin dashboard: an order shows a "Telegram alert failed" badge on its row **only when `paymentStatus === "PENDING_VERIFICATION"` and `!telegramNotified` [fixed 3 Dec]** — never on `AWAITING_PAYMENT` orders, which intentionally do not alert Telegram at all.

**Acceptance:**
- With Telegram unreachable at confirm time, the order is still saved and confirmed; the order record shows the alert as failed; the dashboard shows the badge on that row (and on no `AWAITING_PAYMENT` row).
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
- [ ] Production build without `VITE_API_URL` fails; backend without `CORS_ORIGIN` in production refuses to start; CI stays green with the placeholder env
- [ ] Stock checked (not decremented) in quote and order POST; decremented atomically at confirm with rollback on partial failure; restored on rejection; `stock` persists through the admin API; price `0` accepted, negative rejected on POST and PUT
- [ ] Illegal status transition → 409 from both the dashboard and Telegram; `statusHistory` records every change; `CONFIRMED` → `REJECTED` works with a reason and restores stock; admin dashboard has Ship / Deliver controls
- [ ] Search input `(` and `(a+)+$` return cleanly, no 500, no hang
- [ ] Backend tests (pricing, auth, status machine, confirm idempotency, stock) pass; frontend smoke tests pass; lint 0 errors
- [ ] `.nvmrc` is 22; `engines` present in all three `package.json` files
- [ ] MongoDB retry works; Atlas backup status documented; Telegram alert retry wired to the confirm path + badge only on `PENDING_VERIFICATION` orders with a failed alert
- [ ] `SIGTERM` exits cleanly; photos over 10 MB rejected
- [ ] `npm run build` exits 0; `npm run lint` 0 errors; `npm test` passes; CI green on the PR
- [ ] `git status` shows no `.env` file staged; no secret values in the diff

## Sources checked

- `backend/index.js:25–35, 65–95` (CORS fallback, error handler returning `err.message`, single-attempt `mongoose.connect`), `backend/routes/product.route.js:64–100` (unauthenticated `includeArchived`, unsanitised `RegExp`), `backend/routes/order.route.js:14–40, 130–193, 235–238, 266–278`, `backend/models/Products.js` (no `stock`, no price `min`), `backend/models/Orders.js:43–50`, `backend/services/telegram.service.js:196–235`, `backend/tests/` (only `order-shipping.test.js`), `frontend/src/utils/api.js` (localhost fallback, no timeout), `.nvmrc` (`20`), `package.json` files (no `engines`), `vercel.json` / `render.yaml` / `railway.json` / `Procfile` / `DEPLOY.md` (all absent). All verified 23 Nov 2026 at HEAD `08ef682`. Remote checked the same day: still at `08ef682`, no builder push since 15 Nov.
- 3 Dec 2026 cross-check corrections verified against the same HEAD: `backend/routes/product.route.js:8–20` (`ALLOWED_PRODUCT_FIELDS` has no `"stock"`), `:23–31` (`sanitizeProductInput` strips unlisted fields), `:38` (`!productData.price` treats `0` as missing), `:180` (PUT uses the same sanitiser); `frontend/src/components/admin/AdminOrdersSection.jsx:59–61` (status PATCH exists), `:229, 237` (only Accept/Reject buttons, no Ship/Deliver controls); Phase 0 brief CI YAML (frontend job runs `npm ci`, `npm run lint`, `npm run build` with no env vars — and gates on lint 0 errors, which is why the 11 audit lint errors are already resolved); Phase 2 brief item 6 (OPS.md refund flow marks orders `REJECTED`). The `verifyOrderItems` shared helper the cross-check refers to is a Phase 2 design artifact (pinned in the corrected Phase 2 brief) — it does not exist at `08ef682`, but the stock-timing fix stands against that design either way.
