import { NextResponse, type NextRequest } from "next/server";
import { getTranslations } from "next-intl/server";
import { isLocale } from "@/i18n/routing";
import { getCurrentUser } from "@/lib/auth/dal";
import { getAccounts, getAllTransactions, getCategories } from "@/features/ledger/queries";
import { listFilterSchema } from "@/features/ledger/schemas";
import { money, toDecimalString } from "@/engine/money";
import { toCsv } from "@/lib/csv";
import { log } from "@/lib/log/logger";

const OUTFLOW = new Set(["expense", "transfer_out"]);

/** D2-5: the signed-in user's transactions as CSV, with the same filters as the list. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) return new NextResponse(null, { status: 404 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL(`/${locale}/sign-in`, request.url));

  const sp = request.nextUrl.searchParams;
  const filter = listFilterSchema.parse({
    from: sp.get("from") ?? undefined,
    to: sp.get("to") ?? undefined,
    kind: sp.get("kind") ?? undefined,
    status: sp.get("status") ?? undefined,
    account: sp.get("account") ?? undefined,
    category: sp.get("category") ?? undefined,
    archived: sp.get("archived") ?? undefined,
  });

  const [t, tx, rows, accounts, categories] = await Promise.all([
    getTranslations({ locale, namespace: "ledger.csv" }),
    getTranslations({ locale, namespace: "ledger.tx" }),
    getAllTransactions(filter),
    getAccounts(),
    getCategories(),
  ]);
  const accountNames = new Map(accounts.map((a) => [a.id, a.name]));
  const categoryNames = new Map(categories.map((c) => [c.id, c.name]));

  const header = [t("date"), t("type"), t("status"), t("account"), t("category"), t("amount"), t("currency"), t("payee"), t("note"), t("archived")];
  const body = rows.map((r) => [
    r.occurredOn,
    tx(`kinds.${r.kind}`),
    tx(`statuses.${r.status}`),
    accountNames.get(r.accountId) ?? "",
    r.categoryId ? (categoryNames.get(r.categoryId) ?? "") : "",
    // Exact decimal, signed by direction (money out is negative). Never a float.
    { number: toDecimalString(money(OUTFLOW.has(r.kind) ? -r.amountMinor : r.amountMinor, r.currency)) },
    r.currency,
    r.payee ?? "",
    r.note ?? "",
    r.archived ? t("yes") : t("no"),
  ]);
  log("info", { event: "ledger.csv_exported", status: 200 });
  return new NextResponse(toCsv([header, ...body]), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="mizan-transactions.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
