# Nemo — AI Personal Finance Companion

Nemo is an AI-powered personal finance mobile app built with **React Native (Expo)**, **Express + TypeScript**, **Neon Serverless Postgres (Drizzle ORM)**, and **Google Gemini** (`@google/genai`). Meet **Nemo**, an expressive animated companion that helps you track spending, plan budgets, simulate purchases, scan receipts, import bank statements, and talk through financial decisions with voice and chat.

---

## Feature Highlights

- **Expressive Nemo Mascot**: Animated mood states (`waving`, `happy`, `thinking`, `listening`, `celebrating`, `concerned`) powered by Reanimated with custom artwork.
- **Home Financial Health Dashboard**: Safe-to-Spend hero card, Financial Health Score gauge, monthly cash flow summary, category breakdown, recurring subscriptions, and AI-generated insights with clear `ACTUAL` vs `ESTIMATED` data badges.
- **Voice-First Onboarding & Chat**: Record natural speech to set up your profile or chat with Nemo; supports Gemini STT transcription and TTS voice playback.
- **Smart Budgets & 50/30/20 Paycheck Split**: Interactive paycheck split calculator that auto-generates category budgets and tracks real-time spend.
- **Transactions, PDF Bank Statements & Receipt Scanning**: Log expenses/income manually, parse multi-transaction PDF bank statements, or snap receipts with Gemini Vision.
- **Savings Goals & Affordability Simulator**: Track target milestones with 1-tap contributions and simulate whether a one-time or monthly purchase fits your cash flow and goal timeline.
- **1-Tap Demo Mode**: Explore a fully seeded realistic financial profile immediately without configuring Clerk authentication keys.

---

## Architecture & Monorepo Layout

```mermaid
flowchart LR
  Mobile["@nemo/mobile\nExpo Router + NativeWind v4\nZustand + Reanimated"]
  Shared["@nemo/shared\nZod Schemas + Types\nFinancial Calculators"]
  API["@nemo/api\nExpress + TypeScript\nClerk Auth / Demo Mode"]
  DB[("Neon Serverless Postgres\nDrizzle ORM")]
  Gemini["Google Gemini API\n@google/genai"]

  Mobile -->|REST JSON & Multipart| API
  Mobile -.-> Shared
  API -.-> Shared
  API --> DB
  API --> Gemini
```

```text
.
├── packages/
│   └── shared/              # @nemo/shared — Zod schemas, categories, calculators, AI model constants
├── apps/
│   ├── api/                 # @nemo/api — Express REST API, Drizzle schema, Neon client, Gemini services
│   │   └── src/
│   │       ├── db/          # Schema, client, and demo seed script
│   │       ├── middleware/  # Clerk + X-Demo-User auth, multer uploads, error handler
│   │       ├── routes/      # dashboard, profile, transactions, budgets, goals, statements, receipts, voice, chat, simulator, notifications, health
│   │       └── services/    # Gemini AI integrations & user financial context builder
│   └── mobile/              # @nemo/mobile — Expo SDK 53 app (Android & iOS)
│       ├── app/             # Expo Router screens: (auth), (onboarding), (tabs), modals
│       ├── assets/nemo/     # Nemo mascot artwork (waving, happy, thinking, listening)
│       ├── components/      # NemoAvatar, UI primitives, finance & chart components
│       ├── lib/             # Typed REST API client & formatters
│       └── store/           # Zustand app state (demo mode, auth token getter, active month)
└── package.json             # npm workspaces root
```

---

## Environment Variables

Copy the example files and fill in your credentials:

```bash
cp apps/api/.env.example apps/api/.env
cp apps/mobile/.env.example apps/mobile/.env
```

### Backend (`apps/api/.env`)

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | **Yes** | Neon Serverless Postgres connection string (`postgresql://...`) |
| `GEMINI_API_KEY` | Recommended | Google Gemini API key for chat, insights, vision, STT/TTS (falls back gracefully if omitted) |
| `CLERK_PUBLISHABLE_KEY` | Optional | Clerk publishable key for JWT authentication |
| `CLERK_SECRET_KEY` | Optional | Clerk secret key for server-side token verification |
| `PORT` | Optional | API server port (defaults to `4000`) |

### Mobile (`apps/mobile/.env`)

| Variable | Required | Description |
| --- | --- | --- |
| `EXPO_PUBLIC_API_URL` | Recommended | Base URL of the Nemo API (defaults to `http://10.0.2.2:4000` on Android emulator, `http://localhost:4000` on iOS/web) |
| `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` | Optional | Clerk publishable key for sign-in / sign-up screens |

---

## Demo Mode (No Clerk Keys Needed)

Nemo includes a built-in **1-tap Demo Mode** so you can test every feature immediately without setting up Clerk:

- On the welcome screen, tap **Try Demo Mode** (no account or Clerk keys required).
- The mobile app sends `X-Demo-User: true` on all API requests, which authenticates against a pre-seeded demo profile (`demo_user_nemo`) in Neon Postgres with sample transactions, budgets, savings goals, and chat history.

---

## Running Locally

### 1. Install Dependencies

```bash
npm install
```

### 2. Push Schema & Seed Demo Data (optional if already seeded)

```bash
npm run db:push -w @nemo/api
npm run db:seed -w @nemo/api
```

### 3. Start the Backend API

```bash
npm run dev:api
```

The API listens on `http://localhost:4000` (`GET /api/health` verifies database connectivity and configured services).

### 4. Start the Mobile App

In a second terminal:

```bash
npm run dev:mobile
```

Use the Expo CLI menu to launch on an Android emulator (`a`), iOS simulator (`i`), or Expo Go on a physical device (set `EXPO_PUBLIC_API_URL` to your machine's LAN IP when using a physical device).

### Verification Commands

```bash
npm run typecheck           # TypeScript check across @nemo/shared, @nemo/api, @nemo/mobile
npm run build:api           # Compile @nemo/api
npm run test:api            # Run Vitest API & Neon Postgres smoke tests
```

---

## Building an Android APK with EAS

The repository includes an `eas.json` `preview` profile configured with `"buildType": "apk"` for direct sideloading on Android devices:

```bash
cd apps/mobile
eas build -p android --profile preview
```

Before building, make sure `EXPO_PUBLIC_API_URL` points to your deployed or reachable API server (via `apps/mobile/.env` or EAS environment variables).
