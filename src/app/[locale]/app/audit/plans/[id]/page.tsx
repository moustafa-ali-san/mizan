import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { z } from "zod";
import { Link } from "@/i18n/navigation";
import { Card, PageHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { SubmitButton } from "@/components/submit-button";
import { ledgerPage } from "@/features/ledger/context";
import { getCategories } from "@/features/ledger/queries";
import { MoneyText } from "@/features/ledger/components/money";
import { formatIsoDate } from "@/features/ledger/components/tx-list";
import { getAuditEntries, getFindingRecords, getReductionPlans } from "@/features/audit/queries";
import { archiveReductionPlanAction } from "@/features/audit/actions";
import { planDaysElapsed, planWindow, spentInScope } from "@/engine/audit";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("audit.plan"))("title") };
}

/**
 * A 30-day reduction plan. Progress is the spending recorded in each item's scope since the start
 * date: actual transactions only, nothing assumed.
 */
export default async function ReductionPlanPage({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ notice?: string }> }) {
  const { locale, id } = await params;
  const ctx = await ledgerPage(locale);
  if (!z.uuid().safeParse(id).success) notFound();
  const [t, a, format, plans, records, categories, { notice }] = await Promise.all([
    getTranslations("audit.plan"),
    getTranslations("audit"),
    getFormatter(),
    getReductionPlans(),
    getFindingRecords(),
    getCategories(),
    searchParams,
  ]);
  const plan = plans.find((p) => p.id === id);
  if (!plan) notFound();
  const window = planWindow(plan.startDate);
  const until = ctx.today < window.to ? ctx.today : window.to;
  const entries = ctx.today >= window.from ? await getAuditEntries(ctx.currency, { from: window.from, to: until }) : [];
  const catNames = new Map(categories.map((c) => [c.id, c.name]));
  const byId = new Map(records.map((r) => [r.id, r]));
  const elapsed = planDaysElapsed(plan.startDate, ctx.today);
  const money = (m: bigint) => <MoneyText minor={m} currency={ctx.currency} display={ctx.display} />;
  const date = (d: string) => formatIsoDate(format, d);

  return (
    <>
      <PageHeader title={t("title")} lead={t("lead", { from: date(window.from), to: date(window.to) })} />
      {notice === "created" ? <Alert tone="success">{t("created")}</Alert> : null}
      {plan.archived ? <Alert tone="info">{t("archivedNotice")}</Alert> : null}
      <Alert tone="info">{t("estimate")}</Alert>
      <p className="text-sm font-medium" data-testid="plan-days">
        {t("days", { elapsed })}
      </p>
      <Card title={t("itemsTitle")}>
        <ul className="flex flex-col divide-y divide-line" data-testid="plan-items">
          {plan.items.map((item) => {
            const r = byId.get(item.findingId);
            if (!r || !r.categoryId) return null;
            const payeeKey = r.kind === "recurring" && typeof r.detail.payeeKey === "string" ? r.detail.payeeKey : undefined;
            const spent = spentInScope(entries, { categoryId: r.categoryId, ...(payeeKey !== undefined ? { payeeKey } : {}) }, window.from, until);
            const over = spent > item.targetMinor;
            const left = item.targetMinor - spent;
            return (
              <li key={item.findingId} className="flex flex-col gap-1 py-3">
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium" dir="auto">
                    {a(`kinds.${r.kind}`)} · {catNames.get(r.categoryId)}
                    {payeeKey ? ` · ${payeeKey}` : ""}
                  </span>
                  <Badge tone={over ? "critical" : "positive"}>{over ? t("over") : t("within")}</Badge>
                </span>
                <span className="text-sm">
                  {t.rich("itemLine", { spent: () => money(spent), target: () => money(item.targetMinor), baseline: () => money(r.baselineMinor ?? 0n) })}
                </span>
                <span className="text-[13px] text-muted">{over ? t.rich("overBy", { amount: () => money(-left) }) : t.rich("leftLine", { amount: () => money(left) })}</span>
              </li>
            );
          })}
        </ul>
      </Card>
      <Card title={plan.archived ? t("restore") : t("archive")}>
        <form action={archiveReductionPlanAction} className="flex flex-wrap gap-3">
          <input type="hidden" name="locale_current" value={locale} />
          <input type="hidden" name="id" value={plan.id} />
          <input type="hidden" name="archived" value={plan.archived ? "0" : "1"} />
          <SubmitButton label={plan.archived ? t("restore") : t("archive")} variant={plan.archived ? "secondary" : "danger"} />
          <Link href="/app/audit" className={buttonClass("ghost")}>
            {t("back")}
          </Link>
        </form>
      </Card>
    </>
  );
}
