import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { z } from "zod";
import { Link } from "@/i18n/navigation";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { SubmitButton } from "@/components/submit-button";
import { ledgerPage } from "@/features/ledger/context";
import { getAccounts, getCategories, getTransactions } from "@/features/ledger/queries";
import { AccountForm } from "@/features/ledger/forms";
import { minorToInput } from "@/lib/format-money";
import { setAccountArchivedAction } from "@/features/ledger/actions";
import { MoneyText } from "@/features/ledger/components/money";
import { TxList, formatIsoDate } from "@/features/ledger/components/tx-list";

export default async function AccountPage({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ notice?: string }> }) {
  const { locale, id } = await params;
  const ctx = await ledgerPage(locale);
  if (!z.uuid().safeParse(id).success) notFound();
  const [t, tx, accounts, categories, recent, format, { notice }] = await Promise.all([
    getTranslations("ledger.accounts"),
    getTranslations("ledger.tx"),
    getAccounts(),
    getCategories(),
    getTransactions({ account: id }, 10),
    getFormatter(),
    searchParams,
  ]);
  const account = accounts.find((a) => a.id === id);
  if (!account) notFound();
  const projected = account.balanceMinor + account.plannedNetMinor;

  return (
    <>
      <PageHeader title={account.name} lead={`${t(`kinds.${account.kind}`)} · ${t("openedOn", { date: formatIsoDate(format, account.openingDate) })}`} />
      {notice === "created" ? <Alert tone="success">{t("created")}</Alert> : null}
      {account.archived ? <Alert tone="info">{t("archiveHelp")}</Alert> : null}
      <Card>
        <div className="flex flex-col gap-1">
          <span className="text-sm text-muted">{t("balance")}</span>
          <MoneyText minor={account.balanceMinor} currency={account.currency} display={ctx.display} className="text-[28px] font-bold" />
          {account.plannedNetMinor !== 0n ? (
            <span className="text-sm text-muted">
              {t.rich("projected", { amount: () => <MoneyText minor={projected} currency={account.currency} display={ctx.display} /> })}
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-3">
          {!account.archived ? (
            <Link href={`/app/transactions/new?account=${account.id}`} className={buttonClass("primary")}>
              {tx("add")}
            </Link>
          ) : null}
          <Link href={`/app/transactions?account=${account.id}`} className={buttonClass("secondary")}>
            {t("viewTransactions")}
          </Link>
        </div>
      </Card>
      <Card title={tx("title")}>
        {recent.rows.length === 0 ? (
          <EmptyState title={tx("emptyTitle")} body={tx("emptyBody")} />
        ) : (
          <TxList
            rows={recent.rows}
            accountNames={new Map(accounts.map((a) => [a.id, a.name]))}
            categoryNames={new Map(categories.map((c) => [c.id, c.name]))}
            display={ctx.display}
            today={ctx.today}
          />
        )}
      </Card>
      <Card title={t("editTitle")}>
        {account.archived ? <Badge>{t("archivedBadge")}</Badge> : null}
        <AccountForm
          account={{
            id: account.id,
            name: account.name,
            kind: account.kind,
            opening: minorToInput(account.openingMinor, account.currency),
            openingDate: account.openingDate,
            currency: account.currency,
          }}
          currency={account.currency}
          today={ctx.today}
        />
      </Card>
      <Card title={account.archived ? t("restore") : t("archive")} lead={t("archiveHelp")}>
        <form action={setAccountArchivedAction}>
          <input type="hidden" name="locale_current" value={locale} />
          <input type="hidden" name="id" value={account.id} />
          <input type="hidden" name="archived" value={account.archived ? "0" : "1"} />
          <SubmitButton label={account.archived ? t("restore") : t("archive")} variant={account.archived ? "secondary" : "danger"} />
        </form>
      </Card>
    </>
  );
}
