# ADR 0001: Stage 1 foundation

- **Status:** Accepted (architecture approved by the owner on 2026-12-07, subject to the documented open decisions)
- **Scope:** Stage 1 (auth, database and RLS, design system, test harness)

## Decisions

1. **Next.js 16.5 App Router on Vercel, with Supabase for Auth and Postgres.** There is no ORM: SQL migrations are the source of truth, and the TypeScript types are generated from the schema.
2. **A single exposed schema, `app`.** `public` is not exposed through the API. Every table has RLS enabled and forced. Owner policies use `user_id = (select auth.uid())`.
3. **Least privilege grants.** `anon` has no table privileges. `authenticated` gets `select`, plus `update` only on columns a user may change. One-to-one rows are created by a `security definer` trigger with `search_path = ''`. `app.rls_gaps()` reports any table that breaks these rules, and it is tested.
4. **Money in integer minor units** (`bigint`), with currency exponents from `app.currencies`. Rates and percentages use decimal.js with half-up rounding. Currencies are never mixed without an explicit conversion.
5. **Server actions with Zod** on every write. The browser never supplies `user_id`: it comes from the verified session.
6. **Per-request nonce CSP**, built in `src/proxy.ts`. Because of this, `cacheComponents` stays off: a nonce CSP needs dynamic rendering.
7. **Email links use `token_hash`** and are verified at `/auth/confirm`, so confirmation works on any device.
8. **Allowlist logging.** Only event, route, status, duration and error code are logged. Amounts, notes and emails never are.

## Differences from the Stage 0 proposal

- The money module lives in `src/engine/money`, not in a separate package. A lint rule enforces the same boundary with less tooling.
- TypeScript is on the scaffold's `^5` line.
- `cacheComponents` is off (see decision 6).
- An app-level rate-limit table is deferred. Supabase Auth's built-in rate limits cover Stage 1, because auth is the only write path that is exposed to anonymous users.
- Data export and account deletion move to Stage 6, as in the roadmap.

## Consequences

- Each new table needs RLS, policies and grants in its migration. `00_rls_coverage.test.sql` fails until they exist.
- Each new user-visible string needs Arabic and English keys. A unit test checks that both files have the same keys.
