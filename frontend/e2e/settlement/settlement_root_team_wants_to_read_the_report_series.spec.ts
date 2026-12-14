import { expect, test } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { login } from "../shared/order_ground";

// THE SETTLEMENT REPORT is wired end to end: the route, settlement's metric RPCs and their policy — read by root from
// the root team. Split out of orders.spec.ts (#163); it reads no figure, so it needs no ground.
//
// The report lays out EVERY day of the window as a row, so the series table exists only if MetricData
// answered — a policy or mounting mistake shows as the error line instead.
test("Settlement report: the report screen answers from the metric RPCs", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  await page.goto("/settlement/report");

  await expect(page.getByTestId("settlement-report-page")).toBeVisible();
  await expect(page.getByTestId("report-error")).toHaveCount(0);
  await expect(page.getByTestId("report-summary")).toBeVisible();
  await expect(page.getByTestId("report-series-table")).toBeVisible();
  await expect(page.getByTestId("report-series-table").locator('[data-testid^="report-series-row-"]')).toHaveCount(20);
});
