"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/dal";
import { isLocale, routing, type Locale } from "@/i18n/routing";
import { fieldErrorsFrom, pickFields, type FormState } from "@/lib/forms";
import { log } from "@/lib/log/logger";
import { onboardingSchema, preferencesSchema, profileSchema } from "./schemas";

function localeFrom(form: FormData): Locale {
  const value = form.get("locale_current");
  return isLocale(value) ? value : routing.defaultLocale;
}

function dbError(code: string | undefined): FormState {
  // 23503: unknown currency; 23514: check constraint (timezone, month day).
  if (code === "23503") return { status: "error", fieldErrors: { defaultCurrency: "validation.currency" } };
  if (code === "23514") return { status: "error", formError: "common.genericError" };
  return { status: "error", formError: "common.genericError" };
}

export async function updateProfileAction(_prev: FormState, form: FormData): Promise<FormState> {
  const locale = localeFrom(form);
  const user = await requireUser(locale);
  const parsed = profileSchema.safeParse(pickFields(form, ["displayName"] as const));
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error) };

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ display_name: parsed.data.displayName })
    .eq("user_id", user.id);
  if (error) {
    log("error", { event: "settings.profile_update_failed", errorCode: error.code });
    return dbError(error.code);
  }
  revalidatePath(`/${locale}/app`, "layout");
  return { status: "success", message: "common.saved" };
}

export async function updatePreferencesAction(_prev: FormState, form: FormData): Promise<FormState> {
  const current = localeFrom(form);
  const user = await requireUser(current);
  const raw = pickFields(form, ["locale", "defaultCurrency", "timezone", "monthStartDay", "theme", "digitStyle"] as const);
  const parsed = preferencesSchema.safeParse(raw);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values: raw };

  const supabase = await createClient();
  const { error } = await supabase
    .from("user_preferences")
    .update({
      locale: parsed.data.locale,
      default_currency: parsed.data.defaultCurrency,
      timezone: parsed.data.timezone,
      month_start_day: parsed.data.monthStartDay,
      theme: parsed.data.theme,
      digit_style: parsed.data.digitStyle,
    })
    .eq("user_id", user.id);
  if (error) {
    log("error", { event: "settings.preferences_update_failed", errorCode: error.code });
    return { ...dbError(error.code), values: raw };
  }
  revalidatePath(`/${current}/app`, "layout");
  if (parsed.data.locale !== current) redirect(`/${parsed.data.locale}/app/settings/preferences?saved=1`);
  return { status: "success", message: "common.saved" };
}

export async function completeOnboardingAction(_prev: FormState, form: FormData): Promise<FormState> {
  const current = localeFrom(form);
  const user = await requireUser(current);
  const raw = pickFields(form, ["locale", "defaultCurrency", "timezone", "monthStartDay"] as const);
  const parsed = onboardingSchema.safeParse(raw);
  if (!parsed.success) return { status: "error", fieldErrors: fieldErrorsFrom(parsed.error), values: raw };

  const supabase = await createClient();
  const { error } = await supabase
    .from("user_preferences")
    .update({
      locale: parsed.data.locale,
      default_currency: parsed.data.defaultCurrency,
      timezone: parsed.data.timezone,
      month_start_day: parsed.data.monthStartDay,
      onboarding_completed_at: new Date().toISOString(),
    })
    .eq("user_id", user.id);
  if (error) {
    log("error", { event: "onboarding.save_failed", errorCode: error.code });
    return { ...dbError(error.code), values: raw };
  }
  revalidatePath(`/${parsed.data.locale}/app`, "layout");
  redirect(`/${parsed.data.locale}/app`);
}
