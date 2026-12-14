import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { accountBalance, balanceEffect, summarizeCashFlow, unconfirmedPlanned, upcomingPlanned, CASHFLOW_FORMULA_VERSION, type LedgerEntry } from "./cashflow";
import { addDays, calendarYearOf, financialMonthOf, InvalidDateError, isIsoDate, previousFinancialMonth, todayIn } from "./dates";
import { BALANCE_CASES, CASHFLOW_CASES, entry } from "./fixtures/cases";

describe("hand-worked cash-flow fixtures", () => {
  it.each(CASHFLOW_CASES.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    const summary = summarizeCashFlow(c.entries, c.period);
    expect(summary.formulaVersion).toBe(CASHFLOW_FORMULA_VERSION);
    expect(summary.currencies.map((s) => s.currency)).toEqual(c.expected.map((e) => e.currency));
    c.expected.forEach((exp, i) => {
      const got = summary.currencies[i]!;
      expect(got.received.minor).toBe(exp.received);
      expect(got.paid.minor).toBe(exp.paid);
      expect(got.net.minor).toBe(exp.net);
      if (exp.refunds !== undefined) expect(got.refunds.minor).toBe(exp.refunds);
      if (exp.plannedInflow !== undefined) expect(got.plannedInflow.minor).toBe(exp.plannedInflow);
      if (exp.plannedOutflow !== undefined) expect(got.plannedOutflow.minor).toBe(exp.plannedOutflow);
      if (exp.expenseShares) expect(Object.fromEntries(got.expenseByCategory.map((l) => [l.categoryId, l.share]))).toEqual(exp.expenseShares);
      if (exp.expenseAmounts) expect(Object.fromEntries(got.expenseByCategory.map((l) => [l.categoryId, l.amount.minor]))).toEqual(exp.expenseAmounts);
      if (exp.incomeShares) expect(Object.fromEntries(got.incomeByCategory.map((l) => [l.categoryId, l.share]))).toEqual(exp.incomeShares);
    });
  });

  it.each(BALANCE_CASES.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    expect(accountBalance(c.opening, "EGP", c.entries, c.asOf).minor).toBe(c.expected);
  });

  it("orders categories by amount, largest first", () => {
    const s = summarizeCashFlow(
      [entry("expense", 1n, "2026-11-01", { categoryId: "small" }), entry("expense", 9n, "2026-11-01", { categoryId: "big" })],
      { from: "2026-11-01", to: "2026-11-30" },
    );
    expect(s.currencies[0]!.expenseByCategory.map((l) => l.categoryId)).toEqual(["big", "small"]);
  });

  it("refuses to fold an entry in another currency into an account balance", () => {
    expect(() => accountBalance(0n, "EGP", [entry("income", 1n, "2026-11-01", { currency: "USD" })])).toThrow(/USD/);
  });
});

describe("planned items", () => {
  const items: LedgerEntry[] = [
    entry("expense", 1n, "2026-11-01", { status: "planned" }),
    entry("expense", 2n, "2026-11-10", { status: "planned" }),
    entry("expense", 3n, "2026-11-20", { status: "planned" }),
    entry("expense", 4n, "2026-12-20", { status: "planned" }),
    entry("expense", 5n, "2026-11-02", { status: "planned", archived: true }),
    entry("expense", 6n, "2026-11-02"),
  ];

  it("unconfirmed = planned and dated before today", () => {
    expect(unconfirmedPlanned(items, "2026-11-10").map((e) => e.amountMinor)).toEqual([1n]);
  });

  it("upcoming = planned from today to the end date, inclusive", () => {
    expect(upcomingPlanned(items, "2026-11-10", "2026-11-20").map((e) => e.amountMinor)).toEqual([2n, 3n]);
  });
});

describe("dates", () => {
  it.each([
    ["2026-11-25", 25, "2026-11-25", "2026-12-24"],
    ["2026-11-24", 25, "2026-10-25", "2026-11-24"],
    ["2026-01-10", 25, "2025-12-25", "2026-01-24"],
    ["2026-12-31", 25, "2026-12-25", "2027-01-24"],
    ["2026-02-15", 1, "2026-02-01", "2026-02-28"],
    ["2028-02-29", 1, "2028-02-01", "2028-02-29"],
    ["2026-03-01", 28, "2026-02-28", "2026-03-27"],
  ])("financial month of %s starting on day %i", (date, start, from, to) => {
    expect(financialMonthOf(date, start)).toEqual({ from, to });
  });

  it("previous financial month", () => {
    expect(previousFinancialMonth({ from: "2027-01-25", to: "2027-02-24" }, 25)).toEqual({ from: "2026-12-25", to: "2027-01-24" });
  });

  it("calendar year and day arithmetic", () => {
    expect(calendarYearOf("2026-06-15")).toEqual({ from: "2026-01-01", to: "2026-12-31" });
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
  });

  it("rejects impossible dates", () => {
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("2026-2-3")).toBe(false);
    expect(() => addDays("2026-13-01", 1)).toThrow(InvalidDateError);
    expect(() => financialMonthOf("2026-01-01", 29)).toThrow(RangeError);
  });

  it("today depends on the user's timezone", () => {
    const instant = new Date("2026-11-30T23:30:00Z");
    expect(todayIn("Africa/Cairo", instant)).toBe("2026-12-01");
    expect(todayIn("America/New_York", instant)).toBe("2026-11-30");
  });

  it("every date belongs to exactly one financial month, and months tile without gaps", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 3650 }), fc.integer({ min: 1, max: 28 }), (offset, start) => {
        const d = addDays("2024-01-01", offset);
        const p = financialMonthOf(d, start);
        expect(d >= p.from && d <= p.to).toBe(true);
        expect(financialMonthOf(addDays(p.to, 1), start).from).toBe(addDays(p.to, 1));
      }),
    );
  });
});

describe("properties", () => {
  const kinds = ["income", "expense", "refund", "transfer_out", "transfer_in"] as const;
  const arbEntry = fc.record({
    kind: fc.constantFrom(...kinds),
    amount: fc.bigInt({ min: 1n, max: 10n ** 12n }),
    day: fc.integer({ min: 1, max: 30 }),
    planned: fc.boolean(),
    archived: fc.boolean(),
  });
  const toEntry = (r: { kind: (typeof kinds)[number]; amount: bigint; day: number; planned: boolean; archived: boolean }) =>
    entry(r.kind, r.amount, `2026-11-${String(r.day).padStart(2, "0")}`, { status: r.planned ? "planned" : "actual", archived: r.archived });
  const NOV = { from: "2026-11-01", to: "2026-11-30" };

  it("net = received - paid, and transfers never change the summary", () => {
    fc.assert(
      fc.property(fc.array(arbEntry, { maxLength: 40 }), (rows) => {
        const all = rows.map(toEntry);
        const noTransfers = all.filter((e) => e.kind !== "transfer_out" && e.kind !== "transfer_in");
        const a = summarizeCashFlow(all, NOV);
        const b = summarizeCashFlow(noTransfers, NOV);
        expect(a).toEqual(b);
        for (const s of a.currencies) expect(s.net.minor).toBe(s.received.minor - s.paid.minor);
      }),
    );
  });

  it("category lines add up to received and paid", () => {
    fc.assert(
      fc.property(fc.array(arbEntry, { maxLength: 40 }), (rows) => {
        for (const s of summarizeCashFlow(rows.map(toEntry), NOV).currencies) {
          expect(s.expenseByCategory.reduce((t, l) => t + l.amount.minor, 0n)).toBe(s.paid.minor);
          expect(s.incomeByCategory.reduce((t, l) => t + l.amount.minor, 0n)).toBe(s.received.minor);
        }
      }),
    );
  });

  it("the final balance equals opening plus the signed sum of actual, live entries", () => {
    fc.assert(
      fc.property(fc.bigInt({ min: -(10n ** 12n), max: 10n ** 12n }), fc.array(arbEntry, { maxLength: 40 }), (opening, rows) => {
        const all = rows.map(toEntry);
        const expected = all.filter((e) => !e.archived && e.status === "actual").reduce((t, e) => t + balanceEffect(e), opening);
        expect(accountBalance(opening, "EGP", all).minor).toBe(expected);
      }),
    );
  });

  it("shares of positive categories add up to 1 within rounding", () => {
    fc.assert(
      fc.property(fc.array(arbEntry, { maxLength: 40 }), (rows) => {
        for (const s of summarizeCashFlow(rows.map(toEntry), NOV).currencies) {
          const shares = s.expenseByCategory.map((l) => l.share).filter((x): x is string => x !== null).map(Number);
          if (shares.length) expect(Math.abs(shares.reduce((a, b) => a + b, 0) - 1)).toBeLessThanOrEqual(0.0001 * shares.length);
        }
      }),
    );
  });
});
