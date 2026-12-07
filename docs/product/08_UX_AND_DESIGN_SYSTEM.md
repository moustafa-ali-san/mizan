# 08 — UX and Design System Requirements

## Product Feel
Premium, calm, trustworthy, practical, and data-focused. Avoid generic AI-product aesthetics, excessive gradients, decorative cards, meaningless charts, and oversized empty hero sections.

## Localization
- Arabic RTL is the initial/default language.
- English LTR must be supported throughout navigation, forms, tables, numbers, validation, and exports.
- Direction must be applied at layout/component level, not by manually reversing individual strings.
- Use locale-aware dates and number formatting.
- Currency formatting must show the currency code/symbol unambiguously.

## Information Architecture
- Overview / Dashboard.
- Income.
- Expenses.
- Debts.
- Savings Goals.
- Salary Negotiation.
- Business Lab.
- Reports / Export.
- Settings / Profile / Data & Privacy.

## Interaction Standards
- Clear onboarding that progressively collects required facts.
- Do not overwhelm users with all inputs at once; use multi-step workflows where helpful.
- Explain why each field is required.
- Distinguish actual, planned, projected, and scenario data.
- Explain formulas and assumptions beside results or in expandable details.
- Tables must support sorting/filtering where useful and remain usable on mobile.
- Charts must have labels, accessible alternatives, and source-record drill-down.
- Provide empty, loading, error, success, and destructive-action confirmation states.
- Do not use a chart when a clear numeric summary or table is more useful.

## Design System Deliverables
- Tokens for color, spacing, typography, radii, elevation, borders, and focus states.
- Components for app shell, navigation, cards, form controls, money fields, date fields, tables, charts, badges, dialogs, toasts, and empty states.
- Accessible contrast, keyboard navigation, and visible focus.
- Responsive behavior for mobile, tablet, and desktop.
- Light and dark themes if they can be implemented consistently without delaying core functionality.

## Financial UX Safeguards
- Negative balances, overdue payments, and warnings must be explicit and understandable.
- Never use green status alone to imply an investment is safe or guaranteed.
- Display the date and assumptions for all forecasts.
- Users must be able to inspect and correct transaction categorizations.
