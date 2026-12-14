import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { buttonClass } from "@/components/ui/button";
import { ledgerPage } from "@/features/ledger/context";
import { MoneyText } from "@/features/ledger/components/money";
import { formatIsoDate } from "@/features/ledger/components/tx-list";
import { minorToInput } from "@/lib/format-money";
import { getDebts, toDebtInput } from "@/features/debts/queries";
import { planQuerySchema, STRATEGIES } from "@/features/debts/schemas";
import { SavePlanForm } from "@/features/debts/forms";
import { PlanWarnings, ScheduleTable } from "@/features/debts/view";
import { compareStrategies, DEBT_FORMULA_VERSION } from "@/engine/debt";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("debts.plan"))("title") };
}

const DEFAULT_THRESHOLD = 500000n; // EGP 5,000 (D3-2), editable on the page

export default async function PlanPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { locale } = await params;
  const ctx = await ledgerPage(locale);
  const sp = await searchParams;
  const q = planQuerySchema(ctx.currency).parse({ budget: sp.budget, threshold: sp.threshold, strategy: sp.strategy });
  const [t, d, format, debts] = await Promise.all([getTranslations("debts.plan"), getTranslations("debts"), getFormatter(), getDebts(ctx.today)]);
  const active = debts.filter((x) => !x.archived && x.currency === ctx.currency);
  const names = new Map(active.map((x) => [x.id, x.name]));
  const threshold = q.threshold && q.threshold.minor >= 0n ? q.threshold.minor : DEFAULT_THRESHOLD;
  const selected = q.strategy ?? "avalanche";
  const control = "min-h-11 rounded-control border border-line-strong bg-surface px-3 text-[15px]";

  const results = q.budget ? compareStrategies({ currency: ctx.currency, monthlyBudgetMinor: q.budget.minor, hybridThresholdMinor: threshold, debts: active.map(toDebtInput) }) : null;
  const query = (strategy: string) =>
    `/app/debts/plan?${new URLSearchParams({ budget: sp.budget ?? "", threshold: minorToInput(threshold, ctx.currency), strategy })}`;
  const exportHref = (strategy: string) =>
    `/${locale}/app/debts/plan/export?${new URLSearchParams({ budget: sp.budget ?? "", threshold: minorToInput(threshold, ctx.currency), strategy })}`;

  return (
    <>
      <PageHeader title={t("title")} lead={t("lead")} />
      <Alert tone="info">{d("estimateNotice")}</Alert>
      {active.length === 0 ? (
        <EmptyState
          title={d("emptyTitle")}
          body={d("emptyBody")}
          action={
            <Link href="/app/debts/new" className={buttonClass("primary")}>
              {d("add")}
            </Link>
          }
        />
      ) : (
        <>
          <form method="get" className="flex flex-wrap items-end gap-3 rounded-card border border-line bg-surface p-4">
            <label className="flex flex-col gap-1 text-sm font-medium" htmlFor="budget">
              {t("budget")}
              <input id="budget" name="budget" inputMode="decimal" dir="ltr" required defaultValue={sp.budget ?? ""} className={`${control} tabular`} aria-describedby="budget-hint" />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium" htmlFor="threshold">
              {t("threshold")}
              <input id="threshold" name="threshold" inputMode="decimal" dir="ltr" defaultValue={minorToInput(threshold, ctx.currency)} className={`${control} tabular`} />
            </label>
            <input type="hidden" name="strategy" value={selected} />
            <button type="submit" className={buttonClass("primary")}>
              {t("compare")}
            </button>
            <p id="budget-hint" className="basis-full text-[13px] text-muted">
              {t("budgetHint")}
            </p>
            {sp.budget && !q.budget ? (
              <p role="alert" className="basis-full text-[13px] font-medium text-critical">
                {t("budgetError")}
              </p>
            ) : null}
          </form>

          {results ? (
            <>
              <Card title={t("comparisonTitle")} lead={t("comparisonLead")}>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] border-collapse" data-testid="strategy-table">
                    <caption className="sr-only">{t("comparisonTitle")}</caption>
                    <thead>
                      <tr className="border-b border-line">
                        <th scope="col" className="px-2 py-2 text-start text-[13px] font-medium text-muted">
                          {t("measure")}
                        </th>
                        {STRATEGIES.map((s) => (
                          <th key={s} scope="col" className="px-2 py-2 text-start text-[14px] font-semibold">
                            {t(`strategies.${s}`)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b border-line">
                        <th scope="row" className="px-2 py-2 text-start text-[14px] font-medium">{t("months")}</th>
                        {STRATEGIES.map((s) => (
                          <td key={s} className="px-2 py-2 text-[14px] tabular">
                            {results[s].feasible && results[s].payoffDate ? t("monthsValue", { count: results[s].months }) : "—"}
                          </td>
                        ))}
                      </tr>
                      <tr className="border-b border-line">
                        <th scope="row" className="px-2 py-2 text-start text-[14px] font-medium">{t("payoffDate")}</th>
                        {STRATEGIES.map((s) => (
                          <td key={s} className="px-2 py-2 text-[14px] tabular">
                            {results[s].payoffDate ? formatIsoDate(format, results[s].payoffDate!) : "—"}
                          </td>
                        ))}
                      </tr>
                      {(["totalInterestMinor", "totalFeesMinor", "totalPaidMinor"] as const).map((k) => (
                        <tr key={k} className="border-b border-line">
                          <th scope="row" className="px-2 py-2 text-start text-[14px] font-medium">{t(k)}</th>
                          {STRATEGIES.map((s) => (
                            <td key={s} className="px-2 py-2 text-[14px]">
                              {results[s].feasible ? <MoneyText minor={results[s][k]} currency={ctx.currency} display={ctx.display} /> : "—"}
                            </td>
                          ))}
                        </tr>
                      ))}
                      <tr>
                        <th scope="row" className="px-2 py-2 text-start text-[14px] font-medium">{t("order")}</th>
                        {STRATEGIES.map((s) => (
                          <td key={s} className="px-2 py-2 align-top text-[13px]">
                            <ol className="list-decimal ps-4">
                              {results[s].payoffOrder.map((id) => (
                                <li key={id}>{names.get(id)}</li>
                              ))}
                            </ol>
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p className="text-[13px] text-muted">{t("rulesNote", { threshold: minorToInput(threshold, ctx.currency) })}</p>
              </Card>

              <nav aria-label={t("scheduleFor")} className="flex flex-wrap gap-2">
                {STRATEGIES.map((s) => (
                  <Link key={s} href={query(s)} aria-current={s === selected ? "page" : undefined} className={buttonClass(s === selected ? "primary" : "secondary")}>
                    {t(`strategies.${s}`)}
                  </Link>
                ))}
              </nav>
              <Card title={t("scheduleTitle", { strategy: t(`strategies.${selected}`) })} lead={t("scheduleLead", { version: DEBT_FORMULA_VERSION })}>
                <PlanWarnings warnings={results[selected].warnings} names={new Map(debts.map((x) => [x.id, x.name]))} currency={ctx.currency} display={ctx.display} />
                {results[selected].feasible && results[selected].rows.length > 0 ? (
                  <>
                    <div className="flex flex-wrap gap-3">
                      <a href={exportHref(selected)} className={buttonClass("ghost")} download>
                        {t("export")}
                      </a>
                    </div>
                    <ScheduleTable result={results[selected]} names={names} display={ctx.display} />
                    <SavePlanForm strategy={selected} budget={sp.budget ?? ""} threshold={minorToInput(threshold, ctx.currency)} />
                  </>
                ) : null}
              </Card>
              <Card title={t("assumptionsTitle")}>
                <ul className="list-disc ps-5 text-sm">
                  {(["timing", "rounding", "start", "flat", "unsupported", "notQuote"] as const).map((k) => (
                    <li key={k}>{t(`assumptions.${k}`)}</li>
                  ))}
                </ul>
              </Card>
            </>
          ) : null}
        </>
      )}
    </>
  );
}
