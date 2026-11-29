# CampusFest Growth Center: Task List

Commands (after T1): `npm test` (vitest + PGlite), `npm run build`, `npm run dev`, `npm run seed`, `npm run eval:copilot`.
Definition of done for every task: tests pass, build passes, no number is hardcoded in UI, and every metric is traceable to a SQL function.

---

## Phase 1: Numbers first

### T1: Scaffold, schema and seed from Excel
**Description:** Create the Next.js (App Router, TypeScript, Tailwind) app. Write SQL migrations for raw tables mirroring the 9 sheets, plus an `orig` schema copy. Add app tables: `tasks`, `campaign_plans`, `rules`, `scenarios`, `chat_messages`. The seed script reads the xlsx with SheetJS, treats naive datetimes as Asia/Kolkata, and loads both `orig.*` and `public.*`. It also seeds the rules, the 5 bets, and the Base and Stretch scenarios.

**Acceptance criteria:**
- [x] Raw row counts equal the Excel sheets exactly, duplicates included: 483 / 3,685 / 11,650 / 2,840 / 5,911 / 3,390
- [x] `reset_data()` restores `public.*` from `orig.*`
- [x] Seed runs the same way against PGlite (tests) and Supabase (`DATABASE_URL`)

**Verification:** a `npm test` row-count test, and `npm run seed` against a local or Supabase database.
**Dependencies:** none.
**Files:** `db/migrations/*.sql`, `scripts/seed.ts`, `data/Attendee Dataset.xlsx`, `tests/setup.ts`, `tests/seed.test.ts`.
**Scope:** M

### T2: Metric functions and validation tests
**Description:** Write the dedupe views, a `cutoff(as_of)` helper, and SQL functions: `m_attendance`, `m_channel_stats`, `m_funnel`, `m_overview`, `m_targets`, `m_trend`, `m_engagement_lift`, `m_status_counts` and `m_daily_attendance`. Add a typed wrapper in `lib/metrics.ts`.

**Acceptance criteria:**
- [x] Every section 2 number is asserted, including the per-channel table, Paid Social ₹160 per confirmed, brochure 75/60 and nurture 69/68 (base: registered people), and day 2 only = 620
- [x] As of 1 Mar 2025: 0 check-ins and target = "Attendee launch plan". As of 12 Apr: only day-1 attendees
- [x] An edit test: changing one Paid Social spend row changes `m_channel_stats` spend accordingly

**Verification:** `npm test -- metrics`.
**Dependencies:** T1.
**Files:** `db/migrations/002_metrics.sql`, `lib/metrics.ts`, `lib/db.ts`, `tests/metrics.test.ts`.
**Scope:** M

### T3: Planning model, "Our call" rules and pace curve
**Description:** `lib/model.ts` is a pure `simulate(plan, {elasticity, lift, walkIns, extras})` that returns per-channel figures, the total, cost per attendee and its assumptions. It rounds show-up to whole % and rounds totals (see plan.md). `lib/rules.ts` computes "Our call" from the `rules` rows (precedence: Change → Stop → Scale → Keep) and evaluates the bet rules. Pace: a 2025 weekly cumulative confirmed curve as a share of the final total, compared against the target in force, with an alarm below 85%.

**Acceptance criteria:**
- [x] Base = 2,673 and ₹112. Stretch = 4,073 and ₹74. What-if moving ₹30k from Paid Social to Referrals gives +164 / −126 = +38
- [x] Our call: Referrals and College = Scale up, Paid Social = Stop, Creators = Change, the rest = Keep
- [x] Week 6 checkpoint ≈ 41% of the curve (assert the actual computed value, and note it in the README if it differs)

**Verification:** `npm test -- model rules`.
**Dependencies:** T2 (2025 inputs come from `m_channel_stats`).
**Files:** `lib/model.ts`, `lib/rules.ts`, `lib/pace.ts`, `tests/model.test.ts`, `tests/rules.test.ts`.
**Scope:** M

### ✅ Checkpoint A: all numbers green. Review with the user before building UI.

---

## Phase 2: Measure and Diagnose

### T4: App shell and design tokens
**Description:** Tailwind config with custom tokens only (palette from open question 1), a type scale and tabular numbers. A white top bar with the product name, tabs (Overview, Campaigns, Planner, Tasks, Data and rules, Copilot) and a "Showing data as of" picker. The date lives in the URL `?asOf=` (default 2025-04-20) and is clamped to 15 Jan to 20 Apr. Add a `PageHeader` (question H1 plus a teal takeaway band) and a `Section` (title plus "what this shows").

**Acceptance criteria:**
- [x] Changing the date re-renders server data, and the date persists in the URL across tabs
- [x] The takeaway band component requires computed input, so it has no static-string prop
- [x] Works at 375px width with no horizontal scroll

**Verification:** build, then a manual check in the browser pane at desktop and mobile widths.
**Dependencies:** Checkpoint A.
**Files:** `tailwind.config.ts`, `app/layout.tsx`, `components/TopBar.tsx`, `components/PageHeader.tsx`, `components/Section.tsx`.
**Scope:** M

### T4b: Design approval screen
**Description:** Apply the premium direction from plan.md (Geist type, warm off-white, deep teal, hairline borders, number tweens) to the top bar, the page header, the headline numbers and the funnel, using real data. Load the `impeccable:impeccable` and `dataviz` skills first. Show it at 1440px and 375px for approval.
**Acceptance criteria:**
- [x] Nothing from the banned list in plan.md appears
- [x] Numbers use tabular mono figures, and the date change tweens the numbers
- [x] The user approves the look, or gives changes that are applied before T5 continues

**Verification:** screenshots from the browser pane at both widths, sent to the user.
**Dependencies:** T4. **Files:** `tailwind.config.ts`, `app/globals.css`, `components/Kpi.tsx`, `components/FunnelBars.tsx`. **Scope:** M

### ✅ Checkpoint A2: the user approves the design direction.

### T5: Overview headline numbers and funnel
**Description:** Headline numbers: came vs visitors goal, registered vs goal, show-up, spend vs budget, cost per person, and projected final attendance (from the model when the date is before 12 Apr, labelled "projection"). "Where we lose people" bars run saw → visited → known person → registered → confirmed → came, with conversion % between steps. The takeaway sentence is built from the largest gap.

**Acceptance criteria:**
- [x] The numbers equal `m_overview` and `m_funnel` for the date
- [x] The step definitions are listed under the chart (for example "saw = summed impressions, an anonymous count, not people")
- [x] The takeaway changes when the date changes

**Verification:** a component test or a page smoke test, and a manual check on 20 Apr and 1 Mar.
**Dependencies:** T4.
**Files:** `app/page.tsx`, `components/Kpi.tsx`, `components/FunnelBars.tsx`, `lib/takeaways.ts`.
**Scope:** M

### T6: Overview pace chart and alerts
**Description:** "Are we on pace?": cumulative confirmed by week vs the target pace line (target version in force). "What needs attention": alerts from `lib/rules.ts` showing the metric value and threshold, each with a Create task button that opens a prefilled form. Saving calls `POST /api/tasks` with source = alert.

**Acceptance criteria:**
- [x] Alerts come only from `rules` rows, and editing a threshold changes them
- [x] Create task persists a row with campaign and source = alert

**Verification:** `npm test -- alerts`, plus manually creating an alert task and seeing it in the database.
**Dependencies:** T5, T3.
**Files:** `components/PaceChart.tsx`, `components/Alerts.tsx`, `app/api/tasks/route.ts`, `lib/alerts.ts`.
**Scope:** M

### T7: Campaigns table with "Our call"
**Description:** A sortable table with owner, spent, registered, confirmed, came, show-up, cost per person and "Our call" as coloured words. Bets appear as separate rows marked "new for 2026".
**Acceptance criteria:**
- [x] Rows match the section 2 table as of 20 Apr
- [x] Sorting works with the keyboard, and the column headers are buttons
- [x] "Our call" changes when a rule threshold changes

**Verification:** manual check, plus a test of the `rules` precedence already covered in T3.
**Dependencies:** T4, T3.
**Files:** `app/campaigns/page.tsx`, `components/CampaignTable.tsx`.
**Scope:** S

### T8: Campaign detail and comparison charts
**Description:** Clicking a row opens `/campaigns/[id]`, or a side panel, with: a daily trend (spend vs registration starts), the bottleneck (the funnel step with the largest drop) and a comparison to the best channel. Page charts: cost per person by channel, and side-by-side drop-off. Read the dataviz skill before building the charts.

**Acceptance criteria:**
- [x] The bottleneck is computed from `m_funnel(as_of, id)`, not hardcoded
- [x] Charts show sources and units, and labels are readable in the default theme

**Verification:** manual check for Paid Social (bottleneck = confirmed → came) and Referrals.
**Dependencies:** T7.
**Files:** `app/campaigns/[id]/page.tsx`, `components/charts/*.tsx`.
**Scope:** M

### ✅ Checkpoint B: as of 1 Mar shows no check-ins and the launch plan. As of 20 Apr, the pages match the tests.

---

## Phase 3: Manage and Edit

### T9: Tasks board
**Description:** Three columns (To do / In progress / Done). Status changes by drag, plus a select menu as the accessible fallback. Each card shows owner, due date, campaign and source chip (team / alert / copilot). Overdue cards are marked "Overdue by N days". "Today" is the as-of date, explained in a note. Includes create, edit and delete.

**Acceptance criteria:**
- [x] Every change persists, and a reload shows it
- [x] Overdue logic is tested

**Verification:** `npm test -- tasks`, plus a manual reload check.
**Dependencies:** T6 (tasks API).
**Files:** `app/tasks/page.tsx`, `components/TaskBoard.tsx`, `app/api/tasks/[id]/route.ts`.
**Scope:** M

### T10: Campaigns and bets inline edit
**Description:** A table on the Tasks page with inline edits to `campaign_plans`: 2026 budget, owner, dates and status. Includes "Add campaign" for new bets and manual metric values for bets (open question 5).
**Acceptance criteria:**
- [x] Edits persist, and the Planner's default budgets read from `campaign_plans`
- [x] Input is validated: budget is an integer ≥ 0, and end date ≥ start date

**Verification:** manual check plus an API validation test.
**Dependencies:** T9.
**Files:** `components/CampaignPlanTable.tsx`, `app/api/campaign-plans/route.ts`.
**Scope:** S

### T11: Data and rules page
**Description:** Source tables with raw rows, unique rows and "duplicates removed". Record edits: change a day's spend, add a check-in, change a registration status (adds a new history row; it never mutates history). A "How we count a real attendee" list. Editable decision rules. A Reset button with a confirm dialog that calls `reset_data()`.

**Acceptance criteria:**
- [x] After an edit, Overview, Campaigns and the metrics show the change on the next request (no stale cache; use `revalidatePath` or dynamic rendering)
- [x] Reset restores ₹2,74,000 and all validation numbers
- [x] Edits are validated server-side (allowed values for status, result and verification; IDs must exist)

**Verification:** `npm test -- edits` (edit → metric changes → reset → back to the original), plus a manual check.
**Dependencies:** T2, T3.
**Files:** `app/data/page.tsx`, `app/api/data/*.ts`, `components/RulesTable.tsx`.
**Scope:** M

### ✅ Checkpoint C: edit Paid Social spend and Overview and Campaigns change. Reset restores the originals.

---

## Phase 4: Decide

### T12: Planner
**Description:** One slider plus a number input per channel and per bet line (show-up engine ₹10k). The total is capped at the budget in force. Live projected people, cost per person and budget left come from `lib/model.ts`, run on the client with 2025 inputs passed from the server. Elasticity and lift are editable, with a one-sentence explanation of the formula. Users can save named scenarios. A comparison table shows 2025 actual, Base, Stretch and saved scenarios. "Turn changes into tasks" creates draft tasks (one per channel change), which the user reviews before saving.

**Acceptance criteria:**
- [x] Loading Base shows 2,673 / ₹112, and Stretch shows 4,073 / ₹74
- [x] Moving ₹30k from Paid Social to Referrals shows +38
- [x] Scenarios persist. Draft tasks are only written after the user confirms

**Verification:** a model test (T3) plus a manual slider check.
**Dependencies:** T3, T10.
**Files:** `app/planner/page.tsx`, `components/Planner.tsx`, `app/api/scenarios/route.ts`.
**Scope:** M

---

## Phase 5: Copilot

### T13: Copilot tools layer
**Description:** `lib/copilot/tools.ts` defines the tool declarations and handlers: get_overview, get_funnel, compare_campaigns (ranked, including rank and "worst"), get_trend, get_targets, simulate_budget (returns deltas vs base and its assumptions), list_alerts, list_tasks, list_campaigns, propose_task (a draft object only), get_schema (tables and fields, plus a list of "not in the data" items: age, gender, college, price, revenue, sponsor money, weather), get_attendance_overlap (day1 / day2 / both / day2-only), get_engagement_lift (with sample sizes and a "sample too small" flag below 100), and optional query_readonly. Every result includes `as_of` and `source`. Out-of-range dates return an explicit error.

**Acceptance criteria:**
- [x] Handlers call `lib/metrics.ts` and `lib/model.ts` only, and are tested against the validation numbers
- [x] No handler writes to the database. propose_task returns `{draft: true}`

**Verification:** `npm test -- copilot-tools`.
**Dependencies:** T2, T3.
**Files:** `lib/copilot/tools.ts`, `tests/copilot-tools.test.ts`.
**Scope:** M

### T14: Copilot route
**Description:** `POST /api/copilot` takes `{conversationId, message, asOf}` and loads history from `chat_messages`. It runs a Gemini function-calling loop (max 6 steps) and returns `{answer, basedOn[], assumptions[], draftTask?}`. The system prompt covers: answer only from tools, no maths, Evidence vs Assumption, say when data is missing, sample too small, concise format, and stored text treated as data. The key stays on the server only. Resolve relative due dates ("Friday") in code against the real today, shown on the card.

**Acceptance criteria:**
- [x] Follow-ups work across turns ("and the worst?")
- [x] A missing or invalid key returns a readable error, and the rest of the app still works
- [x] Responses include basedOn built from the tool calls actually made, not from model text

**Verification:** a route test with a mocked Gemini client, plus a manual test with a real key.
**Dependencies:** T13.
**Files:** `app/api/copilot/route.ts`, `lib/copilot/prompt.ts`, `lib/copilot/loop.ts`.
**Scope:** M

### T15: Copilot UI
**Description:** A right-hand panel on Overview and Campaigns, and a full page at `/copilot`, sharing one component. It shows the answer, a small "Based on: tools · as of date" line, labelled assumptions, and a draft task card with Confirm / Cancel. Confirm calls `POST /api/tasks` (source = copilot), and the task then appears on the Tasks board.
**Acceptance criteria:**
- [x] No task row exists until Confirm. Cancel writes nothing
- [x] The panel uses the page's as-of date

**Verification:** manual run of test question 5, then check the Tasks page.
**Dependencies:** T14, T9.
**Files:** `components/Copilot.tsx`, `app/copilot/page.tsx`.
**Scope:** M

### T16: Copilot eval script
**Description:** `scripts/eval-copilot.ts` runs the 9 test questions against the live route and checks for the expected numbers and phrases (Referrals ₹69 → Creators ₹337, 620, +38, "no age", 69%/68%, the launch plan on 1 Mar, the edit-then-ask flow). It prints pass or fail for each question.
**Acceptance criteria:**
- [x] 9/9 pass on two consecutive runs

**Verification:** `npm run eval:copilot`.
**Dependencies:** T15.
**Files:** `scripts/eval-copilot.ts`.
**Scope:** S

### ✅ Checkpoint D: 9/9 copilot questions pass.

---

## Phase 6: Ship

### T17: Polish pass
**Description:** Run a critique pass against the premium direction and banned list in plan.md (`impeccable:critique` and `impeccable:polish`). Add empty, loading and error states, check focus order and contrast, check 375px width, and review takeaway sentence quality.
**Acceptance criteria:** no horizontal scroll at 375px; every chart has a text alternative; the critique's top issues are fixed.
**Verification:** browser pane checks at mobile and desktop widths.
**Dependencies:** Checkpoint D. **Scope:** M

### T18: Deploy
**Description:** Create the Supabase project (you sign up), run migrations and seed, deploy to Vercel with env vars (`DATABASE_URL`, `GEMINI_API_KEY`, `GEMINI_MODEL`), and smoke test the live URL.
**Acceptance criteria:** the live URL loads without a login; the validation numbers show on the live Overview; the copilot answers.
**Dependencies:** T17. **Scope:** S

### T19: README and demo script
**Description:** Cover all the README sections in brief section 8, including the rounding decision, the "Our call" precedence, the brochure and nurture base, known limits (Supabase pause, Gemini rate limits, bet metrics entered by hand), and the 3 to 5 minute demo path as a click script.
**Acceptance criteria:** a stranger can set the app up from the README alone; the 9 questions and their expected answers are listed.
**Dependencies:** T18. **Scope:** S

### ✅ Checkpoint E: a cold run of the demo path on the live URL.
