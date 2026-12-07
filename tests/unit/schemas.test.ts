import { describe, expect, it } from "vitest";
import { changePasswordSchema, newPasswordSchema, signInSchema, signUpSchema } from "@/features/auth/schemas";
import { onboardingSchema, preferencesSchema, profileSchema } from "@/features/settings/schemas";

const firstError = (r: { success: boolean; error?: { issues: { message: string }[] } }) => r.error?.issues[0]?.message;

describe("auth schemas", () => {
  it("normalizes email case and whitespace", () => {
    const r = signInSchema.safeParse({ email: "  Mona@Example.COM ", password: "x" });
    expect(r.success && r.data.email).toBe("mona@example.com");
  });

  it.each([
    ["short1", "validation.passwordMin"],
    ["onlyletterslong", "validation.passwordMix"],
    ["123456789012", "validation.passwordMix"],
    ["a1".repeat(40), "validation.passwordMax"],
  ])("rejects password %j", (pw, key) => {
    expect(firstError(newPasswordSchema.safeParse(pw))).toBe(key);
  });

  it("accepts Arabic letters with digits", () => {
    expect(newPasswordSchema.safeParse("كلمةسرطويلة2026").success).toBe(true);
  });

  it("requires matching confirmation", () => {
    const r = signUpSchema.safeParse({ displayName: "", email: "a@b.co", password: "goodpassword1", confirmPassword: "goodpassword2" });
    expect(firstError(r)).toBe("auth.errors.passwordMismatch");
  });

  it("turns an empty display name into null", () => {
    const r = profileSchema.safeParse({ displayName: "   " });
    expect(r.success && r.data.displayName).toBeNull();
  });

  it("change password needs the current password", () => {
    expect(changePasswordSchema.safeParse({ currentPassword: "", password: "goodpassword1", confirmPassword: "goodpassword1" }).success).toBe(false);
  });
});

describe("preference schemas", () => {
  const ok = { locale: "ar", defaultCurrency: "EGP", timezone: "Africa/Cairo", monthStartDay: "25", theme: "dark", digitStyle: "arabic_indic" };

  it("accepts valid preferences and coerces the month day", () => {
    const r = preferencesSchema.safeParse(ok);
    expect(r.success && r.data.monthStartDay).toBe(25);
  });

  it.each([
    [{ locale: "fr" }, "validation.invalidChoice"],
    [{ defaultCurrency: "egp" }, "validation.currency"],
    [{ timezone: "Mars/Olympus" }, "validation.timezone"],
    [{ monthStartDay: "29" }, "validation.monthStart"],
    [{ monthStartDay: "0" }, "validation.monthStart"],
    [{ monthStartDay: "1.5" }, "validation.monthStart"],
    [{ theme: "neon" }, "validation.invalidChoice"],
  ])("rejects %j", (patch, key) => {
    expect(firstError(preferencesSchema.safeParse({ ...ok, ...patch }))).toBe(key);
  });

  it("ignores fields onboarding does not own", () => {
    const r = onboardingSchema.safeParse({ ...ok, user_id: "someone-else" });
    expect(r.success && "user_id" in r.data).toBe(false);
  });
});
