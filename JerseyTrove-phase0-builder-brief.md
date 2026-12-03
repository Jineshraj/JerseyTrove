# JerseyTrove — Phase 0 Builder Brief (stop the bleeding)

For the builder agent. Repo: https://github.com/Jineshraj/JerseyTrove, branch `main`, HEAD `08ef682`.
Source audit: `JerseyTrove-production-audit-2026-11-19.md` (19 Nov 2026).

**Goal:** fix the three crashes, remove the password-reset token leak, and add CI — so the app builds, the cart and checkout work, and this class of breakage can never land unnoticed again.
**Estimated effort:** ~30–45 minutes. **Do this before anything else. Do not start Phase 1 or Phase 2 until Phase 0 is green.**

**Prerequisite (user-only, NOT the builder's job):** the leaked Telegram token still needs revoking in BotFather + history purge. That is separate from this brief.

---

## Item 1 — Fix the build: stray fragment in Navbar.jsx (5 min)

**Where:** `frontend/src/components/layout/Navbar.jsx:293–299`

**What is wrong:** commit `d2c652a` converted the search-result `<div>` to a `<button>` and added a new price `<p>`, but left the old price line and its closing tags behind:

```jsx
                      </button>
                          ₹{product.price || 399}
                        </p>
                      </div>
```

`₹{product.price || 399}` sits outside any JSX element, with an orphan `</p>`.

**Fix:** delete lines 296–297 (the stray `₹{product.price || 399}` line and the orphan `</p>`). Do not touch the valid `<p>₹{product.price}</p>` at lines 292–294.

**Acceptance:**
- `cd frontend && npm run build` exits 0.
- Search dropdown still renders product name, team/quality and price correctly.

## Item 2 — Fix the Cart crash: undefined `shipping` / `freeShipGap` (10 min)

**Where:** `frontend/src/pages/Cart.jsx:279–286`

**What is wrong:** the free-shipping banner reads:

```jsx
{shipping > 0 && (
  <div ...>
    <p ...>
      Add Rs {freeShipGap.toLocaleString("en-IN")} more for
      complimentary shipping.
    </p>
  </div>
)}
```

Neither `shipping` nor `freeShipGap` is defined anywhere in the file — `d2c652a` renamed `shipping` → `estimatedShipping` (line 104) and deleted `freeShipGap` without updating this block. Evaluating an undeclared identifier throws `ReferenceError` at render, and there is no error boundary, so the whole app goes blank.

**Fix:** delete the entire banner block (lines 279–286).

**Do NOT invent a free-shipping threshold.** A repo-wide search confirms no free-shipping rule exists anywhere in the codebase — no threshold constant, no backend rule, no other reference to complimentary/free shipping. The banner references a feature that was never implemented. If the store owner wants a free-shipping threshold later, that is a product decision, not this fix.

**Acceptance:**
- Cart page renders with items in the cart, no console `ReferenceError`.
- `npm run lint` reports no `no-undef` errors in `Cart.jsx`.

## Item 3 — Fix checkout success: undefined `navigate` (2 min)

**Where:** `frontend/src/pages/Checkout.jsx:1,256`

**What is wrong:** after a successful order POST the code calls `navigate("/orders")` (line 256), but `navigate` is never defined. `useNavigate` is imported at line 1 and never called. The `try/catch` then shows "Network error. Please check server connection." — while the order IS in the DB and the cart IS cleared.

**Fix:** add `const navigate = useNavigate();` at the top of the Checkout component (next to the other hooks).

**Acceptance:**
- Complete a test order (Buy Now → checkout → "I Have Paid" → submit): the user lands on `/orders` and sees the new order. No error toast.

## Item 4 — Add a minimal error boundary at the app root (15 min)

**Where:** `frontend/src/main.jsx` (new file `frontend/src/components/common/ErrorBoundary.jsx`, or equivalent)

**Why:** items 2 and 3 prove the point — one render error anywhere currently whitescreens the whole app, because `main.jsx` / `App.jsx` render the tree bare.

**Fix:** add a class-component error boundary that catches render errors, logs them, and renders a friendly fallback ("Something went wrong — please refresh or go home") with a button back to `/`. Wrap the app tree in `main.jsx`.

**Acceptance:**
- Deliberately throwing in a test component shows the fallback UI instead of a blank page. (Remove the test throw afterwards.)

## Item 5 — Remove the password-reset token from the response and logs (10 min)

**Where:**
- `backend/routes/user.route.js:184` (console.log of the raw token)
- `backend/routes/user.route.js:186–190` (response body)
- `frontend/src/pages/ForgotPassword.jsx:40–43` (auto-fill from `data.resetToken`)

**What is wrong:** the reset flow itself is sound (32-byte random token, SHA-256 hashed, 15-minute expiry). But the raw token is logged to the server console AND returned in the forgot-password API response, and the frontend auto-fills it into the step-2 form. Anyone can reset any account with two unauthenticated requests.

**Fix:**
1. Backend: delete the `console.log` line (line 184). Remove `resetToken: rawResetToken` from the response (line 189). Keep the generic success message. Keep everything else in the handler unchanged — including the "always return success even if user not found" behaviour (that part is correct).
2. Frontend: delete the `if (data.resetToken) { setToken(data.resetToken); }` auto-fill (lines 40–43). Step 1 should now toast "If an account with that email exists, reset instructions have been sent" and advance to step 2, where the user pastes the token they received.

**⚠️ SEQUENCING — read this before deploying item 5:** there is currently NO email/SMTP mailer in the app, so after this change there is no channel delivering the token to the user — password reset will be temporarily unavailable. **Ship item 5 together with Phase 1 item 1 (SMTP email delivery). Do not deploy item 5 on its own.** If Phase 1 is not starting immediately, do items 1–4 + 6 now and hold item 5 until the email delivery is ready.

**Acceptance (checked after Phase 1 item 1 ships):**
- `POST /api/users/forgot-password` response body contains no `resetToken` field.
- Server logs contain no reset token (grep the logs for the token value after a test reset — zero matches).
- `grep -rn "resetToken" backend/routes/user.route.js` shows only the hashed-token field names (`resetPasswordToken`), never the raw token.
- A full reset via the emailed token still works end to end.

## Item 6 — Add CI so this never lands again (15 min)

**Where:** new file `.github/workflows/ci.yml` (no `.github/` directory exists yet)

**Why:** `d2c652a` shipped a build error and a runtime crash with nothing to catch them. `npm run lint` currently reports 11 errors, 1 warning in the frontend.

**Fix:** create the workflow below. It runs on every push and pull request to `main`.

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  frontend:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
          cache: npm
          cache-dependency-path: frontend/package-lock.json
      - run: npm ci
        working-directory: frontend
      - run: npm run lint
        working-directory: frontend
      - run: npm run build
        working-directory: frontend

  backend:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
          cache: npm
          cache-dependency-path: backend/package-lock.json
      - run: npm ci
        working-directory: backend
      - run: npm test
        working-directory: backend
```

**Notes:**
- Node 22, not 20: `.nvmrc` says `20`, but Node 20 maintenance LTS ended 2026-04-30 and Vite 7 needs `^20.19.0 || >=22.12.0`. (Pinning `.nvmrc` to 22 is a Phase 3 item; CI uses 22 now.)
- If `npm run lint` fails on pre-existing errors unrelated to this brief, fix the errors — do not weaken the lint command to make CI green.

**Acceptance:**
- The workflow runs on the PR and is green: frontend lint 0 errors, frontend build exits 0, backend tests 4/4 pass.

---

## Do NOT do in this phase

- Do not change order pricing, shipping, totals, or the UPI flow — that is Phase 2.
- Do not change the admin allowlist, JWT handling, or any auth logic beyond item 5 — that is Phase 1.
- Do not invent a free-shipping threshold, a promo system, or any new feature.
- Do not return the reset token through any other channel (query param, Telegram message, response header) — item 5 removes it everywhere.
- Do not commit any `.env` file or real credential. `.env.example` files only.

## Final acceptance checklist (all must pass before this phase is called done)

- [ ] `cd frontend && npm run build` exits 0
- [ ] `cd frontend && npm run lint` reports 0 errors
- [ ] `cd backend && npm test` passes (4/4)
- [ ] Cart page renders with items; no `ReferenceError` in console
- [ ] Search dropdown in Navbar renders correctly
- [ ] Test order completes and lands on `/orders` with the order visible
- [ ] Forgot-password response contains no `resetToken`; server logs contain no raw token
- [ ] CI workflow is green on the PR
- [ ] `git status` shows no `.env` file staged; no secret values in the diff

## Sources checked

- `frontend/src/components/layout/Navbar.jsx:292–299`, `frontend/src/pages/Cart.jsx:95–115, 270–295`, `frontend/src/pages/Checkout.jsx:1, 240–259`, `backend/routes/user.route.js:165–235`, `frontend/src/pages/ForgotPassword.jsx:1–60`, `frontend/package.json` (lint script exists), `backend/package.json` (no helmet/rate-limit), `.github/` (does not exist). All verified 19 Nov 2026 at HEAD `08ef682`.
