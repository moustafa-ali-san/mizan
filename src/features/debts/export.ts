import "server-only";
import { NextResponse } from "next/server";
import type { PlanResult } from "@/engine/debt";
import { toCsv } from "@/lib/csv";
import { scheduleCsvRows } from "./view";

type T = (key: string) => string;

/** The schedule as an Excel-safe CSV, with the formula version and the estimate notice on top. */
export function scheduleCsv(result: PlanResult, names: Map<string, string>, t: T): NextResponse {
  const header = ["month", "date", "debt", "opening", "monthlyRate", "interest", "fees", "minimum", "extra", "payment", "principal", "closing", "why"].map((k) => t(`csv.${k}`));
  const rows = [[t("csv.notice"), result.formulaVersion, result.strategy], header, ...scheduleCsvRows(result, names, (r) => t(`reasons.${r}`))];
  return new NextResponse(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="mizan-debt-schedule-${result.strategy}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
