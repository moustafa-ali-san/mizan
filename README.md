# MIZAN

A private, bilingual (Arabic first, RTL) personal finance workspace. Every figure comes from the user's own records and documented formulas. There is no AI and no bank connection, and nothing is sold.

The product contract lives in [`docs/product/`](docs/product) and [`CLAUDE.md`](CLAUDE.md). Work is gated by stage. This repository currently contains **Stage 1: the foundation**, **Stage 2: the shared financial core and dashboard** and **Stage 3: debt management and expense audit**.

## What Stage 1 delivers

- **Accounts:** sign up with email confirmation, sign in, forgot and reset password, change password (the current password is checked again), sign out, and sign out of all devices.
- **Workspace setup:** onboarding (language, main currency, timezone, financial month start day), plus profile and preferences settings with theme and number style.
- **Database:** Postgres schema `app` with Row Level Security enabled and forced on every table. Column-level grants stop mass assignment, rows are created by a trigger, and an activity log records actions without payloads.
- **Design system:** Tailwind 4 tokens with light and dark themes, logical (RTL-safe) layout, accessible form controls and IBM Plex Sans Arabic.
- **Money engine** (`src/engine/money`): exact integer minor units, half-up conversion with decimal.js, and lossless allocation. It is pure TypeScript, and lint stops it from importing UI or database code.
- **Security:** a per-request nonce Content Security Policy, strict headers, safe redirects, and an allowlist logger (no amounts or emails in logs). A build check stops secrets reaching the browser bundle.

## What Stage 2 delivers

- **Accounts:** cash, bank, wallet, savings, card and other, with an opening balance that is never counted as income. Archive and restore.
- **Transactions:** income, expenses and refunds, each actual or planned, with categories, notes, filters, pagination, confirm-planned and archive. Egyptian pounds only for now.
- **Transfers** between your own accounts, stored as two linked legs that the database keeps consistent. They never count as income or spending.
- **Categories:** a bilingual starter set copied to each user, which they can rename, extend and archive.
- **Dashboard:** cash received, cash paid (after refunds) and net cash flow for the current financial month or any period, spending and income by category, account balances, and planned items kept apart. Every figure links to the transactions behind it.
- **CSV export** of the filtered transaction list, safe to open in Excel (UTF-8, formula-injection guarded).

Formulas and decisions: [`docs/adr/0002-stage-2-financial-core.md`](docs/adr/0002-stage-2-financial-core.md).

## What Stage 3 delivers

- **Debts:** loans, cards, instalment plans and personal debts with their exact terms (how interest is stated, promotional rates, minimum payment rule, due day, fees). Terms MIZAN cannot calculate (daily, variable, balloon, unknown) are saved and shown but left out of plans, with the reason. A card debt can follow a credit card account's balance.
- **Payments:** recorded once, as an expense in "Debt payments" linked to the debt, with the balance taken from your statement. A card that follows an account is paid with a transfer instead.
- **Payoff strategies:** Snowball, Avalanche and Hybrid compared side by side for a monthly amount, with full month-by-month schedules, warnings (budget below minimums, growing balance, promotional rate ending), CSV export, and saved plans that re-run from their stored inputs and formula version.
- **Dashboard:** total owed with its balance date, and the minimum payments falling due in the period.
- **Payee** on every income and expense.
- **CSV import:** any bank or wallet CSV (UTF-8 or Windows Arabic), column mapping, a server-checked preview with likely duplicates, import, undo, and saved mappings.
- **Expense audit:** repeated charges, possible duplicates, bank fees and categories up on your own three-month average; accept with a target, snooze or dismiss; spending by month for six months; and a 30-day reduction plan measured from recorded actuals.

Formulas and decisions: [`docs/adr/0003-stage-3-expenses-debt.md`](docs/adr/0003-stage-3-expenses-debt.md).

## Stack

Next.js 16.5 (App Router, `src/proxy.ts`) · React 19 · TypeScript strict · Supabase (Auth, Postgres 17, RLS, SQL migrations, pgTAP) · Tailwind CSS 4 · next-intl · Zod 4 · decimal.js · Vitest + fast-check · Playwright + axe.

## Run it locally

Needs Node 22.12+, pnpm 10 and Docker.

```bash
pnpm install
pnpm db:start                 # local Supabase: Postgres, Auth, Mailpit (http://127.0.0.1:54324)
cp .env.example .env.local    # then paste the publishable and secret keys printed by db:start
pnpm dev                      # http://localhost:3000
```

Sign-up emails arrive in the local Mailpit inbox.

## Tests

| Command | What it proves |
| --- | --- |
| `pnpm lint` / `pnpm typecheck` | Code rules, engine import boundary, strict types |
| `pnpm test` | Unit and property tests: money, cash-flow, debt and audit engines, schemas, periods, CSV, logger, redirects, CSP, translations |
| `pnpm check:debt-reference` | Every debt fixture recomputed by an independent Python `decimal` implementation matches the stored expected results |
| `pnpm test:db` | pgTAP: RLS coverage on every table, cross-user isolation, grants and constraints |
| `pnpm test:integration` | Isolation through the real public API, as a browser would call it |
| `pnpm build && pnpm check:bundle` | Production build, and no secret-like strings in browser files |
| `pnpm test:e2e` | Full journeys in Chromium (desktop and phone), RTL, security headers, axe WCAG 2.1 AA |
| `pnpm verify` | All of the above, in order |

For E2E, either run `pnpm exec playwright install chromium`, or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to a local Chrome.

## Layout

```
supabase/migrations/   SQL migrations (schema, RLS, grants, triggers, self-check)
supabase/tests/        pgTAP database security tests
supabase/templates/    Bilingual auth emails
src/app/[locale]/      Pages (public, auth, app)
src/features/          Auth, settings and ledger: schemas, server actions, queries, forms
src/engine/            Pure calculation code (no framework imports)
src/lib/               Supabase clients, auth guard, security helpers, logger
src/components/        Design-system components and app shell
messages/              Arabic and English strings
tests/                 Unit, integration and E2E tests
docs/                  Product contract and architecture decisions
```

## Deployment

Nothing is deployed. Hosted Supabase and Vercel projects are created only after explicit approval (see `docs/adr/0001-stage-1-foundation.md`).
