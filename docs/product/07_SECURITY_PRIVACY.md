# 07 — Security, Privacy, and Data Protection

## Security Objectives
Confidentiality, integrity, availability, least privilege, strong tenant isolation, and recovery of user financial data.

## Mandatory Controls
- Managed authentication or a vetted implementation; no fake login.
- Secure session and token handling.
- Server-side authorization on every protected operation.
- Row-level security for every exposed user-owned table when using Supabase.
- Default-deny policies; test both allowed owner access and denied cross-user access.
- Validate and normalize all input server-side.
- Protect against injection, CSRF where applicable, XSS, IDOR, mass assignment, and insecure direct object references.
- Keep service-role keys and secrets on trusted server environments only.
- Never log account numbers, transaction descriptions, debt details, tokens, or full financial payloads.
- Rate-limit sensitive endpoints and authentication flows.
- Secure file import: type/size limits, parser validation, malicious content handling, and no execution of uploaded content.
- Audit important changes without collecting unnecessary sensitive detail.
- Document backup/restore and account export/deletion behavior.

## Privacy Requirements
- Collect only data needed for the feature.
- State what data is stored and why.
- Provide data export and account deletion pathways.
- Avoid third-party analytics containing financial payloads.
- Do not send user financial data to LLM providers or external services by default.
- Do not connect to banks or move funds in MVP.

## Security Acceptance Tests
- User A cannot read, modify, delete, or infer User B's records.
- Anonymous users cannot access private financial data.
- Changing record IDs does not bypass authorization.
- Forged client-supplied owner IDs are ignored/rejected; owner identity comes from trusted auth context.
- Import errors do not partially corrupt financial records.
- Sensitive data is absent from application logs and client bundles.
