import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { isLocale } from "@/i18n/routing";
import { Link } from "@/i18n/navigation";
import { Alert } from "@/components/ui/alert";
import { getCurrentUser } from "@/lib/auth/dal";
import { ResetPasswordForm } from "@/features/auth/forms";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("resetTitle") };
}

export default async function ResetPasswordPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("auth");
  const user = await getCurrentUser();
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">{t("resetTitle")}</h1>
      {user ? (
        <ResetPasswordForm />
      ) : (
        <>
          <Alert tone="error">{t("errors.linkInvalid")}</Alert>
          <Link href="/forgot-password" className="text-sm text-accent underline-offset-4 hover:underline">
            {t("forgotSubmit")}
          </Link>
        </>
      )}
    </div>
  );
}
