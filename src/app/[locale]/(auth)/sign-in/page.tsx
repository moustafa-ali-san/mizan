import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { isLocale } from "@/i18n/routing";
import { Link } from "@/i18n/navigation";
import { Alert } from "@/components/ui/alert";
import { SignInForm } from "@/features/auth/forms";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("signInTitle") };
}

export default async function SignInPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const { next, error } = await searchParams;
  const t = await getTranslations("auth");
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">{t("signInTitle")}</h1>
      {error === "link" ? <Alert tone="error">{t("errors.linkInvalid")}</Alert> : null}
      <SignInForm next={typeof next === "string" ? next : undefined} />
      <div className="flex flex-col gap-2 text-sm">
        <Link href="/forgot-password" className="text-accent underline-offset-4 hover:underline">
          {t("forgotLink")}
        </Link>
        <p className="text-muted">
          {t("noAccount")}{" "}
          <Link href="/sign-up" className="font-medium text-accent underline-offset-4 hover:underline">
            {t("signUpSubmit")}
          </Link>
        </p>
      </div>
    </div>
  );
}
