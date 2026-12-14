import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { z } from "zod";
import { Link } from "@/i18n/navigation";
import { Card, PageHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { buttonClass } from "@/components/ui/button";
import { SubmitButton } from "@/components/submit-button";
import { ledgerPage } from "@/features/ledger/context";
import { MoneyText } from "@/features/ledger/components/money";
import { formatIsoDate } from "@/features/ledger/components/tx-list";
import { getPlan } from "@/features/debts/queries";
import { fromSnapshot } from "@/features/debts/snapshot";
import { setPlanArchivedAction } from "@/features/debts/actions";
import { PlanWarnings, ScheduleTable } from "@/features/debts/view";
import { DEBT_FORMULA_VERSION, simulate } from "@/engine/debt";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("debts.plan"))("savedTitle") };
}

/**
 * A saved plan re-runs from its stored input snapshot, never from today's debts, so it shows the
 * same schedule it showed when it was saved. The page says whether the re-run matches the stored
 * summary and which formula version produced it.
 */
export default async function SavedPlanPage({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ notice?: string }> }) {
  const { locale, id } = await params;
  const ctx = await ledgerPage(locale);
  if (!z.uuid().safeParse(id).success) notFound();
  const [t, format, plan, { notice }] = await Promise.all([getTranslations("debts.plan"), getFormatter(), getPlan(id), searchParams]);
  if (!plan) notFound();
  const input = fromSnapshot(plan.snapshot);
  const result = input ? simulate(input) : null;
  const names = new Map((input?.debts ?? []).map((d) => [d.id, d.name]));
  const s = plan.summary;
  const matches =
    result !== null &&
    plan.formulaVersion === DEBT_FORMULA_VERSION &&
    s.totalInterestMinor === result.totalInterestMinor.toString() &&
    s.totalPaidMinor === result.totalPaidMinor.toString() &&
    s.months === result.months &&
    (s.payoffDate ?? null) === result.payoffDate;

  return (
    <>
      <PageHeader title={plan.name} lead={t("savedLead", { strategy: t(`strategies.${plan.strategy}`), date: format.dateTime(new Date(plan.createdAt), { dateStyle: "medium" }) })} />
      {notice === "saved" ? <Alert tone="success">{t("savedNotice")}</Alert> : null}
      {plan.archived ? <Alert tone="info">{t("archivedNotice")}</Alert> : null}
      {result === null ? (
        <Alert tone="error">{t("snapshotInvalid")}</Alert>
      ) : (
        <>
          <Alert tone={matches ? "success" : "warning"}>{matches ? t("reproduced", { version: plan.formulaVersion }) : t("notReproduced", { saved: plan.formulaVersion, current: DEBT_FORMULA_VERSION })}</Alert>
          <Card title={t("summaryTitle")} lead={t("snapshotLead")}>
            <dl className="grid gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-[13px] text-muted">{t("budget")}</dt>
                <dd>
                  <MoneyText minor={plan.budgetMinor} currency={plan.currency} display={ctx.display} className="font-semibold" />
                </dd>
              </div>
              <div>
                <dt className="text-[13px] text-muted">{t("payoffDate")}</dt>
                <dd className="font-semibold tabular">{result.payoffDate ? formatIsoDate(format, result.payoffDate) : "—"}</dd>
              </div>
              <div>
                <dt className="text-[13px] text-muted">{t("totalInterestMinor")}</dt>
                <dd>
                  <MoneyText minor={result.totalInterestMinor} currency={plan.currency} display={ctx.display} className="font-semibold" />
                </dd>
              </div>
              <div>
                <dt className="text-[13px] text-muted">{t("totalPaidMinor")}</dt>
                <dd>
                  <MoneyText minor={result.totalPaidMinor} currency={plan.currency} display={ctx.display} className="font-semibold" />
                </dd>
              </div>
            </dl>
          </Card>
          <Card title={t("scheduleTitle", { strategy: t(`strategies.${plan.strategy}`) })} lead={t("scheduleLead", { version: plan.formulaVersion })}>
            <PlanWarnings warnings={result.warnings} names={names} currency={plan.currency} display={ctx.display} />
            {result.feasible && result.rows.length > 0 ? (
              <>
                <div className="flex flex-wrap gap-3">
                  <a href={`/${locale}/app/debts/plans/${plan.id}/export`} className={buttonClass("ghost")} download>
                    {t("export")}
                  </a>
                </div>
                <ScheduleTable result={result} names={names} display={ctx.display} />
              </>
            ) : null}
          </Card>
        </>
      )}
      <Card title={plan.archived ? t("restorePlan") : t("archivePlan")}>
        <form action={setPlanArchivedAction} className="flex flex-wrap gap-3">
          <input type="hidden" name="locale_current" value={locale} />
          <input type="hidden" name="id" value={plan.id} />
          <input type="hidden" name="archived" value={plan.archived ? "0" : "1"} />
          <SubmitButton label={plan.archived ? t("restorePlan") : t("archivePlan")} variant={plan.archived ? "secondary" : "danger"} />
          <Link href="/app/debts" className={buttonClass("ghost")}>
            {t("backToDebts")}
          </Link>
        </form>
      </Card>
    </>
  );
}
