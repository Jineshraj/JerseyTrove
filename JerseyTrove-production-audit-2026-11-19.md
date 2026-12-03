# JerseyTrove — Full Production-Readiness Audit (19 Nov 2026)

**Repo:** https://github.com/Jineshraj/JerseyTrove
**Audited at:** HEAD `08ef682` ("clean env file and updated README"), main
**Method:** code audit only — three parallel passes (backend/security, frontend/checkout, production/deployment), plus direct verification of every Critical by reading the cited lines. `npm ci`, `npm test` (backend, 4/4 pass), `npm run build` (frontend, FAILS), `npm run lint` (frontend, 11 errors) were run. No live server, no deployed environment, no real user data was touched.
**Previous audit:** 15 Nov 2026 (`JerseyTrove-builder-audit.md`, now committed in the repo root).

## Verdict: NOT production-ready — do not deploy yet

The 15 Nov fix commit `d2c652a` did real work (see "What got fixed"), but it also **introduced two new crashes**, and the single most dangerous original issue — password reset — was fixed in form but not in practice. As the code stands at HEAD:

1. **The frontend does not build** (syntax error in `Navbar.jsx`).
2. **The Cart page crashes on render** (undefined variables, no error boundary).
3. **Checkout succeeds, then throws** (undefined `navigate`), so the user is told the order failed when it actually went through.
4. **Password reset is still account takeover** (raw token returned in the API response).
5. **The leaked Telegram token is still in git history**, revocation unverified.

Items 1–3 are each a few lines to fix. Items 4–5 are the real security work. After the blockers below, the store can take orders; the rest is what separates "working" from "production-ready".

---

## What got fixed since the 15 Nov audit (credit where due)

Commit `d2c652a` (15 Nov 17:50 IST, 41 files) genuinely repaired most of the backend:

- **C2 — order routes mounted.** `backend/index.js:43` mounts `/api/orders`. Checkout/orders no longer 404.
- **C4 — auth on backend routes.** All writes and the order list are behind `protect`/`adminOnly`; `GET /api/orders` is scoped to the caller (admin sees all, customer sees own by user id or email match).
- **C7 — order totals recomputed server-side.** `backend/routes/order.route.js:130–193` re-verifies prices/quantities/sizes from the DB, recomputes shipping/total, and rejects client totals differing by more than ₹1.
- **C6 — admin-by-substring gone.** `backend/routes/user.route.js:10–18` checks `ADMIN_EMAILS` by exact, trimmed, lowercased match. No `.includes("admin")` remains anywhere in backend or frontend.
- **C3 — checkout field mapping + `clearCart`.** `Checkout.jsx` maps `flatNo → flatBuilding`; `clearCart` exists in `CartContext.jsx` and is called after a successful order POST. JWT is sent on checkout/orders/admin via `apiFetch`.
- **Product writes protected.** `product.route.js` POST/PUT/DELETE are `protect` + `adminOnly`, with an allowlist sanitiser against mass assignment.
- **Server-side order IDs.** The backend generates its own `orderId` and substitutes on collision.
- **Hygiene.** Fail-fast on missing `MONGO_URI`/`JWT_SECRET`; env-driven CORS; no `.env` ever tracked; `.gitignore` covers `.env`/`node_modules`/`dist`; README now placeholder-only, Tailwind v4, manual-UPI note.

---

## Critical blockers (fix before any deploy)

### C1 — Frontend build FAILS: stray fragment in Navbar.jsx
- **File:** `frontend/src/components/layout/Navbar.jsx:293–299`
- `d2c652a` converted the search-result `<div>` to a `<button>` and added a new price `<p>`, but left the old price line and its closing tags behind:
  ```jsx
  </button>
      ₹{product.price || 399}
    </p>
  </div>
  ```
- **Evidence:** `npm run build` exits 1 — `[vite:esbuild] Navbar.jsx:296:26: ERROR: Expected ")" but found "₹"`. An esbuild parse sweep of all of `frontend/src` shows this is the only file with a syntax error.
- **Fix:** delete lines 296–297 (the stray fragment and orphan `</p>`), then `npm run build`. Add the build to CI so this can never land again.

### C2 — Cart page crashes on every render: undefined `shipping` / `freeShipGap`
- **File:** `frontend/src/pages/Cart.jsx:279–287`
- The free-shipping banner reads `{shipping > 0 && (... Add Rs {freeShipGap.toLocaleString("en-IN")} more ...)}`. Neither variable is defined anywhere in the file — `d2c652a` renamed `shipping` → `estimatedShipping` (line 104) and deleted `freeShipGap` without updating this block. At `7a7c10a` both were defined and the page worked.
- **Why it matters:** evaluating an undeclared identifier throws `ReferenceError` at render. There is no error boundary anywhere (`main.jsx`, `App.jsx` render the tree bare), so the whole app unmounts to a blank page. Cart is the main path into checkout, so the normal shopping flow is dead. (Buy Now from ProductDetails bypasses Cart, so checkout is reachable only via that one path.)
- **Fix:** use `estimatedShipping` / recompute the gap at 279–282 (or delete the block), add an error boundary at the app root, run `npm run lint` — `no-undef` flags both identifiers.

### C3 — Checkout success path throws: order placed, user told it failed
- **File:** `frontend/src/pages/Checkout.jsx:256`
- After a successful order POST the code toasts success, clears the cart, then calls `navigate("/orders")` — but `navigate` is never defined. `useNavigate` is imported (line 1) and never called. The `try/catch` then shows "Network error. Please check server connection."
- **Why it matters:** the order IS in the DB, the cart IS cleared, the user is never redirected and believes the order failed. Expect duplicate orders and support complaints. Pre-existing (also broken at `7a7c10a`).
- **Fix:** add `const navigate = useNavigate();` in the component.

### C4 — Password reset is still unauthenticated account takeover (old C5, NOT fixed)
- **Files:** `backend/routes/user.route.js:184,189`, `frontend/src/pages/ForgotPassword.jsx:28–51`
- The reset flow is token-based with a SHA-256 hash and 15-minute expiry — that part is correct. But the raw token is **logged to the server console** (line 184) and **returned in the forgot-password API response** (`resetToken: rawResetToken`, "Returned for dev/in-app flow when no SMTP mailer is attached"). The frontend reads `data.resetToken`, auto-fills it into the step-2 form and advances. There is no email/SMTP mailer anywhere in the app, so the token has no out-of-band channel at all.
- **Why it matters:** anyone can POST `/forgot-password` with any email, read the token from the response, and POST `/reset-password` with it — full account takeover, including the admin account, with two unauthenticated requests.
- **Fix:** never return or log the token; deliver it only out-of-band (real SMTP email, or manual admin delivery as an interim). Invalidate all outstanding reset tokens when the fix ships. Add rate limiting on this endpoint (see H1).

### C5 — Leaked Telegram token still in git history; revocation unverified (old C1)
- HEAD is clean (placeholders only) and no `.env` was ever tracked. But the live-token pattern is still present in `README.md` at `7a7c10a` (2 matching lines by count; values not reproduced here). Removing it from the tree does not revoke it.
- **Fix (user-only, cannot be done by the builder):** revoke the token in BotFather, rotate it, purge history with `git filter-repo`/BFG + force-push. Until the revoke is confirmed, the token must be treated as live.

### C6 — No CI at all
- No `.github/workflows/` or any CI config. `d2c652a` shipped a build error and a runtime crash with nothing to catch them; `npm run lint` currently reports 11 errors, 1 warning in the frontend.
- **Fix:** GitHub Actions running `npm ci && npm run build && npm run lint` (frontend) and `npm ci && npm test` (backend) on every push/PR.

---

## High

### H1 — No rate limiting, security headers, or validation library
- No `helmet`, `express-rate-limit`, `express-validator`/`zod` in backend deps or code; no `trust proxy`. `/register`, `/login`, `/forgot-password`, `/reset-password`, order endpoints are open to brute force and spam. The error handler (`backend/index.js:69–73`) also returns `err.message` to clients.
- **Fix:** `app.use(helmet())`, `app.disable("x-powered-by")`, strict limiter on `/api/users/*` (e.g. 5 logins/15 min/IP, 3 forgot-passwords/hour) + a global limiter, generic 500 messages in production.

### H2 — UPI QR still leaks payment data to api.qrserver.com (old M7, NOT fixed)
- `frontend/src/components/checkout/UpiPaymentModal.jsx:45` still builds the QR from `https://api.qrserver.com/v1/create-qr-code/?...data=${encodeURIComponent(upiUri)}` where the URI carries the store's UPI ID, exact amount and order ID. Every checkout sends those to a third party in a URL. `qraft-upi-qr` is not in `frontend/package.json`; the Qraft patch drafted 15 Nov was never applied.
- **Fix:** generate the QR locally (the drafted Qraft 0.1.5 patch, with the React 18/19 peer-range fix, or `qrcode` directly). Also add `cu=INR` to the UPI URI (currently missing).

### H3 — Order ID regenerated on every "Proceed to Pay" click (old H3, partially open)
- `Checkout.jsx` (`handleContinue`) generates `clientOrderId` fresh each click via `Math.random()` + `Date.now()`; `UpiPaymentModal.jsx:28` falls back to another random ID. In the normal path QR, deep link and submitted order all use `orderData.orderId` consistently — but if the user pays, closes the modal and clicks "Proceed to Pay" again, the new QR encodes a new ID and the UPI note (`tn=`) from the first payment references an order ID never submitted, so the admin can't match payment to order.
- **Fix:** hold the order ID in `useState` (as the drafted Qraft patch specified); surface the server-returned `orderId` on success; render the QR only from the server-returned ID.

### H4 — JWT lives in localStorage for 30 days, no revocation, no 401 handling
- `backend/routes/user.route.js:67–69, 133–135` (`expiresIn: "30d"`); token persisted in localStorage (`frontend/src/utils/api.js:7–18`, `AuthContext.jsx:10–35`). No logout/revocation — the only way to invalidate is rotating `JWT_SECRET`. One XSS flaw = 30-day session theft. No code checks token expiry; a repo-wide grep for `401` in `frontend/src` finds nothing — no interceptor, no auto-logout. An expired token fails silently: `Orders.jsx:22–26` treats a 401 exactly like "no orders".
- **Fix:** short access-token life with rotating refresh token in an httpOnly cookie (or at minimum 7 days + a per-user `tokenVersion` checked in `protect`); pin `algorithms: ["HS256"]` in `jwt.verify` (`backend/middleware/protect.js:27`); add a 401 handler in `apiFetch` (clear `jt_auth`, redirect to `/login`).

### H5 — Hardcoded real identifiers as fallbacks
- Receiving UPI ID `jineshr101@okaxis` hardcoded in `backend/index.js:47,52` and `UpiPaymentModal.jsx:10,11,37`; Cloudinary cloud name + unsigned preset hardcoded in `frontend/src/utils/cloudinary.js:1–2`.
- **Why it matters:** a misconfigured deploy silently routes real customer money to a personal VPA and silently uploads to the real Cloudinary account instead of failing. Anyone can extract the unsigned preset from the public bundle and upload arbitrary images to the store's Cloudinary account (quota/content abuse).
- **Fix:** remove all hardcoded fallbacks; fail startup/checkout loudly when env is missing; lock the Cloudinary preset (formats, max size, folder); prefer signed uploads via a backend endpoint.

### H6 — UPI payment is never verified; UTR is free text
- `backend/routes/order.route.js:227–230` stores `upiVpa`/`upiUtr` verbatim; `Orders.js:56` comments "12-digit UPI transaction reference" but validates nothing. Frontend label says "12-Digit UPI Transaction ID / UTR" but only enforces `length < 6`, `maxLength={22}`. A fabricated or reused UTR can be pasted across many orders.
- **Fix:** validate `/^\d{12}$/`, unique sparse index on `upiUtr`, verify the UTR against the bank/UPI app at confirm time.

### H7 — No health endpoint, monitoring, error tracking, or structured logging
- No `/health` route; 30+ `console.log/error` call sites; no Sentry. No way to know the backend is up, or to be alerted when it isn't.
- **Fix:** `GET /health` with a DB ping, structured logs, an error tracker.

### H8 — No deployment config for either tier
- No `vercel.json`, `_redirects`, `render.yaml`, `Dockerfile`, `Procfile`, `railway.json`, or deploy doc/runbook. Targets exist only as comments in `.env.example` files (Railway backend, Vercel frontend). Silent-failure fallbacks: backend CORS defaults to `http://localhost:5173` (`index.js:29–31`), frontend API base to `http://localhost:5000` (`utils/api.js:2`). `VITE_API_URL` is build-time — Vite inlines `VITE_*` at build time, so a production build without the var bakes in localhost and every API call fails in the deployed app.
- **Fix:** add `vercel.json` + backend `railway.json`/Procfile + a `DEPLOY.md` runbook; set `VITE_API_URL` in the deploy environment; fail loudly in production builds when it's unset.

### H9 — Tests nearly non-existent; frontend has none
- `npm test` passes 4/4, but the only test file is `backend/tests/order-shipping.test.js` (4 shipping-fee assertions). No tests for auth, orders, or admin guards; the frontend has no test script at all.
- **Fix:** fix lint, add tests for order pricing/auth/admin guards, gate on CI.

### H10 — Node 20 is EOL; no `engines` field
- `.nvmrc` = `20` (maintenance LTS ended 2026-04-30); Vite 7 needs Node `^20.19.0 || >=22.12.0`, but `20` can resolve to an incompatible 20.x.
- **Fix:** pin `.nvmrc` to `22`, add `"engines": {"node": ">=22.12.0"}` to all three `package.json` files.

---

## Medium

### M1 — No order-status state machine
- `PATCH /:id/status` (`order.route.js:266–278`) only checks the target is in the enum, never the current status; the Telegram accept/reject callback likewise sets CONFIRMED/REJECTED unconditionally. A DELIVERED order can go back to PENDING_VERIFICATION.
- **Fix:** enforce allowed transitions (PENDING→CONFIRMED/REJECTED, CONFIRMED→SHIPPED, SHIPPED→DELIVERED), 409 otherwise, audit-log changes.

### M2 — No inventory/stock; no price floor; no quantity cap
- `Products.js` has no `stock` field and `price` has no `min`; the order route validates qty only as `>= 1`. Qty 1,000,000 accepted; a negative price (via Gemini/admin path — `textParser.service.js` does `Number(parsed.price) || 399`, which doesn't reject negatives) can make the subtotal negative. `CartContext.addToCart`/`updateQty` never check stock; a user can add 99× of a 1-unit item.
- **Fix:** add `stock` + `price.min: 0`, cap qty, decrement atomically with `stock: { $gte: qty }`, validate Gemini prices, `min="0"` on the admin price input.

### M3 — Unsanitised user input into `RegExp` (ReDoS + 500s)
- `backend/routes/product.route.js:81, 93, 97` — `search`, `category`, `team` go straight into `new RegExp(...)`. `(` throws a 500; a pattern like `(a+)+$` can pin the event loop.
- **Fix:** escape metacharacters (and cap length) or use `$text`/equality instead.

### M4 — Error handler leaks internal messages
- `backend/index.js:70–76` returns `err.message` verbatim; product POST/PUT return Mongoose `ValidationError` text in `details`.
- **Fix:** generic 500 message in production, details to logs only.

### M5 — Admin can never be demoted; stale admins persist (old C6 residual)
- `user.route.js:121–126` login sync only upgrades (`if (shouldBeAdmin && !user.isAdmin)`), no downgrade branch, no admin-management route. Accounts wrongly upgraded before `d2c652a` keep `isAdmin: true` until the DB is edited directly.
- **Fix:** mirror demotion branch + one-off DB cleanup clearing `isAdmin` for emails not in the current allowlist.

### M6 — Cart total disagrees with checkout total
- `Cart.jsx:106–108` flat `estimatedShipping = subtotal > 0 ? 50 : 0`; `Checkout.jsx:97–99` computes ₹50/60/70/80 by state. Cart "Total" is up to ₹30 lower than checkout for non-Kerala buyers. Checkout shipping uses substring matching (`includes("andhra")`) while the server switch matches exact state strings and rejects with 400 `Total amount mismatch` if the client total differs by > ₹1 — any state string reaching the server without an exact match makes the order POST fail **after** the user paid via the QR, with no recovery path in the UI.
- **Fix:** show shipping as "Calculated at checkout" and don't present a final total until state is known; make the server the single source of truth for the displayed total; if the POST fails after payment, keep the attempt visible with a "contact support with UTR" path.

### M7 — Promo code is fake in two places
- `Cart.jsx` and `Checkout.jsx` — any non-empty code toasts "currently invalid or expired." A visible interactive feature that can never succeed.
- **Fix:** remove the promo UI until a real promo system exists, or implement one server-side.

### M8 — 401/empty states indistinguishable in Orders and Admin orders
- `Orders.jsx:22–26` (non-OK → `setOrders([])` → "No active orders"); `AdminOrdersSection.jsx:15–45` (failed fetch silently leaves an empty list, no error UI).
- **Fix:** separate error state; on 401 log the user out; on network error show a retry.

### M9 — Route gating is client-side only, reads `isAdmin` from localStorage
- `AdminRoute.jsx:4–15`, `ProtectedRoutes.jsx` — `jt_auth` is user-editable, so anyone can flip `isAdmin: true` and render the admin UI. The backend does enforce `adminOnly` on the APIs and scopes `GET /api/orders` server-side, so no data leaks today — defence is single-layer.
- **Fix:** verify token/admin flag against the server on admin-page load (e.g. `GET /api/users/me`).

### M10 — `?includeArchived=true` honoured for unauthenticated callers
- `product.route.js:64–77` (public `GET /`, `includeArchived` bypasses the 60-day hide with no auth check); `Admin.jsx:54` fetches it with a bare `fetch` (no auth headers).
- **Fix:** require auth (ideally admin) for `includeArchived=true`; switch `Admin.jsx:54` to `apiFetch`.

### M11 — Weak password policy; no change-password flow
- Minimum 6 chars, no complexity, no maximum (bcrypt silently truncates past 72 bytes) — `User.js:15–18`, `user.route.js:38–44, 247–253`. No change-password route exists.
- **Fix:** min 8–10 chars, reject common passwords, add `POST /api/users/change-password` behind `protect`.

### M12 — No timeouts / abort on any network request
- `api.js` (`apiFetch` is a bare `fetch`), Checkout pincode lookup to `api.postalpincode.in`, modal UPI config fetch, all product fetches. Repo-wide grep for `AbortController`/timeout: zero hits.
- **Fix:** add a timeout (e.g. 10s via `AbortSignal.timeout`) in `apiFetch` and the pincode lookup, with user-facing errors.

### M13 — MongoDB: no retry, no backup story
- Single `mongoose.connect()` in `backend/index.js:76–89`; failure → `process.exit(1)`. No backoff, no backup script/doc.
- **Fix:** retry with backoff; verify Atlas backups are enabled.

### M14 — Telegram order alerts have no retry/fallback
- `order.route.js:235–238` fire-and-forget with only `console.error`. If Telegram is down, the admin's only fallback is the dashboard polling every 15s (`AdminOrdersSection.jsx:50–53`).
- **Fix:** persist notification status on the order, retry, surface failures in the dashboard.

### M15 — Manual UPI reconciliation is undocumented; order created only after "I Have Paid"
- No runbook for the money flow. The order is only created in `handleOrderSubmitted` (`Checkout.jsx:240–259`) *after* "I Have Paid" — if the customer pays but closes the modal first, the payment exists with no order.
- **Fix:** write an ops runbook; consider creating the order first as `AWAITING_PAYMENT`.

### M16 — Silent ₹399 fallback in the payment modal
- `UpiPaymentModal.jsx:29` — `const totalAmount = orderData.totalAmount || 399;`. If `totalAmount` is ever 0/missing, the QR charges ₹399 instead of erroring. (Same `|| 399` display pattern in `Orders.jsx:177,196` and `Home.jsx:145`.)
- **Fix:** render an error state when `totalAmount` is missing; never show a QR.

### M17 — No graceful shutdown; unbounded Telegram photo downloads
- No `SIGTERM`/`SIGINT` handler for server/Mongoose (only the bot stops itself); photos downloaded into memory with no size cap (`telegram.service.js:46–55`).
- **Fix:** shutdown handlers; cap download size.

### M18 — Env docs incomplete
- Root README documents only backend vars; `VITE_*` vars appear nowhere in either README. `ADMIN_UPI_ID` (singular fallback, `index.js:47`) is missing from `backend/.env.example`.
- **Fix:** document all vars; add/remove the fallback.

### M19 — Images have no failure fallback anywhere
- `ProductCard.jsx`, `Home.jsx`, `ProductDetails.jsx`, `Checkout.jsx` summary, `Orders.jsx` — plain `<img src>` with no `onError`. A dead Cloudinary URL renders as a broken-image icon.
- **Fix:** shared `onError` fallback to a local placeholder.

### M20 — Admin order polling: 15s full-list polling, external audio
- `AdminOrdersSection.jsx:44–50` (15s interval, full list, no pagination params though the backend supports `page`/`limit`); `:25–37` plays an mp3 from `assets.mixkit.co` on new pending orders (third-party host, autoplay may be blocked).
- **Fix:** send `?status=PENDING_VERIFICATION&limit=50`, bundle the chime locally.

---

## Low

- **L1 — No ErrorBoundary; no frontend 404 route.** `AppRoutes.jsx` has no `path="*"`. Any render error whitescreens the app.
- **L2 — Registration reveals email existence** (`user.route.js:46–51`, "This email is already registered"). Generic message or document the trade-off.
- **L3 — Guest-order visibility via email match + unpaginated customer order list** (`order.route.js:76–85`). Any logged-in user sees guest orders placed with their email. Paginate the customer branch; document the email-match behaviour as intended.
- **L4 — Telegram messages interpolate unescaped user input into Markdown; `/start` echoes the sender's chat ID to anyone** (`telegram.service.js`). Escape MarkdownV2 (or use HTML mode with escaping); restrict `/start` to admins.
- **L5 — Fetch failures look identical to an empty catalogue.** `All.jsx`, `Home.jsx`, `ProductDetails.jsx` — `catch` sets products to `[]`; `All.jsx:129–133` shows "No jerseys found in the vault." for both empty and failed loads. Home's hero falls back to an Unsplash hotlink. Separate error state with retry; self-host the fallback hero image.
- **L6 — Accessibility gaps.** UPI modal: no ESC-to-close, no focus trap, no `role="dialog"`/`aria-modal`, close button has no `aria-label`. `JerseyFormModal.jsx`: most `<label>`s are siblings without `htmlFor` (inputs have no `id`). `Checkout.jsx`: State `<label>` has no `htmlFor`; page uses buttons, not a `<form>`, so Enter doesn't submit. `ProductCard.jsx`: wishlist `aria-label` is always "Add to favourites" even when wishlisted.
- **L7 — Dead code.** `frontend/db.json` (mock products, `placehold.co` images) is imported nowhere; `useProductFilters.js` exports `useFilteredProducts` with no callers; `utils/api.js` exports `authHeaders` (never imported — pages use `apiFetch`); promo state/handlers in Checkout/Cart are dead weight.
- **L8 — `useProductFilters` URL sync never clears `category`.** Sync effect only calls `setCategory(catVal)` when truthy, so removing `?category=` leaves the old filter applied.
- **L9 — Admin form allows invalid product data.** `JerseyFormModal.jsx` — Price is `type="number"` with no `min`; `Products.js:13–16` requires price but has no `min: 0`.
- **L10 — README nits.** Structure section omits `middleware/`, `scripts/`, `tests/`; claims "Cloudinary SDK" but no `cloudinary` package is installed (uploads use raw `fetch` + unsigned preset); `frontend/README.md` is minimal (no build/lint/test scripts, env docs, or deploy notes); root `package.json` has no `test`/`build`/`start` scripts.
- **L11 — `VITE_STORE_WHATSAPP=91937455987` in `frontend/.env.example` looks like a real phone number** — verify it is a placeholder (an Indian number with country code is 12 digits; this is 11).
- **L12 — `mediaGroupMap` is in-memory** (`telegram.service.js:7`); breaks with multiple backend instances.

## Verified low-risk (no action needed)

- No live NoSQL injection: no raw `req.body`/`req.query` objects reach a query; Express 5's default simple query parser doesn't build nested objects. Still enable `mongoose.set("sanitizeFilter", true)` as defence in depth.
- No `$where`/`eval`/`new Function` in `backend/`; JWT payload is minimal (`{ userId }`); Gemini output is allowlist-validated; Telegram media-group map is cleaned up by timer; product `description` is stored verbatim from Gemini — frontend must render it as text, never via `dangerouslySetInnerHTML`.

---

## Original 7 criticals from the 15 Nov audit — final status at HEAD 08ef682

| # | Original critical | Status |
|---|---|---|
| C1 | Live Telegram token in README | Fixed in tree, **NOT remediated** — still in history at `7a7c10a`; revoke in BotFather + purge history |
| C2 | Order routes never mounted | **Fixed** (`index.js:43`) |
| C3 | Checkout field mismatch + missing `clearCart` | **Fixed** (field mapping + `clearCart` verified) |
| C4 | No auth on backend routes | **Fixed** (`protect`/`adminOnly` on all writes, order list, status change) |
| C5 | Unauthenticated password reset | **NOT fixed in practice** — token returned in response + logged (C4 above) |
| C6 | "admin" substring → admin + login auto-upgrade | **Fixed in mechanism**, residual remains — upgrade-only sync + pre-fix stale admins (M5) |
| C7 | Order totals trusted from client | **Fixed** — server recomputes everything |

**New criticals found in this audit:** C1 (build failure), C2 (Cart crash), C3 (Checkout navigate) — all regressions or pre-existing breaks, not new features. C6 (no CI) is what let them land.

---

## Phased next steps to production

### Phase 0 — Stop the bleeding (today, ~30 min)
1. Fix `Navbar.jsx:296–297` (delete stray fragment) → `npm run build` exits 0.
2. Fix `Cart.jsx:279–282` (use `estimatedShipping`, recompute the gap) → cart renders.
3. Fix `Checkout.jsx:256` (add `const navigate = useNavigate();`) → order success redirects to `/orders`.
4. Stop returning/logging the reset token (`user.route.js:184,189`; `ForgotPassword.jsx:28–51` auto-fill removal). Invalidate outstanding reset tokens.
5. Add CI (GitHub Actions: frontend build + lint, backend tests) on every push/PR.

### Phase 1 — Security hardening (before any real users)
6. **User-only:** revoke the old Telegram token in BotFather, rotate, purge git history (filter-repo/BFG + force-push).
7. Rate limiting + Helmet + generic 500 messages (H1, M4).
8. One-off DB cleanup of wrongly-upgraded admins + demotion logic (M5).
9. JWT: shorten life / add revocation, 401 handling, expiry checks (H4).
10. UTR validation `/^\d{12}$/` + unique index (H6).
11. Remove hardcoded UPI/Cloudinary fallbacks; lock the Cloudinary preset (H5).

### Phase 2 — Payments you can trust
12. Apply the Qraft/local-QR patch + stable order ID in `useState` (H2, H3). `npm run build` after applying.
13. Server as single source of truth for the displayed total; recovery path if the order POST fails after payment (M6, M15).
14. Never show a QR when `totalAmount` is missing (M16).
15. Write the manual-UPI ops runbook (reconciliation, accept/reject, refunds) (M15).

### Phase 3 — Make it solid
16. Deployment config: `vercel.json` + backend `railway.json`/Procfile + `DEPLOY.md` runbook; set `VITE_API_URL` in deploy env (H8).
17. `/health` endpoint, structured logging, error tracker (H7).
18. Stock model + qty caps + price floor (M2); order-status state machine (M1); regex escaping (M3).
19. Tests for order pricing/auth/admin guards; fix the 11 lint errors (H9).
20. Node 22 pin + `engines` (H10); MongoDB retry/backoff + verify Atlas backups (M13); Telegram alert retry (M14).

### Phase 4 — Polish before launch
21. Cart/checkout shipping reconciliation; remove fake promo UI (M6, M7).
22. 401/empty-state separation, image fallbacks, fetch timeouts, error boundary, 404 route (M8, M12, M19, L1, L5).
23. Accessibility pass (L6); dead-code cleanup (L7–L9); env docs completion (M18).
24. `npm audit` on a machine with normal registry access (it was blocked in this sandbox — HTTP 403 `policy_denied` — so dependency vulnerability counts are **unverified**, not clean).
25. End-to-end pass on staging: register → browse → cart → checkout → UPI modal → order in admin → accept via dashboard AND via Telegram → status in `/orders`. Then a cold-load check on the live URL.

### After Phase 0–1, the store can take orders. After Phase 2–3, it is production-ready rather than merely working.

---

## Caveats — what this audit did NOT verify

- **No live run:** no backend was running and no deployed environment exists yet, so the end-to-end flow (register → order → Telegram accept) is verified by code reading only.
- **No deployed env:** no `.env` exists on disk in this checkout, so the deployed env vars (`MONGO_URI`, `JWT_SECRET` strength, `CORS_ORIGIN`, `ADMIN_EMAILS`, `TELEGRAM_*`, `CLOUDINARY_*`, `GEMINI_API_KEY`, `ADMIN_UPI_IDS`) are unverified.
- **Token revocation:** whether the old Telegram token has been revoked in BotFather cannot be verified from code — only the user can confirm it.
- **`npm audit`:** blocked in this sandbox (registry audit endpoint HTTP 403 `policy_denied`). Dependency vulnerability counts are unverified, not clean. Versions themselves look current (Express 5.2.1, Mongoose 9.2.1, React 19.2, Vite 7.3.1, Tailwind 4.2.1).
- **Local clone is shallow** (3 commits); full-history checks were done by count/pattern only, with no secret values reproduced.

## Detailed per-area reports (from the three audit passes)

- Backend & security: `~/workspace/your_files/JerseyTrove-backend-security-audit-2026-11-19.md`
- Frontend & checkout: `~/workspace/your_files/JerseyTrove-frontend-checkout-audit-2026-11-19.md`
- Production readiness & deployment: `~/workspace/your_files/JerseyTrove-production-readiness-audit.md`
