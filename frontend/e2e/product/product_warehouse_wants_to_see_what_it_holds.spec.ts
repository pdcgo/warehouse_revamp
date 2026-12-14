import { expect, test } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { api } from "../shared/restock_helpers";
import { login, orderGround, placeOrderByApi, switchToWarehouse, type OrderGround } from "../shared/order_ground";

// THE WAREHOUSE'S PRODUCTS — what it holds, any team's, and the stock view of one of them (#144/#158), read by root
// working in a warehouse of the spec's own (root its Owner). Split out of orders.spec.ts (#163). The ground's product
// has a real history here, seeded in `beforeAll` through the contract: the ground's 50 received onto `e2e-seed`, a
// second delivery of 10 counted in with 2 broken and its 8 good split across two shelves (acc-01 5, acc-02 3) at a
// known cost, and one order placed against it.

let g: OrderGround;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  g = await orderGround(page, "WP");

  // Saved lowercase (rack-codes-are-saved-lowercase).
  const shelves: string[] = [];
  for (const code of ["acc-01", "acc-02"]) {
    shelves.push(String((await api(page, "inventory.v1.RackService/RackCreate", { teamId: g.warehouseId, code })).rack.id));
  }
  const account = await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
    teamId: g.sellerId,
    type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
    provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
    name: "E2E accept",
    holderName: "E2E",
    accountNumber: `E2E-ORD-WPA-${g.suffix}`,
    openingBalance: 0,
    openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
  });
  // Rp 100.000 for the 10 plus Rp 20.000 shipping — a cost a fulfilled restock freezes (#155), so the valuation is a
  // real figure rather than "Unknown".
  const delivery = await api(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: g.sellerId,
    warehouseId: g.warehouseId,
    financeAccountId: account.account.id,
    shipmentCost: 20000,
    items: [{ productId: g.productId, productCode: g.code, name: g.productName, count: "10", total: 100000 }],
  });
  await api(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: g.warehouseId,
    requestId: delivery.request.id,
    lines: [
      {
        itemId: delivery.request.items[0].id,
        receivedCount: 10,
        brokenCount: 2,
        brokenNote: "crushed in transit",
        placements: [
          { placementId: shelves[0], quantity: 5 },
          { placementId: shelves[1], quantity: 3 },
        ],
      },
    ],
  });

  // The last order against it.
  await placeOrderByApi(page, g, g.customer, `250815WP${g.suffix}`);
  await page.close();
});

// A WAREHOUSE'S PRODUCTS IS WHAT IT HOLDS (a-warehouses-products-is-what-it-holds). It was #142's list of what the
// warehouse had been ASKED to handle — the restock arrangement, with the seller's catalogue columns read as "—" and the
// owner as "Team #1". Now it is every product with a batch here, any team's, at 0 too: the ground received this product
// into this warehouse, so it is listed, its owner named and its units on hand, searchable. The owner's actions and the
// seller's columns are not a warehouse's.
test("Products: a warehouse's Products lists what it holds, without the seller's columns", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await switchToWarehouse(page, g);
  await page.goto("/products");

  // The product the ground received here is on ITS list, even though a selling team owns it.
  const row = page.getByTestId(`stock-row-${g.code}`);
  await expect(row).toBeVisible();
  await expect(row).toContainText(g.productName);
  await expect(page.getByTestId(`stock-owner-${g.code}`)).not.toBeEmpty();
  await expect(page.getByTestId(`stock-owner-${g.code}`)).not.toContainText("Team #");
  await expect(page.getByTestId(`stock-onhand-${g.code}`)).toHaveText(/^\d+$/);

  // The OWNER's actions are not offered — a warehouse handles these products, it does not own them — and the seller's
  // columns (Cross markup, Lock, the cost range, the catalogue's figures) are not on its view.
  await expect(page.getByTestId(`edit-${g.code}`)).toHaveCount(0);
  await expect(page.getByTestId(`archive-${g.code}`)).toHaveCount(0);
  await expect(page.getByTestId("open-create-product")).toHaveCount(0);
  await expect(page.getByTestId("products-table")).toHaveCount(0);
  await expect(page.getByTestId(`cross-${g.code}`)).toHaveCount(0);
  await expect(page.getByTestId(`lock-${g.code}`)).toHaveCount(0);

  // It searches, on the server.
  await page.getByTestId("inventory-search").fill(g.sku);
  await expect(row).toBeVisible();
});

// #144/#158 — the WAREHOUSE's view of a product: the stock, not the catalogue entry it does not own.
test("Warehouse product: the stock view shows placement, valuation and history (#158)", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await switchToWarehouse(page, g);

  // Reached by clicking the product in the warehouse's own Products — what it holds (a-warehouses-products-is-what-it-holds)
  // — which must NOT open the selling team's catalogue page.
  await page.goto("/products");
  await page.getByTestId(`stock-row-${g.code}`).getByText(g.productName).click();

  await expect(page.getByTestId("warehouse-product-page")).toBeVisible();

  // A — the product, B — whose catalogue it is (a warehouse holds other teams' products).
  await expect(page.getByTestId("warehouse-product-owner")).toBeVisible();

  // C — the warehouse holds some, and the cost is known because a fulfilled restock recorded it (#155), so the
  // valuation is a real figure rather than "Unknown" — not asserted as an exact number: what the page shows is read,
  // not the arithmetic of the ground.
  // THE ACTION GROUP (#198/#209) — Move and Adjust only. There is deliberately NO Receive here: stock
  // enters through restock acceptance (which freezes a cost layer), never a manual receive on the
  // product page.
  await expect(page.getByTestId("wp-action-receive")).toHaveCount(0);
  await expect(page.getByTestId("wp-action-move")).toBeVisible();
  await expect(page.getByTestId("wp-action-adjust")).toBeVisible();

  // It really opens the shared dialog, not a lookalike.
  await page.getByTestId("wp-action-move").click();
  await expect(page.getByTestId("move-quantity")).toBeVisible();
  await page.keyboard.press("Escape");

  // Info is the tab that opens (#198), and it carries the stock facts.
  await expect(page.getByTestId("warehouse-product-onhand")).not.toHaveText("0");

  // F — never counted, because nothing has adjusted it. This is the assertion the server-side kind
  // filter earns: without it, page one of the ledger would decide the answer.
  await expect(page.getByTestId("warehouse-product-last-opname")).toHaveText("Never counted");

  // Prices — its cost layers, the delivery's cost known because a fulfilled restock froze it (#155/#209), so the
  // layers table and the total valuation are real figures rather than "Unknown".
  await page.getByTestId("wp-tab-prices").click();
  await expect(page.getByTestId("wp-prices-table")).not.toContainText("Unknown");
  await expect(page.getByTestId("warehouse-product-valuation")).not.toHaveText("Unknown");

  // Placements — both shelves the delivery was split across, by the codes as saved (rack-codes-are-saved-lowercase).
  await page.getByTestId("wp-tab-placement").click();
  await expect(page.getByTestId("wp-placement-table")).toContainText("acc-01");
  await expect(page.getByTestId("wp-placement-table")).toContainText("acc-02");

  // Tab 4 — the receives that put it there.
  await page.getByTestId("wp-tab-history").click();
  await expect(page.getByTestId("wp-history-table")).toContainText("Received");

  // Tab 5 — nothing has been MOVED between shelves, so it holds only the put-aways that placed it (#158: Placement
  // History lists the receipts onto a rack beside the moves).
  await page.getByTestId("wp-tab-placement-history").click();
  await expect(page.getByTestId("wp-placement-history-table")).toContainText("Received");
  await expect(page.getByTestId("wp-placement-history-table")).not.toContainText("Moved");
  await expect(page.getByTestId("wp-placement-history-empty")).toHaveCount(0);

  // E/G (#159) — the last order and the last delivery, answerable only because the list RPCs can now
  // be narrowed to one product. Back to Info, which is where they sit (#198).
  await page.getByTestId("wp-tab-info").click();
  await expect(page.getByTestId("warehouse-product-last-order")).not.toHaveText("None");
  await expect(page.getByTestId("warehouse-product-last-restock")).not.toHaveText("None");

  // Tab 1 (#160) — a BATCH IS A DELIVERY. Two restocks were counted in here — the ground's 50 and the delivery's 8
  // of 10 with 2 written off — so the product has exactly two batches, and the second remembers both numbers.
  await page.getByTestId("wp-tab-batches").click();
  const batches = page.getByTestId("wp-batches-table");
  await expect(batches).toBeVisible();
  await expect(batches.locator("tbody tr")).toHaveCount(2);
  await expect(batches).toContainText("8");
  await expect(batches).toContainText("2");
});
