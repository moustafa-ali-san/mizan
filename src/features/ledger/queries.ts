import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { LedgerEntry, Period, TransactionKind, TransactionStatus } from "@/engine/cashflow";
import type { ListFilter } from "./schemas";

// Every query runs as the signed-in user; RLS limits results to their own rows.

export type Account = {
  id: string;
  name: string;
  kind: "cash" | "bank" | "wallet" | "savings" | "credit_card" | "other";
  currency: string;
  openingMinor: bigint;
  openingDate: string;
  archived: boolean;
  balanceMinor: bigint;
  plannedNetMinor: bigint;
};

export type Category = { id: string; kind: "income" | "expense"; name: string; archived: boolean };

export type TransactionRow = {
  id: string;
  accountId: string;
  kind: TransactionKind;
  amountMinor: bigint;
  currency: string;
  occurredOn: string;
  status: TransactionStatus;
  categoryId: string | null;
  transferId: string | null;
  payee: string | null;
  note: string | null;
  archived: boolean;
};

export type TransferDetail = {
  id: string;
  kind: "same_currency" | "exchange";
  rate: string | null;
  rateSource: string | null;
  out: TransactionRow;
  in: TransactionRow;
};

const TX_COLUMNS = "id, account_id, kind, amount_minor, currency, occurred_on, status, category_id, transfer_id, payee, note, archived_at";

type TxRecord = {
  id: string;
  account_id: string;
  kind: TransactionKind;
  amount_minor: number;
  currency: string;
  occurred_on: string;
  status: string;
  category_id: string | null;
  transfer_id: string | null;
  payee: string | null;
  note: string | null;
  archived_at: string | null;
};

function toRow(r: TxRecord): TransactionRow {
  return {
    id: r.id,
    accountId: r.account_id,
    kind: r.kind,
    amountMinor: BigInt(r.amount_minor),
    currency: r.currency,
    occurredOn: r.occurred_on,
    status: r.status === "planned" ? "planned" : "actual",
    categoryId: r.category_id,
    transferId: r.transfer_id,
    payee: r.payee,
    note: r.note,
    archived: r.archived_at !== null,
  };
}

export function toLedgerEntry(r: TransactionRow): LedgerEntry {
  return {
    id: r.id,
    accountId: r.accountId,
    kind: r.kind,
    amountMinor: r.amountMinor,
    currency: r.currency,
    occurredOn: r.occurredOn,
    status: r.status,
    categoryId: r.categoryId,
    archived: r.archived,
  };
}

export const getAccounts = cache(async (): Promise<Account[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("v_account_balances")
    .select("account_id, name, kind, currency, opening_balance_minor, opening_date, archived_at, actual_balance_minor, planned_net_minor")
    .order("name");
  if (error || !data) return [];
  return data.map((a) => ({
    id: a.account_id as string,
    name: a.name as string,
    kind: a.kind as Account["kind"],
    currency: a.currency as string,
    openingMinor: BigInt(a.opening_balance_minor ?? 0),
    openingDate: a.opening_date as string,
    archived: a.archived_at !== null,
    balanceMinor: BigInt(a.actual_balance_minor ?? "0"),
    plannedNetMinor: BigInt(a.planned_net_minor ?? "0"),
  }));
});

export const getCategories = cache(async (): Promise<Category[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("categories").select("id, kind, name, archived_at, sort_order").order("sort_order").order("name");
  if (error || !data) return [];
  return data.map((c) => ({ id: c.id, kind: c.kind, name: c.name, archived: c.archived_at !== null }));
});

export async function getTransactions(filter: ListFilter, pageSize = 50): Promise<{ rows: TransactionRow[]; hasNext: boolean }> {
  const supabase = await createClient();
  const page = filter.page ?? 1;
  let q = supabase.from("transactions").select(TX_COLUMNS);
  if (filter.from) q = q.gte("occurred_on", filter.from);
  if (filter.to) q = q.lte("occurred_on", filter.to);
  if (filter.kind === "transfer") q = q.in("kind", ["transfer_out", "transfer_in"]);
  else if (filter.kind) q = q.eq("kind", filter.kind);
  if (filter.status) q = q.eq("status", filter.status);
  if (filter.account) q = q.eq("account_id", filter.account);
  if (filter.category) q = q.eq("category_id", filter.category);
  if (!filter.archived) q = q.is("archived_at", null);
  const offset = (page - 1) * pageSize;
  const { data, error } = await q
    .order("occurred_on", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id")
    .range(offset, offset + pageSize);
  if (error || !data) return { rows: [], hasNext: false };
  const rows = (data as TxRecord[]).map(toRow);
  return { rows: rows.slice(0, pageSize), hasNext: rows.length > pageSize };
}

/** Everything the export needs, in pages, capped so one request stays bounded. */
export async function getAllTransactions(filter: ListFilter, cap = 20000): Promise<TransactionRow[]> {
  const out: TransactionRow[] = [];
  for (let page = 1; out.length < cap; page++) {
    const { rows, hasNext } = await getTransactions({ ...filter, page }, 1000);
    out.push(...rows);
    if (!hasNext) break;
  }
  return out.slice(0, cap);
}

/** Non-archived income, expenses, refunds and transfers in a period: input for the cash-flow engine. */
export async function getLedgerEntries(period: Period): Promise<LedgerEntry[]> {
  return (await getTransactionRows(period)).map(toLedgerEntry);
}

/** Every unarchived transaction dated in the period, paged past the API's 1,000-row limit. */
export async function getTransactionRows(period: Period): Promise<TransactionRow[]> {
  const supabase = await createClient();
  const out: TransactionRow[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase
      .from("transactions")
      .select(TX_COLUMNS)
      .is("archived_at", null)
      .gte("occurred_on", period.from)
      .lte("occurred_on", period.to)
      .order("id")
      .range(offset, offset + 999);
    if (error || !data) break;
    out.push(...(data as TxRecord[]).map(toRow));
    if (data.length < 1000) break;
  }
  return out;
}

/** Planned items dated before `today` that were never confirmed or archived. */
export async function getUnconfirmedPlanned(today: string, limit = 20): Promise<TransactionRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("transactions")
    .select(TX_COLUMNS)
    .is("archived_at", null)
    .eq("status", "planned")
    .lt("occurred_on", today)
    .in("kind", ["income", "expense", "refund"])
    .order("occurred_on")
    .limit(limit);
  if (error || !data) return [];
  return (data as TxRecord[]).map(toRow);
}

export async function getTransaction(id: string): Promise<TransactionRow | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("transactions").select(TX_COLUMNS).eq("id", id).maybeSingle();
  if (error || !data) return null;
  return toRow(data as TxRecord);
}

export async function getTransfer(id: string): Promise<TransferDetail | null> {
  const supabase = await createClient();
  const [{ data: t }, { data: legs }] = await Promise.all([
    supabase.from("transfers").select("id, kind, rate, rate_source").eq("id", id).maybeSingle(),
    supabase.from("transactions").select(TX_COLUMNS).eq("transfer_id", id),
  ]);
  if (!t || !legs) return null;
  const rows = (legs as TxRecord[]).map(toRow);
  const out = rows.find((r) => r.kind === "transfer_out");
  const inn = rows.find((r) => r.kind === "transfer_in");
  if (!out || !inn) return null;
  return { id: t.id, kind: t.kind, rate: t.rate === null ? null : String(t.rate), rateSource: t.rate_source, out, in: inn };
}
