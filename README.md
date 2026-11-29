# CampusFest Growth Center

A command center for the CampusFest marketing team: funnel analytics, campaign diagnosis, a 2026 budget planner, task tracking and (in progress) a copilot grounded in the data. Built for the RISA Labs APM Growth assignment, Challenge A.

> This README covers setup and deployment. The full write-up (metric definitions, planning model, copilot, test questions, limitations) is added at the end of the build. The build plan and progress live in [`tasks/plan.md`](tasks/plan.md) and [`tasks/todo.md`](tasks/todo.md).

## Run it locally (no accounts needed)

Requires Node.js 20 or newer.

```bash
npm install
npm run seed      # loads data/Attendee Dataset.xlsx into a local database in .pglite/
npm test          # 108 tests: every validation number, the planning model, edits, and the copilot's tools and guards
npm run dev       # http://localhost:3000
```

With no `DATABASE_URL`, the app uses PGlite (Postgres compiled to WebAssembly) stored in `.pglite/`. Delete that folder and run `npm run seed` to start fresh.

## Deploy (Supabase + Vercel, free tiers)

Step-by-step guide, including a prompt you can give an AI assistant: [`DEPLOY.md`](DEPLOY.md). In short: seed Supabase once with `DATABASE_URL` and `DATABASE_CA_CERT` set, then import the repo into Vercel with the variables from `.env.example`.

Re-running `npm run seed` replaces the source data with the original workbook. `npm run migrate` applies database changes without touching data.

## Copilot

Needs a free Google AI Studio key. Create `.env.local` in this folder with:

```
GEMINI_API_KEY=your-key
GEMINI_MODEL=gemini-3.8-flash
```

Restart `npm run dev`, then check it against the brief's 9 test questions:

```bash
npm run eval:copilot                                   # local
EVAL_URL=https://your-app.vercel.app npm run eval:copilot   # deployed
```

How it stays honest: Gemini only chooses tools (16 read-only functions over the database, see `lib/copilot/tools.ts`); all maths runs in SQL or TypeScript. Every number in an answer is checked against tool results, and unmatched numbers are sent back once for correction, then flagged in the UI. Tasks are only drafted; the Confirm button is the only thing that saves one. Ad-hoc questions go through `query_readonly`, which is limited to deduplicated views and runs in a READ ONLY transaction with a 3-second timeout.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm test` | Validation and behaviour tests (in-memory Postgres, no network) |
| `npm run seed` | Create tables, load the Excel file, snapshot it for "Reset to original data" |
| `npm run migrate` | Apply `db/migrations/*.sql` (safe to re-run) |
| `npm run build` | Production build |
| `npm run eval:copilot` | Ask the live copilot the 9 test questions and check the answers |
