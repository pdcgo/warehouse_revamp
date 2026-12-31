import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { api } from "./restock_helpers";
import { openShops, pickTeam } from "./pickers";

// THE GROUND AND THE STEPS OF THE SPECS SPLIT OUT OF inventory/orders.spec.ts (backlog #163,
// a-spec-reads-as-its-report-and-orders-spec-is-split). That file was one serial chain of 29 tests, each building on
// the one before, run in a batch of its own; each spec made of it now seeds this ground in its own `beforeAll`, so it
// runs alone on a fresh database and never reads another spec's orders. Not a spec file — it holds no test — so
// Playwright never runs it.
//
// ROOT places every order FROM THE ROOT TEAM for a selling team of the spec's own
// (root-manages-every-teams-orders-from-the-root-team): New Order asks which selling team first, and the spec's seat is
// picked in the form's Tim penjual picker (`openOrderForm`). Every order ships from the spec's own warehouse, so a count
// read over that warehouse (`showOwnOrders`) holds this spec's orders and no other's — root reads every team's.

export type OrderGround = {
  tag: string;
  suffix: string;
  whCode: string;
  whName: string;
  warehouseId: string;
  sellerCode: string;
  sellerName: string;
  sellerId: string;
  shopCode: string;
  shopName: string;
  shopId: string;
  category: string;
  sku: string;
  /** What the product is STORED as — its team's code in front of the part typed (the-field-is-product-code-composed-on-write). */
  code: string;
  productName: string;
  productId: string;
  /** The seed shelf — `e2e-seed`, the one rack the 50 units stand on. */
  rackId: string;
  customer: string;
};

export async function login(page: Page, username: string, password: string) {
  await signIn(page, username, password);
}

// The tab's active team (per tab, in sessionStorage) — the app reads it on the next page load.
export async function workIn(page: Page, teamId: string) {
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamId);
}

/**
 * A WAREHOUSE and a SELLING TEAM of the spec's own (root the Owner of both), a category, a Shopee shop and one product
 * of the seat, and 50 units of it on the warehouse's `e2e-seed` rack — come in the way stock really does, a restock
 * raised by the product's OWN team and accepted onto a rack (a-restock-carries-only-the-teams-own-products,
 * there-is-no-unplaced-pile), at Rp 0 a unit, so every money figure stays the Rp 0 these specs assert. The warehouse
 * charges 2.5% with a Rp 1.500 floor (a-warehouse-with-no-rate-takes-no-orders) and is the seat's return warehouse
 * (create-refuses-a-team-with-no-return-warehouse). `tag` (two capitals) keeps each spec's codes apart from every
 * other's — each code is O + tag + its kind + six digits, ten characters, the team code's limit. Seeded by root (the
 * page signed in as root), through the real contract.
 */
export async function orderGround(page: Page, tag: string): Promise<OrderGround> {
  const suffix = Date.now().toString().slice(-6);
  const g: OrderGround = {
    tag,
    suffix,
    whCode: `O${tag}W${suffix}`,
    whName: `E2E Order Warehouse ${tag} ${suffix}`,
    warehouseId: "",
    sellerCode: `O${tag}S${suffix}`,
    sellerName: `E2E Order Seat ${tag} ${suffix}`,
    sellerId: "",
    shopCode: `O${tag}H${suffix}`,
    shopName: `E2E Order Shop ${tag} ${suffix}`,
    shopId: "",
    category: `E2E OrdCat ${tag} ${suffix}`,
    sku: `OP${tag}${suffix}`,
    code: "",
    productName: `E2E Order Product ${tag} ${suffix}`,
    productId: "",
    rackId: "",
    customer: `E2E Customer ${tag} ${suffix}`,
  };

  const team = async (name: string, teamCode: string, type: string) =>
    String((await api(page, "team.v1.TeamService/TeamCreate", { type, name, teamCode, ownerUserId: ROOT_USER_ID })).team.id);

  g.warehouseId = await team(g.whName, g.whCode, "TEAM_TYPE_WAREHOUSE");
  g.sellerId = await team(g.sellerName, g.sellerCode, "TEAM_TYPE_SELLING");

  const category = await api(page, "category.v1.CategoryService/CategoryCreate", { name: g.category });
  g.shopId = String(
    (
      await api(page, "selling.v1.ShopService/ShopCreate", {
        teamId: g.sellerId,
        name: g.shopName,
        shopCode: g.shopCode,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  const product = (
    await api(page, "product.v1.ProductService/ProductCreate", {
      teamId: g.sellerId,
      productCodePart: g.sku,
      name: g.productName,
      categoryId: category.category.id,
    })
  ).product;
  g.productId = String(product.id);
  g.code = String(product.productCode);

  g.rackId = String(
    (await api(page, "inventory.v1.RackService/RackCreate", { teamId: g.warehouseId, code: "e2e-seed", name: "E2E seed" }))
      .rack.id,
  );

  // Every restock names the account that paid (a-restock-must-name-the-account-that-paid) — any active account of the
  // team pays (any-active-account-pays).
  const account = await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
    teamId: g.sellerId,
    type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
    provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
    name: `E2E restock ${tag} ${suffix}`,
    holderName: "E2E",
    accountNumber: `E2E-ORD-${tag}-${suffix}`,
    openingBalance: 0,
    openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
  });

  const restock = await api(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: g.sellerId,
    warehouseId: g.warehouseId,
    financeAccountId: account.account.id,
    items: [{ productId: g.productId, productCode: g.code, name: g.productName, count: "50", total: "0" }],
  });
  await api(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: g.warehouseId,
    requestId: restock.request.id,
    lines: [
      {
        itemId: restock.request.items[0].id,
        receivedCount: "50",
        placements: [{ placementId: g.rackId, quantity: "50" }],
      },
    ],
  });

  // THE WAREHOUSE'S FEE — a percent with a FLOOR, so on goods at Rp 0 the fee is exactly the floor: Rp 1.500.
  await api(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: g.warehouseId, feePercent: 2.5, minFee: 1500 });
  // THE RETURN WAREHOUSE — the seat returns to the warehouse that ships its orders.
  await api(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
    teamId: g.sellerId,
    warehouseId: g.warehouseId,
  });

  return g;
}

/** One order placed through the contract (not the form): one unit, on the ground's shop, from its warehouse. */
export async function placeOrderByApi(page: Page, g: OrderGround, customer: string, ref: string): Promise<string> {
  const placed = await api(page, "selling.v1.OrderService/OrderCreate", {
    idempotencyKey: `e2e-ord-${ref}`,
    shipmentChannelId: "1",
    teamId: g.sellerId,
    shopId: g.shopId,
    warehouseId: g.warehouseId,
    customerName: customer,
    platformTotal: 25000,
    platformCreatedAtUnix: Math.floor(Date.now() / 1000),
    orderExternalRefId: ref,
    items: [{ productId: g.productId, productCode: g.code, name: g.productName, quantity: 1 }],
  });

  return String(placed.order.id);
}

/** A PENDING order called off through the contract — the stock comes back when OrderCancelled reaches inventory. */
export async function cancelOrderByApi(page: Page, g: OrderGround, orderId: string) {
  await api(page, "selling.v1.OrderService/OrderCancel", { teamId: g.sellerId, orderId });
}

// The one region chain the e2e DB is seeded with (e2e/fixtures/regions.csv) — five rows, enough to
// prove the cascade and the snapshot without loading the whole country.
export const PROVINSI = "11";
export const KABUPATEN = "11.01";
export const KECAMATAN = "11.01.01";
export const DESA = "11.01.01.2001"; // Keude Bakongan, kode pos 23773
export const DESA_NAME = "Keude Bakongan";
export const KODE_POS = "23773";
export const STREET = "Jl. E2E No. 1";

// Drives one rung of the AddressPicker cascade (#118). Each level is a Chakra Combobox: the testid is
// on the root, so the input is reached through it (same convention as ProductSelect). Clicking the
// input opens the list (openOnClick), then the option is picked by its code.
//
// No explicit waiting between rungs: a level is DISABLED until the one above resolves, so Playwright's
// actionability check on the input is what sequences the four calls.
async function pickRegion(page: Page, level: string, code: string) {
  await page.getByTestId(level).locator("input").click();
  await page.getByTestId(`${level}-option-${code}`).click();
}

// Fills the whole address: the four cascading levels, then the street. The kode pos is NOT typed — the
// desa fills it in, which the caller asserts.
export async function fillAddress(page: Page) {
  await pickRegion(page, "address-provinsi", PROVINSI);
  await pickRegion(page, "address-kabupaten", KABUPATEN);
  await pickRegion(page, "address-kecamatan", KECAMATAN);
  await pickRegion(page, "address-desa", DESA);
  await page.getByTestId("address-line").fill(STREET);
}

// Ticks one product in the ProductPicker dialog, the same way the restock spec does.
//
// ⚠ The row is matched on the SKU it DISPLAYS, never as "the only row": the search is debounced, so
// for a moment after typing the list still holds the previous product's row, which satisfies "exactly
// one row" just as well and un-ticks what was ticked a moment ago.
export async function tickProduct(page: Page, productCode: string) {
  await page.getByTestId("product-picker-search").fill(productCode);

  const row = page
    .getByTestId("product-picker-list")
    .locator('[data-testid^="product-picker-option-"]')
    .filter({ hasText: productCode });
  await expect(row).toHaveCount(1);

  // The click goes to the CONTROL, never the row's centre. In the table layout the centre lands on the
  // product's name — a cell, not a label — and in the list layout a label click there is not what
  // Chakra's hidden input listens to. The control is the one target that works in both.
  await row.locator('[data-part="control"]').click();
}

// THE MARKETPLACE'S ORDER DATE — required to place (platform-created-at-is-required-at-finalize). Picked off the
// calendar: the trigger opens it, today's cell sets the day at 00:00, Escape closes it.
export async function pickOrderDate(page: Page) {
  await page.getByTestId("order-create-order-date").click();
  // Jakarta's day, never the browser's: the e2e PC's browser runs on UTC, a day behind from 00:00 to 07:00 WIB,
  // and the order form's calendar opens on Jakarta's day (todayWibDateInput).
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  await page
    .getByTestId("order-create-order-date-content")
    .locator(`[data-part="table-cell-trigger"][data-value="${today}"]`)
    .click();
  await page.keyboard.press("Escape");
}

// The courier — every order names one (no-order-without-a-courier): the server refuses an order without it. JNE is
// seeded by shipment_service's first migration in every database.
export async function pickCourier(page: Page, code = "jne") {
  await page.getByTestId("shipment-channel-select").getByRole("combobox").click();
  await page.getByTestId(`shipment-channel-option-${code}`).click();
}

// Adds products to the order through the picker dialog (#165's pattern, now the order form's too).
export async function addProducts(page: Page, skus: string[]) {
  await page.getByTestId("order-create-add-line").click();

  for (const productCode of skus) {
    await tickProduct(page, productCode);
  }

  await page.getByTestId("product-picker-confirm").click();
}

// THE ORDER FORM, opened from the ROOT team (root's own): New Order asks which selling team first
// (root-manages-every-teams-orders-from-the-root-team) — the ground's seat is picked, the pick lands in the address,
// and the form is drawn for it.
export async function pickSeller(page: Page, g: OrderGround) {
  await expect(page.getByTestId("order-create-pick-team")).toBeVisible();
  await pickTeam(page, page.getByTestId("order-create-team-picker"), g.sellerCode);
  await expect(page).toHaveURL(new RegExp(`/orders/new\\?(.*&)?team=${g.sellerId}(&|$)`));
  await expect(page.getByTestId("order-create-page")).toBeVisible();
}

export async function openOrderForm(page: Page, g: OrderGround) {
  await page.goto("/orders/new");
  await pickSeller(page, g);
}

// Fills the smallest placeable order on the form (the ground's shop + product), the marketplace ref last, and stops
// short of Create. Returns the shop's id, read off the option picked — the duplicate-ref test pushes a draft into it.
export async function fillOrderForm(page: Page, g: OrderGround, customer: string, ref: string): Promise<string> {
  await openOrderForm(page, g);
  await page.getByTestId("order-create-customer-name").fill(customer);
  await openShops(page);
  const shopOption = page.getByRole("option").filter({ hasText: g.shopName });
  const shopId = ((await shopOption.getAttribute("data-testid")) ?? "").replace("shop-select-option-", "");
  // Retried until the field names the picked shop: under load the option's click was taken while the list stayed open
  // and the box stayed at *Select a shop*, so Create Order never enabled (full run 20261210-175503 on the PC, 6 workers:
  // w2-b1 order_metric_root_team and w5-b4 order_root_team_wants_to_move_a_shipped_order — both passed alone).
  const shopField = page.getByTestId("shop-select");
  await expect(async () => {
    if ((await shopField.inputValue()) === g.shopName) return;
    if (!(await shopOption.isVisible())) await shopField.click({ timeout: 2_000 });
    await shopOption.click({ timeout: 2_000 });
    await expect(shopField).toHaveValue(g.shopName, { timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  // Which warehouse ships it (#72) — required, so the form cannot submit without it. Chosen BEFORE
  // the products so the picker can show what that warehouse holds on each row.
  await pickTeam(page, page.getByTestId("order-warehouse"), g.whCode);
  await addProducts(page, [g.sku]);
  await page.getByTestId("order-line-qty-0").fill("1");
  await pickOrderDate(page);
  // What the buyer paid on the storefront — required to place (platform-total-is-required-at-finalize).
  await page.getByTestId("order-marketplace-total").fill("25000");
  // The marketplace ref — required to place (an-order-ref-is-required-by-the-rpc).
  await page.getByTestId("order-external-ref-id").fill(ref);
  // The ready line over Create (#384, a-save-button-says-what-it-waits-for): with only the courier left it names the
  // courier and nothing else (no +N), and Create is held — the state a person met with no word by the button (the
  // tester's 12-11 watch, the Shop then). Every other part the form needs is filled by now, from the real server.
  await expect(page.getByTestId("order-create-missing-courier")).toBeVisible();
  await expect(page.getByTestId("order-create-missing-more")).toHaveCount(0);
  await expect(page.getByTestId("order-create-save")).toBeDisabled();
  await pickCourier(page);
  // No price: a line is valued at the warehouse HPP, which this fixture's product has none of.
  await expect(page.getByTestId("order-create-save")).toBeEnabled();
  // …and once nothing is missing it says so beside the enabled button — never a missing name, never silence.
  await expect(page.getByTestId("order-create-ready")).toBeVisible();
  await expect(page.getByTestId("order-create-missing")).toHaveCount(0);

  return shopId;
}

// Places one order through the form (the ground's shop + product) and lands on its detail page; returns its id.
// Deliberately fills NO address: it is optional (#118), so this also proves the form submits and the detail page
// renders without one. One ref per order, so the duplicate warning never stands between two orders a spec places.
export async function placeOrderViaForm(page: Page, g: OrderGround, customer: string): Promise<string> {
  await fillOrderForm(page, g, customer, `E2E-${Date.now()}`);
  await page.getByTestId("order-create-save").click();
  await expect(page.getByTestId("order-detail-page")).toBeVisible();
  await expect(page).toHaveURL(/\/orders\/\d+$/);

  return /\/orders\/(\d+)$/.exec(page.url())![1]!;
}

// Places one order through the form WITH ITS LABEL — the tracking number typed and the courier's slip attached
// (`resi-jne.pdf`, uploaded to document_service the moment it is picked) — and returns its id. The file is a PDF header
// and nothing else, so shipment's ReceiptCheck reads it UNREADABLE (a notice, never a refusal), the number left as typed.
export async function placeOrderWithLabel(
  page: Page,
  g: OrderGround,
  customer: string,
  ref: string,
  tracking: string,
): Promise<string> {
  await fillOrderForm(page, g, customer, ref);
  await page.getByTestId("order-receipt-code").fill(tracking);
  // The form's resi is a drop field since hfrada's #551 merge (ShippingReceiptCard: ReceiptDropField `order-create-receipt`,
  // its hidden input `-input`, the attached file's name `-name`).
  await page
    .getByTestId("order-create-receipt-input")
    .setInputFiles({ name: "resi-jne.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 e2e receipt") });
  await expect(page.getByTestId("order-create-receipt-name")).toContainText("resi-jne.pdf");
  await expect(page.getByTestId("order-create-scan-notice")).toHaveAttribute("data-result", "unreadable");
  await expect(page.getByTestId("order-receipt-code")).toHaveValue(tracking);

  await page.getByTestId("order-create-save").click();
  await expect(page.getByTestId("order-detail-page")).toBeVisible();
  await expect(page).toHaveURL(/\/orders\/\d+$/);

  return /\/orders\/(\d+)$/.exec(page.url())![1]!;
}

// THIS SPEC'S ORDERS AND NO OTHER'S — the list narrowed by its own Warehouse filter to the ground's building: every
// order the spec places ships from there, and no other spec's order does. Root reads every team's orders, so without
// it a count here would also count whatever another spec placed.
export async function showOwnOrders(page: Page, g: OrderGround) {
  const filter = page.getByTestId("orders-warehouse-filter");
  await pickTeam(page, filter, g.whCode);
  await expect(filter.getByTestId("team-select-selected")).toContainText(g.whName);
  await expect(page).toHaveURL(/[?&]warehouse=\d+/);
}

// How many units stand on the ground's seed rack — the one shelf its 50 were put on. Read the way the app reads a rack
// (RackList with its stock totals), so a cancel's stock coming back is asserted on the shelf itself.
export async function seedRackStock(page: Page, g: OrderGround): Promise<number> {
  const slice = (res: { items?: Record<string, { mapData?: Record<string, unknown> }>[] }, name: string) =>
    Object.values(res.items?.find((it) => it[name])?.[name]?.mapData ?? {}) as Record<string, string>[];

  const racks = await api(page, "inventory.v1.RackService/RackList", {
    teamId: g.warehouseId,
    filter: { q: "e2e-seed" },
    dataRequest: ["RACK_LIST_DATA_TYPE_RACK", "RACK_LIST_DATA_TYPE_STOCK"],
    page: { page: 1, limit: 5 },
  });
  const rack = slice(racks, "rack").find((r) => r.code === "e2e-seed")!;
  const stock = slice(racks, "stock").find((r) => r.rackId === rack.id);

  return Number(stock?.stockCount ?? 0);
}

// Switches the app to the ground's WAREHOUSE — the crew's seat (#151). The pick screens are scoped to the warehouse,
// not to the selling team, so nothing about them can be exercised from the seat that placed the order.
export async function switchToWarehouse(page: Page, g: OrderGround) {
  await page.getByTestId("team-switcher").click();
  // The window opens on My teams with the cursor in its search (the-workspace-is-a-window-in-the-middle) — root owns
  // this team, so it is there.
  await page.getByTestId("team-search").fill(g.whName);
  await page.getByTestId(/^team-option-/).first().click();
  await expect(page.getByTestId("team-switcher")).toContainText(g.whName);
}

// MARK PACKED IS THE SCAN'S (the-item-scans-live-on-the-page): on a Pengambilan (processed) order's pick page every product
// card is counted exact by the scanner — heard from the whole window, no field (a-product-is-fulfilled-by-scan-or-by-hand):
// the product's code typed in a burst, then Enter, once per unit — and only then is the order's box tickable and Mark
// Packed presses (checked-orders-are-marked-picked). Every order these specs place is one line of the ground's product.
export async function pickByScan(page: Page, g: OrderGround, orderId: string) {
  await expect(page.getByTestId("pick-order-page")).toBeVisible();
  // The walk is drawn for a Pengambilan (processed) order: the progress a writer's scan fills.
  await expect(page.getByTestId("pick-progress")).toBeVisible();
  // No plain advance button for it (once Mark Picked, now Mark Packed — #183): the marks stay off until the order's
  // box is ticked, and the box until every unit is counted.
  // pick-is-one-act (hfrada 61b116a7): the pick's foot has two marks — *Picked* (pick-order-set-picked, to Pengemasan)
  // first and solid, *Packed* (pick-order-set-packed, to Selesai dikemas) under it. The walk goes on to the handover, so it
  // marks the order Packed in one go (the server takes *Picked*, to Pengemasan, too since #575 — the pick spec's regression).
  // Each button says its act and counts in a circle (a-button-says-its-act-and-counts-in-a-circle, #489): *Packed*'s
  // circle is `pick-order-set-packed-count` (`pick-order-set-count` is the first button's), none while nothing is ticked.
  const setPacked = page.getByTestId("pick-order-set-packed");
  await expect(page.getByTestId("pick-order-set-picked")).toHaveText("Picked");
  await expect(setPacked).toHaveText("Packed");
  await expect(page.getByTestId("pick-order-set-packed-count")).toHaveCount(0);
  await expect(setPacked).toBeDisabled();
  const box = page.getByTestId(`pick-order-check-${orderId}`);
  await expect(box.locator("input")).toBeDisabled();

  const lines = page.locator("[data-testid^='pick-scan-line-']");
  await expect(lines.first()).toBeVisible();
  for (let i = 0; i < (await lines.count()); i += 1) {
    const line = lines.nth(i);
    const productId = ((await line.getAttribute("data-testid")) ?? "").replace("pick-scan-line-", "");
    const quantity = Number(await page.getByTestId(`pick-line-${productId}`).getAttribute("data-total"));
    // a-pick-card-shows-asked-and-scanned: the count is two figures, *Asked* and *Scanned* — read from the line's
    // data-need / data-have (was the text `n / quantity`).
    await expect(line).toHaveAttribute("data-need", String(quantity));

    for (let n = 1; n <= quantity; n += 1) {
      // A scan is a burst under 100 ms a key: a slow machine can break one, so a unit the count did not take is
      // scanned again (one past the need is refused and counts nothing).
      await expect(async () => {
        if ((await line.getAttribute("data-have")) === String(n)) return;
        await page.keyboard.type(g.code);
        await page.keyboard.press("Enter");
        await expect(line).toHaveAttribute("data-have", String(n), { timeout: 2_000 });
      }).toPass({ timeout: 20_000 });
    }
    await expect(line).toHaveAttribute("data-exact", "true");
  }
  await expect(page.getByTestId("pick-scan-complete")).toBeVisible();

  // #183: the ORDER's pick marks it Packed (pick-order-set-packed, the ticked orders — *Selesai dikemas*, #239).
  await expect(box.locator("input")).toBeEnabled();
  await box.locator('[data-part="control"]').click();
  await expect(setPacked).toContainText("Packed");
  await expect(page.getByTestId("pick-order-set-packed-count")).toHaveText("1");
  await setPacked.click();
  // Moved: the re-read lists it on, out of the walk — it is no longer Pengambilan. Marked from this very pick, its line
  // says its new status alone, *Packed*, with no box and no *left out* line (PickSourceList's `marked` — hfrada 61b116a7,
  // checked-orders-are-marked-picked 🔄 2026-12-30; was: `pick-order-left-out-<id>` under its status).
  await expect(page.getByTestId(`pick-order-row-${orderId}`).getByTestId("order-status-5")).toHaveText("Packed");
  await expect(box).toHaveCount(0);
  await expect(page.getByTestId(`pick-order-left-out-${orderId}`)).toHaveCount(0);
}

// EVERY MOVE ON THE WAREHOUSE LIST CONFIRMS FIRST (warehouse_order_list_decision.md
// a-move-confirms-first-and-a-bulk-one-lists-its-orders): a row's move opens the alertdialog titled with the act
// (*Move forward to Picking*, *Move forward to Handed over* — ubah-status-is-boxes-with-their-counts' words), and only its
// yes — the act's own words — moves the order.
export async function yesToTheMove(page: Page, act: string) {
  const ask = page.getByRole("alertdialog", { name: act });
  await expect(ask).toBeVisible();
  await expect(ask.getByTestId("confirm-action")).toHaveText(act);
  await ask.getByTestId("confirm-action").click();
  await expect(ask).toBeHidden();
}

// A ROW'S MOVE FROM ITS ⋯ (a-rows-acts-are-all-in-its-menu-by-status, hfrada 61b116a7): a row has no button of its own at
// any width — every act its status has is in the row's ⋯ (`pick-queue-actions-<id>` → `pick-queue-move-<id>-<to>`), in
// Ubah status's words, so these walks go through it.
async function moveFromTheRowMenu(page: Page, orderId: string, to: "confirm" | "handover", act: string) {
  await page.getByTestId(`pick-queue-actions-${orderId}`).click();
  const item = page.getByTestId(`pick-queue-move-${orderId}-${to}`);
  await expect(item).toHaveText(act);
  await item.click();
  await yesToTheMove(page, act);
}

// CONFIRM FROM THE LIST: on Perlu konfirmasi the row's ⋯ › Move forward to Picking, its confirm's yes — one
// OrderStatusChange — moves the order to Pengambilan (`processed`) and the row leaves the tab.
async function confirmFromTheRow(page: Page, orderId: string) {
  await page.goto("/warehouse-orders");
  await expect(page.getByTestId("pick-tab-toConfirm")).toHaveAttribute("aria-selected", "true");
  const row = page.getByTestId(`pick-queue-row-${orderId}`);
  await expect(row).toBeVisible();

  await moveFromTheRowMenu(page, orderId, "confirm", "Move forward to Picking");
  await expect(row).toHaveCount(0);
}

// THE HANDOVER FROM THE LIST on Selesai dikemas — the row's ⋯ › Move forward to Handed over, then its confirm's yes,
// moves it to Sudah diserahkan, the end of the warehouse's work: there its row's ⋯ has no move left, only Cari Paket
// among what changes nothing (a-rows-acts-are-all-in-its-menu-by-status — was: no step button on the row).
async function handOverFromTheRow(page: Page, orderId: string) {
  await page.goto("/warehouse-orders?step=packed");
  await expect(page.getByTestId("pick-tab-packed")).toHaveAttribute("aria-selected", "true");
  const row = page.getByTestId(`pick-queue-row-${orderId}`);
  await expect(row).toBeVisible();

  await moveFromTheRowMenu(page, orderId, "handover", "Move forward to Handed over");
  await expect(row).toHaveCount(0);

  await page.getByTestId("pick-tab-handover").click();
  await expect(page.getByTestId("pick-tab-handover")).toHaveAttribute("aria-selected", "true");
  await expect(row).toBeVisible();
  await page.getByTestId(`pick-queue-actions-${orderId}`).click();
  await expect(page.getByTestId(`pick-queue-find-${orderId}`)).toBeVisible();
  await expect(page.locator(`[data-testid^="pick-queue-move-${orderId}-"]`)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId(`pick-queue-find-${orderId}`)).toBeHidden();
}

// The warehouse walks an order to the courier — its three moves where they live now (the-old-warehouse-list-is-retired):
// Move forward to Picking in the row's ⋯, Mark Packed on the order's pick page (/warehouse-orders/:id) after the item
// scan, Move forward to Handed over in the row's ⋯. The page must already work in the ground's warehouse
// (`switchToWarehouse`).
export async function walkToHandover(page: Page, g: OrderGround, orderId: string) {
  await confirmFromTheRow(page, orderId);
  await page.goto(`/warehouse-orders/${orderId}`);
  await pickByScan(page, g, orderId);
  await handOverFromTheRow(page, orderId);
}

// Since #260 / #262 (docs/technical/frontend/order_list_decision.md#jadikan-dikirim-and-selesaikan-order-confirm-first)
// every plain selling move — Mark as Shipped, Complete Order, Mark as Problem, Resolve Dispute — asks first too, in the
// main tone: pressMove presses the button and answers the confirm's yes.
export async function pressMove(page: Page, testId: string, title: string) {
  await page.getByTestId(testId).click();
  const confirm = page.getByRole("alertdialog", { name: title });
  await expect(confirm).toBeVisible();
  await confirm.getByTestId("confirm-action").click();
  await expect(confirm).toBeHidden();
}

// An order placed through the form, walked by the warehouse to the courier, and marked Shipped by customer service from
// the root team — its detail page left open. Signs root in itself.
export async function toShipped(page: Page, g: OrderGround, customer: string): Promise<string> {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  const orderId = await placeOrderViaForm(page, g, customer);

  // The warehouse walks it to the courier.
  await switchToWarehouse(page, g);
  // Confirm, then Mark Packed by the item scan (the-item-scans-live-on-the-page), then the handover.
  await walkToHandover(page, g, orderId);

  // Customer service sees it moving on the platform.
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await page.goto(`/orders/${orderId}`);
  await pressMove(page, "order-action-ship", "Mark as Shipped");
  await expect(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "shipped");

  return orderId;
}
