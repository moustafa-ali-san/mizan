import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { SubmitButton } from "@/components/submit-button";
import { ledgerPage } from "@/features/ledger/context";
import { getAccounts, getCategories } from "@/features/ledger/queries";
import { getImportBatches, getMappings } from "@/features/audit/queries";
import { storedMappingSchema } from "@/features/audit/schemas";
import { ImportForm, type SavedMappingOption } from "@/features/audit/import-form";
import { archiveMappingAction, undoImportAction } from "@/features/audit/actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("audit.import"))("title") };
}

export default async function ImportPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ notice?: string; count?: string }> }) {
  const { locale } = await params;
  const ctx = await ledgerPage(locale);
  const [t, format, accounts, categories, batches, mappings, sp] = await Promise.all([
    getTranslations("audit.import"),
    getFormatter(),
    getAccounts(),
    getCategories(),
    getImportBatches(),
    getMappings(),
    searchParams,
  ]);
  const active = accounts.filter((a) => !a.archived && a.currency === ctx.currency);
  const accountNames = new Map(accounts.map((a) => [a.id, a.name]));
  // Only well-formed saved mappings are offered back to the form.
  const options: SavedMappingOption[] = mappings.filter((m) => storedMappingSchema.safeParse(m.mapping).success).map((m) => ({ id: m.id, name: m.name, mapping: m.mapping as SavedMappingOption["mapping"] }));
  const count = Number(sp.count);

  return (
    <>
      <PageHeader title={t("title")} lead={t("lead")} />
      {sp.notice === "imported" && Number.isInteger(count) ? <Alert tone="success">{t("imported", { count })}</Alert> : null}
      {sp.notice === "undone" ? <Alert tone="success">{t("undone")}</Alert> : null}
      <Alert tone="info">{t("privacy")}</Alert>
      {active.length === 0 ? (
        <EmptyState
          title={t("noAccountTitle")}
          body={t("noAccountBody")}
          action={
            <Link href="/app/accounts/new" className={buttonClass("primary")}>
              {t("addAccount")}
            </Link>
          }
        />
      ) : (
        <ImportForm accounts={active.map((a) => ({ id: a.id, name: a.name }))} categories={categories.map((c) => ({ id: c.id, name: c.name }))} mappings={options} />
      )}

      <Card title={t("historyTitle")} lead={t("historyLead")}>
        {batches.length === 0 ? (
          <p className="text-sm text-muted">{t("historyEmpty")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line" data-testid="import-history">
            {batches.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="flex flex-col">
                  <span className="font-medium" dir="auto">
                    {b.fileName}
                  </span>
                  <span className="text-[13px] text-muted">
                    {t("historyLine", { count: b.importedCount, account: accountNames.get(b.accountId) ?? "", date: format.dateTime(new Date(b.createdAt), { dateStyle: "medium", timeStyle: "short", timeZone: ctx.prefs.timezone }) })}
                  </span>
                </span>
                {b.undone ? (
                  <Badge>{t("undoneBadge")}</Badge>
                ) : (
                  <form action={undoImportAction}>
                    <input type="hidden" name="locale_current" value={locale} />
                    <input type="hidden" name="id" value={b.id} />
                    <SubmitButton label={t("undo")} variant="danger" />
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {mappings.length > 0 ? (
        <Card title={t("mappingsTitle")}>
          <ul className="flex flex-col divide-y divide-line">
            {mappings.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <span dir="auto">{m.name}</span>
                <form action={archiveMappingAction}>
                  <input type="hidden" name="locale_current" value={locale} />
                  <input type="hidden" name="id" value={m.id} />
                  <SubmitButton label={t("removeMapping")} variant="ghost" />
                </form>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}
