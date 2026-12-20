---
description: Core engineering, AI, UI, and data-integrity standards for the Nemo personal finance app
globs: ["**/*.ts", "**/*.tsx", "**/*.js", "**/*.jsx"]
---

# Nemo Engineering Standards

## 1. TypeScript Strict Mode
- Every package (`@nemo/shared`, `@nemo/api`, `@nemo/mobile`) MUST enable `"strict": true` in `tsconfig.json`.
- Prefer Zod-inferred types from `@nemo/shared` across both API and mobile clients. Never duplicate API payload types manually.
- Avoid `any`. Use `unknown` with Zod parsing or explicit type narrowing at boundaries.

## 2. NativeWind v4 & Design Tokens (Warm-Paper & Mint-Turquoise)
- Use NativeWind v4 (`className`) and the Kip-inspired Warm-Paper & Mint-Turquoise design tokens documented in `.agents/skills/nemo-design-system/SKILL.md`.
- Semantic tokens: `bg-paper` (`#FFFCF8`), `bg-card` (`#FFFFFF`), `bg-elevated` (`#F7F4EE`), `border-border` (`#E5DFD5`), `bg-teal` (`#00C9B7`) for primary CTA pills with `text-ink` (`#253238`), `text-tealDeep` (`#00786C`), `bg-mint` (`#D9FAF2`), `bg-goldBg` (`#FFF9E6`) with `text-goldInk` (`#6A5200`), `bg-coralBg` (`#FFF0F3`), `text-alert` (`#E11D48`), `text-muted` (`#64748B`).
- Use **Nunito** typography across all screens (`font-sans` = `Nunito_600SemiBold`, `font-nunitoMedium` = `Nunito_500Medium`, `font-nunitoBold` = `Nunito_700Bold`, `font-nunitoExtra` = `Nunito_800ExtraBold`).
- Maintain touch targets >= 44×44pt on interactive controls and crisp dark-on-light contrast.

## 3. Actual vs Estimated Badges (Mandatory)
- **EVERY** financial metric displayed in the UI (Safe-to-Spend, balances, income, expenses, budgets, net worth, health score sub-metrics, forecasts, affordability impact) MUST display an `ACTUAL` or `ESTIMATE` pill badge via `DataBadge.tsx` reflecting its `dataSource` (`'actual' | 'estimated'`).
- Visually distinguish them:
  - `ACTUAL`: Mint fill (`#D9FAF2`) with deep teal text (`#00786C`).
  - `ESTIMATE`: Warm yellow fill (`#FFF9E6`) with dark gold-ink text (`#6A5200`).

## 4. Haptic Feedback
- Trigger `expo-haptics` (`Haptics.impactAsync`, `Haptics.notificationAsync`, or `Haptics.selectionAsync`) on all primary user actions:
  - Submitting forms (transactions, budgets, goals, profile edits)
  - Contributing to a goal / applying a paycheck split
  - Confirming scanned receipts or parsed bank statements
  - Sending chat messages / starting or stopping voice recording
  - Primary tab switches or CTA button taps

## 5. Gemini AI SDK & Model Policy
- Use `@google/genai` **>= 3.8.0** exclusively.
- **ONLY** use these approved models:
  - Reasoning, chat, structured extraction (statements, receipts, onboarding, affordability explanations, insights): `gemini-4-hydrogen`
  - Speech-to-text transcription: `gemini-transcribe-1`
  - Text-to-speech synthesis: `gemini-3.8-flash-lite-tts`
- **NEVER** use deprecated models (`gemini-1.5-*`, `gemini-2.0-*`, `gemini-2.5-*`, or older aliases).

## 6. Zero Hallucinated Financial Figures
- All arithmetic, safe-to-spend calculations, health scores, recurring subscription detection, paycheck splits, and category totals MUST be computed deterministically by `@nemo/shared` calculators or backend SQL aggregations — **never** by the LLM.
- AI prompts must inject verified user data from Postgres (explicitly labeled `actual` vs `estimated`) and instruct the model never to invent, estimate silently, or alter dollar figures.
- If data is missing, the model must say so plainly and ask the user or cite that the figure is unavailable.

## 7. Security & Auth
- Never hardcode API keys or secrets in mobile code or tracked files.
- Backend routes require either `Authorization: Bearer <clerk-jwt>` or `X-Demo-User: true` (mapping strictly to `demo-user-001` for demo mode).
- Validate every request body and query parameter with Zod schemas.
