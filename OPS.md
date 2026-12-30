# JerseyTrove — Manual UPI Operations Runbook

This runbook covers the money flow for JerseyTrove's manual UPI checkout. It is
written for the store owner / admin. Follow it exactly when verifying payments,
handling mismatches, and reconciling the day's takings.

## 1. The money flow end to end

```
Customer clicks "Proceed to Pay"
        │
        ▼
AWAITING_PAYMENT reserves tracked stock for 15 minutes before the QR appears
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
| `AWAITING_PAYMENT` | No UTR yet. A transfer may already have happened. Never approve this state. |
| `EXPIRED` | The hold ended and stock was released. Check for late transfers. |
| `PENDING_VERIFICATION` | Customer submitted a UTR. Payment is waiting for admin verification. |
| `CONFIRMED` | Admin matched the UTR to a payment. Order can be packed. |
| `REJECTED` | Payment could not be verified, or a refund was issued. |
| `SHIPPED` | Order handed to the courier. |
| `DELIVERED` | Customer received the order. |

Each signed-in account may hold one order at a time. The order is fixed for 15 minutes, including its address, products and total. Customers can reopen **My Orders → Resume payment or enter UTR** even after refreshing or changing devices. If they already paid they should enter the reference without paying again. A saved UTR moves the order to verification and keeps the reserved inventory. Rejection returns the tracked units once.

The server checks overdue holds at startup and every 30 seconds. Expiry also applies when submitting a reference. For a late payment, follow section 4. Review legacy orders without a reservation separately. A blank product stock field still means untracked inventory. Enter quantities for limited items before listing them.

Implementation note: the payment QR is generated locally in the customer's
browser with `qraft-upi-qr`. No order ID, amount, or UPI ID is sent to a
third-party QR service.

Order history and payment confirmation require the account that created the order. Delivery email does not establish ownership. Legacy guest orders remain visible to admins only.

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

## 4. Payment exists without a usable reservation

1. Match the credit in the receiving bank or UPI app to the reference, amount, time and order ID. Check the dashboard for an existing UTR and include the Expired tab.
2. If the hold is still active, ask the customer to submit the reference from My Orders. Do not request another transfer.
3. If the order is missing, expired or predates holds, record the incident. Never edit the database to force confirmation. Verify the original transfer and reconcile or refund it before inviting the customer to start a new checkout.
4. Record the outcome, including any refund reference, in the reconciliation log.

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
4. Review awaiting and expired orders for unmatched transfers and follow section 4.
5. **Duplicates** — Check for repeated UTRs or duplicate order IDs; the unique
   indexes should prevent them, but investigate any warnings.
6. **Refunds** — Make sure every refund is marked `REJECTED` and noted.
7. **Discrepancies** — If the UPI credits and confirmed orders do not reconcile,
   do not confirm further orders until the gap is explained and recorded.

Keep a daily note of: date, order IDs, amounts, UTRs, refunds, and any incidents.
