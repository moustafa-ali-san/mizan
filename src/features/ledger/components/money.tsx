import { fmtMinor, type MoneyDisplay } from "@/lib/format-money";

/** Exact amount, isolated for bidirectional text so signs and digits never reorder in Arabic. */
export function MoneyText({
  minor,
  currency,
  display,
  signed,
  className = "",
}: {
  minor: bigint | string;
  currency: string;
  display: MoneyDisplay;
  /** "in" shows a plus, "out" a minus, for direction in lists. */
  signed?: "in" | "out";
  className?: string;
}) {
  const value = typeof minor === "bigint" ? minor : BigInt(minor);
  const shown = signed === "out" ? -value : value;
  const text = fmtMinor(shown, currency, display);
  const plus = signed === "in" && value > 0n ? "+" : "";
  return (
    <bdi dir="ltr" className={`tabular whitespace-nowrap ${className}`}>
      {plus}
      {text}
    </bdi>
  );
}
