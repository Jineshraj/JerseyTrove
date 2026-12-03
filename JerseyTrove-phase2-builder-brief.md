# JerseyTrove — Phase 2 Builder Brief (payments you can trust)

For the builder agent. Repo: https://github.com/Jineshraj/JerseyTrove, branch `main`.
Source audit: `JerseyTrove-production-audit-2026-11-19.md` (19 Nov 2026).
Qraft draft: `JerseyTrove-qraft-integration.md` (15 Nov 2026).

**Goal:** the payment flow stops leaking data to a third party, stops regenerating the order ID on every click, and stops leaving a paid customer with no order.
**Estimated effort:** ~1 day.

**Prerequisites — read before starting:**
- **Phase 0 and Phase 1 must be done and green first.** Phase 2 relies on them: the CI from Phase 0, the `navigate` fix, Phase 1's UTR validation (`/^\d{12}$/` + unique index) and the 401 handling, and Phase 1 item 7 (hardcoded UPI/Cloudinary fallbacks removed). The remote was checked 23 Nov 2026 and is still at `08ef682` — Phase 0/1 have not landed yet. Do not start Phase 2 on the old HEAD.
- **The Telegram token revoke + history purge (user-only) must happen before the builder starts.** The purge rewrites history; a builder clone made before it will diverge.
- **Two corrections to the 15 Nov Qraft draft.** The draft's Patch B still contains the hardcoded VPA fallbacks (`"jineshr101@okaxis"` in the `useState` initialisers and the `|| "jineshr101@okaxis"` fallbacks) and `amount: orderData.totalAmount || 399`. Both were removed by Phase 1 / are fixed in item 4 below. Apply Patch B **without** those fallbacks.

---

## Item 1 — Qraft Patch A: publish 0.1.5 with the React 19 peer range (30 min)

**Where:** Qraft repo — https://github.com/Jineshraj/Qraft, `package.json` (version `0.1.4`, peer deps `"react": "^18.2.0"`, `"react-dom": "^18.2.0"`).

**What is wrong:** `qraft-upi-qr` 0.1.4 only allows React 18, but JerseyTrove runs React 19.2.0, so a clean install refuses the dependency.

**Fix:**
1. Widen the peer ranges to `"^18.2.0 || ^19.0.0"` for both `react` and `react-dom`.
2. Bump `"version": "0.1.4"` → `"0.1.5"`.
3. `npm run build`, then `npm publish`.

**Flag to the owner:** publishing needs the owner's npm login — the builder cannot publish without it. If publishing is not possible right now, the interim install in JerseyTrove is `npm install qraft-upi-qr --legacy-peer-deps` (works, but the peer fix is the clean route). Do not ship the interim workaround as the final state without saying so.

**Acceptance:**
- `npm view qraft-upi-qr version` shows `0.1.5` (or the interim `--legacy-peer-deps` install is documented as temporary).
- `npm install qraft-upi-qr` in JerseyTrove `frontend/` succeeds without `--legacy-peer-deps`.

## Item 2 — Qraft Patch B: generate the QR locally (1 hour)

**Where:** `frontend/src/components/checkout/UpiPaymentModal.jsx` (qrserver URL at line 45; order ID regenerated per render at line 28; UPI URI built manually at line 41 without `cu=INR`).

**What is wrong:** every checkout sends the store's UPI ID, the exact amount and the order ID to `api.qrserver.com` in a URL. `qraft-upi-qr` is not in `frontend/package.json`.

**Fix** (from the 15 Nov draft, with the two corrections noted above):
1. `import { generateQRDataURL, buildUPIString } from "qraft-upi-qr";`
2. Add state: `const [qrDataUrl, setQrDataUrl] = useState(null);` and a stable fallback order id: `const [fallbackOrderId] = useState(() => `JT-${Math.floor(1000 + Math.random() * 9000)}`);` — used only until item 3 lands the server-returned ID.
3. Add an effect (above the `if (!open || !orderData) return null` early return — hooks must stay above it) that calls `generateQRDataURL({ upiId, payee: "JerseyTrove", amount, note: orderId })` and stores the data URL, with a `cancelled` flag on cleanup.
4. Build the deep link with `buildUPIString({ upiId, payee: "JerseyTrove", amount: totalAmount, note: orderId })` — this adds `&cu=INR` and formats the amount to 2dp, which the manual URI at line 41 does not.
5. Render the data URL instead of the qrserver image, with a "Generating QR…" placeholder while `qrDataUrl` is null.
6. Delete the `qrCodeUrl` line (line 45) and the manual `upiUri` construction (line 41).
7. **Do not reintroduce the hardcoded VPA fallbacks.** The UPI list comes only from `/api/config/upi`; if it returns nothing, block checkout with an error (Phase 1 item 7 behaviour). Do not fall back to a hardcoded VPA anywhere in this file.

Nothing else in the modal changes: the amount badge, UPI selector, deep-link button, copy bar and "I Have Paid" flow are untouched.

**Acceptance:**
- Checkout with the Network tab open shows **zero** requests to `api.qrserver.com`.
- The QR scans in a UPI app and the amount and order note match the order.
- `npm run build` exits 0; `npm run lint` reports 0 errors.

## Item 3 — Stable order ID + create the order first (half day)

**Where:**
- `frontend/src/pages/Checkout.jsx:193–238` (`handleContinue` generates `clientOrderId` fresh on every click at line 206), `:239–259` (`handleOrderSubmitted` POSTs after payment), `:563–564` (modal receives `pendingOrderData`)
- `frontend/src/components/checkout/UpiPaymentModal.jsx:28` (order ID regenerated on every render), `:57–60` (`handleConfirmPaid`)
- `backend/routes/order.route.js:25–40` (`generateUniqueOrderId`), `:195–215` (requested-ID handling)
- `backend/models/Orders.js:43–50` (`paymentStatus` enum)

**What is wrong — three problems stacked:**
1. `handleContinue` generates a new `clientOrderId` on **every** "Proceed to Pay" click, and the modal regenerates its own `JT-…` id on every render. If the user pays, closes the modal and clicks again, the new QR encodes a new ID and the UPI note (`tn=`) from the first payment references an order ID that was never submitted — the admin cannot match the payment to an order.
2. The order is only created **after** "I Have Paid". If the customer pays but closes the modal first, the payment exists with no order.
3. The server already accepts a client-requested ID (`/^JT-[A-Z0-9]{4,12}$/i`, `order.route.js:198`) — but if that ID is already taken it **silently generates a new one and creates a second order** (`:205–210`). So a retry or a double submit duplicates the order instead of returning the existing one.

**Fix — pinned design, do not improvise a different flow:**
1. **Add `"AWAITING_PAYMENT"` to the `paymentStatus` enum** (`Orders.js:46`). An order in this state is not yet paid and must not appear in the admin pending-verification queue — show it in the admin list with its badge, in a separate section from orders awaiting verification.
2. **Checkout holds one order ID per checkout session.** Replace the per-click generation in `handleContinue` with `const [clientOrderId] = useState(() => `JT-${...}`)` created once when the checkout page mounts. Every "Proceed to Pay" click in that session reuses the same ID.
3. **Create the order at "Proceed to Pay", before the QR is shown.** `handleContinue` POSTs the order (items, customer, server-computed totals — the server already re-verifies these) with the session's `clientOrderId` and an empty UTR. The server returns `finalOrderId`; Checkout stores it and passes it to the modal. **The QR encodes the server-returned ID, never a client random.**
4. **Make the order POST idempotent by requested ID.** In `order.route.js`, if the requested ID already exists **and** the order belongs to the same user/email **and** is still `AWAITING_PAYMENT`, return the existing order (200) instead of generating a new ID and creating a duplicate. If the existing order is already past `AWAITING_PAYMENT`, return 409.
5. **"I Have Paid" becomes a confirm, not a create.** Add `PATCH /api/orders/:id/confirm` (behind `protect`, owner-only): body `{ upiUtr }`, validated against `/^\d{12}$/` (Phase 1) with the unique index (Phase 1). On success it sets `upiUtr` and moves the order `AWAITING_PAYMENT` → `PENDING_VERIFICATION`. Idempotency: submitting the **same** UTR for the same order again returns 200 with the order unchanged; a **different** UTR on an already-confirmed order returns 409.
6. The modal's `fallbackOrderId` (item 2) is now only a pre-creation placeholder — once the server returns `finalOrderId`, the QR and the deep link use that.

**Acceptance (run the whole flow by hand):**
- "Proceed to Pay" → the order exists in the DB with status `AWAITING_PAYMENT` and the server-returned ID; the QR encodes exactly that ID.
- Pay, close the modal, click "Proceed to Pay" again → the same order ID, the same QR, and still **one** order in the DB.
- "I Have Paid" with a valid UTR → the order moves to `PENDING_VERIFICATION`; the admin dashboard shows it in the verification queue.
- Submitting the same UTR again → 200, no duplicate order, no status change.
- Submitting a different UTR on an already-confirmed order → 409.

## Item 4 — Never show a QR when the total is missing (15 min)

**Where:** `frontend/src/components/checkout/UpiPaymentModal.jsx:29` (`const totalAmount = orderData.totalAmount || 399;`).

**What is wrong:** if `totalAmount` is ever 0 or missing, the QR charges ₹399 instead of erroring. The same `|| 399` display pattern exists in `Orders.jsx:177,196` and `Home.jsx:145` — those are display-only and are Phase 4; this one charges real money.

**Fix:** if `!orderData.totalAmount`, render an error state ("Order total missing — please go back and try again") and **no QR, no deep link, no "I Have Paid" button**. Remove the `|| 399` from this file.

**Acceptance:** open the modal with an order payload that has no `totalAmount` → error state, no QR rendered, no UPI deep link offered.

## Item 5 — Server as the single source of truth for the displayed total + recovery path (half day)

**Where:**
- `frontend/src/pages/Cart.jsx:104–105` (flat `estimatedShipping = subtotal > 0 ? 50 : 0`)
- `frontend/src/pages/Checkout.jsx:55–70` (`calculateShippingFee` uses substring matching, defaults to 50 when the state matches nothing), `:97–99` (`shipping` / `total`)
- `backend/routes/order.route.js:14–25` (server `calculateShippingFee`: exact-match switch — Kerala 50, Tamil Nadu 60, Karnataka / Andhra Pradesh / Telangana 70, default 80)
- `frontend/src/pages/Checkout.jsx:239–259` (`handleOrderSubmitted` toasts a generic error and returns on failure)

**What is wrong:** three different shipping numbers exist. Cart says flat ₹50. Checkout says ₹50/60/70/80 by substring match and defaults to 50 for an unmatched state. The server says ₹50/60/70/80 by exact match and defaults to **80**. So a state string that matches nothing on the client (or is typed differently) shows ₹50 at checkout while the server charges ₹80 — and the server already rejects the order with 400 `Total amount mismatch` if the client total differs by more than ₹1. That rejection happens **after** the user has paid via the QR, and `handleOrderSubmitted` just toasts "Failed to submit order" and returns — the modal stays open, the payment exists, the order does not, and the UI offers no way back.

**Fix — pinned design:**
1. **Add `POST /api/orders/quote`** (behind `protect`). Body: `{ items, state }`. It reuses the server's own item verification and `calculateShippingFee` and returns `{ subtotal, shippingFee, totalAmount }`. Extract the verification into a shared helper used by both the quote endpoint and the order POST, so the two can never drift apart again. The quote is for display only; the order POST still re-verifies everything (it already does).
2. **Checkout displays the quoted total.** Call the quote endpoint when the state is selected and whenever the cart changes; display the returned `totalAmount`. Do not display a client-computed total.
3. **Cart shows no total.** Replace the Cart total line with "Shipping calculated at checkout" and show the subtotal only. Do not show the flat-₹50 estimate anywhere.
4. **Recovery path.** If the order POST (or the confirm PATCH from item 3) fails after the user has paid, keep the attempt visible: the modal stays open showing the order ID, the amount paid, and the UTR, with copy saying the payment was received but the order could not be saved and to contact support with the UTR, plus a **Retry** button that re-submits the same payload. The retry must hit the idempotent POST from item 3, so it returns the existing order instead of duplicating it.

**Acceptance:**
- Pick a state string that matches no shipping rule → the Checkout total equals the server quote exactly (no ₹30 gap, no 400 on submit).
- Cart shows a subtotal and "Shipping calculated at checkout" — no total, no ₹50 estimate.
- Force the order POST to fail after payment (e.g. stop the backend, or submit with a deliberately mismatched total) → the UI shows the attempt with order ID, amount and UTR, support copy, and a Retry button; retrying succeeds with exactly one order in the DB.

## Item 6 — Manual-UPI ops runbook (1 hour)

**Where:** new file `OPS.md` at the repo root.

**What is wrong:** there is no written runbook for the money flow. The admin verifies payments by matching a UTR in a UPI app to an order, and nothing documents how that is done, what to do when it does not match, or how a refund works.

**Fix:** write `OPS.md` covering, in order:
1. The money flow end to end (order created at "Proceed to Pay" as `AWAITING_PAYMENT` → customer pays via QR → submits UTR → `PENDING_VERIFICATION` → admin accepts in the dashboard or via Telegram → `CONFIRMED` → `SHIPPED` → `DELIVERED`).
2. Accept/reject in the dashboard and via Telegram, including what each status means for the customer.
3. UTR does not match any payment in the UPI app — do not confirm; message the customer for a screenshot.
4. Payment exists but no order (should not happen after item 3) — match by the UTR note, create the order manually, note the incident.
5. Duplicate UTR submitted on two orders — the unique index blocks the second; investigate before confirming either.
6. Refunds — manual UPI refund to the payer's VPA, then mark the order `REJECTED` with a note.
7. Daily reconciliation checklist (orders vs UPI app vs Telegram alerts).

**Acceptance:** the owner can reconcile a day's orders using only `OPS.md`, without asking the builder a question.

---

## Do NOT do in this phase

- Do not change the server's order-total recomputation or the shipping table values — the quote endpoint reuses them, it does not replace them.
- Do not add a payment gateway (Razorpay/Stripe/UPI autopay). Manual UPI stays.
- Do not change auth, JWT, the admin allowlist, or any Phase 1 item.
- Do not change the Telegram bot's admin-chat-ID allowlist behaviour.
- Do not return or log the raw password-reset token through any channel.
- Do not commit any `.env` file or real credential, token, password, or app password. `.env.example` files only, placeholders only.

## Final acceptance checklist (all must pass before this phase is called done)

- [ ] `qraft-upi-qr@0.1.5` published (or the `--legacy-peer-deps` interim is documented as temporary)
- [ ] Zero requests to `api.qrserver.com` during checkout; QR scans with the correct amount and order note
- [ ] Order exists in the DB as `AWAITING_PAYMENT` before the QR is shown; QR encodes the server-returned ID
- [ ] Pay → close → "Proceed to Pay" again → same ID, same QR, one order in the DB
- [ ] UTR submit moves the order to `PENDING_VERIFICATION`; same-UTR resubmit is a no-op; different-UTR resubmit is 409
- [ ] No QR and no deep link when `totalAmount` is missing
- [ ] Checkout total equals the server quote for every state, including unmatched ones; Cart shows no total
- [ ] Failed POST after payment shows the attempt with UTR + support copy + working Retry, with no duplicate order
- [ ] `OPS.md` exists and covers the money flow, mismatches, duplicates, refunds and daily reconciliation
- [ ] `npm run build` exits 0; `npm run lint` 0 errors; `npm test` passes; CI green on the PR
- [ ] `git status` shows no `.env` file staged; no secret values in the diff

## Sources checked

- `frontend/src/components/checkout/UpiPaymentModal.jsx:1–60` (VPA fallbacks :10–11, per-render order ID :28, `|| 399` :29, manual URI without `cu=INR` :41, qrserver URL :45, UTR `length < 6` check :57–60), `frontend/src/pages/Checkout.jsx:55–70, 90–110, 193–260, 547–570`, `backend/routes/order.route.js:14–40, 195–215`, `backend/models/Orders.js:43–50`, `frontend/src/pages/Cart.jsx:100–110`, `~/workspace/projects/Qraft/package.json` (0.1.4, React `^18.2.0` peers). All verified 23 Nov 2026 at HEAD `08ef682`. Remote checked the same day: still at `08ef682`, no builder push since 15 Nov.
