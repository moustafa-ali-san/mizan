/**
 * Proves isolation through the real public API (PostgREST + Auth), the same path a browser uses.
 * Needs the local Supabase stack. The secret key is used only here, to create and delete test users.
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
const users: { id: string; email: string; client: AppClient }[] = [];
const password = "integration-test-1";

async function makeUser(tag: string) {
  const email = `it-${tag}-${run}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: `User ${tag}`, locale: "en" },
  });
  if (error || !data.user) throw error ?? new Error("createUser failed");
  const client = createClient<Database, "app">(url, publishable, opts);
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;
  return { id: data.user.id, email, client };
}

beforeAll(async () => {
  users.push(await makeUser("a"), await makeUser("b"));
});

afterAll(async () => {
  for (const u of users) await admin.auth.admin.deleteUser(u.id);
});

const a = () => users[0]!;
const b = () => users[1]!;

describe("row level security through the public API", () => {
  it("signup trigger created profile, preferences and activity", async () => {
    const { data } = await a().client.from("user_preferences").select("user_id, locale, default_currency").single();
    expect(data).toEqual({ user_id: a().id, locale: "en", default_currency: "EGP" });
    const { data: profile } = await a().client.from("profiles").select("display_name").single();
    expect(profile?.display_name).toBe("User a");
  });

  it("a user sees only their own rows", async () => {
    for (const table of ["profiles", "user_preferences", "activity_log"] as const) {
      const { data, error } = await a().client.from(table).select("user_id");
      expect(error).toBeNull();
      expect(data?.length).toBeGreaterThan(0);
      expect(data?.every((r) => r.user_id === a().id)).toBe(true);
    }
  });

  it("filtering by another user's id returns nothing", async () => {
    const { data } = await a().client.from("profiles").select("*").eq("user_id", b().id);
    expect(data).toEqual([]);
  });

  it("updating another user's row changes nothing", async () => {
    const { data } = await a().client.from("profiles").update({ display_name: "hacked" }).eq("user_id", b().id).select();
    expect(data).toEqual([]);
    const { data: still } = await b().client.from("profiles").select("display_name").single();
    expect(still?.display_name).toBe("User b");
  });

  it("cannot move a row to another owner (column grant)", async () => {
    const { error } = await a().client
      .from("profiles")
      .update({ user_id: b().id } as never)
      .eq("user_id", a().id);
    expect(error?.code).toBe("42501");
  });

  it("cannot insert or delete owned rows directly", async () => {
    const ins = await a().client.from("profiles").insert({ user_id: b().id, display_name: "x" } as never);
    expect(ins.error?.code).toBe("42501");
    const del = await a().client.from("activity_log").delete().eq("user_id", a().id);
    expect(del.error?.code).toBe("42501");
  });

  it("anonymous callers read nothing", async () => {
    const anon = createClient<Database, "app">(url, publishable, opts);
    for (const table of ["profiles", "user_preferences", "activity_log", "currencies"] as const) {
      const { data, error } = await anon.from(table).select("*");
      expect(data ?? []).toEqual([]);
      expect(error?.code).toBe("42501");
    }
  });

  it("valid preference updates are saved and audited", async () => {
    const { error } = await a().client.from("user_preferences").update({ month_start_day: 25, timezone: "Asia/Riyadh" }).eq("user_id", a().id);
    expect(error).toBeNull();
    const { data } = await a().client.from("activity_log").select("action").eq("action", "preferences.updated");
    expect(data?.length).toBe(1);
  });

  it("the database rejects out-of-range values the UI also blocks", async () => {
    const { error } = await a().client.from("user_preferences").update({ month_start_day: 31 }).eq("user_id", a().id);
    expect(error?.code).toBe("23514");
  });

  it("the self-check reports no RLS gaps", async () => {
    const { data, error } = await admin.rpc("rls_gaps");
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });
});
