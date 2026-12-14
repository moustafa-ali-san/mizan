import { z } from "zod";
import { isIsoDate } from "@/engine/cashflow";
import { amountField } from "@/features/ledger/schemas";

export const DEBT_KINDS = ["loan", "credit_card", "instalment", "personal", "other"] as const;
export const RATE_TYPES = ["apr_monthly", "monthly", "ear", "flat", "zero", "daily", "average_daily", "variable", "balloon", "unknown"] as const;
export const SUPPORTED = new Set(["apr_monthly", "monthly", "ear", "flat", "zero"]);
export const MIN_KINDS = ["fixed", "percent", "unknown"] as const;
export const STRATEGIES = ["snowball", "avalanche", "hybrid"] as const;

const name = z.string().trim().min(1, { error: "ledger.errors.name" }).max(60, { error: "ledger.errors.name" });
const isoDate = z.string().refine(isIsoDate, { error: "ledger.errors.date" });
const percent = (max: number) =>
  z
    .string()
    .trim()
    .regex(/^\d{1,4}(\.\d{1,4})?$/, { error: "debts.errors.rate" })
    .refine((v) => Number(v) <= max, { error: "debts.errors.rate" });
const optionalAmount = (currency: string) =>
  z
    .string()
    .transform((v) => (v.trim() === "" ? "0" : v))
    .pipe(amountField(currency, { allowNegative: true, errorKey: "debts.errors.amount" }))
    .refine((m) => m.minor >= 0n, { error: "debts.errors.amount" });
// An empty field is missing, never zero.
const int = (min: number, max: number, key: string) =>
  z
    .string()
    .trim()
    .min(1, { error: key })
    .transform(Number)
    .pipe(z.number({ error: key }).int({ error: key }).min(min, { error: key }).max(max, { error: key }));

/** Form fields for a debt. Only the fields its rate type and minimum rule need are required. */
export const debtSchema = (currency: string) =>
  z
    .object({
      name,
      kind: z.enum(DEBT_KINDS, { error: "ledger.errors.choice" }),
      balance: optionalAmount(currency),
      asOf: isoDate,
      rateType: z.enum(RATE_TYPES, { error: "ledger.errors.choice" }),
      ratePercent: z.string().trim(),
      promoRatePercent: z.string().trim(),
      promoUntil: z.string().trim(),
      minKind: z.enum(MIN_KINDS, { error: "ledger.errors.choice" }),
      minFixed: z.string(),
      minAssumed: z.string().optional(),
      minPercent: z.string().trim(),
      minFloor: z.string(),
      dueDay: int(1, 31, "debts.errors.dueDay"),
      monthlyFee: optionalAmount(currency),
      flatPrincipal: z.string(),
      flatTerm: z.string(),
      flatRemaining: z.string(),
      linkedAccountId: z.string(),
    })
    .transform((v, ctx) => {
      const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
      const pct = (raw: string, path: string, max = 1000) => {
        const r = percent(max).safeParse(raw);
        if (!r.success) issue(path, max === 100 ? "debts.errors.percent" : "debts.errors.rate");
        return r.success ? r.data : null;
      };
      const amt = (raw: string, path: string) => {
        const r = amountField(currency, { errorKey: "debts.errors.amount" }).safeParse(raw);
        if (!r.success) issue(path, r.error.issues[0]?.message ?? "debts.errors.amount");
        return r.success ? r.data.minor : null;
      };
      const needsRate = !["zero", "unknown"].includes(v.rateType);
      const rate = needsRate ? pct(v.ratePercent, "ratePercent") : v.rateType === "zero" ? "0" : null;
      const isFlat = v.rateType === "flat";
      let promo: { rate: string; until: string } | null = null;
      if (!isFlat && (v.promoRatePercent || v.promoUntil)) {
        const pr = pct(v.promoRatePercent, "promoRatePercent");
        if (!isIsoDate(v.promoUntil)) issue("promoUntil", "ledger.errors.date");
        if (pr !== null && isIsoDate(v.promoUntil)) promo = { rate: pr, until: v.promoUntil };
      }
      let flat: { principal: bigint; term: number; remaining: number } | null = null;
      if (isFlat) {
        const principal = amt(v.flatPrincipal, "flatPrincipal");
        const term = int(1, 600, "debts.errors.term").safeParse(v.flatTerm);
        const remaining = int(0, 600, "debts.errors.remaining").safeParse(v.flatRemaining);
        if (!term.success) issue("flatTerm", "debts.errors.term");
        if (!remaining.success || (term.success && remaining.data > term.data)) issue("flatRemaining", "debts.errors.remaining");
        if (principal !== null && term.success && remaining.success && remaining.data <= term.data) flat = { principal, term: term.data, remaining: remaining.data };
      }
      const minKind = isFlat ? "unknown" : v.minKind;
      const minFixed = minKind === "fixed" ? amt(v.minFixed, "minFixed") : null;
      const minPercent = minKind === "percent" ? pct(v.minPercent, "minPercent", 100) : null;
      if (minKind === "percent" && minPercent !== null && Number(minPercent) <= 0) issue("minPercent", "debts.errors.rate");
      const minFloor = minKind === "percent" ? (v.minFloor.trim() === "" ? 0n : amt(v.minFloor, "minFloor")) : null;
      const linked = v.linkedAccountId === "" ? null : z.uuid().safeParse(v.linkedAccountId).success ? v.linkedAccountId : (issue("linkedAccountId", "ledger.errors.choice"), null);
      return {
        name: v.name,
        kind: v.kind,
        balanceMinor: isFlat ? 0n : v.balance.minor,
        asOf: v.asOf,
        rateType: v.rateType,
        ratePercent: rate,
        promo,
        minKind,
        minFixedMinor: minFixed,
        minAssumed: minKind === "fixed" && v.minAssumed === "on",
        minPercent,
        minFloorMinor: minFloor,
        dueDay: v.dueDay,
        monthlyFeeMinor: v.monthlyFee.minor,
        flat,
        linkedAccountId: linked,
      };
    });

export const paymentSchema = (currency: string) =>
  z.object({
    debtId: z.uuid({ error: "ledger.errors.required" }),
    accountId: z.uuid({ error: "ledger.errors.required" }),
    amount: amountField(currency),
    occurredOn: isoDate,
    newBalance: z
      .string()
      .trim()
      .min(1, { error: "debts.errors.newBalance" })
      .pipe(amountField(currency, { allowNegative: true, errorKey: "debts.errors.amount" }))
      .refine((m) => m.minor >= 0n, { error: "debts.errors.amount" }),
    note: z
      .string()
      .trim()
      .max(500, { error: "ledger.errors.note" })
      .transform((v) => (v.length === 0 ? null : v)),
  });

/** The comparison page's query string: budget and hybrid threshold as typed amounts. Unknown values are dropped. */
export const planQuerySchema = (currency: string) =>
  z.object({
    budget: amountField(currency).optional().catch(undefined),
    threshold: amountField(currency, { allowNegative: true }).optional().catch(undefined),
    strategy: z.enum(STRATEGIES).optional().catch(undefined),
  });

export const savePlanSchema = (currency: string) =>
  z.object({
    name,
    strategy: z.enum(STRATEGIES, { error: "ledger.errors.choice" }),
    budget: amountField(currency),
    threshold: z.string(),
  });
