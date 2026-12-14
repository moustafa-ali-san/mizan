import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Card, PageHeader } from "@/components/ui/card";
import { ledgerPage } from "@/features/ledger/context";
import { getAccounts } from "@/features/ledger/queries";
import { getDebts } from "@/features/debts/queries";
import { DebtForm } from "@/features/debts/forms";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("debts"))("newTitle") };
}

export default async function NewDebtPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const { today, currency } = await ledgerPage(locale);
  const [t, accounts, debts] = await Promise.all([getTranslations("debts"), getAccounts(), getDebts(today)]);
  const taken = new Set(debts.filter((d) => !d.archived).map((d) => d.linkedAccountId));
  const cards = accounts.filter((a) => a.kind === "credit_card" && !a.archived && !taken.has(a.id)).map((a) => ({ id: a.id, name: a.name }));
  return (
    <>
      <PageHeader title={t("newTitle")} lead={t("newLead")} />
      <Card>
        <DebtForm cards={cards} today={today} currency={currency} />
      </Card>
    </>
  );
}
