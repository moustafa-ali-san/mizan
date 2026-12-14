import { expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const mailpit = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

export const PASSWORD = "e2e-password-2026";

export function uniqueEmail(tag: string): string {
  return `e2e-${tag}-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}@example.test`;
}

type MailSummary = { ID: string; Subject: string };

/** Polls the local Mailpit inbox and returns the first link to /auth/confirm in the newest message. */
export async function confirmationLink(email: string): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const res = await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`);
    const body = (await res.json()) as { messages: MailSummary[] };
    const newest = body.messages[0];
    if (newest) {
      const msg = (await (await fetch(`${mailpit}/api/v1/message/${newest.ID}`)).json()) as { HTML: string };
      const match = /href="([^"]*\/auth\/confirm\?[^"]+)"/.exec(msg.HTML);
      if (match?.[1]) return match[1].replaceAll("&amp;", "&");
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("No confirmation email arrived");
}

export async function signUpAndConfirm(page: Page, opts: { locale: "en" | "ar"; name: string; email: string }) {
  await page.goto(`/${opts.locale}/sign-up`);
  await page.locator("#displayName").fill(opts.name);
  await page.locator("#email").fill(opts.email);
  await page.locator("#password").fill(PASSWORD);
  await page.locator("#confirmPassword").fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page.locator(`[role="status"]:not([data-indicator-status])`)).toBeVisible();
  const link = await confirmationLink(opts.email);
  await page.goto(link);
  await expect(page).toHaveURL(new RegExp(`/${opts.locale}/app\\?notice=confirmed`));
}

export async function signIn(page: Page, email: string, locale: "en" | "ar" = "en") {
  await page.goto(`/${locale}/sign-in`);
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(PASSWORD);
  await page.locator('form button[type="submit"]').click();
  await expect(page).toHaveURL(new RegExp(`/${locale}/app`));
}

/** Fails on any WCAG 2.1 A/AA violation. */
export async function expectNoA11yViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}
