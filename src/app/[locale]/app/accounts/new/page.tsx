import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Card, PageHeader } from "@/components/ui/card";
import { ledgerPage } from "@/features/ledger/context";
import { AccountForm } from "@/features/ledger/forms";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("ledger.accounts"))("newTitle") };
}

export default async function NewAccountPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ first?: string }> }) {
  const { locale } = await params;
  const { currency, today } = await ledgerPage(locale);
  const first = (await searchParams).first === "1";
  const t = await getTranslations("ledger.accounts");
  return (
    <>
      <PageHeader title={t("newTitle")} lead={first ? t("firstLead") : undefined} />
      <Card>
        <AccountForm currency={currency} today={today} after={first ? "onboarding" : undefined} />
      </Card>
      {first ? (
        <Link href="/app" className="min-h-11 self-start py-2 text-[15px] text-muted underline">
          {t("skip")}
        </Link>
      ) : null}
    </>
  );
}
