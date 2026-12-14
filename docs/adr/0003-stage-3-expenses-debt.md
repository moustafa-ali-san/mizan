# ADR 0003: Stage 3 debt management and expense audit

- **Status:** Proposed. Implements the Stage 3 plan approved by the owner on 2026-12-14 ("Approve as one single stage": D3-0 overridden, D3-1 to D3-6 as recommended).
- **Scope:** debts, debt payments, payoff strategies and saved plans, dashboard debt summary, transaction payee, CSV import, expense audit findings and decisions, 30-day reduction plans.

## Owner decisions applied

| ID | Decision | Where it is enforced |
| --- | --- | --- |
| D3-0 | One stage, one PR, one acceptance report (owner override of the proposed 3A/3B split) | This branch |
| D3-1 | Supported: APR charged monthly, stated monthly rate, effective annual rate, flat-rate instalments, 0%. Unsupported and never guessed: daily, average daily balance, variable, balloon, unknown | `SUPPORTED_RATE_TYPES` / `UNSUPPORTED_RATE_TYPES` in `src/engine/debt`; the debt is saved, badged "Not in plans", and every plan lists it as excluded with the reason |
| D3-2 | Hybrid: clear debts at or under a threshold (default EGP 5,000, editable) smallest first, then avalanche | `targetOrder()` |
| D3-3 | A payment is an expense in the new "Debt payments" category, linked to the debt, counted once. A debt linked to a card account takes that account's balance | `app.record_debt_payment()`; `check_transaction_debt` trigger; `getDebts()` uses `max(0, −account balance)` for linked debts |
| D3-4 | Generic CSV with mapping; UTF-8 or Windows-1256; dmy/ymd/mdy; Arabic or Western digits; 2 MB and 5,000 rows; no bank templates | `src/engine/audit/csv-import.ts`; `prepareImport()` in `src/features/audit/actions.ts` |
| D3-5 | Four opportunity kinds measured against the user's own history only | `src/engine/audit/detectors.ts`, `run.ts` |
| D3-6 | Every debt fixture checked against an independent Python `decimal` implementation | `scripts/debt-reference/reference.py`, `pnpm check:debt-reference` (also in CI) |

## Debt formulas (`debt-1.0.0`)

- **Monthly rate** (10 decimal places, half up): APR → APR ÷ 12; monthly → as stated; EAR → (1 + EAR)^(1/12) − 1; 0% → 0. A promotional rate replaces the base rate for due dates on or before its end date.
- **Interest** each month = round_half_up(balance × monthly rate) to the piastre, once a month.
- **Timing:** one payment a month on the due day, after that month's interest and fees. A due day past the month's end uses its last day. Month 1 is the first due date after the balance date.
- **Minimum:** fixed amount; or percent of (balance + interest + fees) with a floor; capped at what is owed. A minimum the user marked as their own estimate is flagged.
- **Flat-rate plans:** total interest = principal × rate × term ÷ 12, spread evenly per instalment; the last instalment absorbs rounding. They are paid on schedule and never receive extra payments. Their comparable cost is the IRR (bisection, 200 steps) shown as an effective annual rate. Remaining principal = principal − (instalment principal × instalments paid).
- **Allocation:** minimums first; anything left of the monthly amount goes to the strategy's first target, and what a paid-off target no longer needs rolls to the next one in the same month. Snowball orders by balance, Avalanche by effective annual rate, Hybrid as D3-2. Ties: lower-cased name, then name, then id, by code point.
- **Stops and warnings:** a monthly amount below the month's minimums stops with the shortfall and produces no schedule. A payment below interest + fees is flagged as a growing balance. 600 months is the limit. Other warnings: promotional rate ends, assumed minimum, unsupported terms, insufficient information (listing what is missing), other currency, unused money, flat plan gets no extra.
- **Minimums due on the dashboard:** the same rules with no budget and no extra payments, summed for due dates inside the selected period.

All amounts are integer minor units (`bigint`); rates use decimal.js with 40 significant digits.

## Payments and balances

`app.record_debt_payment()` (security invoker, so RLS applies) inserts one actual expense in the user's "Debt payments" category with `debt_id` and the debt's name as payee, then moves the debt snapshot: for a flat plan one instalment fewer; otherwise the balance becomes the figure the user copies from their statement and the balance date becomes the payment date. The new balance is required: MIZAN does not guess the interest accrued between statement dates. A payment dated before the balance date is recorded but does not move the snapshot. A debt linked to a card account refuses this function (23514); the UI sends the user to a transfer into the card account, because purchases on the card are already expenses.

## Saved plans

`app.debt_plans` stores the exact engine input (`input_snapshot`, bigint as decimal strings), the formula version and a summary. A saved plan's page re-runs the snapshot, never today's debts, and says whether the result matches what was saved and which formula version produced it. The schedule CSV states the estimate notice and the formula version on its first line.

## CSV import

The browser reads the file only to list its columns. The text is sent to the server for the preview and again for the import, and both parse it from scratch (RFC 4180, BOM, `,`/`;`/tab). Rows with errors (unreadable date or amount, zero, both columns filled, too few columns, future date) are never imported. Categories match by exact name (ignoring case and spacing) and otherwise fall back to "Other spending" / "Other income". A row is a likely duplicate when an unarchived income or expense in the same account has the same date, direction and amount; it is skipped unless the user ticks it. All rows go in one insert statement. Undo (`app.undo_import()`) archives the batch's rows and marks the batch; nothing is deleted. The file itself is not stored. Server action bodies are limited to 3 MB.

## Expense audit (`audit-1.0.0`)

Inputs: the user's actual, unarchived income, expenses and refunds in the main currency, from the start of the oldest of the last six complete financial months to today.

- **Repeated charge:** same payee (normalised: case, Arabic letter variants, diacritics, digits and punctuation removed) and category; at least 3 charges 7 ± 2 days apart (weekly), 30 ± 4 (monthly) or 2 charges 365 ± 10 (yearly); every amount within 10% of the median. 4 or more charges is a "clear pattern". Monthly cost = median × 365.25 ÷ (12 × median gap).
- **Possible duplicate:** same account, kind and amount, at most one day apart, same payee (or, with no payee, the same category).
- **Bank fees:** charges in the "Bank fees" category over the last three complete months; monthly cost = total ÷ 3.
- **Category up:** the last complete month against the mean of the three before it, flagged when more than 25% and at least EGP 200 higher. Spending is expenses minus refunds (D2-2).
- **Decisions:** accept with a monthly target lower than the current monthly amount, snooze 30 days, or dismiss; any can be reviewed again. The browser only names the finding; the server finds it again and takes the baseline from its own calculation. Estimated saving = (baseline − target) per month, × 12 per year, labelled as an estimate.
- **30-day plan:** from the accepted targets; progress for each item is the spending recorded in its scope (payee and category for a repeated charge, the category otherwise) from the start date, compared with the target. It is labelled as an estimate because unrecorded spending is not included.

## Security

New tables `debts`, `debt_plans`, `import_batches`, `import_mappings`, `audit_findings`, `reduction_plans`, `reduction_plan_items`: RLS enabled and forced, owner-only policies, column grants, no delete grant. Composite foreign keys `(id, user_id)` (and currency where money is involved) stop any row pointing at another user's account, debt, batch, category, plan or finding. Plan items are unique per owner. Debts, saved plans, imports and reduction plans write actions (no amounts) to the activity log. Verified by pgTAP (`supabase/tests/database/03_expenses_debt.test.sql`) and through the public API (`tests/integration/expenses-debt-api.test.ts`).

## Known limits

- Unsupported rate conventions are excluded, not approximated. Variable rates and daily interest need a later stage.
- A debt's balance moves only when a payment is recorded or the user edits it; interest accrued between statements is not estimated.
- Duplicate detection on import compares date, direction and amount only; same-day identical purchases are flagged and need a tick to import.
- No bank-specific CSV templates (D3-4); saved mappings cover repeat imports.
- Multi-currency debts and imports wait for Stage 4 (EGP only, D2-3).
