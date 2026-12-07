# 06 — Architecture Guardrails and Decision Process

## Architecture Status
No technology decision is approved until Stage 0 research and the owner's explicit approval. The preferred candidate direction is a TypeScript web application with Next.js, PostgreSQL/Supabase, and Vercel, subject to current documentation, pricing, limits, portability, and security review.

## Required Stage 0 Deliverables
- Repository inventory and status.
- C4 context/container/component views at appropriate detail.
- Proposed logical and physical architecture.
- Database ERD and key constraints.
- Auth/session model and RLS strategy.
- Calculation-engine boundaries and test strategy.
- UI route/page map.
- Hosting/deployment plan.
- Cost and vendor lock-in assessment.
- Open risks and alternatives.
- ADRs marked `Proposed`, not `Accepted`.

## Preferred Architectural Qualities
- Modular monolith for MVP; no microservices without evidence.
- Clear domain modules with shared financial primitives.
- Server-side authorization and validation.
- Database migrations in source control.
- Vendor portability for business rules and domain calculations.
- Minimal operational burden and predictable cost.
- Observability without leaking sensitive financial data.

## Suggested Logical Layers
1. Presentation: responsive, localized UI.
2. Application: use cases, orchestration, authorization checks.
3. Domain: financial entities, validation, policies, pure calculations.
4. Infrastructure: database, authentication provider, file import/export, notifications.

## Vendor Evaluation
Compare current pricing and limits for free/open-source-friendly options. Do not assume a free tier is adequate for production. Consider backup, restore, data export, regional availability, service limits, authentication, observability, and exit strategy.

## Architectural Decision Records
Every material decision must have an ADR containing context, options, decision, status, consequences, migration/rollback, and owner approval. Proposed decisions must not be treated as accepted.
