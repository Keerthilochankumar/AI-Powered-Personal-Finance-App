---
name: nemo-api-contract
description: Complete REST API endpoint contract, authentication headers, and shared Zod schema references for the Nemo backend.
---

# Nemo REST API Contract

Base URL (local dev): `http://localhost:4000` (Android emulator: `http://10.0.2.2:4000`).
All request/response types and Zod schemas are exported from `@nemo/shared`.

## Authentication
Every endpoint except `GET /api/health` requires one of:
- `Authorization: Bearer <clerk-jwt>` — verified via `@clerk/express`.
- `X-Demo-User: true` — bypasses Clerk verification and maps strictly to user ID `demo-user-001`.

Missing or invalid auth returns `401 Unauthorized` `{ error: string }`.

## Endpoints

### Health
- **`GET /api/health`** *(public)*
  - Response `200`: `{ status: "ok", timestamp: string, version: string, aiModels: { reasoning: "gemini-4-hydrogen", stt: "gemini-transcribe-1", tts: "gemini-3.8-flash-lite-tts" } }`

### Dashboard
- **`GET /api/dashboard`**
  - Query: optional `?month=YYYY-MM`
  - Response `200`: `DashboardResponse` (profile, safeToSpend, healthScore, monthly totals, categorySpend, budgets, goals, recentTransactions, subscriptions, insights, mood, dataSource metadata).

### Profile
- **`GET /api/profile`**
  - Response `200`: `FinancialProfile` (or `{ profile: FinancialProfile | null }`)
- **`PUT /api/profile`**
  - Body: partial/full `FinancialProfileInput`
  - Response `200`: `FinancialProfile`

### Transactions
- **`GET /api/transactions`**
  - Query: optional `?month=YYYY-MM&type=income|expense&category=...&search=...&limit=...&offset=...`
  - Response `200`: `{ transactions: Transaction[], total: number }`
- **`POST /api/transactions`**
  - Body: `CreateTransactionInput`
  - Response `201`: `Transaction`
- **`PUT /api/transactions/:id`**
  - Body: `UpdateTransactionInput`
  - Response `200`: `Transaction`
- **`DELETE /api/transactions/:id`**
  - Response `200`: `{ deleted: true, id: string }`

### Budgets
- **`GET /api/budgets`**
  - Query: optional `?month=YYYY-MM`
  - Response `200`: `{ budgets: Budget[] }`
- **`POST /api/budgets`**
  - Body: `CreateBudgetInput`
  - Response `201`: `Budget`
- **`PUT /api/budgets/:id`**
  - Body: `UpdateBudgetInput`
  - Response `200`: `Budget`
- **`DELETE /api/budgets/:id`**
  - Response `200`: `{ deleted: true, id: string }`
- **`POST /api/budgets/apply-split`**
  - Body: `{ monthlyIncome?: number, needsPct: number, wantsPct: number, savingsPct: number, month?: string }`
  - Response `200`: `{ split: PaycheckSplit, budgets: Budget[] }`

### Goals
- **`GET /api/goals`**
  - Response `200`: `{ goals: SavingsGoal[] }`
- **`POST /api/goals`**
  - Body: `CreateGoalInput`
  - Response `201`: `SavingsGoal`
- **`PUT /api/goals/:id`**
  - Body: `UpdateGoalInput`
  - Response `200`: `SavingsGoal`
- **`DELETE /api/goals/:id`**
  - Response `200`: `{ deleted: true, id: string }`
- **`POST /api/goals/:id/contribute`**
  - Body: `{ amount: number, note?: string }`
  - Response `200`: `SavingsGoal`

### Bank Statements (PDF)
- **`POST /api/statements/parse`**
  - Content-Type: `multipart/form-data`, field name: `file` (PDF)
  - Uses `gemini-4-hydrogen` to extract structured transactions without fabricating figures.
  - Response `200`: `StatementParseResult`
- **`POST /api/statements/confirm`**
  - Body: `{ transactions: StatementTransaction[], sourceStatementName?: string }`
  - Bulk-inserts user-reviewed transactions into Postgres with `source: 'statement'` and `dataSource: 'actual'`.
  - Response `201`: `{ inserted: number, transactions: Transaction[] }`

### Receipt Scanning
- **`POST /api/receipts/scan`**
  - Content-Type: `multipart/form-data`, field name: `file` (image: jpeg/png/webp/heic)
  - Uses `gemini-4-hydrogen` vision extraction.
  - Response `200`: `ReceiptScanResult`

### Voice (STT, Onboarding, TTS)
- **`POST /api/voice/transcribe`**
  - Content-Type: `multipart/form-data`, field name: `file` (audio: m4a/mp3/wav/webm)
  - Uses `gemini-transcribe-1`.
  - Response `200`: `{ transcript: string, language?: string }`
- **`POST /api/voice/onboarding-parse`**
  - Body: `{ transcript: string }`
  - Uses `gemini-4-hydrogen` structured extraction into partial `FinancialProfileInput` + follow-up questions.
  - Response `200`: `{ extractedProfile: Partial<FinancialProfile>, missingFields: string[], reply: string, mood: NemoMood }`
- **`POST /api/voice/tts`**
  - Body: `{ text: string, voice?: string }`
  - Uses `gemini-3.8-flash-lite-tts`.
  - Response `200`: `{ audioBase64: string, mimeType: string }` (or binary audio stream when `?format=raw`).

### Chat
- **`GET /api/chat/conversations`**
  - Response `200`: `{ conversations: Conversation[] }`
- **`POST /api/chat/conversations`**
  - Body: `{ title?: string }`
  - Response `201`: `Conversation`
- **`DELETE /api/chat/conversations/:id`**
  - Response `200`: `{ deleted: true, id: string }`
- **`GET /api/chat/conversations/:id/messages`**
  - Response `200`: `{ messages: ChatMessage[] }`
- **`POST /api/chat/conversations/:id/messages`**
  - Body: `{ content: string }`
  - Injects verified user metrics from Postgres + deterministic calculators into `gemini-4-hydrogen`.
  - Response `201`: `{ userMessage: ChatMessage, assistantMessage: ChatMessage }`

### Affordability Simulator
- **`POST /api/simulator/affordability`**
  - Body: `{ itemName: string, price: number, category?: string, paymentType?: 'one_time' | 'monthly', months?: number }`
  - Deterministically computes impact on Safe-to-Spend, savings rate, and health score, then generates a grounded Nemo explanation via `gemini-4-hydrogen`.
  - Response `200`: `AffordabilityResult`

### Notification Preferences
- **`GET /api/notifications/preferences`**
  - Response `200`: `NotificationPreferences`
- **`PUT /api/notifications/preferences`**
  - Body: partial `NotificationPreferences`
  - Response `200`: `NotificationPreferences`

## Standard Error Format
```json
{
  "error": "Human-readable error message",
  "details": {}
}
```
HTTP status codes: `400` validation error, `401` unauthorized, `404` not found, `413` upload too large, `500` server error, `503` missing AI/external configuration.
