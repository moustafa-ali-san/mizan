import { notFound, redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { isLocale } from "@/i18n/routing";
import { Card, PageHeader } from "@/components/ui/card";
import { getCurrencies, getPreferences } from "@/features/settings/queries";
import { OnboardingForm } from "@/features/settings/forms";

export default async function OnboardingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const [prefs, currencies, t] = await Promise.all([getPreferences(), getCurrencies(), getTranslations("onboarding")]);
  if (!prefs) notFound();
  if (prefs.onboardingCompletedAt) redirect(`/${locale}/app`);
  return (
    <>
      <PageHeader title={t("title")} lead={t("lead")} />
      <Card>
        <OnboardingForm prefs={prefs} currencies={currencies} />
      </Card>
    </>
  );
}
