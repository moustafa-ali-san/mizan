"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { isLocale, routing, type Locale } from "@/i18n/routing";
import { safeNextPath } from "@/lib/security/safe-redirect";
import { fieldErrorsFrom, pickFields, type FormState } from "@/lib/forms";
import { log } from "@/lib/log/logger";
import { getCurrentUser } from "@/lib/auth/dal";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
} from "./schemas";

function localeFrom(form: FormData): Locale {
  const value = form.get("locale");
  return isLocale(value) ? value : routing.defaultLocale;
}

function authErrorKey(code: string | undefined): string {
  switch (code) {
    case "invalid_credentials":
      return "auth.errors.invalidCredentials";
    case "email_not_confirmed":
      return "auth.errors.emailNotConfirmed";
    case "weak_password":
      return "auth.errors.weakPassword";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "auth.errors.rateLimited";
    case "user_already_exists":
    case "email_exists":
      return "auth.errors.userExists";
    default:
      return "auth.errors.generic";
  }
}

export async function signUpAction(_prev: FormState, form: FormData): Promise<FormState> {
  const locale = localeFrom(form);
  const raw = pickFields(form, ["displayName", "email", "password", "confirmPassword"] as const);
  const values = { displayName: raw.displayName, email: raw.email };
  const parsed = signUpSchema.safeParse(raw);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values };

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${publicEnv().NEXT_PUBLIC_SITE_URL}/auth/confirm`,
      data: { locale, display_name: parsed.data.displayName ?? "" },
    },
  });
  if (error) {
    log("warn", { event: "auth.sign_up_failed", errorCode: error.code ?? "unknown" });
    return { status: "error", formError: authErrorKey(error.code), values };
  }
  return { status: "success", message: "auth.checkEmailBody", messageValues: { email: parsed.data.email } };
}

export async function signInAction(_prev: FormState, form: FormData): Promise<FormState> {
  const locale = localeFrom(form);
  const raw = pickFields(form, ["email", "password", "next"] as const);
  const values = { email: raw.email };
  const parsed = signInSchema.safeParse(raw);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    log("warn", { event: "auth.sign_in_failed", errorCode: error.code ?? "unknown" });
    return { status: "error", formError: authErrorKey(error.code), values };
  }
  redirect(safeNextPath(raw.next, locale));
}

export async function signOutAction(form: FormData): Promise<void> {
  const locale = localeFrom(form);
  const scope = form.get("scope") === "global" ? "global" : "local";
  const supabase = await createClient();
  await supabase.auth.signOut({ scope });
  redirect(`/${locale}/sign-in`);
}

export async function forgotPasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const raw = pickFields(form, ["email"] as const);
  const parsed = forgotPasswordSchema.safeParse(raw);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values: raw };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${publicEnv().NEXT_PUBLIC_SITE_URL}/auth/confirm`,
  });
  if (error && (error.code === "over_email_send_rate_limit" || error.code === "over_request_rate_limit")) {
    return { status: "error", formError: "auth.errors.rateLimited", values: raw };
  }
  if (error) log("warn", { event: "auth.reset_request_failed", errorCode: error.code ?? "unknown" });
  // Same answer whether or not the account exists, so emails cannot be enumerated.
  return { status: "success", message: "auth.forgotSent" };
}

export async function resetPasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const locale = localeFrom(form);
  const user = await getCurrentUser();
  if (!user) return { status: "error", formError: "auth.errors.linkInvalid" };
  const parsed = resetPasswordSchema.safeParse(pickFields(form, ["password", "confirmPassword"] as const));
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    log("warn", { event: "auth.reset_failed", errorCode: error.code ?? "unknown" });
    return { status: "error", formError: authErrorKey(error.code) };
  }
  redirect(`/${locale}/app?notice=password-reset`);
}

export async function changePasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user || !user.email) return { status: "error", formError: "auth.errors.generic" };
  const parsed = changePasswordSchema.safeParse(
    pickFields(form, ["currentPassword", "password", "confirmPassword"] as const),
  );
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error) };

  const supabase = await createClient();
  // Re-verify the current password before allowing a change.
  const check = await supabase.auth.signInWithPassword({ email: user.email, password: parsed.data.currentPassword });
  if (check.error) return { status: "error", fieldErrors: { currentPassword: "auth.errors.invalidCredentials" } };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    log("warn", { event: "auth.change_password_failed", errorCode: error.code ?? "unknown" });
    return { status: "error", formError: authErrorKey(error.code) };
  }
  return { status: "success", message: "settings.passwordChanged" };
}
