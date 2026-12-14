"use client";

import { useActionState, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Field, SelectInput, TextInput, describedBy } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { SubmitButton } from "@/components/submit-button";
import { FormFeedback, useFieldError } from "@/components/form-feedback";
import { IMPORT_MAX_BYTES, parseCsv } from "@/engine/audit";
import { confirmImportAction, previewImportAction, type ImportState } from "./actions";
import { DATE_FORMATS, ENCODINGS } from "./schemas";

type Option = { id: string; name: string };
type Mapping = {
  hasHeader: boolean;
  dateCol: string;
  dateFormat: string;
  amountMode: "signed" | "debit_credit";
  amountCol: string;
  negativeIs: "expense" | "income";
  debitCol: string;
  creditCol: string;
  descCol: string;
  catCol: string;
};
export type SavedMappingOption = { id: string; name: string; mapping: Partial<Mapping> & { encoding?: string } };

const EMPTY: Mapping = { hasHeader: true, dateCol: "", dateFormat: "dmy", amountMode: "signed", amountCol: "", negativeIs: "expense", debitCol: "", creditCol: "", descCol: "", catCol: "" };
const idle: ImportState = { status: "idle" };
const PREVIEW_LIMIT = 100;
/** Rows read in the browser to list the columns: the header and three sample rows. */
const SAMPLE_ROWS = 4;
/** Longest cell text shown in the column list and the sample table. */
const CELL_CHARS = 40;

function Hidden({ name, value }: { name: string; value: string }) {
  return <input type="hidden" name={name} value={value} />;
}

/** A row's state in the preview: its errors, a likely duplicate to tick, or ready. */
function RowCheck({ errors, duplicate, line }: { errors: readonly string[]; duplicate: boolean; line: number }) {
  const t = useTranslations("audit.import");
  if (errors.length) return <span className="font-medium text-critical">{errors.map((e) => t(`rowErrors.${e}`)).join(" ")}</span>;
  if (duplicate) {
    return (
      <label className="flex items-center gap-2">
        <input type="checkbox" name="include" value={String(line)} className="size-4 accent-[var(--color-accent)]" />
        <span>{t("duplicateInclude")}</span>
      </label>
    );
  }
  return <span className="text-positive">{t("ok")}</span>;
}

/**
 * CSV import in three steps: choose a file and map its columns, preview what the server read, then
 * import. The file is read in the browser only to list its columns; the server parses it again for
 * the preview and again for the import.
 */
export function ImportForm({ accounts, categories, mappings }: { accounts: Option[]; categories: Option[]; mappings: SavedMappingOption[] }) {
  const t = useTranslations("audit.import");
  const tx = useTranslations("ledger.tx");
  const locale = useLocale();
  const [bytes, setBytes] = useState<ArrayBuffer | null>(null);
  const [fileName, setFileName] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  const [encoding, setEncoding] = useState<string>("utf-8");
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [m, setM] = useState<Mapping>(EMPTY);
  const [preview, previewAction] = useActionState(previewImportAction, idle);
  const [confirm, confirmAction] = useActionState(confirmImportAction, idle);
  const err = useFieldError(preview);
  const catNames = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  const text = useMemo(() => {
    if (!bytes) return "";
    try {
      return new TextDecoder(encoding, { fatal: false }).decode(bytes);
    } catch {
      return "";
    }
  }, [bytes, encoding]);
  const rows = useMemo(() => (text ? parseCsv(text).slice(0, SAMPLE_ROWS) : []), [text]);
  const width = rows.reduce((a, r) => Math.max(a, r.length), 0);
  const columns = Array.from({ length: width }, (_, i) => {
    const head = m.hasHeader ? (rows[0]?.[i] ?? "").trim() : "";
    return { value: String(i), label: head ? `${i + 1}. ${head.slice(0, CELL_CHARS)}` : t("columnN", { n: i + 1 }) };
  });
  const signature = JSON.stringify({ text: text.length, fileName, encoding, accountId, m });
  // A preview is shown only while the file and mapping are the ones it was made from.
  const current = preview.status === "success" && preview.values?.sig === signature ? preview.preview : undefined;

  async function onFile(file: File | undefined) {
    setFileError(null);
    setBytes(null);
    if (!file) return;
    if (file.size > IMPORT_MAX_BYTES) {
      setFileError(t("tooBig"));
      return;
    }
    setFileName(file.name);
    setBytes(await file.arrayBuffer());
  }

  function applyMapping(id: string) {
    const saved = mappings.find((x) => x.id === id);
    if (!saved) return;
    const s = saved.mapping as Record<string, unknown>;
    const amount = s.amount as { mode?: string; column?: number; negativeIs?: string; debit?: number; credit?: number } | undefined;
    const str = (v: unknown) => (typeof v === "number" ? String(v) : "");
    setM({
      hasHeader: s.hasHeader !== false,
      dateCol: str(s.date),
      dateFormat: typeof s.dateFormat === "string" ? s.dateFormat : "dmy",
      amountMode: amount?.mode === "debit_credit" ? "debit_credit" : "signed",
      amountCol: str(amount?.column),
      negativeIs: amount?.negativeIs === "income" ? "income" : "expense",
      debitCol: str(amount?.debit),
      creditCol: str(amount?.credit),
      descCol: str(s.description),
      catCol: str(s.category),
    });
    if (typeof s.encoding === "string" && (ENCODINGS as readonly string[]).includes(s.encoding)) setEncoding(s.encoding);
  }

  const set = <K extends keyof Mapping>(k: K, v: Mapping[K]) => setM((p) => ({ ...p, [k]: v }));
  const columnSelect = (id: keyof Mapping, label: string, optional = false) => (
    <Field id={id} label={label} error={err(id)}>
      <SelectInput id={id} value={String(m[id])} onChange={(e) => set(id, e.target.value as never)} invalid={!!err(id)} aria-describedby={describedBy(id, undefined, err(id))}>
        <option value="">{optional ? t("none") : t("choose")}</option>
        {columns.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </SelectInput>
    </Field>
  );
  const shared = (
    <>
      <Hidden name="locale_current" value={locale} />
      <Hidden name="accountId" value={accountId} />
      <Hidden name="fileName" value={fileName} />
      <Hidden name="encoding" value={encoding} />
      <Hidden name="hasHeader" value={m.hasHeader ? "1" : "0"} />
      <Hidden name="dateCol" value={m.dateCol} />
      <Hidden name="dateFormat" value={m.dateFormat} />
      <Hidden name="amountMode" value={m.amountMode} />
      <Hidden name="amountCol" value={m.amountCol} />
      <Hidden name="negativeIs" value={m.negativeIs} />
      <Hidden name="debitCol" value={m.debitCol} />
      <Hidden name="creditCol" value={m.creditCol} />
      <Hidden name="descCol" value={m.descCol} />
      <Hidden name="catCol" value={m.catCol} />
      <textarea name="csv" value={text} readOnly hidden aria-hidden="true" />
    </>
  );

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5" aria-labelledby="step1">
        <h2 id="step1" className="text-lg font-semibold">
          {t("step1")}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="accountId" label={t("account")} hint={t("accountHint")} error={err("accountId")}>
            <SelectInput id="accountId" value={accountId} onChange={(e) => setAccountId(e.target.value)} aria-describedby={describedBy("accountId", t("accountHint"), err("accountId"))}>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </SelectInput>
          </Field>
          <Field id="file" label={t("file")} hint={t("fileHint")} error={fileError ?? err("file")}>
            <input
              id="file"
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => void onFile(e.target.files?.[0])}
              aria-invalid={!!(fileError ?? err("file")) || undefined}
              aria-describedby={describedBy("file", t("fileHint"), fileError ?? err("file"))}
              className="min-h-11 text-[15px] file:me-3 file:min-h-11 file:rounded-control file:border file:border-line-strong file:bg-surface file:px-3"
            />
          </Field>
          <Field id="encoding" label={t("encoding")} hint={t("encodingHint")}>
            <SelectInput id="encoding" value={encoding} onChange={(e) => setEncoding(e.target.value)} aria-describedby="encoding-hint">
              {ENCODINGS.map((enc) => (
                <option key={enc} value={enc}>
                  {t(`encodings.${enc}`)}
                </option>
              ))}
            </SelectInput>
          </Field>
          {mappings.length ? (
            <Field id="savedMapping" label={t("savedMapping")}>
              <SelectInput id="savedMapping" defaultValue="" onChange={(e) => applyMapping(e.target.value)}>
                <option value="">{t("none")}</option>
                {mappings.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </SelectInput>
            </Field>
          ) : null}
        </div>
      </section>

      {width > 0 ? (
        <section className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5" aria-labelledby="step2">
          <h2 id="step2" className="text-lg font-semibold">
            {t("step2")}
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[13px]" data-testid="csv-sample">
              <caption className="sr-only">{t("sample")}</caption>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className="border-b border-line">
                    {Array.from({ length: width }, (_, j) => (
                      <td key={j} className={`px-2 py-1.5 ${i === 0 && m.hasHeader ? "font-semibold" : ""}`} dir="auto">
                        {(r[j] ?? "").slice(0, CELL_CHARS)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={m.hasHeader} onChange={(e) => set("hasHeader", e.target.checked)} className="size-4 accent-[var(--color-accent)]" />
            {t("hasHeader")}
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            {columnSelect("dateCol", t("dateCol"))}
            <Field id="dateFormat" label={t("dateFormat")} error={err("dateFormat")}>
              <SelectInput id="dateFormat" value={m.dateFormat} onChange={(e) => set("dateFormat", e.target.value)}>
                {DATE_FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {t(`dateFormats.${f}`)}
                  </option>
                ))}
              </SelectInput>
            </Field>
          </div>
          <fieldset className="flex flex-col gap-3">
            <legend className="text-sm font-medium">{t("amountMode")}</legend>
            {(["signed", "debit_credit"] as const).map((mode) => (
              <label key={mode} className="flex items-center gap-2 text-sm">
                <input type="radio" name="amountModeChoice" checked={m.amountMode === mode} onChange={() => set("amountMode", mode)} className="size-4 accent-[var(--color-accent)]" />
                {t(`amountModes.${mode}`)}
              </label>
            ))}
          </fieldset>
          {m.amountMode === "signed" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {columnSelect("amountCol", t("amountCol"))}
              <Field id="negativeIs" label={t("negativeIs")}>
                <SelectInput id="negativeIs" value={m.negativeIs} onChange={(e) => set("negativeIs", e.target.value as Mapping["negativeIs"])}>
                  <option value="expense">{t("negativeExpense")}</option>
                  <option value="income">{t("negativeIncome")}</option>
                </SelectInput>
              </Field>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {columnSelect("debitCol", t("debitCol"))}
              {columnSelect("creditCol", t("creditCol"))}
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            {columnSelect("descCol", t("descCol"), true)}
            {columnSelect("catCol", t("catCol"), true)}
          </div>
          <form action={previewAction}>
            {shared}
            <Hidden name="sig" value={signature} />
            {preview.status === "error" && !preview.fieldErrors ? <FormFeedback state={preview} /> : null}
            {preview.fieldErrors ? (
              <div className="mb-3">
                <Alert tone="error">{t("fixErrors")}</Alert>
              </div>
            ) : null}
            <SubmitButton label={t("preview")} variant="secondary" />
          </form>
        </section>
      ) : null}

      {current ? (
        <section className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5" aria-labelledby="step3">
          <h2 id="step3" className="text-lg font-semibold">
            {t("step3")}
          </h2>
          <p className="text-sm" data-testid="import-counts">
            {t("counts", { total: current.total, valid: current.valid, errors: current.errors, duplicates: current.duplicates })}
          </p>
          <form action={confirmAction} className="flex flex-col gap-4">
            {shared}
            <FormFeedback state={confirm} />
            {current.rows
              .filter((r) => r.errors.length === 0 && !r.duplicate)
              .map((r) => (
                <Hidden key={r.line} name="include" value={String(r.line)} />
              ))}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse" data-testid="import-preview">
                <caption className="sr-only">{t("step3")}</caption>
                <thead>
                  <tr className="border-b border-line text-start text-[13px] text-muted">
                    <th scope="col" className="px-2 py-2 text-start font-medium">{t("line")}</th>
                    <th scope="col" className="px-2 py-2 text-start font-medium">{tx("date")}</th>
                    <th scope="col" className="px-2 py-2 text-start font-medium">{tx("kind")}</th>
                    <th scope="col" className="px-2 py-2 text-start font-medium">{tx("amount")}</th>
                    <th scope="col" className="px-2 py-2 text-start font-medium">{tx("payee")}</th>
                    <th scope="col" className="px-2 py-2 text-start font-medium">{tx("category")}</th>
                    <th scope="col" className="px-2 py-2 text-start font-medium">{t("check")}</th>
                  </tr>
                </thead>
                <tbody>
                  {current.rows
                    .filter((r, i) => i < PREVIEW_LIMIT || r.errors.length > 0 || r.duplicate)
                    .map((r) => (
                      <tr key={r.line} className="border-b border-line text-[14px]">
                        <td className="px-2 py-2 tabular">{r.line}</td>
                        <td className="px-2 py-2 tabular" dir="ltr">{r.date ?? "—"}</td>
                        <td className="px-2 py-2">{r.direction ? tx(`kinds.${r.direction}`) : "—"}</td>
                        <td className="px-2 py-2 tabular" dir="ltr">{r.amount ?? "—"}</td>
                        <td className="px-2 py-2" dir="auto">{r.payee || "—"}</td>
                        <td className="px-2 py-2">
                          {r.categoryId ? catNames.get(r.categoryId) : "—"}
                          {r.categoryId && !r.categoryMatched ? <span className="block text-[12px] text-muted">{t("defaultCategory")}</span> : null}
                        </td>
                        <td className="px-2 py-2 text-[13px]">
                          <RowCheck errors={r.errors} duplicate={r.duplicate} line={r.line} />
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            {current.rows.length > PREVIEW_LIMIT ? <p className="text-[13px] text-muted">{t("previewLimited", { shown: PREVIEW_LIMIT })}</p> : null}
            <Field id="saveMappingAs" label={t("saveMappingAs")} hint={t("saveMappingHint")}>
              <TextInput id="saveMappingAs" name="saveMappingAs" maxLength={60} autoComplete="off" aria-describedby="saveMappingAs-hint" />
            </Field>
            <div>
              <SubmitButton label={t("confirm", { count: current.valid - current.duplicates })} />
            </div>
          </form>
        </section>
      ) : null}
    </div>
  );
}
