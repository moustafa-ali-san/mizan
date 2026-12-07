import "server-only";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { isLocale, type Locale } from "@/i18n/routing";
import { requireUser } from "@/lib/auth/dal";
import { getPreferences } from "@/features/settings/queries";
import { todayIn } from "@/engine/cashflow";
import type { MoneyDisplay } from "@/lib/format-money";

/** Common setup for signed-in ledger pages: locale, user, preferences, today in the user's timezone. */
export async function ledgerPage(rawLocale: string) {
  if (!isLocale(rawLocale)) notFound();
  const locale: Locale = rawLocale;
  setRequestLocale(locale);
  await requireUser(locale);
  const prefs = await getPreferences();
  if (!prefs) notFound();
  const display: MoneyDisplay = { locale, digits: prefs.digitStyle };
  return { locale, prefs, display, today: todayIn(prefs.timezone), currency: prefs.defaultCurrency };
}
