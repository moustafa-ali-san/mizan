/**
 * Hand-worked cash-flow cases (Stage 2 gate: "cash-flow test cases pass").
 * Expected values were written by hand from the formulas in cashflow.ts before running the engine.
 * Amounts are minor units (EGP piastres unless the currency says otherwise).
 */
import type { LedgerEntry, TransactionKind, TransactionStatus } from "../cashflow";
import type { Period } from "../dates";

let seq = 0;
export function entry(
  kind: TransactionKind,
  amountMinor: bigint,
  occurredOn: string,
  opts: { currency?: string; status?: TransactionStatus; categoryId?: string | null; archived?: boolean; accountId?: string } = {},
): LedgerEntry {
  const isTransfer = kind === "transfer_out" || kind === "transfer_in";
  return {
    id: `t${++seq}`,
    accountId: opts.accountId ?? "bank",
    kind,
    amountMinor,
    currency: opts.currency ?? "EGP",
    occurredOn,
    status: opts.status ?? "actual",
    categoryId: isTransfer ? null : (opts.categoryId ?? (kind === "income" ? "salary" : "food")),
    archived: opts.archived ?? false,
  };
}

export type Expected = {
  currency: string;
  received: bigint;
  paid: bigint;
  refunds?: bigint;
  net: bigint;
  plannedInflow?: bigint;
  plannedOutflow?: bigint;
  expenseShares?: Record<string, string | null>;
  expenseAmounts?: Record<string, bigint>;
  incomeShares?: Record<string, string | null>;
};

export type CashFlowCase = { name: string; period: Period; entries: LedgerEntry[]; expected: Expected[] };

const NOV: Period = { from: "2026-11-01", to: "2026-11-30" };

export const CASHFLOW_CASES: CashFlowCase[] = [
  { name: "01 empty period has no currency lines", period: NOV, entries: [], expected: [] },
  {
    name: "02 one income",
    period: NOV,
    entries: [entry("income", 100000n, "2026-11-15")],
    expected: [{ currency: "EGP", received: 100000n, paid: 0n, net: 100000n }],
  },
  {
    name: "03 one expense with piastres",
    period: NOV,
    entries: [entry("expense", 25050n, "2026-11-15")],
    expected: [{ currency: "EGP", received: 0n, paid: 25050n, net: -25050n }],
  },
  {
    name: "04 income and expense",
    period: NOV,
    entries: [entry("income", 500000n, "2026-11-01"), entry("expense", 120000n, "2026-11-30")],
    expected: [{ currency: "EGP", received: 500000n, paid: 120000n, net: 380000n }],
  },
  {
    name: "05 boundaries are inclusive; outside dates ignored",
    period: NOV,
    entries: [
      entry("income", 1n, "2026-10-31"),
      entry("income", 2n, "2026-12-01"),
      entry("income", 4n, "2026-11-01"),
      entry("income", 8n, "2026-11-30"),
    ],
    expected: [{ currency: "EGP", received: 12n, paid: 0n, net: 12n }],
  },
  {
    name: "06 transfer legs are not income or expense",
    period: NOV,
    entries: [
      entry("income", 100000n, "2026-11-02"),
      entry("transfer_out", 50000n, "2026-11-03"),
      entry("transfer_in", 50000n, "2026-11-03", { accountId: "cash" }),
    ],
    expected: [{ currency: "EGP", received: 100000n, paid: 0n, net: 100000n }],
  },
  {
    name: "07 a period with only transfers has no lines",
    period: NOV,
    entries: [entry("transfer_out", 50000n, "2026-11-03"), entry("transfer_in", 50000n, "2026-11-03", { accountId: "cash" })],
    expected: [],
  },
  {
    name: "08 refund is netted against paid in its category (D2-2)",
    period: NOV,
    entries: [entry("expense", 30000n, "2026-11-05"), entry("refund", 5000n, "2026-11-09")],
    expected: [{ currency: "EGP", received: 0n, paid: 25000n, refunds: 5000n, net: -25000n, expenseAmounts: { food: 25000n } }],
  },
  {
    name: "09 refund for an earlier purchase makes paid negative and net positive",
    period: NOV,
    entries: [entry("expense", 10000n, "2026-10-20"), entry("refund", 10000n, "2026-11-02")],
    expected: [{ currency: "EGP", received: 0n, paid: -10000n, refunds: 10000n, net: 10000n, expenseShares: { food: null } }],
  },
  {
    name: "10 planned items stay out of actual totals",
    period: NOV,
    entries: [entry("income", 500000n, "2026-11-25", { status: "planned" }), entry("expense", 10000n, "2026-11-04")],
    expected: [{ currency: "EGP", received: 0n, paid: 10000n, net: -10000n, plannedInflow: 500000n, plannedOutflow: 0n }],
  },
  {
    name: "11 archived items are ignored",
    period: NOV,
    entries: [entry("expense", 99900n, "2026-11-04", { archived: true }), entry("expense", 100n, "2026-11-04")],
    expected: [{ currency: "EGP", received: 0n, paid: 100n, net: -100n }],
  },
  {
    name: "12 two currencies are never combined",
    period: NOV,
    entries: [entry("income", 10000n, "2026-11-04"), entry("expense", 5000n, "2026-11-04", { currency: "USD", accountId: "usd" })],
    expected: [
      { currency: "EGP", received: 10000n, paid: 0n, net: 10000n },
      { currency: "USD", received: 0n, paid: 5000n, net: -5000n },
    ],
  },
  {
    name: "13 currency exchange: legs excluded, fee is an expense",
    period: NOV,
    entries: [
      entry("transfer_out", 483600n, "2026-11-10"),
      entry("transfer_in", 10000n, "2026-11-10", { currency: "USD", accountId: "usd" }),
      entry("expense", 1500n, "2026-11-10", { categoryId: "bank_fees" }),
    ],
    expected: [{ currency: "EGP", received: 0n, paid: 1500n, net: -1500n, expenseAmounts: { bank_fees: 1500n } }],
  },
  {
    name: "14 credit card: purchase counts once, repayment is a transfer (D-005)",
    period: NOV,
    entries: [
      entry("expense", 200000n, "2026-11-06", { accountId: "card", categoryId: "shopping" }),
      entry("transfer_out", 200000n, "2026-11-28", { accountId: "bank" }),
      entry("transfer_in", 200000n, "2026-11-28", { accountId: "card" }),
    ],
    expected: [{ currency: "EGP", received: 0n, paid: 200000n, net: -200000n }],
  },
  {
    name: "15 category shares",
    period: NOV,
    entries: [entry("expense", 30000n, "2026-11-06", { categoryId: "food" }), entry("expense", 70000n, "2026-11-07", { categoryId: "housing" })],
    expected: [{ currency: "EGP", received: 0n, paid: 100000n, net: -100000n, expenseShares: { housing: "0.7000", food: "0.3000" } }],
  },
  {
    name: "16 shares round half up to 4 places",
    period: NOV,
    entries: [
      entry("expense", 100n, "2026-11-06", { categoryId: "a" }),
      entry("expense", 100n, "2026-11-06", { categoryId: "b" }),
      entry("expense", 100n, "2026-11-06", { categoryId: "c" }),
    ],
    expected: [{ currency: "EGP", received: 0n, paid: 300n, net: -300n, expenseShares: { a: "0.3333", b: "0.3333", c: "0.3333" } }],
  },
  {
    name: "17 zero paid after a full refund: shares unavailable",
    period: NOV,
    entries: [entry("expense", 10000n, "2026-11-06"), entry("refund", 10000n, "2026-11-08")],
    expected: [{ currency: "EGP", received: 0n, paid: 0n, refunds: 10000n, net: 0n, expenseShares: { food: null } }],
  },
  {
    name: "18 income by category",
    period: NOV,
    entries: [entry("income", 900000n, "2026-11-25", { categoryId: "salary" }), entry("income", 100000n, "2026-11-12", { categoryId: "freelance" })],
    expected: [{ currency: "EGP", received: 1000000n, paid: 0n, net: 1000000n, incomeShares: { salary: "0.9000", freelance: "0.1000" } }],
  },
  {
    name: "19 financial month from day 25",
    period: { from: "2026-11-25", to: "2026-12-24" },
    entries: [
      entry("income", 1n, "2026-11-24"),
      entry("income", 2n, "2026-11-25"),
      entry("income", 4n, "2026-12-24"),
      entry("income", 8n, "2026-12-25"),
    ],
    expected: [{ currency: "EGP", received: 6n, paid: 0n, net: 6n }],
  },
  {
    name: "20 financial month across the year end",
    period: { from: "2026-12-25", to: "2027-01-24" },
    entries: [entry("expense", 1n, "2026-12-31"), entry("expense", 2n, "2027-01-24"), entry("expense", 4n, "2027-01-25")],
    expected: [{ currency: "EGP", received: 0n, paid: 3n, net: -3n }],
  },
  {
    name: "21 leap day is inside February 2028",
    period: { from: "2028-02-01", to: "2028-02-29" },
    entries: [entry("income", 5n, "2028-02-29"), entry("income", 7n, "2028-03-01")],
    expected: [{ currency: "EGP", received: 5n, paid: 0n, net: 5n }],
  },
  {
    name: "22 totals beyond 2^53 stay exact",
    period: NOV,
    entries: Array.from({ length: 20 }, () => entry("income", 900000000000000n, "2026-11-10")),
    expected: [{ currency: "EGP", received: 18000000000000000n, paid: 0n, net: 18000000000000000n }],
  },
  {
    name: "23 three-decimal currency",
    period: NOV,
    entries: [entry("income", 1234n, "2026-11-10", { currency: "KWD", accountId: "kwd" })],
    expected: [{ currency: "KWD", received: 1234n, paid: 0n, net: 1234n }],
  },
  {
    name: "24 a currency with only planned items still shows its plan",
    period: NOV,
    entries: [entry("expense", 7000n, "2026-11-20", { currency: "USD", status: "planned", accountId: "usd" })],
    expected: [{ currency: "USD", received: 0n, paid: 0n, net: 0n, plannedInflow: 0n, plannedOutflow: 7000n }],
  },
  {
    name: "25 planned transfers are ignored too",
    period: NOV,
    entries: [entry("transfer_out", 7000n, "2026-11-20", { status: "planned" }), entry("transfer_in", 7000n, "2026-11-20", { status: "planned", accountId: "cash" })],
    expected: [],
  },
  {
    name: "26 no float drift: 0.10 three times is 0.30",
    period: NOV,
    entries: [entry("expense", 10n, "2026-11-01"), entry("expense", 10n, "2026-11-02"), entry("expense", 10n, "2026-11-03")],
    expected: [{ currency: "EGP", received: 0n, paid: 30n, net: -30n }],
  },
  {
    name: "27 refund in a category with no spending this period: shares use positive categories only",
    period: NOV,
    entries: [entry("expense", 20000n, "2026-11-06", { categoryId: "food" }), entry("refund", 5000n, "2026-11-07", { categoryId: "housing" })],
    expected: [
      {
        currency: "EGP",
        received: 0n,
        paid: 15000n,
        refunds: 5000n,
        net: -15000n,
        expenseAmounts: { food: 20000n, housing: -5000n },
        expenseShares: { food: "1.0000", housing: null },
      },
    ],
  },
];

export type BalanceCase = { name: string; opening: bigint; entries: LedgerEntry[]; asOf?: string; expected: bigint };

export const BALANCE_CASES: BalanceCase[] = [
  {
    name: "28 balance = opening + actual inflows - actual outflows; planned and archived ignored",
    opening: 100000n,
    entries: [
      entry("income", 50000n, "2026-11-01"),
      entry("expense", 20000n, "2026-11-02"),
      entry("transfer_out", 30000n, "2026-11-03"),
      entry("expense", 10000n, "2026-11-04", { status: "planned" }),
      entry("income", 99900n, "2026-11-05", { archived: true }),
    ],
    expected: 100000n,
  },
  {
    name: "29 balance as of a date ignores later entries",
    opening: 0n,
    entries: [entry("income", 100n, "2026-11-01"), entry("income", 200n, "2026-11-02"), entry("refund", 400n, "2026-11-03")],
    asOf: "2026-11-02",
    expected: 300n,
  },
  {
    name: "30 credit card opened below zero, purchase, then repaid to zero",
    opening: -50000n,
    entries: [entry("expense", 10000n, "2026-11-02", { accountId: "card" }), entry("transfer_in", 60000n, "2026-11-28", { accountId: "card" })],
    expected: 0n,
  },
];
