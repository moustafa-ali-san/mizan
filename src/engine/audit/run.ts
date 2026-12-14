import { addDays, financialMonthOf, previousFinancialMonth, type IsoDate, type Period } from "../cashflow/dates";
import {
  detectBankFees,
  detectCategoryRises,
  detectDuplicates,
  detectRecurring,
  payeeKey,
  type AuditEntry,
  type DuplicateFinding,
  type FeesFinding,
  type MonthTotals,
  type RecurringFinding,
  type RiseFinding,
} from "./detectors";

/** How many complete financial months the audit looks at. */
export const AUDIT_MONTHS = 6;

export type Finding = RecurringFinding | DuplicateFinding | RiseFinding | FeesFinding;

/** The last AUDIT_MONTHS complete financial months before the one containing `today`, newest first. */
export function auditMonths(today: IsoDate, startDay: number): Period[] {
  const out: Period[] = [];
  let p = previousFinancialMonth(financialMonthOf(today, startDay), startDay);
  for (let i = 0; i < AUDIT_MONTHS; i++) {
    out.push(p);
    p = previousFinancialMonth(p, startDay);
  }
  return out;
}

/** Spending per category in each period: expenses minus refunds (cash basis, D2-2). */
export function monthlyTotals(entries: readonly AuditEntry[], months: readonly Period[]): MonthTotals[] {
  return months.map((m) => {
    const byCategory = new Map<string, bigint>();
    for (const e of entries) {
      if (e.date < m.from || e.date > m.to || e.kind === "income") continue;
      const signed = e.kind === "refund" ? -e.amountMinor : e.amountMinor;
      byCategory.set(e.categoryId, (byCategory.get(e.categoryId) ?? 0n) + signed);
    }
    return { from: m.from, to: m.to, byCategory };
  });
}

const ORDER: Record<Finding["kind"], number> = { duplicate: 0, recurring: 1, bank_fees: 2, category_rise: 3 };

/**
 * Runs every detector on one currency's actual, unarchived entries.
 * Recurring charges and duplicates use everything from the oldest audit month to today; category
 * rises compare the last complete month with the three before it; bank fees cover the last three
 * complete months.
 */
export function runAudit(input: { entries: readonly AuditEntry[]; months: readonly Period[]; feesCategoryId: string | null }): { findings: Finding[]; monthly: MonthTotals[] } {
  const { months } = input;
  const oldest = months.at(-1)?.from;
  const entries = oldest ? input.entries.filter((e) => e.date >= oldest) : [...input.entries];
  const monthly = monthlyTotals(entries, months);
  const feeMonths = months.slice(0, 3);
  const fees = feeMonths.length ? detectBankFees(entries, input.feesCategoryId, { from: feeMonths.at(-1)!.from, to: feeMonths[0]!.to }, feeMonths.length) : null;
  const findings: Finding[] = [...detectDuplicates(entries), ...detectRecurring(entries), ...(fees ? [fees] : []), ...detectCategoryRises(monthly)];
  findings.sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return { findings, monthly };
}

/** What a reduction-plan item is measured against: one payee in one category, or a whole category. */
export type PlanScope = { readonly categoryId: string; readonly payeeKey?: string };

/**
 * Spending in scope between two dates (expenses minus refunds). Used for the 30-day plan's
 * progress, which is measured from recorded actuals only.
 */
export function spentInScope(entries: readonly AuditEntry[], scope: PlanScope, from: IsoDate, to: IsoDate): bigint {
  let total = 0n;
  for (const e of entries) {
    if (e.kind === "income" || e.date < from || e.date > to || e.categoryId !== scope.categoryId) continue;
    if (scope.payeeKey !== undefined && payeeKey(e.payee) !== scope.payeeKey) continue;
    total += e.kind === "refund" ? -e.amountMinor : e.amountMinor;
  }
  return total;
}

/** Days of a 30-day plan that have passed by `today` (0 to 30). */
export function planDaysElapsed(start: IsoDate, today: IsoDate): number {
  if (today < start) return 0;
  for (let d = 0; d < 30; d++) if (addDays(start, d) === today) return d + 1;
  return 30;
}

/**
 * The monthly amount a finding is measured from: the recurring cost per month, the average bank fees
 * per month, or last month's spending in the category. Duplicates have none.
 */
export function findingBaseline(f: Finding): bigint | null {
  switch (f.kind) {
    case "recurring":
    case "bank_fees":
      return f.monthlyBaselineMinor;
    case "category_rise":
      return f.amountMinor;
    default:
      return null;
  }
}
