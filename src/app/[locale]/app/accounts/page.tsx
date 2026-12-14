import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { ledgerPage } from "@/features/ledger/context";
import { getAccounts } from "@/features/ledger/queries";
import { MoneyText } from "@/features/ledger/components/money";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("ledger.accounts"))("title") };
}

export default async function AccountsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ archived?: string }> }) {
  const { locale } = await params;
  const { display } = await ledgerPage(locale);
  const { archived } = await searchParams;
  const showArchived = archived === "1";
  const [t, o, all] = await Promise.all([getTranslations("ledger.accounts"), getTranslations("overview"), getAccounts()]);
  const active = all.filter((a) => !a.archived);
  const list = showArchived ? all : active;
  const totals = new Map<string, bigint>();
  for (const a of active) totals.set(a.currency, (totals.get(a.currency) ?? 0n) + a.balanceMinor);

  return (
    <>
      <PageHeader title={t("title")} lead={t("lead")} />
      <div className="flex flex-wrap gap-3">
        <Link href="/app/accounts/new" className={buttonClass("primary")}>
          {t("add")}
        </Link>
        {all.some((a) => a.archived) ? (
          <Link href={showArchived ? "/app/accounts" : "/app/accounts?archived=1"} className={buttonClass("ghost")}>
            {showArchived ? t("hideArchived") : t("showArchived")}
          </Link>
        ) : null}
      </div>
      {list.length === 0 ? (
        <EmptyState title={t("emptyTitle")} body={t("emptyBody")} />
      ) : (
        <Card>
          <ul className="flex flex-col divide-y divide-line">
            {list.map((a) => (
              <li key={a.id}>
                <Link href={`/app/accounts/${a.id}`} className="flex flex-wrap items-center justify-between gap-2 py-3 hover:bg-ground">
                  <span className="flex flex-col">
                    <span className="text-[15px] font-semibold">{a.name}</span>
                    <span className="text-[13px] text-muted">{t(`kinds.${a.kind}`)}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    {a.archived ? <Badge>{t("archivedBadge")}</Badge> : null}
                    <MoneyText minor={a.balanceMinor} currency={a.currency} display={display} className="text-[15px] font-semibold" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {[...totals.entries()].map(([currency, total]) => (
            <p key={currency} className="flex justify-between border-t border-line-strong pt-3 text-[15px] font-semibold">
              <span>{o("balancesTotal", { currency })}</span>
              <MoneyText minor={total} currency={currency} display={display} />
            </p>
          ))}
        </Card>
      )}
    </>
  );
}
