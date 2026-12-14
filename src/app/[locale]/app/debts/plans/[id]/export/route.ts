import { NextResponse, type NextRequest } from "next/server";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { isLocale } from "@/i18n/routing";
import { getCurrentUser } from "@/lib/auth/dal";
import { simulate } from "@/engine/debt";
import { getPlan } from "@/features/debts/queries";
import { fromSnapshot } from "@/features/debts/snapshot";
import { scheduleCsv } from "@/features/debts/export";
import { log } from "@/lib/log/logger";

/** The saved plan's schedule, re-run from its snapshot. RLS returns nothing for another user's plan. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!isLocale(locale) || !z.uuid().safeParse(id).success) return new NextResponse(null, { status: 404 });
  if (!(await getCurrentUser())) return new NextResponse(null, { status: 401 });
  const plan = await getPlan(id);
  const input = plan ? fromSnapshot(plan.snapshot) : null;
  if (!input) return new NextResponse(null, { status: 404 });
  const result = simulate(input);
  const t = await getTranslations({ locale, namespace: "debts.schedule" });
  log("info", { event: "debts.plan_exported", status: 200 });
  return scheduleCsv(result, new Map(input.debts.map((d) => [d.id, d.name])), t);
}
