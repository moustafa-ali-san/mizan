import type { Finding } from "@/engine/audit";

/** A short name for a finding: the payee as first written, or the category. */
export function findingLabel(f: Finding, categories: Map<string, string>, payees: Map<string, string>): string {
  switch (f.kind) {
    case "recurring": {
      const payee = payees.get(f.transactionIds.at(-1) ?? "") || f.payeeKey;
      return `${payee} · ${categories.get(f.categoryId) ?? ""}`;
    }
    case "duplicate":
      return payees.get(f.transactionIds[0]) || "—";
    default:
      return categories.get(f.categoryId) ?? "—";
  }
}
