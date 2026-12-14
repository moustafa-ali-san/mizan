import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { getTransactionRows } from "@/features/ledger/queries";
import { auditMonths, runAudit, type AuditEntry, type Finding, type MonthTotals } from "@/engine/audit";
import type { ImportMapping } from "@/engine/audit";
import type { Period } from "@/engine/cashflow";

// Every query runs as the signed-in user; RLS limits results to their own rows.

export type AuditRun = {
  months: Period[];
  /** One currency's actual, unarchived income, expenses and refunds from the oldest audit month to today. */
  entries: AuditEntry[];
  findings: Finding[];
  monthly: MonthTotals[];
  feesCategoryId: string | null;
};

/** Category ids by system code (bank_fees, other_expense, other_income, ...). */
export const getSystemCategoryIds = cache(async (): Promise<Map<string, string>> => {
  const supabase = await createClient();
  const { data } = await supabase.from("categories").select("id, system_code").not("system_code", "is", null);
  return new Map((data ?? []).map((r) => [r.system_code as string, r.id]));
});

/** One currency's actual, unarchived income, expenses and refunds in the period. */
export async function getAuditEntries(currency: string, period: Period): Promise<AuditEntry[]> {
  const rows = await getTransactionRows(period);
  return rows
    .filter((r) => r.status === "actual" && r.currency === currency && r.categoryId !== null && (r.kind === "income" || r.kind === "expense" || r.kind === "refund"))
    .map((r) => ({ id: r.id, date: r.occurredOn, accountId: r.accountId, kind: r.kind as AuditEntry["kind"], amountMinor: r.amountMinor, categoryId: r.categoryId!, payee: r.payee }));
}

export const getAuditRun = cache(async (currency: string, today: string, monthStartDay: number): Promise<AuditRun> => {
  const months = auditMonths(today, monthStartDay);
  const [entries, system] = await Promise.all([getAuditEntries(currency, { from: months.at(-1)!.from, to: today }), getSystemCategoryIds()]);
  const feesCategoryId = system.get("bank_fees") ?? null;
  const { findings, monthly } = runAudit({ entries, months, feesCategoryId });
  return { months, entries, findings, monthly, feesCategoryId };
});

export type FindingRecord = {
  id: string;
  key: string;
  kind: Finding["kind"];
  status: "open" | "accepted" | "dismissed" | "snoozed";
  snoozeUntil: string | null;
  currency: string;
  baselineMinor: bigint | null;
  targetMinor: bigint | null;
  categoryId: string | null;
  detail: Record<string, unknown>;
  detectorVersion: string;
  updatedAt: string;
};

export const getFindingRecords = cache(async (): Promise<FindingRecord[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("audit_findings")
    .select("id, key, kind, status, snooze_until, currency, baseline_minor, target_minor, category_id, detail, detector_version, updated_at")
    .order("updated_at", { ascending: false })
    .limit(1000);
  return (data ?? []).map((r) => ({
    id: r.id,
    key: r.key,
    kind: r.kind,
    status: r.status,
    snoozeUntil: r.snooze_until,
    currency: r.currency,
    baselineMinor: r.baseline_minor === null ? null : BigInt(r.baseline_minor),
    targetMinor: r.target_minor === null ? null : BigInt(r.target_minor),
    categoryId: r.category_id,
    detail: (r.detail ?? {}) as Record<string, unknown>,
    detectorVersion: r.detector_version,
    updatedAt: r.updated_at,
  }));
});

export type ImportBatch = { id: string; accountId: string; fileName: string; rowCount: number; importedCount: number; undone: boolean; createdAt: string };

export async function getImportBatches(): Promise<ImportBatch[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("import_batches").select("id, account_id, file_name, row_count, imported_count, undone_at, created_at").order("created_at", { ascending: false }).limit(50);
  return (data ?? []).map((r) => ({ id: r.id, accountId: r.account_id, fileName: r.file_name, rowCount: r.row_count, importedCount: r.imported_count, undone: r.undone_at !== null, createdAt: r.created_at }));
}

export type SavedMapping = { id: string; name: string; mapping: ImportMapping & { encoding?: string } };

export async function getMappings(): Promise<SavedMapping[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("import_mappings").select("id, name, mapping").is("archived_at", null).order("name");
  return (data ?? []).map((r) => ({ id: r.id, name: r.name, mapping: r.mapping as SavedMapping["mapping"] }));
}

export type ReductionPlan = {
  id: string;
  startDate: string;
  archived: boolean;
  createdAt: string;
  items: { findingId: string; targetMinor: bigint }[];
};

export async function getReductionPlans(): Promise<ReductionPlan[]> {
  const supabase = await createClient();
  const [{ data: plans }, { data: items }] = await Promise.all([
    supabase.from("reduction_plans").select("id, start_date, archived_at, created_at").order("created_at", { ascending: false }).limit(50),
    supabase.from("reduction_plan_items").select("plan_id, finding_id, target_minor").limit(2000),
  ]);
  return (plans ?? []).map((p) => ({
    id: p.id,
    startDate: p.start_date,
    archived: p.archived_at !== null,
    createdAt: p.created_at,
    items: (items ?? []).filter((i) => i.plan_id === p.id).map((i) => ({ findingId: i.finding_id, targetMinor: BigInt(i.target_minor) })),
  }));
}
