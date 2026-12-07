import { describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";

function leaves(obj: unknown): unknown[] {
  if (typeof obj !== "object" || obj === null) return [obj];
  return Object.values(obj).flatMap(leaves);
}

function keys(obj: unknown, prefix = ""): string[] {
  if (typeof obj !== "object" || obj === null) return [prefix];
  return Object.entries(obj).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe("translations", () => {
  it("Arabic and English have the same keys", () => {
    expect(keys(ar).sort()).toEqual(keys(en).sort());
  });

  it("no Arabic string is empty", () => {
    for (const value of leaves(ar)) expect(typeof value === "string" && value.trim().length > 0, String(value)).toBe(true);
  });

  it("no key contains a dot (next-intl reads dots as nesting)", () => {
    const own = (o: unknown): string[] =>
      typeof o === "object" && o !== null ? Object.entries(o).flatMap(([k, v]) => [k, ...own(v)]) : [];
    expect(own(en).filter((k) => k.includes("."))).toEqual([]);
    expect(own(ar).filter((k) => k.includes("."))).toEqual([]);
  });

  it("every validation key used by schemas exists", () => {
    const needed = ["validation.required", "validation.email", "validation.passwordMin", "validation.passwordMax", "validation.passwordMix", "validation.displayNameLength", "validation.invalidChoice", "validation.currency", "validation.timezone", "validation.monthStart", "auth.errors.passwordMismatch"];
    const all = new Set(keys(en));
    for (const k of needed) expect(all.has(k), k).toBe(true);
  });
});
