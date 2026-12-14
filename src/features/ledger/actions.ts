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
import { getPreferences } from "@/features/settings/queries";
import { accountSchema, categorySchema, renameCategorySchema, transactionSchema, transferSchema } from "./schemas";

// The browser never supplies user_id: inserts default to auth.uid() and RLS + foreign keys
// guarantee every referenced account, category and transfer belongs to the signed-in user.

type DbError = { code?: string; message?: string } | null;

function localeFrom(form: FormData): Locale {
  const value = form.get("locale_current");
  return isLocale(value) ? value : routing.defaultLocale;
}

function idFrom(form: FormData, key = "id"): string | null {
  const parsed = z.uuid().safeParse(form.get(key));
  return parsed.success ? parsed.data : null;
}

function dbError(error: DbError, event: string, values?: Record<string, string>): FormState {
  log("error", { event, errorCode: error?.code ?? "unknown" });
  const msg = error?.message ?? "";
  const base = { status: "error" as const, values };
  if (error?.code === "23514" && msg.includes("future")) return { ...base, fieldErrors: { occurredOn: "ledger.errors.futureActual" } };
  if (error?.code === "23514" && msg.includes("archived")) return { ...base, formError: "ledger.errors.archived" };
  if (error?.code === "23514" && msg.includes("category kind")) return { ...base, fieldErrors: { categoryId: "ledger.errors.categoryKind" } };
  if (error?.code === "23505") return { ...base, fieldErrors: { name: "ledger.errors.duplicateName" } };
  if (error?.code === "23503") return { ...base, formError: "ledger.errors.notFound" };
  return { ...base, formError: "common.genericError" };
}

async function context(form: FormData) {
  const locale = localeFrom(form);
  await requireUser(locale);
  const prefs = await getPreferences();
  const timezone = prefs?.timezone ?? "Africa/Cairo";
  return { locale, prefs, today: todayIn(timezone), currency: prefs?.defaultCurrency ?? "EGP" };
}

function refresh(locale: Locale) {
  revalidatePath(`/${locale}/app`, "layout");
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------
const ACCOUNT_FIELDS = ["name", "kind", "openingBalance", "openingDate"] as const;

export async function createAccountAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { locale, currency } = await context(form);
  const raw = pickFields(form, ACCOUNT_FIELDS);
  const parsed = accountSchema(currency).safeParse(raw);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values: raw };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("financial_accounts")
    .insert({
      name: parsed.data.name,
      kind: parsed.data.kind,
      currency,
      opening_balance_minor: Number(parsed.data.openingBalance.minor),
      opening_date: parsed.data.openingDate,
    })
    .select("id")
    .single();
  if (error || !data) return dbError(error, "ledger.account_create_failed", raw);
  refresh(locale);
  if (form.get("after") === "onboarding") redirect(`/${locale}/app`);
  redirect(`/${locale}/app/accounts/${data.id}?notice=created`);
}

export async function updateAccountAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { locale, currency } = await context(form);
  const id = idFrom(form);
  if (!id) return { status: "error", formError: "ledger.errors.notFound" };
  const raw = pickFields(form, ACCOUNT_FIELDS);
  const supabase = await createClient();
  const { data: account } = await supabase.from("financial_accounts").select("currency").eq("id", id).maybeSingle();
  if (!account) return { status: "error", formError: "ledger.errors.notFound" };
  const parsed = accountSchema(account.currency ?? currency).safeParse(raw);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values: raw };

  const { data, error } = await supabase
    .from("financial_accounts")
    .update({
      name: parsed.data.name,
      kind: parsed.data.kind,
      opening_balance_minor: Number(parsed.data.openingBalance.minor),
      opening_date: parsed.data.openingDate,
    })
    .eq("id", id)
    .select("id");
  if (error) return dbError(error, "ledger.account_update_failed", raw);
  if (!data?.length) return { status: "error", formError: "ledger.errors.notFound" };
  refresh(locale);
  return { status: "success", message: "common.saved" };
}

export async function setAccountArchivedAction(form: FormData): Promise<void> {
  const { locale } = await context(form);
  const id = idFrom(form);
  if (id) {
    const supabase = await createClient();
    const archived = form.get("archived") === "1";
    const { error } = await supabase.from("financial_accounts").update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", id);
    if (error) log("error", { event: "ledger.account_archive_failed", errorCode: error.code });
    refresh(locale);
    redirect(`/${locale}/app/accounts/${id}`);
  }
  redirect(`/${locale}/app/accounts`);
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------
export async function createCategoryAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { locale } = await context(form);
  const raw = pickFields(form, ["kind", "name"] as const);
  const parsed = categorySchema.safeParse(raw);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values: raw };
  const supabase = await createClient();
  const { error } = await supabase.from("categories").insert({ kind: parsed.data.kind, name: parsed.data.name });
  if (error) return dbError(error, "ledger.category_create_failed", raw);
  refresh(locale);
  return { status: "success", message: "ledger.categories.created", values: { _n: crypto.randomUUID() } };
}

export async function renameCategoryAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { locale } = await context(form);
  const raw = pickFields(form, ["id", "name"] as const);
  const parsed = renameCategorySchema.safeParse(raw);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values: raw };
  const supabase = await createClient();
  const { data, error } = await supabase.from("categories").update({ name: parsed.data.name }).eq("id", parsed.data.id).select("id");
  if (error) return dbError(error, "ledger.category_rename_failed", raw);
  if (!data?.length) return { status: "error", formError: "ledger.errors.notFound" };
  refresh(locale);
  return { status: "success", message: "common.saved" };
}

export async function setCategoryArchivedAction(form: FormData): Promise<void> {
  const { locale } = await context(form);
  const id = idFrom(form);
  if (id) {
    const supabase = await createClient();
    const archived = form.get("archived") === "1";
    const { error } = await supabase.from("categories").update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", id);
    if (error) log("error", { event: "ledger.category_archive_failed", errorCode: error.code });
    refresh(locale);
  }
  redirect(`/${locale}/app/settings/categories`);
}

// ---------------------------------------------------------------------------
// Income, expenses and refunds
// ---------------------------------------------------------------------------
const TX_FIELDS = ["kind", "status", "accountId", "categoryId", "amount", "occurredOn", "payee", "note"] as const;

async function accountCurrency(id: string | null): Promise<string | null> {
  if (!id) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("financial_accounts").select("currency").eq("id", id).maybeSingle();
  return data?.currency ?? null;
}

export async function createTransactionAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { locale, today } = await context(form);
  const raw = pickFields(form, TX_FIELDS);
  const currency = await accountCurrency(idFrom(form, "accountId"));
  if (!currency) return { status: "error", fieldErrors: { accountId: "ledger.errors.required" }, values: raw };
  const parsed = transactionSchema(currency).safeParse(raw);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values: raw };
  if (parsed.data.status === "actual" && parsed.data.occurredOn > today) {
    return { status: "error", fieldErrors: { occurredOn: "ledger.errors.futureActual" }, values: raw };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("transactions").insert({
    account_id: parsed.data.accountId,
    currency,
    kind: parsed.data.kind,
    amount_minor: Number(parsed.data.amount.minor),
    occurred_on: parsed.data.occurredOn,
    status: parsed.data.status,
    category_id: parsed.data.categoryId,
    payee: parsed.data.payee,
    note: parsed.data.note,
  });
  if (error) return dbError(error, "ledger.transaction_create_failed", raw);
  refresh(locale);
  if (form.get("again") === "1") return { status: "success", message: "ledger.tx.created", values: { kind: raw.kind, status: raw.status, accountId: raw.accountId, occurredOn: raw.occurredOn, _n: crypto.randomUUID() } };
  redirect(`/${locale}/app/transactions?notice=created`);
}

export async function updateTransactionAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { locale, today } = await context(form);
  const id = idFrom(form);
  const supabase = await createClient();
  const { data: existing } = id ? await supabase.from("transactions").select("kind, transfer_id").eq("id", id).maybeSingle() : { data: null };
  if (!id || !existing || existing.transfer_id) return { status: "error", formError: "ledger.errors.notFound" };
  // The kind never changes after creation (column grants); the stored one is used.
  const raw = { ...pickFields(form, TX_FIELDS), kind: existing.kind };
  const currency = await accountCurrency(idFrom(form, "accountId"));
  if (!currency) return { status: "error", fieldErrors: { accountId: "ledger.errors.required" }, values: raw };
  const parsed = transactionSchema(currency).safeParse(raw);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values: raw };
  if (parsed.data.status === "actual" && parsed.data.occurredOn > today) {
    return { status: "error", fieldErrors: { occurredOn: "ledger.errors.futureActual" }, values: raw };
  }
  const { data, error } = await supabase
    .from("transactions")
    .update({
      account_id: parsed.data.accountId,
      amount_minor: Number(parsed.data.amount.minor),
      occurred_on: parsed.data.occurredOn,
      status: parsed.data.status,
      category_id: parsed.data.categoryId,
      payee: parsed.data.payee,
      note: parsed.data.note,
    })
    .eq("id", id)
    .select("id");
  if (error) return dbError(error, "ledger.transaction_update_failed", raw);
  if (!data?.length) return { status: "error", formError: "ledger.errors.notFound" };
  refresh(locale);
  return { status: "success", message: "common.saved" };
}

/** Confirms a planned income, expense or refund as actual, dated today in the user's timezone. */
export async function confirmPlannedAction(form: FormData): Promise<void> {
  const { locale, today } = await context(form);
  const id = idFrom(form);
  if (id) {
    const supabase = await createClient();
    const { error } = await supabase
      .from("transactions")
      .update({ status: "actual", occurred_on: today })
      .eq("id", id)
      .eq("status", "planned")
      .is("transfer_id", null);
    if (error) log("error", { event: "ledger.transaction_confirm_failed", errorCode: error.code });
    refresh(locale);
    redirect(`/${locale}/app/transactions/${id}`);
  }
  redirect(`/${locale}/app/transactions`);
}

export async function setTransactionArchivedAction(form: FormData): Promise<void> {
  const { locale } = await context(form);
  const id = idFrom(form);
  if (id) {
    const supabase = await createClient();
    const archived = form.get("archived") === "1";
    const { error } = await supabase
      .from("transactions")
      .update({ archived_at: archived ? new Date().toISOString() : null })
      .eq("id", id)
      .is("transfer_id", null);
    if (error) log("error", { event: "ledger.transaction_archive_failed", errorCode: error.code });
    refresh(locale);
    redirect(`/${locale}/app/transactions/${id}`);
  }
  redirect(`/${locale}/app/transactions`);
}

// ---------------------------------------------------------------------------
// Transfers (both legs written together by a database function)
// ---------------------------------------------------------------------------
const TRANSFER_FIELDS = ["fromAccountId", "toAccountId", "amount", "inAmount", "rate", "rateSource", "status", "occurredOn", "note"] as const;

function transferRpcError(error: DbError, event: string, values: Record<string, string>): FormState {
  if (error?.code === "23514" && (error.message ?? "").includes("inconsistent")) {
    log("error", { event, errorCode: error.code });
    return { status: "error", fieldErrors: { toAccountId: "ledger.errors.sameAccount" }, values };
  }
  return dbError(error, event, values);
}

export async function createTransferAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { locale, today } = await context(form);
  const raw = pickFields(form, TRANSFER_FIELDS);
  const [fromCur, toCur] = await Promise.all([accountCurrency(idFrom(form, "fromAccountId")), accountCurrency(idFrom(form, "toAccountId"))]);
  if (!fromCur || !toCur) {
    return { status: "error", fieldErrors: { ...(!fromCur ? { fromAccountId: "ledger.errors.required" } : {}), ...(!toCur ? { toAccountId: "ledger.errors.required" } : {}) }, values: raw };
  }
  const parsed = transferSchema(fromCur, toCur).safeParse(raw);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values: raw };
  if (parsed.data.status === "actual" && parsed.data.occurredOn > today) {
    return { status: "error", fieldErrors: { occurredOn: "ledger.errors.futureActual" }, values: raw };
  }
  const outMinor = parsed.data.amount.minor;
  const inMinor = typeof parsed.data.inAmount === "object" && parsed.data.inAmount ? parsed.data.inAmount.minor : outMinor;
  const exchange = fromCur !== toCur;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_transfer", {
    p_from_account: parsed.data.fromAccountId,
    p_to_account: parsed.data.toAccountId,
    p_out_amount_minor: Number(outMinor),
    p_in_amount_minor: Number(inMinor),
    p_occurred_on: parsed.data.occurredOn,
    p_status: parsed.data.status,
    ...(parsed.data.note ? { p_note: parsed.data.note } : {}),
    // numeric is sent as text so no float rounding touches the rate.
    ...(exchange ? { p_rate: parsed.data.rate as unknown as number, p_rate_source: parsed.data.rateSource || undefined } : {}),
  });
  if (error || !data) return transferRpcError(error, "ledger.transfer_create_failed", raw);
  refresh(locale);
  redirect(`/${locale}/app/transactions?notice=transfer`);
}

export async function updateTransferAction(_prev: FormState, form: FormData): Promise<FormState> {
  const { locale, today } = await context(form);
  const id = idFrom(form);
  const raw = pickFields(form, TRANSFER_FIELDS);
  const supabase = await createClient();
  const { data: legs } = id ? await supabase.from("transactions").select("kind, account_id, currency").eq("transfer_id", id) : { data: null };
  const out = legs?.find((l) => l.kind === "transfer_out");
  const inn = legs?.find((l) => l.kind === "transfer_in");
  if (!id || !out || !inn) return { status: "error", formError: "ledger.errors.notFound" };
  // Accounts of an existing transfer stay as they are; archive it and record a new one to change them.
  const parsed = transferSchema(out.currency, inn.currency).safeParse({ ...raw, fromAccountId: out.account_id, toAccountId: inn.account_id });
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values: raw };
  if (parsed.data.status === "actual" && parsed.data.occurredOn > today) {
    return { status: "error", fieldErrors: { occurredOn: "ledger.errors.futureActual" }, values: raw };
  }
  const outMinor = parsed.data.amount.minor;
  const inMinor = typeof parsed.data.inAmount === "object" && parsed.data.inAmount ? parsed.data.inAmount.minor : outMinor;
  const { error } = await supabase.rpc("update_transfer", {
    p_transfer_id: id,
    p_out_amount_minor: Number(outMinor),
    p_in_amount_minor: Number(inMinor),
    p_occurred_on: parsed.data.occurredOn,
    p_status: parsed.data.status,
    ...(parsed.data.note ? { p_note: parsed.data.note } : {}),
    ...(out.currency !== inn.currency ? { p_rate: parsed.data.rate as unknown as number, p_rate_source: parsed.data.rateSource || undefined } : {}),
  });
  if (error) return transferRpcError(error, "ledger.transfer_update_failed", raw);
  refresh(locale);
  return { status: "success", message: "common.saved" };
}

export async function setTransferArchivedAction(form: FormData): Promise<void> {
  const { locale } = await context(form);
  const id = idFrom(form);
  if (id) {
    const supabase = await createClient();
    const { error } = await supabase.rpc("set_transfer_archived", { p_transfer_id: id, p_archived: form.get("archived") === "1" });
    if (error) log("error", { event: "ledger.transfer_archive_failed", errorCode: error.code });
    refresh(locale);
    redirect(`/${locale}/app/transfers/${id}`);
  }
  redirect(`/${locale}/app/transactions`);
}
