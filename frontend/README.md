# 🏆 JerseyTrove — Frontend Client

The official React 19 storefront client for **JerseyTrove**.

## Tech Stack
- **Framework:** React 19, Vite 7
- **Routing:** React Router v7
- **Styling:** Tailwind CSS v4, DM Sans typography
- **State Management:** React Context (AuthContext, CartContext, WishlistContext)
- **Forms & Validation:** React Hook Form + Zod
- **Notifications:** Sonner
- **Tests:** Vitest + Testing Library

## Key Behaviour
- A missing or broken product image falls back to the bundled `src/assets/placeholder.svg`.
- API, pincode, quote, and UPI config requests time out after 10 seconds and show retryable errors.
- Product lists, customer orders, and admin orders distinguish loading, 401, error, and empty states.
- `/admin` re-verifies the signed-in user with `GET /api/users/me`; localStorage admin flags are not trusted alone.
- Customer order history is paginated and offers "Load More".
- Registration uses the backend's anti-enumeration flow: the user is sent to `/login` after registering instead of being auto-logged in.
- Password fields enforce 8–72 characters to match the backend policy.

## Setup & Running

```bash
# 1. Install dependencies
npm install

# 2. Configure environment (copy frontend/.env.example to .env)
cp .env.example .env

# 3. Start development server (http://localhost:5173)
npm run dev
```

Required environment values:
- `VITE_API_URL` — backend origin; required for production builds.
- `VITE_CLOUDINARY_CLOUD_NAME` / `VITE_CLOUDINARY_UPLOAD_PRESET` — admin uploads.
- `VITE_STORE_WHATSAPP` — enables the unverified-stock WhatsApp enquiry CTA.

## Scripts

```bash
npm run dev        # Vite dev server
npm run lint       # ESLint (0 errors / 0 warnings)
npm test           # Vitest
npm run build      # production build; runs scripts/check-env.mjs first
npm run preview    # preview the production build
```

`npm run build` fails unless `VITE_API_URL` is set to a non-localhost URL. Use
`npm run dev` for local work; the prebuild check does not run there.

See `../DEPLOY.md` for Vercel/Railway deployment and `../OPS.md` for the manual
UPI verification runbook.
