import { formatMoney, money, toDecimalString } from "@/engine/money";

export type MoneyDisplay = { locale: "ar" | "en"; digits: "western" | "arabic_indic" };

/** Formats exact minor units (bigint, or the text/number the database returns) for display. */
export function fmtMinor(minor: bigint | string | number, currency: string, display: MoneyDisplay): string {
  const value = typeof minor === "bigint" ? minor : BigInt(minor);
  return formatMoney(money(value, currency), display);
}

/** Exact minor units as the plain decimal text an amount field accepts, e.g. "1250.50". */
export function minorToInput(minor: bigint | string, currency: string): string {
  return toDecimalString(money(typeof minor === "bigint" ? minor : BigInt(minor), currency));
}
