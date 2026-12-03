# JerseyTrove — Manual UPI Operations Runbook

This runbook covers the money flow for JerseyTrove's manual UPI checkout. It is
written for the store owner / admin. Follow it exactly when verifying payments,
handling mismatches, and reconciling the day's takings.

## 1. The money flow end to end

```
Customer clicks "Proceed to Pay"
        │
        ▼
Order created as AWAITING_PAYMENT (server-returned order ID, no Telegram alert)
        │
        ▼
Customer scans the local UPI QR and pays
        │
        ▼
Customer enters the 12-digit UTR and submits
        │
        ▼
Order becomes PENDING_VERIFICATION (Telegram Accept/Reject alert is sent)
        │
        ▼
Admin accepts in the dashboard or Telegram
        │
        ▼
CONFIRMED → SHIPPED → DELIVERED
```

Status meanings:

| Status | Meaning |
| --- | --- |
| `AWAITING_PAYMENT` | Customer started checkout but has not submitted a UTR. Not paid yet; never confirm these. |
| `PENDING_VERIFICATION` | Customer submitted a UTR. Payment is waiting for admin verification. |
| `CONFIRMED` | Admin matched the UTR to a payment. Order can be packed. |
| `REJECTED` | Payment could not be verified, or a refund was issued. |
| `SHIPPED` | Order handed to the courier. |
| `DELIVERED` | Customer received the order. |

The cart is only cleared after the UTR is submitted successfully. If a customer
closes the QR modal before submitting a UTR, the order stays `AWAITING_PAYMENT`
and can be updated when they click "Proceed to Pay" again.

Implementation note: the payment QR is generated locally in the customer's
browser with `qraft-upi-qr`. No order ID, amount, or UPI ID is sent to a
third-party QR service.

Guest-order access note: an order placed while signed out stores the checkout
email. Signing in later with that same email shows the order in `/orders`.
This is intentional convenience, not proof that the signed-in user owns the
inbox. If a customer changes email or mistypes it, use the order ID and UTR to
find the order in the admin dashboard instead of asking them to create a second
account. Never treat email match alone as payment verification.

## 2. Accept / reject in the dashboard and via Telegram

### Dashboard (`/admin` → Customer Orders & Payment Verification)

1. Open the **Pending Verification** tab. This is the queue of orders whose UTR
   has been submitted.
2. Open your UPI app and find the payment matching the order amount and UTR.
3. If the payment is present and matches: click **Accept Order** → `CONFIRMED`.
4. If the payment is missing or does not match: click **Reject Order** →
   `REJECTED`. Message the customer before rejecting if there is any doubt.
5. `AWAITING_PAYMENT` orders appear in their own tab. They have no accept/reject
   buttons because no payment has been claimed yet.

### Telegram

1. When a UTR is submitted, the bot posts a **NEW ORDER RECEIVED** alert with
   **Accept Order** / **Reject Order** buttons.
2. Verify the UTR in your UPI app first.
3. Press **Accept Order** → `CONFIRMED`, or **Reject Order** → `REJECTED`.
4. Only orders in `PENDING_VERIFICATION` can be accepted/rejected. Pressing a
   button on an `AWAITING_PAYMENT` order returns "Order is not awaiting
   verification." and changes nothing.

What the customer sees: the `/orders` page shows "Verification in Progress" for
`PENDING_VERIFICATION`, "Order Confirmed & Packing" for `CONFIRMED`, "Order
Payment Rejected" for `REJECTED`, "Awaiting payment" for `AWAITING_PAYMENT`, and
"Shipped / Out for Delivery" for `SHIPPED`.

## 3. UTR does not match any payment in the UPI app

Do **not** confirm the order.

1. Double-check the UTR and amount in the UPI app (search the transaction
   reference and the exact amount).
2. If it still does not match, message the customer and ask for a screenshot of
   the payment, including the UTR and amount.
3. Wait for the screenshot before accepting or rejecting.
4. If the customer cannot provide proof, reject the order with a note explaining
   that the payment could not be found, and ask them to pay again with a fresh
   UTR.

Never accept an order just because a UTR was typed — the UTR must exist as a
real payment in the UPI app.

## 4. Payment exists but no order

This should not happen after the Phase 2 flow (the order is created before the
QR is shown), but if it does:

1. Search the UPI app for the payment and note the note/remarks field (`tn=`),
   which contains the order ID (`JT-…`), plus the amount and time.
2. Search the database / admin dashboard for that order ID.
3. If no order exists, create it manually with the correct customer details,
   items, and total, and attach the UTR.
4. Record the incident (date, UTR, amount, customer, what went wrong) in your ops
   log so it can be reviewed.
5. Confirm the order only after the manual order and UTR are both in place.

## 5. Duplicate UTR submitted on two orders

The database has a unique index on `upiUtr`, so the second submission is
blocked. Do not try to confirm either order until you understand what happened.

1. Find both orders and note their IDs, amounts, and timestamps.
2. Check the UPI app: one payment can only legitimately pay for one order.
3. Contact the customer to clarify which order the single payment is for.
4. Confirm only the order the payment belongs to. Reject the other with a note,
   or ask the customer to pay again for the second order.
5. Record the incident.

## 6. Refunds

Refunds are manual UPI transfers — there is no gateway.

1. Identify the payer's VPA from the original payment (or ask the customer).
2. Send the refund via your UPI app to that VPA for the paid amount.
3. Save the refund reference/UTR.
4. Mark the order `REJECTED` in the dashboard (or Telegram) and add a note such
   as `Refunded via UPI on <date>, ref <utr>`.
5. Message the customer with the refund reference and expected credit time.
6. Record the refund in the day's reconciliation sheet.

## 7. Daily reconciliation checklist

Run this at close of business:

1. **Orders** — Open the admin orders view and note every order created today
   (all statuses). Export or write down: order ID, amount, status, UTR.
2. **UPI app** — For each `PENDING_VERIFICATION` / `CONFIRMED` order, confirm a
   matching credit exists for the exact amount and UTR. Confirm the total of
   matched payments equals the total of verified orders.
3. **Telegram alerts** — Check the admin chat for any order alerts that were not
   acted on. Every `PENDING_VERIFICATION` order should already have an alert.
4. **AWAITING_PAYMENT** — Review orders still awaiting payment. If a matching
   payment exists with no submitted UTR, contact the customer to submit it or
   attach it manually (see section 4).
5. **Duplicates** — Check for repeated UTRs or duplicate order IDs; the unique
   indexes should prevent them, but investigate any warnings.
6. **Refunds** — Make sure every refund is marked `REJECTED` and noted.
7. **Discrepancies** — If the UPI credits and confirmed orders do not reconcile,
   do not confirm further orders until the gap is explained and recorded.

Keep a daily note of: date, order IDs, amounts, UTRs, refunds, and any incidents.
