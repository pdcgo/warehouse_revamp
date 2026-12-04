import { expect, test } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import {
  login,
  orderGround,
  pickByScan,
  placeOrderViaForm,
  switchToWarehouse,
  yesToTheMove,
  type OrderGround,
} from "../shared/order_ground";

// #151 — THE WAREHOUSE'S ORDER QUEUE: the crew takes an order from pending through to the handover, and a selling team
// is told the queue is a warehouse screen. Split out of orders.spec.ts (#163); the order is placed by root from the
// root team for the spec's own seat, and shipped from the spec's own warehouse (root its Owner).

let g: OrderGround;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  g = await orderGround(page, "FU");
  await page.close();
});

// The crew's whole job, end to end: find the order the moment it arrives, open it, ACCEPT IT,
// read WHICH SHELF to walk to, and walk it through packed → handed over (the-status-move-is-the-only-journey).
//
// All three moves belong to the warehouse (owner). The selling seat only places the order here — it
// never confirms, which is the change that made a just-placed order visible to the building at all.
test("Fulfilment: the warehouse takes an order from pending through to the handover (#151)", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  // Placed from the SELLING seat and left there — PENDING, untouched, waiting on the warehouse.
  const placedId = await placeOrderViaForm(page, g, `${g.customer} picking`);
  await expect(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "pending");

  await switchToWarehouse(page, g);

  await page.goto("/warehouse-orders");

  // The screen opens on To Confirm — orders this building has not accepted yet (the-warehouse-tabs-are-the-processed-steps).
  await expect(page.getByTestId("pick-tab-toConfirm")).toHaveAttribute("aria-selected", "true");
  const row = page.getByTestId(`pick-queue-row-${placedId}`);
  await expect(row).toBeVisible();
  // The row's "created by" cell — the first after its tick box — opens the order's own page
  // (the-warehouse-order-has-its-own-page: a list row opens /warehouse-orders/:id/detail).
  await row.locator("td").nth(1).click();
  await expect(page).toHaveURL(new RegExp(`/warehouse-orders/${placedId}/detail$`));

  // THE POINT OF THE SCREEN: the line names the rack the take drew from — the seed's, the only one holding it.
  const items = page.getByTestId("warehouse-order-items");
  await expect(items).toBeVisible();
  await expect(items).toContainText(g.productName);
  await expect(items).toContainText("e2e-seed");
  await page.getByTestId("warehouse-order-back").click();
  await expect(page.getByTestId("pick-tab-toConfirm")).toHaveAttribute("aria-selected", "true");

  // Forward, one move at a time — and the button always reads as the single next thing that happens.
  // THREE moves: this building accepting the job, Mark Packed — the item scan's, never a plain button
  // (the-item-scans-live-on-the-page) — and the handover. The first and the last are the row's one step button
  // (Confirm on Perlu konfirmasi, Hand Over on Selesai dikemas); the scan's is the pick page's. Each of the row's two asks
  // first (3fd4427b) — its yes is the move.
  const step = page.getByTestId(`pick-queue-step-${placedId}`);
  await expect(step).toHaveText("Confirm");
  await step.click();
  await yesToTheMove(page, "Move to Packing");
  await expect(row).toHaveCount(0);

  // Dikemas — no step button (Mark Packed is the scan's); the row's ⋯ Pick Order opens the pick page with this order.
  // The tab is in the address before the row's menu is opened: the pick page's way back is the list as it was opened
  // (a-form-returns-where-it-was-opened), read off the address at that moment.
  await page.getByTestId("pick-tab-confirm").click();
  await expect(page).toHaveURL(/[?&]step=confirm/);
  await expect(row).toBeVisible();
  await expect(page.getByTestId(`pick-queue-step-${placedId}`)).toHaveCount(0);
  await page.getByTestId(`pick-queue-actions-${placedId}`).click();
  await page.getByTestId(`pick-queue-open-${placedId}`).click();
  await expect(page).toHaveURL(new RegExp(`/warehouse-orders/pick\\?ids=${placedId}$`));

  // The pick page's card names the same rack to walk to.
  const pickList = page.getByTestId("pick-list-table");
  await expect(pickList).toBeVisible();
  await expect(pickList).toContainText(g.productName);
  await expect(pickList).toContainText("e2e-seed");

  await pickByScan(page, g, placedId);

  // Back to the list as it was opened (Dikemas), then Selesai dikemas: the row's step is the handover.
  await page.getByTestId("pick-order-back").click();
  await expect(page.getByTestId("pick-tab-confirm")).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("pick-tab-packed").click();
  await expect(row).toBeVisible();
  await expect(step).toHaveText("Hand Over");
  await step.click();
  await yesToTheMove(page, "Move to Handed over");
  await expect(row).toHaveCount(0);

  // THE HANDOVER is the end of the warehouse's work: the goods have left the building, so there is no
  // next step to offer and the button goes away entirely.
  await page.getByTestId("pick-tab-handover").click();
  await expect(row).toBeVisible();
  await expect(page.getByTestId(`pick-queue-step-${placedId}`)).toHaveCount(0);

  // THE HISTORY THE PLACEMENT AND THOSE THREE CLICKS WROTE (00011). This is the only place the whole sequence can be
  // checked end to end: each step is recorded by the transition that performed it, so nothing short of
  // actually walking an order through picking proves the steps land, land in order, and land attributed.
  //
  // Read from the WAREHOUSE seat, which is also the #151 rule holding — the crew that shipped it can
  // open the order it shipped.
  await page.goto(`/orders/${placedId}`);
  await expect(page.getByTestId("order-detail-page")).toBeVisible();

  // Info is the DEFAULT tab, so the lines — the pick list — are what the page opens on. The timeline is
  // one click away rather than the other way round.
  await expect(page.getByTestId("order-detail-items")).toBeVisible();
  await expect(page.getByTestId("order-detail-timeline")).toBeHidden();

  await page.getByTestId("order-detail-tab-timeline").click();

  const timeline = page.getByTestId("order-detail-timeline");
  await expect(timeline).toBeVisible();

  for (const stage of ["pending", "processed", "packed", "shipping"]) {
    await expect(page.getByTestId(`order-timeline-${stage}`)).toBeVisible();
  }

  // WHO — the steps name the person who took them, which is the half the status column can never
  // carry. Everything in this run is done by the same root account, so the assertion is that the
  // attribution is THERE at all: an event written with actor 0 would render no person.
  await expect(page.getByTestId("order-timeline-shipping-by")).toBeVisible();

  // THE HANDOVER IS THE WAREHOUSE'S END, NOT THE ORDER'S: customer service still marks it moving on the
  // platform, so the timeline says what it is waiting for.
  await expect(page.getByTestId("order-timeline-awaiting")).toBeVisible();
});

// #151 — the queue belongs to a WAREHOUSE. A selling team places orders but has no shelves and nobody
// to walk to them, so the screen says so rather than showing an empty table that looks like a quiet day. Read from
// the root team — not a warehouse either.
test("Picking: a selling team is told the queue is a warehouse screen (#151)", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  await page.goto("/warehouse-orders");

  await expect(page.getByTestId("pick-queue-not-warehouse")).toBeVisible();
  await expect(page.getByTestId("pick-queue-table")).toBeHidden();
});
