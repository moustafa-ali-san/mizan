import { z } from "zod";
import { InvalidAmountError, parseAmount, type Money } from "@/engine/money";
import { isIsoDate } from "@/engine/cashflow";

// Messages are translation keys; the UI translates them.
export const ACCOUNT_KINDS = ["cash", "bank", "wallet", "savings", "credit_card", "other"] as const;
export const ENTRY_KINDS = ["income", "expense", "refund"] as const;
export const STATUSES = ["actual", "planned"] as const;
export const CATEGORY_KINDS = ["income", "expense"] as const;

const uuid = z.uuid({ error: "ledger.errors.required" });
const name = z.string().trim().min(1, { error: "ledger.errors.name" }).max(60, { error: "ledger.errors.name" });
const isoDate = z.string().refine(isIsoDate, { error: "ledger.errors.date" });
const note = z
  .string()
  .trim()
  .max(500, { error: "ledger.errors.note" })
  .transform((v) => (v.length === 0 ? null : v));

/** Who was paid or who paid: free text, used by the expense audit to group charges. */
export const payee = z
  .string()
  .trim()
  .max(120, { error: "ledger.errors.payee" })
  .transform((v) => (v.length === 0 ? null : v));

/** Parses a typed amount into exact minor units for `currency`; positive only unless `allowNegative`. */
export function amountField(currency: string, opts: { allowNegative?: boolean; errorKey?: string } = {}) {
  const errorKey = opts.errorKey ?? "ledger.errors.amount";
  return z.string().transform((raw, ctx): Money => {
    try {
      const m = parseAmount(raw, currency);
      if (!opts.allowNegative && m.minor <= 0n) throw new InvalidAmountError("non-positive");
      if (m.minor >= 10n ** 15n || m.minor <= -(10n ** 15n)) throw new InvalidAmountError("range");
      return m;
    } catch (err) {
      const precision = err instanceof InvalidAmountError && err.reason === "precision";
      ctx.addIssue({ code: "custom", message: precision ? "ledger.errors.amountPrecision" : errorKey });
      return z.NEVER;
    }
  });
}

export const accountSchema = (currency: string) =>
  z.object({
    name,
    kind: z.enum(ACCOUNT_KINDS, { error: "ledger.errors.choice" }),
    openingBalance: z
      .string()
      .transform((v) => (v.trim() === "" ? "0" : v))
      .pipe(amountField(currency, { allowNegative: true, errorKey: "ledger.errors.opening" })),
    openingDate: isoDate,
  });

export const transactionSchema = (currency: string) =>
  z.object({
    kind: z.enum(ENTRY_KINDS, { error: "ledger.errors.choice" }),
    status: z.enum(STATUSES, { error: "ledger.errors.choice" }),
    accountId: uuid,
    categoryId: uuid,
    amount: amountField(currency),
    occurredOn: isoDate,
    payee: payee.optional().transform((v) => v ?? null),
    note,
  });

export const transferSchema = (fromCurrency: string, toCurrency: string) =>
  z
    .object({
      fromAccountId: uuid,
      toAccountId: uuid,
      amount: amountField(fromCurrency),
      inAmount: fromCurrency === toCurrency ? z.string().optional() : amountField(toCurrency),
      rate:
        fromCurrency === toCurrency
          ? z.string().optional()
          : z.string().trim().regex(/^\d{1,10}(\.\d{1,10})?$/, { error: "ledger.errors.rate" }).refine((v) => Number(v) > 0, { error: "ledger.errors.rate" }),
      rateSource: z.string().trim().max(120).optional(),
      status: z.enum(STATUSES, { error: "ledger.errors.choice" }),
      occurredOn: isoDate,
      note,
    })
    .refine((v) => v.fromAccountId !== v.toAccountId, { path: ["toAccountId"], error: "ledger.errors.sameAccount" });

export const categorySchema = z.object({ kind: z.enum(CATEGORY_KINDS, { error: "ledger.errors.choice" }), name });
export const renameCategorySchema = z.object({ id: uuid, name });

/** Filters for the transaction list, the CSV export and dashboard drill-downs. Unknown values are dropped. */
export const listFilterSchema = z.object({
  from: isoDate.optional().catch(undefined),
  to: isoDate.optional().catch(undefined),
  kind: z.enum(["income", "expense", "refund", "transfer"]).optional().catch(undefined),
  status: z.enum(STATUSES).optional().catch(undefined),
  account: z.uuid().optional().catch(undefined),
  category: z.uuid().optional().catch(undefined),
  archived: z.literal("1").optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10000).optional().catch(undefined),
});
export type ListFilter = z.infer<typeof listFilterSchema>;
