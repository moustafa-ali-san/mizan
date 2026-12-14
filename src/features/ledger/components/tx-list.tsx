import { getFormatter, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Badge } from "@/components/ui/badge";
import type { MoneyDisplay } from "@/lib/format-money";
import type { TransactionRow } from "../queries";
import { MoneyText } from "./money";

const INFLOW = new Set(["income", "refund", "transfer_in"]);

export function formatIsoDate(format: Awaited<ReturnType<typeof getFormatter>>, iso: string) {
  return format.dateTime(new Date(`${iso}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" });
}

/** Transaction list used by the ledger, account pages and dashboard. Each row opens its record. */
export async function TxList({
  rows,
  accountNames,
  categoryNames,
  display,
  today,
}: {
  rows: TransactionRow[];
  accountNames: Map<string, string>;
  categoryNames: Map<string, string>;
  display: MoneyDisplay;
  today: string;
}) {
  const t = await getTranslations("ledger.tx");
  const format = await getFormatter();
  return (
    <ul className="flex flex-col divide-y divide-line" data-testid="tx-list">
      {rows.map((r) => {
        const href = r.transferId ? `/app/transfers/${r.transferId}` : `/app/transactions/${r.id}`;
        const inflow = INFLOW.has(r.kind);
        const label = r.categoryId ? (categoryNames.get(r.categoryId) ?? t(`kinds.${r.kind}`)) : t(`kinds.${r.kind}`);
        return (
          <li key={r.id}>
            <Link href={href} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-3 hover:bg-ground focus-visible:bg-ground sm:flex sm:flex-nowrap">
              <span className="col-start-1 row-start-1 flex min-w-0 flex-col sm:order-2 sm:flex-1">
                <span className="truncate text-[15px] font-medium text-ink">{label}</span>
                <span className="truncate text-[13px] text-muted">
                  {t(`kinds.${r.kind}`)} · {accountNames.get(r.accountId) ?? ""}
                  {r.payee ? ` · ${r.payee}` : ""}
                  {r.note ? ` · ${r.note}` : ""}
                </span>
              </span>
              <MoneyText
                minor={r.amountMinor}
                currency={r.currency}
                display={display}
                signed={inflow ? "in" : "out"}
                className={`col-start-2 row-start-1 text-[15px] font-semibold sm:order-4 ${r.status === "planned" || r.archived ? "text-muted" : inflow ? "text-positive" : "text-ink"}`}
              />
              <span className="col-span-2 row-start-2 flex flex-wrap items-center gap-2 sm:contents">
                <time dateTime={r.occurredOn} className="tabular shrink-0 text-sm text-muted sm:order-1 sm:w-28">
                  {formatIsoDate(format, r.occurredOn)}
                </time>
                <span className="flex flex-wrap items-center gap-1 sm:order-3">
                  {r.status === "planned" ? <Badge tone="info">{t("plannedBadge")}</Badge> : null}
                  {r.status === "planned" && r.occurredOn < today ? <Badge tone="warning">{t("unconfirmedBadge")}</Badge> : null}
                  {r.archived ? <Badge>{t("archivedBadge")}</Badge> : null}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
