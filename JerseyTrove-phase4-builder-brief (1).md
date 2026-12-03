# JerseyTrove — Phase 4 Builder Brief (polish before launch)

For the builder agent. Repo: https://github.com/Jineshraj/JerseyTrove, branch `main`.
Source audit: `JerseyTrove-production-audit-2026-11-19.md` (19 Nov 2026).

**Goal:** the rough edges that make the store feel broken or untrustworthy are gone, the leftover audit items are closed, and the whole flow is proven end to end on staging before real customers touch it.
**Estimated effort:** ~1 day, plus the end-to-end pass.

**Prerequisites — read before starting:**
- **Phase 0, Phase 1, Phase 2 and Phase 3 must be done and green first.** Several items here depend on them: the `|| 399` display fallbacks (Phase 2 fixed the charging one), the admin verification (Phase 1's auth), and the end-to-end pass needs the Phase 3 deploy config and a staging deploy. **Status update 3 Dec 2026: Phases 0/1 are implemented locally in the owner's workspace but uncommitted — the remote is still at `08ef682` and `main` is the only branch. Commit Phases 0–3 first, then run Phase 4 on the new HEAD.** Do not start Phase 4 on the old HEAD.
- **The Telegram token revoke + history purge (user-only) must happen before the builder starts.** The purge rewrites history; a builder clone made before it will diverge.
- **Two items from the audit's phased list were already done in earlier phases — do not redo them:** the error boundary is Phase 0 item 4, and the price `min="0"` on the admin form is Phase 3 item 3. They are not listed again here.
- **Leftovers:** items 9–16 below are audit findings that the original phased list did not assign to any phase. They land here so nothing is dropped silently.
- **Line numbers in this brief are anchored to HEAD `08ef682`.** Phases 0–3 shifted lines in the files below, so match by symbol/code content, not by line number.
- **Corrections 3 Dec 2026:** this brief was cross-checked against the code by a second agent and five findings were fixed — the `useProductFilters.js` deletion would have broken 5 pages (item 8), the register anti-enumeration fix would have crashed Signup (item 14), `includeArchived` needs `optionalAuth` not route-level `protect` (item 11), `GET /api/users/me` already exists (item 10), and the `|| 399` display fallbacks deferred from Phase 2 were missing (new item 19). Each fix is marked **[fixed 3 Dec]**.

---

## Item 1 — Remove the fake promo UI (30 min)

**Where:** `frontend/src/pages/Cart.jsx:94–95, 237–260` (`promoOpen`/`promoCode` state; any non-empty code toasts "currently invalid or expired"), `frontend/src/pages/Checkout.jsx` (same promo state/handlers).

**What is wrong:** a visible, interactive feature that can never succeed. Every code the user tries is "invalid or expired".

**Fix:** delete the promo UI, state and handlers from both pages. Do not build a promo system in this phase — if the owner wants one later, that is a new server-side feature (codes stored in the DB, validated on the server at order time), not a frontend toast.

**Acceptance:** no promo input, button or toast remains in Cart or Checkout; `grep -ri "promo" frontend/src/pages/Cart.jsx frontend/src/pages/Checkout.jsx` returns nothing.

## Item 2 — Separate 401 / error / empty states in Orders and Admin orders (1 hour)

**Where:**
- `frontend/src/pages/Orders.jsx:20–30` (non-OK response → `setOrders([])` → "No active orders"; `catch` → `setOrders([])`)
- `frontend/src/components/admin/AdminOrdersSection.jsx:15–45` (failed fetch silently leaves an empty list, no error UI)

**What is wrong:** an expired token, a network failure and genuinely having no orders all look identical — an empty list. A logged-out user sees "No active orders" and assumes the store lost their orders.

**Fix:**
1. `Orders.jsx`: three distinct states — loading spinner; error state with a retry button (network/server error); empty state ("No active orders yet"). On a **401**, clear `jt_auth` and redirect to `/login` (Phase 1's 401 handling in `apiFetch` should already do this — wire this page to it rather than swallowing the 401).
2. `AdminOrdersSection.jsx`: same separation — loading, error state with retry, empty state. A failed fetch must never render as an empty order list.

**Acceptance:** with the backend stopped, both pages show an error state with a retry button (not "No active orders"); with an expired token, the user is sent to `/login`; with zero orders, the empty state shows.

## Item 3 — Fetch timeouts (30 min)

**Where:** `frontend/src/utils/api.js` (`apiFetch` is a bare `fetch`), `frontend/src/pages/Checkout.jsx:125` (pincode lookup to `api.postalpincode.in`), the UPI config fetch in `UpiPaymentModal.jsx`. Repo-wide grep for `AbortController`/`AbortSignal`: zero hits.

**What is wrong:** a hung request hangs the UI forever with no feedback.

**Fix:** add a 10-second timeout via `AbortSignal.timeout(10000)` in `apiFetch` and in the pincode lookup and UPI config fetch. On timeout, show a user-facing error ("Request timed out — please check your connection and try again"). Do not retry automatically — one clear error is better than a silent hang.

**Acceptance:** with the backend black-holed (not stopped — e.g. a request that never responds), the UI shows a timeout error within ~10 seconds instead of hanging.

## Item 4 — Image failure fallbacks (30 min)

**Where:** `ProductCard.jsx`, `Home.jsx`, `ProductDetails.jsx`, `Checkout.jsx` (order summary), `Orders.jsx` — plain `<img src>` with no `onError` anywhere (verified: zero `onError` handlers in `frontend/src`).

**What is wrong:** a dead Cloudinary URL renders as a broken-image icon.

**Fix:** add one shared fallback (a small `ProductImage` component or a shared `onError` handler) that swaps a failed image for a local placeholder image bundled with the app. Apply it to every product image in the five files above.

**Acceptance:** point a product's image URL at a dead link → the placeholder shows, no broken-image icon anywhere on the page.

## Item 5 — 404 route (15 min)

**Where:** `frontend/src/routes/AppRoutes.jsx:28–53` (no `path="*"` route).

**What is wrong:** an unknown URL renders a blank layout instead of a Not Found page.

**Fix:** add `<Route path="*" element={<NotFound />} />` with a simple Not Found page (message + a button back to `/`). The error boundary itself is Phase 0 item 4 — do not redo it here.

**Acceptance:** visiting `/definitely-not-a-page` shows the Not Found page, not a blank screen.

## Item 6 — Fetch-failure states in the catalogue (30 min)

**Where:** `All.jsx`, `Home.jsx`, `ProductDetails.jsx` — `catch` sets products to `[]`; `All.jsx:129–133` shows "No jerseys found in the vault." for both an empty catalogue and a failed load. Home's hero falls back to an Unsplash hotlink.

**What is wrong:** a failed load looks identical to an empty shop, and the hero depends on a third-party hotlink.

**Fix:**
1. Separate error state with a retry button in `All.jsx`, `Home.jsx` and `ProductDetails.jsx` — a failed fetch must not render as "no jerseys found".
2. Self-host the fallback hero image (bundle it with the app) instead of the Unsplash hotlink.

**Acceptance:** with the backend stopped, the catalogue pages show an error state with retry; the hero image loads with no third-party request.

## Item 7 — Accessibility pass (1 hour)

**Where:**
- `UpiPaymentModal.jsx` — no ESC-to-close, no focus trap, no `role="dialog"`/`aria-modal`, close button has no `aria-label`
- `JerseyFormModal.jsx` — most `<label>`s are siblings without `htmlFor` (inputs have no `id`)
- `Checkout.jsx` — State `<label>` has no `htmlFor`; the page uses buttons, not a `<form>`, so Enter does not submit
- `ProductCard.jsx` — wishlist `aria-label` is always "Add to favourites", even when wishlisted

**Fix:**
1. UPI modal: ESC closes it, focus is trapped while open, `role="dialog"` + `aria-modal="true"`, close button gets `aria-label="Close payment dialog"`.
2. `JerseyFormModal.jsx`: every `<label>` gets `htmlFor` matching its input's `id`.
3. `Checkout.jsx`: State label gets `htmlFor`; wrap the checkout fields in a real `<form>` so Enter submits (keep the existing validation on submit).
4. `ProductCard.jsx`: wishlist `aria-label` reflects state ("Add to favourites" / "Remove from favourites").

**Acceptance:** keyboard-only run-through — Tab reaches every control, ESC closes the modal, Enter submits checkout, and a screen-reader label check shows no unnamed buttons in the modal or product card.

## Item 8 — Dead-code cleanup (1 hour)

**Where:**
- `frontend/db.json` (mock products, `placehold.co` images — imported nowhere)
- `frontend/src/hooks/useProductFilters.js` — **do NOT delete this file [fixed 3 Dec]**
- `frontend/src/utils/api.js` (exports `authHeaders`, never imported — pages use `apiFetch`)
- Promo state/handlers (removed in item 1 — confirm nothing references them afterwards)

**What is wrong — and what the original draft of this item got wrong:** the first version of this brief said to delete `useProductFilters.js` because it "exports `useFilteredProducts`, no callers". That was a misread. The file's **default export `useProductFilters`** is imported by **five** storefront pages — `All.jsx:7`, `Clubs.jsx:7`, `Latest.jsx:7`, `NationalTeams.jsx:7`, `Retro.jsx:7` — and deleting the file would fail `vite build` on all five. Only the inner `useFilteredProducts` (returned in the hook's return object) has no callers.

**Fix:**
1. Delete `frontend/db.json` only.
2. Inside `useProductFilters.js`, remove **only** the unused `useFilteredProducts` definition and its `useMemo` import (the import becomes unused once the function is gone — leaving it would be a lint error). Keep the file and everything else in it.
3. **Actually fix the L8 URL-sync bug** instead of deleting it with the file: the sync effect does `if (catVal) { setCategory(catVal); }` with no `else`, so removing `?category=` from the URL never clears the category. Add `else { setCategory(""); }` (the `teamSearch` branch already has the matching `else` — mirror it).
4. Remove the unused `authHeaders` export from `api.js`. Run the build and lint after each change.

**Acceptance:** `npm run build` exits 0; `npm run lint` 0 errors; `grep -rn "useFilteredProducts\|authHeaders" frontend/src` returns nothing; removing `?category=` from the URL clears the category filter on the page.

## Item 9 — Password policy + change-password (1 hour)

**Where:** `backend/models/User.js:15–18` (password `minlength: 6`, no maximum — bcrypt silently truncates past 72 bytes), `backend/routes/user.route.js:38–44, 247–253` (register/reset). No change-password route exists.

**What is wrong:** minimum 6 characters, no complexity, no maximum, and a user who suspects their password is compromised has no way to change it without the reset flow.

**Fix:**
1. Minimum 8 characters, maximum 72 characters (enforced server-side on register and reset — bcrypt truncates past 72 bytes, so a longer password would silently weaken to its first 72 bytes).
2. Reject a built-in list of common passwords (at minimum: `password`, `password123`, `12345678`, `qwerty123`, `letmein`, `admin123`, `jerseytrove` — keep the list in one place in the code).
3. Add `POST /api/users/change-password` behind `protect`: body `{ currentPassword, newPassword }`; verify the current password with bcrypt, then hash and save the new one. Return a generic success; do not reveal whether the current password was wrong vs. the new one invalid — use one message for both ("Current password is incorrect or the new password is invalid").
4. **Match the frontend minimums to the backend [fixed 3 Dec]:** the frontend still enforces 6 characters in three places — `Signup.jsx:15` (`z.string().min(6, ...)`), `Login.jsx:14` (same), and `ForgotPassword.jsx:59` (`newPassword.length < 6`). Update all three to 8, with matching error copy, so the frontend never accepts a password the backend will reject (or vice versa).

**Acceptance:** registering with a 7-character password → 400; with `password123` → 400; with a 73-character password → 400; change-password with the wrong current password → 400 and the old password still works; with the right one → 200 and the new password logs in; the Signup, Login and reset forms all reject a 7-character password client-side before submitting.

## Item 10 — Verify admin status against the server (30 min)

**Where:** `frontend/src/routes/AdminRoute.jsx` (reads `user` from `AuthContext`, which is built from `jt_auth` in localStorage — user-editable, so anyone can flip `isAdmin: true` and render the admin UI). The backend already enforces `adminOnly` on the APIs, so no data leaks today — but the defence is single-layer.

**Fix:**
1. **The endpoint already exists — do not create it [fixed 3 Dec].** `GET /api/users/me` is already in `backend/routes/user.route.js:248`, behind `protect`, returning `{ success: true, user: { _id, name, email, isAdmin } }`. Note the shape: `isAdmin` lives on `data.user`, not at the top level.
2. `AdminRoute` calls `GET /api/users/me` on mount (via `apiFetch`) and redirects to `/login` unless `data.user?.isAdmin` is true. Do not trust the localStorage flag for gating.

**Acceptance:** flip `isAdmin` to `true` in localStorage as a non-admin user and visit `/admin` → redirected to `/login` (or shown an access-denied page), and no admin API call succeeds.

## Item 11 — Require auth for `includeArchived` (30 min)

**Where:** `backend/routes/product.route.js:64–77` (public `GET /` honours `includeArchived=true` with no auth check — it bypasses the 60-day hide); `frontend/src/pages/Admin.jsx:54` (fetches it with a bare `fetch`, no auth headers).

**Fix:**
1. Backend: put `optionalAuth` on `GET /api/products` (currently no auth middleware at all — `product.route.js:64`) and only honour `includeArchived === "true"` when `req.user?.isAdmin === true`. Otherwise silently apply the 60-day hide. **Do not put `protect` + `adminOnly` on the whole GET route [fixed 3 Dec]** — the route serves unauthenticated shoppers on `/`, `/all`, `/retro` and the rest of the storefront, and gating it would break the shop for every logged-out visitor. `optionalAuth` (`backend/middleware/protect.js`) populates `req.user` when a valid token is present and continues without one, which is exactly the shape this needs.
2. `Admin.jsx:54`: switch the fetch to `apiFetch` so the JWT is sent.

**Acceptance:** unauthenticated `GET /api/products?includeArchived=true` returns only the public (recently verified) products; an admin request returns the archived ones too; the public storefront still loads with no token at all.

## Item 12 — Telegram message hardening (30 min)

**Where:** `backend/services/telegram.service.js` — messages use `parse_mode: "Markdown"` with user input interpolated unescaped (`:24, 31, 86, 149, 178, 219`); `/start` (`:169–178`) echoes the sender's chat ID to anyone who messages the bot.

**What is wrong:** a product name or customer name containing Markdown characters (`_`, `*`, `` ` ``, `[`) can break message formatting or inject formatting; and anyone can learn the bot's admin chat ID handling by messaging `/start`.

**Fix:**
1. Escape user-controlled values before interpolating them into Markdown messages (escape the MarkdownV2 special characters, or switch the bot to HTML mode with HTML escaping — pick one and use it consistently).
2. `/start` replies only when the sender's chat ID matches `TELEGRAM_ADMIN_CHAT_ID`; anyone else gets no reply (or a generic "This bot is private" message with no IDs in it).

**Acceptance:** a product named with `_` and `*` characters renders literally in the Telegram message (no broken formatting); messaging `/start` from a non-admin account reveals no chat ID.

## Item 13 — Env docs + README nits (1 hour)

**Where:** root `README.md` (documents only backend vars; structure section omits `middleware/`, `scripts/`, `tests/`; claims "Cloudinary SDK" but no `cloudinary` package is installed — uploads use raw `fetch` + unsigned preset); `frontend/README.md` (minimal — no build/lint/test scripts, env docs or deploy notes); `frontend/.env.example` (`VITE_STORE_WHATSAPP=91937455987` — 11 digits; an Indian number with country code is 12).

**Fix:**
1. Root README: **verify the `VITE_*` env vars are documented [fixed 3 Dec]** — Phase 1's env-docs item added them to the root README, so do not re-add them; check they are present and accurate, and only add what is missing. Add the missing directories (`middleware/`, `scripts/`, `tests/`) to the structure section, fix the "Cloudinary SDK" claim to describe the actual raw-`fetch` upload, and link `DEPLOY.md` (Phase 3) and `OPS.md` (Phase 2).
2. `frontend/README.md`: add the build/lint/test scripts, the env vars, and a deploy note pointing at `DEPLOY.md`.
3. Verify `VITE_STORE_WHATSAPP` — if `91937455987` is not the real store number, replace it with a clearly-marked placeholder; if it is real, confirm with the owner that publishing it in the repo is intended.
4. Root `package.json`: add `test`/`build`/`start` scripts (or document why the repo has none).

**Acceptance:** a fresh clone can be configured and deployed from the READMEs + `.env.example` files + `DEPLOY.md` alone; no documented var is missing, and no documented var is one the code no longer reads.

## Item 14 — Registration must not reveal email existence (15 min)

**Where:** `backend/routes/user.route.js:46–51` (register returns "This email is already registered").

**What is wrong:** anyone can enumerate registered emails. The forgot-password endpoint already returns a generic success for unknown users — registration should match that behaviour.

**Fix:**
1. On an already-registered email, return the **identical** tokenless success response as a new registration would get — `{ success: true, message: "If this email is not registered, an account has been created. Please check your inbox / log in." }` (pick the wording, but the body must be byte-identical on both paths, including the status code — 200 both times, not 400 for one and 200 for the other).
2. **Update `Signup.jsx` to handle the tokenless response [fixed 3 Dec].** Today `Signup.jsx:54–63` builds `authData` from `result.user.email`, `result.user.name`, `result.user._id` and `result.token` and calls `login(authData)` unconditionally — a tokenless `{ success: true, message }` would crash with `Cannot read properties of undefined (reading 'email')`. Change it: if `result.token` is present, log the user in as today; if it is absent, redirect to `/login` with a neutral toast ("Account created — please log in", or the same message the API returned). **Consequence to state plainly:** auto-login after signup goes away — every new signup lands on the login page. That is the price of not leaking email existence, and it is the correct trade-off here. Document it in a code comment.
3. Do not "fix" this by returning a token for existing accounts — there is no password to verify, so no valid JWT can be issued for them.

**Acceptance:** registering twice with the same email returns the identical response body and status both times, with no signal that the email was already registered; signing up with a new email redirects to `/login` with the toast (no crash, no auto-login); signing up with an existing email behaves identically from the user's side.

## Item 15 — Guest-order visibility: paginate + document (30 min)

**Where:** `backend/routes/order.route.js:76–85` (customer order list: any logged-in user sees guest orders placed with their email; the customer branch is unpaginated).

**Fix:**
1. Paginate the customer branch the same way the admin branch is paginated (`page`/`limit`).
2. Document the email-match behaviour in a code comment and in `OPS.md` (Phase 2): a guest order placed with an email becomes visible to a later account registered with that same email — that is intended, not a leak, because the email is the identifier the customer gave at checkout.

**Acceptance:** the customer order list honours `page`/`limit`; the behaviour is documented in code and in `OPS.md`.

## Item 16 — Single-instance Telegram bot: document, don't rebuild (15 min)

**Where:** `backend/services/telegram.service.js:7` (`mediaGroupMap` is in-memory).

**What is wrong:** the media-group map breaks if the backend ever runs as multiple instances — two instances would each hold half the map.

**Fix:** no code change in this phase. Document in `DEPLOY.md` (Phase 3) that the backend runs as a **single instance** and must not be scaled horizontally without moving this state out (Redis). If horizontal scaling is ever planned, that is a separate piece of work.

**Acceptance:** `DEPLOY.md` states the single-instance constraint and why.

## Item 17 — `npm audit` on a machine with normal registry access (30 min)

**What is wrong:** `npm audit` could not be run in the audit sandbox (registry audit endpoint HTTP 403 `policy_denied`), so dependency vulnerability counts are **unverified**, not clean. Versions look current (Express 5.2.1, Mongoose 9.2.1, React 19.2, Vite 7.3.1, Tailwind 4.2.1) — but "looks current" is not an audit.

**Fix:** run `npm audit` in `frontend/` and `backend/` on a machine with normal registry access. Fix every **high** and **critical** finding (upgrade the dependency, or document why it cannot be upgraded and what mitigates it). Record the final counts in the PR description.

**Acceptance:** `npm audit` output for both tiers is attached to the PR, with zero high/critical findings outstanding or documented.

## Item 18 — End-to-end pass on staging + cold-load check (half day)

**Where:** the staging deploy from Phase 3 (`DEPLOY.md`).

**What is wrong:** nothing so far has proven the whole flow works with real requests against a deployed backend — every finding in the audit was verified by code reading only.

**Fix — run this checklist on staging, by hand, and record the result for each line:**
- [ ] Register a new account → log in → log out → log in again
- [ ] Browse the catalogue → open a product → add to cart → change quantity → remove an item
- [ ] Checkout with a real address → "Proceed to Pay" → QR scans in a UPI app with the right amount and order ID
- [ ] Pay → submit the UTR → order appears in `/orders` as `PENDING_VERIFICATION`
- [ ] Accept the order in the admin dashboard → status in `/orders` becomes `CONFIRMED`
- [ ] Accept another order via Telegram → status becomes `CONFIRMED`
- [ ] Reject an order via Telegram → status becomes `REJECTED`
- [ ] Move an order `CONFIRMED` → `SHIPPED` → `DELIVERED` (and confirm an illegal jump is rejected with 409)
- [ ] Forgot-password flow end to end via the emailed token (Phase 1)
- [ ] Cold-load check on the live URL: first load on a fresh browser profile, no errors, catalogue loads, no localhost API calls in the Network tab
- [ ] Admin upload of a product photo via Telegram → appears in the catalogue

**Acceptance:** every line above is checked off with the staging URL and the time it was run recorded in the PR description. Any line that fails stops the launch — fix it, re-run the pass, and record the new result.

## Item 19 — Remove the remaining `|| 399` display fallbacks (15 min) [fixed 3 Dec]

**Where:** `frontend/src/pages/Orders.jsx:177` (`₹{item.price || 399}`), `:196` (`(order.totalAmount || order.subtotal || 399)`), `frontend/src/pages/Home.jsx:145` (`₹{currentHeroItem.price || 399}`).

**What is wrong:** Phase 2's brief deferred these display-only fallbacks to Phase 4 — Phase 2 fixed the charging one in the UPI modal, but these three still show ₹399 whenever a price or total is missing. This item was missing from the original draft of this brief; it is restored here so nothing is dropped.

**Fix:** replace each fallback with an explicit missing-value state — show "—" or "Price unavailable" for a missing item price, and an error state (not a number) for a missing order total. Never invent a price. Do not reuse the `|| 399` pattern anywhere.

**Acceptance:** set a product's price to `null` in the DB → the storefront and order pages show "—" / "Price unavailable", never ₹399; an order with no `totalAmount` shows an error state, never ₹399. `grep -rn "|| 399" frontend/src` returns nothing.

---

## Do NOT do in this phase

- Do not change the payment flow, order totals, shipping table, or the status machine — Phases 2 and 3 own those.
- Do not build a promo system — item 1 removes the fake UI; a real promo system is a new feature, not this phase.
- Do not add a payment gateway, a CDN, Redis, or horizontal scaling — none of those is in this phase.
- Do not change auth, JWT, the admin allowlist, or any Phase 1 item.
- Do not commit any `.env` file or real credential, token, password, or app password. `.env.example` files only, placeholders only.

## Final acceptance checklist (all must pass before this phase is called done)

- [ ] No promo UI remains in Cart or Checkout
- [ ] Orders and Admin orders distinguish loading / 401 / error / empty; 401 sends the user to `/login`
- [ ] Hung requests time out at ~10s with a user-facing error
- [ ] Dead image URLs show the local placeholder, never a broken-image icon
- [ ] Unknown URL shows the Not Found page
- [ ] Catalogue fetch failures show an error state with retry; hero image is self-hosted
- [ ] Keyboard-only run-through passes; modal has ESC, focus trap and dialog semantics; labels are wired up
- [ ] `db.json` deleted; `useFilteredProducts` and its `useMemo` import removed from `useProductFilters.js` (file kept, all 5 pages still build); `authHeaders` export removed; removing `?category=` clears the category filter; build + lint clean
- [ ] 7-character and common passwords rejected; 73-character password rejected; change-password works; Signup/Login/reset forms all enforce 8 characters client-side
- [ ] Flipping `isAdmin` in localStorage no longer opens `/admin` (`GET /api/users/me` already exists — `AdminRoute` checks `data.user?.isAdmin`)
- [ ] `includeArchived=true` honoured only for admins via `optionalAuth`; public storefront still loads with no token; `Admin.jsx` uses `apiFetch`
- [ ] Telegram messages escape user input; `/start` from a non-admin reveals nothing
- [ ] READMEs + `.env.example` files are complete and accurate (`VITE_*` docs already added in Phase 1 — verify, don't re-add); WhatsApp number verified
- [ ] Registering twice with the same email returns identical responses; new signups redirect to `/login` (no auto-login, no crash)
- [ ] No `|| 399` fallback remains anywhere in `frontend/src`
- [ ] Customer order list paginated; email-match behaviour documented
- [ ] Single-instance constraint documented in `DEPLOY.md`
- [ ] `npm audit` clean (or documented) for both tiers
- [ ] End-to-end staging checklist fully checked off, with URL and time recorded
- [ ] `npm run build` exits 0; `npm run lint` 0 errors; `npm test` passes; CI green on the PR
- [ ] `git status` shows no `.env` file staged; no secret values in the diff

## Sources checked

- `frontend/src/pages/Cart.jsx:94–95, 100–110, 237–260`, `frontend/src/pages/Checkout.jsx:55–70, 125, 239–259`, `frontend/src/pages/Orders.jsx:20–30, 170–200`, `frontend/src/routes/AppRoutes.jsx:28–53` (no `path="*"`), `frontend/src/routes/AdminRoute.jsx` (localStorage `isAdmin` gating), `frontend/src/utils/api.js` (bare `fetch`, unused `authHeaders` export), `frontend/src/components/admin/AdminOrdersSection.jsx:15–55` (silent empty list, 15s polling, mixkit mp3), `frontend/src/pages/Admin.jsx:54` (bare `fetch` with `includeArchived=true`), `frontend/db.json` (exists, unimported), `frontend/src/hooks/useProductFilters.js` (default export used by 5 pages), `backend/models/User.js:15–18` (password `minlength: 6`), `backend/routes/user.route.js:38–51, 247–253` (no change-password, email-existence leak), `backend/routes/product.route.js:64–77`, `backend/routes/order.route.js:76–85`, `backend/services/telegram.service.js:7, 24–31, 86, 149, 169–178, 219` (Markdown interpolation, `/start`, in-memory `mediaGroupMap`), `backend/.env.example` and `frontend/.env.example` (`VITE_STORE_WHATSAPP=91937455987`). All verified 23 Nov 2026 at HEAD `08ef682`. Remote checked the same day: still at `08ef682`, no builder push since 15 Nov.
- 3 Dec 2026 cross-check corrections verified against the same HEAD: `useProductFilters` default export imported by `All.jsx:7`, `Clubs.jsx:7`, `Latest.jsx:7`, `NationalTeams.jsx:7`, `Retro.jsx:7` (only the inner `useFilteredProducts` is unused); the sync effect has `if (catVal)` with no `else`; `Signup.jsx:54–63` builds `authData` from `result.user.*`/`result.token` and calls `login()` unconditionally; `Signup.jsx:15` and `Login.jsx:14` use Zod `min(6)`, `ForgotPassword.jsx:59` uses `length < 6`; `GET /api/products` has no auth middleware (`product.route.js:64`) and `optionalAuth` (`protect.js:66`) populates `req.user` when a token is present; `GET /api/users/me` exists at `user.route.js:248` returning `{ success: true, user: { _id, name, email, isAdmin } }`; `|| 399` still present at `Orders.jsx:177, 196` and `Home.jsx:145`. The Phase 1 `VITE_*` README addition could not be verified from here (Phase 1 is unpushed on the owner's machine), so item 13 now says to verify rather than re-add.
