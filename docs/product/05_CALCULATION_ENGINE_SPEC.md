# 05 — Deterministic Financial Calculation Engine

## General Contract
The calculation engine must be a pure domain/service layer where practical. It receives validated inputs and returns structured results, warnings, assumptions, and a formula/version identifier. It must not call an LLM or depend on UI state.

## Money Precision
- Do not use JavaScript `number` arithmetic for money totals where precision matters.
- Use integer minor units for stored posted cash amounts when the currency exponent permits.
- Use a reviewed decimal arithmetic library for rates, fractions, and intermediate values.
- Define rounding mode and currency scale in one shared money module.
- Apply rounding at documented boundaries, not arbitrarily after every operation.

## 1. Cash Flow
For currency `c` and period `p`:
- `cash_received(c,p) = sum(actual income inflows in c during p)`
- `cash_paid(c,p) = sum(actual expense outflows in c during p)`
- `net_cash_flow(c,p) = cash_received(c,p) - cash_paid(c,p)`
Exclude internal transfers. Do not aggregate across currencies absent explicit conversion.

## 2. Income Mix
For each income source:
- `source_share = actual_received_from_source / total_actual_income` over the same currency and period.
- If total actual income is zero, return an unavailable/undefined share, not NaN or a fabricated percentage.
- Concentration indicators must state their formula and period. Do not imply a formal investment portfolio metric unless its applicability is justified.

## 3. Expense Savings Opportunities
For an accepted candidate:
- Monthly saving estimate must derive from a stated baseline and proposed reduction.
- Annualized saving = monthly estimate × 12 only when the pattern is monthly and stable; otherwise calculate using observed frequency.
- Show the sample window and transactions that informed the estimate.
- A recurrence detector should expose interval tolerance, amount tolerance, merchant normalization, and confidence/strength label.

## 4. Debt Repayment Simulation
Required inputs per debt:
- Opening balance and as-of date.
- Currency.
- Interest type and rate convention.
- Compounding/accrual frequency where known.
- Payment due date and minimum payment formula/amount.
- Fees/penalties and known promotional/rate-change periods.
- Payment timing convention.

Required outputs:
- Period-by-period opening balance, interest, fees, payment, principal reduction, closing balance.
- Total cash paid, total interest, total fees, payoff period/date, and any warnings.
- Strategy ordering and allocation trace.

Strategies:
- Snowball: order by smallest outstanding balance first.
- Avalanche: order by highest comparable effective interest cost first.
- Hybrid: user-configurable transparent weighting or explicit rule; never use an unexplained opaque score.

Rules:
- Satisfy required minimum payments first when feasible; allocate extra payment according to selected strategy.
- Roll freed payments into the next debt after payoff.
- Detect insufficient payment, negative amortization, unsupported interest terms, and overpayment.
- Do not compare rates that are not comparable without converting them correctly.
- If the minimum payment rule is unknown, allow a user-entered fixed minimum but label it as an assumption.
- Include lender-specific caveats; result is an estimate, not a payoff quote.

## 5. Savings Projections
For each goal:
- Inputs: current eligible balance, target, contribution amount/frequency, expected date, and optional interest assumption.
- Default projections should assume 0% interest unless the user explicitly supplies a defensible rate.
- Calculate contribution schedule and estimated completion date.
- For emergency fund coverage: `eligible_emergency_savings / essential_monthly_expenses`; if expenses are zero/missing, show unavailable.
- Savings rate formula must explicitly identify whether denominator is net cash received, gross income, or another basis. Default to actual net cash received where available.

## 6. Business Idea Scoring
- Each criterion has a definition, direction (beneficial/adverse), score scale, evidence note, and weight.
- Normalize adverse criteria so larger normalized values are always better.
- `overall_score = sum(normalized_criterion_score × normalized_weight)`.
- Validate all weights and scores; show criterion breakdown and missing evidence.
- Do not imply that weighted score predicts commercial success.

## 7. Salary Comparison
- Keep compensation components separate (base, variable, bonus, benefits, allowances, equity where relevant).
- Store gross/net basis, currency, location, benchmark source, observation date, and sample context.
- Comparisons are invalid when basis/currency/location differ unless normalized with documented assumptions.
- Text generation uses editable templates and user-supplied facts only.

## Required Calculation Tests
Include unit tests for zero balances, zero income, negative/invalid input, tiny values, large values, rate boundaries, leap years, month-end due dates, partial final payment, early payoff, overpayment, missing assumptions, currency mismatch, and repeated deterministic execution.
