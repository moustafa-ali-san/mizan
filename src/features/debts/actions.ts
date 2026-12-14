"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/dal";
import { isLocale, routing, type Locale } from "@/i18n/routing";
import { fieldErrorsFrom, pickFields, type FormState } from "@/lib/forms";
import { log } from "@/lib/log/logger";
import { todayIn } from "@/engine/cashflow";
import { simulate } from "@/engine/debt";
import { getPreferences } from "@/features/settings/queries";
import { debtSchema, paymentSchema, savePlanSchema } from "./schemas";
import { getDebts, toDebtInput } from "./queries";
import { toSnapshot } from "./snapshot";
import { amountField } from "@/features/ledger/schemas";

// The browser never supplies user_id: inserts default to auth.uid(); RLS and composite foreign keys
// make every referenced debt, account and category the signed-in user's own.

type DbError = { code?: string; message?: string } | null;

function localeFrom(form: FormData): Locale {
  const value = form.get("locale_current");
  return isLocale(value) ? value : routing.defaultLocale;
}

async function context(form: FormData) {
  const locale = localeFrom(form);
  await requireUser(locale);
  const prefs = await getPreferences();
  return { locale, today: todayIn(prefs?.timezone ?? "Africa/Cairo"), currency: prefs?.defaultCurrency ?? "EGP" };
}

function dbError(error: DbError, event: string, values?: Record<string, string>): FormState {
  log("error", { event, errorCode: error?.code ?? "unknown" });
  const msg = error?.message ?? "";
  const base = { status: "error" as const, values };
  if (error?.code === "23505") return { ...base, fieldErrors: { name: "ledger.errors.duplicateName" } };
  if (error?.code === "23514" && msg.includes("credit card")) return { ...base, fieldErrors: { linkedAccountId: "debts.errors.linkedKind" } };
  if (error?.code === "23514" && msg.includes("future")) return { ...base, fieldErrors: { occurredOn: "ledger.errors.futureActual" } };
  if (error?.code === "23514" && msg.includes("archived")) return { ...base, formError: "ledger.errors.archived" };
  if (error?.code === "23514" && msg.includes("transfer")) return { ...base, formError: "debts.errors.linkedPayment" };
  if (error?.code === "23503" || error?.code === "P0002") return { ...base, formError: "ledger.errors.notFound" };
  return { ...base, formError: "common.genericError" };
}

function refresh(locale: Locale) {
  revalidatePath(`/${locale}/app`, "layout");
}

const DEBT_FIELDS = [
  "name", "kind", "balance", "asOf", "rateType", "ratePercent", "promoRatePercent", "promoUntil", "minKind", "minFixed", "minAssumed",
  "minPercent", "minFloor", "dueDay", "monthlyFee", "flatPrincipal", "flatTerm", "flatRemaining", "linkedAccountId",
] as const;

function debtRow(d: z.output<ReturnType<typeof debtSchema>>) {
  return {
    name: d.name,
    kind: d.kind,
    balance_minor: Number(d.balanceMinor),
    as_of: d.asOf,
    rate_type: d.rateType,
    rate_percent: d.ratePercent === null ? null : Number(d.ratePercent),
    promo_rate_percent: d.promo ? Number(d.promo.rate) : null,
    promo_until: d.promo ? d.promo.until : null,
    min_kind: d.minKind,
    min_fixed_minor: d.minFixedMinor === null ? null : Number(d.minFixedMinor),
    min_percent: d.minPercent === null ? null : Number(d.minPercent),
    min_floor_minor: d.minFloorMinor === null ? null : Number(d.minFloorMinor),
    min_assumed: d.minAssumed,
    due_day: d.dueDay,
    monthly_fee_minor: Number(d.monthlyFeeMinor),
    flat_principal_minor: d.flat ? Number(d.flat.principal) : null,
    flat_term_months: d.flat ? d.flat.term : null,
    flat_remaining: d.flat ? d.flat.remaining : null,
    linked_account_id: d.linkedAccountId,
  };
}

export async function createDebtAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { locale, currency } = await context(form);
  const raw = pickFields(form, DEBT_FIELDS);
  const parsed = debtSchema(currency).safeParse(raw);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values: raw };
  const supabase = await createClient();
  const { data, error } = await supabase.from("debts").insert({ ...debtRow(parsed.data), currency }).select("id").single();
  if (error || !data) return dbError(error, "debts.create_failed", raw);
  refresh(locale);
  redirect(`/${locale}/app/debts/${data.id}?notice=created`);
}

export async function updateDebtAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { locale, currency } = await context(form);
  const id = z.uuid().safeParse(form.get("id"));
  const raw = pickFields(form, DEBT_FIELDS);
  if (!id.success) return { status: "error", formError: "ledger.errors.notFound", values: raw };
  const parsed = debtSchema(currency).safeParse(raw);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values: raw };
  const supabase = await createClient();
  const { data, error } = await supabase.from("debts").update(debtRow(parsed.data)).eq("id", id.data).select("id");
  if (error) return dbError(error, "debts.update_failed", raw);
  if (!data?.length) return { status: "error", formError: "ledger.errors.notFound", values: raw };
  refresh(locale);
  return { status: "success", message: "common.saved", values: raw };
}

export async function setDebtArchivedAction(form: FormData): Promise<void> {
  const { locale } = await context(form);
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return;
  const supabase = await createClient();
  const { error } = await supabase
    .from("debts")
    .update({ archived_at: form.get("archived") === "1" ? new Date().toISOString() : null })
    .eq("id", id.data);
  if (error) log("error", { event: "debts.archive_failed", errorCode: error.code ?? "unknown" });
  refresh(locale);
  redirect(`/${locale}/app/debts/${id.data}`);
}

const PAYMENT_FIELDS = ["debtId", "accountId", "amount", "occurredOn", "newBalance", "note"] as const;

export async function recordPaymentAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { locale, currency } = await context(form);
  const raw = pickFields(form, PAYMENT_FIELDS);
  const parsed = paymentSchema(currency).safeParse(raw);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values: raw };
  const p = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_debt_payment", {
    p_debt: p.debtId,
    p_account: p.accountId,
    p_amount_minor: Number(p.amount.minor),
    p_occurred_on: p.occurredOn,
    p_new_balance_minor: Number(p.newBalance.minor),
    p_note: p.note ?? undefined,
  });
  if (error) return dbError(error, "debts.payment_failed", raw);
  refresh(locale);
  redirect(`/${locale}/app/debts/${p.debtId}?notice=paid`);
}

export async function savePlanAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { locale, currency, today } = await context(form);
  const raw = pickFields(form, ["name", "strategy", "budget", "threshold"] as const);
  const parsed = savePlanSchema(currency).safeParse(raw);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values: raw };
  let threshold: bigint | undefined;
  if (parsed.data.strategy === "hybrid") {
    const t = amountField(currency, { allowNegative: true }).safeParse(raw.threshold || "5000");
    if (!t.success || t.data.minor < 0n) return { status: "error", fieldErrors: { threshold: "debts.errors.amount" }, values: raw };
    threshold = t.data.minor;
  }
  const debts = (await getDebts(today)).filter((d) => !d.archived && d.currency === currency);
  const input = { currency, monthlyBudgetMinor: parsed.data.budget.minor, strategy: parsed.data.strategy, hybridThresholdMinor: threshold, debts: debts.map(toDebtInput) };
  const result = simulate(input);
  const summary = {
    feasible: result.feasible,
    months: result.months,
    payoffDate: result.payoffDate,
    totalInterestMinor: result.totalInterestMinor.toString(),
    totalFeesMinor: result.totalFeesMinor.toString(),
    totalPaidMinor: result.totalPaidMinor.toString(),
    warnings: result.warnings.map((w) => w.code),
  };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("debt_plans")
    .insert({
      name: parsed.data.name,
      strategy: parsed.data.strategy,
      currency,
      monthly_budget_minor: Number(parsed.data.budget.minor),
      hybrid_threshold_minor: threshold === undefined ? null : Number(threshold),
      input_snapshot: toSnapshot(input) as never,
      formula_version: result.formulaVersion,
      summary: summary as never,
    })
    .select("id")
    .single();
  if (error || !data) return dbError(error, "debts.plan_save_failed", raw);
  refresh(locale);
  redirect(`/${locale}/app/debts/plans/${data.id}?notice=saved`);
}

export async function setPlanArchivedAction(form: FormData): Promise<void> {
  const { locale } = await context(form);
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return;
  const supabase = await createClient();
  const { error } = await supabase.from("debt_plans").update({ archived_at: form.get("archived") === "1" ? new Date().toISOString() : null }).eq("id", id.data);
  if (error) log("error", { event: "debts.plan_archive_failed", errorCode: error.code ?? "unknown" });
  refresh(locale);
  redirect(`/${locale}/app/debts/plans/${id.data}`);
}
