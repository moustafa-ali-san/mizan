import { NextResponse, type NextRequest } from "next/server";
import { getTranslations } from "next-intl/server";
import { isLocale } from "@/i18n/routing";
import { getCurrentUser } from "@/lib/auth/dal";
import { getPreferences } from "@/features/settings/queries";
import { todayIn } from "@/engine/cashflow";
import { simulate } from "@/engine/debt";
import { getDebts, toDebtInput } from "@/features/debts/queries";
import { planQuerySchema } from "@/features/debts/schemas";
import { scheduleCsv } from "@/features/debts/export";
import { log } from "@/lib/log/logger";

export async function GET(request: NextRequest, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) return new NextResponse(null, { status: 404 });
  const user = await getCurrentUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const prefs = await getPreferences();
  const currency = prefs?.defaultCurrency ?? "EGP";
  const sp = Object.fromEntries(request.nextUrl.searchParams);
  const q = planQuerySchema(currency).parse(sp);
  if (!q.budget) return new NextResponse(null, { status: 400 });
  const today = todayIn(prefs?.timezone ?? "Africa/Cairo");
  const debts = (await getDebts(today)).filter((d) => !d.archived && d.currency === currency);
  const result = simulate({ currency, monthlyBudgetMinor: q.budget.minor, strategy: q.strategy ?? "avalanche", hybridThresholdMinor: q.threshold && q.threshold.minor >= 0n ? q.threshold.minor : 500000n, debts: debts.map(toDebtInput) });
  const t = await getTranslations({ locale, namespace: "debts.schedule" });
  log("info", { event: "debts.schedule_exported", status: 200 });
  return scheduleCsv(result, new Map(debts.map((d) => [d.id, d.name])), t);
}
