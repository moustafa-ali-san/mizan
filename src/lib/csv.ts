/**
 * CSV for spreadsheets: UTF-8 with a byte-order mark so Excel shows Arabic correctly, CRLF line ends,
 * RFC 4180 quoting, and text cells that start with = + - @ tab or CR are prefixed with ' so a
 * spreadsheet never runs them as formulas. Numbers are passed as { number } and written as-is.
 */
export type CsvCell = string | { number: string };

const DANGEROUS = /^[=+\-@\t\r]/;
const NUMBER = /^-?\d+(\.\d+)?$/;

export function csvCell(cell: CsvCell): string {
  let text: string;
  if (typeof cell === "object") {
    if (!NUMBER.test(cell.number)) throw new Error("Not a plain decimal number");
    text = cell.number;
  } else {
    text = DANGEROUS.test(cell) ? `'${cell}` : cell;
  }
  return /[",\r\n']/.test(text) || text !== text.trim() ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(rows: readonly (readonly CsvCell[])[]): string {
  return "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
