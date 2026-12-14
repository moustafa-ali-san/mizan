import { describe, expect, it } from "vitest";
import { AUDIT_MONTHS, auditMonths, findingBaseline, monthlyTotals, planDaysElapsed, runAudit, spentInScope, detectBankFees, detectCategoryRises, detectDuplicates, detectRecurring, mapRows, parseCell, parseCsv, parseDate, payeeKey, perMonth, savingEstimate, type AuditEntry, type ImportMapping } from "./index";

const e = (id: string, date: string, amount: bigint, payee: string | null, over: Partial<AuditEntry> = {}): AuditEntry => ({ id, date, accountId: "acc", kind: "expense", amountMinor: amount, categoryId: "cat", payee, ...over });

describe("CSV parsing", () => {
  it("handles BOM, quotes, doubled quotes, CRLF, blank lines and embedded new lines", () => {
    const text = '﻿Date,Description,Amount\r\n01/12/2026,"Shop, Cairo",-150.00\r\n\r\n02/12/2026,"He said ""hi""\nthere",200\n';
    expect(parseCsv(text)).toEqual([
      ["Date", "Description", "Amount"],
      ["01/12/2026", "Shop, Cairo", "-150.00"],
      ["02/12/2026", 'He said "hi"\nthere', "200"],
    ]);
  });
  it("detects semicolon and tab delimiters", () => {
    expect(parseCsv("a;b;c\n1;2;3")).toEqual([["a", "b", "c"], ["1", "2", "3"]]);
    expect(parseCsv("a\tb\n1\t2")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("reads dates in the mapped order, with Arabic digits, and refuses impossible ones", () => {
    expect(parseDate("05/12/2026", "dmy")).toBe("2026-12-05");
    expect(parseDate("2026-12-05", "ymd")).toBe("2026-12-05");
    expect(parseDate("١٥/١٢/٢٠٢٦", "dmy")).toBe("2026-12-15");
    expect(parseDate("12/05/2026", "mdy")).toBe("2026-12-05");
    expect(parseDate("31/02/2026", "dmy")).toBeNull();
    expect(parseDate("05/12/26", "dmy")).toBeNull();
    expect(parseDate("2026-12-05 10:30", "ymd")).toBe("2026-12-05");
  });
  it("reads amount cells exactly, with currency words, separators, parentheses and Arabic digits", () => {
    expect(parseCell("1,250.50", "EGP")).toBe(125050n);
    expect(parseCell("-1,250.50", "EGP")).toBe(-125050n);
    expect(parseCell("(300.00)", "EGP")).toBe(-30000n);
    expect(parseCell("300.00-", "EGP")).toBe(-30000n);
    expect(parseCell("EGP 99", "EGP")).toBe(9900n);
    expect(parseCell("١٬٢٥٠٫٥٠ ج.م.", "EGP")).toBe(125050n);
    expect(parseCell("12.345", "EGP")).toBeNull();
    expect(parseCell("=1+1", "EGP")).toBeNull();
    expect(parseCell("abc", "EGP")).toBeNull();
    expect(parseCell("", "EGP")).toBeNull();
  });
});

describe("row mapping", () => {
  const signed: ImportMapping = { hasHeader: true, date: 0, dateFormat: "dmy", amount: { mode: "signed", column: 2, negativeIs: "expense" }, description: 1 };
  it("maps signed amounts and reports bad rows with their spreadsheet line number", () => {
    const rows = parseCsv("Date,Desc,Amount\n01/12/2026,Netflix,-120.00\n02/12/2026,Salary,9000\nbad,x,10\n03/12/2026,Zero,0\n04/12/2099,Future,-5\n05/12/2026,Short");
    const out = mapRows(rows, signed, "EGP", "2026-12-14");
    expect(out[0]).toEqual({ line: 2, date: "2026-12-01", direction: "expense", amountMinor: 12000n, payee: "Netflix", categoryText: "", errors: [] });
    expect(out[1]!.direction).toBe("income");
    expect(out[2]!.errors).toEqual(["date"]);
    expect(out[3]!.errors).toEqual(["amount_zero"]);
    expect(out[4]!.errors).toEqual(["future"]);
    expect(out[5]!.errors).toContain("columns");
  });
  it("maps separate debit and credit columns and refuses a row with both", () => {
    const m: ImportMapping = { hasHeader: false, date: 0, dateFormat: "ymd", amount: { mode: "debit_credit", debit: 1, credit: 2 } };
    const out = mapRows(parseCsv("2026-12-01,50,\n2026-12-02,,75\n2026-12-03,10,10\n2026-12-04,x,"), m, "EGP", "2026-12-14");
    expect(out.map((r) => [r.direction, r.amountMinor, r.errors])).toEqual([
      ["expense", 5000n, []],
      ["income", 7500n, []],
      [null, null, ["amount_both"]],
      [null, null, ["amount"]],
    ]);
  });
  it("can treat negative as income for card statements", () => {
    const m: ImportMapping = { ...signed, amount: { mode: "signed", column: 2, negativeIs: "income" } };
    expect(mapRows(parseCsv("h,h,h\n01/12/2026,Refund,-50"), m, "EGP", "2026-12-14")[0]!.direction).toBe("income");
  });
});

describe("payee normalisation", () => {
  it("unifies Arabic letter forms, drops diacritics, digits and punctuation", () => {
    expect(payeeKey("  فودافون   كاش #123 ")).toBe("فودافون كاش");
    expect(payeeKey("أوبر")).toBe(payeeKey("اوبر"));
    expect(payeeKey("مكتبة")).toBe(payeeKey("مكتبه"));
    expect(payeeKey("مستشفى")).toBe(payeeKey("مستشفي"));
    expect(payeeKey("NETFLIX.COM 4421")).toBe("netflix com");
    expect(payeeKey(null)).toBe("");
  });
});

describe("recurring charges", () => {
  it("finds a monthly subscription with its transactions, rule and strength", () => {
    const list = [e("1", "2026-08-03", 12000n, "Netflix"), e("2", "2026-09-03", 12000n, "NETFLIX"), e("3", "2026-10-02", 12500n, "Netflix"), e("4", "2026-11-03", 12000n, "netflix"), e("x", "2026-11-10", 99900n, "Other")];
    const [f] = detectRecurring(list);
    expect(f).toMatchObject({ frequency: "monthly", transactionIds: ["1", "2", "3", "4"], medianAmountMinor: 12000n, strength: "strong", payeeKey: "netflix" });
    expect(f!.monthlyBaselineMinor).toBe(perMonth(12000n, f!.medianGapDays));
  });
  it("needs three hits (two for yearly), a steady amount and a steady gap", () => {
    expect(detectRecurring([e("1", "2026-09-03", 12000n, "Gym"), e("2", "2026-10-03", 12000n, "Gym")])).toEqual([]);
    expect(detectRecurring([e("1", "2026-08-03", 12000n, "Gym"), e("2", "2026-09-03", 20000n, "Gym"), e("3", "2026-10-03", 12000n, "Gym")])).toEqual([]);
    expect(detectRecurring([e("1", "2026-08-03", 12000n, "Gym"), e("2", "2026-08-20", 12000n, "Gym"), e("3", "2026-10-03", 12000n, "Gym")])).toEqual([]);
    const yearly = detectRecurring([e("1", "2025-03-01", 50000n, "Insurance"), e("2", "2026-03-03", 52000n, "Insurance")]);
    expect(yearly[0]).toMatchObject({ frequency: "yearly", strength: "likely" });
  });
  it("respects the tolerance edges: 34 days is monthly, 35 is not", () => {
    expect(detectRecurring([e("1", "2026-01-01", 100n, "A"), e("2", "2026-02-04", 100n, "A"), e("3", "2026-03-10", 100n, "A")])[0]?.frequency).toBe("monthly");
    expect(detectRecurring([e("1", "2026-01-01", 100n, "A"), e("2", "2026-02-05", 100n, "A"), e("3", "2026-03-12", 100n, "A")])).toEqual([]);
  });
  it("ignores income and entries with no payee", () => {
    expect(detectRecurring([e("1", "2026-08-01", 100n, null), e("2", "2026-09-01", 100n, null), e("3", "2026-10-01", 100n, null)])).toEqual([]);
    expect(detectRecurring(["1", "2", "3"].map((id, i) => e(id, `2026-0${i + 7}-01`, 100n, "Job", { kind: "income" })))).toEqual([]);
  });
});

describe("possible duplicates", () => {
  it("pairs same account, amount and payee within a day; never more than a day", () => {
    const found = detectDuplicates([e("a", "2026-12-01", 5000n, "Uber"), e("b", "2026-12-02", 5000n, "UBER"), e("c", "2026-12-04", 5000n, "Uber"), e("d", "2026-12-01", 5000n, "Uber", { accountId: "other" })]);
    expect(found).toEqual([{ kind: "duplicate", key: "duplicate:a:b", transactionIds: ["a", "b"], amountMinor: 5000n }]);
  });
  it("with no payee, needs the same category", () => {
    expect(detectDuplicates([e("a", "2026-12-01", 5000n, null), e("b", "2026-12-01", 5000n, null, { categoryId: "x" })])).toEqual([]);
    expect(detectDuplicates([e("a", "2026-12-01", 5000n, null), e("b", "2026-12-01", 5000n, null)])).toHaveLength(1);
  });
});

describe("category rises and bank fees", () => {
  const m = (from: string, entries: [string, bigint][]) => ({ from, to: from, byCategory: new Map(entries) });
  it("flags more than 25% and at least EGP 200 over the 3-month mean", () => {
    const months = [m("2026-11-01", [["food", 500000n], ["fun", 30000n], ["rent", 1000000n]]), m("2026-10-01", [["food", 380000n], ["fun", 20000n], ["rent", 1000000n]]), m("2026-09-01", [["food", 400000n], ["fun", 20000n], ["rent", 1000000n]]), m("2026-08-01", [["food", 420000n], ["fun", 20000n], ["rent", 1000000n]])];
    // food is up exactly 25% (500,000 on a 400,000 mean): not "more than 25%"; fun is up 50% but only EGP 100.
    expect(detectCategoryRises(months)).toEqual([]);
    // exactly 25% is not "more than 25%"; 25.01% is
    months[0] = m("2026-11-01", [["food", 500040n]]);
    expect(detectCategoryRises(months)).toEqual([{ kind: "category_rise", key: "category_rise:food:2026-11-01", categoryId: "food", month: { from: "2026-11-01", to: "2026-11-01" }, amountMinor: 500040n, baselineMinor: 400000n, increaseMinor: 100040n, ratio: "0.2501" }]);
  });
  it("needs three earlier months and a positive baseline", () => {
    expect(detectCategoryRises([m("a", [["x", 900000n]]), m("b", [])])).toEqual([]);
    expect(detectCategoryRises([m("a", [["x", 900000n]]), m("b", []), m("c", []), m("d", [])])).toEqual([]);
  });
  it("sums bank fees over the window and gives a monthly mean", () => {
    const f = detectBankFees([e("1", "2026-09-10", 1500n, null, { categoryId: "fees" }), e("2", "2026-10-10", 1500n, null, { categoryId: "fees" }), e("3", "2026-11-10", 1600n, null, { categoryId: "fees" }), e("4", "2026-12-10", 1600n, null, { categoryId: "fees" })], "fees", { from: "2026-09-01", to: "2026-11-30" }, 3);
    expect(f).toMatchObject({ totalMinor: 4600n, monthlyBaselineMinor: 1533n, transactionIds: ["1", "2", "3"] });
    expect(detectBankFees([], "fees", { from: "2026-09-01", to: "2026-11-30" }, 3)).toBeNull();
  });
  it("estimates savings only from the user's target, never below zero", () => {
    expect(savingEstimate(12000n, 0n)).toEqual({ monthlyMinor: 12000n, yearlyMinor: 144000n });
    expect(savingEstimate(12000n, 15000n)).toEqual({ monthlyMinor: 0n, yearlyMinor: 0n });
    expect(perMonth(12000n, 30)).toBe(12175n);
    expect(perMonth(5000n, 7)).toBe(21741n);
  });
});

describe("runAudit", () => {
  const e = (id: string, date: string, amount: bigint, o: Partial<AuditEntry> = {}): AuditEntry => ({ id, date, accountId: "a", kind: "expense", amountMinor: amount, categoryId: "food", payee: null, ...o });

  it("lists six complete financial months, newest first", () => {
    const m = auditMonths("2027-03-10", 1);
    expect(m).toHaveLength(AUDIT_MONTHS);
    expect(m[0]).toEqual({ from: "2027-02-01", to: "2027-02-28" });
    expect(m[5]).toEqual({ from: "2026-09-01", to: "2026-09-30" });
    expect(auditMonths("2027-03-10", 25)[0]).toEqual({ from: "2027-01-25", to: "2027-02-24" });
  });

  it("nets refunds against spending per category and ignores income", () => {
    const months = [{ from: "2027-02-01", to: "2027-02-28" }];
    const t = monthlyTotals([e("1", "2027-02-03", 50000n), e("2", "2027-02-04", 10000n, { kind: "refund" }), e("3", "2027-02-05", 99999n, { kind: "income", categoryId: "salary" }), e("4", "2027-03-01", 70000n)], months);
    expect([...t[0]!.byCategory]).toEqual([["food", 40000n]]);
  });

  it("combines detectors in a fixed order and uses only the audit window", () => {
    const months = auditMonths("2027-03-10", 1);
    const entries = [
      // monthly subscription, 4 charges
      ...["2026-11-05", "2026-12-05", "2027-01-05", "2027-02-05"].map((d, i) => e(`s${i}`, d, 25000n, { payee: "Netflix", categoryId: "subs" })),
      // a duplicate pair
      e("d1", "2027-02-10", 12000n, { payee: "Cafe" }),
      e("d2", "2027-02-10", 12000n, { payee: "Cafe" }),
      // fees
      e("f1", "2027-01-15", 5000n, { categoryId: "fees" }),
      // too old to count
      e("old", "2026-01-01", 5000n, { categoryId: "fees" }),
    ];
    const { findings } = runAudit({ entries, months, feesCategoryId: "fees" });
    expect(findings.map((f) => f.kind)).toEqual(["duplicate", "recurring", "bank_fees"]);
    const fees = findings.find((f) => f.kind === "bank_fees")!;
    expect(fees.kind === "bank_fees" && fees.transactionIds).toEqual(["f1"]);
    expect(fees.kind === "bank_fees" && fees.window).toEqual({ from: "2026-12-01", to: "2027-02-28" });
  });

  it("measures plan progress from actuals in scope", () => {
    const entries = [
      e("1", "2027-03-02", 25000n, { payee: "NETFLIX ", categoryId: "subs" }),
      e("2", "2027-03-03", 9000n, { payee: "Spotify", categoryId: "subs" }),
      e("3", "2027-03-04", 1000n, { payee: "Netflix", categoryId: "subs", kind: "refund" }),
      e("4", "2027-04-20", 25000n, { payee: "Netflix", categoryId: "subs" }),
    ];
    expect(spentInScope(entries, { categoryId: "subs", payeeKey: "netflix" }, "2027-03-01", "2027-03-30")).toBe(24000n);
    expect(spentInScope(entries, { categoryId: "subs" }, "2027-03-01", "2027-03-30")).toBe(33000n);
  });

  it("counts plan days elapsed from 0 to 30", () => {
    expect(planDaysElapsed("2027-03-01", "2027-02-28")).toBe(0);
    expect(planDaysElapsed("2027-03-01", "2027-03-01")).toBe(1);
    expect(planDaysElapsed("2027-03-01", "2027-03-30")).toBe(30);
    expect(planDaysElapsed("2027-03-01", "2027-06-01")).toBe(30);
  });
});

describe("findingBaseline", () => {
  it("uses the monthly cost, the fee average or last month's category spend", () => {
    expect(findingBaseline({ kind: "duplicate", key: "d", transactionIds: ["a", "b"], amountMinor: 100n })).toBeNull();
    expect(findingBaseline({ kind: "category_rise", key: "r", categoryId: "c", month: { from: "2027-01-01", to: "2027-01-31" }, amountMinor: 90000n, baselineMinor: 60000n, increaseMinor: 30000n, ratio: "0.5000" })).toBe(90000n);
    expect(findingBaseline({ kind: "bank_fees", key: "f", categoryId: "c", transactionIds: ["a"], totalMinor: 3000n, monthlyBaselineMinor: 1000n, window: { from: "2027-01-01", to: "2027-03-31" } })).toBe(1000n);
  });
});
