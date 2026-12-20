---
name: nemo-design-system
description: Kip-inspired Warm-Paper & Mint-Turquoise design tokens, Nunito typography scale, spacing/radius rules, Actual/Estimated badge rules, and Real-Time 3D Nemo mascot mood states for the Nemo mobile app.
---

# Nemo Design System — Warm-Paper & Mint-Turquoise

Inspired by the warm, approachable consumer fintech feel of Kip (`#FFFCF8` warm paper, crisp `#FFFFFF` cards, glowing `#00C9B7` mint-turquoise CTAs, pastel icon bubbles, rounded **Nunito** typography) elevated with a **real-time interactive 3D sculpted Nemo mascot** (`expo-gl` + `three.js`).

## Color Tokens (`apps/mobile/tailwind.config.js`)

| Token | Hex | Usage |
| :--- | :--- | :--- |
| `paper` / `obsidian` | `#FFFCF8` | App canvas background (warm off-white) |
| `cream` | `#F6F1EA` | Subtle backdrop tint |
| `card` | `#FFFFFF` | Cards, inputs, bot chat bubbles, action rows |
| `elevated` | `#F7F4EE` | Soft secondary fills, progress tracks |
| `border` | `#E5DFD5` | Card/input borders, hairlines, dividers |
| `turquoise` / `teal` | `#00C9B7` | Primary CTA pills, user chat bubbles, Nemo 3D body, active progress |
| `tealDeep` | `#00786C` | Step labels, active tab tint, big currency input, deep teal links |
| `mint` | `#D9FAF2` | Wide summary stat cards, icon bubbles, `ACTUAL` badge fill |
| `mintSoft` | `#E6FAF7` | Selected choice card background, callout boxes |
| `lavender` / `lavenderBg` | `#B69CFF` / `#F3EFFF` | Secondary pastel accents & icon bubbles (`lavenderInk: #37245B`) |
| `coral` / `coralBg` | `#FF829E` / `#FFF0F3` | Nemo rosy cheeks, negative insight card, alert icon bubbles |
| `gold` / `goldBg` | `#FFD966` / `#FFF9E6` | Warm insight card, `ESTIMATE` badge fill (`goldInk: #6A5200`) |
| `alert` | `#E11D48` | Overspend / destructive / validation error text |
| `ink` | `#253238` | Primary text, headings, Nemo eyes/smile, CTA button text |
| `muted` | `#64748B` | Subtitles, metadata, inactive tab tint |

## Typography (`@expo-google-fonts/nunito`)

- `Nunito_500Medium` — Secondary labels, subtle captions
- `Nunito_600SemiBold` — Default body copy (`font-sans`)
- `Nunito_700Bold` — Card titles, buttons, numbers
- `Nunito_800ExtraBold` — Display headlines, hero currency numbers, pill badges

## Border Radii & Elevation

- Pay box / Bottom sheet: `28px`
- Cards / Choice tiles / Action rows: `22px`
- Stat & Insight cards / Chat bubbles: `18–20px`
- Inputs / Segmented controls: `16px`
- Icon bubbles: `14px` | Brand mark: `12px`
- Primary CTA buttons, badges, progress bars, composer: `999px` (full pill)
- Card shadow: soft warm ink drop (`#253238`, opacity `0.07`, radius `16`, offset `y: 6`)
- Primary button glow: `#00C9B7`, opacity `0.38`, radius `14`, offset `y: 6`

## Data Trustworthiness Badges

Every financial metric MUST show its provenance badge:
- **`ACTUAL`**: Mint fill `#D9FAF2`, `#00786C` bold uppercase text.
- **`ESTIMATE`**: Warm yellow fill `#FFF9E6`, `#6A5200` bold uppercase text.

## Real-Time 3D Nemo Mascot Mood States

Rendered via `Nemo3DCanvas` (`expo-gl` + `three.js`) for `size >= 72` and matching animated Reanimated SVG mini-avatar for inline sizes (`< 72px`):
- `waving` — Buoyant hover, gentle tilt, rhythmic right-fin wave
- `happy` — Cheerful breathing squish-and-stretch, wide smile, soft sway
- `thinking` — Contemplative tilt, upward gaze, 3 orbiting 3D thought spheres
- `listening` — Forward attentive lean, 2 pulsing 3D turquoise audio-ripple rings
- `celebrating` — Energetic jump-bounce, 10 orbiting gold/coral/mint sparkles
- `concerned` — Empathetic tilt, comforting bob, warm amber halo ring

Interactive gestures: tap/poke triggers a squishy bounce + blink + light haptic; drag smoothly rotates Nemo's 3D head & eyes toward the user's finger.
