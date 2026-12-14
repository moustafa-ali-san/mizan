import Decimal from "decimal.js";
import { money, zero, add, subtract, type Money } from "../money";
import { inPeriod, type IsoDate, type Period } from "./dates";

/**
 * Cash-basis cash flow (calculation spec, section 1).
 *   cash_received(c,p) = sum of actual income in currency c dated within p
 *   cash_paid(c,p)     = sum of actual expenses in c within p - sum of actual refunds in c within p   (D2-2)
 *   net_cash_flow(c,p) = cash_received(c,p) - cash_paid(c,p)
 * Transfers (including currency exchanges) are excluded. Planned items are reported separately.
 * Archived items are ignored. Currencies are never combined.
 */
export const CASHFLOW_FORMULA_VERSION = "cashflow-1.0.0";

export type TransactionKind = "income" | "expense" | "refund" | "transfer_out" | "transfer_in";
export type TransactionStatus = "actual" | "planned";

export type LedgerEntry = {
  readonly id: string;
  readonly accountId: string;
  readonly kind: TransactionKind;
  readonly amountMinor: bigint;
  readonly currency: string;
  readonly occurredOn: IsoDate;
  readonly status: TransactionStatus;
  readonly categoryId: string | null;
  readonly archived: boolean;
};

export type CategoryLine = {
  readonly categoryId: string;
  /** Net amount for the category (expenses minus refunds, or income). */
  readonly amount: Money;
  /**
   * Fraction as a decimal string with 4 places ("0.3333"), or null when unavailable.
   * Denominator: the sum of categories with a positive amount, so shares are 0..1 and add up to 1
   * (a refund for an earlier period cannot push a share past 100%).
   */
  readonly share: string | null;
};

export type CurrencySummary = {
  readonly currency: string;
  readonly received: Money;
  readonly paidGross: Money;
  readonly refunds: Money;
  readonly paid: Money;
  readonly net: Money;
  readonly actualCount: number;
  readonly expenseByCategory: readonly CategoryLine[];
  readonly incomeByCategory: readonly CategoryLine[];
  readonly plannedInflow: Money;
  readonly plannedOutflow: Money;
  readonly plannedCount: number;
};

export type CashFlowSummary = {
  readonly formulaVersion: string;
  readonly period: Period;
  /** One entry per currency that has an actual or planned income, expense or refund in the period. Sorted by code. */
  readonly currencies: readonly CurrencySummary[];
};

const isTransfer = (k: TransactionKind) => k === "transfer_out" || k === "transfer_in";

type Acc = {
  received: Money;
  paidGross: Money;
  refunds: Money;
  actualCount: number;
  expense: Map<string, Money>;
  income: Map<string, Money>;
  plannedInflow: Money;
  plannedOutflow: Money;
  plannedCount: number;
};

function bump(map: Map<string, Money>, key: string, delta: Money) {
  map.set(key, add(map.get(key) ?? zero(delta.currency), delta));
}

export function categoryLines(map: ReadonlyMap<string, Money>): CategoryLine[] {
  const entries = [...map.entries()];
  const positiveTotal = entries.reduce((acc, [, m]) => (m.minor > 0n ? acc + m.minor : acc), 0n);
  return entries
    .map(([categoryId, amount]) => ({
      categoryId,
      amount,
      share:
        positiveTotal > 0n && amount.minor > 0n
          ? new Decimal(amount.minor.toString()).div(positiveTotal.toString()).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4)
          : null,
    }))
    .sort((a, b) => (a.amount.minor === b.amount.minor ? a.categoryId.localeCompare(b.categoryId) : a.amount.minor > b.amount.minor ? -1 : 1));
}

export function summarizeCashFlow(entries: readonly LedgerEntry[], period: Period): CashFlowSummary {
  const byCurrency = new Map<string, Acc>();
  const accFor = (currency: string): Acc => {
    let acc = byCurrency.get(currency);
    if (!acc) {
      acc = {
        received: zero(currency),
        paidGross: zero(currency),
        refunds: zero(currency),
        actualCount: 0,
        expense: new Map(),
        income: new Map(),
        plannedInflow: zero(currency),
        plannedOutflow: zero(currency),
        plannedCount: 0,
      };
      byCurrency.set(currency, acc);
    }
    return acc;
  };

  for (const e of entries) {
    if (e.archived || isTransfer(e.kind) || !inPeriod(e.occurredOn, period)) continue;
    const amount = money(e.amountMinor, e.currency);
    const acc = accFor(e.currency);
    if (e.status === "planned") {
      if (e.kind === "expense") acc.plannedOutflow = add(acc.plannedOutflow, amount);
      else acc.plannedInflow = add(acc.plannedInflow, amount);
      acc.plannedCount++;
      continue;
    }
    acc.actualCount++;
    const cat = e.categoryId ?? "uncategorized";
    if (e.kind === "income") {
      acc.received = add(acc.received, amount);
      bump(acc.income, cat, amount);
    } else if (e.kind === "expense") {
      acc.paidGross = add(acc.paidGross, amount);
      bump(acc.expense, cat, amount);
    } else {
      acc.refunds = add(acc.refunds, amount);
      bump(acc.expense, cat, money(-amount.minor, amount.currency));
    }
  }

  const currencies = [...byCurrency.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, acc]): CurrencySummary => {
      const paid = subtract(acc.paidGross, acc.refunds);
      return {
        currency,
        received: acc.received,
        paidGross: acc.paidGross,
        refunds: acc.refunds,
        paid,
        net: subtract(acc.received, paid),
        actualCount: acc.actualCount,
        expenseByCategory: categoryLines(acc.expense),
        incomeByCategory: categoryLines(acc.income),
        plannedInflow: acc.plannedInflow,
        plannedOutflow: acc.plannedOutflow,
        plannedCount: acc.plannedCount,
      };
    });

  return { formulaVersion: CASHFLOW_FORMULA_VERSION, period, currencies };
}

const INFLOW: ReadonlySet<TransactionKind> = new Set(["income", "refund", "transfer_in"]);

/** Signed effect of one entry on its account's balance. */
export function balanceEffect(e: LedgerEntry): bigint {
  return INFLOW.has(e.kind) ? e.amountMinor : -e.amountMinor;
}

/**
 * Account balance: opening balance + actual inflows - actual outflows, optionally up to `asOf`
 * (inclusive). Opening balance is a starting point, not income (D2-4).
 */
export function accountBalance(openingMinor: bigint, currency: string, entries: readonly LedgerEntry[], asOf?: IsoDate): Money {
  let total = openingMinor;
  for (const e of entries) {
    if (e.archived || e.status !== "actual") continue;
    if (e.currency !== currency) throw new Error(`Entry ${e.id} is in ${e.currency}, account is in ${currency}`);
    if (asOf && e.occurredOn > asOf) continue;
    total += balanceEffect(e);
  }
  return money(total, currency);
}

/** Planned items dated before today: waiting to be confirmed as paid/received, or archived. */
export function unconfirmedPlanned(entries: readonly LedgerEntry[], today: IsoDate): LedgerEntry[] {
  return entries
    .filter((e) => !e.archived && e.status === "planned" && e.occurredOn < today)
    .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn));
}

/** Planned items from today up to and including `until`. */
export function upcomingPlanned(entries: readonly LedgerEntry[], today: IsoDate, until: IsoDate): LedgerEntry[] {
  return entries
    .filter((e) => !e.archived && e.status === "planned" && e.occurredOn >= today && e.occurredOn <= until)
    .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn));
}
