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

  // The list at 1440 wide — where a row's step button once showed (a-rows-button-shows-only-from-1440). Since
  // a-rows-acts-are-all-in-its-menu-by-status no width has one: every act is in the row's ⋯, even here.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/warehouse-orders");

  // The screen opens on To Confirm — orders this building has not accepted yet (the-warehouse-tabs-are-the-processed-steps).
  await expect(page.getByTestId("pick-tab-toConfirm")).toHaveAttribute("aria-selected", "true");
  const row = page.getByTestId(`pick-queue-row-${placedId}`);
  await expect(row).toBeVisible();
  // The row's #id opens the order's own page (the-warehouse-order-has-its-own-page: /warehouse-orders/:id/detail) —
  // a-click-on-a-row-ticks-it-and-its-id-opens-it: a click elsewhere on the row ticks it (was: its "created by" cell).
  await page.getByTestId(`pick-queue-open-detail-${placedId}`).click();
  await expect(page).toHaveURL(new RegExp(`/warehouse-orders/${placedId}/detail$`));

  // THE POINT OF THE SCREEN: the line names the rack the take drew from — the seed's, the only one holding it.
  const items = page.getByTestId("warehouse-order-items");
  await expect(items).toBeVisible();
  await expect(items).toContainText(g.productName);
  await expect(items).toContainText("e2e-seed");
  await page.getByTestId("warehouse-order-back").click();
  await expect(page.getByTestId("pick-tab-toConfirm")).toHaveAttribute("aria-selected", "true");

  // Forward, one move at a time. THREE moves: this building accepting the job, Mark Packed — the item scan's, never a
  // plain button (the-item-scans-live-on-the-page) — and the handover. Every act is in the row's ⋯, in Ubah status's
  // words (a-rows-acts-are-all-in-its-menu-by-status — was: a row's one button for its step's main act): on Perlu
  // konfirmasi *Move forward to Picking*; on Pengambilan *Pick List* (pick-is-one-act); on Selesai dikemas *Move forward
  // to Handed over*. Each move asks first (3fd4427b) — its yes is the move.
  await expect(row).toBeVisible();
  await expect(page.getByTestId(`pick-queue-actions-${placedId}`)).toBeVisible();
  await expect(page.getByTestId(`pick-queue-step-${placedId}`)).toHaveCount(0);
  await page.getByTestId(`pick-queue-actions-${placedId}`).click();
  await expect(page.getByTestId(`pick-queue-move-${placedId}-confirm`)).toHaveText("Move forward to Picking");
  await page.getByTestId(`pick-queue-move-${placedId}-confirm`).click();
  await yesToTheMove(page, "Move forward to Picking");
  await expect(row).toHaveCount(0);

  // Pengambilan (`processed`, picked-stands-between-confirmed-and-packed) — the row's ⋯ › Pick List opens the pick with
  // this order OVER the list (ambil-pesanan-is-a-dialog-and-its-page-stays — was: the pick page /warehouse-orders/pick?
  // ids=…): the address stays the list's, the tab it was opened on.
  await page.getByTestId("pick-tab-confirm").click();
  await expect(page).toHaveURL(/[?&]step=confirm/);
  await expect(row).toBeVisible();
  await expect(page.getByTestId(`pick-queue-step-${placedId}`)).toHaveCount(0);
  await page.getByTestId(`pick-queue-actions-${placedId}`).click();
  const pickItem = page.getByTestId(`pick-queue-open-${placedId}`);
  await expect(pickItem).toHaveText("Pick List");
  await pickItem.click();
  const pick = page.getByTestId("order-pick-dialog");
  await expect(pick).toBeVisible();
  await expect(page).toHaveURL(/\/warehouse-orders\?(.*&)?step=confirm(&|$)/);
  // With this one order.
  await expect(pick.locator('[data-testid^="pick-order-row-"]')).toHaveCount(1);
  await expect(pick.getByTestId(`pick-order-row-${placedId}`)).toBeVisible();

  // The pick's card names the same rack to walk to.
  const pickList = pick.getByTestId("pick-list-table");
  await expect(pickList).toBeVisible();
  await expect(pickList).toContainText(g.productName);
  await expect(pickList).toContainText("e2e-seed");

  await pickByScan(page, g, placedId);

  // Closed, the pick leaves the list as it was opened (Pengambilan); then Selesai dikemas: the row's ⋯ › Move forward
  // to Handed over (*Maju ke Sudah diserahkan*).
  await page.getByTestId("order-pick-dialog-close").click();
  await expect(pick).toBeHidden();
  await expect(page.getByTestId("pick-tab-confirm")).toHaveAttribute("aria-selected", "true");
  await page.getByTestId("pick-tab-packed").click();
  await expect(row).toBeVisible();
  await page.getByTestId(`pick-queue-actions-${placedId}`).click();
  await expect(page.getByTestId(`pick-queue-move-${placedId}-handover`)).toHaveText("Move forward to Handed over");
  await page.getByTestId(`pick-queue-move-${placedId}-handover`).click();
  await yesToTheMove(page, "Move forward to Handed over");
  await expect(row).toHaveCount(0);

  // THE HANDOVER is the end of the warehouse's work: the goods have left the building, so there is no next step to
  // offer — no button, and no move left in the row's ⋯, only what changes nothing, Find Parcel among it
  // (a-rows-acts-are-all-in-its-menu-by-status).
  await page.getByTestId("pick-tab-handover").click();
  await expect(row).toBeVisible();
  await expect(page.getByTestId(`pick-queue-step-${placedId}`)).toHaveCount(0);
  await page.getByTestId(`pick-queue-actions-${placedId}`).click();
  await expect(page.getByTestId(`pick-queue-find-${placedId}`)).toBeVisible();
  await expect(page.locator(`[data-testid^="pick-queue-move-${placedId}-"]`)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId(`pick-queue-find-${placedId}`)).toBeHidden();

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
