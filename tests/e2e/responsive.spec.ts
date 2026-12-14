import { expect, test } from "@playwright/test";
import { expectNoA11yViolations, signUpAndConfirm, uniqueEmail } from "./helpers";

test("phone layout: no horizontal scroll, Arabic, usable navigation", async ({ page }) => {
  await signUpAndConfirm(page, { locale: "ar", name: "منى", email: uniqueEmail("phone") });
  for (const path of ["/ar/app", "/ar/app/accounts/new", "/ar/app/transactions", "/ar/app/settings/categories", "/ar/app/settings/preferences", "/ar/app/debts", "/ar/app/debts/new", "/ar/app/debts/plan?budget=5000", "/ar/app/audit", "/ar/app/audit/import", "/ar/sign-in"]) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
  await page.goto("/ar/app");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expectNoA11yViolations(page);
});
