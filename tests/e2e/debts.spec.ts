import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { expectNoA11yViolations, signUpAndConfirm, uniqueEmail } from "./helpers";

async function addAccount(page: Page, name: string, opening: string) {
  await page.goto("/en/app/accounts/new");
  await page.locator("#name").fill(name);
  await page.locator("#kind").selectOption("cash");
  await page.locator("#openingBalance").fill(opening);
  await page.getByRole("button", { name: "Add account" }).click();
  await expect(page).toHaveURL(/\/en\/app\/accounts\/[0-9a-f-]{36}\?notice=created$/);
}

type DebtSpec = {
  name: string;
  rateType: string;
  rate?: string;
  balance?: string;
  min?: { fixed: string } | { percent: string; floor: string };
  flat?: { principal: string; term: string; remaining: string };
  dueDay: string;
};

async function addDebt(page: Page, d: DebtSpec) {
  await page.goto("/en/app/debts/new");
  await page.locator("#name").fill(d.name);
  await page.locator("#rateType").selectOption(d.rateType);
  if (d.rate !== undefined) await page.locator("#ratePercent").fill(d.rate);
  if (d.flat) {
    await page.locator("#flatPrincipal").fill(d.flat.principal);
    await page.locator("#flatTerm").fill(d.flat.term);
    await page.locator("#flatRemaining").fill(d.flat.remaining);
  } else {
    await page.locator("#balance").fill(d.balance ?? "0");
    if (d.min && "fixed" in d.min) {
      await page.locator("#minKind").selectOption("fixed");
      await page.locator("#minFixed").fill(d.min.fixed);
    } else if (d.min) {
      await page.locator("#minKind").selectOption("percent");
      await page.locator("#minPercent").fill(d.min.percent);
      await page.locator("#minFloor").fill(d.min.floor);
    }
  }
  await page.locator("#dueDay").fill(d.dueDay);
  await page.getByRole("button", { name: "Add a debt" }).click();
  await expect(page).toHaveURL(/\/en\/app\/debts\/[0-9a-f-]{36}\?notice=created$/);
}

test("debt journey: add debts, record a payment, compare strategies, export and save a plan", async ({ page }) => {
  await signUpAndConfirm(page, { locale: "en", name: "Omar", email: uniqueEmail("debts") });
  await addAccount(page, "Main bank", "50000");

  await page.goto("/en/app/debts");
  await expect(page.getByText("No debts recorded")).toBeVisible();
  await expectNoA11yViolations(page);

  // Server-side validation: a rate over 1,000% is refused.
  await page.goto("/en/app/debts/new");
  await expectNoA11yViolations(page);
  await page.locator("#name").fill("Bad");
  await page.locator("#ratePercent").fill("1500");
  await page.locator("#balance").fill("100");
  await page.locator("#minFixed").fill("10");
  await page.locator("#dueDay").fill("5");
  await page.getByRole("button", { name: "Add a debt" }).click();
  await expect(page.locator("#ratePercent-error")).toHaveText("Enter a rate from 0 to 1,000, with up to 4 decimal places.");

  await addDebt(page, { name: "Visa card", rateType: "apr_monthly", rate: "24", balance: "10000", min: { percent: "5", floor: "200" }, dueDay: "25" });
  await expectNoA11yViolations(page);
  await addDebt(page, { name: "Car loan", rateType: "apr_monthly", rate: "12", balance: "40000", min: { fixed: "1500" }, dueDay: "5" });
  await addDebt(page, { name: "Phone", rateType: "flat", rate: "10", flat: { principal: "12000", term: "12", remaining: "12" }, dueDay: "10" });
  await addDebt(page, { name: "Daily loan", rateType: "daily", rate: "0.05", balance: "3000", min: { fixed: "300" }, dueDay: "1" });
  await expect(page.getByText("MIZAN can't calculate these terms yet", { exact: false }).first()).toBeVisible();

  // Record a payment on the card: one expense in "Debt payments", balance replaced by the statement figure.
  await page.goto("/en/app/debts");
  await expect(page.getByRole("listitem").filter({ hasText: "Daily loan" })).toContainText("Not in plans");
  await page.getByRole("link", { name: /Visa card/ }).click();
  await page.locator("#amount").fill("1000");
  await page.locator("#newBalance").fill("9200");
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page).toHaveURL(/notice=paid$/);
  await expect(page.getByText("Payment recorded.", { exact: false })).toBeVisible();
  await expect(page.getByText("9,200.00").first()).toBeVisible();
  await expectNoA11yViolations(page);
  await page.goto("/en/app/transactions");
  await expect(page.getByTestId("tx-list").locator("li")).toHaveCount(1);
  await expect(page.getByTestId("tx-list")).toContainText("Debt payments");

  // Compare strategies.
  await page.goto("/en/app/debts/plan");
  await expectNoA11yViolations(page);
  await page.locator("#budget").fill("6000");
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  const table = page.getByTestId("strategy-table");
  await expect(table).toBeVisible();
  await expect(table.getByRole("columnheader")).toHaveText(["Measure", "Snowball", "Avalanche", "Hybrid"]);
  await expect(page.getByText(`"Daily loan" is left out`, { exact: false })).toBeVisible();
  await expect(page.getByText(`"Phone" is a flat-rate instalment plan`, { exact: false })).toBeVisible();
  await expectNoA11yViolations(page);

  // A budget below the minimums is refused with the shortfall, not a schedule.
  await page.locator("#budget").fill("1000");
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(page.getByText("short of the minimum payments", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save this plan" })).toHaveCount(0);

  await page.locator("#budget").fill("6000");
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await page.getByRole("link", { name: "Snowball", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Snowball schedule" })).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download schedule (CSV)" }).click();
  const csv = await readFile(await (await download).path(), "utf8");
  expect(csv).toContain("debt-1.0.0");
  expect(csv).toContain("Visa card");
  expect(csv).not.toContain("Daily loan");

  await page.getByRole("button", { name: "Save this plan" }).click();
  await expect(page).toHaveURL(/\/en\/app\/debts\/plans\/[0-9a-f-]{36}\?notice=saved$/);
  await expect(page.getByText("the results match what was saved", { exact: false })).toBeVisible();
  await expectNoA11yViolations(page);

  // Dashboard: total owed and minimums due in the period.
  await page.goto("/en/app");
  const summary = page.getByTestId("debt-summary");
  await expect(summary).toContainText("Total owed");
  // 9,200 card + 40,000 loan + 12,000 phone principal + 3,000 daily loan
  await expect(summary).toContainText("64,200.00");
  await expect(page.getByText("1 debt is not included", { exact: false })).toBeVisible();
  await expectNoA11yViolations(page);

  // Arabic, right to left.
  await page.goto("/ar/app/debts");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { name: "الديون", level: 1 })).toBeVisible();
  await expectNoA11yViolations(page);
});
