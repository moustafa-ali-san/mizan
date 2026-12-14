import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { flatOutstandingMinor, type DebtInput, type RateType } from "@/engine/debt";
import { getAccounts } from "@/features/ledger/queries";

// Every query runs as the signed-in user; RLS limits results to their own rows.

export type Debt = {
  id: string;
  name: string;
  kind: "loan" | "credit_card" | "instalment" | "personal" | "other";
  currency: string;
  /** The stored snapshot. For a debt linked to a card account, see effectiveBalanceMinor. */
  balanceMinor: bigint;
  asOf: string;
  rateType: RateType;
  ratePercent: string | null;
  promoRatePercent: string | null;
  promoUntil: string | null;
  minKind: "fixed" | "percent" | "unknown";
  minFixedMinor: bigint | null;
  minPercent: string | null;
  minFloorMinor: bigint | null;
  minAssumed: boolean;
  dueDay: number;
  monthlyFeeMinor: bigint;
  flatPrincipalMinor: bigint | null;
  flatTermMonths: number | null;
  flatRemaining: number | null;
  linkedAccountId: string | null;
  archived: boolean;
  /** Balance used for planning: the linked card account's amount owed (as of today) or the snapshot. */
  effectiveBalanceMinor: bigint;
  effectiveAsOf: string;
  balanceSource: "snapshot" | "account";
};

const COLUMNS =
  "id, name, kind, currency, balance_minor, as_of, rate_type, rate_percent, promo_rate_percent, promo_until, min_kind, min_fixed_minor, min_percent, min_floor_minor, min_assumed, due_day, monthly_fee_minor, flat_principal_minor, flat_term_months, flat_remaining, linked_account_id, archived_at";

type Row = {
  id: string;
  name: string;
  kind: Debt["kind"];
  currency: string;
  balance_minor: number;
  as_of: string;
  rate_type: RateType;
  rate_percent: number | null;
  promo_rate_percent: number | null;
  promo_until: string | null;
  min_kind: Debt["minKind"];
  min_fixed_minor: number | null;
  min_percent: number | null;
  min_floor_minor: number | null;
  min_assumed: boolean;
  due_day: number;
  monthly_fee_minor: number;
  flat_principal_minor: number | null;
  flat_term_months: number | null;
  flat_remaining: number | null;
  linked_account_id: string | null;
  archived_at: string | null;
};

const big = (v: number | null) => (v === null ? null : BigInt(v));
const num = (v: number | null) => (v === null ? null : String(v));

export const getDebts = cache(async (today: string): Promise<Debt[]> => {
  const supabase = await createClient();
  const [{ data, error }, accounts] = await Promise.all([supabase.from("debts").select(COLUMNS).order("name"), getAccounts()]);
  if (error || !data) return [];
  const owed = new Map(accounts.map((a) => [a.id, a.balanceMinor < 0n ? -a.balanceMinor : 0n]));
  return (data as Row[]).map((r) => {
    const linked = r.linked_account_id !== null && owed.has(r.linked_account_id);
    const flatOwed =
      r.rate_type === "flat" && r.flat_principal_minor !== null && r.flat_term_months !== null && r.flat_remaining !== null && r.rate_percent !== null
        ? flatOutstandingMinor(BigInt(r.flat_principal_minor), String(r.rate_percent), r.flat_term_months, r.flat_remaining)
        : null;
    return {
      id: r.id,
      name: r.name,
      kind: r.kind,
      currency: r.currency,
      balanceMinor: BigInt(r.balance_minor),
      asOf: r.as_of,
      rateType: r.rate_type,
      ratePercent: num(r.rate_percent),
      promoRatePercent: num(r.promo_rate_percent),
      promoUntil: r.promo_until,
      minKind: r.min_kind,
      minFixedMinor: big(r.min_fixed_minor),
      minPercent: num(r.min_percent),
      minFloorMinor: big(r.min_floor_minor),
      minAssumed: r.min_assumed,
      dueDay: r.due_day,
      monthlyFeeMinor: BigInt(r.monthly_fee_minor),
      flatPrincipalMinor: big(r.flat_principal_minor),
      flatTermMonths: r.flat_term_months,
      flatRemaining: r.flat_remaining,
      linkedAccountId: r.linked_account_id,
      archived: r.archived_at !== null,
      effectiveBalanceMinor: linked ? owed.get(r.linked_account_id!)! : (flatOwed ?? BigInt(r.balance_minor)),
      effectiveAsOf: linked ? today : r.as_of,
      balanceSource: linked ? "account" : "snapshot",
    };
  });
});

export async function getDebt(id: string, today: string): Promise<Debt | null> {
  return (await getDebts(today)).find((d) => d.id === id) ?? null;
}

export type Payment = { id: string; amountMinor: bigint; occurredOn: string; accountId: string; archived: boolean };

export async function getPayments(debtId: string): Promise<Payment[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("transactions")
    .select("id, amount_minor, occurred_on, account_id, archived_at")
    .eq("debt_id", debtId)
    .order("occurred_on", { ascending: false })
    .limit(200);
  return (data ?? []).map((r) => ({ id: r.id, amountMinor: BigInt(r.amount_minor), occurredOn: r.occurred_on, accountId: r.account_id, archived: r.archived_at !== null }));
}

/** Debt record → engine input. Rates and percentages stay decimal strings. */
export function toDebtInput(d: Debt): DebtInput {
  return {
    id: d.id,
    name: d.name,
    currency: d.currency,
    balanceMinor: d.effectiveBalanceMinor,
    asOf: d.effectiveAsOf,
    rateType: d.rateType,
    ratePercent: d.ratePercent ?? (d.rateType === "zero" ? "0" : ""),
    promo: d.promoRatePercent !== null && d.promoUntil ? { ratePercent: d.promoRatePercent, until: d.promoUntil } : undefined,
    minimum:
      d.minKind === "fixed" && d.minFixedMinor !== null
        ? { kind: "fixed", amountMinor: d.minFixedMinor, assumed: d.minAssumed }
        : d.minKind === "percent" && d.minPercent !== null
          ? { kind: "percent", percent: d.minPercent, floorMinor: d.minFloorMinor ?? 0n }
          : { kind: "unknown" },
    dueDay: d.dueDay,
    monthlyFeeMinor: d.monthlyFeeMinor,
    flat:
      d.rateType === "flat" && d.flatPrincipalMinor !== null && d.flatTermMonths !== null && d.flatRemaining !== null
        ? { principalMinor: d.flatPrincipalMinor, termMonths: d.flatTermMonths, remainingInstalments: d.flatRemaining }
        : undefined,
  };
}

export type SavedPlan = {
  id: string;
  name: string;
  strategy: "snowball" | "avalanche" | "hybrid";
  currency: string;
  budgetMinor: bigint;
  thresholdMinor: bigint | null;
  snapshot: unknown;
  formulaVersion: string;
  summary: Record<string, unknown>;
  createdAt: string;
  archived: boolean;
};

export async function getPlans(): Promise<SavedPlan[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("debt_plans")
    .select("id, name, strategy, currency, monthly_budget_minor, hybrid_threshold_minor, input_snapshot, formula_version, summary, created_at, archived_at")
    .order("created_at", { ascending: false })
    .limit(100);
  return (data ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    strategy: r.strategy,
    currency: r.currency,
    budgetMinor: BigInt(r.monthly_budget_minor),
    thresholdMinor: big(r.hybrid_threshold_minor),
    snapshot: r.input_snapshot,
    formulaVersion: r.formula_version,
    summary: (r.summary ?? {}) as Record<string, unknown>,
    createdAt: r.created_at,
    archived: r.archived_at !== null,
  }));
}

export async function getPlan(id: string): Promise<SavedPlan | null> {
  return (await getPlans()).find((p) => p.id === id) ?? null;
}
