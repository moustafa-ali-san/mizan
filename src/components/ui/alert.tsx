import type { ReactNode } from "react";

type Tone = "info" | "success" | "warning" | "error";

const tones: Record<Tone, string> = {
  info: "border-accent/30 bg-accent-soft text-ink",
  success: "border-positive/30 bg-positive-soft text-ink",
  warning: "border-warning/30 bg-warning-soft text-ink",
  error: "border-critical/30 bg-critical-soft text-ink",
};

const icons: Record<Tone, ReactNode> = {
  info: <path d="M12 8h.01M11 12h1v5h1" />,
  success: <path d="m8 12 3 3 5-6" />,
  warning: <path d="M12 8v5m0 3h.01" />,
  error: <path d="m9 9 6 6m0-6-6 6" />,
};

/** Status message. Colour is always paired with an icon and text, never used alone. */
export function Alert({ tone = "info", title, children }: { tone?: Tone; title?: string; children?: ReactNode }) {
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`flex gap-3 rounded-control border p-3 ${tones[tone]}`}>
      <svg aria-hidden="true" viewBox="0 0 24 24" className="mt-0.5 size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <circle cx="12" cy="12" r="9" />
        {icons[tone]}
      </svg>
      <div className="flex flex-col gap-1 text-sm">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div>{children}</div> : null}
      </div>
    </div>
  );
}
