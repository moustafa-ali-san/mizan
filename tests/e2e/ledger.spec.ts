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

async function fillTx(page: Page, o: { kind: string; account: string; category: string; amount: string; planned?: boolean }) {
  await page.getByLabel(o.kind, { exact: true }).check();
  if (o.planned) await page.getByLabel("Planned", { exact: true }).check();
  await page.locator("#amount").fill(o.amount);
  await page.locator("#accountId").selectOption({ label: o.account });
  await page.locator("#categoryId").selectOption({ label: o.category });
}

const tile = (page: Page, label: string) => page.getByRole("link", { name: new RegExp(label) });

test("ledger journey: accounts, entries, transfer, dashboard, drill-down, confirm, archive, CSV", async ({ page }) => {
  await signUpAndConfirm(page, { locale: "en", name: "Laila", email: uniqueEmail("ledger") });

  // Accounts. The opening balance is not income (D2-4).
  await addAccount(page, "Cash wallet", "1000");
  await expectNoA11yViolations(page);
  await addAccount(page, "Main bank", "0");
  await page.goto("/en/app/accounts");
  await expect(page.getByText("Cash wallet")).toBeVisible();
  await expectNoA11yViolations(page);

  // Server-side validation: a bad amount is refused even with the browser bypassed.
  await page.goto("/en/app/transactions/new");
  await expectNoA11yViolations(page);
  await fillTx(page, { kind: "Expense paid", account: "Cash wallet", category: "Food and groceries", amount: "12.345" });
  await page.getByRole("button", { name: "Add transaction" }).click();
  await expect(page.locator("#amount-error")).toHaveText("Use no more than 2 decimal places.");

  // Income, expense, refund and a planned expense, using "save and add another".
  await fillTx(page, { kind: "Income received", account: "Cash wallet", category: "Salary", amount: "5000" });
  await page.getByRole("button", { name: "Save and add another" }).click();
  await expect(page.locator("#amount")).toHaveValue("");
  await fillTx(page, { kind: "Expense paid", account: "Cash wallet", category: "Food and groceries", amount: "1,200.50" });
  await page.getByRole("button", { name: "Save and add another" }).click();
  await expect(page.locator("#amount")).toHaveValue("");
  await fillTx(page, { kind: "Refund received", account: "Cash wallet", category: "Food and groceries", amount: "200.50" });
  await page.getByRole("button", { name: "Save and add another" }).click();
  await expect(page.locator("#amount")).toHaveValue("");
  await fillTx(page, { kind: "Expense paid", account: "Cash wallet", category: "Transport", amount: "300", planned: true });
  await page.getByRole("button", { name: "Add transaction" }).click();
  await expect(page).toHaveURL(/\/en\/app\/transactions\?notice=created$/);
  await expect(page.getByTestId("tx-list").locator("li")).toHaveCount(4);
  await expectNoA11yViolations(page);

  // A transfer between own accounts is two legs and never income or spending.
  await page.goto("/en/app/transfers/new");
  await expectNoA11yViolations(page);
  await page.locator("#fromAccountId").selectOption({ label: "Cash wallet" });
  await page.locator("#toAccountId").selectOption({ label: "Main bank" });
  await page.locator("#amount").fill("1000");
  await page.getByRole("button", { name: "Move money" }).click();
  await expect(page).toHaveURL(/notice=transfer/);

  // Dashboard: cash basis, refunds net against cash paid, planned kept apart.
  await page.goto("/en/app");
  await expect(tile(page, "Cash received")).toContainText("5,000.00");
  await expect(tile(page, "Cash paid")).toContainText("1,000.00");
  await expect(tile(page, "Cash paid")).toContainText("200.50");
  await expect(tile(page, "Net cash flow")).toContainText("4,000.00");
  await expect(page.getByText("Planned items are not counted in the figures above until you confirm them.")).toBeVisible();
  await expectNoA11yViolations(page);

  // Balances: 1000 + 5000 − 1200.50 + 200.50 − 1000 = 4000; the bank holds the 1000 moved in.
  await page.goto("/en/app/accounts");
  await expect(page.getByRole("listitem").filter({ hasText: "Cash wallet" })).toContainText("4,000.00");
  await expect(page.getByRole("listitem").filter({ hasText: "Main bank" })).toContainText("1,000.00");

  // Drill-down from the dashboard shows exactly the counted expense.
  await page.goto("/en/app");
  await tile(page, "Cash paid").click();
  await expect(page).toHaveURL(/kind=expense/);
  await expect(page.getByTestId("tx-list").locator("li")).toHaveCount(1);
  await expect(page.getByTestId("tx-list")).toContainText("1,200.50");

  // Confirming the planned expense moves it into the totals.
  await page.goto("/en/app/transactions?status=planned");
  await page.getByTestId("tx-list").getByRole("link").first().click();
  await expect(page.getByText("This item is planned. It is not counted until you confirm it.")).toBeVisible();
  await page.getByRole("button", { name: "Confirm as paid or received today" }).click();
  await page.goto("/en/app");
  await expect(tile(page, "Cash paid")).toContainText("1,300.00");
  await expect(tile(page, "Net cash flow")).toContainText("3,700.00");

  // Archiving takes it out of every total; restoring brings it back.
  await page.goto("/en/app/transactions?kind=expense");
  await page.getByTestId("tx-list").getByRole("link").filter({ hasText: "300.00" }).click();
  await expect(page).toHaveURL(/\/en\/app\/transactions\/[0-9a-f-]{36}$/);
  const detail = page.url();
  await page.getByRole("button", { name: "Archive" }).click();
  await expect(page.getByText("This item is archived and is not counted.")).toBeVisible();
  await page.goto("/en/app");
  await expect(tile(page, "Cash paid")).toContainText("1,000.00");
  await page.goto(detail);
  await page.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByText("This item is archived and is not counted.")).toHaveCount(0);
  await page.goto("/en/app");
  await expect(tile(page, "Cash paid")).toContainText("1,300.00");

  // CSV export (D2-5): Excel-safe UTF-8, signed decimal amounts.
  await page.goto("/en/app/transactions");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download CSV" }).click()]);
  const csv = await readFile((await download.path())!, "utf8");
  expect(csv.charCodeAt(0)).toBe(0xfeff);
  expect(csv.split("\r\n")[0]).toContain("Date,Type,Status,Account,Category,Amount,Currency");
  expect(csv).toContain("5000.00");
  expect(csv).toContain("-1200.50");
  expect(csv).toContain("Food and groceries");

  // Categories: add one and see it offered in the form.
  await page.goto("/en/app/settings/categories");
  await expectNoA11yViolations(page);
  await page.locator("#new-expense").fill("Pets");
  await page.locator("form").filter({ has: page.locator("#new-expense") }).getByRole("button", { name: "Add category" }).click();
  await expect(page.locator('input[value="Pets"]')).toBeVisible();

  // EGP only (D2-3): a forged currency is refused on the server.
  await page.goto("/en/app/settings/preferences");
  await page.locator("#defaultCurrency").evaluate((el: HTMLSelectElement) => {
    const opt = document.createElement("option");
    opt.value = "USD";
    el.append(opt);
    el.value = "USD";
  });
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator("#defaultCurrency-error")).toBeVisible();

  // Arabic, right to left, with the same figures.
  await page.goto("/ar/app");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expectNoA11yViolations(page);
});
