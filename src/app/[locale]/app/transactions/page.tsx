import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { buttonClass } from "@/components/ui/button";
import { ledgerPage } from "@/features/ledger/context";
import { getAccounts, getCategories, getTransactions } from "@/features/ledger/queries";
import { listFilterSchema } from "@/features/ledger/schemas";
import { filterQuery } from "@/features/ledger/filter-query";
import { TxList } from "@/features/ledger/components/tx-list";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("ledger.tx"))("title") };
}

const control = "min-h-11 rounded-control border border-line-strong bg-surface px-3 text-[15px]";

export default async function TransactionsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale } = await params;
  const ctx = await ledgerPage(locale);
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const filter = listFilterSchema.parse({
    from: one("from"),
    to: one("to"),
    kind: one("kind"),
    status: one("status"),
    account: one("account"),
    category: one("category"),
    archived: one("archived"),
    page: one("page"),
  });
  const page = filter.page ?? 1;
  const [t, accounts, categories, { rows, hasNext }] = await Promise.all([getTranslations("ledger.tx"), getAccounts(), getCategories(), getTransactions(filter)]);
  const { page: _page, ...base } = filter;
  void _page;
  const filtered = Object.values(base).some((v) => v !== undefined);
  const notice = one("notice");

  return (
    <>
      <PageHeader title={t("title")} lead={t("lead")} />
      {notice === "created" ? <Alert tone="success">{t("created")}</Alert> : null}
      {notice === "transfer" ? <Alert tone="success">{(await getTranslations("ledger.transfers"))("created")}</Alert> : null}
      <div className="flex flex-wrap gap-3">
        <Link href="/app/transactions/new" className={buttonClass("primary")}>
          {t("add")}
        </Link>
        <Link href="/app/transfers/new" className={buttonClass("secondary")}>
          {t("addTransfer")}
        </Link>
      </div>

      <Card title={t("filters")}>
        <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-1 text-sm font-medium">
            {t("from")}
            <input type="date" name="from" dir="ltr" defaultValue={filter.from} className={control} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            {t("to")}
            <input type="date" name="to" dir="ltr" defaultValue={filter.to} className={control} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            {t("kind")}
            <select name="kind" defaultValue={filter.kind ?? ""} className={control}>
              <option value="">{t("allKinds")}</option>
              <option value="income">{t("kinds.income")}</option>
              <option value="expense">{t("kinds.expense")}</option>
              <option value="refund">{t("kinds.refund")}</option>
              <option value="transfer">{t("transfers")}</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            {t("status")}
            <select name="status" defaultValue={filter.status ?? ""} className={control}>
              <option value="">{t("allStatuses")}</option>
              <option value="actual">{t("statuses.actual")}</option>
              <option value="planned">{t("statuses.planned")}</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            {t("account")}
            <select name="account" defaultValue={filter.account ?? ""} className={control}>
              <option value="">{t("allAccounts")}</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            {t("category")}
            <select name="category" defaultValue={filter.category ?? ""} className={control}>
              <option value="">{t("allCategories")}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-h-11 items-center gap-2 self-end text-sm font-medium">
            <input type="checkbox" name="archived" value="1" defaultChecked={filter.archived === "1"} className="size-4" />
            {t("includeArchived")}
          </label>
          <div className="flex flex-wrap items-end gap-2">
            <button type="submit" className={buttonClass("secondary")}>
              {t("apply")}
            </button>
            {filtered ? (
              <Link href="/app/transactions" className={buttonClass("ghost")}>
                {t("clear")}
              </Link>
            ) : null}
          </div>
        </form>
        <div className="flex flex-col gap-1 border-t border-line pt-3">
          <a href={`/${locale}/app/transactions/export${filterQuery(base)}`} className={buttonClass("ghost", "self-start")} download>
            {t("export")}
          </a>
          <p className="text-[13px] text-muted">{t("exportHint")}</p>
        </div>
      </Card>

      {rows.length === 0 ? (
        <EmptyState title={filtered ? t("emptyFiltered") : t("emptyTitle")} body={filtered ? "" : t("emptyBody")} />
      ) : (
        <Card>
          <TxList
            rows={rows}
            accountNames={new Map(accounts.map((a) => [a.id, a.name]))}
            categoryNames={new Map(categories.map((c) => [c.id, c.name]))}
            display={ctx.display}
            today={ctx.today}
          />
          <nav aria-label={t("pageOf", { page })} className="flex items-center justify-between gap-3 border-t border-line pt-3">
            {page > 1 ? (
              <Link href={`/app/transactions${filterQuery(base, page - 1)}`} className={buttonClass("ghost")}>
                {t("previous")}
              </Link>
            ) : (
              <span />
            )}
            <span className="text-sm text-muted">{t("pageOf", { page })}</span>
            {hasNext ? (
              <Link href={`/app/transactions${filterQuery(base, page + 1)}`} className={buttonClass("ghost")}>
                {t("next")}
              </Link>
            ) : (
              <span />
            )}
          </nav>
        </Card>
      )}
    </>
  );
}
