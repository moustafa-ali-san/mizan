import { z } from "zod";
import type { ImportMapping } from "@/engine/audit";

export const ENCODINGS = ["utf-8", "windows-1256"] as const;
export const DATE_FORMATS = ["dmy", "ymd", "mdy"] as const;

const column = z.coerce.number({ error: "audit.errors.column" }).int({ error: "audit.errors.column" }).min(0, { error: "audit.errors.column" }).max(99, { error: "audit.errors.column" });
const optionalColumn = z.string().transform((v, ctx): number | undefined => {
  if (v === "") return undefined;
  const n = Number(v);
  if (!/^\d{1,2}$/.test(v) || !Number.isInteger(n)) {
    ctx.addIssue({ code: "custom", message: "audit.errors.column" });
    return z.NEVER;
  }
  return n;
});

/** The mapping fields of the import form, turned into the engine's ImportMapping. */
export const mappingSchema = z
  .object({
    hasHeader: z.string(),
    dateCol: column,
    dateFormat: z.enum(DATE_FORMATS, { error: "ledger.errors.choice" }),
    amountMode: z.enum(["signed", "debit_credit"], { error: "ledger.errors.choice" }),
    amountCol: optionalColumn,
    negativeIs: z.enum(["expense", "income"], { error: "ledger.errors.choice" }),
    debitCol: optionalColumn,
    creditCol: optionalColumn,
    descCol: optionalColumn,
    catCol: optionalColumn,
  })
  .transform((v, ctx): ImportMapping => {
    const need = (path: string) => ctx.addIssue({ code: "custom", path: [path], message: "audit.errors.column" });
    if (v.amountMode === "signed" && v.amountCol === undefined) need("amountCol");
    if (v.amountMode === "debit_credit") {
      if (v.debitCol === undefined) need("debitCol");
      if (v.creditCol === undefined) need("creditCol");
      if (v.debitCol !== undefined && v.debitCol === v.creditCol) need("creditCol");
    }
    return {
      hasHeader: v.hasHeader === "1",
      date: v.dateCol,
      dateFormat: v.dateFormat,
      amount: v.amountMode === "signed" ? { mode: "signed", column: v.amountCol ?? 0, negativeIs: v.negativeIs } : { mode: "debit_credit", debit: v.debitCol ?? 0, credit: v.creditCol ?? 0 },
      ...(v.descCol !== undefined ? { description: v.descCol } : {}),
      ...(v.catCol !== undefined ? { category: v.catCol } : {}),
    };
  });

export const MAPPING_FIELDS = ["hasHeader", "dateCol", "dateFormat", "amountMode", "amountCol", "negativeIs", "debitCol", "creditCol", "descCol", "catCol"] as const;

/** A saved mapping as stored (jsonb), validated before it is offered back to the form. */
export const storedMappingSchema = z.object({
  hasHeader: z.boolean(),
  date: z.number().int().min(0).max(99),
  dateFormat: z.enum(DATE_FORMATS),
  amount: z.union([
    z.object({ mode: z.literal("signed"), column: z.number().int().min(0).max(99), negativeIs: z.enum(["expense", "income"]) }),
    z.object({ mode: z.literal("debit_credit"), debit: z.number().int().min(0).max(99), credit: z.number().int().min(0).max(99) }),
  ]),
  description: z.number().int().min(0).max(99).optional(),
  category: z.number().int().min(0).max(99).optional(),
  encoding: z.enum(ENCODINGS).optional(),
});

export const DECISIONS = ["accept", "dismiss", "snooze", "reopen"] as const;
