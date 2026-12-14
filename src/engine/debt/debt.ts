import Decimal from "decimal.js";
import { exponentOf } from "../money";
import type { IsoDate } from "../cashflow/dates";
import { InvalidDateError, isIsoDate } from "../cashflow/dates";

/**
 * Debt repayment simulation (formula version debt-1.0.0). Pure and deterministic.
 *
 * Conventions (docs/adr/0003): one payment a month on the due day, after that month's interest;
 * the balance is treated as the balance at the start of a monthly cycle; interest is
 * round-half-up to the minor unit once a month. Only the rate conventions below are modelled.
 * Anything else is reported as unsupported, never approximated.
 */
export const DEBT_FORMULA_VERSION = "debt-1.0.0";
export const MAX_MONTHS = 600;

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
type Dec = InstanceType<typeof D>;

export const SUPPORTED_RATE_TYPES = ["apr_monthly", "monthly", "ear", "flat", "zero"] as const;
export const UNSUPPORTED_RATE_TYPES = ["daily", "average_daily", "variable", "balloon", "unknown"] as const;
export type SupportedRateType = (typeof SUPPORTED_RATE_TYPES)[number];
export type RateType = SupportedRateType | (typeof UNSUPPORTED_RATE_TYPES)[number];

export type MinimumRule =
  | { readonly kind: "fixed"; readonly amountMinor: bigint; readonly assumed?: boolean }
  | { readonly kind: "percent"; readonly percent: string; readonly floorMinor: bigint }
  | { readonly kind: "unknown" };

export type DebtInput = {
  readonly id: string;
  readonly name: string;
  readonly currency: string;
  /** Outstanding balance on `asOf`, in minor units. Ignored for flat-rate loans (derived from `flat`). */
  readonly balanceMinor: bigint;
  readonly asOf: IsoDate;
  readonly rateType: RateType;
  /** Percent as a decimal string: "24" = 24%. APR, monthly rate, EAR or flat annual rate per `rateType`. */
  readonly ratePercent: string;
  /** Optional promotional rate (same convention as `rateType`) in effect for payments on or before `until`. */
  readonly promo?: { readonly ratePercent: string; readonly until: IsoDate };
  readonly minimum: MinimumRule;
  /** 1–31; a day past the month's end means its last day. */
  readonly dueDay: number;
  readonly monthlyFeeMinor: bigint;
  /** Flat-rate instalment loans: original principal, full term and instalments still to pay. */
  readonly flat?: { readonly principalMinor: bigint; readonly termMonths: number; readonly remainingInstalments: number };
};

export type Strategy = "snowball" | "avalanche" | "hybrid";

export type PlanInput = {
  readonly currency: string;
  readonly monthlyBudgetMinor: bigint;
  readonly strategy: Strategy;
  /** Hybrid only: debts at or under this balance are cleared first (smallest first), then avalanche. */
  readonly hybridThresholdMinor?: bigint;
  readonly debts: readonly DebtInput[];
};

export type Warning =
  | { readonly code: "budget_below_minimums"; readonly shortfallMinor: bigint; readonly minimumsMinor: bigint }
  | { readonly code: "negative_amortization"; readonly debtId: string; readonly month: number }
  | { readonly code: "not_paid_off"; readonly months: number }
  | { readonly code: "promo_ends"; readonly debtId: string; readonly date: IsoDate }
  | { readonly code: "assumed_minimum"; readonly debtId: string }
  | { readonly code: "unsupported_terms"; readonly debtId: string; readonly term: string }
  | { readonly code: "insufficient_information"; readonly debtId: string; readonly missing: readonly string[] }
  | { readonly code: "currency_mismatch"; readonly debtId: string }
  | { readonly code: "unallocated_budget"; readonly amountMinor: bigint }
  | { readonly code: "flat_no_extra"; readonly debtId: string };

export type ScheduleRow = {
  readonly month: number;
  readonly debtId: string;
  readonly date: IsoDate;
  readonly openingMinor: bigint;
  readonly interestMinor: bigint;
  readonly feesMinor: bigint;
  readonly minimumMinor: bigint;
  readonly extraMinor: bigint;
  readonly paymentMinor: bigint;
  /** payment − interest − fees; negative when the payment does not cover them. */
  readonly principalMinor: bigint;
  readonly closingMinor: bigint;
  /** Why the payment is what it is: the minimum, the strategy target, or the final payoff. */
  readonly reason: "minimum" | "target" | "payoff";
  readonly monthlyRate: string;
};

export type DebtSummary = {
  readonly debtId: string;
  readonly payoffMonth: number | null;
  readonly payoffDate: IsoDate | null;
  readonly interestMinor: bigint;
  readonly feesMinor: bigint;
  readonly paidMinor: bigint;
  readonly startingBalanceMinor: bigint;
  readonly effectiveAnnualRate: string;
};

export type PlanResult = {
  readonly formulaVersion: typeof DEBT_FORMULA_VERSION;
  readonly strategy: Strategy;
  readonly currency: string;
  readonly feasible: boolean;
  readonly months: number;
  readonly payoffDate: IsoDate | null;
  readonly totalInterestMinor: bigint;
  readonly totalFeesMinor: bigint;
  readonly totalPaidMinor: bigint;
  readonly payoffOrder: readonly string[];
  readonly debts: readonly DebtSummary[];
  readonly rows: readonly ScheduleRow[];
  readonly warnings: readonly Warning[];
  readonly excluded: readonly string[];
};

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------
function parts(date: IsoDate): [number, number, number] {
  if (!isIsoDate(date)) throw new InvalidDateError(date);
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return [y, m, d];
}
function daysIn(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
function iso(y: number, m: number, d: number): IsoDate {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** The n-th due date (n ≥ 1) after `asOf`: the first one is the due day after `asOf`, clamped to month end. */
export function dueDate(asOf: IsoDate, dueDay: number, n: number): IsoDate {
  const [y, m, d] = parts(asOf);
  const firstOffset = Math.min(dueDay, daysIn(y, m)) > d ? 0 : 1;
  const idx = m - 1 + firstOffset + (n - 1);
  const yy = y + Math.floor(idx / 12);
  const mm = (idx % 12) + 1;
  return iso(yy, mm, Math.min(dueDay, daysIn(yy, mm)));
}

// ---------------------------------------------------------------------------
// Rates
// ---------------------------------------------------------------------------
/** Monthly periodic rate for a supported convention, to 10 decimal places. */
export function monthlyRate(rateType: SupportedRateType, ratePercent: string): Dec {
  const p = new D(ratePercent).div(100);
  let r: Dec;
  switch (rateType) {
    case "apr_monthly":
      r = p.div(12);
      break;
    case "monthly":
      r = p;
      break;
    case "ear":
      r = p.plus(1).pow(new D(1).div(12)).minus(1);
      break;
    case "zero":
      r = new D(0);
      break;
    case "flat":
      throw new Error("flat rates have no periodic rate; use flatTerms");
  }
  return r.toDecimalPlaces(10);
}

export function earFromMonthly(r: Dec): Dec {
  return r.plus(1).pow(12).minus(1).toDecimalPlaces(10);
}

export type FlatTerms = {
  readonly instalmentMinor: bigint;
  readonly finalInstalmentMinor: bigint;
  readonly interestPerInstalmentMinor: bigint;
  readonly finalInterestMinor: bigint;
  readonly totalInterestMinor: bigint;
  /** Monthly internal rate of return of the instalments (the comparable rate). */
  readonly monthlyIrr: Dec;
};

/** Flat-rate loan: interest = principal × flat rate × years, spread evenly; last instalment absorbs rounding. */
export function flatTerms(principalMinor: bigint, flatPercent: string, termMonths: number): FlatTerms {
  const P = new D(principalMinor.toString());
  const totalInterest = BigInt(P.mul(new D(flatPercent).div(100)).mul(termMonths).div(12).toDecimalPlaces(0).toFixed(0));
  const total = principalMinor + totalInterest;
  const n = BigInt(termMonths);
  const instalment = BigInt(new D(total.toString()).div(termMonths).toDecimalPlaces(0).toFixed(0));
  const interestEach = BigInt(new D(totalInterest.toString()).div(termMonths).toDecimalPlaces(0).toFixed(0));
  const finalInstalment = total - instalment * (n - 1n);
  const finalInterest = totalInterest - interestEach * (n - 1n);
  return {
    instalmentMinor: instalment,
    finalInstalmentMinor: finalInstalment,
    interestPerInstalmentMinor: interestEach,
    finalInterestMinor: finalInterest,
    totalInterestMinor: totalInterest,
    monthlyIrr: irr(P, new D(instalment.toString()), termMonths),
  };
}

/** Monthly rate r with P = A × (1 − (1 + r)^−n) / r, by bisection (deterministic, 200 steps). */
/** Principal still owed on a flat-rate plan with `remaining` instalments left (the same figure simulate starts from). */
export function flatOutstandingMinor(principalMinor: bigint, flatPercent: string, termMonths: number, remaining: number): bigint {
  if (remaining <= 0) return 0n;
  const terms = flatTerms(principalMinor, flatPercent, termMonths);
  const principalEach = terms.instalmentMinor - terms.interestPerInstalmentMinor;
  return principalMinor - principalEach * BigInt(termMonths - remaining);
}

function irr(P: Dec, A: Dec, n: number): Dec {
  if (A.mul(n).lte(P)) return new D(0);
  let lo = new D(0);
  let hi = new D(1);
  const pv = (r: Dec) => A.mul(new D(1).minus(r.plus(1).pow(-n))).div(r);
  for (let i = 0; i < 200; i++) {
    const mid = lo.plus(hi).div(2);
    if (pv(mid).gt(P)) lo = mid;
    else hi = mid;
  }
  return lo.plus(hi).div(2).toDecimalPlaces(10);
}

function roundMinor(x: Dec): bigint {
  return BigInt(x.toDecimalPlaces(0).toFixed(0));
}

// ---------------------------------------------------------------------------
// Validation into simulation state
// ---------------------------------------------------------------------------
type State = {
  readonly input: DebtInput;
  balance: bigint;
  readonly flat?: FlatTerms & { paid: number; remaining: number };
  readonly ear: Dec;
  readonly baseRate: Dec;
  readonly promoRate: Dec | null;
  paid: bigint;
  interest: bigint;
  fees: bigint;
  readonly start: bigint;
  payoffMonth: number | null;
  payoffDate: IsoDate | null;
  negWarned: boolean;
};

function prepare(plan: PlanInput, warnings: Warning[], excluded: string[]): State[] {
  const out: State[] = [];
  for (const d of plan.debts) {
    if (d.currency !== plan.currency) {
      warnings.push({ code: "currency_mismatch", debtId: d.id });
      excluded.push(d.id);
      continue;
    }
    if ((UNSUPPORTED_RATE_TYPES as readonly string[]).includes(d.rateType)) {
      warnings.push(d.rateType === "unknown" ? { code: "insufficient_information", debtId: d.id, missing: ["rate_type"] } : { code: "unsupported_terms", debtId: d.id, term: d.rateType });
      excluded.push(d.id);
      continue;
    }
    const missing: string[] = [];
    const rate = new D(d.ratePercent || "NaN");
    if (!rate.isFinite() || rate.isNegative()) missing.push("rate");
    if (!Number.isInteger(d.dueDay) || d.dueDay < 1 || d.dueDay > 31) missing.push("due_day");
    if (!isIsoDate(d.asOf)) missing.push("as_of");
    if (d.monthlyFeeMinor < 0n) missing.push("fees");
    const rateType = d.rateType as SupportedRateType;
    if (rateType === "flat") {
      const f = d.flat;
      if (!f || f.principalMinor <= 0n || !Number.isInteger(f.termMonths) || f.termMonths < 1 || !Number.isInteger(f.remainingInstalments) || f.remainingInstalments < 0 || f.remainingInstalments > f.termMonths) missing.push("flat_terms");
    } else {
      if (d.balanceMinor < 0n) missing.push("balance");
      if (d.minimum.kind === "unknown") missing.push("minimum_payment");
      if (d.minimum.kind === "fixed" && d.minimum.amountMinor <= 0n) missing.push("minimum_payment");
      if (d.minimum.kind === "percent") {
        const p = new D(d.minimum.percent || "NaN");
        if (!p.isFinite() || p.lte(0) || p.gt(100) || d.minimum.floorMinor < 0n) missing.push("minimum_payment");
      }
    }
    if (d.promo && (!isIsoDate(d.promo.until) || !new D(d.promo.ratePercent || "NaN").isFinite() || new D(d.promo.ratePercent).isNegative())) missing.push("promo");
    if (d.promo && rateType === "flat") missing.push("promo");
    if (missing.length) {
      warnings.push({ code: "insufficient_information", debtId: d.id, missing });
      excluded.push(d.id);
      continue;
    }
    if (d.minimum.kind === "fixed" && d.minimum.assumed && rateType !== "flat") warnings.push({ code: "assumed_minimum", debtId: d.id });

    if (rateType === "flat") {
      const f = d.flat!;
      const terms = flatTerms(f.principalMinor, d.ratePercent, f.termMonths);
      const paidCount = f.termMonths - f.remainingInstalments;
      const remainingPrincipal = flatOutstandingMinor(f.principalMinor, d.ratePercent, f.termMonths, f.remainingInstalments);
      out.push({
        input: d,
        balance: remainingPrincipal,
        flat: { ...terms, paid: paidCount, remaining: f.remainingInstalments },
        ear: earFromMonthly(terms.monthlyIrr),
        baseRate: terms.monthlyIrr,
        promoRate: null,
        paid: 0n,
        interest: 0n,
        fees: 0n,
        start: remainingPrincipal,
        payoffMonth: remainingPrincipal === 0n ? 0 : null,
        payoffDate: null,
        negWarned: false,
      });
    } else {
      const base = monthlyRate(rateType, d.ratePercent);
      const promo = d.promo ? monthlyRate(rateType, d.promo.ratePercent) : null;
      out.push({
        input: d,
        balance: d.balanceMinor,
        ear: earFromMonthly(base),
        baseRate: base,
        promoRate: promo,
        paid: 0n,
        interest: 0n,
        fees: 0n,
        start: d.balanceMinor,
        payoffMonth: d.balanceMinor === 0n ? 0 : null,
        payoffDate: null,
        negWarned: false,
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Strategy ordering
// ---------------------------------------------------------------------------
function cmpStr(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
/** Plain code-point order (lower-cased name, then name, then id), so ties never depend on the runtime locale. */
function byName(a: State, b: State): number {
  return cmpStr(a.input.name.toLowerCase(), b.input.name.toLowerCase()) || cmpStr(a.input.name, b.input.name) || cmpStr(a.input.id, b.input.id);
}
function cmpBig(a: bigint, b: bigint): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
function snowball(a: State, b: State): number {
  return cmpBig(a.balance, b.balance) || b.ear.comparedTo(a.ear) || byName(a, b);
}
function avalanche(a: State, b: State): number {
  return b.ear.comparedTo(a.ear) || cmpBig(a.balance, b.balance) || byName(a, b);
}

/** Debts that can take extra money this month, in the order the strategy pays them. */
export function targetOrder(states: readonly State[], strategy: Strategy, threshold: bigint): State[] {
  const open = states.filter((s) => !s.flat && s.balance > 0n);
  if (strategy === "snowball") return open.sort(snowball);
  if (strategy === "avalanche") return open.sort(avalanche);
  const quick = open.filter((s) => s.balance <= threshold).sort(snowball);
  const rest = open.filter((s) => s.balance > threshold).sort(avalanche);
  return [...quick, ...rest];
}

// ---------------------------------------------------------------------------
// Simulation
// ---------------------------------------------------------------------------
export function simulate(plan: PlanInput): PlanResult {
  return run(plan, null);
}

/** Options for the minimums-only run behind minimumsDue: no budget, no extra, stop after a date. */
type MinimumsOnly = { readonly until: IsoDate };

function run(plan: PlanInput, minimumsOnly: MinimumsOnly | null): PlanResult {
  exponentOf(plan.currency);
  const warnings: Warning[] = [];
  const excluded: string[] = [];
  const states = prepare(plan, warnings, excluded);
  const threshold = plan.hybridThresholdMinor ?? 0n;
  const rows: ScheduleRow[] = [];
  const payoffOrder: string[] = [];
  let unallocated = 0n;

  for (const s of states) if (s.flat && plan.monthlyBudgetMinor > 0n && !minimumsOnly) warnings.push({ code: "flat_no_extra", debtId: s.input.id });
  for (const s of states) {
    if (s.input.promo && s.balance > 0n) warnings.push({ code: "promo_ends", debtId: s.input.id, date: s.input.promo.until });
  }

  const result = (feasible: boolean, months: number): PlanResult => {
    const done = states.every((s) => s.balance === 0n && (!s.flat || s.flat.remaining === 0));
    const dates = states.map((s) => s.payoffDate).filter((d): d is IsoDate => d !== null);
    return {
      formulaVersion: DEBT_FORMULA_VERSION,
      strategy: plan.strategy,
      currency: plan.currency,
      feasible,
      months,
      payoffDate: feasible && done ? (dates.sort().at(-1) ?? null) : null,
      totalInterestMinor: states.reduce((a, s) => a + s.interest, 0n),
      totalFeesMinor: states.reduce((a, s) => a + s.fees, 0n),
      totalPaidMinor: states.reduce((a, s) => a + s.paid, 0n),
      payoffOrder,
      debts: states.map((s) => ({
        debtId: s.input.id,
        payoffMonth: s.payoffMonth,
        payoffDate: s.payoffDate,
        interestMinor: s.interest,
        feesMinor: s.fees,
        paidMinor: s.paid,
        startingBalanceMinor: s.start,
        effectiveAnnualRate: s.ear.toFixed(10),
      })),
      rows,
      warnings: unallocated > 0n ? [...warnings, { code: "unallocated_budget", amountMinor: unallocated }] : warnings,
      excluded,
    };
  };

  if (plan.monthlyBudgetMinor < 0n) {
    warnings.push({ code: "insufficient_information", debtId: "", missing: ["budget"] });
    return result(false, 0);
  }

  for (let month = 1; month <= MAX_MONTHS; month++) {
    const active = states.filter((s) => s.balance > 0n || (s.flat && s.flat.remaining > 0));
    if (active.length === 0) return result(true, month - 1);
    if (minimumsOnly && active.every((s) => dueDate(s.input.asOf, s.input.dueDay, month) > minimumsOnly.until)) return result(true, month - 1);

    // 1. Interest, fees and the minimum for each debt.
    const work = active.map((s) => {
      const date = dueDate(s.input.asOf, s.input.dueDay, month);
      let rate: Dec;
      let interest: bigint;
      let minimum: bigint;
      const fees = s.input.monthlyFeeMinor;
      if (s.flat) {
        const last = s.flat.remaining === 1;
        interest = last ? s.flat.finalInterestMinor : s.flat.interestPerInstalmentMinor;
        rate = s.flat.monthlyIrr;
        const instalment = last ? s.flat.finalInstalmentMinor : s.flat.instalmentMinor;
        minimum = instalment + fees;
      } else {
        rate = s.promoRate && s.input.promo && date <= s.input.promo.until ? s.promoRate : s.baseRate;
        interest = roundMinor(new D(s.balance.toString()).mul(rate));
        const owedNow = s.balance + interest + fees;
        const m = s.input.minimum;
        if (m.kind === "fixed") minimum = m.amountMinor;
        else if (m.kind === "percent") {
          const pct = roundMinor(new D(owedNow.toString()).mul(new D(m.percent).div(100)));
          minimum = pct > m.floorMinor ? pct : m.floorMinor;
        } else minimum = 0n;
        if (minimum > owedNow) minimum = owedNow;
      }
      const owed = s.flat ? s.balance + interest + fees : s.balance + interest + fees;
      return { s, date, rate, interest, fees, minimum, owed, extra: 0n };
    });

    // 2. Minimums must fit the budget.
    const minimums = work.reduce((a, w) => a + w.minimum, 0n);
    if (!minimumsOnly && minimums > plan.monthlyBudgetMinor) {
      warnings.push({ code: "budget_below_minimums", shortfallMinor: minimums - plan.monthlyBudgetMinor, minimumsMinor: minimums });
      rows.length = 0;
      return result(false, 0);
    }

    // 3. Extra goes to the strategy's targets in order; any left after one is paid off rolls to the next.
    let extra = minimumsOnly ? 0n : plan.monthlyBudgetMinor - minimums;
    const order = targetOrder(
      work.map((w) => w.s),
      plan.strategy,
      threshold,
    );
    for (const t of order) {
      if (extra <= 0n) break;
      const w = work.find((x) => x.s === t)!;
      const room = w.owed - w.minimum;
      const give = room < extra ? room : extra;
      w.extra = give;
      extra -= give;
    }
    unallocated += extra;

    // 4. Post the month.
    for (const w of work) {
      const s = w.s;
      const payment = w.minimum + w.extra;
      const opening = s.balance;
      const closing = s.flat ? opening + w.interest + w.fees - payment : w.owed - payment;
      const principal = payment - w.interest - w.fees;
      if (payment < w.interest + w.fees && !s.negWarned) {
        warnings.push({ code: "negative_amortization", debtId: s.input.id, month });
        s.negWarned = true;
      }
      s.balance = closing < 0n ? 0n : closing;
      s.paid += payment;
      s.interest += w.interest;
      s.fees += w.fees;
      if (s.flat) s.flat.remaining -= 1;
      const finished = s.balance === 0n && (!s.flat || s.flat.remaining === 0);
      if (finished && s.payoffMonth === null) {
        s.payoffMonth = month;
        s.payoffDate = w.date;
        payoffOrder.push(s.input.id);
      }
      rows.push({
        month,
        debtId: s.input.id,
        date: w.date,
        openingMinor: opening,
        interestMinor: w.interest,
        feesMinor: w.fees,
        minimumMinor: w.minimum,
        extraMinor: w.extra,
        paymentMinor: payment,
        principalMinor: principal,
        closingMinor: s.balance,
        reason: finished ? "payoff" : w.extra > 0n ? "target" : "minimum",
        monthlyRate: w.rate.toFixed(10),
      });
    }
  }
  warnings.push({ code: "not_paid_off", months: MAX_MONTHS });
  return result(true, MAX_MONTHS);
}

export type MinimumsDue = {
  /** Minimum payments (with fees, and flat instalments) whose due date falls in [from, to]. */
  totalMinor: bigint;
  items: { debtId: string; date: IsoDate; minimumMinor: bigint }[];
  /** Debts left out because their terms are unsupported or incomplete (see warnings). */
  excluded: readonly string[];
  warnings: Warning[];
};

/**
 * The minimum payments falling due between two dates if only minimums are paid from each debt's
 * as-of date: the same interest, fee and minimum rules as simulate, with no budget and no extra.
 */
export function minimumsDue(currency: string, debts: readonly DebtInput[], from: IsoDate, to: IsoDate): MinimumsDue {
  const r = run({ currency, monthlyBudgetMinor: 0n, strategy: "avalanche", debts: [...debts] }, { until: to });
  const items = r.rows.filter((row) => row.date >= from && row.date <= to).map((row) => ({ debtId: row.debtId, date: row.date, minimumMinor: row.minimumMinor }));
  return { totalMinor: items.reduce((a, i) => a + i.minimumMinor, 0n), items, excluded: r.excluded, warnings: r.warnings.filter((w) => w.code === "insufficient_information" || w.code === "unsupported_terms" || w.code === "currency_mismatch") };
}

/** Runs the three strategies on the same inputs. */
export function compareStrategies(plan: Omit<PlanInput, "strategy">): Record<Strategy, PlanResult> {
  return {
    snowball: simulate({ ...plan, strategy: "snowball" }),
    avalanche: simulate({ ...plan, strategy: "avalanche" }),
    hybrid: simulate({ ...plan, strategy: "hybrid" }),
  };
}
