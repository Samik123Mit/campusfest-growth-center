# Deploying CampusFest Growth Center

This file is written for the person deploying **and** for an AI coding assistant helping them. The section "Prompt for an AI assistant" can be pasted as-is.

## What you need

- Node.js 20 or newer, and git.
- Free accounts: GitHub, Supabase, Vercel, Google AI Studio. Sign up and sign in yourself; never give passwords to an assistant.
- A Gemini API key from Google AI Studio. Never put it in a file that gets committed, and never paste it into a chat.

## Prompt for an AI assistant

```text
You are helping me deploy a finished Next.js app called CampusFest Growth Center. It is a hiring
assignment that reviewers will open live, so correctness matters more than speed.

The project is the folder I unzipped (it contains package.json, README.md, DEPLOY.md, tasks/plan.md).
Read README.md, DEPLOY.md and tasks/plan.md first. Do not change application code unless a step below
fails, and if it does, explain the failure and your proposed fix before changing anything.

Stack: Next.js 16 (App Router) + TypeScript + Tailwind 4, Postgres (Supabase in production; PGlite
locally when DATABASE_URL is empty), Gemini via @google/genai on server routes only. Tests use vitest
with an in-memory Postgres and need no network.

Rules:
- Never commit or print secrets (.env.local, DATABASE_URL with password, DATABASE_CA_CERT, GEMINI_API_KEY).
  .gitignore already excludes .env* except .env.example. Check `git status` before every commit.
- Never disable TLS certificate verification (no rejectUnauthorized: false, no sslmode=no-verify).
  The app supports Supabase's CA certificate through DATABASE_CA_CERT; use that.
- I do all sign-ups, sign-ins, and any step that needs a password, payment or verification code.
  Ask me to do those and wait.
- Ask me before pushing to GitHub, creating a Vercel project, or anything else that publishes.

Steps:
1. Local check: `npm install`, then `npm test` (expect 108 passing tests), then `npm run build`.
   If tests fail, stop and show me the failures.
2. Ask me to put my Gemini key in a new file .env.local (I will type it myself):
     GEMINI_API_KEY=...
     GEMINI_MODEL=gemini-3.8-flash
     GEMINI_FALLBACK_MODEL=gemini-3.5-flash-lite
   Then `npm run seed` and `npm run dev`, and `npm run eval:copilot` in a second terminal.
   Expect 11/11. If Gemini returns 503/429 (busy or rate-limited), wait a minute and rerun;
   that is Google's capacity, not a bug.
3. GitHub: `git init`, commit everything (check no secrets are staged), and ask me to create an empty
   repo and give you its URL; then push.
4. Supabase: ask me to create a project (region close to India, e.g. Mumbai ap-south-1) and give you:
   a) the Transaction pooler connection string (port 6543) with the password filled in,
   b) the CA certificate downloaded from Project Settings → Database → SSL Configuration.
   Have me save both into .env.local as DATABASE_URL and DATABASE_CA_CERT (I type them in).
   Then run `npm run seed` against Supabase. It creates the tables, loads data/Attendee Dataset.xlsx and
   snapshots it for the app's "Reset to original data" button. It should print row counts:
   event 1, targets 2, campaigns 7, daily_marketing 483, people 3685, interactions 11650,
   registrations 2840, registration_history 5911, checkins 3390.
   If you see "self-signed certificate in certificate chain", DATABASE_CA_CERT is missing or incomplete.
5. Vercel: ask me to import the GitHub repo (framework: Next.js, root directory: the repo root, default
   build settings). Environment variables for Production: DATABASE_URL, DATABASE_CA_CERT,
   GEMINI_API_KEY, GEMINI_MODEL, GEMINI_FALLBACK_MODEL. Set the Functions region close to the Supabase
   region (e.g. bom1 for Mumbai). Deploy.
6. Verify the live URL (no login needed):
   - Overview shows 2,050 people who came (goal 2,200), registrations 2,840, budget spent ₹2,74,000.
   - Changing the date picker to 1 Mar 2025 shows 0 attendees and the launch plan.
   - Campaigns: Student Referrals ₹69 per person, Creator Partners ₹337, Paid Social "Stop".
   - Planner: Base scenario shows 2,673 people at ₹112.
   - Data and rules: "Reset to original data" works.
   - Run `EVAL_URL=<live url> npm run eval:copilot` from the project folder (on Windows PowerShell:
     `$env:EVAL_URL="<live url>"; npm run eval:copilot`). Expect 11/11.
7. Report back: the live URL, test and eval results, and anything you changed and why.
```

## Doing it by hand

1. `npm install`, `npm test`, `npm run build`.
2. Push the folder to a new GitHub repo.
3. Supabase: new project → copy the Transaction pooler URI (port 6543) and download the CA certificate.
   Put both in `.env.local` (`DATABASE_URL`, `DATABASE_CA_CERT`) and run `npm run seed` once.
4. Vercel: import the repo, add the environment variables listed in `.env.example`, deploy.
5. Open the URL and run `EVAL_URL=<url> npm run eval:copilot`.

## Things to know

- Free Supabase projects pause after a week without traffic. Open the dashboard and restore it before a
  review; the app shows a plain "could not load its data" page with a retry button while it is paused.
- The Gemini free tier is rate-limited. If many people use the copilot at once, it says so and the rest
  of the app keeps working.
- `npm run seed` replaces the source data with the original workbook. Tasks, scenarios and chats are kept.
