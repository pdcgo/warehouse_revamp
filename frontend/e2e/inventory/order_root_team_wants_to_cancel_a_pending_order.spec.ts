import { expect, test } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { login, orderGround, placeOrderViaForm, seedRackStock, type OrderGround } from "../shared/order_ground";

// THE SELLING SEAT'S HALF OF AN ORDER'S LIFE, from the ROOT team: it can call a pending order off, and that is all —
// and the stock it took comes back to the shelf. Split out of orders.spec.ts (#163), on a ground of its own.

let g: OrderGround;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  g = await orderGround(page, "CA");
  await page.close();
});

// Confirming used to be here too (#91). It is now the WAREHOUSE's first step (owner) — see the
// fulfilment spec — so this seat offers exactly one action and the order sits at Pending until
// the building takes it on.
test("Lifecycle: the selling seat can cancel, and cannot confirm (#91, owner)", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  const onShelf = await seedRackStock(page, g);
  await placeOrderViaForm(page, g, `${g.customer} lifecycle`);
  expect(await seedRackStock(page, g)).toBeLessThan(onShelf);
  const detail = page.getByTestId("order-detail-page");

  // A fresh order is PENDING and waiting on the warehouse rather than on this seat.
  await expect(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "pending");
  await expect(page.getByTestId("order-action-cancel")).toBeVisible();
  await expect(page.getByTestId("order-action-confirm")).toHaveCount(0);

  // Cancel goes through the confirm dialog (destructive) -> CANCEL, a terminal state with no actions.
  await page.getByTestId("order-action-cancel").click();
  await page.getByTestId("confirm-action").click();
  await expect(detail).toContainText("Cancelled");
  await expect(page.getByTestId("order-action-cancel")).toBeHidden();

  // THE STOCK COMES BACK A MOMENT LATER, not inside the cancel: inventory releases the take when OrderCancelled reaches
  // it (inventory-returns-stock-on-order-cancelled), so the shelf is polled until it reads what it held before the order.
  await expect(async () => {
    expect(await seedRackStock(page, g)).toBe(onShelf);
  }).toPass({ timeout: 45_000 });
});

// #164 — CANCELLING AN ORDER STOPS ITS REVENUE COUNTING.
//
// The bug: a row is written when an order is placed (#153), an order can be cancelled right up to
// SHIPPED (#150), and nothing told revenue — so the report counted money from orders that fell
// through. This walks the whole path: place, read the total, cancel, read it again.
// ⛔ SKIPPED: `/revenue` went with `revenue_service` in `0d4cbc4` and the route deliberately 404s. Skipped rather than
// deleted — it is the specification of what has to work again when the deferred selling report returns, and it must
// be un-skipped in the same change that brings it back.
test.skip("Revenue: cancelling an order stops it counting, but the row stays visible (#164)", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const orderId = await placeOrderViaForm(page, g, `${g.customer} voided`);

  // The total WITH this order counted.
  await page.goto("/revenue");
  await expect(page.getByTestId(`revenue-row-${orderId}`)).toBeVisible();
  const before = await page.getByTestId("revenue-total-revenue").innerText();

  // Cancel it — the goods are still in the building, so this is allowed (#150).
  await page.goto(`/outbound/orders/${orderId}`);
  await page.getByTestId("order-action-cancel").click();
  await page.getByTestId("confirm-action").click();
  await expect(page.getByTestId("order-detail-page")).toContainText("Cancelled");

  await page.goto("/revenue");

  // The row is STILL THERE and flagged — voiding is not deleting, and an order that was placed then
  // cancelled is exactly what somebody looking at the money wants to see.
  await expect(page.getByTestId(`revenue-row-${orderId}`)).toBeVisible();
  await expect(page.getByTestId(`revenue-voided-${orderId}`)).toBeVisible();

  // But the total has DROPPED — it no longer counts an order that fell through.
  await expect(page.getByTestId("revenue-total-revenue")).not.toHaveText(before);
});
