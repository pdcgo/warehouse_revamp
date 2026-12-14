import { expect, test } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { api } from "../shared/restock_helpers";
import { openShops } from "../shared/pickers";
import {
  cancelOrderByApi,
  login,
  orderGround,
  placeOrderByApi,
  showOwnOrders,
  workIn,
  type OrderGround,
} from "../shared/order_ground";

// THE ORDER LIST, read from the ROOT team (#68): the empty screen, the summary's counts per stage and the tabs, the
// filter bar narrowing the table and the counts together, and a row opening its order. Split out of orders.spec.ts
// (#163). Root's team reads EVERY team's orders (root-reads-every-teams-orders), so every count reads the list narrowed
// to this spec's own warehouse (`showOwnOrders`), which only this spec's orders ship from.

let g: OrderGround;
// The two orders the counts tell apart — one PLACED (pending) and one CANCELLED, the smallest set that tells two stages
// apart: with only placed orders on the board, a tab or a summary card reading the wrong stage would look identical.
// Their customers share a prefix, so "lifecycle" is the only term that separates them.
let cancelledId = "";

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  g = await orderGround(page, "LI");
  await placeOrderByApi(page, g, g.customer, `250815LI${g.suffix}`);
  cancelledId = await placeOrderByApi(page, g, `${g.customer} lifecycle`, `250815LC${g.suffix}`);
  await cancelOrderByApi(page, g, cancelledId);
  await page.close();
});

// The screen with no orders on it — read in a SELLING TEAM OF THE SPEC'S OWN, created here, which no order has ever
// named.
//
// A status with nothing in it says so AS THAT STATUS, not as "no orders yet" — the second would read as an empty system
// rather than an empty shelf. Asked here, on the unfiltered list: the counting tests below narrow the list to this
// spec's own warehouse, and a narrowed empty list says "no orders match these filters" instead.
test("Orders: the orders screen is reachable and starts empty", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const name = `E2E Order Seller LI ${g.suffix}`;
  const team = String(
    (
      await api(page, "team.v1.TeamService/TeamCreate", {
        type: "TEAM_TYPE_SELLING",
        name,
        teamCode: `OLIE${g.suffix}`,
        ownerUserId: ROOT_USER_ID,
      })
    ).team.id,
  );
  // Work in it: the active team is per tab, in sessionStorage (TeamContext).
  await workIn(page, team);

  await page.goto("/orders");
  await expect(page.getByTestId("team-switcher")).toContainText(name);

  await expect(page.getByTestId("orders-table")).toBeVisible();
  await expect(page.getByTestId("orders-empty")).toBeVisible();

  await page.getByTestId("orders-tab-shipped").click();
  await expect(page.getByTestId("orders-empty")).toContainText("Shipped");
});

// The header and the status tabs above the list, read over this spec's own orders (`showOwnOrders`): one PLACED order
// and one CANCELLED one.
test("Orders: the summary counts each stage and the tabs filter by it", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  await page.goto("/orders");
  await expect(page.getByTestId("orders-table")).toBeVisible();
  await showOwnOrders(page, g);

  // The statistics are shut until asked (the-statistics-are-shut-and-read-when-opened), and the tabs carry no counts
  // (the-status-tabs-carry-no-counts) — so the counts are read off the strip, opened.
  await expect(page.getByTestId("order-summary")).toHaveCount(0);
  await expect(page.getByTestId(/^orders-tab-count-/)).toHaveCount(0);
  await page.getByTestId("order-summary-toggle").click();

  // The summary on the All tab: one card per stage plus the total, each a COUNT of orders ("N tx").
  // The 30-day tiles are gone (owner) — every figure follows the filter bar's date range instead.
  await expect(page.getByTestId("order-summary-total")).toContainText("2 tx");
  await expect(page.getByTestId("order-summary-row-pending")).toContainText("1 tx");
  await expect(page.getByTestId("order-summary-row-cancel")).toContainText("1 tx");
  await expect(page.getByTestId("order-summary-row-shipped")).toContainText("0 tx");

  // The tabs are the owner's stages: a fresh order is PENDING, a cancelled one CANCEL. The tab narrows the TABLE.
  await page.getByTestId("orders-tab-cancel").click();
  await expect(page.getByTestId(`order-row-${cancelledId}`)).toBeVisible();
  // One row, not two: the placed order is genuinely filtered out server-side rather than the tab
  // merely highlighting it.
  await expect(page.getByTestId(/^order-row-/)).toHaveCount(1);
  // …while the SUMMARY follows the tab: it now reads the chosen stage's own figures.
  await expect(page.getByTestId("order-summary")).toHaveAttribute("data-pile", "cancel");
  await expect(page.getByTestId("order-summary-measure-tx")).toContainText("1");

  // A status with nothing of this spec's in it is empty — filtered on the server, not merely highlighted. (That an
  // empty status names itself, unfiltered, is asserted by the empty-state test above.)
  await page.getByTestId("orders-tab-shipped").click();
  await expect(page.getByTestId(/^order-row-/)).toHaveCount(0);
  await expect(page.getByTestId("orders-empty")).toBeVisible();
});

// The filter bar — search, shop and date range — and the ONE property that cannot be unit-tested:
// that the header and the table are narrowed by the same thing.
//
// The backend's own tests prove each filter narrows the query. What only a running app can show is
// that the SCREEN sends the filter to BOTH RPCs — the list and the stat are separate calls, so a page
// that filtered the table and left the counts alone would look entirely correct until you read the
// tabs, which would then be describing orders that are not on screen.
//
// Every count is over this spec's own orders — the list narrowed to its own warehouse first (`showOwnOrders`), since
// root reads every team's. Clear empties that filter too, so the narrowing is put back after each Clear.
test("Orders: the filter bar narrows the table AND the counts together", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  await page.goto("/orders");
  await expect(page.getByTestId("orders-table")).toBeVisible();
  await showOwnOrders(page, g);
  await expect(page.getByTestId(/^order-row-/)).toHaveCount(2);
  // The counts are the statistics' — shut until opened (the-statistics-are-shut-and-read-when-opened).
  await page.getByTestId("order-summary-toggle").click();
  await expect(page.getByTestId("order-summary-total")).toContainText("2 tx");

  // Search for the cancelled order alone. The two customers share a prefix, so "lifecycle" is the
  // only term that separates them — which also makes this a real substring match rather than an
  // equality check that happens to pass.
  await page.getByTestId("orders-search").fill("lifecycle");

  await expect(page.getByTestId(/^order-row-/)).toHaveCount(1);
  await expect(page.getByTestId(`order-row-${cancelledId}`)).toBeVisible();

  // ⚠ The counts moved WITH the table. This is the assertion the whole test exists for: 2 → 1 in the
  // total, and the placed order's pile down to 0, because the search is a filter on the screen rather
  // than on the table alone.
  await expect(page.getByTestId("order-summary-total")).toContainText("1 tx");
  await expect(page.getByTestId("order-summary-row-pending")).toContainText("0 tx");
  await expect(page.getByTestId("order-summary-row-cancel")).toContainText("1 tx");

  // A term nothing matches says so AS A FILTER result, never as "no orders yet" — the second would
  // tell somebody their orders had vanished when they are one Clear away.
  await page.getByTestId("orders-search").fill("nothing matches this at all");
  await expect(page.getByTestId("orders-empty")).toContainText("filters");

  // Clearing puts everything back — both the rows and the counts. Clear empties EVERY filter, the search and the
  // warehouse alike (asserted), so the list is root's whole one again; narrowed back to this spec's own orders, both
  // rows and both counts are there — the search is gone, not merely hidden.
  await page.getByTestId("orders-filters-clear").click();
  await expect(page.getByTestId("orders-search")).toHaveValue("");
  await expect(page).not.toHaveURL(/[?&]warehouse=/);
  await showOwnOrders(page, g);
  await expect(page.getByTestId(`order-row-${cancelledId}`)).toBeVisible();
  await expect(page.getByTestId(/^order-row-/)).toHaveCount(2);
  await expect(page.getByTestId("order-summary-total")).toContainText("2 tx");

  // The date window, driven by the shared Grafana-style picker. Everything here was placed in the last few minutes, so
  // "Last 7 days" keeps both orders — which pins that the range is actually reaching the server. Not "Today": the
  // orders are placed in beforeAll, and a run crossing Jakarta's midnight between that and this step (full run
  // 20261212-232902: placed 23:59:3x, this step at 00:00:1x WIB) rightly finds no order of today.
  await page.getByTestId("orders-date").click();
  await page.getByTestId("orders-date-quick-7").click();
  await expect(page.getByTestId(/^order-row-/)).toHaveCount(2);

  await page.getByTestId("orders-filters-clear").click();
  await showOwnOrders(page, g);

  // And the shop filter, over this spec's own shop — read INSIDE the seat, whose shops it offers: the root team's filter
  // offers the root team's shops, and the root team holds none (root-manages-every-teams-orders-from-the-root-team). The
  // seat's list holds only this spec's orders. Picking the shop keeps both orders (they were placed on it), which proves
  // the id is being sent correctly — a wrong id would empty the table.
  await workIn(page, g.sellerId);
  await page.goto("/orders");
  await expect(page.getByTestId("team-switcher")).toContainText(g.sellerName);
  await expect(page.getByTestId(/^order-row-/)).toHaveCount(2);
  await page.getByTestId("order-summary-toggle").click();
  await openShops(page);
  await page.getByTestId(/^shop-select-option-/).filter({ hasText: g.shopName }).click();
  await expect(page).toHaveURL(/[?&]shop=\d+/);
  await expect(page.getByTestId(/^order-row-/)).toHaveCount(2);
  await expect(page.getByTestId("order-summary-total")).toContainText("2 tx");
});

// Opening an order FROM THE LIST, which is the way anybody actually reaches it — every other detail
// test lands on the page via the create form's redirect or a typed URL, so all of them passed
// through a period where the list's rows did nothing at all when clicked.
test("Orders: clicking a row opens that order's detail", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  await page.goto("/orders");
  await expect(page.getByTestId("orders-table")).toBeVisible();

  // The CREATED cell, deliberately — not the id one. The id text was once the only live target on the
  // row, so a click there would pass with the rest of the row dead. (Not the tracking-number cell
  // either: that one is a copy control, and a click there copies instead of opening.) It is the FIFTH cell since
  // the Tag column sits after Toko (the-order-tags-prototype-is-accepted) — order ref, resi, shop, tags, created.
  await page.getByTestId(/^order-row-/).first().getByRole("cell").nth(4).click();

  await expect(page).toHaveURL(/\/orders\/\d+$/);
  await expect(page.getByTestId("order-detail-page")).toBeVisible();
});
