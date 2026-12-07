import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { isLocale } from "@/i18n/routing";
import { Card } from "@/components/ui/card";
import { getProfile } from "@/features/settings/queries";
import { ProfileForm } from "@/features/settings/forms";

export default async function ProfilePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const [profile, t] = await Promise.all([getProfile(), getTranslations("settings")]);
  return (
    <Card title={t("profileTitle")} lead={t("profileLead")}>
      <ProfileForm displayName={profile?.displayName ?? null} />
    </Card>
  );
}
