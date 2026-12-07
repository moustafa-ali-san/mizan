import Decimal from "decimal.js";

/**
 * Money is an integer count of a currency's minor units (piastres, cents, fils).
 * Floating point never touches a stored amount. Pure TypeScript: no framework imports.
 */
export type Money = { readonly minor: bigint; readonly currency: string };

/** ISO 4217 minor-unit exponents for the currencies MIZAN supports. Mirrors app.currencies. */
export const CURRENCY_EXPONENTS: Readonly<Record<string, number>> = Object.freeze({
  EGP: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
  SAR: 2,
  AED: 2,
  KWD: 3,
});

export class CurrencyMismatchError extends Error {
  constructor(readonly left: string, readonly right: string) {
    super(`Currency mismatch: ${left} vs ${right}`);
    this.name = "CurrencyMismatchError";
  }
}

export class UnknownCurrencyError extends Error {
  constructor(readonly currency: string) {
    super(`Unknown currency: ${currency}`);
    this.name = "UnknownCurrencyError";
  }
}

export class InvalidAmountError extends Error {
  constructor(readonly reason: string) {
    super(`Invalid amount: ${reason}`);
    this.name = "InvalidAmountError";
  }
}

export function exponentOf(currency: string): number {
  const exp = CURRENCY_EXPONENTS[currency];
  if (exp === undefined) throw new UnknownCurrencyError(currency);
  return exp;
}

export function money(minor: bigint, currency: string): Money {
  exponentOf(currency);
  return Object.freeze({ minor, currency });
}

export function zero(currency: string): Money {
  return money(0n, currency);
}

function assertSame(a: Money, b: Money): void {
  if (a.currency !== b.currency) throw new CurrencyMismatchError(a.currency, b.currency);
}

export function add(a: Money, b: Money): Money {
  assertSame(a, b);
  return money(a.minor + b.minor, a.currency);
}

export function subtract(a: Money, b: Money): Money {
  assertSame(a, b);
  return money(a.minor - b.minor, a.currency);
}

export function negate(a: Money): Money {
  return money(-a.minor, a.currency);
}

export function sum(items: readonly Money[], currency: string): Money {
  return items.reduce((acc, m) => add(acc, m), zero(currency));
}

export function compare(a: Money, b: Money): -1 | 0 | 1 {
  assertSame(a, b);
  return a.minor < b.minor ? -1 : a.minor > b.minor ? 1 : 0;
}

export function isZero(a: Money): boolean {
  return a.minor === 0n;
}

const ARABIC_INDIC = "٠١٢٣٤٥٦٧٨٩";
const EASTERN_ARABIC_INDIC = "۰۱۲۳۴۵۶۷۸۹";

/** Turns Arabic-Indic digits and Arabic separators into ASCII before parsing. */
export function normalizeDigits(input: string): string {
  let out = "";
  for (const ch of input) {
    const a = ARABIC_INDIC.indexOf(ch);
    const e = EASTERN_ARABIC_INDIC.indexOf(ch);
    if (a >= 0) out += String(a);
    else if (e >= 0) out += String(e);
    else if (ch === "٫") out += ".";
    else if (ch === "٬" || ch === "," || ch === " " || ch === " " || ch === " ") continue;
    else out += ch;
  }
  return out;
}

const AMOUNT = /^([+-])?(\d{1,15})(?:\.(\d+))?$/;

/**
 * Parses a user-typed decimal amount ("1,234.50", "١٬٢٣٤٫٥٠") into exact minor units.
 * Rejects more fraction digits than the currency allows instead of rounding silently.
 */
export function parseAmount(input: string, currency: string): Money {
  const exp = exponentOf(currency);
  const match = AMOUNT.exec(normalizeDigits(input.trim()));
  if (!match) throw new InvalidAmountError("format");
  const [, sign, whole = "0", frac = ""] = match;
  if (frac.length > exp) throw new InvalidAmountError("precision");
  const minor = BigInt(whole) * 10n ** BigInt(exp) + BigInt((frac || "0").padEnd(exp, "0") || "0");
  return money(sign === "-" ? -minor : minor, currency);
}

/** Exact decimal string with the currency's fixed number of places, e.g. "-1234.50". */
export function toDecimalString(m: Money): string {
  const exp = exponentOf(m.currency);
  const negative = m.minor < 0n;
  const abs = negative ? -m.minor : m.minor;
  const digits = abs.toString().padStart(exp + 1, "0");
  const whole = exp === 0 ? digits : digits.slice(0, -exp);
  const frac = exp === 0 ? "" : `.${digits.slice(-exp)}`;
  return `${negative ? "-" : ""}${whole}${frac}`;
}

export type FormatOptions = { locale: "ar" | "en"; digits: "western" | "arabic_indic" };

/** Locale-aware display. Uses Intl on the exact decimal string, so no float rounding happens. */
export function formatMoney(m: Money, opts: FormatOptions): string {
  const exp = exponentOf(m.currency);
  const numberingSystem = opts.digits === "arabic_indic" ? "arab" : "latn";
  const tag = opts.locale === "ar" ? "ar-EG" : "en-US";
  const fmt = new Intl.NumberFormat(`${tag}-u-nu-${numberingSystem}`, {
    style: "currency",
    currency: m.currency,
    minimumFractionDigits: exp,
    maximumFractionDigits: exp,
  });
  // Intl accepts decimal strings exactly (ES2023 Intl.NumberFormat v3).
  return fmt.format(toDecimalString(m) as unknown as number);
}

/**
 * Multiplies by an exchange rate or percentage with decimal.js and rounds half-up
 * (away from zero on .5) into the target currency's minor units.
 */
export function convert(m: Money, rate: string, target: string): Money {
  const fromExp = exponentOf(m.currency);
  const toExp = exponentOf(target);
  const r = new Decimal(rate);
  if (!r.isFinite() || r.isNegative()) throw new InvalidAmountError("rate");
  const major = new Decimal(m.minor.toString()).div(Decimal.pow(10, fromExp));
  const targetMinor = major.mul(r).mul(Decimal.pow(10, toExp)).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  return money(BigInt(targetMinor.toFixed(0)), target);
}

/**
 * Splits an amount into parts by integer weights without losing or creating a single minor unit.
 * The remainder goes one unit at a time to the earliest parts.
 */
export function allocate(m: Money, weights: readonly number[]): Money[] {
  if (weights.length === 0 || weights.some((w) => !Number.isInteger(w) || w < 0)) {
    throw new InvalidAmountError("weights");
  }
  const total = weights.reduce((a, b) => a + BigInt(b), 0n);
  if (total === 0n) throw new InvalidAmountError("weights");
  const negative = m.minor < 0n;
  const abs = negative ? -m.minor : m.minor;
  const parts = weights.map((w) => (abs * BigInt(w)) / total);
  let remainder = abs - parts.reduce((a, b) => a + b, 0n);
  for (let i = 0; remainder > 0n; i = (i + 1) % parts.length) {
    if (weights[i] === 0) continue;
    parts[i] = (parts[i] ?? 0n) + 1n;
    remainder -= 1n;
  }
  return parts.map((p) => money(negative ? -p : p, m.currency));
}
