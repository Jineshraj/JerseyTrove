# 🏆 JerseyTrove — Modern Streetwear & Football Kit Storefront

A full-stack MERN e-commerce application built for a football kit and retro jersey reselling business. **JerseyTrove** combines a high-end streetwear studio design aesthetic with AI-powered inventory automation, manual UPI payments with admin verification, dual Web + Telegram order verification, and All-India shipping location auto-detection.

---

## 🌟 Key Features

### 📲 Direct UPI Intent & Dynamic QR Code Checkout
- **Mobile Native Deep-Linking**: Mobile customers tap **"Open Mobile UPI App to Pay"** to launch GPay, PhonePe, Paytm, or BHIM directly with pre-filled VPA, order ID (`JT-XXXX`), and exact total amount.
- **Desktop Dynamic QR Generator**: Generates a high-res scannable UPI QR code for desktop users.
- **One-Tap VPA Copy**: Instant clipboard copy for manual UPI transactions.
- **Manual verification**: There is no payment gateway. The customer pays via UPI and taps "I Have Paid"; the admin verifies the payment in their UPI app and confirms the order.

### 🔔 Dual Real-Time Admin Order Notification System
- **Web Admin Dashboard (`/admin`)**:
  - Live order polling with Web Audio chime alerts when new orders arrive.
  - Interactive status verification controls (`[ Accept Order ]` / `[ Reject Order ]`).
- **Telegram Admin Bot Automation**:
  - Instantly dispatches HTML-escaped order summaries to the owner's Telegram chat with full customer address, item sizes, and payment breakdown.
  - Interactive Telegram inline buttons (`[ ✅ Accept Order ]` / `[ ❌ Reject Order ]`) that update MongoDB order status directly from Telegram!
  - `/start` only replies to configured admin chat IDs, never exposing the bot to customers.

### 🤖 Multimodal Gemini AI & Telegram Product Ingestion
- Upload single photos or multi-image albums with captions directly to your Telegram Admin Bot.
- Integrated **Google Gemini AI (`@google/genai`)** extracts jersey name, team, price, quality, fit type, collar style, available sizes, and categories automatically.
- Uploads primary thumbnail and extra gallery images to **Cloudinary** and saves the product into **MongoDB Atlas**.

### 🔍 Interactive Real-Time Search & Category Pre-Selection
- **Instant Search Modal**: Pressing the search icon opens a backdrop modal with auto-focus and real-time live product previews.
- **URL Parameter Filter Sync**: Category tiles on Home (*Oversized*, *Collar*, *Normal*, *Full Sleeve*) and Club pills (*Real Madrid*, *FC Barcelona*, etc.) navigate to `/all` or `/clubs` with sidebar filter checkboxes pre-ticked automatically.

### 📍 Free All-India Pincode Auto-Detection & Location Shipping
- Auto-fetches state & city via the official **India Post Pincode API** (`api.postalpincode.in`) when a 6-digit pincode is entered.
- Automatically calculates state-based shipping fees:
  - **Kerala**: ₹50
  - **Tamil Nadu**: ₹60
  - **Karnataka, Andhra Pradesh, Telangana**: ₹70
  - **Rest of India**: ₹80

### 🎨 High-End Editorial Design System
- **Luxury Aesthetics**: Inspired by high-end streetwear studios (`THE ART OF THE KIT.`).
- **Hero Spotlight Carousel**: Auto-rotates top featured kits every 4 seconds with a subtle monospace counter (`01 / 05`) and clean studio progress line indicators.
- **Sharp Studio Buttons**: Clean, bold rectangular buttons (`rounded-none`) across all action CTA elements.
- **Dark-Mode Retro Vault**: Dedicated dark-themed horizontal scroll section for vintage and classic reissues.

### 🔒 Auth & Admin Access
- **MongoDB Atlas Auth**: User registration and login using `bcryptjs` password hashing and 7-day `JWT` tokens signed with HS256.
- **Password policy**: 8–72 characters with a shared common-password blocklist on registration, reset, and the protected change-password endpoint.
- **Anti-enumeration registration**: new and existing emails receive the same tokenless response; the client sends the user to sign in afterwards.
- **Admin access** requires both an address in `ADMIN_EMAILS` and a completed email password reset for that address. Set up SMTP before onboarding the owner. Password changes and resets revoke existing sessions.
- **Checkout** requires sign-in. A MongoDB transaction reserves tracked stock for 15 minutes before displaying a QR. Customers can resume in My Orders. Late transfers need manual reconciliation.
- **Protected Route Guards**: Blocks unauthenticated or non-admin URL access with automatic redirect to `/login`.
- **Self-Service Password Reset**: Dedicated `/forgot-password` flow to update password hashes in MongoDB.

### 🛡️ Reliability & Hardening
- API requests, pincode lookups, order quotes, and UPI configuration fail after 10 seconds with a retryable timeout message.
- Products, customer orders, and admin order queues have distinct loading, 401, error-with-retry, and empty states.
- Product images fall back to a bundled placeholder when a URL is missing or broken.
- Archived products (not verified in 60 days) are hidden from public list and detail endpoints; only authenticated admins can request `includeArchived=true`.
- Customer order history is paginated so large accounts never hide older orders.
- Backend tests cover auth, shipping, order state transitions, stock reservation, and input validation; frontend tests cover the app shell and local QR generation.

### 📚 Documentation
- Deployment and environment setup: `DEPLOY.md`
- Manual UPI verification and reconciliation runbook: `OPS.md`
- CI runs frontend lint/tests/build and backend tests on Node 22.

### 📦 Customer Account Hub
- **My Orders (`/orders`)**: Real-time order tracking stepper (*Verification in Progress (3-5 mins)* ➔ *Confirmed & Packing* ➔ *Shipped*).
- **My Favourites (`/favourite`)**: Interactive heart toggle (`❤️`) saving favourite kits to persistent `localStorage`.
- **Profile Dashboard (`/profile`)**: Member info, quick link cards, and sign-out controls.

---

## 🛠️ Tech Stack

### Frontend
- **Framework**: React 19, Vite 7
- **Styling**: Vanilla CSS, TailwindCSS (v4), DM Sans Typography
- **Icons**: Lucide React
- **Notifications**: Sonner Toasts
- **Form Management**: React Hook Form, Zod Resolver
- **Routing**: React Router v7

### Backend
- **Runtime**: Node.js, Express.js
- **Database**: MongoDB Atlas, Mongoose ODM
- **Telegram Framework**: Telegraf v4
- **AI Engine**: Google Gemini AI (`@google/genai` SDK)
- **Media Storage**: Cloudinary (direct REST `fetch` + unsigned preset; no Cloudinary SDK)
- **Security**: Bcryptjs, JsonWebToken (JWT)

---

## 📁 Repository Structure

```text
JERSEY TROVE WEB/
├── backend/
│   ├── middleware/            # JWT protect/adminOnly/optionalAuth & rate limiters
│   ├── models/
│   │   ├── User.js            # MongoDB User Schema (Bcrypt, JWT)
│   │   ├── Products.js        # Jersey Product Schema
│   │   └── Orders.js          # Customer Order & Verification Schema
│   ├── routes/
│   │   ├── user.route.js      # Auth (Register, Login, Reset & Change Password)
│   │   ├── product.route.js   # Product Catalog & 60-Day Archiving
│   │   └── order.route.js     # Quotes, Order Placement, Confirm & Status Machine
│   ├── scripts/               # Stale admin cleanup, image migration & seeding
│   ├── services/
│   │   ├── cloudinary.service.js  # Cloudinary REST Media Upload
│   │   ├── mailer.service.js      # SMTP Password-Reset Mailer
│   │   ├── stock.service.js       # Atomic Stock Decrement & Rollback
│   │   ├── textParser.service.js  # Multimodal Gemini AI Extractor
│   │   └── telegram.service.js    # Telegram Bot Ingestion & Order Alerts
│   ├── tests/                 # Node test runner suites (auth, pricing, stock, status)
│   ├── utils/                 # JSON logger, order status machine & validation
│   └── index.js               # Express Server & DB Initialization
│
└── frontend/
    ├── scripts/               # Production build env guard (check-env.mjs)
    ├── src/
    │   ├── components/
    │   │   ├── common/        # ErrorBoundary, ProductImage, InputField
    │   │   ├── checkout/      # UpiPaymentModal (Local Qraft QR & Deep-Link)
    │   │   ├── layout/        # Navbar, Footer, Layout Wrapper
    │   │   └── admin/         # AdminOrdersSection, JerseyList, FormModal
    │   ├── context/
    │   │   ├── AuthContext.jsx     # Global Authentication State
    │   │   ├── CartContext.jsx     # Size-Aware Cart (ID + Size + Stock Cap)
    │   │   └── WishlistContext.jsx # Saved Favourites State
    │   ├── pages/
    │   │   ├── Home.jsx           # Editorial Landing Page
    │   │   ├── All.jsx            # Product Catalog & Dynamic Filters
    │   │   ├── Checkout.jsx       # Structured Address & Quote Shipping
    │   │   ├── Orders.jsx         # Live Customer Order Status
    │   │   ├── Favourites.jsx     # Wishlist Page
    │   │   ├── Profile.jsx        # Account Settings Dashboard
    │   │   ├── Admin.jsx          # Web Admin Order Verification Dashboard
    │   │   ├── NotFound.jsx       # 404 Catch-All Route
    │   │   └── Login.jsx / Signup.jsx / ForgotPassword.jsx
    │   ├── routes/
    │   │   ├── AppRoutes.jsx      # Router Definitions
    │   │   ├── ProtectedRoutes.jsx # Customer Route Guard
    │   │   └── AdminRoute.jsx     # Server-Verified Admin Route Guard
    │   └── test/              # Vitest + Testing Library smoke tests
    └── package.json
```

---

## ⚙️ Environment Variables Setup

Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env`, then fill in your own values. **Never commit real values to the repo** — `.env` files are gitignored for exactly that reason.

```env
# Database Connection
MONGO_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/?appName=<app-name>
PORT=5000

# Auth Security
JWT_SECRET=<a-random-32-plus-character-string>
ADMIN_EMAILS=<admin1@example.com>,<admin2@example.com>

# Cloudinary Media Storage
CLOUDINARY_CLOUD_NAME=<your-cloud-name>
CLOUDINARY_UPLOAD_PRESET=<your-upload-preset>

# Telegram Bot & Order Notifications
TELEGRAM_BOT_TOKEN=<your-bot-token-from-botfather>
TELEGRAM_ADMIN_CHAT_ID=<your-chat-id>

# UPI payment VPAs (comma-separated). Required — backend refuses to start without one.
ADMIN_UPI_IDS=<your-upi-id>
# Legacy single-VPA variable, used only when ADMIN_UPI_IDS is unset.
# ADMIN_UPI_ID=<your-upi-id>

# Set to 1 ONLY behind Railway/Render (one trusted proxy); leave unset for local dev.
# TRUST_PROXY=1

# SMTP — password-reset email delivery (use a Gmail app password, not the account password)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=<your-store-gmail>
SMTP_PASS=<your-gmail-app-password>
SMTP_FROM=JerseyTrove <your-store-gmail>

# production enables generic 500s and hides validation details
NODE_ENV=development

# CORS — set to your deployed frontend URL
CORS_ORIGIN=http://localhost:5173

# Google Gemini AI Key
GEMINI_API_KEY=<your-gemini-api-key>
```

Frontend (`frontend/.env`):

```env
# Backend API URL
VITE_API_URL=http://localhost:5000

# Cloudinary — required for admin uploads (no in-code fallbacks)
VITE_CLOUDINARY_CLOUD_NAME=<your-cloud-name>
VITE_CLOUDINARY_UPLOAD_PRESET=<your-upload-preset>

# Store WhatsApp number with country code.
# Required for the unverified-stock "Enquire on WhatsApp" CTA.
VITE_STORE_WHATSAPP=<digits-only-number>
```

For the complete production checklist, environment requirements, and the
single-instance Telegram note, see `DEPLOY.md`.

---

## 🚀 Running the Project Locally

Requires **Node `>=22.12.0`** (see `.nvmrc`).

```bash
# Install both apps
npm run install:all

# Start the backend (http://localhost:5000)
npm run dev:backend

# In another terminal, start the frontend (http://localhost:5173)
npm run dev:frontend
```

### Verification commands

```bash
npm run test:backend     # unit tests and temporary replica set integration tests
npm run test:frontend    # Vitest
npm run lint:frontend    # ESLint, must be 0 errors / 0 warnings
npm run verify           # lint + frontend tests + backend tests
npm run test:e2e --prefix backend  # mobile checkout in local Chrome
```

A production frontend build requires a non-localhost `VITE_API_URL`:

```powershell
$env:VITE_API_URL="https://api.example.com"; npm run build:frontend
```

`npm run dev:frontend` is not affected by the prebuild environment check.

See `DEPLOY.md` for Cloudflare Pages/Railway deployment and `OPS.md` for the manual UPI
runbook, refunds, reservation expiry and payment recovery, and reconciliation.

---

## 📜 License

Distributed under the **MIT License**. Built for **JerseyTrove**.
