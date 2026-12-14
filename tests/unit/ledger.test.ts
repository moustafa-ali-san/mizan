import { describe, expect, it } from "vitest";
import { resolvePeriod } from "@/features/ledger/period";
import { filterQuery } from "@/features/ledger/filter-query";
import { accountSchema, listFilterSchema, transactionSchema, transferSchema } from "@/features/ledger/schemas";

const A = "6f1c1b7e-2a4e-4c4b-9a55-0b8c6f1d2e3a";
const B = "0e9f6c1a-7b2d-4e8f-9c3a-5d6e7f8a9b0c";
const C = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";

describe("resolvePeriod (D2-6)", () => {
  it("defaults to the current financial month from the start day", () => {
    expect(resolvePeriod({}, "2026-12-07", 1)).toEqual({ preset: "this_month", period: { from: "2026-12-01", to: "2026-12-31" } });
    expect(resolvePeriod({}, "2026-12-07", 25).period).toEqual({ from: "2026-11-25", to: "2026-12-24" });
    expect(resolvePeriod({}, "2026-12-26", 25).period).toEqual({ from: "2026-12-25", to: "2027-01-24" });
  });
  it("handles last month across a year boundary and the calendar year", () => {
    expect(resolvePeriod({ period: "last_month" }, "2026-01-10", 1).period).toEqual({ from: "2025-12-01", to: "2025-12-31" });
    expect(resolvePeriod({ period: "this_year" }, "2026-06-01", 1).period).toEqual({ from: "2026-01-01", to: "2026-12-31" });
  });
  it("accepts a valid custom range and falls back on a bad one", () => {
    expect(resolvePeriod({ period: "custom", from: "2026-02-01", to: "2026-02-28" }, "2026-12-07", 1)).toEqual({ preset: "custom", period: { from: "2026-02-01", to: "2026-02-28" } });
    expect(resolvePeriod({ period: "custom", from: "2026-03-01", to: "2026-02-01" }, "2026-12-07", 1).preset).toBe("this_month");
    expect(resolvePeriod({ period: "custom", from: "2026-02-30", to: "2026-03-01" }, "2026-12-07", 1).preset).toBe("this_month");
    expect(resolvePeriod({ period: "nonsense" }, "2026-12-07", 1).preset).toBe("this_month");
  });
});

describe("ledger schemas", () => {
  const tx = (over: Record<string, string>) =>
    transactionSchema("EGP").safeParse({ kind: "expense", status: "actual", accountId: A, categoryId: B, amount: "12.50", occurredOn: "2026-12-01", note: "", ...over });

  it("parses amounts exactly into minor units, including Arabic-Indic digits", () => {
    const r = tx({ amount: "١٢٣٫٤٥" });
    expect(r.success && r.data.amount.minor).toBe(12345n);
    const r2 = tx({ amount: "1250" });
    expect(r2.success && r2.data.amount.minor).toBe(125000n);
  });
  it("rejects zero, negative, too many decimals, and too large", () => {
    expect(tx({ amount: "0" }).success).toBe(false);
    expect(tx({ amount: "-5" }).success).toBe(false);
    const p = tx({ amount: "1.234" });
    expect(p.success).toBe(false);
    expect(!p.success && p.error.issues[0]?.message).toBe("ledger.errors.amountPrecision");
    expect(tx({ amount: "10000000000000" }).success).toBe(false);
    expect(tx({ amount: "abc" }).success).toBe(false);
  });
  it("rejects bad kinds, ids and dates; empty note becomes null", () => {
    expect(tx({ kind: "transfer_out" }).success).toBe(false);
    expect(tx({ accountId: "not-a-uuid" }).success).toBe(false);
    expect(tx({ occurredOn: "2026-02-30" }).success).toBe(false);
    const ok = tx({ note: "   " });
    expect(ok.success && ok.data.note).toBeNull();
  });
  it("allows a negative or empty opening balance", () => {
    const neg = accountSchema("EGP").safeParse({ name: "Card", kind: "credit_card", openingBalance: "-300", openingDate: "2026-12-01" });
    expect(neg.success && neg.data.openingBalance.minor).toBe(-30000n);
    const empty = accountSchema("EGP").safeParse({ name: "Cash", kind: "cash", openingBalance: "", openingDate: "2026-12-01" });
    expect(empty.success && empty.data.openingBalance.minor).toBe(0n);
    expect(accountSchema("EGP").safeParse({ name: " ", kind: "cash", openingBalance: "1", openingDate: "2026-12-01" }).success).toBe(false);
  });
  it("refuses a transfer to the same account and needs a rate between currencies", () => {
    const base = { fromAccountId: A, toAccountId: C, amount: "100", status: "actual", occurredOn: "2026-12-01", note: "" };
    expect(transferSchema("EGP", "EGP").safeParse(base).success).toBe(true);
    expect(transferSchema("EGP", "EGP").safeParse({ ...base, toAccountId: A }).success).toBe(false);
    expect(transferSchema("EGP", "USD").safeParse(base).success).toBe(false);
    expect(transferSchema("EGP", "USD").safeParse({ ...base, inAmount: "2", rate: "0.02" }).success).toBe(true);
  });
  it("drops unknown filter values instead of failing, and round-trips through the query string", () => {
    const f = listFilterSchema.parse({ from: "2026-12-01", to: "bad", kind: "salary", status: "planned", account: A, page: "2" });
    expect(f).toEqual({ from: "2026-12-01", to: undefined, kind: undefined, status: "planned", account: A, category: undefined, archived: undefined, page: 2 });
    expect(filterQuery(f)).toBe(`?from=2026-12-01&status=planned&account=${A}`);
    expect(filterQuery(f, 3)).toBe(`?from=2026-12-01&status=planned&account=${A}&page=3`);
    expect(filterQuery({})).toBe("");
  });
});
