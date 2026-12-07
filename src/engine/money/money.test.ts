import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  CurrencyMismatchError,
  InvalidAmountError,
  UnknownCurrencyError,
  add,
  allocate,
  compare,
  convert,
  formatMoney,
  money,
  parseAmount,
  subtract,
  sum,
  toDecimalString,
  zero,
} from "./money";

const egp = (n: bigint) => money(n, "EGP");

describe("parseAmount", () => {
  it.each([
    ["0", 0n],
    ["12", 1200n],
    ["12.5", 1250n],
    ["12.05", 1205n],
    ["1,234.50", 123450n],
    ["-7.01", -701n],
    ["١٬٢٣٤٫٥٠", 123450n],
    ["۱۲۳", 12300n],
    [" 99.99 ", 9999n],
  ])("parses %s", (input, expected) => {
    expect(parseAmount(input, "EGP").minor).toBe(expected);
  });

  it("uses the currency exponent (KWD has 3 places)", () => {
    expect(parseAmount("1.234", "KWD").minor).toBe(1234n);
  });

  it("rejects extra precision instead of rounding silently", () => {
    expect(() => parseAmount("1.234", "EGP")).toThrow(InvalidAmountError);
  });

  it.each(["", "abc", "1.2.3", "1e5", "--1", "12.", ".5", "NaN", "Infinity"])("rejects %j", (input) => {
    expect(() => parseAmount(input, "EGP")).toThrow(InvalidAmountError);
  });

  it("rejects an unknown currency", () => {
    expect(() => parseAmount("1", "XXX")).toThrow(UnknownCurrencyError);
  });
});

describe("arithmetic", () => {
  it("adds and subtracts exactly where floats fail", () => {
    expect(add(parseAmount("0.1", "USD"), parseAmount("0.2", "USD")).minor).toBe(30n);
    expect(subtract(egp(100n), egp(250n)).minor).toBe(-150n);
  });

  it("refuses to mix currencies", () => {
    expect(() => add(egp(1n), money(1n, "USD"))).toThrow(CurrencyMismatchError);
    expect(() => compare(egp(1n), money(1n, "USD"))).toThrow(CurrencyMismatchError);
  });

  it("sums an empty list to zero", () => {
    expect(sum([], "EGP")).toEqual(zero("EGP"));
  });
});

describe("toDecimalString and formatMoney", () => {
  it("prints fixed places", () => {
    expect(toDecimalString(egp(5n))).toBe("0.05");
    expect(toDecimalString(egp(-123450n))).toBe("-1234.50");
    expect(toDecimalString(money(1n, "KWD"))).toBe("0.001");
  });

  it("formats in English with western digits", () => {
    expect(formatMoney(money(123450n, "USD"), { locale: "en", digits: "western" })).toBe("$1,234.50");
  });

  it("formats with Arabic-Indic digits", () => {
    const out = formatMoney(egp(123450n), { locale: "ar", digits: "arabic_indic" });
    expect(out).toMatch(/١٬٢٣٤٫٥٠/);
  });

  it("keeps precision beyond Number.MAX_SAFE_INTEGER", () => {
    const big = money(900719925474099312n, "USD");
    expect(formatMoney(big, { locale: "en", digits: "western" })).toBe("$9,007,199,254,740,993.12");
  });
});

describe("convert", () => {
  it("rounds half up into the target currency", () => {
    expect(convert(money(100n, "USD"), "48.355", "EGP").minor).toBe(4836n); // 48.355 -> 48.36
    expect(convert(money(-100n, "USD"), "48.355", "EGP").minor).toBe(-4836n);
    expect(convert(money(1000n, "EGP"), "0.0063", "KWD").minor).toBe(63n);
  });

  it("rejects negative or invalid rates", () => {
    expect(() => convert(egp(1n), "-1", "USD")).toThrow(InvalidAmountError);
    expect(() => convert(egp(1n), "Infinity", "USD")).toThrow(InvalidAmountError);
  });
});

describe("allocate", () => {
  it("splits 100.00 in three without losing a piastre", () => {
    expect(allocate(egp(10000n), [1, 1, 1]).map((m) => m.minor)).toEqual([3334n, 3333n, 3333n]);
  });

  it("skips zero weights for the remainder", () => {
    expect(allocate(egp(5n), [0, 1, 1]).map((m) => m.minor)).toEqual([0n, 3n, 2n]);
  });

  it("rejects bad weights", () => {
    expect(() => allocate(egp(1n), [])).toThrow(InvalidAmountError);
    expect(() => allocate(egp(1n), [0, 0])).toThrow(InvalidAmountError);
    expect(() => allocate(egp(1n), [1.5])).toThrow(InvalidAmountError);
  });
});

describe("properties", () => {
  const minor = fc.bigInt({ min: -(10n ** 15n), max: 10n ** 15n });

  it("parse(toDecimalString(m)) round-trips", () => {
    fc.assert(fc.property(minor, fc.constantFrom("EGP", "KWD"), (n, cur) => {
      const m = money(n, cur);
      expect(parseAmount(toDecimalString(m), cur)).toEqual(m);
    }));
  });

  it("addition is commutative and subtract undoes add", () => {
    fc.assert(fc.property(minor, minor, (a, b) => {
      expect(add(egp(a), egp(b))).toEqual(add(egp(b), egp(a)));
      expect(subtract(add(egp(a), egp(b)), egp(b))).toEqual(egp(a));
    }));
  });

  it("allocate always conserves the total", () => {
    fc.assert(fc.property(minor, fc.array(fc.integer({ min: 0, max: 1000 }), { minLength: 1, maxLength: 12 }), (n, w) => {
      fc.pre(w.some((x) => x > 0));
      const parts = allocate(egp(n), w);
      expect(sum(parts, "EGP").minor).toBe(n);
    }));
  });

  it("convert at rate 1 between same-exponent currencies is identity", () => {
    fc.assert(fc.property(minor, (n) => {
      expect(convert(money(n, "USD"), "1", "EGP").minor).toBe(n);
    }));
  });
});
