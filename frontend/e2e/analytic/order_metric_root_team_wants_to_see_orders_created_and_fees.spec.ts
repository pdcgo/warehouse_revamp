import { expect, test } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import {
  login,
  orderGround,
  placeOrderByApi,
  placeOrderViaForm,
  switchToWarehouse,
  type OrderGround,
} from "../shared/order_ground";

// THE ORDER METRICS, END TO END, read by the ROOT team on Analytic: the orders placed today count in Orders created by
// shop, and an order's warehouse fee counts when placed and nets back when cancelled. Split out of orders.spec.ts
// (#163); the ground and its orders are this spec's own, so each figure is read off ITS shop's or warehouse's row.

let g: OrderGround;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  g = await orderGround(page, "AN");
  // One order placed today on the ground's shop — what Orders created counts.
  await placeOrderByApi(page, g, g.customer, `250815AN${g.suffix}`);
  await page.close();
});

// (order_statistic_metric.md): the order placed in `beforeAll` reaches the analytic screen through the real path —
// OrderPlaced published, pushed by the emulator to selling's fold, folded into order_daily_reports, ranked and filled by
// OrderAnalyticService. The fold is asynchronous, so the page is re-read until the push has landed. Narrowed to the
// ground's shop (`&shop=`): root reads every team's orders, and another spec's shops would otherwise share the table.
test("Analytic: the orders placed today count in Orders created, by shop", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const headline = page.getByTestId("analytic-headline-created_count-value");

  await expect
    .poll(
      async () => {
        await page.goto(`/analytic?g=shop&m=metrics/orders/created&shop=${g.shopId}`);
        await expect(page.getByTestId("analytic-page")).toBeVisible();
        // The headline reads "—" until MetricData has answered: read it only once it holds a number, or a slow answer
        // under load reads as NaN on every pass (red once in an affected run, 2026-11-27, with "2" on screen at the end).
        // Caught, not thrown: expect.poll does not retry a callback that throws.
        const answered = await expect(headline)
          .toHaveText(/^\d[\d.]*$/, { timeout: 10_000 })
          .then(
            () => true,
            () => false,
          );
        if (!answered) return -1;

        return Number(((await headline.textContent({ timeout: 5000 })) ?? "0").replace(/\./g, ""));
      },
      { timeout: 30_000, intervals: [1_000, 2_000, 3_000] },
    )
    .toBeGreaterThan(0);

  // The row is the order's shop, named by ShopByIds.
  await expect(page.getByTestId("analytic-table")).toContainText(g.shopName);
});

// WAREHOUSE FEE, END TO END (the-warehouse-fee-prototype-is-accepted): an order's frozen fee reaches Analytic through the
// order metrics' fold — OrderPlaced adds +1 and the fee on the placement day, OrderCancelled takes both back on the
// cancel's day (a-warehouse-fee-counts-on-its-day-and-a-cancel-takes-it-back-on-its-day), so placing and cancelling one
// order today nets the day back to where it stood. The warehouse reads the amount too (a-warehouse-sees-its-own-fee-amount).
// Read as DELTAS from a settled baseline, off THIS SPEC'S OWN WAREHOUSE'S ROW, the table narrowed to that warehouse
// (`&warehouse=`): root reads every warehouse's fee, so the headline's total also carries whatever orders other specs
// placed.
test("Analytic: an order's warehouse fee counts when placed and nets back when cancelled", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const digits = (text: string | null) => Number((text ?? "").replace(/[^\d-]/g, ""));
  const readFee = async (url = `/analytic?g=warehouse&m=metrics/warehouse_fee&warehouse=${g.warehouseId}`) => {
    await page.goto(url);
    await expect(page.getByTestId("analytic-page")).toBeVisible();
    const own = page.getByTestId(/^analytic-row-/).filter({ hasText: g.whName });
    const count = own.locator('[data-testid$="-transaction_count"]');
    const amount = own.locator('[data-testid$="-amount"]');
    // The row is there once the fold has landed — until then "" (no settled answer yet), retried.
    const drawn = await amount.waitFor({ timeout: 10_000 }).then(
      () => true,
      () => false,
    );
    if (!drawn) return "";

    return `${digits(await count.textContent())}|${digits(await amount.textContent())}`;
  };

  // A SETTLED BASELINE — the `beforeAll` order's fold has landed when two reads a few seconds apart agree.
  let previous = "";
  await expect
    .poll(
      async () => {
        const now = await readFee();
        const settled = now !== "" && now === previous;
        previous = now;

        return settled;
      },
      { timeout: 45_000, intervals: [3_000] },
    )
    .toBe(true);
  const [baseCount, baseAmount] = previous.split("|").map(Number) as [number, number];

  // Place one order; its fee is the one frozen on it, read off its detail.
  await placeOrderViaForm(page, g, `${g.customer} warehouse-fee`);
  const orderUrl = page.url();
  const fee = digits(await page.getByTestId("money-fees").textContent());
  expect(fee).toBeGreaterThan(0);

  // PLACED — one more fee transaction and the fee, once the push has been folded.
  await expect.poll(() => readFee(), { timeout: 45_000, intervals: [1_000, 2_000, 3_000] }).toBe(
    `${baseCount + 1}|${baseAmount + fee}`,
  );

  // THE WAREHOUSE READS THE AMOUNT — its own income, by seller (a-warehouse-sees-its-own-fee-amount).
  await switchToWarehouse(page, g);
  await page.goto("/analytic?g=team&m=metrics/warehouse_fee");
  await expect(page.getByTestId("analytic-page")).toBeVisible();
  await expect
    .poll(async () => digits(await page.getByTestId("analytic-headline-amount-value").textContent()), { timeout: 15_000 })
    .toBeGreaterThanOrEqual(fee);

  // CANCELLED — the cancel takes the fee back on its own day (today), so the day nets back to the baseline.
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await page.goto(orderUrl);
  await page.getByTestId("order-action-cancel").click();
  await page.getByTestId("confirm-action").click();
  await expect(page.getByTestId("order-detail-page")).toContainText("Cancelled");

  await expect.poll(() => readFee(), { timeout: 45_000, intervals: [1_000, 2_000, 3_000] }).toBe(
    `${baseCount}|${baseAmount}`,
  );
});
