import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { isLocale } from "@/i18n/routing";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { getCurrencies, getPreferences } from "@/features/settings/queries";
import { PreferencesForm } from "@/features/settings/forms";

export default async function PreferencesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const { saved } = await searchParams;
  const [prefs, currencies, t, c] = await Promise.all([
    getPreferences(),
    getCurrencies(),
    getTranslations("settings"),
    getTranslations("common"),
  ]);
  if (!prefs) notFound();
  return (
    <Card title={t("preferencesTitle")} lead={t("preferencesLead")}>
      {saved === "1" ? <Alert tone="success">{c("saved")}</Alert> : null}
      {/* key forces a remount so defaults follow the saved values after a save. */}
      <PreferencesForm key={JSON.stringify(prefs)} prefs={prefs} currencies={currencies} />
    </Card>
  );
}
