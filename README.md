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
  - Instantly dispatches markdown order summaries to the owner's Telegram chat with full customer address, item sizes, and payment breakdown.
  - Interactive Telegram inline buttons (`[ ✅ Accept Order ]` / `[ ❌ Reject Order ]`) that update MongoDB order status directly from Telegram!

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
- **MongoDB Atlas Auth**: User registration and login using `bcryptjs` password hashing and 30-day `JWT` tokens.
- **Admin access**: The `/admin` area is limited to emails listed in `ADMIN_EMAILS` in `backend/.env`.
- **Protected Route Guards**: Blocks unauthenticated or non-admin URL access with automatic redirect to `/login`.
- **Self-Service Password Reset**: Dedicated `/forgot-password` flow to update password hashes in MongoDB.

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
- **Media Storage**: Cloudinary SDK
- **Security**: Bcryptjs, JsonWebToken (JWT)

---

## 📁 Repository Structure

```text
JERSEY TROVE WEB/
├── backend/
│   ├── models/
│   │   ├── User.js            # MongoDB User Schema (Bcrypt, JWT)
│   │   ├── Products.js        # Jersey Product Schema
│   │   └── Orders.js          # Customer Order & Verification Schema
│   ├── routes/
│   │   ├── user.route.js      # Auth (Register, Login, Reset Password)
│   │   ├── product.route.js   # Product Catalog & 60-Day Archiving
│   │   └── order.route.js     # Order Placement & Status Updates
│   ├── services/
│   │   ├── cloudinary.service.js  # Cloudinary Media Upload
│   │   ├── textParser.service.js  # Multimodal Gemini AI Extractor
│   │   └── telegram.service.js    # Telegram Bot Ingestion & Order Alerts
│   └── index.js               # Express Server & DB Initialization
│
└── frontend/
    ├── src/
    │   ├── components/
    │   │   ├── checkout/      # UpiPaymentModal (QR & Deep-Link)
    │   │   ├── layout/        # Navbar, Footer, Layout Wrapper
    │   │   └── admin/         # AdminOrdersSection, JerseyList, FormModal
    │   ├── context/
    │   │   ├── AuthContext.jsx     # Global Authentication State
    │   │   ├── CartContext.jsx     # Size-Aware Cart (ID + Size)
    │   │   └── WishlistContext.jsx # Saved Favourites State
    │   ├── pages/
    │   │   ├── Home.jsx           # Editorial Landing Page
    │   │   ├── All.jsx            # Product Catalog & Dynamic Filters
    │   │   ├── Checkout.jsx       # Structured Address & Location Shipping
    │   │   ├── Orders.jsx         # Live Customer Order Status
    │   │   ├── Favourites.jsx      # Wishlist Page
    │   │   ├── Profile.jsx        # Account Settings Dashboard
    │   │   ├── Admin.jsx          # Web Admin Order Verification Dashboard
    │   │   └── Login.jsx / Signup.jsx / ForgotPassword.jsx
    │   └── routes/
    │       ├── AppRoutes.jsx      # Router Definitions
    │       ├── ProtectedRoutes.jsx # Customer Route Guard
    │       └── AdminRoute.jsx     # Admin Route Guard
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

# UPI payment IDs (comma-separated)
ADMIN_UPI_IDS=<your-upi-id>

# CORS — set to your deployed frontend URL
CORS_ORIGIN=http://localhost:5173

# Google Gemini AI Key
GEMINI_API_KEY=<your-gemini-api-key>
```

---

## 🚀 Running the Project Locally

### 1. Start the Backend Server
```bash
cd backend
npm install
npm run dev
```
*Backend will start on `http://localhost:5000` and automatically initialize MongoDB Atlas & Telegram Bot.*

### 2. Start the Frontend Application
```bash
cd frontend
npm install
npm run dev
```
*Frontend will run locally on `http://localhost:5173`.*

### 3. Build for Production
```bash
cd frontend
npm run build
```

---

## 📜 License

Distributed under the **MIT License**. Built for **JerseyTrove**.
