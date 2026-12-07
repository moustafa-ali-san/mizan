import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { ledgerPage } from "@/features/ledger/context";
import { getAccounts, getCategories } from "@/features/ledger/queries";
import { TransactionForm } from "@/features/ledger/forms";
import { ENTRY_KINDS, STATUSES } from "@/features/ledger/schemas";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("ledger.tx"))("newTitle") };
}

export default async function NewTransactionPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ kind?: string; account?: string; status?: string }> }) {
  const { locale } = await params;
  const ctx = await ledgerPage(locale);
  const sp = await searchParams;
  const [t, a, accounts, categories] = await Promise.all([getTranslations("ledger.tx"), getTranslations("ledger.accounts"), getAccounts(), getCategories()]);
  const active = accounts.filter((x) => !x.archived);
  const kind = (ENTRY_KINDS as readonly string[]).includes(sp.kind ?? "") ? (sp.kind as (typeof ENTRY_KINDS)[number]) : undefined;
  const status = (STATUSES as readonly string[]).includes(sp.status ?? "") ? (sp.status as (typeof STATUSES)[number]) : undefined;
  const accountId = active.some((x) => x.id === sp.account) ? sp.account : undefined;

  return (
    <>
      <PageHeader title={t("newTitle")} />
      {active.length === 0 ? (
        <EmptyState
          title={t("noAccountsTitle")}
          body={t("noAccountsBody")}
          action={
            <Link href="/app/accounts/new" className={buttonClass("primary")}>
              {a("add")}
            </Link>
          }
        />
      ) : (
        <Card>
          <TransactionForm
            accounts={active.map((x) => ({ id: x.id, name: x.name, currency: x.currency }))}
            categories={categories.filter((c) => !c.archived).map((c) => ({ id: c.id, kind: c.kind, name: c.name }))}
            today={ctx.today}
            defaults={{ kind, status, accountId }}
          />
        </Card>
      )}
    </>
  );
}
