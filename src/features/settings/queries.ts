import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type Preferences = {
  locale: "ar" | "en";
  defaultCurrency: string;
  timezone: string;
  monthStartDay: number;
  theme: "system" | "light" | "dark";
  digitStyle: "western" | "arabic_indic";
  onboardingCompletedAt: string | null;
};

export type Profile = { displayName: string | null };

export type Currency = { code: string; minorUnit: number; nameEn: string; nameAr: string };

export type ActivityEntry = { id: number; action: string; occurredAt: string };

// RLS limits every query below to the signed-in user's own rows.

export const getPreferences = cache(async (): Promise<Preferences | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_preferences")
    .select("locale, default_currency, timezone, month_start_day, theme, digit_style, onboarding_completed_at")
    .maybeSingle();
  if (error || !data) return null;
  return {
    locale: data.locale,
    defaultCurrency: data.default_currency,
    timezone: data.timezone,
    monthStartDay: data.month_start_day,
    theme: data.theme,
    digitStyle: data.digit_style,
    onboardingCompletedAt: data.onboarding_completed_at,
  };
});

export const getProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").select("display_name").maybeSingle();
  if (error || !data) return null;
  return { displayName: data.display_name };
});

export const getCurrencies = cache(async (): Promise<Currency[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("currencies")
    .select("code, minor_unit, name_en, name_ar")
    .eq("is_active", true)
    .order("code");
  if (error || !data) return [];
  return data.map((c) => ({ code: c.code, minorUnit: c.minor_unit, nameEn: c.name_en, nameAr: c.name_ar }));
});

export async function getRecentActivity(limit = 10): Promise<ActivityEntry[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("activity_log")
    .select("id, action, occurred_at")
    .order("occurred_at", { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  return data.map((a) => ({ id: a.id, action: a.action, occurredAt: a.occurred_at }));
}
