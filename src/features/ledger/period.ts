import { calendarYearOf, financialMonthOf, isIsoDate, previousFinancialMonth, type Period } from "@/engine/cashflow";

export const PERIOD_PRESETS = ["this_month", "last_month", "this_year", "custom"] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];

/** D2-6: the default period is the current financial month, from the user's start day. */
export function resolvePeriod(
  input: { period?: string; from?: string; to?: string },
  today: string,
  monthStartDay: number,
): { preset: PeriodPreset; period: Period } {
  const thisMonth = financialMonthOf(today, monthStartDay);
  switch (input.period) {
    case "last_month":
      return { preset: "last_month", period: previousFinancialMonth(thisMonth, monthStartDay) };
    case "this_year":
      return { preset: "this_year", period: calendarYearOf(today) };
    case "custom": {
      const { from, to } = input;
      if (from && to && isIsoDate(from) && isIsoDate(to) && from <= to) return { preset: "custom", period: { from, to } };
      return { preset: "this_month", period: thisMonth };
    }
    default:
      return { preset: "this_month", period: thisMonth };
  }
}
