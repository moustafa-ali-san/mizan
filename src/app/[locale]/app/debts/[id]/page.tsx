import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { z } from "zod";
import { Link } from "@/i18n/navigation";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { buttonClass } from "@/components/ui/button";
import { SubmitButton } from "@/components/submit-button";
import { ledgerPage } from "@/features/ledger/context";
import { getAccounts } from "@/features/ledger/queries";
import { MoneyText } from "@/features/ledger/components/money";
import { formatIsoDate } from "@/features/ledger/components/tx-list";
import { minorToInput } from "@/lib/format-money";
import { getDebt, getDebts, getPayments, toDebtInput } from "@/features/debts/queries";
import { DebtForm, PaymentForm } from "@/features/debts/forms";
import { setDebtArchivedAction } from "@/features/debts/actions";
import { simulate } from "@/engine/debt";
import { PlanWarnings } from "@/features/debts/view";

export default async function DebtPage({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ notice?: string }> }) {
  const { locale, id } = await params;
  const ctx = await ledgerPage(locale);
  if (!z.uuid().safeParse(id).success) notFound();
  const [t, format, debt, debts, accounts, payments, { notice }] = await Promise.all([
    getTranslations("debts"),
    getFormatter(),
    getDebt(id, ctx.today),
    getDebts(ctx.today),
    getAccounts(),
    getPayments(id),
    searchParams,
  ]);
  if (!debt) notFound();
  const accountNames = new Map(accounts.map((a) => [a.id, a.name]));
  const payFrom = accounts.filter((a) => !a.archived && a.currency === debt.currency && a.id !== debt.linkedAccountId).map((a) => ({ id: a.id, name: a.name }));
  const taken = new Set(debts.filter((d) => !d.archived && d.id !== debt.id).map((d) => d.linkedAccountId));
  const cards = accounts.filter((a) => a.kind === "credit_card" && !a.archived && !taken.has(a.id)).map((a) => ({ id: a.id, name: a.name }));
  // Checks the debt's own terms the same way a plan would (no budget: only the debt's warnings matter here).
  const check = simulate({ currency: debt.currency, monthlyBudgetMinor: 0n, strategy: "avalanche", debts: [toDebtInput(debt)] });
  const termWarnings = check.warnings.filter((w) => ["unsupported_terms", "insufficient_information", "assumed_minimum", "promo_ends"].includes(w.code));
  const isFlat = debt.rateType === "flat";
  const lead = `${t(`kinds.${debt.kind}`)} · ${t(`rateTypes.${debt.rateType}`)}${debt.ratePercent !== null && debt.rateType !== "zero" ? ` ${debt.ratePercent}%` : ""}`;

  return (
    <>
      <PageHeader title={debt.name} lead={lead} />
      {notice === "created" ? <Alert tone="success">{t("created")}</Alert> : null}
      {notice === "paid" ? <Alert tone="success">{t("paid")}</Alert> : null}
      {debt.archived ? <Alert tone="info">{t("archiveHelp")}</Alert> : null}
      <Card>
        <div className="flex flex-col gap-1">
          <span className="text-sm text-muted">{isFlat ? t("flatOutstanding") : t("balanceOn", { date: formatIsoDate(format, debt.effectiveAsOf) })}</span>
          <MoneyText minor={debt.effectiveBalanceMinor} currency={debt.currency} display={ctx.display} className="text-[28px] font-bold" />
          {debt.balanceSource === "account" ? <span className="text-sm text-muted">{t("linkedNote", { account: accountNames.get(debt.linkedAccountId!) ?? "" })}</span> : null}
          {isFlat && debt.flatRemaining !== null ? <span className="text-sm text-muted">{t("flatRemainingLine", { count: debt.flatRemaining })}</span> : null}
        </div>
        <PlanWarnings warnings={termWarnings} names={new Map([[debt.id, debt.name]])} currency={debt.currency} display={ctx.display} />
        <div className="flex flex-wrap gap-3">
          <Link href="/app/debts/plan" className={buttonClass("secondary")}>
            {t("compare")}
          </Link>
        </div>
      </Card>

      {!debt.archived ? (
        <Card title={t("paymentTitle")} lead={debt.balanceSource === "account" ? undefined : t("paymentLead")}>
          {debt.balanceSource === "account" ? (
            <div className="flex flex-col gap-3">
              <p className="text-sm">{t("linkedPayment")}</p>
              <div>
                <Link href={`/app/transfers/new?to=${debt.linkedAccountId}`} className={buttonClass("primary")}>
                  {t("payByTransfer")}
                </Link>
              </div>
            </div>
          ) : payFrom.length === 0 ? (
            <EmptyState title={t("noAccountTitle")} body={t("noAccountBody")} />
          ) : (
            <PaymentForm debtId={debt.id} accounts={payFrom} today={ctx.today} suggestedBalance={minorToInput(debt.balanceMinor, debt.currency)} isFlat={isFlat} currency={debt.currency} />
          )}
        </Card>
      ) : null}

      <Card title={t("historyTitle")}>
        {payments.length === 0 ? (
          <p className="text-sm text-muted">{t("historyEmpty")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {payments.map((p) => (
              <li key={p.id}>
                <Link href={`/app/transactions/${p.id}`} className="flex flex-wrap justify-between gap-2 py-3 hover:bg-ground">
                  <span className="text-sm">
                    {formatIsoDate(format, p.occurredOn)} · {accountNames.get(p.accountId) ?? ""}
                    {p.archived ? ` · ${t("archivedBadge")}` : ""}
                  </span>
                  <MoneyText minor={p.amountMinor} currency={debt.currency} display={ctx.display} className="font-semibold" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title={t("editTitle")}>
        <DebtForm
          cards={cards}
          today={ctx.today}
          currency={debt.currency}
          debt={{
            id: debt.id,
            name: debt.name,
            kind: debt.kind,
            balance: minorToInput(debt.balanceMinor, debt.currency),
            asOf: debt.asOf,
            rateType: debt.rateType,
            ratePercent: debt.ratePercent ?? "",
            promoRatePercent: debt.promoRatePercent ?? "",
            promoUntil: debt.promoUntil ?? "",
            minKind: debt.minKind,
            minFixed: debt.minFixedMinor !== null ? minorToInput(debt.minFixedMinor, debt.currency) : "",
            minAssumed: debt.minAssumed,
            minPercent: debt.minPercent ?? "",
            minFloor: debt.minFloorMinor !== null ? minorToInput(debt.minFloorMinor, debt.currency) : "",
            dueDay: String(debt.dueDay),
            monthlyFee: minorToInput(debt.monthlyFeeMinor, debt.currency),
            flatPrincipal: debt.flatPrincipalMinor !== null ? minorToInput(debt.flatPrincipalMinor, debt.currency) : "",
            flatTerm: debt.flatTermMonths !== null ? String(debt.flatTermMonths) : "",
            flatRemaining: debt.flatRemaining !== null ? String(debt.flatRemaining) : "",
            linkedAccountId: debt.linkedAccountId ?? "",
          }}
        />
      </Card>
      <Card title={debt.archived ? t("restore") : t("archive")} lead={t("archiveHelp")}>
        <form action={setDebtArchivedAction}>
          <input type="hidden" name="locale_current" value={locale} />
          <input type="hidden" name="id" value={debt.id} />
          <input type="hidden" name="archived" value={debt.archived ? "0" : "1"} />
          <SubmitButton label={debt.archived ? t("restore") : t("archive")} variant={debt.archived ? "secondary" : "danger"} />
        </form>
      </Card>
      <p className="text-[13px] text-muted">{t("estimateNotice")}</p>
    </>
  );
}
