import { type NextRequest, NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { isLocale, routing } from "@/i18n/routing";
import { log } from "@/lib/log/logger";

const ALLOWED_TYPES: readonly EmailOtpType[] = ["email", "signup", "recovery", "email_change"];

/** Handles links from confirmation and password-reset emails. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const localeParam = params.get("locale");
  const locale = isLocale(localeParam) ? localeParam : routing.defaultLocale;
  const tokenHash = params.get("token_hash");
  const type = params.get("type") as EmailOtpType | null;
  const fail = NextResponse.redirect(new URL(`/${locale}/sign-in?error=link`, request.url));

  if (!tokenHash || !type || !ALLOWED_TYPES.includes(type) || tokenHash.length > 512) return fail;

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error) {
    log("warn", { event: "auth.verify_link_failed", errorCode: error.code ?? "unknown" });
    return fail;
  }
  const target = type === "recovery" ? `/${locale}/reset-password` : `/${locale}/app?notice=confirmed`;
  return NextResponse.redirect(new URL(target, request.url));
}
