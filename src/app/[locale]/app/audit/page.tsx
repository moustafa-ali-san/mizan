import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { ledgerPage } from "@/features/ledger/context";
import { getCategories } from "@/features/ledger/queries";
import { MoneyText } from "@/features/ledger/components/money";
import { formatIsoDate } from "@/features/ledger/components/tx-list";
import { minorToInput } from "@/lib/format-money";
import { getAuditRun, getFindingRecords, getReductionPlans } from "@/features/audit/queries";
import { CreatePlanForm, FindingDecision, ReopenFinding } from "@/features/audit/forms";
import { findingLabel } from "@/features/audit/view";
import { AUDIT_FORMULA_VERSION, findingBaseline, savingEstimate, type Finding } from "@/engine/audit";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("audit"))("title") };
}

export default async function AuditPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const ctx = await ledgerPage(locale);
  const [t, format, run, records, categories, plans] = await Promise.all([
    getTranslations("audit"),
    getFormatter(),
    getAuditRun(ctx.currency, ctx.today, ctx.prefs.monthStartDay),
    getFindingRecords(),
    getCategories(),
    getReductionPlans(),
  ]);
  const catNames = new Map(categories.map((c) => [c.id, c.name]));
  const payees = new Map(run.entries.map((e) => [e.id, e.payee ?? ""]));
  const byKey = new Map(records.map((r) => [r.key, r]));
  const hidden = (f: Finding) => {
    const r = byKey.get(f.key);
    if (!r || r.status === "open") return false;
    if (r.status === "snoozed") return (r.snoozeUntil ?? "") > ctx.today;
    return true;
  };
  const open = run.findings.filter((f) => !hidden(f));
  const accepted = records.filter((r) => r.status === "accepted" && r.currency === ctx.currency);
  const setAside = records.filter((r) => r.status === "dismissed" || (r.status === "snoozed" && (r.snoozeUntil ?? "") > ctx.today));
  const activePlan = plans.find((p) => !p.archived);
  const money = (m: bigint) => <MoneyText minor={m} currency={ctx.currency} display={ctx.display} />;
  const months = [...run.months].reverse();
  const monthly = [...run.monthly].reverse();
  const shown = categories.filter((c) => c.kind === "expense" && monthly.some((m) => (m.byCategory.get(c.id) ?? 0n) !== 0n));
  const date = (d: string) => formatIsoDate(format, d);

  return (
    <>
      <PageHeader title={t("title")} lead={t("lead")} />
      <Alert tone="info">{t("notice")}</Alert>
      <div className="flex flex-wrap gap-3">
        <Link href="/app/audit/import" className={buttonClass("primary")}>
          {t("importCta")}
        </Link>
        <Link href="/app/transactions/new" className={buttonClass("secondary")}>
          {t("addCta")}
        </Link>
      </div>

      {run.entries.length === 0 ? (
        <EmptyState title={t("emptyTitle")} body={t("emptyBody")} />
      ) : (
        <>
          <Card title={t("findings.title")} lead={t("findings.lead", { from: date(run.months.at(-1)!.from), to: ctx.today ? date(ctx.today) : "" })}>
            {open.length === 0 ? (
              <p className="text-sm text-muted">{t("findings.none")}</p>
            ) : (
              <ul className="flex flex-col gap-4" data-testid="findings">
                {open.map((f) => {
                  const baseline = findingBaseline(f);
                  const label = findingLabel(f, catNames, payees);
                  return (
                    <li key={f.key} className="flex flex-col gap-3 rounded-card border border-line p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={f.kind === "duplicate" ? "warning" : "info"}>{t(`kinds.${f.kind}`)}</Badge>
                        {f.kind === "recurring" ? <Badge>{t(`strength.${f.strength}`)}</Badge> : null}
                        <h3 className="text-[15px] font-semibold" dir="auto">
                          {label}
                        </h3>
                      </div>
                      <p className="text-sm">
                        {f.kind === "recurring"
                          ? t.rich("findings.recurring", { frequency: t(`frequency.${f.frequency}`), count: f.transactionIds.length, from: date(f.firstDate), to: date(f.lastDate), amount: () => money(f.medianAmountMinor), monthly: () => money(f.monthlyBaselineMinor) })
                          : null}
                        {f.kind === "duplicate" ? t.rich("findings.duplicate", { amount: () => money(f.amountMinor) }) : null}
                        {f.kind === "bank_fees"
                          ? t.rich("findings.bank_fees", { count: f.transactionIds.length, from: date(f.window.from), to: date(f.window.to), total: () => money(f.totalMinor), monthly: () => money(f.monthlyBaselineMinor) })
                          : null}
                        {f.kind === "category_rise"
                          ? t.rich("findings.category_rise", { from: date(f.month.from), to: date(f.month.to), pct: Math.round(Number(f.ratio) * 100), amount: () => money(f.amountMinor), baseline: () => money(f.baselineMinor) })
                          : null}
                      </p>
                      {f.kind === "duplicate" ? (
                        <p className="flex flex-wrap gap-3 text-sm">
                          {f.transactionIds.map((id, i) => (
                            <Link key={id} href={`/app/transactions/${id}`} className="underline">
                              {t("findings.openTx", { n: i + 1 })}
                            </Link>
                          ))}
                        </p>
                      ) : null}
                      <FindingDecision findingKey={f.key} canAccept={baseline !== null} baseline={baseline === null ? "" : minorToInput(baseline, ctx.currency)} currency={ctx.currency} />
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="text-[13px] text-muted">{t("findings.rules", { version: AUDIT_FORMULA_VERSION })}</p>
          </Card>

          <Card title={t("accepted.title")} lead={t("accepted.lead")}>
            {accepted.length === 0 ? (
              <p className="text-sm text-muted">{t("accepted.none")}</p>
            ) : (
              <>
                <ul className="flex flex-col divide-y divide-line" data-testid="accepted">
                  {accepted.map((r) => {
                    const s = savingEstimate(r.baselineMinor ?? 0n, r.targetMinor ?? 0n);
                    return (
                      <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <span className="flex flex-col">
                          <span className="font-medium" dir="auto">
                            {t(`kinds.${r.kind}`)} · {r.categoryId ? catNames.get(r.categoryId) : ""}
                            {typeof r.detail.payeeKey === "string" && r.detail.payeeKey ? ` · ${r.detail.payeeKey}` : ""}
                          </span>
                          <span className="text-[13px] text-muted">
                            {t.rich("accepted.line", { baseline: () => money(r.baselineMinor ?? 0n), target: () => money(r.targetMinor ?? 0n), monthly: () => money(s.monthlyMinor), yearly: () => money(s.yearlyMinor) })}
                          </span>
                        </span>
                        <ReopenFinding findingKey={r.key} />
                      </li>
                    );
                  })}
                </ul>
                {activePlan ? (
                  <Link href={`/app/audit/plans/${activePlan.id}`} className={buttonClass("secondary")}>
                    {t("plan.open")}
                  </Link>
                ) : (
                  <CreatePlanForm />
                )}
              </>
            )}
          </Card>

          <Card title={t("monthly.title")} lead={t("monthly.lead")}>
            {shown.length === 0 ? (
              <p className="text-sm text-muted">{t("monthly.none")}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] border-collapse" data-testid="monthly-table">
                  <caption className="sr-only">{t("monthly.title")}</caption>
                  <thead>
                    <tr className="border-b border-line">
                      <th scope="col" className="px-2 py-2 text-start text-[13px] font-medium text-muted">
                        {t("monthly.category")}
                      </th>
                      {months.map((m) => (
                        <th key={m.from} scope="col" className="px-2 py-2 text-end text-[13px] font-medium text-muted">
                          {format.dateTime(new Date(`${m.from}T00:00:00Z`), { month: "short", year: "numeric", timeZone: "UTC" })}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((c) => (
                      <tr key={c.id} className="border-b border-line">
                        <th scope="row" className="px-2 py-2 text-start text-[14px] font-medium">
                          {c.name}
                        </th>
                        {monthly.map((m) => (
                          <td key={m.from} className="px-2 py-2 text-end text-[14px]">
                            {money(m.byCategory.get(c.id) ?? 0n)}
                          </td>
                        ))}
                      </tr>
                    ))}
                    <tr>
                      <th scope="row" className="px-2 py-2 text-start text-[14px] font-semibold">
                        {t("monthly.total")}
                      </th>
                      {monthly.map((m) => (
                        <td key={m.from} className="px-2 py-2 text-end text-[14px] font-semibold">
                          {money([...m.byCategory.values()].reduce((a, v) => a + v, 0n))}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      {setAside.length > 0 ? (
        <Card title={t("setAside.title")}>
          <ul className="flex flex-col divide-y divide-line">
            {setAside.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                <span>
                  {t(`kinds.${r.kind}`)} · {r.status === "snoozed" ? t("setAside.snoozed", { date: date(r.snoozeUntil ?? "") }) : t("setAside.dismissed")}
                </span>
                <ReopenFinding findingKey={r.key} />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {plans.length > 0 ? (
        <Card title={t("plan.listTitle")}>
          <ul className="flex flex-col divide-y divide-line">
            {plans.map((p) => (
              <li key={p.id}>
                <Link href={`/app/audit/plans/${p.id}`} className="flex flex-wrap justify-between gap-2 py-3 hover:bg-ground">
                  <span className="font-medium">{t("plan.listItem", { date: date(p.startDate) })}</span>
                  {p.archived ? <Badge>{t("plan.archived")}</Badge> : null}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}
