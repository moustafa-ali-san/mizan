import Decimal from "decimal.js";
import { addDays, type IsoDate } from "../cashflow/dates";

/**
 * Expense Audit detectors (formula version audit-1.0.0). They only flag patterns; they never delete
 * or decide. Every flag carries the transactions and the rule behind it.
 */
export const AUDIT_FORMULA_VERSION = "audit-1.0.0";
const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export const RECURRENCE_RULES = {
  weekly: { days: 7, tolerance: 2, minCount: 3 },
  monthly: { days: 30, tolerance: 4, minCount: 3 },
  yearly: { days: 365, tolerance: 10, minCount: 2 },
} as const;
export const AMOUNT_TOLERANCE = "0.10";
export const STRONG_COUNT = 4;
export const DUPLICATE_MAX_DAYS = 1;
export const RISE_MIN_RATIO = "0.25";
export const RISE_MIN_MINOR = 20000n;

export type Frequency = keyof typeof RECURRENCE_RULES;

export type AuditEntry = {
  readonly id: string;
  readonly date: IsoDate;
  readonly accountId: string;
  readonly kind: "income" | "expense" | "refund";
  readonly amountMinor: bigint;
  readonly categoryId: string;
  readonly payee: string | null;
};

/** Lower case; Arabic letter variants unified; diacritics, digits and punctuation removed; spaces collapsed. */
export function payeeKey(payee: string | null | undefined): string {
  if (!payee) return "";
  return payee
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ً-ْٰـ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[0-9٠-٩۰-۹]/g, " ")
    .replace(/[^\p{L}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function days(a: IsoDate, b: IsoDate): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

function median(values: readonly bigint[]): bigint {
  const s = [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : BigInt(new D((s[mid - 1]! + s[mid]!).toString()).div(2).toDecimalPlaces(0).toFixed(0));
}
function medianNum(values: readonly number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export type RecurringFinding = {
  readonly kind: "recurring";
  readonly key: string;
  readonly payeeKey: string;
  readonly categoryId: string;
  readonly frequency: Frequency;
  readonly transactionIds: readonly string[];
  readonly medianAmountMinor: bigint;
  readonly medianGapDays: number;
  readonly strength: "strong" | "likely";
  readonly firstDate: IsoDate;
  readonly lastDate: IsoDate;
  /** Baseline cost per month at the observed frequency: median × 365.25 ÷ (12 × median gap). */
  readonly monthlyBaselineMinor: bigint;
};

/** Expense charges with the same payee and category, at a steady interval and a steady amount. */
export function detectRecurring(entries: readonly AuditEntry[]): RecurringFinding[] {
  const groups = new Map<string, AuditEntry[]>();
  for (const e of entries) {
    if (e.kind !== "expense") continue;
    const k = payeeKey(e.payee);
    if (!k) continue;
    const g = `${k}\u0000${e.categoryId}`;
    groups.set(g, [...(groups.get(g) ?? []), e]);
  }
  const out: RecurringFinding[] = [];
  for (const [g, list] of [...groups.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const sorted = [...list].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1));
    let best: { freq: Frequency; chain: AuditEntry[] } | null = null;
    for (const freq of ["monthly", "weekly", "yearly"] as const) {
      const rule = RECURRENCE_RULES[freq];
      let chain: AuditEntry[] = [];
      let longest: AuditEntry[] = [];
      for (const e of sorted) {
        const last = chain.at(-1);
        if (last && Math.abs(days(last.date, e.date) - rule.days) <= rule.tolerance) chain.push(e);
        else if (last && days(last.date, e.date) < rule.days - rule.tolerance) continue;
        else chain = [e];
        if (chain.length > longest.length) longest = [...chain];
      }
      const med = longest.length ? median(longest.map((e) => e.amountMinor)) : 0n;
      const tol = new D(med.toString()).mul(AMOUNT_TOLERANCE);
      const steady = longest.every((e) => new D((e.amountMinor - med).toString()).abs().lte(tol));
      if (longest.length >= rule.minCount && steady && (!best || longest.length > best.chain.length)) best = { freq, chain: longest };
    }
    if (!best) continue;
    const [pk, categoryId] = g.split("\u0000") as [string, string];
    const gaps = best.chain.slice(1).map((e, i) => days(best.chain[i]!.date, e.date));
    const gap = medianNum(gaps);
    const med = median(best.chain.map((e) => e.amountMinor));
    out.push({
      kind: "recurring",
      key: `recurring:${pk}:${categoryId}:${best.freq}`,
      payeeKey: pk,
      categoryId,
      frequency: best.freq,
      transactionIds: best.chain.map((e) => e.id),
      medianAmountMinor: med,
      medianGapDays: gap,
      strength: best.chain.length >= STRONG_COUNT ? "strong" : "likely",
      firstDate: best.chain[0]!.date,
      lastDate: best.chain.at(-1)!.date,
      monthlyBaselineMinor: perMonth(med, gap),
    });
  }
  return out;
}

/** amount × 365.25 ÷ (12 × gapDays), half up. */
export function perMonth(amountMinor: bigint, gapDays: number): bigint {
  if (gapDays <= 0) return 0n;
  return BigInt(new D(amountMinor.toString()).mul("365.25").div(new D(12).mul(gapDays)).toDecimalPlaces(0).toFixed(0));
}

export type DuplicateFinding = {
  readonly kind: "duplicate";
  readonly key: string;
  readonly transactionIds: readonly [string, string];
  readonly amountMinor: bigint;
};

/** Same account, kind and amount, at most one day apart, with the same payee (or, with no payee, the same category). */
export function detectDuplicates(entries: readonly AuditEntry[]): DuplicateFinding[] {
  const sorted = [...entries].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1));
  const out: DuplicateFinding[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i]!;
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j]!;
      if (days(a.date, b.date) > DUPLICATE_MAX_DAYS) break;
      if (a.accountId !== b.accountId || a.kind !== b.kind || a.amountMinor !== b.amountMinor) continue;
      const pa = payeeKey(a.payee);
      const pb = payeeKey(b.payee);
      const same = pa || pb ? pa === pb : a.categoryId === b.categoryId;
      if (!same) continue;
      const ids = [a.id, b.id].sort() as [string, string];
      out.push({ kind: "duplicate", key: `duplicate:${ids[0]}:${ids[1]}`, transactionIds: ids, amountMinor: a.amountMinor });
    }
  }
  return out;
}

export type MonthTotals = { readonly from: IsoDate; readonly to: IsoDate; readonly byCategory: ReadonlyMap<string, bigint> };

export type RiseFinding = {
  readonly kind: "category_rise";
  readonly key: string;
  readonly categoryId: string;
  readonly month: { readonly from: IsoDate; readonly to: IsoDate };
  readonly amountMinor: bigint;
  /** Mean of the three months before, half up. */
  readonly baselineMinor: bigint;
  readonly increaseMinor: bigint;
  /** increase ÷ baseline, 4 decimals. */
  readonly ratio: string;
};

/**
 * Compares the last complete month (months[0]) with the mean of the three before it (months[1..3]).
 * Flags a category up more than 25% and by at least EGP 200. Needs all three earlier months.
 */
export function detectCategoryRises(months: readonly MonthTotals[]): RiseFinding[] {
  if (months.length < 4) return [];
  const [current, ...prior] = months as [MonthTotals, ...MonthTotals[]];
  const before = prior.slice(0, 3);
  const out: RiseFinding[] = [];
  for (const [categoryId, amount] of [...current.byCategory.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const total = before.reduce((a, m) => a + (m.byCategory.get(categoryId) ?? 0n), 0n);
    const baseline = BigInt(new D(total.toString()).div(3).toDecimalPlaces(0).toFixed(0));
    if (baseline <= 0n) continue;
    const increase = amount - baseline;
    const ratio = new D(increase.toString()).div(baseline.toString());
    if (increase >= RISE_MIN_MINOR && ratio.gt(RISE_MIN_RATIO)) {
      out.push({ kind: "category_rise", key: `category_rise:${categoryId}:${current.from}`, categoryId, month: { from: current.from, to: current.to }, amountMinor: amount, baselineMinor: baseline, increaseMinor: increase, ratio: ratio.toDecimalPlaces(4).toFixed(4) });
    }
  }
  return out;
}

export type FeesFinding = {
  readonly kind: "bank_fees";
  readonly key: string;
  readonly categoryId: string;
  readonly transactionIds: readonly string[];
  readonly totalMinor: bigint;
  /** Mean per month over the window, half up. */
  readonly monthlyBaselineMinor: bigint;
  readonly window: { readonly from: IsoDate; readonly to: IsoDate };
};

/** Bank fees paid in the window (normally the last three complete months). */
export function detectBankFees(entries: readonly AuditEntry[], feesCategoryId: string | null, window: { from: IsoDate; to: IsoDate }, months: number): FeesFinding | null {
  if (!feesCategoryId || months <= 0) return null;
  const hits = entries.filter((e) => e.kind === "expense" && e.categoryId === feesCategoryId && e.date >= window.from && e.date <= window.to);
  if (hits.length === 0) return null;
  const total = hits.reduce((a, e) => a + e.amountMinor, 0n);
  return {
    kind: "bank_fees",
    key: `bank_fees:${feesCategoryId}:${window.from}`,
    categoryId: feesCategoryId,
    transactionIds: hits.map((e) => e.id).sort(),
    totalMinor: total,
    monthlyBaselineMinor: BigInt(new D(total.toString()).div(months).toDecimalPlaces(0).toFixed(0)),
    window,
  };
}

/** Estimated saving from a user target: monthly = baseline − target (never negative); yearly = monthly × 12. */
export function savingEstimate(monthlyBaselineMinor: bigint, monthlyTargetMinor: bigint): { monthlyMinor: bigint; yearlyMinor: bigint } {
  const m = monthlyBaselineMinor - monthlyTargetMinor;
  const monthly = m > 0n ? m : 0n;
  return { monthlyMinor: monthly, yearlyMinor: monthly * 12n };
}

/** The 30-day window of a reduction plan, inclusive. */
export function planWindow(start: IsoDate): { from: IsoDate; to: IsoDate } {
  return { from: start, to: addDays(start, 29) };
}
