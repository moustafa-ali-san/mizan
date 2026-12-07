# 04 — Financial Domain Model and Cash-Basis Rules

## Cash-Basis Policy
MIZAN's default reporting basis is cash basis:
- Income is recognized when received.
- Expenses are recognized when paid.
- Planned and forecast values are not actual cash movements.
- A debt balance is a liability snapshot, not itself an expense.
- A transfer between accounts owned by the same user is neither income nor expense.

## Core Record Types
1. **Financial Account:** a user-defined wallet, bank account, cash account, or tracking bucket. MVP does not connect to the institution.
2. **Transaction:** a dated cash movement with amount, currency, direction, category, account, status, and optional counter-account.
3. **Income Source:** descriptive origin of income; actual receipts are transactions linked to it.
4. **Expense Category:** classification of paid spending.
5. **Debt Account:** creditor label, balance snapshot, interest terms, minimum payment, due date, and payment history.
6. **Savings Goal:** target and progress ledger. Goal contributions are represented as internal allocations/transfers when money is moved between tracked accounts.
7. **Plan/Scenario:** estimates that must never be added to actual financial totals.
8. **Benchmark/Evidence:** user-entered external evidence with source and date.

## Amount and Currency Rules
- Store currency code (ISO 4217 where applicable) on every monetary record.
- Do not add unlike currencies.
- Record conversions as explicit transactions or conversion records with rate, source, timestamp, and fees.
- Use minor-unit integers for persisted posted amounts when suitable; retain currency exponent metadata.
- Use safe decimal arithmetic for interest and rates.

## Actual, Planned, and Forecast States
Every relevant record or metric must carry a state such as `actual`, `planned`, `forecast`, `scenario`, or `estimate`. UI labels and exports must preserve this distinction.

## Debt and Expense Classification
A debt payment may contain principal, interest, and fees. The debt schedule must allocate these components. Cash paid is counted once in cash outflow. For analytical category reporting, show principal reduction separately from interest/fees where the user has the required lender data. Never add the same payment twice to total cash expenses.

## Savings Contributions
- Moving money between a user's own accounts is an internal transfer.
- A goal contribution changes allocation/progress; it is not a consumption expense.
- A withdrawal from a savings goal must be recorded and its destination/usage classified if known.

## Auditability
For every simulation preserve: source input IDs or input snapshot, assumption set, formula/version identifier, generated timestamp, and result. Re-running with identical inputs and formula version must produce identical results.
