import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { isLocale } from "@/i18n/routing";
import { Card } from "@/components/ui/card";
import { ChangePasswordForm } from "@/features/auth/forms";
import { signOutAction } from "@/features/auth/actions";
import { SubmitButton } from "@/components/submit-button";

export default async function SecurityPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("settings");
  return (
    <>
      <Card title={t("changePassword")} lead={t("securityLead")}>
        <ChangePasswordForm />
      </Card>
      <Card title={t("signOutEverywhere")} lead={t("signOutEverywhereHelp")}>
        <form action={signOutAction}>
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="scope" value="global" />
          <SubmitButton label={t("signOutEverywhere")} variant="danger" />
        </form>
      </Card>
    </>
  );
}
