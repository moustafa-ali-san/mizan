import { writeFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { expectNoA11yViolations, signUpAndConfirm, uniqueEmail } from "./helpers";

/** A date in the n-th calendar month before today's, as dd/mm/yyyy (the app's default financial month starts on day 1). */
function dmy(monthsBack: number, day: number): string {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsBack, day));
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
}

/** A statement with money-out and money-in columns, a repeated charge, a duplicate, fees and a category that grew. */
function statement(): string {
  const rows = [["Date", "Details", "Category", "Debit", "Credit"]];
  for (const m of [4, 3, 2, 1]) rows.push([dmy(m, 5), "Netflix", "Subscriptions", "250.00", ""]);
  for (const m of [4, 3, 2]) rows.push([dmy(m, 12), "Seoudi Market", "Food and groceries", "1,000.00", ""]);
  rows.push([dmy(1, 12), "Seoudi Market", "Food and groceries", "2,000.00", ""]);
  rows.push([dmy(2, 28), "Account fee", "Bank fees", "50.00", ""]);
  rows.push([dmy(1, 27), "Account fee", "Bank fees", "50.00", ""]);
  rows.push([dmy(1, 20), "Cafe Cilantro", "Food and groceries", "120.00", ""]);
  rows.push([dmy(1, 20), "Cafe Cilantro", "Food and groceries", "120.00", ""]);
  rows.push([dmy(1, 1), "ACME payroll", "Salary", "", "15,000.00"]);
  rows.push(["31/02/2026", "Bad date", "", "10.00", ""]);
  return rows.map((r) => r.map((c) => (c.includes(",") ? `"${c}"` : c)).join(",")).join("\r\n");
}

async function addAccount(page: Page, name: string) {
  await page.goto("/en/app/accounts/new");
  await page.locator("#name").fill(name);
  await page.locator("#kind").selectOption("bank");
  await page.locator("#openingBalance").fill("0");
  await page.getByRole("button", { name: "Add account" }).click();
  await expect(page).toHaveURL(/notice=created$/);
}

async function mapStatement(page: Page, file: string) {
  await page.goto("/en/app/audit/import");
  await page.locator("#file").setInputFiles(file);
  await expect(page.getByTestId("csv-sample")).toBeVisible();
  await page.locator("#dateCol").selectOption({ label: "1. Date" });
  await page.getByLabel("Two columns: money out and money in").check();
  await page.locator("#debitCol").selectOption({ label: "4. Debit" });
  await page.locator("#creditCol").selectOption({ label: "5. Credit" });
  await page.locator("#descCol").selectOption({ label: "2. Details" });
  await page.locator("#catCol").selectOption({ label: "3. Category" });
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByTestId("import-counts")).toBeVisible();
}

test("expense audit journey: import, review findings, accept, plan, undo", async ({ page }) => {
  await signUpAndConfirm(page, { locale: "en", name: "Mona", email: uniqueEmail("audit") });
  await addAccount(page, "CIB current");

  await page.goto("/en/app/audit");
  await expect(page.getByText("Nothing to audit yet")).toBeVisible();
  await expectNoA11yViolations(page);

  const dir = await mkdtemp(join(tmpdir(), "mizan-e2e-"));
  const file = join(dir, "statement.csv");
  await writeFile(file, statement(), "utf8");

  // Map, preview: 14 rows, one with a bad date.
  await mapStatement(page, file);
  await expect(page.getByTestId("import-counts")).toHaveText("14 rows read: 13 ready, 1 with problems (skipped), 0 likely already recorded (skipped unless you tick them).");
  await expect(page.getByTestId("import-preview")).toContainText("Date not recognised.");
  await expectNoA11yViolations(page);
  await page.locator("#saveMappingAs").fill("CIB statement");
  await page.getByRole("button", { name: "Import 13 transactions" }).click();
  await expect(page).toHaveURL(/notice=imported&count=13$/);
  await expect(page.getByTestId("import-history")).toContainText("13 transactions into CIB current");

  // The same file again: every row is a likely duplicate and nothing is imported unless ticked.
  await page.locator("#savedMapping").selectOption({ label: "CIB statement" });
  await page.locator("#file").setInputFiles(file);
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByTestId("import-counts")).toContainText("13 likely already recorded");
  await page.getByRole("button", { name: "Import 0 transactions" }).click();
  await expect(page.getByText("No rows are selected to import.")).toBeVisible();

  // Payees and categories arrived with the rows.
  await page.goto("/en/app/transactions");
  await expect(page.getByTestId("tx-list")).toContainText("Netflix");

  // Findings.
  await page.goto("/en/app/audit");
  const findings = page.getByTestId("findings");
  await expect(findings.locator("> li")).toHaveCount(4);
  await expect(findings).toContainText("Possible duplicate");
  await expect(findings).toContainText("Repeated charge");
  await expect(findings).toContainText("Bank fees");
  await expect(findings).toContainText("124% more than your average");
  await expect(page.getByTestId("monthly-table")).toContainText("Subscriptions");
  await expectNoA11yViolations(page);

  // Accept the subscription with a target of 0; a target at or above the current amount is refused.
  const netflix = findings.locator("> li").filter({ hasText: "Netflix" });
  await netflix.getByLabel("Monthly target").fill("5000");
  await netflix.getByRole("button", { name: "Accept with this target" }).click();
  await expect(netflix.getByText("The target must be lower than the current monthly amount.")).toBeVisible();
  await netflix.getByLabel("Monthly target").fill("0");
  await netflix.getByRole("button", { name: "Accept with this target" }).click();
  await expect(page.getByTestId("accepted")).toContainText("Repeated charge");
  await expect(findings.locator("> li")).toHaveCount(3);

  // Dismiss the duplicate, snooze the fees.
  await findings.locator("> li").filter({ hasText: "Possible duplicate" }).getByRole("button", { name: "Not useful" }).click();
  await expect(findings.locator("> li")).toHaveCount(2);
  await findings.locator("> li").filter({ hasText: "Bank fees" }).getByRole("button", { name: "Remind me in 30 days" }).click();
  await expect(findings.locator("> li")).toHaveCount(1);
  await expect(page.getByText("snoozed until", { exact: false })).toBeVisible();

  // 30-day plan from the accepted target.
  await page.getByRole("button", { name: "Start a 30-day plan from these targets" }).click();
  await expect(page).toHaveURL(/\/en\/app\/audit\/plans\/[0-9a-f-]{36}\?notice=created$/);
  await expect(page.getByTestId("plan-days")).toHaveText("Day 1 of 30");
  await expect(page.getByTestId("plan-items")).toContainText("Within target");
  await expectNoA11yViolations(page);

  // Undo the import: its transactions leave every total.
  await page.goto("/en/app/audit/import");
  await page.getByRole("button", { name: "Undo import" }).click();
  await expect(page).toHaveURL(/notice=undone$/);
  await expect(page.getByTestId("import-history")).toContainText("Undone");
  await page.goto("/en/app/transactions");
  await expect(page.getByText("No transactions yet")).toBeVisible();

  // Arabic, right to left.
  await page.goto("/ar/app/audit/import");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expectNoA11yViolations(page);
});
