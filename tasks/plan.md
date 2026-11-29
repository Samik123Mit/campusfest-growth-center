# Implementation Plan: CampusFest Growth Center

## Overview
A Next.js + Supabase web app for the CampusFest marketing team. It measures the funnel, diagnoses channels, plans the 2026 budget and tracks tasks, and it has a Gemini copilot that only explains numbers returned by tools. A single "as of" date controls every number. Reviewers will edit the data and ask new questions, so the plan builds the numbers first and the polish last.

## What I checked before planning (scratch run of pandas on `Attendee Dataset.xlsx`)
All section 2 validation numbers reproduce exactly:
- Check-ins: 3,390 rows → 3,370 after dedupe → 3,290 admitted (all verified) → 3,250 external → 2,050 unique. 1,925 are attributed and 125 are walk-ins.
- Day 1: 1,430. Day 2: 1,345. Both days: 725. Day 2 only: **620**.
- Latest status: confirmed 2,540, cancelled 183, waitlisted 88, interested 29. Spend: ₹2,74,000.
- All 7 channel rows match the table. Paid Social costs ₹160 per confirmed sign-up.
- Brochure 74.7% vs 60.0%, nurture click 69.1% vs 67.7%. **Both use registered people as the base.** Other bases give different numbers, so the tests pin this base.

Quirks found:
- Duplicate IDs: 20 check-ins (event_id), 2 daily marketing rows (activity_id), 4 status history rows (history_id). No duplicate interaction_id.
- 4 daily spend rows are negative. These are credits, so spend is summed net.
- No ties in `effective_at` within a registration, so "latest status" is unambiguous.
- Each attendee maps to exactly one campaign.
- Excel datetimes have no timezone. They are read as Asia/Kolkata.

**Planning model: one rounding decision.** The brief's figures (Base 2,673, Stretch 4,073, what-if +164 / −126 = +38) are reproduced exactly only with this rule: **2025 show-up rate rounded to 2 decimals (the % shown on screen), with rounding to whole people applied to totals and deltas, not per channel.** If you round per channel as the formula literally says, you get 2,673 / 4,072 / +39. I'm adopting the rule that matches the brief and documenting it in the README. (Open question 2.)

## Architecture Decisions
- **One metrics layer, two consumers.** Postgres SQL functions take `as_of date` (for example `m_channel_stats(as_of)`, `m_funnel(as_of, campaign)` and `m_overview(as_of)`). Pages and copilot tools both call them through `lib/metrics.ts`, so the UI and the copilot cannot drift apart.
- **Snapshot rule in one place.** A helper `cutoff(as_of)` returns `(as_of + 1 day)::timestamp AT TIME ZONE 'Asia/Kolkata'`. Every fact filters on `< cutoff`: registrations by registered_at, status by effective_at, check-ins by occurred_at, spend by activity_date ≤ as_of, and the target version by effective_at.
- **Raw tables keep duplicates.** Dedupe views (`v_checkins`, `v_daily_marketing` and `v_reg_history`) use `DISTINCT ON (id)`. This lets the Data page show "duplicates removed", and nothing in the source is lost.
- **Reset without files.** The seed loads each sheet twice: into `orig.*` (never edited) and into `public.*` (editable). `reset_data()` truncates the app-side copies and copies them back from `orig`. This works on Vercel with no file system.
- **Tests run on PGlite** (Postgres in WASM). The same migrations and seed run in-process, so the validation tests need no cloud database and no credentials. The same SQL is deployed to Supabase.
- **Planning model in TypeScript** (`lib/model.ts`). It is a pure function used by the Planner, by `simulate_budget` and by projected final attendance. It returns its assumptions with the result.
- **Copilot:** server route `/api/copilot` with a Gemini function-calling loop (`@google/genai`). The model is read from `GEMINI_MODEL` and defaults to the current Flash model. The loop is capped at 6 steps, and history is stored in `chat_messages`. Every tool result carries `as_of` and a `source` label, which become the "Based on" line. `propose_task` returns a draft only. Only `POST /api/tasks`, called from the Confirm button, writes to the database.
- **Rules as data.** A `rules` table holds the channel thresholds (Scale <90 & ≥85%, Stop >250 & <62%, Change = creator-type >250) and the 5 bet rules. "Our call", alerts and the Data page all read it. Precedence is Change → Stop → Scale → Keep, so Creators get **Change** and Paid Social gets **Stop**. (Open question 3.)
- **No login.** The app is public, with a demo banner and a reset button.
- **Design: modern, fresh, premium. Not AI slop (a hard requirement from the user).** The look follows finance and analytics tools like Linear, Stripe and Mercury: calm, precise, and confident with numbers.
  - **Type:** Geist Sans for the interface, and Geist Mono with tabular figures for every number. Headline numbers are large (40 to 56px), tight, with negative letter-spacing. There is one type scale and only 2 weights in use (medium and semibold).
  - **Colour:** a warm off-white page (`#FAFAF7`), white surfaces, near-black ink (`#0B0D0E`) and 3 greys. One deep teal accent (`#0F766E`), with a pale teal (`#E6F4F1`) for the takeaway band. "Our call" uses muted, desaturated green, amber, rust and slate, never bright traffic-light colours. Charts use ink plus teal, with grey for context series.
  - **Surfaces:** 1px hairline borders (`#E7E5E0`) and at most one soft shadow, used only on floating layers (copilot panel, popovers). Corners have a 10px radius. Spacing follows an 8px grid with generous whitespace between sections and dense tables inside them.
  - **Motion:** numbers tween when the as-of date changes. Hover rises are about 150ms. Panels slide in, and loading uses skeletons. All motion respects reduced-motion settings.
  - **Banned list (checked in review):** gradients, glassmorphism and glow, emoji, icons in coloured circles, rows of identical KPI cards with icons, purple-blue "AI" colours, sparkle icons on the copilot, stock illustrations, centred hero text, default Tailwind or shadcn look, and lorem or placeholder copy.
  - **Copilot:** a quiet side panel, styled like a notes pane rather than a chat bubble app. Answers are typeset like a short memo, with Evidence and Assumption as small caps labels.
  - The tokens are set once in the Tailwind config, and the default palette is disabled. **The direction is approved on one real screen first (T4b) before it spreads to every page.**

## Dependency graph
```
Excel → seed script → raw + orig tables ─┐
                                          ├─ dedupe views → metric SQL functions ─┬─ lib/metrics.ts ─┬─ pages
rules / campaign_plans / tasks tables ────┘                                       │                  └─ copilot tools → /api/copilot → copilot UI
lib/model.ts (planning model) ────────────────────────────────────────────────────┴─ Planner, simulate_budget, projection
```

## Task List (details in `tasks/todo.md`)

### Phase 1: Numbers first
- [x] T1 Scaffold, schema and seed from Excel
- [x] T2 Metric functions and validation tests (all section 2 numbers)
- [x] T3 Planning model, "Our call" rules and pace curve, with tests

**Checkpoint A:** every section 2 number, plus 2,673 / 4,073 / +38 and the week 6 = 41% check, passes in `npm test`. Review with you before any UI is built.

### Phase 2: Measure and Diagnose
- [x] T4 App shell: tokens, top bar, as-of picker, question H1, takeaway band
- [x] T4b Design approval: Overview headline and funnel styled with real numbers, at desktop and phone width

**Checkpoint A2:** you approve the look before more screens are built.
- [x] T5 Overview: headline numbers and "Where we lose people"
- [x] T6 Overview: "Are we on pace?" and "What needs attention" (alerts → Create task)
- [x] T7 Campaigns table with "Our call"
- [x] T8 Campaign detail and comparison charts

**Checkpoint B:** changing the date to 1 Mar shows no check-ins and the launch-plan target. Overview and Campaigns agree with the tests.

### Phase 3: Manage and Edit
- [x] T9 Tasks board
- [x] T10 Campaigns and bets inline edit
- [x] T11 Data and rules page: counts, record edits, reset, rule edits

**Checkpoint C:** edit a Paid Social spend day, and Overview and Campaigns change. Reset restores 2,74,000.

### Phase 4: Decide
- [x] T12 Planner: sliders, live projection, scenarios, "Turn changes into tasks"

### Phase 5: Copilot
- [x] T13 Copilot tools layer, with tests
- [x] T14 Copilot route: Gemini loop, system prompt, history
- [x] T15 Copilot UI: panel, full page, Based on, Confirm card
- [x] T16 Copilot eval script for the 9 test questions

**Checkpoint D:** all 9 test questions pass the eval script and a manual run.

### Phase 6: Ship
- [x] T17 Polish pass: design critique, phone width, accessibility, empty and loading states
- [ ] T18 Deploy: Supabase and Vercel, live smoke test
- [ ] T19 README and demo script

**Checkpoint E:** a cold run of the demo path on the live URL.

## Parallelization
After Checkpoint A, T9 to T11 (manage) and T12 (planner) touch separate files and could run in parallel with T5 to T8. T13 needs only T2 and T3. Everything shares `lib/metrics.ts`, so its API must be fixed at Checkpoint A.

## Risks and Mitigations
| Risk | Impact | Mitigation |
|---|---|---|
| Timezone mistakes leak later outcomes into earlier snapshots | High | A single `cutoff()` helper, plus a test that as of 11 Apr has 0 check-ins and as of 12 Apr has only day-1 people |
| Copilot does arithmetic itself (for example sums two tool numbers) | High | Tools return the derived numbers (deltas, ranks, "day 2 only"). The system prompt forbids maths. The eval checks exact numbers |
| Gemini free-tier rate limits during review | Med | Use Flash, cap tool steps, show a clear error and keep the rest of the app working without the copilot |
| Prompt injection via task titles or notes | Med | Tool output is wrapped as data. The copilot cannot write anything except a draft. Confirm is a separate endpoint |
| Supabase free project pauses after inactivity | Med | Note it in the README and wake the project before review |
| `query_readonly` abuse | Med | Use a separate read-only Postgres role, an allow-list of views, `LIMIT 200` and SELECT only. If time is short, skip it (it is optional) |
| Polished-but-generic look | Med | Fix design tokens in T4, then run a critique pass in T17 against the "no slop" rules above |

## Decisions made during build
- Pace uses cumulative **registrations** vs the registration goal, shaped by the 2025 daily curve. The "week 6 checkpoint" is read as 6 weeks before the event (1 Mar 2025), where the data gives **40.3%**; the slides say 41%. Counting weeks from 15 Jan gives 35.5% (registrations) or 31.3% (confirmed), so that reading was rejected. The checkpoint share is computed from data, never typed in. **Confirmed source of the slides' 41%:** as of 1 Mar 2025, 1,145 registrations ÷ the 2,800 launch-plan goal = 41%.
- Overall cost per person = spend ÷ all attendees, walk-ins included (₹134), which matches how the plan prices ₹112. Per-channel cost uses attributed attendees.
- Alerts: before the event, the paid-rebuild rule (cost per confirmed sign-up, ₹150 for 2 weeks = Stop) watches Paid Social and Creators as the leading indicator; from 12 Apr the channel "Our call" rules govern. Pace and targets only use target versions already set by the as-of date.
- Local dev database is shared through globalThis: Next.js loads lib/db separately for pages and API routes, and two PGlite instances on one folder do not see each other's writes.
- Reset restores source data and decision rules; tasks, plans, scenarios and chats are kept as the team's own work.
- Task status changes by a select menu, not drag and drop (accessible, smaller).
- Copilot grounding check: every number in an answer must appear in a tool result in the conversation (or the user's words); otherwise one automatic correction round, then the numbers are flagged in the UI.
- Copilot due dates ("Friday") resolve against the app's as-of date, like overdue tasks.
- query_readonly included (the brief marks it optional) so unseen questions can be answered; guarded by an allow-list plus a READ ONLY transaction.
- Gemini models: gemini-2.5-flash is closed to new keys. Default gemini-3.8-flash, falling back to gemini-3.5-flash-lite when busy (503/504/429), with a 25 s cap per attempt and a 2-minute skip for a busy model. Live eval: 11/11 on two consecutive runs (mostly served by the fallback).
- Supabase TLS: verification stays on; Supabase's CA is supplied via DATABASE_CA_CERT (an attempt to disable verification was rightly blocked).
- Polish (T17): every page checked at 375px; WCAG AA contrast measured and fixed (ink-3, amber, takeaway source line); closed copilot drawer is inert; loading, error and 404 pages; confirmed copilot drafts stay confirmed after reload.
- Funnel "came" = attributed attendees (1,925). The 125 walk-ins are shown separately.

## Open Questions
1. **Palette.** The brief says "configured to the palette above", but section 5 is missing. If your slides have colours, I'll use them. Otherwise I'll use the premium direction under Architecture Decisions, and you'll review it at T4b.
2. **Model rounding.** OK to round show-up to whole % and round totals (this matches 2,673 / 4,073 / +38 exactly)?
3. **Creators.** Creators hit both Stop and Change. I'm giving **Change** precedence, matching the "rebuild" framing. OK?
4. **Accounts.** Do you already have a Supabase project, a Vercel account and a Gemini key, or should T18 include creating them? (You would do the sign-ups yourself.)
5. **Bet metrics** (reply rate, colleges signed, K and seats booked) have no 2025 data. I'll show the bets with "no data yet" and editable manual metric values, so the rules can still fire. OK?
