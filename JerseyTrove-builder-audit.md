# JerseyTrove — Builder Agent Brief

## What this file is

A full audit of the JerseyTrove repo (https://github.com/Jineshraj/JerseyTrove), written so a builder/coding agent can fix everything in order without re-auditing. Work through the items in the order given. Verify each finding in the code before you fix it — file paths and line numbers are provided, but treat them as pointers, not gospel. Do not reproduce the leaked secret values anywhere (they are deliberately not quoted in this file).

**Audit date:** 15 November 2026. **Repo state:** single commit (`7a7c10a`, "production-ready setup"). **Tests:** none anywhere.

**Verification note:** Critical items C1–C7 were spot-verified against the source by the auditor (README secrets, unmounted order routes, Checkout field mismatch, missing `clearCart`, unused `protect` middleware, reset-password flow, `includes("admin")` escalation, client-trusted order totals). High/Medium/Low items were found by a full read of every source file; verify each one in code as you fix it.

## Project overview

JerseyTrove is a full-stack MERN e-commerce store for football jerseys (club, national-team and retro kits) with manual UPI payments. There is **no payment gateway**: the customer pays via a UPI deep-link/QR and clicks "I Have Paid"; the admin manually verifies the payment in their UPI app and confirms the order in the web admin panel or via Telegram.

- **Frontend** (`frontend/`): React 19 + Vite 7 + Tailwind CSS v4, React Router v7, react-hook-form + Zod, Sonner toasts. API calls are raw `fetch` (axios is installed but unused). State via `AuthContext`, `CartContext`, `WishlistContext`.
- **Backend** (`backend/`): Node + Express 5 + Mongoose 9 against MongoDB Atlas. JWT auth (bcryptjs). A Telegraf Telegram bot ingests new products (photo + caption → Google Gemini AI parsing → Cloudinary upload → MongoDB) and sends order alerts with Accept/Reject buttons.
- **Running it:** `cd backend && npm install && npm run dev` (port 5000); `cd frontend && npm install && npm run dev` (port 5173). Env vars per `backend/.env.example` and `frontend/.env.example`. Root `package.json` is empty `{}` — there is no root-level dev script.

## Ground rules for the builder agent

1. **Fix in the order in Phase order below.** Security first, then checkout-breaking bugs, then the rest.
2. **Do not regress working features.** Product archiving (60-day `lastVerifiedDate` filter), Telegram order notifications with Accept/Reject, pincode auto-detection, UPI deep-link + QR, and the admin verify flow are useful and working — fix the holes underneath them, don't remove them.
3. **Verify each fix by running it.** After backend changes: `cd backend && npm start` (or `npm run dev`) and hit the affected endpoints (valid + invalid inputs). After frontend changes: `cd frontend && npm run build` and `npm run lint`. There are no tests — add at least smoke tests for register/login, order-total computation and admin guards (see L3).
4. **Never trust the client for money.** Prices, totals, shipping, sizes and order status must always be computed or validated server-side.
5. **Never enforce authorisation in the browser.** Anything that matters (admin, order ownership) must be checked on the server. Client-side guards are UX only.
6. **Do not commit secrets.** Replace real values with placeholders, rotate anything that was exposed, and purge exposed values from git history (see C1).

## Fix order (phases)

1. **Phase 0 — C1:** Revoke the leaked Telegram bot token and scrub the README. Do this before anything else.
2. **Phase 1 — C2 + C4 + H1/H5:** Mount the order routes *with* `protect` + server-side admin checks.
3. **Phase 2 — C3:** Fix the Checkout field names and `clearCart`.
4. **Phase 3 — C5 + C6:** Replace the unauthenticated password reset; remove the `includes("admin")` escalation.
5. **Phase 4 — C7 + H3/H4:** Server-side pricing, backend-generated order id in the UPI intent, collect UTR.
6. **Phase 5:** H6–H8, then all Medium items, then Low/housekeeping (tests, dead deps, README corrections).

---

## CRITICAL

### C1. Live Telegram bot token + admin chat IDs + Cloudinary credentials committed in `README.md`
- **File:** `README.md` — "Environment Variables Setup" section (real values, not placeholders; `backend/.env.example` correctly uses placeholders, but the README does not).
- **What's wrong:** The README contains a real, working Telegram bot token, the real admin Telegram chat IDs, real Cloudinary cloud name + unsigned upload preset, real admin email addresses, and the real MongoDB Atlas cluster hostname. (Values deliberately not reproduced in this file — treat them as compromised.) `.env` is gitignored, so the author pasted real secrets into documentation instead.
- **Fix:** 1) Revoke/regenerate the Telegram bot token via BotFather immediately and rotate anything else exposed. 2) Replace the README env block with placeholders pointing at `backend/.env.example`. 3) Purge the values from git history (e.g. `git filter-repo`) since the repo is public on GitHub.
- **Acceptance:** No secret-looking values anywhere in the repo or its history; README env block matches `backend/.env.example`.

### C2. Order API routes imported but never mounted — all order endpoints 404
- **File:** `backend/index.js:7,34,37`
- **What's wrong:** `orderRoutes` is imported (line 7) but there is no `app.use("/api/orders", orderRoutes)` — only `/api/products` (34) and `/api/users` (37) are mounted. The frontend calls `/api/orders` from `Checkout.jsx`, `Orders.jsx` and `AdminOrdersSection.jsx`, so placing an order, viewing My Orders, and admin order verification all fail.
- **Fix:** Add `app.use("/api/orders", orderRoutes);` in `index.js` — but only together with auth (C4), otherwise it exposes all orders publicly.
- **Acceptance:** `POST /api/orders`, `GET /api/orders`, `PATCH /api/orders/:id/status` all respond; unauthenticated requests are rejected (C4).

### C3. Checkout is completely broken — form field-name mismatch + undefined `clearCart`
- **File:** `frontend/src/pages/Checkout.jsx:80-88, 207-213, 251`
- **What's wrong:** The form state uses keys `customerName`, `mobileNumber`, `altMobileNumber`, `flatNo`, `streetAddress`, `city` (lines 80–88) but `handleContinue` builds the order payload from `checkoutForm.fullName`, `.primaryPhone`, `.altPhone`, `.flatBuilding`, `.streetColony`, `.cityTown` (lines 207–213) — all `undefined`. The first `.trim()` throws a `TypeError`, so clicking "Proceed to Pay" crashes before the payment modal ever opens. Separately, `handleOrderSubmitted` calls `clearCart()` (line 251) but `CartContext` has no `clearCart` and Checkout only destructures `cartItems` — a second `ReferenceError` on the success path.
- **Fix:** Map payload fields to the real state keys (`customerName` → `fullName`, `mobileNumber` → `primaryPhone`, `flatNo` → `flatBuilding`, `streetAddress` → `streetColony`, `city` → `cityTown`); add `clearCart` to `CartContext` and destructure it in Checkout. Also make `flatNo` non-optional or give a default, since `Orders.customer.flatBuilding` is `required: true` in the schema and an empty string fails Mongoose required validation.
- **Acceptance:** A full checkout with a filled form reaches the UPI modal and, after "I Have Paid", submits the order and empties the cart without console errors.

### C4. No authentication or authorisation on ANY backend route
- **File:** `backend/middleware/protect.js` (whole file, unused); `backend/routes/product.route.js:9,88,124`; `backend/routes/order.route.js:14,30,96`
- **What's wrong:** A JWT `protect` middleware exists but is never imported by any route. Product creation/edit/delete, fetching all orders, and changing order status are all wide open to anyone on the internet. Admin status is enforced only in the browser (`AdminRoute.jsx` reads `isAdmin` from `localStorage`), and the admin panel's fetches send no token at all.
- **Fix:** Apply `protect` to all write routes and to order routes; add an `admin` middleware that verifies `isAdmin` from the **database** (not the client) for product writes and order management; make the frontend send the JWT (see H2).
- **Acceptance:** Unauthenticated `POST/PUT/DELETE /api/products/*`, `GET /api/orders`, `PATCH /api/orders/:id/status` return 401; a logged-in non-admin gets 403 on admin writes; an admin succeeds.

### C5. Password reset requires no verification — account takeover for any email
- **File:** `backend/routes/user.route.js:135-168`
- **What's wrong:** `POST /api/users/reset-password` accepts only `{email, newPassword}` and immediately overwrites the password hash. No reset token, OTP, email confirmation, or old-password check. Anyone who knows an email (including the admin's) can take over the account.
- **Fix:** Implement a proper flow: generate a random reset token, store its hash with an expiry on the user, email a reset link, and only then allow the password change. Never ship the current endpoint to production.
- **Acceptance:** `POST /api/users/reset-password` with just email + new password no longer changes anything; a token-based flow is required.

### C6. Any email containing "admin" becomes an admin — privilege escalation
- **File:** `backend/routes/user.route.js:16` (also applied at login, ~lines 104-110)
- **What's wrong:** `isEmailAdmin` returns true if `cleanEmail.includes("admin")` — so `admin123@gmail.com`, `myadmin@yahoo.com`, `administrator@…` are all granted `isAdmin: true` at registration. Worse, login recomputes it and **upgrades existing users** (`if (isAdminUser && !user.isAdmin) { user.isAdmin = true; ... }`).
- **Fix:** Delete the `.includes("admin")` clause; only exact matches against `ADMIN_EMAILS` should confer admin, and never auto-upgrade on login. Ideally, admin should be a server-side-only grant, not derivable from an email at signup.
- **Acceptance:** Registering `admin123@gmail.com` (or any email merely containing "admin") creates a normal user; logging in does not change `isAdmin`.

### C7. Order totals are fully trusted from the client — pay ₹1 for a ₹2,000 order
- **File:** `backend/routes/order.route.js:30,58-60`
- **What's wrong:** `POST /` takes `items` (with per-item `price`/`qty`), `subtotal`, `shippingFee`, `totalAmount` straight from `req.body` and saves them. The server never loads the products from MongoDB to check prices, never validates that items exist, never validates `qty >= 1` / `price >= 0`, and never recomputes the total. Combined with the self-attested "I Have Paid" button (H4), anyone can submit an order with `totalAmount: 1` and it is stored as a paid-pending order.
- **Fix:** On order creation, fetch each product by id from the DB, use DB prices, validate size is in `product.sizes`, validate quantities, and compute `subtotal = Σ price×qty` and shipping server-side from the state table. Reject any mismatch with 400.
- **Acceptance:** An order posted with a tampered `totalAmount` or tampered item prices is rejected, or saved with the server-computed total; unknown product ids and invalid sizes are rejected.

---
## HIGH

### H1. `GET /api/orders` returns every customer's full PII to anyone
- **File:** `backend/routes/order.route.js:14-22`; `frontend/src/pages/Orders.jsx:15-28`
- **What's wrong:** The endpoint has no auth, no user scoping and no pagination — it returns all orders with names, phone numbers and full addresses. The frontend "protects" this by filtering by email **client-side**, but the full dataset is still downloaded by every logged-in user.
- **Fix:** Require auth; regular users get `Order.find({ user: req.userId })` (requires wiring `user` on order creation — currently always null, see L12); admins get all, paginated.
- **Acceptance:** A logged-in user can only see their own orders; an admin can see all, paginated.

### H2. JWT is issued but never sent — auth is decorative; token stored in localStorage
- **File:** `frontend/src/pages/Login.jsx:61`, `Signup.jsx:60`, `frontend/src/context/AuthContext.jsx`; no `Authorization` header anywhere in `frontend/src`
- **What's wrong:** The token is saved inside `localStorage["jt_auth"]` and never attached to any request (axios is installed but unused; all calls are raw `fetch`). So even if the backend checked auth, the frontend would fail. Storing the JWT in localStorage also exposes it to any XSS.
- **Fix:** Create a shared API client that attaches `Authorization: Bearer <token>`; prefer an httpOnly cookie for the token if feasible.
- **Acceptance:** After login, every API call carries the token; logout clears it; protected endpoints accept the frontend's requests.

### H3. UPI payment note shows a different order ID than the database order
- **File:** `frontend/src/components/checkout/UpiPaymentModal.jsx` (~lines 34-42); `backend/routes/order.route.js:39-52`
- **What's wrong:** The modal generates its own random `JT-XXXX` for the UPI deep-link/QR (`orderData.orderId || JT-random`), but the backend ignores the client-supplied id and generates a different one. The admin verifying payment in their UPI app sees an order ID that matches no order in the DB.
- **Fix:** Create the order first (status `PENDING_PAYMENT`) and use the backend-generated `orderId` in the UPI intent/QR, or have the backend accept + validate a client-generated id.
- **Acceptance:** The order ID shown in the UPI app matches the order in the DB exactly.

### H4. Payment is purely self-attested — no proof of payment is collected
- **File:** `frontend/src/components/checkout/UpiPaymentModal.jsx` (`handleConfirmPaid`)
- **What's wrong:** Clicking "I Have Paid — Submit Order" submits the order with no transaction reference, UTR, or screenshot. This is manual verification by design, but combined with C7 it means an order can be created for ₹1 with zero evidence. At minimum the flow should require the UPI transaction ID/UTR.
- **Fix:** Require the UTR/txn-id field, store it on the order, and show it to the admin during verification. Long term, use a real payment gateway/webhook.
- **Acceptance:** Orders carry a UTR; the admin panel shows it next to each pending order.

### H5. Admin panel is protected only by editable localStorage
- **File:** `frontend/src/routes/AdminRoute.jsx:12,17`; `frontend/src/pages/Admin.jsx`; `frontend/src/components/admin/AdminOrdersSection.jsx`
- **What's wrong:** `AdminRoute` checks `user.isAdmin` from localStorage — any user can set `jt_auth` → `isAdmin: true` in DevTools and open `/admin`; the admin fetches send no auth header, so the backend cannot distinguish them anyway.
- **Fix:** Server-side admin check on every admin endpoint (see C4); keep the client-side guard only as UX.
- **Acceptance:** Setting `isAdmin: true` in localStorage no longer grants access to admin data or actions.

### H6. Mass assignment on product create/update; validators bypassed on update
- **File:** `backend/routes/product.route.js:9-10, 88, 94-96`
- **What's wrong:** `POST /` passes the entire `req.body` into `new Product(...)`, and `PUT /:id` passes `req.body` straight into `findByIdAndUpdate` with no whitelist and no `{ runValidators: true }` — so required-field/enum validation is skipped on update and arbitrary fields (including `createdAt`, `__v`) can be set.
- **Fix:** Whitelist allowed fields (`name, team, price, quality, fitType, collarType, categories, sizes, images, description, lastVerifiedDate`) and pass `{ runValidators: true, new: true }`.
- **Acceptance:** `PUT` with `createdAt`/`__v` in the body does not change them; invalid enum values are rejected on update.

### H7. Telegram bot has an auth bypass and an unauthenticated accept/reject path
- **File:** `backend/services/telegram.service.js:21, 182-211`
- **What's wrong:** (a) The photo-upload check is `if (adminChatIds.length > 0 && !adminChatIds.includes(senderId))` — if `TELEGRAM_ADMIN_CHAT_ID` is unset/empty, **anyone** on Telegram can add products via the bot. (b) The `callback_query` Accept/Reject handler never checks the sender's chat id — anyone who can trigger the callback (e.g. a forwarded admin message) can confirm or reject orders.
- **Fix:** Fail fast at startup if `TELEGRAM_ADMIN_CHAT_ID` is empty; add the sender check to the callback handler (and don't reveal the sender's chat id to unauthorised users — currently the rejection message leaks it).
- **Acceptance:** With no admin chat id configured the bot refuses to start; a non-admin Telegram user cannot add products or accept/reject orders.

### H8. Invalid IDs return 500 and leak internals
- **File:** `backend/routes/product.route.js` (GET/PUT/DELETE `/:id`); `backend/routes/order.route.js:102` (POST returns `details: error.message`)
- **What's wrong:** A malformed ObjectId throws a Mongoose `CastError` → 500 with `details: error.message`. Internal error text is returned to clients in several endpoints.
- **Fix:** Validate `mongoose.Types.ObjectId.isValid(id)` and return 400 (or 404); log errors server-side and return a generic message to clients.
- **Acceptance:** `GET /api/products/not-an-id` returns 400/404 with a generic message, not a 500 with internals.

---
## MEDIUM

| # | Finding | File(s) | Fix |
|---|---|---|---|
| M1 | Order-ID space is only 9,000 values (`JT-1000`–`JT-9999`) and the uniqueness loop is broken: after 10 collisions `isUnique` is still `false` but the code saves anyway → duplicate-key 500. `Math.random` is also predictable. | `backend/routes/order.route.js:8-9, 41-52` | Use a larger space (e.g. `JT-` + 8 random alphanumerics / nanoid / a counter) and throw (don't save) if a unique id can't be generated. |
| M2 | Shipping fee is inconsistent everywhere: Cart shows ₹299 / free over ₹8,000; Checkout charges state-based ₹50–80; backend defaults to ₹50 and trusts the client's value. | `frontend/src/pages/Cart.jsx` (summary), `frontend/src/pages/Checkout.jsx:46-62`, `backend/routes/order.route.js:59` | One server-side shipping table, used by cart, checkout and order creation. |
| M3 | Cart is not persisted — refresh empties it (wishlist *is* persisted to localStorage). | `frontend/src/context/CartContext.jsx` | Persist `cartItems` to localStorage like `WishlistContext`. |
| M4 | `Orders.jsx` displays wrong fields: `item.quantity` (schema is `qty`, so qty always shows 1) and `customer.street` / `customer.address` (schema is `flatBuilding`/`streetColony`/`cityTown`, so the address renders "undefined, …"). REJECTED orders are labelled "Order Payment Failed". | `frontend/src/pages/Orders.jsx:169, 183` | Use `qty` and the real schema field names; label REJECTED as "Rejected". |
| M5 | Duplicate React keys in cart: `key={item._id \|\| item.id}` — the same product in two sizes shares an `_id`. | `frontend/src/pages/Cart.jsx` (cart list render) | Use `key={item.cartKey}`. |
| M6 | Cloudinary unsigned upload preset + cloud name hardcoded in the client bundle, so anyone can upload arbitrary images to the store's Cloudinary account (quota abuse). Backend service also has hardcoded fallbacks. | `frontend/src/utils/cloudinary.js:4,7`; `backend/services/cloudinary.service.js:8-9` | Move uploads server-side with signed uploads; remove hardcoded fallbacks and fail fast when env vars are missing. |
| M7 | UPI QR code is generated by a third party (`api.qrserver.com`) with the UPI ID, amount and order id in the URL — payment data leaks to an external service. | `frontend/src/components/checkout/UpiPaymentModal.jsx` (~line 42) | Generate the QR locally (e.g. `qrcode` package) or server-side. |
| M8 | No pagination on any list endpoint (`GET /api/products`, `GET /api/orders` return everything). | `backend/routes/product.route.js`, `backend/routes/order.route.js` | Add `?page&limit` (or cursor) + total count. |
| M9 | No rate limiting anywhere — login, register, password-reset and order creation are unprotected against brute force / spam. | `backend/index.js`, `backend/routes/user.route.js` | Add `express-rate-limit` (stricter limits on auth routes) and consider a login lockout/delay. |
| M10 | No 404 handler or global error handler; server starts listening even if MongoDB fails to connect (connect failure is only logged). | `backend/index.js:24-28, 53` | Await the DB connection before `app.listen`; add 404 + central error middleware. |
| M11 | Gemini/regex price parsing is fragile: the regex takes the first 3–5 digit number in the caption as the price, so a year like "2002" becomes the price. | `backend/services/textParser.service.js` (regex parser + `Number(parsed.price) \|\| 399`) | Only accept a price when preceded by ₹/Rs/price; otherwise keep the 399 default. |
| M12 | "Unverified stock" threshold is 30 days on the product page but the backend archives after 60 days; the model comment/README say 30 days. | `frontend/src/pages/ProductDetails.jsx`, `backend/routes/product.route.js` (60-day query), `backend/models/Products.js` | One shared constant for the archive/unverified threshold. |
| M13 | WhatsApp "Enquire Availability" link has no phone number (`https://wa.me/?text=...`) — opens WhatsApp with no recipient. | `frontend/src/pages/ProductDetails.jsx` | Add the store WhatsApp number via env/config. |
| M14 | Promo-code UI is dead in two places: the "Apply" buttons have no `onClick` and the code never affects totals. | `frontend/src/pages/Cart.jsx`, `frontend/src/pages/Checkout.jsx` | Implement promo logic or remove the UI. |
| M15 | JWT lives 30 days with no refresh or revocation; nothing verifies `JWT_SECRET` is set at boot (login would 500 if missing). | `backend/routes/user.route.js:56,114`; `backend/index.js` | Fail fast if `JWT_SECRET` is missing; use a shorter expiry + refresh tokens. |
| M16 | Admin form sends `_id`/`__v`/timestamps in the PUT body (`editJersey` spreads the whole jersey object) and has no client-side validation — empty name/price reaches the backend and 500s. | `frontend/src/pages/Admin.jsx` (`editJersey`, `handleSave`) | Build an explicit payload with only editable fields; validate required fields before save. |
| M17 | Admin orders poll `GET /api/orders` every 6 seconds forever, with no backoff; the notification chime is an external mixkit MP3 (autoplay is often blocked). | `frontend/src/components/admin/AdminOrdersSection.jsx` | Longer interval with backoff/stop on error; bundle the sound file locally. |
| M18 | Navbar search re-fetches the entire product list on every keystroke (250 ms debounce) with no server-side search. | `frontend/src/components/layout/Navbar.jsx` (search effect) | Add a server-side `?q=` search endpoint, or cache the product list once. |
| M19 | `seedProducts.js` is not idempotent — re-running it inserts duplicate products (no unique constraint on name). | `backend/scripts/seedProducts.js` | Clear or upsert instead of blind `insertMany`. |
| M20 | `Latest` page forces `setSortBy("newest")` in an effect while the sort dropdown doesn't offer it — hidden state the user can accidentally override. | `frontend/src/pages/Latest.jsx` (~lines 52-55) | Make "Newest" a real, visible sort option. |

---
## LOW / HOUSEKEEPING

- **L1 — Unused dependencies:** backend `mongodb` and `form-data` are never imported; `nodemon` is in `dependencies` not `devDependencies`. Frontend `axios` is installed but never used, and `json-server` sits in `dependencies` with a leftover `db.json` mock (USD prices, placeholder images) and an `npm run server` script. Remove or move to devDeps.
- **L2 — Root `package.json` is `{}`** — no scripts or workspaces; add `install:all` / `dev` convenience scripts or delete it.
- **L3 — No tests at all**; backend's `test` script just prints an error and exits 1. Add at least smoke tests for register/login, order-total computation and admin guards.
- **L4 — README inaccuracies:** claims Tailwind **v3** (actually v4 — `@tailwindcss/vite`, `@import "tailwindcss"` in `index.css`); claims admin is "secured by `ADMIN_EMAILS`" (only client-side, see C4/H5); calls the password-reset flow "secure" (see C5); the "30-day timer" comment (Products model) vs the 60-day archive query. `frontend/README.md` is still the stock Vite template.
- **L5 — `frontend/index.html`:** title is just "jerseytrove", no meta description, still the default `vite.svg` favicon.
- **L6 — `useProductFilters`:** `useFilteredProducts` is exported but never used; `toggleFilter` doesn't write back to the URL, so a refresh loses manually-toggled filters while URL params re-apply; the category fallback does `String(item.category)` which can match the literal string "undefined". (`frontend/src/hooks/useProductFilters.js`)
- **L7 — Home "Latest" isn't sorted:** `products.slice(0, 10)` in insertion order — `Latest.jsx` sorts by newest but `Home.jsx` doesn't, so the two disagree. (`frontend/src/pages/Home.jsx`)
- **L8 — Inconsistent price formatting:** `formatPrice` (INR `Intl`) is used only in `ProductCard`; everywhere else it's manual `₹{...}` + `toLocaleString("en-IN")`. Use one helper.
- **L9 — Pincode lookup has no debounce/abort;** if the user already typed a city, the detected district is ignored. (`frontend/src/pages/Checkout.jsx: fetchPincodeDetails`)
- **L10 — Weak validation:** frontend email regex is `/\S+@\S+\.\S+/`; the backend `User` schema has no email-format validator and no minimum password length (frontend enforces 6, backend enforces none).
- **L11 — Register race:** duplicate-email check is find-then-save; the unique index backstops it, but the duplicate-key error surfaces as a 500, not a 400.
- **L12 — Orders are never linked to accounts:** Checkout never sends `user`, so `Order.user` is always null; "My Orders" relies on email matching. Send the logged-in user's id and filter by it (see H1).
- **L13 — Accessibility nits:** navbar search results are `div`s with `onClick` (not keyboard-focusable); `JerseyFormModal` has no Escape-to-close or focus trap. Add `role="button"`/`tabIndex`/keyboard handlers, or use real buttons; add Esc handling to modals.
- **L14 — Minor:** `backend/.env.example` has `GEMINI_API_KEY` commented out even though `textParser.service.js` reads it; `index.html` lang is fine; hero counter `0{idx+1} / 0{length}` breaks at ≥10 items (cosmetic).
- **L15 — No `engines`/`.nvmrc`:** Node version isn't pinned anywhere.

---

## What's actually good (verified — don't regress)

- Passwords are bcrypt-hashed (10 rounds); emails are trimmed/lowercased consistently.
- Auth *forms* have solid client validation (Zod + react-hook-form).
- CORS uses an explicit origin allowlist (not `*`).
- Cart is keyed by product+size (`cartKey`), so sizes don't collide; wishlist persists to localStorage with safe JSON parsing.
- Product archiving (60-day `lastVerifiedDate` filter), Telegram order notifications with Accept/Reject, pincode auto-detection, UPI deep-link + QR, and the admin "verify" flow are genuinely useful features — they just sit on top of the auth/pricing holes above.
- `protect.js` middleware itself is correctly written — it simply isn't wired in.

---

## Verification checklist (run before handing back)

- [ ] Backend boots with valid env; boots fail loudly with missing `MONGO_URI` / `JWT_SECRET` / `TELEGRAM_ADMIN_CHAT_ID`.
- [ ] `GET /api/products` works; `POST /api/products` without a token → 401; with a non-admin token → 403.
- [ ] `POST /api/orders` with a tampered total is rejected or corrected to the server-computed total.
- [ ] `GET /api/orders` as a normal user returns only their own orders.
- [ ] Full checkout flow end-to-end (fill form → UPI modal → submit → order appears in admin, cart empties).
- [ ] `POST /api/users/reset-password` with only email + new password does nothing.
- [ ] Registering an email that merely contains "admin" does not create an admin.
- [ ] `cd frontend && npm run build` passes; `npm run lint` passes.
- [ ] Telegram bot: non-admin user cannot add products or accept/reject orders.
- [ ] No secret-looking values in the repo (`grep -ri "bot[0-9]*:"` / token patterns) or in git history.
