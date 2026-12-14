import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { buttonClass } from "@/components/ui/button";
import { ledgerPage } from "@/features/ledger/context";
import { MoneyText } from "@/features/ledger/components/money";
import { formatIsoDate } from "@/features/ledger/components/tx-list";
import { getDebts, getPlans } from "@/features/debts/queries";
import { SUPPORTED } from "@/features/debts/schemas";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("debts"))("title") };
}

export default async function DebtsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ archived?: string }> }) {
  const { locale } = await params;
  const { display, today } = await ledgerPage(locale);
  const showArchived = (await searchParams).archived === "1";
  const [t, format, all, plans] = await Promise.all([getTranslations("debts"), getFormatter(), getDebts(today), getPlans()]);
  const active = all.filter((d) => !d.archived);
  const list = showArchived ? all : active;
  const totals = new Map<string, bigint>();
  for (const d of active) totals.set(d.currency, (totals.get(d.currency) ?? 0n) + d.effectiveBalanceMinor);
  const asOf = active.map((d) => d.effectiveAsOf).sort()[0];

  return (
    <>
      <PageHeader title={t("title")} lead={t("lead")} />
      <Alert tone="info">{t("estimateNotice")}</Alert>
      <div className="flex flex-wrap gap-3">
        <Link href="/app/debts/new" className={buttonClass("primary")}>
          {t("add")}
        </Link>
        {active.length > 0 ? (
          <Link href="/app/debts/plan" className={buttonClass("secondary")}>
            {t("compare")}
          </Link>
        ) : null}
        {all.some((d) => d.archived) ? (
          <Link href={showArchived ? "/app/debts" : "/app/debts?archived=1"} className={buttonClass("ghost")}>
            {showArchived ? t("hideArchived") : t("showArchived")}
          </Link>
        ) : null}
      </div>
      {list.length === 0 ? (
        <EmptyState title={t("emptyTitle")} body={t("emptyBody")} />
      ) : (
        <Card>
          <ul className="flex flex-col divide-y divide-line" data-testid="debt-list">
            {list.map((d) => (
              <li key={d.id}>
                <Link href={`/app/debts/${d.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3 hover:bg-ground">
                  <span className="flex flex-col">
                    <span className="text-[15px] font-semibold">{d.name}</span>
                    <span className="text-[13px] text-muted">
                      {t(`kinds.${d.kind}`)} · {t(`rateTypes.${d.rateType}`)}
                      {d.ratePercent !== null && d.rateType !== "zero" ? ` ${d.ratePercent}%` : ""} · {t("asOfShort", { date: formatIsoDate(format, d.effectiveAsOf) })}
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    {!SUPPORTED.has(d.rateType) ? <Badge tone="warning">{t("unsupportedBadge")}</Badge> : null}
                    {d.minAssumed ? <Badge tone="info">{t("assumedBadge")}</Badge> : null}
                    {d.balanceSource === "account" ? <Badge tone="info">{t("linkedBadge")}</Badge> : null}
                    {d.archived ? <Badge>{t("archivedBadge")}</Badge> : null}
                    <MoneyText minor={d.effectiveBalanceMinor} currency={d.currency} display={display} className="text-[15px] font-semibold" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {[...totals.entries()].map(([currency, total]) => (
            <p key={currency} className="flex justify-between border-t border-line-strong pt-3 text-[15px] font-semibold">
              <span>{t("total", { currency, date: asOf ? formatIsoDate(format, asOf) : "" })}</span>
              <MoneyText minor={total} currency={currency} display={display} />
            </p>
          ))}
        </Card>
      )}
      {plans.filter((p) => !p.archived).length > 0 ? (
        <Card title={t("plan.savedTitle")}>
          <ul className="flex flex-col divide-y divide-line">
            {plans
              .filter((p) => !p.archived)
              .map((p) => (
                <li key={p.id}>
                  <Link href={`/app/debts/plans/${p.id}`} className="flex flex-wrap justify-between gap-2 py-3 hover:bg-ground">
                    <span className="font-medium">{p.name}</span>
                    <span className="text-[13px] text-muted">
                      {t(`plan.strategies.${p.strategy}`)} · {format.dateTime(new Date(p.createdAt), { dateStyle: "medium" })}
                    </span>
                  </Link>
                </li>
              ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}
