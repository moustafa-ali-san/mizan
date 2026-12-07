# 11 — Assumptions and Open Decisions Register

This register prevents guesses from becoming hidden product requirements. All items below are open until explicitly accepted.

| ID | Topic | Current position | Decision needed |
|---|---|---|---|
| D-001 | Product name | MIZAN is working name | Confirm brand/domain/trademark availability |
| D-002 | Stack | Next.js + Supabase + Vercel are preferred candidates | Compare current capabilities, cost, security, portability |
| D-003 | Currency | EGP default | Confirm whether MVP needs multiple currencies from day one |
| D-004 | Locale | Arabic RTL default; English LTR | Confirm exact Arabic and English formatting conventions |
| D-005 | Cash basis | Required default | Confirm treatment of credit-card purchases, refunds, and transfers |
| D-006 | Debt interest | Multiple lender conventions exist | Define supported APR/flat/daily accrual methods for MVP |
| D-007 | Hybrid debt strategy | Must be transparent/configurable | Owner to approve exact hybrid rule or configurable weights |
| D-008 | Emergency fund starter target | Configurable target | Decide whether to offer a suggested fixed starter amount or only user-defined target |
| D-009 | Salary benchmarks | User-entered in MVP | Decide whether a future sourced market-data provider is in scope |
| D-010 | CSV import | Proposed for expense module | Agree initial supported templates and file limits |
| D-011 | Notifications | In-app reminders initially | Decide whether email/push integration is required for MVP |
| D-012 | Demo mode | Off by default | Define whether a clearly isolated sample workspace is required |
| D-013 | SaaS billing | Out of MVP | Decide only after product validation |
| D-014 | Bank connectivity | Out of MVP | Requires provider/legal/security feasibility review and explicit approval |

## Rule
Claude must not choose answers to material open decisions silently. It may recommend an option with trade-offs and mark it Proposed, then wait for owner approval when the decision affects implementation or cost.
