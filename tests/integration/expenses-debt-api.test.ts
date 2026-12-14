/**
 * Stage 3: debts, payments, plans, imports and audit findings through the real public API.
 * Two users; proves isolation of every new table, that a debt payment is one expense counted once,
 * that a linked card is paid by transfer, and that undoing an import archives its rows.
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
const anon = createClient<Database, "app">(url, publishable, opts);

async function makeUser(tag: string) {
  const email = `it-debt-${tag}-${run}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { display_name: tag, locale: "en" } });
  if (error || !data.user) throw error ?? new Error("createUser failed");
  const client = createClient<Database, "app">(url, publishable, opts);
  const s = await client.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  return { id: data.user.id, client };
}

const a = () => users[0]!;
const b = () => users[1]!;
const ids = { aCash: "", aCard: "", bCash: "", aDebt: "", bDebt: "", aPlan: "", aBatch: "", aFinding: "" };

async function account(c: AppClient, name: string, kind: "cash" | "credit_card") {
  const { data, error } = await c.from("financial_accounts").insert({ name, kind, currency: "EGP", opening_balance_minor: 100000, opening_date: "2026-11-01" }).select("id").single();
  if (error) throw error;
  return data.id;
}

const loan = { kind: "loan" as const, currency: "EGP", balance_minor: 1000000, as_of: "2026-11-01", rate_type: "apr_monthly" as const, rate_percent: 24, min_kind: "fixed" as const, min_fixed_minor: 50000, due_day: 5, monthly_fee_minor: 0 };

beforeAll(async () => {
  users.push(await makeUser("a"), await makeUser("b"));
  ids.aCash = await account(a().client, "Cash", "cash");
  ids.aCard = await account(a().client, "Visa", "credit_card");
  ids.bCash = await account(b().client, "Cash", "cash");
  const da = await a().client.from("debts").insert({ ...loan, name: "Car loan" }).select("id").single();
  const db = await b().client.from("debts").insert({ ...loan, name: "B loan" }).select("id").single();
  if (da.error || db.error) throw da.error ?? db.error;
  ids.aDebt = da.data.id;
  ids.bDebt = db.data.id;
});
afterAll(async () => {
  for (const u of users) await admin.auth.admin.deleteUser(u.id);
});

describe("debts through the public API", () => {
  it("shows each user only their own debts, and nothing without a session", async () => {
    const { data: mine } = await a().client.from("debts").select("id");
    expect(mine!.map((r) => r.id)).toEqual([ids.aDebt]);
    const { data: other } = await a().client.from("debts").select("id").eq("id", ids.bDebt);
    expect(other).toEqual([]);
    const { data: none, error } = await anon.from("debts").select("id");
    expect(error?.code ?? (none?.length === 0 ? "empty" : "rows")).not.toBe("rows");
  });

  it("refuses a forged owner and edits to another user's debt", async () => {
    const forged = await a().client.from("debts").insert({ ...loan, name: "Forged", user_id: b().id } as never);
    expect(forged.error).not.toBeNull();
    const { data } = await a().client.from("debts").update({ name: "Hijacked" }).eq("id", ids.bDebt).select("id");
    expect(data).toEqual([]);
    const del = await a().client.from("debts").delete().eq("id", ids.aDebt);
    expect(del.error?.code).toBe("42501");
  });

  it("refuses a rate type without a rate and a link to a non-card account", async () => {
    const noRate = await a().client.from("debts").insert({ ...loan, name: "No rate", rate_percent: null });
    expect(noRate.error?.code).toBe("23514");
    const notCard = await a().client.from("debts").insert({ ...loan, name: "Linked cash", linked_account_id: ids.aCash });
    expect(notCard.error?.code).toBe("23514");
    const otherUsers = await a().client.from("debts").insert({ ...loan, name: "Linked other", linked_account_id: ids.bCash });
    expect(otherUsers.error?.code).toBe("23503");
  });

  it("records a payment as one expense in Debt payments and moves the balance", async () => {
    const { data: txId, error } = await a().client.rpc("record_debt_payment", { p_debt: ids.aDebt, p_account: ids.aCash, p_amount_minor: 60000, p_occurred_on: "2026-12-05", p_new_balance_minor: 960000 });
    expect(error).toBeNull();
    const { data: tx } = await a().client.from("transactions").select("kind, amount_minor, debt_id, payee, category_id").eq("id", txId as string).single();
    expect(tx).toMatchObject({ kind: "expense", amount_minor: 60000, debt_id: ids.aDebt, payee: "Car loan" });
    const { data: cat } = await a().client.from("categories").select("system_code").eq("id", tx!.category_id!).single();
    expect(cat!.system_code).toBe("debt_payments");
    const { data: all } = await a().client.from("transactions").select("id").eq("debt_id", ids.aDebt);
    expect(all).toHaveLength(1);
    const { data: debt } = await a().client.from("debts").select("balance_minor, as_of").eq("id", ids.aDebt).single();
    expect(debt).toEqual({ balance_minor: 960000, as_of: "2026-12-05" });
  });

  it("refuses paying another user's debt or from another user's account", async () => {
    const other = await a().client.rpc("record_debt_payment", { p_debt: ids.bDebt, p_account: ids.aCash, p_amount_minor: 100, p_occurred_on: "2026-12-05", p_new_balance_minor: 0 });
    expect(other.error?.code).toBe("P0002");
    const fromB = await a().client.rpc("record_debt_payment", { p_debt: ids.aDebt, p_account: ids.bCash, p_amount_minor: 100, p_occurred_on: "2026-12-05", p_new_balance_minor: 0 });
    expect(fromB.error).not.toBeNull();
  });

  it("sends a card-linked debt to a transfer instead of an expense", async () => {
    const { data: card, error } = await a().client.from("debts").insert({ ...loan, kind: "credit_card", name: "Visa debt", linked_account_id: ids.aCard }).select("id").single();
    expect(error).toBeNull();
    const pay = await a().client.rpc("record_debt_payment", { p_debt: card!.id, p_account: ids.aCash, p_amount_minor: 100, p_occurred_on: "2026-12-05", p_new_balance_minor: 0 });
    expect(pay.error?.code).toBe("23514");
  });

  it("stores saved plans with their snapshot and keeps them private", async () => {
    const { data, error } = await a().client
      .from("debt_plans")
      .insert({ name: "Avalanche", strategy: "avalanche", currency: "EGP", monthly_budget_minor: 100000, input_snapshot: { debts: [] }, formula_version: "debt-1.0.0", summary: { months: 0 } })
      .select("id")
      .single();
    expect(error).toBeNull();
    ids.aPlan = data!.id;
    const badVersion = await a().client.from("debt_plans").insert({ name: "Bad", strategy: "avalanche", currency: "EGP", monthly_budget_minor: 1, input_snapshot: {}, formula_version: "v1", summary: {} });
    expect(badVersion.error?.code).toBe("23514");
    const { data: seen } = await b().client.from("debt_plans").select("id").eq("id", ids.aPlan);
    expect(seen).toEqual([]);
  });
});

describe("imports and findings through the public API", () => {
  it("links imported rows to a batch and undoes them by archiving", async () => {
    const { data: batch, error } = await a().client.from("import_batches").insert({ account_id: ids.aCash, file_name: "s.csv", row_count: 2, imported_count: 2 }).select("id").single();
    expect(error).toBeNull();
    ids.aBatch = batch!.id;
    const { data: cat } = await a().client.from("categories").select("id").eq("system_code", "food").single();
    const rows = [1000, 2000].map((amount) => ({ account_id: ids.aCash, currency: "EGP", kind: "expense" as const, amount_minor: amount, occurred_on: "2026-12-01", status: "actual" as const, category_id: cat!.id, payee: "Shop", import_batch_id: ids.aBatch }));
    expect((await a().client.from("transactions").insert(rows)).error).toBeNull();
    expect((await b().client.rpc("undo_import", { p_batch_id: ids.aBatch })).error?.code).toBe("P0002");
    expect((await a().client.rpc("undo_import", { p_batch_id: ids.aBatch })).error).toBeNull();
    const { data: left } = await a().client.from("transactions").select("archived_at").eq("import_batch_id", ids.aBatch);
    expect(left).toHaveLength(2);
    expect(left!.every((r) => r.archived_at !== null)).toBe(true);
  });

  it("refuses importing into another user's account or batch", async () => {
    const forged = await a().client.from("import_batches").insert({ account_id: ids.bCash, file_name: "x.csv", row_count: 0, imported_count: 0 });
    expect(forged.error?.code).toBe("23503");
    const { data: bBatch } = await b().client.from("import_batches").insert({ account_id: ids.bCash, file_name: "b.csv", row_count: 0, imported_count: 0 }).select("id").single();
    const { data: cat } = await a().client.from("categories").select("id").eq("system_code", "food").single();
    const tx = await a().client.from("transactions").insert({ account_id: ids.aCash, currency: "EGP", kind: "expense", amount_minor: 1, occurred_on: "2026-12-01", status: "actual", category_id: cat!.id, import_batch_id: bBatch!.id });
    expect(tx.error?.code).toBe("23503");
  });

  it("keeps findings and reduction plans private and checks an accepted target", async () => {
    const base = { key: "recurring:netflix:x:monthly", kind: "recurring" as const, currency: "EGP", detector_version: "audit-1.0.0" };
    const noTarget = await a().client.from("audit_findings").insert({ ...base, status: "accepted" });
    expect(noTarget.error?.code).toBe("23514");
    const { data, error } = await a().client.from("audit_findings").insert({ ...base, status: "accepted", baseline_minor: 25000, target_minor: 0 }).select("id").single();
    expect(error).toBeNull();
    ids.aFinding = data!.id;
    const { data: plan } = await a().client.from("reduction_plans").insert({ start_date: "2026-12-14" }).select("id").single();
    expect((await a().client.from("reduction_plan_items").insert({ plan_id: plan!.id, finding_id: ids.aFinding, target_minor: 0 })).error).toBeNull();
    expect((await b().client.from("audit_findings").select("id")).data).toEqual([]);
    expect((await b().client.from("reduction_plans").select("id")).data).toEqual([]);
    expect((await b().client.from("reduction_plan_items").insert({ plan_id: plan!.id, finding_id: ids.aFinding, target_minor: 0 })).error?.code).toBe("23503");
  });
});
