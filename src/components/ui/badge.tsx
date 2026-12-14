import type { ReactNode } from "react";

type Tone = "neutral" | "info" | "warning" | "positive" | "critical";
const tones: Record<Tone, string> = {
  neutral: "border-line-strong bg-ground text-ink",
  info: "border-accent/40 bg-accent-soft text-ink",
  warning: "border-warning/40 bg-warning-soft text-ink",
  positive: "border-positive/40 bg-positive-soft text-ink",
  critical: "border-critical/40 bg-critical-soft text-ink",
};

/** A short text label. Never relies on colour alone: the text says what it is. */
export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}
