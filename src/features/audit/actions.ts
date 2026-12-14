"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/dal";
import { isLocale, routing, type Locale } from "@/i18n/routing";
import { fieldErrorsFrom, pickFields, type FormState } from "@/lib/forms";
import { log } from "@/lib/log/logger";
import { todayIn, addDays } from "@/engine/cashflow";
import { AUDIT_FORMULA_VERSION, findingBaseline, IMPORT_MAX_BYTES, IMPORT_MAX_ROWS, mapRows, parseCsv, type Finding, type ImportRow } from "@/engine/audit";
import { toDecimalString, money } from "@/engine/money";
import { getPreferences } from "@/features/settings/queries";
import { amountField } from "@/features/ledger/schemas";
import { getAuditRun, getFindingRecords, getSystemCategoryIds } from "./queries";
import { DECISIONS, ENCODINGS, MAPPING_FIELDS, mappingSchema } from "./schemas";

// The browser never supplies user_id: inserts default to auth.uid(); RLS and composite foreign keys
// keep every account, category, batch and finding the signed-in user's own. The CSV text is parsed
// again on the server for the preview and again for the import: nothing from the browser's own
// parse is trusted.

function localeFrom(form: FormData): Locale {
  const value = form.get("locale_current");
  return isLocale(value) ? value : routing.defaultLocale;
}

async function context(form: FormData) {
  const locale = localeFrom(form);
  await requireUser(locale);
  const prefs = await getPreferences();
  return { locale, today: todayIn(prefs?.timezone ?? "Africa/Cairo"), currency: prefs?.defaultCurrency ?? "EGP", monthStartDay: prefs?.monthStartDay ?? 1 };
}

function refresh(locale: Locale) {
  revalidatePath(`/${locale}/app`, "layout");
}

// ---------------------------------------------------------------------------
// CSV import
// ---------------------------------------------------------------------------
export type PreviewRow = {
  line: number;
  date: string | null;
  direction: "income" | "expense" | null;
  amount: string | null;
  payee: string;
  categoryId: string | null;
  categoryMatched: boolean;
  errors: string[];
  duplicate: boolean;
};

export type ImportState = FormState & {
  preview?: { rows: PreviewRow[]; total: number; valid: number; errors: number; duplicates: number; currency: string };
};

const IMPORT_FIELDS = ["accountId", "fileName", "encoding", "csv", ...MAPPING_FIELDS] as const;

type Prepared =
  | { ok: false; state: ImportState }
  | { ok: true; accountId: string; currency: string; fileName: string; rows: (ImportRow & { categoryId: string | null; categoryMatched: boolean; duplicate: boolean })[]; mappingJson: Record<string, unknown> };

/** Parses, maps and checks the file on the server: categories by name, likely duplicates against the account. */
async function prepareImport(form: FormData, today: string): Promise<Prepared> {
  const raw = pickFields(form, IMPORT_FIELDS);
  const values = { ...raw, csv: "" };
  const fail = (state: Omit<ImportState, "status" | "values">): Prepared => ({ ok: false, state: { status: "error", values, ...state } });
  const accountId = z.uuid().safeParse(raw.accountId);
  if (!accountId.success) return fail({ fieldErrors: { accountId: "ledger.errors.required" } });
  if (raw.csv.length === 0) return fail({ fieldErrors: { file: "audit.errors.file" } });
  if (raw.csv.length > IMPORT_MAX_BYTES) return fail({ fieldErrors: { file: "audit.errors.fileSize" } });
  const encoding = (ENCODINGS as readonly string[]).includes(raw.encoding) ? raw.encoding : "utf-8";
  const mapping = mappingSchema.safeParse(raw);
  if (!mapping.success) return fail({ fieldErrors: fieldErrorsFrom(mapping.error) });

  const supabase = await createClient();
  const { data: account } = await supabase.from("financial_accounts").select("id, currency, archived_at").eq("id", accountId.data).maybeSingle();
  if (!account || account.archived_at) return fail({ fieldErrors: { accountId: "ledger.errors.notFound" } });

  const parsed = parseCsv(raw.csv);
  const body = mapping.data.hasHeader ? parsed.length - 1 : parsed.length;
  if (body <= 0) return fail({ fieldErrors: { file: "audit.errors.empty" } });
  if (body > IMPORT_MAX_ROWS) return fail({ fieldErrors: { file: "audit.errors.tooManyRows" } });
  const mapped = mapRows(parsed, mapping.data, account.currency, today);

  // Categories: an exact name match (ignoring case and spaces) of the right kind, otherwise the
  // default "Other spending" or "Other income".
  const [{ data: cats }, system] = await Promise.all([supabase.from("categories").select("id, kind, name").is("archived_at", null), getSystemCategoryIds()]);
  const norm = (s: string) => s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  const byName = new Map((cats ?? []).map((c) => [`${c.kind}:${norm(c.name)}`, c.id]));
  const fallback = { expense: system.get("other_expense") ?? null, income: system.get("other_income") ?? null };

  // Likely duplicates: an unarchived transaction in this account with the same date, direction and amount.
  const dates = mapped.map((r) => r.date).filter((d): d is string => d !== null).sort();
  const existing = new Set<string>();
  if (dates.length) {
    for (let offset = 0; ; offset += 1000) {
      const { data } = await supabase
        .from("transactions")
        .select("occurred_on, kind, amount_minor")
        .eq("account_id", account.id)
        .is("archived_at", null)
        .in("kind", ["income", "expense"])
        .gte("occurred_on", dates[0]!)
        .lte("occurred_on", dates.at(-1)!)
        .order("id")
        .range(offset, offset + 999);
      for (const t of data ?? []) existing.add(`${t.occurred_on}:${t.kind}:${t.amount_minor}`);
      if (!data || data.length < 1000) break;
    }
  }

  const rows = mapped.map((r) => {
    const matched = r.direction && r.categoryText ? (byName.get(`${r.direction}:${norm(r.categoryText)}`) ?? null) : null;
    return {
      ...r,
      categoryId: r.direction ? (matched ?? fallback[r.direction]) : null,
      categoryMatched: matched !== null,
      duplicate: r.errors.length === 0 && existing.has(`${r.date}:${r.direction}:${r.amountMinor}`),
    };
  });
  const fileName = raw.fileName.trim().slice(0, 200).trim() || "import.csv";
  return { ok: true, accountId: account.id, currency: account.currency, fileName, rows, mappingJson: { ...mapping.data, encoding } };
}

export async function previewImportAction(_prev: ImportState, form: FormData): Promise<ImportState> {
  const { today } = await context(form);
  const p = await prepareImport(form, today);
  if (!p.ok) return p.state;
  const rows: PreviewRow[] = p.rows.map((r) => ({
    line: r.line,
    date: r.date,
    direction: r.direction,
    amount: r.amountMinor === null ? null : toDecimalString(money(r.amountMinor, p.currency)),
    payee: r.payee,
    categoryId: r.categoryId,
    categoryMatched: r.categoryMatched,
    errors: [...r.errors],
    duplicate: r.duplicate,
  }));
  return {
    status: "success",
    values: pickFields(form, ["accountId", "fileName", "encoding", "sig", ...MAPPING_FIELDS] as const),
    preview: {
      rows,
      total: rows.length,
      valid: rows.filter((r) => r.errors.length === 0).length,
      errors: rows.filter((r) => r.errors.length > 0).length,
      duplicates: rows.filter((r) => r.duplicate).length,
      currency: p.currency,
    },
  };
}

export async function confirmImportAction(_prev: ImportState, form: FormData): Promise<ImportState> {
  const { locale, today } = await context(form);
  const p = await prepareImport(form, today);
  if (!p.ok) return p.state;
  // Rows the user left ticked. Rows with errors are never imported; likely duplicates only if ticked.
  const include = new Set(form.getAll("include").map((v) => Number(v)));
  const rows = p.rows.filter((r) => r.errors.length === 0 && r.categoryId !== null && include.has(r.line));
  if (rows.length === 0) return { status: "error", formError: "audit.errors.nothingSelected" };

  const supabase = await createClient();
  const { data: batch, error: batchError } = await supabase
    .from("import_batches")
    .insert({ account_id: p.accountId, file_name: p.fileName, row_count: p.rows.length, imported_count: rows.length })
    .select("id")
    .single();
  if (batchError || !batch) {
    log("error", { event: "audit.import_batch_failed", errorCode: batchError?.code ?? "unknown" });
    return { status: "error", formError: "common.genericError" };
  }
  // One insert statement: all rows are stored or none are.
  const { error } = await supabase.from("transactions").insert(
    rows.map((r) => ({
      account_id: p.accountId,
      currency: p.currency,
      kind: r.direction!,
      amount_minor: Number(r.amountMinor!),
      occurred_on: r.date!,
      status: "actual" as const,
      category_id: r.categoryId!,
      payee: r.payee === "" ? null : r.payee,
      import_batch_id: batch.id,
    })),
  );
  if (error) {
    log("error", { event: "audit.import_rows_failed", errorCode: error.code ?? "unknown" });
    await supabase.rpc("undo_import", { p_batch_id: batch.id });
    return { status: "error", formError: "common.genericError" };
  }

  const mappingName = String(form.get("saveMappingAs") ?? "").trim().slice(0, 60).trim();
  if (mappingName) {
    const { data: same } = await supabase.from("import_mappings").select("id").is("archived_at", null).ilike("name", mappingName.replace(/[\\%_]/g, "\\$&")).maybeSingle();
    const { error: mapError } = same
      ? await supabase.from("import_mappings").update({ mapping: p.mappingJson as never }).eq("id", same.id)
      : await supabase.from("import_mappings").insert({ name: mappingName, mapping: p.mappingJson as never });
    if (mapError) log("error", { event: "audit.mapping_save_failed", errorCode: mapError.code ?? "unknown" });
  }
  log("info", { event: "audit.imported", count: rows.length });
  refresh(locale);
  redirect(`/${locale}/app/audit/import?notice=imported&count=${rows.length}`);
}

export async function undoImportAction(form: FormData): Promise<void> {
  const { locale } = await context(form);
  const id = z.uuid().safeParse(form.get("id"));
  if (id.success) {
    const supabase = await createClient();
    const { error } = await supabase.rpc("undo_import", { p_batch_id: id.data });
    if (error) log("error", { event: "audit.undo_failed", errorCode: error.code ?? "unknown" });
  }
  refresh(locale);
  redirect(`/${locale}/app/audit/import?notice=undone`);
}

export async function archiveMappingAction(form: FormData): Promise<void> {
  const { locale } = await context(form);
  const id = z.uuid().safeParse(form.get("id"));
  if (id.success) {
    const supabase = await createClient();
    const { error } = await supabase.from("import_mappings").update({ archived_at: new Date().toISOString() }).eq("id", id.data);
    if (error) log("error", { event: "audit.mapping_archive_failed", errorCode: error.code ?? "unknown" });
  }
  refresh(locale);
  redirect(`/${locale}/app/audit/import`);
}

// ---------------------------------------------------------------------------
// Findings: the user's decisions
// ---------------------------------------------------------------------------
function detailOf(f: Finding): Record<string, unknown> {
  switch (f.kind) {
    case "recurring":
      return { payeeKey: f.payeeKey, frequency: f.frequency, medianAmountMinor: f.medianAmountMinor.toString(), count: f.transactionIds.length };
    case "bank_fees":
      return { window: f.window, totalMinor: f.totalMinor.toString(), count: f.transactionIds.length };
    case "category_rise":
      return { month: f.month, baselineMinor: f.baselineMinor.toString(), ratio: f.ratio };
    case "duplicate":
      return { transactionIds: f.transactionIds, amountMinor: f.amountMinor.toString() };
  }
}

export async function decideFindingAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { locale, today, currency, monthStartDay } = await context(form);
  const raw = pickFields(form, ["key", "decision", "target"] as const);
  const decision = z.enum(DECISIONS).safeParse(raw.decision);
  if (!decision.success || raw.key.length === 0 || raw.key.length > 300) return { status: "error", formError: "ledger.errors.notFound" };
  const supabase = await createClient();
  const existing = (await getFindingRecords()).find((r) => r.key === raw.key) ?? null;

  if (decision.data === "reopen") {
    if (!existing) return { status: "error", formError: "ledger.errors.notFound" };
    const { error } = await supabase.from("audit_findings").update({ status: "open", snooze_until: null }).eq("id", existing.id);
    if (error) return dbFail(error, "audit.finding_update_failed");
    refresh(locale);
    return { status: "success", message: "audit.decided.reopen" };
  }

  // The finding is found again on the server; the browser only names it.
  const finding = (await getAuditRun(currency, today, monthStartDay)).findings.find((f) => f.key === raw.key);
  if (!finding) return { status: "error", formError: "audit.errors.findingGone" };

  const baseline = findingBaseline(finding);
  let target: bigint | null = null;
  if (decision.data === "accept") {
    if (baseline === null) return { status: "error", formError: "ledger.errors.notFound" };
    const t = amountField(currency, { allowNegative: true, errorKey: "audit.errors.target" }).safeParse(raw.target.trim() === "" ? "x" : raw.target);
    if (!t.success) return { status: "error", fieldErrors: { target: t.error.issues[0]?.message ?? "audit.errors.target" }, values: raw };
    if (t.data.minor < 0n || t.data.minor >= baseline) return { status: "error", fieldErrors: { target: "audit.errors.targetRange" }, values: raw };
    target = t.data.minor;
  }

  const status = decision.data === "accept" ? "accepted" : decision.data === "dismiss" ? "dismissed" : "snoozed";
  const snoozeUntil = status === "snoozed" ? addDays(today, 30) : null;
  const categoryId = "categoryId" in finding ? finding.categoryId : null;
  const fields = {
    status: status as "accepted" | "dismissed" | "snoozed",
    snooze_until: snoozeUntil,
    baseline_minor: baseline === null ? null : Number(baseline),
    target_minor: target === null ? null : Number(target),
    detail: detailOf(finding) as never,
    detector_version: AUDIT_FORMULA_VERSION,
  };
  const { error } = existing
    ? await supabase.from("audit_findings").update(fields).eq("id", existing.id)
    : await supabase.from("audit_findings").insert({ ...fields, key: finding.key, kind: finding.kind, currency, category_id: categoryId });
  if (error) return dbFail(error, "audit.finding_save_failed");
  refresh(locale);
  return { status: "success", message: `audit.decided.${decision.data}` };
}

function dbFail(error: { code?: string }, event: string): FormState {
  log("error", { event, errorCode: error.code ?? "unknown" });
  return { status: "error", formError: "common.genericError" };
}

// ---------------------------------------------------------------------------
// 30-day reduction plans
// ---------------------------------------------------------------------------
export async function createReductionPlanAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { locale, today, currency } = await context(form);
  const accepted = (await getFindingRecords()).filter((r) => r.status === "accepted" && r.currency === currency && r.targetMinor !== null);
  if (accepted.length === 0) return { status: "error", formError: "audit.errors.noAccepted" };
  const supabase = await createClient();
  const { data: plan, error } = await supabase.from("reduction_plans").insert({ start_date: today }).select("id").single();
  if (error || !plan) return dbFail(error ?? {}, "audit.plan_create_failed");
  const { error: itemsError } = await supabase.from("reduction_plan_items").insert(accepted.map((r) => ({ plan_id: plan.id, finding_id: r.id, target_minor: Number(r.targetMinor!) })));
  if (itemsError) {
    await supabase.from("reduction_plans").update({ archived_at: new Date().toISOString() }).eq("id", plan.id);
    return dbFail(itemsError, "audit.plan_items_failed");
  }
  refresh(locale);
  redirect(`/${locale}/app/audit/plans/${plan.id}?notice=created`);
}

export async function archiveReductionPlanAction(form: FormData): Promise<void> {
  const { locale } = await context(form);
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return;
  const supabase = await createClient();
  const { error } = await supabase.from("reduction_plans").update({ archived_at: form.get("archived") === "1" ? new Date().toISOString() : null }).eq("id", id.data);
  if (error) log("error", { event: "audit.plan_archive_failed", errorCode: error.code ?? "unknown" });
  refresh(locale);
  redirect(`/${locale}/app/audit/plans/${id.data}`);
}
