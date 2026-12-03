# JerseyTrove — Phase 2 Builder Brief (payments you can trust)

For the builder agent. Repo: https://github.com/Jineshraj/JerseyTrove, branch `main`.
Source audit: `JerseyTrove-production-audit-2026-11-19.md` (19 Nov 2026).
Qraft draft: `JerseyTrove-qraft-integration.md` (15 Nov 2026).

**Goal:** the payment flow stops leaking data to a third party, stops regenerating the order ID on every click, and stops leaving a paid customer with no order.
**Estimated effort:** ~1 day.

**Prerequisites — read before starting:**
- **Phase 0 and Phase 1 must be done and green first.** Phase 2 relies on them: the CI from Phase 0, the `navigate` fix, Phase 1's UTR validation (`/^\d{12}$/` + unique index) and the 401 handling, and Phase 1 item 7 (hardcoded UPI/Cloudinary fallbacks removed). **Status update 3 Dec 2026: Phase 0/1 are implemented locally in the owner's workspace but uncommitted — the remote is still at `08ef682` and `main` is the only branch. Commit and push Phase 0/1 first, then start Phase 2 on the new HEAD.**
- **The Telegram token revoke + history purge (user-only) must happen before the builder starts.** The purge rewrites history; a builder clone made before it will diverge.
- **Two corrections to the 15 Nov Qraft draft.** The draft's Patch B still contains the hardcoded VPA fallbacks (`"jineshr101@okaxis"` in the `useState` initialisers and the `|| "jineshr101@okaxis"` fallbacks) and `amount: orderData.totalAmount || 399`. Both were removed by Phase 1 / are fixed in item 4 below. Apply Patch B **without** those fallbacks.
- **Line numbers in this brief are anchored to HEAD `08ef682`.** Phase 1 shifted lines in `UpiPaymentModal.jsx`, `Orders.js` and `order.route.js` (e.g. the `|| 399` in the modal moved from line 29), so match by code content, not by line number. The `JerseyTrove-qraft-integration.md` draft referenced above lives outside the repo (in the handoff docs, not the repo folder) — item 2 below spells out the integration steps in full, so that reference is not load-bearing.
- **Corrections 3 Dec 2026:** this brief was cross-checked against the code by a second agent and five gaps were fixed — Telegram alert timing (item 3), the recovery-retry contradiction (item 5), stale re-POST updates (item 3), the Qraft publish / CI ordering (item 1), and the line-number anchoring above. Each fix is marked **[fixed 3 Dec]**.

---

## Item 1 — Qraft Patch A: publish 0.1.5 with the React 19 peer range (30 min)

**Where:** Qraft repo — https://github.com/Jineshraj/Qraft, `package.json` (version `0.1.4`, peer deps `"react": "^18.2.0"`, `"react-dom": "^18.2.0"`).

**What is wrong:** `qraft-upi-qr` 0.1.4 only allows React 18, but JerseyTrove runs React 19.2.0, so a clean install refuses the dependency.

**Fix:**
1. Widen the peer ranges to `"^18.2.0 || ^19.0.0"` for both `react` and `react-dom`.
2. Bump `"version": "0.1.4"` → `"0.1.5"`.
3. `npm run build`, then `npm publish`.

**Flag to the owner:** publishing needs the owner's npm login — the builder cannot publish without it.

**Sequencing gate [fixed 3 Dec]: publish 0.1.5 BEFORE Phase 2's install step.** Phase 0's CI runs strict `npm ci` on `frontend/`, and with `qraft-upi-qr@0.1.4` in `package.json` that fails with an ERESOLVE peer-dependency error against React 19.2.0. `--legacy-peer-deps` does not fix this — it is an install-time flag, and the Phase 0 CI workflow does not pass it. So the interim workaround from the 15 Nov draft is **not** valid for a CI-green Phase 2. Two options, in order of preference: (1) publish 0.1.5 first, then run Phase 2; (2) skip Qraft for now and use `qrcode` directly (the library Qraft wraps) to generate the data URL — same local-QR result, no publish dependency. If option (2) is chosen, item 2 below applies with `qrcode`'s `toDataURL` in place of `generateQRDataURL` and a manual `upi://pay?...&cu=INR` string in place of `buildUPIString`.

**Acceptance:**
- `npm view qraft-upi-qr version` shows `0.1.5` (or the `qrcode`-direct alternative is documented as the chosen route).
- `npm install qraft-upi-qr` in JerseyTrove `frontend/` succeeds without `--legacy-peer-deps`.
- `npm ci` passes in the Phase 0 CI workflow with the new dependency in place.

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
4. **Make the order POST idempotent by requested ID — and update, not just return [fixed 3 Dec].** In `order.route.js`, if the requested ID already exists **and** the order belongs to the same user/email **and** is still `AWAITING_PAYMENT`, do not blindly return the stored order: the user may have changed their cart, shipping state or address between "Proceed to Pay" clicks. Update the existing order's `customer`, `items`, `subtotal`, `shippingFee` and `totalAmount` (all server-recomputed, same verification as a fresh order) and then return 200 with the updated order. If the existing order is already past `AWAITING_PAYMENT`, return 409.
5. **"I Have Paid" becomes a confirm, not a create.** Add `PATCH /api/orders/:id/confirm` (behind `protect`, owner-only): body `{ upiUtr }`, validated against `/^\d{12}$/` (Phase 1) with the unique index (Phase 1). On success it sets `upiUtr` and moves the order `AWAITING_PAYMENT` → `PENDING_VERIFICATION`. Ownership is checked the same way as `GET /api/orders` (`order.route.js:80–81`): `order.user === req.userId` **or** `order.customer.email === req.user.email`. Idempotency: submitting the **same** UTR for the same order again returns 200 with the order unchanged; a **different** UTR on an already-confirmed order returns 409. **Clear the cart on confirm success, not at "Proceed to Pay" [fixed 3 Dec]** — today `clearCart()` runs in `handleOrderSubmitted` (`Checkout.jsx:254`); move it to the confirm-success path so the cart survives until the UTR is submitted and the user can go back and edit it.
6. The modal's `fallbackOrderId` (item 2) is now only a pre-creation placeholder — once the server returns `finalOrderId`, the QR and the deep link use that.
7. **Move the Telegram alert to the confirm step [fixed 3 Dec].** Today `POST /api/orders` fires `sendTelegramOrderNotification(savedOrder)` immediately (`order.route.js:236`). If the order is created at "Proceed to Pay", that would spam admins with [Accept] / [Reject] alerts for unpaid and abandoned checkouts. Remove the call from the POST route and invoke it from `PATCH /:id/confirm` instead, only when the order moves to `PENDING_VERIFICATION`. No alert is sent for `AWAITING_PAYMENT` orders.
8. **Guard the Telegram accept/reject callback [fixed 3 Dec].** The callback (`telegram.service.js:196–235`) currently sets `CONFIRMED`/`REJECTED` unconditionally. Until Phase 3's state machine lands, add a guard here: if the order is not `PENDING_VERIFICATION`, answer the callback query with an error ("Order is not awaiting verification") and change nothing. This matters because an `AWAITING_PAYMENT` order must never be confirmable from Telegram before the UTR is submitted.
9. **Add an explicit `AWAITING_PAYMENT` badge [fixed 3 Dec].** `Orders.jsx:35–60` (`getStatusBadge`) falls back to "Verification in Progress (3-5 mins)" for any unmatched status, so an `AWAITING_PAYMENT` order would display the wrong badge. Add an explicit case returning a neutral "Awaiting payment" badge. `AdminOrdersSection.jsx` likewise needs an `AWAITING_PAYMENT` tab/badge (separate from the pending-verification queue, as in step 1).

**Acceptance (run the whole flow by hand):**
- "Proceed to Pay" → the order exists in the DB with status `AWAITING_PAYMENT` and the server-returned ID; the QR encodes exactly that ID.
- **No Telegram alert fires on "Proceed to Pay"; the alert arrives when the UTR is submitted.**
- Pay, close the modal, click "Proceed to Pay" again → the same order ID, the same QR, and still **one** order in the DB.
- Change the cart or shipping state, then click "Proceed to Pay" again → the stored order's items/address/total are updated to match, not left stale.
- The cart is **not** cleared at "Proceed to Pay"; it **is** cleared when the UTR confirm succeeds.
- "I Have Paid" with a valid UTR → the order moves to `PENDING_VERIFICATION`; the admin dashboard shows it in the verification queue.
- Submitting the same UTR again → 200, no duplicate order, no status change.
- Submitting a different UTR on an already-confirmed order → 409.
- An `AWAITING_PAYMENT` order shows an "Awaiting payment" badge in `/orders`, not "Verification in Progress".
- Pressing Accept on an `AWAITING_PAYMENT` order in Telegram → callback error, status unchanged.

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
4. **Recovery path — retry the call that actually failed [fixed 3 Dec].** There are two failure points now, and the retry must match the one that failed:
   - **Order creation POST fails before payment** → retry the POST (idempotent by requested ID, item 3 step 4). The modal stays open; nothing has been paid yet.
   - **Confirm PATCH fails after the user has paid** → retry the confirm PATCH with the same `{ upiUtr }` (idempotent, item 3 step 5). **Do not retry the POST after payment** — a POST cannot attach a UTR, so retrying it would leave the payment unmatched. The earlier draft of this brief said the opposite; that was a contradiction and this is the correction.
   In both cases keep the attempt visible: the modal stays open showing the order ID, the amount paid, and the UTR, with copy saying the payment was received but the order could not be saved and to contact support with the UTR, plus a **Retry** button that re-submits the same payload to the same endpoint.
5. **Stop displaying client-computed shipping anywhere [fixed 3 Dec].** The pincode auto-detect in `Checkout.jsx:142–143` shows `calculateShippingFee(matchedState)` in the status line and the success toast. Replace that with the quoted fee from the quote endpoint (or drop the fee from the toast entirely) — no client-computed fee is ever displayed once item 5's quote endpoint exists.

**Acceptance:**
- Pick a state string that matches no shipping rule → the Checkout total equals the server quote exactly (no ₹30 gap, no 400 on submit).
- Cart shows a subtotal and "Shipping calculated at checkout" — no total, no ₹50 estimate.
- Force the order POST to fail **before** payment → the UI offers a retry of the POST; retrying succeeds with exactly one order in the DB.
- Force the confirm PATCH to fail **after** payment (e.g. stop the backend, or submit with a deliberately mismatched total) → the UI shows the attempt with order ID, amount and UTR, support copy, and a Retry button that retries the **PATCH**; retrying succeeds with exactly one order in the DB and the UTR attached.
- The pincode-detected toast/status never shows a client-computed shipping fee.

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

- [ ] `qraft-upi-qr@0.1.5` published before Phase 2's install step (or the `qrcode`-direct alternative chosen); `npm ci` green in CI
- [ ] Zero requests to `api.qrserver.com` during checkout; QR scans with the correct amount and order note
- [ ] Order exists in the DB as `AWAITING_PAYMENT` before the QR is shown; QR encodes the server-returned ID
- [ ] No Telegram alert on "Proceed to Pay"; alert arrives on UTR submit; Telegram Accept on an `AWAITING_PAYMENT` order is rejected
- [ ] Pay → close → "Proceed to Pay" again → same ID, same QR, one order in the DB; editing cart/address between clicks updates the stored order
- [ ] Cart is not cleared at "Proceed to Pay"; it is cleared on confirm success
- [ ] UTR submit moves the order to `PENDING_VERIFICATION`; same-UTR resubmit is a no-op; different-UTR resubmit is 409
- [ ] `AWAITING_PAYMENT` shows an "Awaiting payment" badge in `/orders`, not "Verification in Progress"
- [ ] No QR and no deep link when `totalAmount` is missing
- [ ] Checkout total equals the server quote for every state, including unmatched ones; Cart shows no total; pincode toast shows no client-computed fee
- [ ] Failed POST before payment retries the POST; failed confirm PATCH after payment retries the PATCH with the UTR attached; no duplicate order either way
- [ ] `OPS.md` exists and covers the money flow, mismatches, duplicates, refunds and daily reconciliation
- [ ] `npm run build` exits 0; `npm run lint` 0 errors; `npm test` passes; CI green on the PR
- [ ] `git status` shows no `.env` file staged; no secret values in the diff

## Sources checked

- `frontend/src/components/checkout/UpiPaymentModal.jsx:1–60` (VPA fallbacks :10–11, per-render order ID :28, `|| 399` :29, manual URI without `cu=INR` :41, qrserver URL :45, UTR `length < 6` check :57–60), `frontend/src/pages/Checkout.jsx:55–70, 90–110, 193–260, 547–570`, `backend/routes/order.route.js:14–40, 195–215`, `backend/models/Orders.js:43–50`, `frontend/src/pages/Cart.jsx:100–110`, `~/workspace/projects/Qraft/package.json` (0.1.4, React `^18.2.0` peers). All verified 23 Nov 2026 at HEAD `08ef682`. Remote checked the same day: still at `08ef682`, no builder push since 15 Nov.
- 3 Dec 2026 cross-check corrections verified against the same HEAD: `backend/routes/order.route.js:96` (POST uses `optionalAuth`), `:236` (`sendTelegramOrderNotification` inside POST), `:80–81` (GET ownership via `user` or `customer.email`), `:255` (status PATCH); `frontend/src/pages/Orders.jsx:35–60` (`getStatusBadge` fallback "Verification in Progress (3-5 mins)"); `frontend/src/pages/Checkout.jsx:142–143` (pincode toast shows client `calculateShippingFee`), `:254` (`clearCart()` in the submit path); `backend/services/telegram.service.js:196–235` (accept/reject sets status unconditionally); Phase 0 brief CI YAML runs strict `npm ci` (lines 131, 147). The shifted post-Phase-1 line numbers quoted in the cross-check (modal `|| 399` at line 80, etc.) could not be verified from here — Phase 0/1 are unpushed on the owner's machine — so the brief now anchors on code content instead of line numbers.
