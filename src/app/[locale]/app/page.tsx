import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getFormatter, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { buttonClass } from "@/components/ui/button";
import { getProfile, getRecentActivity } from "@/features/settings/queries";
import { ledgerPage } from "@/features/ledger/context";
import { getAccounts, getCategories, getLedgerEntries, getTransactions, getUnconfirmedPlanned } from "@/features/ledger/queries";
import { filterQuery } from "@/features/ledger/filter-query";
import { PERIOD_PRESETS, resolvePeriod } from "@/features/ledger/period";
import { MoneyText } from "@/features/ledger/components/money";
import { TxList, formatIsoDate } from "@/features/ledger/components/tx-list";
import { summarizeCashFlow, type CategoryLine } from "@/engine/cashflow";
import { minimumsDue } from "@/engine/debt";
import { getDebts, toDebtInput } from "@/features/debts/queries";
import type { MoneyDisplay } from "@/lib/format-money";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("overview");
  return { title: t("title") };
}

const KNOWN_ACTION = /^(account\.created|profile\.updated|preferences\.updated|(financial_account|category|transaction|debt|debt_plan|reduction_plan)\.(created|updated|archived|restored)|import\.(created|updated))$/;
const control = "min-h-11 rounded-control border border-line-strong bg-surface px-3 text-[15px]";

function Tile({ label, href, children, foot }: { label: string; href: string; children: ReactNode; foot?: ReactNode }) {
  return (
    <Link href={href} className="flex flex-col gap-1 rounded-card border border-line bg-surface p-5 hover:border-line-strong">
      <span className="text-sm font-medium text-muted">{label}</span>
      <span className="text-[26px] font-bold leading-tight text-ink">{children}</span>
      {foot ? <span className="text-[13px] text-muted">{foot}</span> : null}
    </Link>
  );
}

/** Magnitude across categories: one hue, sorted, amount and share written beside each bar. */
function CategoryBars({
  lines,
  names,
  currency,
  display,
  hrefFor,
  emptyText,
  unavailable,
}: {
  lines: readonly CategoryLine[];
  names: Map<string, string>;
  currency: string;
  display: MoneyDisplay;
  hrefFor: (id: string) => string;
  emptyText: string;
  unavailable: string;
}) {
  if (lines.length === 0) return <p className="text-sm text-muted">{emptyText}</p>;
  return (
    <ul className="flex flex-col gap-3">
      {lines.map((l) => {
        const pct = l.share ? Math.round(Number(l.share) * 1000) / 10 : null;
        return (
          <li key={l.categoryId}>
            <Link href={hrefFor(l.categoryId)} className="flex flex-col gap-1.5 rounded-control py-1 hover:bg-ground">
              <span className="flex items-baseline justify-between gap-3 text-[15px]">
                <span className="truncate font-medium">{names.get(l.categoryId) ?? "—"}</span>
                <span className="flex items-baseline gap-2">
                  <MoneyText minor={l.amount.minor} currency={currency} display={display} className="font-semibold" />
                  <span className="tabular w-14 text-end text-[13px] text-muted">{pct === null ? unavailable : `${pct}%`}</span>
                </span>
              </span>
              <span aria-hidden="true" className="block h-2 w-full rounded-full bg-line">
                <span className="block h-2 rounded-full bg-accent" style={{ width: `${pct ?? 0}%` }} />
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export default async function OverviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ notice?: string; period?: string; from?: string; to?: string; currency?: string }>;
}) {
  const { locale } = await params;
  const ctx = await ledgerPage(locale);
  const sp = await searchParams;
  const { preset, period } = resolvePeriod(sp, ctx.today, ctx.prefs.monthStartDay);

  const [t, a, tx, acc, profile, activity, format, accounts, categories, entries, unconfirmed, upcoming, debts] = await Promise.all([
    getTranslations("overview"),
    getTranslations("auth"),
    getTranslations("ledger.tx"),
    getTranslations("ledger.accounts"),
    getProfile(),
    getRecentActivity(6),
    getFormatter(),
    getAccounts(),
    getCategories(),
    getLedgerEntries(period),
    getUnconfirmedPlanned(ctx.today),
    ctx.today <= period.to ? getTransactions({ from: ctx.today > period.from ? ctx.today : period.from, to: period.to, status: "planned" }, 20) : Promise.resolve({ rows: [], hasNext: false }),
    getDebts(ctx.today),
  ]);

  const summary = summarizeCashFlow(entries, period);
  const currencies = summary.currencies.map((s) => s.currency);
  const currency = sp.currency && currencies.includes(sp.currency) ? sp.currency : ctx.currency;
  const cur = summary.currencies.find((s) => s.currency === currency);
  const activeAccounts = accounts.filter((x) => !x.archived);
  const accountNames = new Map(accounts.map((x) => [x.id, x.name]));
  const categoryNames = new Map(categories.map((c) => [c.id, c.name]));
  const range = { from: period.from, to: period.to };
  const drill = (extra: Record<string, string>) => `/app/transactions${filterQuery({ ...range, status: "actual", ...extra })}`;
  const zero = 0n;
  const activeDebts = debts.filter((d) => !d.archived && d.currency === ctx.currency);
  const debtTotal = activeDebts.reduce((sum, d) => sum + d.effectiveBalanceMinor, 0n);
  const debtAsOf = activeDebts.map((d) => d.effectiveAsOf).sort()[0];
  const due = activeDebts.length ? minimumsDue(ctx.currency, activeDebts.map(toDebtInput), period.from, period.to) : null;
  const balanceTotals = new Map<string, bigint>();
  for (const x of activeAccounts) balanceTotals.set(x.currency, (balanceTotals.get(x.currency) ?? 0n) + x.balanceMinor);

  return (
    <>
      <PageHeader title={t("title")} lead={profile?.displayName ? t("welcome", { name: profile.displayName }) : t("welcomeNoName")} />
      {sp.notice === "confirmed" ? <Alert tone="success">{a("confirmedNotice")}</Alert> : null}
      {sp.notice === "password-reset" ? <Alert tone="success">{a("resetDone")}</Alert> : null}

      {!ctx.prefs.onboardingCompletedAt ? (
        <Card title={t("onboardingTitle")} lead={t("onboardingBody")}>
          <div>
            <Link href="/app/onboarding" className={buttonClass("primary")}>
              {t("onboardingCta")}
            </Link>
          </div>
        </Card>
      ) : null}

      {activeAccounts.length === 0 ? (
        <EmptyState
          title={t("firstAccountTitle")}
          body={t("firstAccountBody")}
          action={
            <Link href="/app/accounts/new" className={buttonClass("primary")}>
              {acc("add")}
            </Link>
          }
        />
      ) : (
        <>
          <form method="get" className="flex flex-wrap items-end gap-3 rounded-card border border-line bg-surface p-4" aria-label={t("periodLabel")}>
            <label className="flex flex-col gap-1 text-sm font-medium">
              {t("periodLabel")}
              <select name="period" defaultValue={preset} className={control}>
                {PERIOD_PRESETS.map((p) => (
                  <option key={p} value={p}>
                    {t(`presets.${p}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">
              {t("from")}
              <input type="date" name="from" dir="ltr" defaultValue={period.from} className={control} />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">
              {t("to")}
              <input type="date" name="to" dir="ltr" defaultValue={period.to} className={control} />
            </label>
            {currencies.length > 1 ? (
              <label className="flex flex-col gap-1 text-sm font-medium">
                {t("currencyLabel")}
                <select name="currency" defaultValue={currency} className={control}>
                  {currencies.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <button type="submit" className={buttonClass("secondary")}>
              {t("show")}
            </button>
            <p className="basis-full text-sm text-muted" data-testid="period-range">
              {t("periodRange", { from: formatIsoDate(format, period.from), to: formatIsoDate(format, period.to) })}
            </p>
          </form>

          <section aria-label={t("net")} className="grid gap-4 sm:grid-cols-3">
            <Tile label={t("received")} href={drill({ kind: "income" })}>
              <MoneyText minor={cur?.received.minor ?? zero} currency={currency} display={ctx.display} />
            </Tile>
            <Tile
              label={t("paid")}
              href={drill({ kind: "expense" })}
              foot={cur && cur.refunds.minor > 0n ? t.rich("refundsLine", { amount: () => <MoneyText minor={cur.refunds.minor} currency={currency} display={ctx.display} /> }) : undefined}
            >
              <MoneyText minor={cur?.paid.minor ?? zero} currency={currency} display={ctx.display} />
            </Tile>
            <Tile label={t("net")} href={drill({})} foot={t("countLine", { count: cur?.actualCount ?? 0 })}>
              <MoneyText minor={cur?.net.minor ?? zero} currency={currency} display={ctx.display} />
            </Tile>
          </section>
          <p className="-mt-2 text-[13px] text-muted">{t("formula")}</p>
          {summary.currencies.length > 1 ? (
            <p className="text-sm text-muted">
              {summary.currencies
                .filter((s) => s.currency !== currency)
                .map((s) => (
                  <Link key={s.currency} href={`/app?${new URLSearchParams({ period: preset, from: period.from, to: period.to, currency: s.currency })}`} className="me-3 underline">
                    {t("otherCurrency", { currency: s.currency })}
                  </Link>
                ))}
            </p>
          ) : null}

          {!cur || (cur.actualCount === 0 && cur.plannedCount === 0) ? (
            <EmptyState
              title={t("noActivityTitle")}
              body={t("noActivityBody")}
              action={
                <Link href="/app/transactions/new" className={buttonClass("primary")}>
                  {t("addTransaction")}
                </Link>
              }
            />
          ) : null}

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title={t("spendingTitle")}>
              <CategoryBars
                lines={cur?.expenseByCategory ?? []}
                names={categoryNames}
                currency={currency}
                display={ctx.display}
                hrefFor={(id) => drill({ category: id })}
                emptyText={t("categoryEmpty")}
                unavailable={t("shareUnavailable")}
              />
            </Card>
            <Card title={t("incomeTitle")}>
              <CategoryBars
                lines={cur?.incomeByCategory ?? []}
                names={categoryNames}
                currency={currency}
                display={ctx.display}
                hrefFor={(id) => drill({ category: id })}
                emptyText={t("categoryEmpty")}
                unavailable={t("shareUnavailable")}
              />
            </Card>
          </div>

          <Card title={t("balancesTitle")} lead={t("balancesAsOf")}>
            <ul className="flex flex-col divide-y divide-line">
              {activeAccounts.map((x) => (
                <li key={x.id}>
                  <Link href={`/app/accounts/${x.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:bg-ground">
                    <span>
                      <span className="text-[15px] font-medium">{x.name}</span>
                      <span className="ms-2 text-[13px] text-muted">{acc(`kinds.${x.kind}`)}</span>
                    </span>
                    <MoneyText minor={x.balanceMinor} currency={x.currency} display={ctx.display} className="font-semibold" />
                  </Link>
                </li>
              ))}
            </ul>
            {[...balanceTotals.entries()].map(([c, total]) => (
              <p key={c} className="flex justify-between border-t border-line-strong pt-3 text-[15px] font-semibold">
                <span>{t("balancesTotal", { currency: c })}</span>
                <MoneyText minor={total} currency={c} display={ctx.display} />
              </p>
            ))}
          </Card>

          <Card title={t("plannedTitle")} lead={t("plannedLead")}>
            {cur && cur.plannedCount > 0 ? (
              <p className="text-sm">
                {t.rich("plannedTotals", {
                  in: () => <MoneyText minor={cur.plannedInflow.minor} currency={currency} display={ctx.display} />,
                  out: () => <MoneyText minor={cur.plannedOutflow.minor} currency={currency} display={ctx.display} />,
                })}
              </p>
            ) : null}
            {unconfirmed.length ? (
              <section className="flex flex-col gap-1">
                <h3 className="text-[15px] font-semibold">{t("unconfirmedTitle")}</h3>
                <TxList rows={unconfirmed} accountNames={accountNames} categoryNames={categoryNames} display={ctx.display} today={ctx.today} />
              </section>
            ) : null}
            {upcoming.rows.length ? (
              <section className="flex flex-col gap-1">
                <h3 className="text-[15px] font-semibold">{t("upcomingTitle")}</h3>
                <TxList rows={upcoming.rows} accountNames={accountNames} categoryNames={categoryNames} display={ctx.display} today={ctx.today} />
              </section>
            ) : null}
            {!unconfirmed.length && !upcoming.rows.length ? <p className="text-sm text-muted">{t("plannedEmpty")}</p> : null}
            <div>
              <Link href="/app/transactions/new?status=planned" className={buttonClass("secondary")}>
                {tx("add")}
              </Link>
            </div>
          </Card>
        </>
      )}

      {activeDebts.length > 0 && due ? (
        <Card title={t("debtTitle")} lead={t("debtLead")}>
          <dl className="grid gap-4 sm:grid-cols-2" data-testid="debt-summary">
            <div className="flex flex-col gap-1">
              <dt className="text-sm font-medium text-muted">{t("debtTotal")}</dt>
              <dd className="text-[22px] font-bold">
                <MoneyText minor={debtTotal} currency={ctx.currency} display={ctx.display} />
              </dd>
              <dd className="text-[13px] text-muted">{t("debtAsOf", { date: debtAsOf ? formatIsoDate(format, debtAsOf) : "—" })}</dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-sm font-medium text-muted">{t("debtMinimums")}</dt>
              <dd className="text-[22px] font-bold">
                <MoneyText minor={due.totalMinor} currency={ctx.currency} display={ctx.display} />
              </dd>
              <dd className="text-[13px] text-muted">{t("debtMinimumsNote", { count: due.items.length })}</dd>
            </div>
          </dl>
          {due.excluded.length ? <Alert tone="warning">{t("debtExcluded", { count: due.excluded.length })}</Alert> : null}
          <div>
            <Link href="/app/debts" className={buttonClass("secondary")}>
              {t("debtOpen")}
            </Link>
          </div>
        </Card>
      ) : null}

      <Card title={t("activityTitle")}>
        {activity.length === 0 ? (
          <p className="text-sm text-muted">{t("activityEmpty")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {activity.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <span>{KNOWN_ACTION.test(entry.action) ? t(`activity.${entry.action.replace(".", "_")}` as "activity.account_created") : entry.action}</span>
                <time className="tabular text-muted" dateTime={entry.occurredAt}>
                  {format.dateTime(new Date(entry.occurredAt), { dateStyle: "medium", timeStyle: "short", timeZone: ctx.prefs.timezone })}
                </time>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
