import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Card, PageHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { SubmitButton } from "@/components/submit-button";
import { ledgerPage } from "@/features/ledger/context";
import { getAccounts, getTransfer } from "@/features/ledger/queries";
import { TransferForm } from "@/features/ledger/forms";
import { minorToInput } from "@/lib/format-money";
import { setTransferArchivedAction } from "@/features/ledger/actions";

export default async function TransferPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const ctx = await ledgerPage(locale);
  if (!z.uuid().safeParse(id).success) notFound();
  const [transfer, accounts, t, tx] = await Promise.all([getTransfer(id), getAccounts(), getTranslations("ledger.transfers"), getTranslations("ledger.tx")]);
  if (!transfer) notFound();
  const archived = transfer.out.archived;
  return (
    <>
      <PageHeader title={t("editTitle")} lead={t("lead")} />
      {archived ? <Alert tone="info">{tx("archivedNotice")}</Alert> : null}
      <Card>
        <TransferForm
          transfer={{
            id: transfer.id,
            fromAccountId: transfer.out.accountId,
            toAccountId: transfer.in.accountId,
            amount: minorToInput(transfer.out.amountMinor, transfer.out.currency),
            inAmount: minorToInput(transfer.in.amountMinor, transfer.in.currency),
            rate: transfer.rate ?? "",
            rateSource: transfer.rateSource ?? "",
            status: transfer.out.status,
            occurredOn: transfer.out.occurredOn,
            note: transfer.out.note ?? "",
          }}
          accounts={accounts.map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
          today={ctx.today}
        />
      </Card>
      <Card title={archived ? t("restore") : t("archive")} lead={tx("archiveHelp")}>
        <form action={setTransferArchivedAction}>
          <input type="hidden" name="locale_current" value={locale} />
          <input type="hidden" name="id" value={transfer.id} />
          <input type="hidden" name="archived" value={archived ? "0" : "1"} />
          <SubmitButton label={archived ? t("restore") : t("archive")} variant={archived ? "secondary" : "danger"} />
        </form>
      </Card>
    </>
  );
}
