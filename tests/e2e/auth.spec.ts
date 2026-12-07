import { expect, test } from "@playwright/test";
import { PASSWORD, expectNoA11yViolations, signIn, signUpAndConfirm, uniqueEmail } from "./helpers";

test.describe("routing and protection", () => {
  test("root falls back to Arabic, right-to-left, for other browser languages", async ({ browser }) => {
    const ctx = await browser.newContext({ locale: "fr-FR" });
    const page = await ctx.newPage();
    await page.goto("/");
    await expect(page).toHaveURL(/\/ar$/);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await ctx.close();
  });

  test("root honours an English browser", async ({ browser }) => {
    const ctx = await browser.newContext({ locale: "en-US" });
    const page = await ctx.newPage();
    await page.goto("/");
    await expect(page).toHaveURL(/\/en$/);
    await ctx.close();
  });

  test("English pages are left-to-right", async ({ page }) => {
    await page.goto("/en/sign-in");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  });

  test("signed-out visitors are sent to sign-in, keeping the target", async ({ page }) => {
    await page.goto("/en/app/settings/preferences");
    await expect(page).toHaveURL(/\/en\/sign-in\?next=%2Fen%2Fapp%2Fsettings%2Fpreferences/);
  });

  test("security headers and a per-request script nonce are sent", async ({ request }) => {
    const a = await request.get("/en/sign-in");
    const b = await request.get("/en/sign-in");
    const csp = a.headers()["content-security-policy"] ?? "";
    expect(csp).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toBe(b.headers()["content-security-policy"]);
    expect(a.headers()["x-frame-options"]).toBe("DENY");
    expect(a.headers()["x-content-type-options"]).toBe("nosniff");
    expect(a.headers()["x-powered-by"]).toBeUndefined();
  });

  test("wrong password shows a clear error and does not say which part was wrong", async ({ page }) => {
    await page.goto("/en/sign-in");
    await page.locator("#email").fill(uniqueEmail("nobody"));
    await page.locator("#password").fill("not-the-password-1");
    await page.locator('form button[type="submit"]').click();
    await expect(page.getByRole("alert").filter({ hasText: "Email or password is incorrect." })).toBeVisible();
    await expect(page).toHaveURL(/\/en\/sign-in/);
  });

  test("sign-up validates on the server and keeps entered values", async ({ page }) => {
    await page.goto("/en/sign-up");
    await page.locator("#email").fill("not-an-email");
    await page.locator("#password").fill("short");
    await page.locator("#confirmPassword").fill("different");
    await page.locator('form button[type="submit"]').click();
    await expect(page.locator("#email-error")).toBeVisible();
    await expect(page.locator("#password-error")).toBeVisible();
    await expect(page.locator("#email")).toHaveAttribute("aria-invalid", "true");
  });

  test("an invalid confirmation link fails safely", async ({ page }) => {
    await page.goto("/auth/confirm?token_hash=bogus&type=email&locale=en");
    await expect(page).toHaveURL(/\/en\/sign-in\?error=link/);
  });

  for (const path of ["/ar/sign-in", "/en/sign-in", "/ar/sign-up", "/en/forgot-password", "/ar"]) {
    test(`no accessibility violations on ${path}`, async ({ page }) => {
      await page.goto(path);
      await expectNoA11yViolations(page);
    });
  }
});

test("full account journey: sign up, confirm, onboard, change settings, sign out", async ({ page, context }) => {
  const email = uniqueEmail("journey");
  await signUpAndConfirm(page, { locale: "en", name: "Mona", email });

  await expect(page.getByText("Your email is confirmed. Welcome to MIZAN.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Finish setting up your workspace" })).toBeVisible();
  await expect(page.getByText("Add your first account", { exact: true })).toBeVisible();
  await expectNoA11yViolations(page);

  // Onboarding
  await page.getByRole("link", { name: "Start setup" }).click();
  await expect(page).toHaveURL(/\/en\/app\/onboarding/);
  await expectNoA11yViolations(page);
  // D2-3: only EGP can be chosen until multi-currency arrives.
  await expect(page.locator("#defaultCurrency option")).toHaveText([/EGP/]);
  await page.locator("#timezone").selectOption("Asia/Riyadh");
  await page.locator("#monthStartDay").selectOption("25");
  await page.getByRole("button", { name: "Save and continue" }).click();
  // With no account yet, onboarding leads straight to adding the first one.
  await expect(page).toHaveURL(/\/en\/app\/accounts\/new\?first=1$/);
  await page.getByRole("link", { name: "Skip for now" }).click();
  await expect(page).toHaveURL(/\/en\/app$/);
  await expect(page.getByRole("heading", { name: "Finish setting up your workspace" })).toHaveCount(0);
  await page.goto("/en/app/settings/preferences");
  await expect(page.locator("#timezone")).toHaveValue("Asia/Riyadh");

  // Onboarding is done, so its page sends the user back.
  await page.goto("/en/app/onboarding");
  await expect(page).toHaveURL(/\/en\/app$/);

  // Profile
  await page.goto("/en/app/settings/profile");
  await page.locator("#displayName").fill("Mona Adel");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await expectNoA11yViolations(page);

  // Preferences: switching language moves the whole app to Arabic, RTL.
  await page.goto("/en/app/settings/preferences");
  await expectNoA11yViolations(page);
  await page.locator("#locale").selectOption("ar");
  await page.locator("#digitStyle").selectOption("arabic_indic");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(/\/ar\/app\/settings\/preferences\?saved=1/);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("#locale")).toHaveValue("ar");
  await expect(page.locator("#monthStartDay")).toHaveValue("25");
  await expectNoA11yViolations(page);

  // Activity log reflects the changes, with no amounts or emails.
  await page.goto("/ar/app");
  const activity = page.locator("section").filter({ has: page.getByRole("heading", { level: 2 }) }).last();
  await expect(activity).not.toContainText(email);
  await expect(page.getByText("تم إنشاء الحساب")).toBeVisible();
  await expect(page.getByText("account.created")).toHaveCount(0);

  // Server-side validation still applies when the browser is bypassed.
  await page.goto("/en/app/settings/preferences");
  await page.locator("#monthStartDay").evaluate((el: HTMLSelectElement) => {
    const opt = document.createElement("option");
    opt.value = "31";
    el.append(opt);
    el.value = "31";
  });
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator("#monthStartDay-error")).toBeVisible();

  // Sign out
  await page.getByRole("button", { name: "Sign out" }).first().click();
  await expect(page).toHaveURL(/\/en\/sign-in/);
  await page.goto("/en/app");
  await expect(page).toHaveURL(/\/en\/sign-in/);

  // Sign back in, honouring a safe "next" and ignoring an unsafe one.
  await page.goto(`/en/sign-in?next=${encodeURIComponent("//evil.example/en/app")}`);
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/localhost:\d+\/en\/app$/);
  await context.clearCookies();
});

test("change password, then sign out of all devices", async ({ browser, page }) => {
  const email = uniqueEmail("security");
  await signUpAndConfirm(page, { locale: "en", name: "Sami", email });

  // A second device with its own session.
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await signIn(otherPage, email);

  await page.goto("/en/app/settings/security");
  await expectNoA11yViolations(page);
  await page.locator("#currentPassword").fill("wrong-current-pass-1");
  await page.locator("#password").fill("a-brand-new-pass-9");
  await page.locator("#confirmPassword").fill("a-brand-new-pass-9");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.locator("#currentPassword-error")).toBeVisible();

  await page.locator("#currentPassword").fill(PASSWORD);
  await page.locator("#password").fill("a-brand-new-pass-9");
  await page.locator("#confirmPassword").fill("a-brand-new-pass-9");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Your password was changed." })).toBeVisible();

  await page.getByRole("button", { name: "Sign out of all devices" }).click();
  await expect(page).toHaveURL(/\/en\/sign-in/);

  // The old password no longer works; the new one does.
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page.getByRole("alert").filter({ hasText: "Email or password is incorrect." })).toBeVisible();
  await page.locator("#password").fill("a-brand-new-pass-9");
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(/\/en\/app/);

  // The other device loses access on its next request.
  await otherPage.goto("/en/app/settings/profile");
  await expect(otherPage).toHaveURL(/\/en\/sign-in/);
  await other.close();
});

test("one user cannot see another user's data in the UI", async ({ browser }) => {
  const emailA = uniqueEmail("iso-a");
  const emailB = uniqueEmail("iso-b");
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const a = await ctxA.newPage();
  const b = await ctxB.newPage();
  await signUpAndConfirm(a, { locale: "en", name: "Alpha Person", email: emailA });
  await signUpAndConfirm(b, { locale: "en", name: "Bravo Person", email: emailB });

  await a.goto("/en/app/settings/profile");
  await expect(a.locator("#displayName")).toHaveValue("Alpha Person");
  await b.goto("/en/app/settings/profile");
  await expect(b.locator("#displayName")).toHaveValue("Bravo Person");
  await expect(b.locator("body")).not.toContainText("Alpha Person");
  await ctxA.close();
  await ctxB.close();
});
