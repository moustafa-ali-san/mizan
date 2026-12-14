import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { SubmitButton } from "@/components/submit-button";
import { ledgerPage } from "@/features/ledger/context";
import { getCategories } from "@/features/ledger/queries";
import { CategoryAddForm, CategoryRenameForm } from "@/features/ledger/forms";
import { setCategoryArchivedAction } from "@/features/ledger/actions";

function ArchiveButton({ locale, id, archived, label }: { locale: string; id: string; archived: boolean; label: string }) {
  return (
    <form action={setCategoryArchivedAction}>
      <input type="hidden" name="locale_current" value={locale} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="archived" value={archived ? "0" : "1"} />
      <SubmitButton label={label} variant="ghost" />
    </form>
  );
}

export default async function CategoriesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await ledgerPage(locale);
  const [t, categories] = await Promise.all([getTranslations("ledger.categories"), getCategories()]);
  const archived = categories.filter((c) => c.archived);

  return (
    <>
      <p className="text-[15px] text-muted">{t("lead")}</p>
      {(["expense", "income"] as const).map((kind) => (
        <Card key={kind} title={t(kind)}>
          <ul className="flex flex-col gap-3">
            {categories
              .filter((c) => c.kind === kind && !c.archived)
              .map((c) => (
                <li key={c.id} className="flex flex-col gap-2 border-b border-line pb-3 sm:flex-row sm:items-start">
                  <CategoryRenameForm id={c.id} name={c.name} />
                  <ArchiveButton locale={locale} id={c.id} archived={false} label={t("archive")} />
                </li>
              ))}
          </ul>
          <CategoryAddForm kind={kind} />
        </Card>
      ))}
      {archived.length ? (
        <Card title={t("archived")}>
          <ul className="flex flex-col divide-y divide-line">
            {archived.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2 py-2">
                <span>{c.name}</span>
                <ArchiveButton locale={locale} id={c.id} archived label={t("restore")} />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}
