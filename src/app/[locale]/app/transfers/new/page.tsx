import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { ledgerPage } from "@/features/ledger/context";
import { getAccounts } from "@/features/ledger/queries";
import { TransferForm } from "@/features/ledger/forms";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("ledger.transfers"))("newTitle") };
}

export default async function NewTransferPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ to?: string }> }) {
  const { locale } = await params;
  const { to } = await searchParams;
  const ctx = await ledgerPage(locale);
  const [t, a, accounts] = await Promise.all([getTranslations("ledger.transfers"), getTranslations("ledger.accounts"), getAccounts()]);
  const active = accounts.filter((x) => !x.archived);
  return (
    <>
      <PageHeader title={t("newTitle")} lead={t("lead")} />
      {active.length < 2 ? (
        <EmptyState
          title={t("needTwoTitle")}
          body={t("needTwoBody")}
          action={
            <Link href="/app/accounts/new" className={buttonClass("primary")}>
              {a("add")}
            </Link>
          }
        />
      ) : (
        <Card>
          <TransferForm accounts={active.map((x) => ({ id: x.id, name: x.name, currency: x.currency }))} today={ctx.today} defaultTo={active.some((x) => x.id === to) ? to : undefined} />
        </Card>
      )}
    </>
  );
}
