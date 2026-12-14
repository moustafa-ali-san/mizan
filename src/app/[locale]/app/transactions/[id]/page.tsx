import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Card, PageHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { SubmitButton } from "@/components/submit-button";
import { ledgerPage } from "@/features/ledger/context";
import { getAccounts, getCategories, getTransaction } from "@/features/ledger/queries";
import { TransactionForm } from "@/features/ledger/forms";
import { minorToInput } from "@/lib/format-money";
import { confirmPlannedAction, setTransactionArchivedAction } from "@/features/ledger/actions";

export default async function TransactionPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const ctx = await ledgerPage(locale);
  if (!z.uuid().safeParse(id).success) notFound();
  const tx = await getTransaction(id);
  if (!tx) notFound();
  if (tx.transferId) redirect(`/${locale}/app/transfers/${tx.transferId}`);
  if (tx.kind !== "income" && tx.kind !== "expense" && tx.kind !== "refund") notFound();
  const [t, accounts, categories] = await Promise.all([getTranslations("ledger.tx"), getAccounts(), getCategories()]);
  // The current account and category stay selectable even if archived since.
  const accountOptions = accounts.filter((a) => !a.archived || a.id === tx.accountId).map((a) => ({ id: a.id, name: a.name, currency: a.currency }));
  const categoryOptions = categories.filter((c) => !c.archived || c.id === tx.categoryId).map((c) => ({ id: c.id, kind: c.kind, name: c.name }));

  return (
    <>
      <PageHeader title={t("editTitle")} lead={t(`kinds.${tx.kind}`)} />
      {tx.archived ? <Alert tone="info">{t("archivedNotice")}</Alert> : null}
      {!tx.archived && tx.status === "planned" ? (
        <Card>
          <Alert tone="info">{t("plannedNotice")}</Alert>
          <form action={confirmPlannedAction}>
            <input type="hidden" name="locale_current" value={locale} />
            <input type="hidden" name="id" value={tx.id} />
            <SubmitButton label={t("markActual")} />
          </form>
        </Card>
      ) : null}
      <Card>
        <TransactionForm
          tx={{
            id: tx.id,
            kind: tx.kind,
            status: tx.status,
            accountId: tx.accountId,
            categoryId: tx.categoryId ?? "",
            amount: minorToInput(tx.amountMinor, tx.currency),
            occurredOn: tx.occurredOn,
            payee: tx.payee ?? "",
            note: tx.note ?? "",
          }}
          accounts={accountOptions}
          categories={categoryOptions}
          today={ctx.today}
        />
      </Card>
      <Card title={tx.archived ? t("restore") : t("archive")} lead={t("archiveHelp")}>
        <form action={setTransactionArchivedAction}>
          <input type="hidden" name="locale_current" value={locale} />
          <input type="hidden" name="id" value={tx.id} />
          <input type="hidden" name="archived" value={tx.archived ? "0" : "1"} />
          <SubmitButton label={tx.archived ? t("restore") : t("archive")} variant={tx.archived ? "secondary" : "danger"} />
        </form>
      </Card>
    </>
  );
}
