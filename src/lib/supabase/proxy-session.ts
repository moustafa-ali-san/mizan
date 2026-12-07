import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { publicEnv } from "@/lib/env";

/**
 * Refreshes the Supabase session cookie on every matched request and reports whether a user is signed in.
 * This is an optimistic check for redirects only; every page and action re-verifies the user on the server.
 */
export async function refreshSession(request: NextRequest, response: NextResponse) {
  const env = publicEnv();
  let current = response;
  const supabase = createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        for (const { name, value, options } of cookiesToSet) current.cookies.set(name, value, options);
      },
    },
  });
  const { data } = await supabase.auth.getUser();
  return {
    userId: data.user?.id ?? null,
    response: current,
    copyCookiesTo(target: NextResponse) {
      for (const cookie of current.cookies.getAll()) target.cookies.set(cookie);
      current = target;
      return target;
    },
  };
}
