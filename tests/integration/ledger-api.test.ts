/**
 * Stage 2: the financial core through the real public API (PostgREST + Auth).
 * Two users; proves isolation of accounts, categories, transactions, transfers and the balance view,
 * the EGP-only rule, and that a transfer is two consistent legs or nothing.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL as string;
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY as string;
const secret = process.env.SUPABASE_SECRET_KEY as string;

type AppClient = SupabaseClient<Database, "app">;
const opts = { db: { schema: "app" as const }, auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient<Database, "app">(url, secret, opts);
const run = Date.now().toString(36);
const password = "integration-test-1";
const users: { id: string; client: AppClient }[] = [];

async function makeUser(tag: string, locale: "ar" | "en") {
  const email = `it-ledger-${tag}-${run}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { display_name: tag, locale } });
  if (error || !data.user) throw error ?? new Error("createUser failed");
  const client = createClient<Database, "app">(url, publishable, opts);
  const s = await client.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  return { id: data.user.id, client };
}

const a = () => users[0]!;
const b = () => users[1]!;
let aCash = "";
let aBank = "";
let bCash = "";

async function account(c: AppClient, name: string, opening: number) {
  const { data, error } = await c
    .from("financial_accounts")
    .insert({ name, kind: "cash", currency: "EGP", opening_balance_minor: opening, opening_date: "2026-11-01" })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}
async function category(c: AppClient, kind: "income" | "expense") {
  const { data } = await c.from("categories").select("id").eq("kind", kind).limit(1).single();
  return data!.id;
}

beforeAll(async () => {
  users.push(await makeUser("a", "en"), await makeUser("b", "ar"));
  aCash = await account(a().client, "Cash", 100000);
  aBank = await account(a().client, "Bank", 0);
  bCash = await account(b().client, "نقدي", 50000);
});
afterAll(async () => {
  for (const u of users) await admin.auth.admin.deleteUser(u.id);
});

describe("financial core through the public API", () => {
  it("seeds 19 starter categories in the user's language", async () => {
    const { data: ca } = await a().client.from("categories").select("name");
    const { data: cb } = await b().client.from("categories").select("name");
    expect(ca).toHaveLength(19);
    expect(cb).toHaveLength(19);
    expect(ca!.some((r) => r.name === "Food and groceries")).toBe(true);
    expect(cb!.some((r) => /[؀-ۿ]/.test(r.name))).toBe(true);
  });

  it("refuses accounts in currencies other than EGP (D2-3)", async () => {
    const { error } = await a().client
      .from("financial_accounts")
      .insert({ name: "Dollars", kind: "bank", currency: "USD", opening_balance_minor: 0, opening_date: "2026-11-01" });
    expect(error?.code).toBe("23514");
  });

  it("refuses a forged owner on insert", async () => {
    const { error } = await a().client
      .from("financial_accounts")
      .insert({ user_id: b().id, name: "Forged", kind: "cash", currency: "EGP", opening_balance_minor: 0, opening_date: "2026-11-01" } as never);
    expect(error).not.toBeNull();
  });

  it("records income and expense and shows the balance in the view", async () => {
    const income = await category(a().client, "income");
    const expense = await category(a().client, "expense");
    const { error } = await a().client.from("transactions").insert([
      { account_id: aCash, currency: "EGP", kind: "income", amount_minor: 500000, occurred_on: "2026-12-01", status: "actual", category_id: income },
      { account_id: aCash, currency: "EGP", kind: "expense", amount_minor: 120050, occurred_on: "2026-12-02", status: "actual", category_id: expense },
      { account_id: aCash, currency: "EGP", kind: "expense", amount_minor: 30000, occurred_on: "2027-12-30", status: "planned", category_id: expense },
    ]);
    expect(error).toBeNull();
    const { data, error: viewError } = await a().client.from("v_account_balances").select("account_id, actual_balance_minor, planned_net_minor").eq("account_id", aCash).single();
    expect(viewError).toBeNull();
    expect(data).toEqual({ account_id: aCash, actual_balance_minor: "479950", planned_net_minor: "-30000" });
  });

  it("refuses an actual transaction dated in the future", async () => {
    const expense = await category(a().client, "expense");
    const { error } = await a().client
      .from("transactions")
      .insert({ account_id: aCash, currency: "EGP", kind: "expense", amount_minor: 100, occurred_on: "2099-01-01", status: "actual", category_id: expense });
    expect(error?.code).toBe("23514");
  });

  it("refuses using another user's account or category", async () => {
    const bExpense = await category(b().client, "expense");
    const own = await category(a().client, "expense");
    const r1 = await a().client
      .from("transactions")
      .insert({ account_id: bCash, currency: "EGP", kind: "expense", amount_minor: 100, occurred_on: "2026-12-01", status: "actual", category_id: own });
    expect(r1.error?.code).toBe("23503");
    const r2 = await a().client
      .from("transactions")
      .insert({ account_id: aCash, currency: "EGP", kind: "expense", amount_minor: 100, occurred_on: "2026-12-01", status: "actual", category_id: bExpense });
    expect(r2.error?.code).toBe("23503");
  });

  it("creates a transfer as two equal legs that do not count as income or expense", async () => {
    const { data: id, error } = await a().client.rpc("create_transfer", {
      p_from_account: aCash,
      p_to_account: aBank,
      p_out_amount_minor: 200000,
      p_in_amount_minor: 200000,
      p_occurred_on: "2026-12-03",
      p_status: "actual",
      p_note: undefined,
      p_rate: undefined,
      p_rate_source: undefined,
    });
    expect(error).toBeNull();
    const { data: legs, error: legsError } = await a().client.from("transactions").select("kind, amount_minor, account_id").eq("transfer_id", id as string);
    expect(legsError).toBeNull();
    expect([...(legs ?? [])].sort((x, y) => x.kind.localeCompare(y.kind))).toEqual([
      { kind: "transfer_in", amount_minor: 200000, account_id: aBank },
      { kind: "transfer_out", amount_minor: 200000, account_id: aCash },
    ]);
    const { data: bal } = await a().client.from("v_account_balances").select("account_id, actual_balance_minor").in("account_id", [aCash, aBank]).order("name");
    expect(bal).toEqual([
      { account_id: aBank, actual_balance_minor: "200000" },
      { account_id: aCash, actual_balance_minor: "279950" },
    ]);
  });

  it("refuses an unbalanced transfer and leaves nothing behind", async () => {
    const before = await a().client.from("transfers").select("id");
    const { error } = await a().client.rpc("create_transfer", {
      p_from_account: aCash,
      p_to_account: aBank,
      p_out_amount_minor: 100,
      p_in_amount_minor: 99,
      p_occurred_on: "2026-12-03",
      p_status: "actual",
      p_note: undefined,
      p_rate: undefined,
      p_rate_source: undefined,
    });
    expect(error).not.toBeNull();
    const after = await a().client.from("transfers").select("id");
    expect(after.data?.length).toBe(before.data?.length);
  });

  it("refuses a transfer into another user's account", async () => {
    const { error } = await a().client.rpc("create_transfer", {
      p_from_account: aCash,
      p_to_account: bCash,
      p_out_amount_minor: 100,
      p_in_amount_minor: 100,
      p_occurred_on: "2026-12-03",
      p_status: "actual",
      p_note: undefined,
      p_rate: undefined,
      p_rate_source: undefined,
    });
    expect(error).not.toBeNull();
    const { data } = await b().client.from("transactions").select("id");
    expect(data).toEqual([]);
  });

  it("editing one transfer leg alone is refused at commit", async () => {
    const { data: leg } = await a().client.from("transactions").select("id").eq("kind", "transfer_out").limit(1).single();
    const { error } = await a().client.from("transactions").update({ amount_minor: 1 }).eq("id", leg!.id);
    expect(error).not.toBeNull();
  });

  it("each user sees only their own ledger rows, and cannot delete", async () => {
    for (const table of ["financial_accounts", "categories", "transactions", "transfers", "v_account_balances"] as const) {
      const { data, error } = await b().client.from(table as "transactions").select("user_id");
      expect(error).toBeNull();
      expect(data!.length).toBeGreaterThan(table === "transactions" || table === "transfers" ? -1 : 0);
      expect(data!.every((r) => r.user_id === b().id)).toBe(true);
    }
    const { data: none } = await b().client.from("transactions").select("id").eq("account_id", aCash);
    expect(none).toEqual([]);
    const { data: upd } = await b().client.from("financial_accounts").update({ name: "x" }).eq("id", aCash).select();
    expect(upd).toEqual([]);
    const del = await a().client.from("transactions").delete().eq("account_id", aCash);
    expect(del.error?.code).toBe("42501");
  });

  it("the activity log holds actions only, no amounts or names", async () => {
    const { data } = await a().client.from("activity_log").select("*");
    const text = JSON.stringify(data);
    expect(text).toContain("financial_account.created");
    expect(text).not.toContain("479950");
    expect(text).not.toContain("Cash");
  });

  it("anonymous callers get nothing", async () => {
    const anon = createClient<Database, "app">(url, publishable, opts);
    const { data } = await anon.from("financial_accounts").select("id");
    expect(data ?? []).toEqual([]);
  });
});
