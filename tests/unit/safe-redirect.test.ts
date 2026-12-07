import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/security/safe-redirect";

describe("safeNextPath", () => {
  it.each(["/ar/app", "/en/app/settings/profile", "/ar/app?tab=1"])("keeps %s", (p) => {
    expect(safeNextPath(p, "ar")).toBe(p);
  });

  it.each([
    null,
    undefined,
    "",
    "https://evil.example/ar/app",
    "//evil.example/ar",
    "/\\evil.example",
    "/ar\\..\\x",
    "javascript:alert(1)",
    "/fr/app",
    "/app",
    "/ar/app\n",
    `/ar/${"a".repeat(600)}`,
  ])("rejects %j", (p) => {
    expect(safeNextPath(p, "en")).toBe("/en/app");
  });
});
