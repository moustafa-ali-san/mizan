import { describe, expect, it } from "vitest";
import fc from "fast-check";
import cases from "./fixtures/cases.json";
import expected from "./fixtures/expected.json";
import { DEBT_FORMULA_VERSION, compareStrategies, dueDate, flatOutstandingMinor, flatTerms, minimumsDue, monthlyRate, simulate, type DebtInput, type PlanInput, type PlanResult } from "./debt";

type Json = Record<string, unknown>;

/** Turns the JSON fixture (amounts as strings) into engine input. */
function toPlan(p: Json): PlanInput {
  const big = (v: unknown) => BigInt(v as string);
  const debts = (p.debts as Json[]).map((d) => {
    const m = d.minimum as Json;
    const minimum = m.kind === "fixed" ? { kind: "fixed" as const, amountMinor: big(m.amountMinor), assumed: m.assumed === true } : m.kind === "percent" ? { kind: "percent" as const, percent: m.percent as string, floorMinor: big(m.floorMinor) } : { kind: "unknown" as const };
    const flat = d.flat as Json | undefined;
    return {
      id: d.id as string,
      name: d.name as string,
      currency: d.currency as string,
      balanceMinor: big(d.balanceMinor),
      asOf: d.asOf as string,
      rateType: d.rateType as DebtInput["rateType"],
      ratePercent: d.ratePercent as string,
      promo: d.promo as DebtInput["promo"],
      minimum,
      dueDay: d.dueDay as number,
      monthlyFeeMinor: big(d.monthlyFeeMinor),
      flat: flat ? { principalMinor: big(flat.principalMinor), termMonths: flat.termMonths as number, remainingInstalments: flat.remainingInstalments as number } : undefined,
    } satisfies DebtInput;
  });
  return {
    currency: p.currency as string,
    monthlyBudgetMinor: big(p.monthlyBudgetMinor),
    strategy: p.strategy as PlanInput["strategy"],
    hybridThresholdMinor: p.hybridThresholdMinor === undefined ? undefined : big(p.hybridThresholdMinor),
    debts,
  };
}

/** Same shape as the Python reference output: bigint as string, no version fields. */
function comparable(r: PlanResult): unknown {
  return JSON.parse(
    JSON.stringify(
      {
        feasible: r.feasible,
        months: r.months,
        payoffDate: r.payoffDate,
        totalInterestMinor: r.totalInterestMinor,
        totalFeesMinor: r.totalFeesMinor,
        totalPaidMinor: r.totalPaidMinor,
        payoffOrder: r.payoffOrder,
        debts: r.debts,
        rows: r.rows,
        warnings: r.warnings,
        excluded: r.excluded,
      },
      (_k, v) => (typeof v === "bigint" ? v.toString() : v),
    ),
  );
}

const byName = new Map((cases as { name: string; plan: Json }[]).map((c) => [c.name, toPlan(c.plan)]));
const plan = (name: string) => byName.get(name)!;

describe("debt engine matches the independent Python reference to the piastre", () => {
  for (const c of cases as { name: string; plan: Json }[]) {
    it(c.name, () => {
      expect(comparable(simulate(toPlan(c.plan)))).toEqual((expected as Record<string, unknown>)[c.name]);
    });
  }
});

describe("debt engine: documented behaviour", () => {
  it("textbook loan: 10,000 at 12% APR with the annuity payment 888.49 is paid off in exactly 12 months", () => {
    const r = simulate(plan("textbook_10000_12apr_12m"));
    expect(r.formulaVersion).toBe(DEBT_FORMULA_VERSION);
    expect(r.months).toBe(12);
    expect(r.rows[0]).toMatchObject({ openingMinor: 1000000n, interestMinor: 10000n, paymentMinor: 88849n, principalMinor: 78849n, closingMinor: 921151n });
    const last = r.rows.at(-1)!;
    expect(last.paymentMinor).toBeLessThanOrEqual(88849n);
    expect(last.paymentMinor).toBeGreaterThan(88800n);
    expect(r.totalInterestMinor).toBe(66186n);
  });

  it("converts rate conventions: 26.82% EAR ≈ 2% a month; 24% APR = 2% a month", () => {
    expect(monthlyRate("apr_monthly", "24").toFixed(10)).toBe("0.0200000000");
    expect(monthlyRate("ear", "26.82").toFixed(4)).toBe("0.0200");
    expect(monthlyRate("monthly", "3.25").toFixed(10)).toBe("0.0325000000");
  });

  it("flat loan: 60,000 at 12% flat for 24 months costs 14,400 interest, instalment 3,100; its true cost is about 21.6% APR (23.8% a year effective)", () => {
    const t = flatTerms(6000000n, "12", 24);
    expect(t.totalInterestMinor).toBe(1440000n);
    expect(t.instalmentMinor).toBe(310000n);
    expect(t.monthlyIrr.mul(12).toFixed(3)).toBe("0.216");
    expect(t.monthlyIrr.plus(1).pow(12).minus(1).toFixed(3)).toBe("0.238");
  });

  it("due dates: day 31 falls on the month's last day, including 29 February in a leap year", () => {
    expect(dueDate("2027-12-31", 31, 1)).toBe("2028-01-31");
    expect(dueDate("2027-12-31", 31, 2)).toBe("2028-02-29");
    expect(dueDate("2026-12-14", 15, 1)).toBe("2026-12-15");
    expect(dueDate("2026-12-15", 15, 1)).toBe("2027-01-15");
    expect(dueDate("2026-12-14", 10, 1)).toBe("2027-01-10");
  });

  it("refuses to schedule when the budget is below the minimums, and says by how much", () => {
    const r = simulate(plan("budget_below_minimums"));
    expect(r.feasible).toBe(false);
    expect(r.rows).toHaveLength(0);
    expect(r.warnings).toContainEqual({ code: "budget_below_minimums", shortfallMinor: 30000n, minimumsMinor: 130000n });
  });

  it("flags negative amortisation, an assumed minimum, and stops at 50 years", () => {
    const r = simulate(plan("negative_amortization"));
    expect(r.warnings.map((w) => w.code)).toEqual(["assumed_minimum", "negative_amortization", "not_paid_off"]);
    expect(r.payoffDate).toBeNull();
    expect(r.months).toBe(600);
  });

  it("never guesses: unsupported, unknown and other-currency debts are excluded with a reason", () => {
    expect(simulate(plan("unsupported_daily")).excluded).toEqual(["a"]);
    expect(simulate(plan("missing_minimum")).warnings[0]).toEqual({ code: "insufficient_information", debtId: "a", missing: ["minimum_payment"] });
    expect(simulate(plan("currency_mismatch")).warnings[0]).toEqual({ code: "currency_mismatch", debtId: "a" });
  });

  it("uses the promotional rate up to its end date, then the normal rate", () => {
    const r = simulate(plan("promo_zero_then_30"));
    expect(r.rows.filter((x) => x.date <= "2027-05-31").every((x) => x.interestMinor === 0n)).toBe(true);
    expect(r.rows.find((x) => x.date > "2027-05-31")!.interestMinor).toBeGreaterThan(0n);
  });

  it("strategies: avalanche pays the least interest; each strategy pays debts in its own documented order", () => {
    const base = plan("mix_hybrid");
    const all = compareStrategies(base);
    expect(all.avalanche.totalInterestMinor).toBeLessThan(all.hybrid.totalInterestMinor);
    expect(all.hybrid.totalInterestMinor).toBeLessThan(all.snowball.totalInterestMinor);
    expect(all.snowball.payoffOrder.slice(0, 3)).toEqual(["friend", "store", "loan"]);
    expect(all.avalanche.payoffOrder[0]).toBe("card");
    expect(all.hybrid.payoffOrder.slice(0, 3)).toEqual(["friend", "store", "card"]);
  });

  it("is deterministic: the same input gives the same output", () => {
    expect(comparable(simulate(plan("mix_hybrid")))).toEqual(comparable(simulate(plan("mix_hybrid"))));
  });
});

describe("debt engine: invariants on random debts", () => {
  const debtArb = fc.record({
    balance: fc.bigInt({ min: 0n, max: 50_000_000n }),
    apr: fc.integer({ min: 0, max: 60 }),
    minimum: fc.bigInt({ min: 100n, max: 2_000_000n }),
    fee: fc.bigInt({ min: 0n, max: 5_000n }),
    due: fc.integer({ min: 1, max: 31 }),
  });
  it("conserves money and never goes below zero", () => {
    fc.assert(
      fc.property(fc.array(debtArb, { minLength: 1, maxLength: 4 }), fc.bigInt({ min: 0n, max: 10_000_000n }), fc.constantFrom("snowball", "avalanche", "hybrid" as const), (ds, budget, strategy) => {
        const debts: DebtInput[] = ds.map((d, i) => ({
          id: `d${i}`,
          name: `Debt ${i}`,
          currency: "EGP",
          balanceMinor: d.balance,
          asOf: "2026-12-14",
          rateType: "apr_monthly",
          ratePercent: String(d.apr),
          minimum: { kind: "fixed", amountMinor: d.minimum },
          dueDay: d.due,
          monthlyFeeMinor: d.fee,
        }));
        const r = simulate({ currency: "EGP", monthlyBudgetMinor: budget, strategy, hybridThresholdMinor: 1_000_000n, debts });
        for (const row of r.rows) {
          expect(row.closingMinor >= 0n).toBe(true);
          expect(row.interestMinor + row.feesMinor + row.principalMinor).toBe(row.paymentMinor);
        }
        const perMonth = new Map<number, bigint>();
        for (const row of r.rows) perMonth.set(row.month, (perMonth.get(row.month) ?? 0n) + row.paymentMinor);
        for (const total of perMonth.values()) expect(total <= budget).toBe(true);
        if (r.feasible && r.payoffDate) {
          const start = r.debts.reduce((a, x) => a + x.startingBalanceMinor, 0n);
          expect(r.totalPaidMinor).toBe(start + r.totalInterestMinor + r.totalFeesMinor);
        }
      }),
      { numRuns: 150 },
    );
  });
});

describe("minimumsDue", () => {
  const card: DebtInput = {
    id: "c",
    name: "Card",
    currency: "EGP",
    balanceMinor: 1000000n,
    asOf: "2027-01-10",
    rateType: "apr_monthly",
    ratePercent: "24",
    minimum: { kind: "percent", percent: "5", floorMinor: 20000n },
    dueDay: 25,
    monthlyFeeMinor: 0n,
  };
  const loan: DebtInput = { ...card, id: "l", name: "Loan", rateType: "zero", ratePercent: "0", minimum: { kind: "fixed", amountMinor: 50000n }, dueDay: 5 };

  it("sums the minimums whose due date falls in the period", () => {
    const r = minimumsDue("EGP", [card, loan], "2027-01-11", "2027-02-10");
    // card: 1,000,000 + 2% interest 20,000 = 1,020,000; 5% = 51,000 on 2027-01-25. loan: 50,000 on 2027-02-05.
    expect(r.items).toEqual([
      { debtId: "c", date: "2027-01-25", minimumMinor: 51000n },
      { debtId: "l", date: "2027-02-05", minimumMinor: 50000n },
    ]);
    expect(r.totalMinor).toBe(101000n);
    expect(r.excluded).toEqual([]);
  });

  it("follows the minimums-only balance into later months", () => {
    const r = minimumsDue("EGP", [card], "2027-02-01", "2027-02-28");
    // after Jan: 1,020,000 - 51,000 = 969,000; Feb: interest 19,380 → 988,380 × 5% = 49,419
    expect(r.items).toEqual([{ debtId: "c", date: "2027-02-25", minimumMinor: 49419n }]);
  });

  it("lists debts it cannot compute instead of guessing", () => {
    const r = minimumsDue("EGP", [{ ...card, minimum: { kind: "unknown" } }, { ...loan, rateType: "daily" }], "2027-01-01", "2027-12-31");
    expect(r.totalMinor).toBe(0n);
    expect([...r.excluded].sort()).toEqual(["c", "l"]);
    expect(r.warnings.map((w) => w.code).sort()).toEqual(["insufficient_information", "unsupported_terms"]);
  });

  it("returns nothing for a period with no due dates", () => {
    expect(minimumsDue("EGP", [card], "2027-01-26", "2027-02-24").totalMinor).toBe(0n);
  });
});

describe("flatOutstandingMinor", () => {
  it("is the principal not yet repaid by instalments", () => {
    // 60,000 at 12% flat over 24: instalment 3,100 = 2,500 principal + 600 interest.
    expect(flatOutstandingMinor(6000000n, "12", 24, 24)).toBe(6000000n);
    expect(flatOutstandingMinor(6000000n, "12", 24, 20)).toBe(6000000n - 4n * 250000n);
    expect(flatOutstandingMinor(6000000n, "12", 24, 0)).toBe(0n);
  });
});
