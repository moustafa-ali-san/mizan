import { describe, expect, it } from "vitest";
import { debtSchema, paymentSchema, planQuerySchema } from "@/features/debts/schemas";
import { fromSnapshot, toSnapshot } from "@/features/debts/snapshot";
import { mappingSchema, storedMappingSchema } from "@/features/audit/schemas";
import { transactionSchema } from "@/features/ledger/schemas";
import { simulate, type PlanInput } from "@/engine/debt";

const base = {
  name: "Car loan",
  kind: "loan",
  balance: "10,000",
  asOf: "2026-12-01",
  rateType: "apr_monthly",
  ratePercent: "24",
  promoRatePercent: "",
  promoUntil: "",
  minKind: "fixed",
  minFixed: "500",
  minAssumed: "",
  minPercent: "",
  minFloor: "",
  dueDay: "5",
  monthlyFee: "",
  flatPrincipal: "",
  flatTerm: "",
  flatRemaining: "",
  linkedAccountId: "",
};
const errors = (r: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  Object.fromEntries((r.error?.issues ?? []).map((i) => [String(i.path[0]), i.message]));

describe("debt form schema", () => {
  it("turns a valid debt into exact minor units", () => {
    const r = debtSchema("EGP").safeParse(base);
    expect(r.success).toBe(true);
    expect(r.data).toMatchObject({ balanceMinor: 1000000n, ratePercent: "24", minKind: "fixed", minFixedMinor: 50000n, dueDay: 5, monthlyFeeMinor: 0n, linkedAccountId: null });
  });

  it("refuses rates out of range, a bad due day and a percent minimum over 100", () => {
    expect(errors(debtSchema("EGP").safeParse({ ...base, ratePercent: "1001" }))).toMatchObject({ ratePercent: "debts.errors.rate" });
    expect(errors(debtSchema("EGP").safeParse({ ...base, dueDay: "32" }))).toMatchObject({ dueDay: "debts.errors.dueDay" });
    expect(errors(debtSchema("EGP").safeParse({ ...base, minKind: "percent", minPercent: "150", minFloor: "100" }))).toMatchObject({ minPercent: "debts.errors.percent" });
  });

  it("needs the flat terms for a flat-rate plan and no rate for 0%", () => {
    expect(Object.keys(errors(debtSchema("EGP").safeParse({ ...base, rateType: "flat", ratePercent: "10" })))).toEqual(expect.arrayContaining(["flatPrincipal", "flatTerm", "flatRemaining"]));
    const zero = debtSchema("EGP").safeParse({ ...base, rateType: "zero", ratePercent: "" });
    expect(zero.success && zero.data.ratePercent).toBe("0");
  });

  it("keeps an unsupported rate type without inventing a rate", () => {
    const r = debtSchema("EGP").safeParse({ ...base, rateType: "unknown", ratePercent: "" });
    expect(r.success && r.data.ratePercent).toBeNull();
  });
});

describe("payment schema", () => {
  const p = { debtId: "6f1f7c1e-2d0b-4b4f-9e7a-0d3c1a2b3c4d", accountId: "7f1f7c1e-2d0b-4b4f-9e7a-0d3c1a2b3c4d", amount: "500", occurredOn: "2026-12-05", newBalance: "9,500", note: "" };
  it("requires the balance after the payment instead of guessing interest", () => {
    expect(paymentSchema("EGP").safeParse(p).success).toBe(true);
    expect(errors(paymentSchema("EGP").safeParse({ ...p, newBalance: " " }))).toMatchObject({ newBalance: "debts.errors.newBalance" });
    expect(errors(paymentSchema("EGP").safeParse({ ...p, newBalance: "-1" }))).toMatchObject({ newBalance: "debts.errors.amount" });
  });
});

describe("plan query schema", () => {
  it("drops values it cannot read instead of failing the page", () => {
    expect(planQuerySchema("EGP").parse({ budget: "abc", threshold: "x", strategy: "magic" })).toEqual({ budget: undefined, threshold: undefined, strategy: undefined });
    expect(planQuerySchema("EGP").parse({ budget: "5,000" }).budget?.minor).toBe(500000n);
  });
});

describe("saved plan snapshot", () => {
  const plan: PlanInput = {
    currency: "EGP",
    monthlyBudgetMinor: 300000n,
    strategy: "hybrid",
    hybridThresholdMinor: 500000n,
    debts: [
      { id: "a", name: "Card", currency: "EGP", balanceMinor: 400000n, asOf: "2026-12-01", rateType: "apr_monthly", ratePercent: "30", minimum: { kind: "percent", percent: "5", floorMinor: 20000n }, dueDay: 25, monthlyFeeMinor: 0n },
      { id: "b", name: "Phone", currency: "EGP", balanceMinor: 0n, asOf: "2026-12-01", rateType: "flat", ratePercent: "10", minimum: { kind: "unknown" }, dueDay: 10, monthlyFeeMinor: 0n, flat: { principalMinor: 1200000n, termMonths: 12, remainingInstalments: 10 } },
    ],
  };

  it("round-trips through JSON and re-runs to the same result", () => {
    const json = JSON.parse(JSON.stringify(toSnapshot(plan)));
    const back = fromSnapshot(json);
    expect(back).toEqual(plan);
    expect(simulate(back!)).toEqual(simulate(plan));
  });

  it("refuses a malformed snapshot", () => {
    expect(fromSnapshot({ currency: "EGP", monthlyBudgetMinor: 1.5, strategy: "avalanche", debts: [] })).toBeNull();
    expect(fromSnapshot("nope")).toBeNull();
  });
});

describe("import mapping schema", () => {
  const m = { hasHeader: "1", dateCol: "0", dateFormat: "dmy", amountMode: "signed", amountCol: "2", negativeIs: "expense", debitCol: "", creditCol: "", descCol: "1", catCol: "" };
  it("builds the engine mapping", () => {
    expect(mappingSchema.parse(m)).toEqual({ hasHeader: true, date: 0, dateFormat: "dmy", amount: { mode: "signed", column: 2, negativeIs: "expense" }, description: 1 });
  });
  it("needs both columns for debit and credit, and different ones", () => {
    expect(errors(mappingSchema.safeParse({ ...m, amountMode: "debit_credit" }))).toMatchObject({ debitCol: "audit.errors.column", creditCol: "audit.errors.column" });
    expect(errors(mappingSchema.safeParse({ ...m, amountMode: "debit_credit", debitCol: "3", creditCol: "3" }))).toMatchObject({ creditCol: "audit.errors.column" });
    expect(errors(mappingSchema.safeParse({ ...m, descCol: "x" }))).toMatchObject({ descCol: "audit.errors.column" });
  });
  it("only offers back saved mappings with a known shape", () => {
    expect(storedMappingSchema.safeParse({ ...mappingSchema.parse(m), encoding: "windows-1256" }).success).toBe(true);
    expect(storedMappingSchema.safeParse({ hasHeader: true, date: "0" }).success).toBe(false);
  });
});

describe("transaction payee", () => {
  const tx = { kind: "expense", status: "actual", accountId: "6f1f7c1e-2d0b-4b4f-9e7a-0d3c1a2b3c4d", categoryId: "7f1f7c1e-2d0b-4b4f-9e7a-0d3c1a2b3c4d", amount: "10", occurredOn: "2026-12-01", note: "" };
  it("is optional, trimmed and at most 120 characters", () => {
    expect(transactionSchema("EGP").parse(tx).payee).toBeNull();
    expect(transactionSchema("EGP").parse({ ...tx, payee: "  Vodafone " }).payee).toBe("Vodafone");
    expect(errors(transactionSchema("EGP").safeParse({ ...tx, payee: "x".repeat(121) }))).toMatchObject({ payee: "ledger.errors.payee" });
  });
});
