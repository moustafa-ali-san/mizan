import { afterEach, describe, expect, it } from "vitest";
import { log, sanitizeLogFields, setLogSink } from "@/lib/log/logger";

describe("logger allowlist", () => {
  afterEach(() => setLogSink(() => {}));

  it("drops keys that are not on the allowlist", () => {
    expect(sanitizeLogFields({ event: "auth.sign_in", amount: 5000, email: "a@b.c", note: "rent" })).toEqual({ event: "auth.sign_in" });
  });

  it("drops string values that look like emails or free text", () => {
    expect(sanitizeLogFields({ event: "user@example.com", route: "/ar/app", errorCode: "Salary of 9000 EGP" })).toEqual({ route: "/ar/app" });
  });

  it("rounds numbers and drops non-finite ones", () => {
    expect(sanitizeLogFields({ durationMs: 12.7, status: Number.NaN })).toEqual({ durationMs: 13 });
  });

  it("emits only sanitized JSON", () => {
    const lines: string[] = [];
    setLogSink((_level, line) => lines.push(line));
    log("error", { event: "settings.save_failed", errorCode: "23503", balance: "12,000 EGP", userEmail: "x@y.z" } as never);
    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0] ?? "{}");
    expect(Object.keys(parsed).sort()).toEqual(["errorCode", "event", "level", "time"]);
    expect(lines[0]).not.toMatch(/EGP|@/);
  });
});
