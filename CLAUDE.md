# CLAUDE.md — MIZAN Repository Operating Instructions

## 1. Mission
Build MIZAN as a reliable, production-oriented personal finance web application. It must be a real software product with working data flows, auditable deterministic calculations, secure persistence, and tested user workflows — not a chatbot, prompt gallery, static dashboard, or visual prototype.

## 2. Mandatory Reading Order
At the beginning of every new project session, read these files before acting:
1. `docs/01_PROJECT_CONTEXT.md`
2. `docs/02_PRODUCT_VISION.md`
3. `docs/03_PRD.md`
4. `docs/04_FINANCIAL_DOMAIN_AND_CASH_BASIS.md`
5. `docs/05_CALCULATION_ENGINE_SPEC.md`
6. `docs/06_ARCHITECTURE_GUARDRAILS.md`
7. `docs/07_SECURITY_PRIVACY.md`
8. `docs/08_UX_AND_DESIGN_SYSTEM.md`
9. `docs/09_ACCEPTANCE_AND_TEST_STRATEGY.md`
10. `docs/10_ROADMAP_AND_STAGE_GATES.md`
11. `docs/11_ASSUMPTIONS_AND_OPEN_DECISIONS.md`
12. The relevant file(s) under `claude/instructions/` and the exact stage prompt under `claude/prompts/`.

Do not assume that chat history is the source of truth. Repository documents are the source of truth. If a material conflict exists, stop and report it; do not silently choose.

## 3. Operating Mode and Approval Gates
- Start with repository inspection and documentation, not coding.
- Stage 0 is read-only. Do not create, edit, delete, install, migrate, or deploy files during Stage 0 unless the owner explicitly authorizes a change.
- Produce an architecture proposal and wait for explicit owner approval before implementation.
- After architecture approval, implement only one roadmap stage at a time.
- At the end of each stage, run tests, produce an evidence-based acceptance report, list changed files/migrations, describe risks and known limitations, and stop for owner acceptance.
- Do not interpret silence, a prompt request, or a previous approval as approval for a later stage.
- Never deploy, incur paid costs, create production resources, or connect real financial accounts without explicit authorization.

## 4. Product Non-Negotiables
- No generative AI at application runtime: no LLM APIs, AI agents, AI-generated calculations, or fabricated AI explanations.
- No AI slop: no generic filler content, invented metrics, fake market research, decorative-only dashboards, or claims unsupported by persisted data.
- Every financial result must come from documented deterministic rules and validated data.
- No fake buttons, dead links, placeholder actions presented as complete, hardcoded production results, or mock APIs presented as real integrations.
- Demo/sample data must be clearly labelled and isolated from real user data. Never seed synthetic data into a real account without explicit user action.
- Distinguish actual, planned, estimated, and scenario values visually and in the data model.
- Keep all six product modules: Income Diversification, Debt Management, Expense Audit, Salary Negotiation, Savings Planner, Side Business Evaluation.
- The six modules must use shared financial context where the PRD specifies it; avoid duplicate or contradictory financial records.

## 5. Known Product Context
- New repository; assume no existing implementation until verified.
- Start for an individual user, but keep the architecture SaaS-ready and multi-user secure.
- Default accounting basis: cash basis (recognize income/expenses when money is actually received/paid). Do not silently mix accrual accounting.
- Preference is for cost-conscious, free/open-source-friendly services where practical. Vercel for frontend hosting and Supabase/PostgreSQL for backend are preferences to evaluate, not pre-approved irreversible decisions.
- Arabic RTL is the primary UI language; English LTR must also be supported.
- Initial default currency is EGP, but the domain model must be currency-aware and must not combine currencies without an explicit exchange-rate conversion record.
- The product must not execute bank transfers in MVP. “Automatic savings” means schedules, reminders, and progress tracking unless a real, approved integration is later implemented.

## 6. Engineering Standards
- TypeScript with strict settings if the approved stack supports it.
- Keep financial domain logic independent of UI components and persistence adapters.
- Use decimal-safe arithmetic. Prefer integer minor units for posted monetary values where currency exponent supports it; use a reviewed decimal library for intermediate rates and calculations.
- Validate all inputs on both client and server boundaries.
- Use database migrations; never rely on undocumented manual schema changes.
- Apply least privilege and row-level data isolation to all user-owned records.
- Add unit tests for calculation services, integration tests for persistence/security, and end-to-end tests for critical journeys.
- Avoid unnecessary microservices, queues, Redis, or complex infrastructure in the MVP.
- Do not add a dependency without explaining why it is needed and checking maintenance, licensing, security, and cost.

## 7. Financial Integrity Rules
- Store original inputs and calculation assumptions alongside simulation outputs where reproducibility matters.
- Identify interest type, compounding convention, payment timing, fees, and rounding convention before presenting debt payoff results.
- Never promise returns, guaranteed savings, business revenue, or a guaranteed debt-free date.
- If required data is missing, display “insufficient information” and state what is missing; do not fill gaps with invented defaults.
- Recommendations are decision support, not regulated personalized financial advice. Use clear disclaimers and let users inspect assumptions.
- Do not treat a transfer between a user's own accounts as income or expense.

## 8. Definition of Done
A feature is not complete because the UI renders. It is complete only when:
1. Its user story and acceptance criteria are met.
2. Inputs are validated and persisted correctly.
3. Authorization and user isolation are verified.
4. Deterministic calculations have tests and documented formulas.
5. Loading, empty, error, and success states work.
6. The relevant regression suite passes.
7. The implementation and limitations are documented.

## 9. Communication Format
At each checkpoint report:
- Stage and objective.
- Decisions made (approved vs proposed).
- Files created/changed.
- Database migrations.
- Commands/tests actually run and exact results.
- Outstanding defects, risks, assumptions, and costs.
- Explicit approval required to proceed.

Never claim a test, audit, deployment, or integration succeeded unless you ran it and can provide evidence.
