import { InvalidAmountError, normalizeDigits, parseAmount } from "../money";
import { isIsoDate, type IsoDate } from "../cashflow/dates";

/**
 * CSV import (formula version audit-1.0.0): parsing, column mapping and row validation.
 * Input is already-decoded text. Nothing here guesses: a row that cannot be read is reported, not repaired.
 */
export const IMPORT_MAX_ROWS = 5000;
export const IMPORT_MAX_BYTES = 2 * 1024 * 1024;

export type Delimiter = "," | ";" | "\t";

/** RFC 4180 parsing with quoted fields, doubled quotes, CRLF or LF, and a leading BOM removed. */
export function parseCsv(text: string, delimiter?: Delimiter): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const delim = delimiter ?? detectDelimiter(src);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"' && field === "") quoted = true;
    else if (ch === delim) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

/** The delimiter that splits the first line into the most columns (comma wins ties). */
export function detectDelimiter(text: string): Delimiter {
  const first = text.split(/\r?\n/, 1)[0] ?? "";
  const counts = ([",", ";", "\t"] as const).map((d) => [d, first.split(d).length] as const);
  return counts.reduce((best, c) => (c[1] > best[1] ? c : best))[0];
}

export type DateFormat = "dmy" | "ymd" | "mdy";
export type AmountMapping =
  | { readonly mode: "signed"; readonly column: number; readonly negativeIs: "expense" | "income" }
  | { readonly mode: "debit_credit"; readonly debit: number; readonly credit: number };

export type ImportMapping = {
  readonly hasHeader: boolean;
  readonly date: number;
  readonly dateFormat: DateFormat;
  readonly amount: AmountMapping;
  readonly description?: number;
  readonly category?: number;
};

export type RowError = "date" | "amount" | "amount_zero" | "amount_both" | "columns" | "future";

export type ImportRow = {
  /** 1-based line in the file, as a spreadsheet shows it. */
  readonly line: number;
  readonly date: IsoDate | null;
  readonly direction: "income" | "expense" | null;
  readonly amountMinor: bigint | null;
  readonly payee: string;
  readonly categoryText: string;
  readonly errors: readonly RowError[];
};

/** Reads a date in the mapped order; accepts / - . separators and Arabic digits. */
export function parseDate(raw: string, format: DateFormat): IsoDate | null {
  const s = normalizeDigits(raw.trim().split(/[ T]/)[0] ?? "");
  const m = /^(\d{1,4})[/.-](\d{1,2})[/.-](\d{1,4})$/.exec(s);
  if (!m) return null;
  const [a, b, c] = [m[1]!, m[2]!, m[3]!];
  let y: string, mo: string, d: string;
  if (format === "ymd") [y, mo, d] = [a, b, c];
  else if (format === "dmy") [d, mo, y] = [a, b, c];
  else [mo, d, y] = [a, b, c];
  if (y.length !== 4) return null;
  const iso = `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
  return isIsoDate(iso) ? iso : null;
}

/**
 * Reads an amount cell: strips a currency word or symbol, thousands separators and spaces;
 * (1,250.00) and a trailing minus mean negative. Returns signed minor units or null.
 */
export function parseCell(raw: string, currency: string): bigint | null {
  // Strip a leading or trailing currency word or symbol ("EGP 1,250.00", "1,250.00 ج.م.").
  let s = normalizeDigits(raw.trim())
    .replace(/^[^\d(+\-.]+/, "")
    .replace(/[^\d)\-]+$/, "");
  if (s === "") return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (s.endsWith("-")) {
    negative = !negative;
    s = s.slice(0, -1);
  }
  s = s.replace(/[\s,\u066C]/g, "");
  if (s.startsWith("-")) {
    negative = !negative;
    s = s.slice(1);
  } else if (s.startsWith("+")) s = s.slice(1);
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  try {
    const m = parseAmount(s, currency).minor;
    return negative ? -m : m;
  } catch (e) {
    if (e instanceof InvalidAmountError) return null;
    throw e;
  }
}

export function mapRows(rows: readonly (readonly string[])[], mapping: ImportMapping, currency: string, today: IsoDate): ImportRow[] {
  const body = mapping.hasHeader ? rows.slice(1) : rows;
  const offset = mapping.hasHeader ? 2 : 1;
  const needed = Math.max(mapping.date, mapping.description ?? 0, mapping.category ?? 0, ...(mapping.amount.mode === "signed" ? [mapping.amount.column] : [mapping.amount.debit, mapping.amount.credit]));
  return body.map((cells, i) => {
    const errors: RowError[] = [];
    if (cells.length <= needed) errors.push("columns");
    const date = parseDate(cells[mapping.date] ?? "", mapping.dateFormat);
    if (!date) errors.push("date");
    else if (date > today) errors.push("future");
    let direction: ImportRow["direction"] = null;
    let amount: bigint | null = null;
    const a = mapping.amount;
    if (a.mode === "signed") {
      const v = parseCell(cells[a.column] ?? "", currency);
      if (v === null) errors.push("amount");
      else if (v === 0n) errors.push("amount_zero");
      else {
        const isNegative = v < 0n;
        direction = isNegative === (a.negativeIs === "expense") ? "expense" : "income";
        amount = v < 0n ? -v : v;
      }
    } else {
      const debit = (cells[a.debit] ?? "").trim() === "" ? null : parseCell(cells[a.debit] ?? "", currency);
      const credit = (cells[a.credit] ?? "").trim() === "" ? null : parseCell(cells[a.credit] ?? "", currency);
      const dz = debit === null || debit === 0n;
      const cz = credit === null || credit === 0n;
      if (((cells[a.debit] ?? "").trim() !== "" && debit === null) || ((cells[a.credit] ?? "").trim() !== "" && credit === null)) errors.push("amount");
      else if (!dz && !cz) errors.push("amount_both");
      else if (dz && cz) errors.push("amount_zero");
      else if (!dz) {
        direction = "expense";
        amount = debit! < 0n ? -debit! : debit!;
      } else {
        direction = "income";
        amount = credit! < 0n ? -credit! : credit!;
      }
    }
    const text = (n: number | undefined) => (n === undefined ? "" : (cells[n] ?? "").trim().slice(0, 120).trim());
    return { line: i + offset, date, direction, amountMinor: amount, payee: text(mapping.description), categoryText: text(mapping.category), errors };
  });
}
