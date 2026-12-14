import { z } from "zod";
import type { DebtInput, PlanInput } from "@/engine/debt";

/**
 * Saved plans store the exact engine input as JSON (bigint as decimal strings), so a saved plan
 * can be re-run later with the same formula version and give identical results.
 */
const big = z.string().regex(/^-?\d{1,16}$/).transform((v) => BigInt(v));
const debt = z.object({
  id: z.string(),
  name: z.string(),
  currency: z.string(),
  balanceMinor: big,
  asOf: z.string(),
  rateType: z.string(),
  ratePercent: z.string(),
  promo: z.object({ ratePercent: z.string(), until: z.string() }).optional(),
  minimum: z.union([
    z.object({ kind: z.literal("fixed"), amountMinor: big, assumed: z.boolean().optional() }),
    z.object({ kind: z.literal("percent"), percent: z.string(), floorMinor: big }),
    z.object({ kind: z.literal("unknown") }),
  ]),
  dueDay: z.number(),
  monthlyFeeMinor: big,
  flat: z.object({ principalMinor: big, termMonths: z.number(), remainingInstalments: z.number() }).optional(),
});
const plan = z.object({
  currency: z.string(),
  monthlyBudgetMinor: big,
  strategy: z.enum(["snowball", "avalanche", "hybrid"]),
  hybridThresholdMinor: big.optional(),
  debts: z.array(debt).max(50),
});

export function toSnapshot(input: PlanInput): Record<string, unknown> {
  return JSON.parse(JSON.stringify(input, (_k, v) => (typeof v === "bigint" ? v.toString() : v))) as Record<string, unknown>;
}

export function fromSnapshot(json: unknown): PlanInput | null {
  const r = plan.safeParse(json);
  if (!r.success) return null;
  return { ...r.data, debts: r.data.debts as unknown as DebtInput[] };
}
