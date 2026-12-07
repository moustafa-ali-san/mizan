# 10 — Roadmap and Stage Gates

## Stage 0 — Repository Intake and Architecture Proposal (READ ONLY)
Tasks: inspect repository, read all product documents, identify gaps/conflicts, research current technology documentation/pricing, propose architecture, data model, security, UX routes, test strategy, cost, and risks.
Gate: owner explicitly approves or requests changes. No code or project mutation.

## Stage 1 — Foundation
Scope: app scaffold, approved stack, CI basics, localization shell, design tokens/components, authentication, database migrations, user profile, RLS, environment management, logging policy, automated tests.
Gate: real registration/session, verified RLS isolation, migration reproducibility, design system acceptance.

## Stage 2 — Shared Financial Core and Dashboard
Scope: financial accounts, transaction model, categories, actual/planned separation, cash-basis aggregation, dashboard, date/currency filters, CSV export where approved.
Gate: cash-flow test cases pass; internal transfers excluded; no currency mixing.

## Stage 3 — Expense Audit and Debt Engine
Scope: transaction entry/import, recurrence/duplicate suggestions, savings opportunities, debts, repayment strategies, schedules, assumptions, warnings.
Gate: independently reviewed calculation fixtures and complete schedules pass.

## Stage 4 — Savings and Income Planning
Scope: savings goals/ledger, emergency fund, contribution schedules, income sources, diversification metrics, scenarios, 12-month roadmap.
Gate: actual vs projected distinction and deterministic calculations pass.

## Stage 5 — Salary Toolkit and Business Lab
Scope: compensation profile, evidence-backed benchmark records, deterministic script templates, negotiation checklist, weighted business scoring, 30-day validation plan.
Gate: no fabricated external data; all scores and templates trace to inputs.

## Stage 6 — Reporting, Export, Hardening
Scope: cross-module reports, export/deletion flows, accessibility, localization QA, performance checks, security regression, backup/restore validation plan.
Gate: release candidate acceptance report completed.

## Stage 7 — Production Readiness and Deployment
Scope: production configuration, domain, monitoring, backups, error handling, deployment runbook, rollback plan, user-facing privacy/help material.
Gate: explicit owner approval before production resources or deployment.

## Change Control
Any change to scope, architecture, financial formulas, or security model must be documented with impact and proposed ADR. Do not silently expand scope.
