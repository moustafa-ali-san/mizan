import { describe, expect, it } from "vitest";
import { csvCell, toCsv } from "@/lib/csv";

describe("CSV export", () => {
  it("starts with a byte-order mark and uses CRLF line ends", () => {
    const out = toCsv([["a", "b"], ["c", { number: "1.50" }]]);
    expect(out.startsWith("﻿")).toBe(true);
    expect(out.slice(1)).toBe("a,b\r\nc,1.50\r\n");
  });

  it("quotes commas, quotes and new lines (RFC 4180)", () => {
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"');
    expect(csvCell(" padded ")).toBe('" padded "');
  });

  it.each(["=SUM(A1:A2)", "+1", "-2+3", "@cmd", "\tx", "\rx"])("neutralises formula text %j", (text) => {
    const cell = csvCell(text);
    expect(cell.replace(/^"/, "").startsWith("'")).toBe(true);
  });

  it("keeps Arabic text as-is", () => {
    expect(csvCell("طعام")).toBe("طعام");
  });

  it("writes numbers without a prefix, and refuses anything that is not a plain decimal", () => {
    expect(csvCell({ number: "-1234.50" })).toBe("-1234.50");
    expect(() => csvCell({ number: "=1+1" })).toThrow();
    expect(() => csvCell({ number: "1e5" })).toThrow();
  });
});
