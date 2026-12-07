# 01 — Project Context

## Product Name
MIZAN (working name; branding and trademark clearance are not yet approved).

## Product Type
A personal finance management and decision-support web application that connects six practical financial tools through a shared, cash-basis financial data model.

## Why This Product Exists
The starting material consists of six personal-finance prompts. The product objective is to convert those prompts into genuine software workflows with saved records, repeatable calculations, schedules, comparisons, and reporting. The prompts are source requirements, not the final user experience.

## Owner's Known Preferences and Constraints
- Build a genuine, usable product; avoid AI slop, superficial UI, and fabricated results.
- Use Claude Code/Claude Desktop as a development assistant, but require it to understand the product context and instructions first.
- Repository is expected to be new. Verify this before assuming any code exists.
- Claude must inspect and propose architecture before implementation. Owner approval is mandatory.
- Start with one individual user, while designing secure foundations that can support multiple users and SaaS growth.
- Use cash-basis financial tracking: income counts when received; expenses count when paid.
- Prefer cost-effective, free/open-source-friendly solutions when they meet reliability and security requirements.
- Vercel frontend hosting and Supabase/PostgreSQL backend are candidate preferences, not fixed decisions. Compare alternatives and current limits/costs before approval.
- Arabic RTL is the primary experience, with English LTR support.
- EGP is the initial default currency. Multi-currency support must be explicit and correctly converted; never add amounts from different currencies as if they were the same.

## Runtime AI Policy
The built product must not rely on generative AI. No LLM or AI provider is required for application features. Claude may be used during software development, but the deployed application must calculate, score, validate, and generate outputs through transparent deterministic logic and templates.

## Six Required Product Capabilities
1. Income diversification planning.
2. Debt repayment analysis and scheduling.
3. Expense leakage auditing.
4. Salary negotiation preparation.
5. Savings goal planning.
6. Side-business evaluation and launch planning.

## Shared Product Principle
A single source of truth for confirmed income, paid expenses, debt obligations, savings transactions, and user assumptions must drive the dashboard and related modules. Planned or estimated values must remain distinguishable from actual cash movements.

## Explicit MVP Boundaries
- No automatic bank connectivity or account aggregation unless separately approved and legally/technically supported.
- No actual money movement, payment initiation, or bank transfers.
- No live salary-market data claims unless a real source and update process are implemented.
- No unsupported claims about demand, competition, investment returns, or future revenue.
- No tax, legal, investment, or credit product execution.
- CSV import/export may be included when properly validated and documented.

## Source of Truth
Repository documents and approved Architecture Decision Records (ADRs) are the source of truth. Conversation history may explain intent but must not override approved repository decisions.
