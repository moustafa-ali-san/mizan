# 09 — Acceptance Criteria and Test Strategy

## Quality Gates
A stage cannot pass on screenshots or UI appearance alone. Its database, business logic, authorization, and relevant workflows must be exercised.

## Test Layers
1. Unit tests: validators, money utilities, date handling, calculation engine, scoring rules.
2. Integration tests: repository/data access, transactions, database constraints, auth context, RLS.
3. End-to-end tests: onboarding, create/update/delete, import/export, calculations, dashboards, and user journeys.
4. Security tests: cross-user isolation, ID tampering, unauthenticated access, server-side validation.
5. Accessibility/localization checks: RTL/LTR, keyboard navigation, labels, focus, text expansion, and formatting.

## Minimum End-to-End Journey
1. User registers and configures EGP and Arabic.
2. User records an income source and an actual received transaction.
3. User records paid expenses and an internal account transfer.
4. Dashboard shows received cash, paid cash, and net cash flow without counting the transfer.
5. User creates a debt and runs two repayment simulations; assumptions are visible.
6. User creates an emergency savings goal and contribution plan.
7. User creates a business idea evaluation and reviews the weighted score.
8. User exports their data.
9. A second user cannot access any of the first user's records.

## Stage Acceptance Report
For every stage include:
- Requirements in scope and status.
- Changed files and database migrations.
- Commands executed and actual pass/fail counts.
- Calculation examples with inputs and expected/actual values.
- Security and RLS test results.
- Known limitations and unresolved defects.
- Performance/cost observations where measured.
- Explicit items requiring owner decision.

## Release Gate
No production deployment until the owner explicitly approves production release, secrets/configuration are reviewed, migrations are tested, backup/restore approach is documented, security tests pass, and known limitations are disclosed.
