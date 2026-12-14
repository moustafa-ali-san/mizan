import type { ListFilter } from "./schemas";

/** Builds the query string for the transaction list, the export and dashboard drill-downs. */
export function filterQuery(filter: Partial<ListFilter>, page?: number): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...filter, page })) if (v !== undefined && v !== null && v !== "") q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : "";
}
