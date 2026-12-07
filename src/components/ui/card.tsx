import type { ReactNode } from "react";

export function Card({ title, lead, children, as: Tag = "section" }: { title?: string; lead?: string; children: ReactNode; as?: "section" | "div" }) {
  return (
    <Tag className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5 sm:p-6">
      {title ? (
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold text-ink">{title}</h2>
          {lead ? <p className="text-sm text-muted">{lead}</p> : null}
        </div>
      ) : null}
      {children}
    </Tag>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-card border border-dashed border-line-strong p-5">
      <p className="font-semibold text-ink">{title}</p>
      <p className="text-sm text-muted">{body}</p>
      {action}
    </div>
  );
}

export function PageHeader({ title, lead }: { title: string; lead?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <h1 className="text-[28px] font-bold leading-tight text-ink">{title}</h1>
      {lead ? <p className="text-[15px] text-muted">{lead}</p> : null}
    </div>
  );
}
