import { getFormatter, getTranslations } from "next-intl/server";
import type { PlanResult, ScheduleRow, Warning } from "@/engine/debt";
import { money, toDecimalString } from "@/engine/money";
import type { MoneyDisplay } from "@/lib/format-money";
import { Alert } from "@/components/ui/alert";
import { MoneyText } from "@/features/ledger/components/money";
import { formatIsoDate } from "@/features/ledger/components/tx-list";

/** Every warning the engine can return, in words, with the debt's name where it applies. */
export async function PlanWarnings({ warnings, names, currency, display }: { warnings: readonly Warning[]; names: Map<string, string>; currency: string; display: MoneyDisplay }) {
  const t = await getTranslations("debts.warnings");
  const format = await getFormatter();
  if (warnings.length === 0) return null;
  const money = (m: bigint) => <MoneyText minor={m} currency={currency} display={display} />;
  return (
    <ul className="flex flex-col gap-2" aria-label={t("title")}>
      {warnings.map((w, i) => {
        const debt = "debtId" in w ? (names.get(w.debtId) ?? "") : "";
        const tone = w.code === "budget_below_minimums" || w.code === "negative_amortization" || w.code === "not_paid_off" ? "error" : w.code === "unallocated_budget" || w.code === "flat_no_extra" ? "info" : "warning";
        let body;
        switch (w.code) {
          case "budget_below_minimums":
            body = t.rich("budget_below_minimums", { short: () => money(w.shortfallMinor), mins: () => money(w.minimumsMinor) });
            break;
          case "unallocated_budget":
            body = t.rich("unallocated_budget", { amount: () => money(w.amountMinor) });
            break;
          case "promo_ends":
            body = t("promo_ends", { debt, date: formatIsoDate(format, w.date) });
            break;
          case "negative_amortization":
            body = t("negative_amortization", { debt, month: w.month });
            break;
          case "not_paid_off":
            body = t("not_paid_off", { years: w.months / 12 });
            break;
          case "unsupported_terms":
            body = t("unsupported_terms", { debt, term: w.term });
            break;
          case "insufficient_information":
            body = t("insufficient_information", { debt, missing: w.missing.map((m) => t(`missing.${m}` as "missing.rate")).join("، ") });
            break;
          default:
            body = t(w.code, { debt });
        }
        return (
          <li key={i}>
            <Alert tone={tone}>{body}</Alert>
          </li>
        );
      })}
    </ul>
  );
}

const th = "px-2 py-2 text-start text-[13px] font-medium text-muted";
const td = "px-2 py-2 text-[14px] tabular";

/** The payment-by-payment schedule, one table per year (the first year open). */
export async function ScheduleTable({ result, names, display }: { result: PlanResult; names: Map<string, string>; display: MoneyDisplay }) {
  const t = await getTranslations("debts.schedule");
  const format = await getFormatter();
  const byYear = new Map<string, ScheduleRow[]>();
  for (const r of result.rows) byYear.set(r.date.slice(0, 4), [...(byYear.get(r.date.slice(0, 4)) ?? []), r]);
  const m = (v: bigint) => <MoneyText minor={v} currency={result.currency} display={display} />;
  return (
    <div className="flex flex-col gap-3">
      {[...byYear.entries()].map(([year, rows], i) => (
        <details key={year} open={i === 0} className="rounded-card border border-line bg-surface">
          <summary className="cursor-pointer px-4 py-3 text-[15px] font-semibold">{t("year", { year, count: rows.length })}</summary>
          <div className="overflow-x-auto px-2 pb-3">
            <table className="w-full min-w-[760px] border-collapse">
              <caption className="sr-only">{t("caption", { year })}</caption>
              <thead>
                <tr className="border-b border-line">
                  <th scope="col" className={th}>{t("date")}</th>
                  <th scope="col" className={th}>{t("debt")}</th>
                  <th scope="col" className={th}>{t("opening")}</th>
                  <th scope="col" className={th}>{t("interest")}</th>
                  <th scope="col" className={th}>{t("fees")}</th>
                  <th scope="col" className={th}>{t("payment")}</th>
                  <th scope="col" className={th}>{t("principal")}</th>
                  <th scope="col" className={th}>{t("closing")}</th>
                  <th scope="col" className={th}>{t("why")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.month}-${r.debtId}`} className="border-b border-line last:border-0">
                    <td className={td}>{formatIsoDate(format, r.date)}</td>
                    <td className="px-2 py-2 text-[14px]">{names.get(r.debtId) ?? "—"}</td>
                    <td className={td}>{m(r.openingMinor)}</td>
                    <td className={td}>{m(r.interestMinor)}</td>
                    <td className={td}>{m(r.feesMinor)}</td>
                    <td className={`${td} font-semibold`}>{m(r.paymentMinor)}</td>
                    <td className={`${td} ${r.principalMinor < 0n ? "text-critical" : ""}`}>{m(r.principalMinor)}</td>
                    <td className={td}>{m(r.closingMinor)}</td>
                    <td className="px-2 py-2 text-[13px] text-muted">{t(`reasons.${r.reason}`)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ))}
    </div>
  );
}

/** Lines for the CSV export of a schedule (the caller adds the header in the user's language). */
export function scheduleCsvRows(result: PlanResult, names: Map<string, string>, reason: (r: ScheduleRow["reason"]) => string) {
  const dec = (v: bigint) => ({ number: toDecimalString(money(v, result.currency)) });
  return result.rows.map((r) => [
    String(r.month),
    r.date,
    names.get(r.debtId) ?? "",
    dec(r.openingMinor),
    r.monthlyRate,
    dec(r.interestMinor),
    dec(r.feesMinor),
    dec(r.minimumMinor),
    dec(r.extraMinor),
    dec(r.paymentMinor),
    dec(r.principalMinor),
    dec(r.closingMinor),
    reason(r.reason),
  ]);
}
