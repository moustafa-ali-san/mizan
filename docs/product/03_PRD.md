# 03 — Product Requirements Document (PRD)

## 1. Scope
MIZAN MVP consists of a shared personal-finance foundation, dashboard, and six functional modules. All six modules must be represented in navigation and product planning; implementation is staged.

## 2. User and Workspace Model
MVP: one personal workspace per authenticated user. The database must still enforce owner-level access and avoid a single-user hardcoded architecture. Future household or advisor collaboration is out of MVP scope.

## 3. Shared Financial Profile
Users can configure:
- Display name and locale.
- Preferred language (Arabic/English).
- Default currency (initially EGP).
- Month start convention and timezone.
- Monthly income/expense assumptions where explicitly labelled as estimates.

## 4. Dashboard
Display, with selected date range:
- Actual cash received.
- Actual cash paid.
- Net cash flow (received minus paid).
- Total recorded debt balance (with as-of date).
- Required debt payments for the period.
- Savings balances tracked in MIZAN.
- Emergency-fund coverage based on user-defined essential monthly expenses.
- Income-source composition.
- Expense-category composition.
- Upcoming planned commitments and goal milestones.

Rules:
- Do not include planned income in actual income totals.
- Do not include internal account transfers in income/expense totals.
- Do not mix different currencies without an explicit conversion record.
- Every card/chart must have a meaningful empty state and drill-down to source records.

## 5. Module A — Income Diversification Planner
User stories:
- As a user, I can create current and prospective income sources.
- I can classify sources (salary, freelance/service, business, rental, dividends, interest/investments, digital products, affiliate, other).
- I can record amount, currency, frequency, cash-received date/history, operating costs, hours per week, setup cost, and status.
- I can evaluate prospective sources by startup difficulty, upfront cost, time to first income, risk, scalability, and priority.
- I can compare up to seven candidate income paths and build a 12-month action roadmap.

Requirements:
- Current actual income is calculated from received transactions, not an unverified projection.
- Proposed income opportunities are estimates and must be labelled.
- Show source concentration by percentage of actual income over a selected period.
- Include conservative/base/optimistic scenarios with user-editable assumptions.
- Do not label dividends, rent, affiliate income, or investment returns as guaranteed.

## 6. Module B — Debt Management Engine
User stories:
- Create, update, archive, and inspect debts.
- Record principal/balance, currency, APR or stated rate, rate type, compounding basis where known, minimum payment, due date, fees, and payment history.
- Compare Snowball, Avalanche, and configurable Hybrid strategies.
- Set the total monthly amount available for debt repayment.
- Review payment-by-payment schedules, interest, remaining balances, payoff estimates, and strategy differences.

Rules:
- Support only debt-rate conventions that the calculation engine can model correctly. Unsupported or ambiguous terms must trigger a clear limitation.
- Clearly distinguish nominal APR, effective annual rate, flat rate, and promotional rate.
- Never assume a bank's daily accrual convention when not provided.
- Include payment timing, fee handling, rate changes, and rounding assumptions in simulation details.
- Flag when the available payment is below the sum of required minimum payments.
- A simulation is not a lender statement or settlement quote.

## 7. Module C — Expense Audit
User stories:
- Add transactions manually and categorize them.
- Import CSV files after mapping columns and previewing rows.
- Detect likely recurring charges and possible duplicates.
- Compare spending by category and month.
- Review possible savings opportunities and accept, edit, dismiss, or snooze each one.

Categories include housing, food/groceries, food delivery, transport, utilities, subscriptions, bank fees, insurance, energy, shopping, entertainment, healthcare, education, family, debt payment, internal transfer, and other.

Rules:
- The system may flag patterns; it must not declare an expense unnecessary without user confirmation.
- Recurrence detection must explain the transactions and matching rule behind the flag.
- Duplicate detection must avoid auto-deleting transactions.
- Show potential monthly and annual savings only as estimates.

## 8. Module D — Salary Negotiation Toolkit
User stories:
- Create a negotiation case with job title, sector, experience, location, current compensation, target compensation, and offer details.
- Enter salary benchmark observations with source, geography, currency, date, and confidence.
- Generate editable scripts from deterministic templates for a raise request, counteroffer, and budget objection.
- Prepare arguments, evidence checklist, anticipated objections, responses, and non-salary alternatives.
- Create a 60-minute preparation checklist and optional 90-day review proposal.

Rules:
- Never fabricate market salary ranges or sources.
- Show whether a benchmark is user-entered, imported, stale, or verified.
- Scripts are editable communication aids, not guaranteed negotiation outcomes.

## 9. Module E — Savings Planner
User stories:
- Create goals (emergency fund, travel, home, education, investment reserve, debt reserve, custom).
- Define target amount, currency, target date, priority, and current balance.
- Define weekly/monthly contribution plans and conservative/balanced/aggressive scenarios.
- Track deposits and withdrawals.
- See estimated completion dates and milestone progress.

Requirements:
- Emergency fund target supports configurable coverage of 3–6 months of essential expenses, with user override.
- Provide an initial starter target as a configurable rule, not a universal financial prescription.
- Show savings rate formula and denominator explicitly.
- No real bank transfers or automatic debit in MVP. Reminders and suggested schedules only.
- Withdrawals must be recorded; never hide or silently reverse them.

## 10. Module F — Side Business Evaluation Lab
User stories:
- Record skills, available hours, initial budget, and up to five ideas per evaluation.
- Score ideas using a transparent weighted matrix: ease of launch, time to first sale, evidence of demand, competition, gross margin, scalability, skill fit, and risk.
- Edit weights and scoring definitions.
- Compare ranked ideas and inspect criterion-level scores.
- Create a 30-day validation/launch plan with weekly goals, tasks, budget, and evidence.

Rules:
- Higher total score must always mean more favorable; normalize adverse criteria such as competition and risk.
- Weights must sum to 100% or be normalized transparently.
- Market demand and competition require user-entered evidence or an explicitly implemented, sourced research workflow.
- A 30-day plan is a suggested experiment, not a promise of a first customer or sale.

## 11. Cross-Module Requirements
- Shared cash-basis income and expense records power the dashboard.
- Debt payments must be classified consistently and must not be double-counted in debt balances and expense summaries without clear presentation rules.
- Savings transfers between the user's own tracked accounts are internal transfers; contributions can update goal balances without being treated as consumption expense.
- Income projections from the income planner must not inflate actual dashboard income.
- User-confirmed expense savings may inform savings scenarios but must not be recorded as actual savings until cash flow confirms them.

## 12. Out of Scope for MVP
Bank integrations, payment initiation, trading, brokerage, investment execution, tax filing, credit applications, financial product sales, AI chat, automatic financial advice, live salary intelligence without a source, and multi-user household sharing.

## 13. Required UX States
For every workflow: first-use onboarding, empty state, valid input, validation failure, save success, network/server failure, loading, edit, delete/archive confirmation, and permission denial where applicable.
