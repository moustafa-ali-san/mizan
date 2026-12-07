# ADR 0002: Stage 2 shared financial core and dashboard

- **Status:** Proposed. Implements the Stage 2 plan approved by the owner on 2026-12-07 ("Approve, keep EGP only for now").
- **Scope:** accounts, categories, transactions, transfers, cash-basis aggregation, dashboard, transaction list and CSV export.

## Owner decisions applied

| ID | Decision | Where it is enforced |
| --- | --- | --- |
| D2-1 | 19 bilingual starter categories (12 expense, 7 income), copied to each user in their language; users can rename, add and archive | `app.system_categories`, `app.seed_user_categories()`, signup trigger and one-off backfill |
| D2-2 | Refunds reduce cash paid and are shown on their own line | `summarizeCashFlow`: `paid = paidGross − refunds`; dashboard "After X in refunds" |
| D2-3 | EGP only until Stage 4, including the main-currency setting; the data model stays currency-aware | `app.currencies.is_active` (only EGP), trigger `app.require_active_currency()` on preferences and accounts (23514) |
| D2-4 | An opening balance is not income | Stored on the account (`opening_balance_minor`); only enters balances, never cash flow |
| D2-5 | CSV export of transactions | `GET /[locale]/app/transactions/export`, same filters as the list |
| D2-6 | Default dashboard period is the current financial month | `resolvePeriod()` with the user's month start day (1–28) |

## Data model

- `financial_accounts`, `categories`, `transfers`, `transactions`, all with RLS enabled and forced, owner-only policies, column-level grants, and **no delete** (archive instead, so history is never lost).
- Every transaction has a positive `amount_minor` and a `kind`: `income`, `expense`, `refund`, `transfer_out`, `transfer_in`. Direction comes from the kind, never from the sign.
- `status` is `actual` or `planned`. Planned items never enter totals until confirmed. An actual item cannot be dated after today in the user's timezone.
- Composite foreign keys `(account_id, user_id, currency)` and `(category_id, user_id)` make it impossible to point at another user's rows or to book an amount in a currency the account does not hold.
- The category's kind must match the transaction (income categories for income; expense categories for expenses and refunds).

## Transfers

A transfer is a `transfers` row plus exactly two legs (`transfer_out`, `transfer_in`) created by `app.create_transfer()` in one statement. A deferred constraint trigger checks at commit that the legs are on two different accounts of the same user, on the same date, status and archive state, and that a same-currency transfer has equal amounts. Editing one leg alone fails at commit. Exchange transfers (different currencies, with a rate and its source) are modelled but cannot be created while D2-3 holds. Transfers are never income or spending.

## Calculation

`src/engine/cashflow` (pure TypeScript, formula version `cashflow-1.0.0`):

- **Cash received** = sum of actual `income` in the period.
- **Cash paid** = sum of actual `expense` − sum of actual `refund`.
- **Net cash flow** = received − paid.
- **Category share** = category amount ÷ sum of the categories with a positive amount, as a 4-decimal string. A category whose refunds exceed its spending shows no share.
- **Account balance** = opening balance + actual inflows (`income`, `refund`, `transfer_in`) − actual outflows, archived items excluded. The database view `app.v_account_balances` (security invoker) computes the same figure, and tests check both.
- Each currency is summarised separately; nothing is ever added across currencies.

## Consequences and limits

- Dashboard figures are computed per request from the period's entries. That is fine at personal scale; Stage 6 may add summaries if needed.
- The CSV export is capped at 20,000 rows per download.
- Recurring planned items (schedules) are not in Stage 2.
