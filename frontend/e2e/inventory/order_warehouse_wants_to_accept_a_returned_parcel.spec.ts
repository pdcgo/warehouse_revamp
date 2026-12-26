import { expect, test } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import {
  login,
  orderGround,
  placeOrderViaForm,
  switchToWarehouse,
  walkToHandover,
  workIn,
  type OrderGround,
} from "../shared/order_ground";

// THE RETURN ACCEPT (the-accept-is-the-status-return-completed), end to end: customer service claims a handed-over order
// back, the parcel reaches the warehouse — the team's return warehouse (only-the-return-warehouse-accepts-a-return) — the
// crew finds it on Retur (Inventaris › Retur, hfrada's 3a8d1755) and accepts it on the accept page — with the courier's charge at the door, which
// liability posts from OrderReturnAccepted as the selling team's debt to the warehouse (a-return-may-carry-the-couriers-ask).
// The event is the real one: the e2e broker pushes it to this run's API (:8081, or a worker's own port).
//
// The box comes back EMPTY — every unit missing (a-short-return-is-missing-at-the-door) — so no unit goes back on a shelf.
// A return racked back is the_return_goes_back_on_the_shelf. Split out of orders.spec.ts (#163), on a ground of its own:
// the seat returns to the warehouse that ships its orders (orderGround sets it).

let g: OrderGround;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  g = await orderGround(page, "RT");
  await page.close();
});

test("Return: the warehouse accepts a returned parcel and the courier's charge lands on the balance", async ({ page }) => {
  // The whole walk — the order placed, three warehouse moves, the claim, the accept page, the charge polled on the
  // balance — took 47–54 s in every full run of 12-08/12-09 against the 60 s default, and ran out of it under load
  // (full run 20261209-154944, w3 b4, inside the balance poll): its own allowance, as the ground's beforeAll has.
  test.setTimeout(120_000);
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const orderId = await placeOrderViaForm(page, g, `${g.customer} return`);

  // The warehouse walks it to the courier — three moves on the crew's screens.
  await switchToWarehouse(page, g);

  // Confirm, then Mark Packed by the item scan (the-item-scans-live-on-the-page), then the handover.
  await walkToHandover(page, g, orderId);

  // Customer service claims it back from the selling seat: `return` is a claim, the parcel may still be in transit.
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await page.goto(`/orders/${orderId}`);
  await page.getByTestId("order-action-returnGoods").click();
  await page.getByTestId("confirm-action").click();
  await expect(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "return");

  // The parcel arrives: the crew finds it on Retur, waiting — every return is handled in Inventaris › Retur, the order
  // list has no Retur tab (returns-are-handled-by-retur-not-the-order-list, hfrada's 3a8d1755, #359).
  await switchToWarehouse(page, g);
  await page.goto("/inventories/returns");
  await expect(page.getByTestId("return-list-tab-waiting")).toHaveAttribute("aria-selected", "true");
  await page.getByTestId(`return-list-order-${orderId}`).click();
  // The row opens the return's own page (a-retur-row-opens-the-order-terima-is-its-button, a-return-has-its-own-address)
  // — since #552 a page of its own, pages/return-detail (a-return-page-folds-what-the-door-does-not-read), which keeps the
  // warehouse order page's test ids — and it carries Terima Retur.
  await expect(page).toHaveURL(new RegExp(`/inventories/returns/${orderId}$`));
  await expect(page.getByTestId("warehouse-order-page")).toBeVisible();

  // Accept Return opens Retur's accept page (the-return-accept-page-is-accepted, now /inventories/returns/:id/accept). Every
  // unit missing — nothing to rack; the courier asked for postage, and what the charge was for is OPTIONAL
  // (the-couriers-charge-note-is-optional): the charge alone holds nothing back.
  await page.getByTestId("warehouse-order-accept-return").click();
  await expect(page).toHaveURL(new RegExp(`/inventories/returns/${orderId}/accept$`));

  // terima-retur-is-terimas-own-body: the accept page is the shared accept body (ReceiveBoxView, source="return"), a line per
  // PRODUCT — accept-line-<pid>, its *Ordered [N pcs]* mark accept-ordered-<pid>-pcs. The parcel opens whole, so every unit
  // is typed short in the line's Missing box, which leaves the line nothing to place.
  const lines = page.locator('[data-testid^="accept-line-"]');
  await expect(lines.first()).toBeVisible();
  const lineIds = (await lines.evaluateAll((els) => els.map((el) => el.getAttribute("data-testid") ?? ""))).filter((id) =>
    /^accept-line-\d+$/.test(id),
  );
  expect(lineIds.length, "the accept's lines").toBeGreaterThan(0);
  for (const testId of lineIds) {
    const pid = testId.replace("accept-line-", "");
    const ordered = (await page.getByTestId(`accept-ordered-${pid}-pcs`).innerText()).replace(/\D/g, "");
    await page.getByTestId(`accept-missing-input-${pid}`).fill(ordered);
    await expect(page.getByTestId(`accept-nothing-to-place-${pid}`)).toBeVisible();
  }

  // the-accept-cod-is-its-info-and-a-button (terima-retur-is-terimas-own-body: the courier's charge in the shared form,
  // added only if one was asked): Add opens the COD dialog — portalled, read from the page — and the amount alone saves.
  await page.getByTestId("accept-courier-add").click();
  const charge = page.getByTestId("accept-courier-dialog");
  await expect(charge).toBeVisible();
  await page.getByTestId("accept-courier-charge").fill("12000");
  // With the charge typed and NO note there is no error and Accept is enabled (the-couriers-charge-note-is-optional —
  // the note error and its *note missing* message are gone). A note given is still kept (return.md #11), so the test
  // goes on with one.
  await expect(page.getByTestId("accept-courier-note")).toHaveValue("");
  await expect(page.getByTestId("accept-courier-note-error")).toHaveCount(0);
  await expect(page.getByTestId("accept-courier-save")).toBeEnabled();
  await page.getByTestId("accept-courier-save").click();
  await expect(charge).toHaveCount(0);
  await expect(page.getByTestId("accept-courier-owed")).toHaveText(/^Rp\s?12\.000$/);
  await expect(page.getByTestId("accept-courier-paid-note")).toHaveCount(0);
  // The shared ready line: nothing waited for (it was the page's own progress / ready boxes).
  await expect(page.getByTestId("accept-ready-line-missing")).toHaveCount(0);
  await expect(page.getByTestId("accept-ready-line-ready")).toBeVisible();
  await expect(page.getByTestId("accept-submit")).toBeEnabled();

  // The note goes in through the same dialog, opened again by Change.
  await page.getByTestId("accept-courier-edit").click();
  await expect(charge).toBeVisible();
  await page.getByTestId("accept-courier-note").fill("ongkir retur");
  await page.getByTestId("accept-courier-save").click();
  await expect(charge).toHaveCount(0);
  await expect(page.getByTestId("accept-courier-paid-note")).toHaveText("ongkir retur");
  await page.getByTestId("accept-submit").click();
  await page.getByTestId("confirm-action").click();

  // Accepted, the page goes back to where it was opened — the return's own page, whose one return step is gone.
  await expect(page).toHaveURL(new RegExp(`/inventories/returns/${orderId}$`));
  await expect(page.getByTestId("warehouse-order-accept-return")).toBeHidden();
  // Its timeline says so (the sticky bar above it carries a hidden copy of the step's badge, so the words are read here).
  await expect(page.getByTestId("warehouse-order-timeline").getByText("Return received").first()).toBeVisible();

  // THE CHARGE ON THE BALANCE — the selling seat owes the warehouse, named as a return's courier charge on this order.
  // It arrives through the broker, after the accept answered, so it is waited for. Read INSIDE the seat: a balance is
  // the team's own, and the debtor is the seat, not root's team.
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await workIn(page, g.sellerId);

  await expect
    .poll(
      async () => {
        await page.goto("/liability");
        await expect(page.getByTestId("liability-list-page")).toBeVisible();

        const row = page.locator('[data-testid^="liability-row-"]').filter({ hasText: g.whName });
        const found = await row
          .first()
          .waitFor({ timeout: 5_000 })
          .then(() => true)
          .catch(() => false);
        if (!found) return "";

        await row.first().click();
        await page.getByTestId("liability-detail-tab-payable").click({ timeout: 5_000 });

        return (await page.getByTestId("liability-detail-payable").textContent({ timeout: 5_000 })) ?? "";
      },
      { timeout: 30_000, intervals: [1_000, 2_000, 3_000] },
    )
    .toContain(`Courier at a return · order #${orderId}`);
});
