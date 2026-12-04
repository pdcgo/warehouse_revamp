import { expect, test } from "@playwright/test";
import type { Locator, Page, Response } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { asRoot, signInAs } from "../shared/metric_ground";
import { SUFFIX } from "../shared/restock_helpers";
import { listLanded, openShops, pickTeam } from "../shared/pickers";
import { entriesOfType } from "../shared/settlement_import_helpers";

// ROOT MANAGES EVERY TEAM'S ORDERS FROM THE ROOT TEAM — end to end, on the real server and Postgres (backlog #180).
//
// The rule (docs/business/order/context_decision.md, root-manages-every-teams-orders-from-the-root-team, with its
// ✅ Built paragraph):
//   - from the ROOT team, Root and the Administrator manage any selling team's orders the way that team does, without
//     switching into it: on the Pesanan list (each row's actions) and on the order page, every selling-side action —
//     Batalkan, the seller's status moves (Kirim, …), a note, a tag — acts on the order's own selling team;
//   - every such write is an override, stamped and badged *by Root team*;
//   - the warehouse's side of an order (pick, pack, accept a return) is not a selling action and is not offered there;
//   - New Order first asks which selling team (`order-create-team-picker`, selling teams only, `?team=` in the address,
//     the form hidden until picked and started again on another team), and the order is placed for that team;
//   - Import first asks which selling team (`orders-import-team-picker`); another team goes back to the storefront.
//   - #186 (🔄 on the same decision): the order page's Settlement section reads and posts as the ORDER's selling team
//     (a settled order shows its ledger, never *Not settled yet*), each post an override badged *by Root team*; and on
//     New Order the duplicate Order ID warning's link to the caller's own draft carries the picked team (`&team=`), so
//     it opens that team's form seeded from the draft.
// The pickers' WORDING is not settled (awaiting the owner) — every check reads test ids, never the pickers' words.
//
// The ground, all this spec's own (root seeds it through the API): a warehouse W (root its owner), two selling teams K
// and L owned by a warehouse hand — so Root and the Administrator hold NO role in either, and each of their writes there
// is an override — each with a Shopee shop, a product stocked on W's rack and W as its return warehouse; an
// Administrator of the root team. Each test has its own orders, placed by root as K.

const RPC = "selling.v1.OrderService";
const PASSWORD = "e2e-root-manage-1";
const ROOT_TEAM = "1";
const OWNER = `e2eymown${SUFFIX}`;
const ADMIN = `e2eymadm${SUFFIX}`;
const ADMIN_NAME = `Admin RootMgr ${SUFFIX}`;

const CODE = { k: `YMK${SUFFIX}`, l: `YML${SUFFIX}`, w: `YMW${SUFFIX}` };
const TEAM_NAME = { k: `E2E RootMgr Seller K ${SUFFIX}`, l: `E2E RootMgr Seller L ${SUFFIX}`, w: `E2E RootMgr WH ${SUFFIX}` };
const SHOP_NAME = { k: `E2E RootMgr Shop K ${SUFFIX}`, l: `E2E RootMgr Shop L ${SUFFIX}` };

// The seeded orders, by the test that reads them.
const ORDER_KEYS = ["row", "ret", "page", "adm", "stl"] as const;
const refOf = (key: string) => `YM${SUFFIX}${key.toUpperCase()}`;

// `part` is the code as typed — the stored `productCode` carries the team's code in front of it.
type Product = { id: string; productCode: string; part: string };
type TimelineLog = { note?: string; status?: string; actorId?: string; isOverride?: boolean };
type OrderRead = { teamId: string; status: string; tags?: { id: string; name: string }[]; timelineLogs?: TimelineLog[] };

const ground = {
  warehouse: "",
  k: "",
  l: "",
  admin: "",
  shopK: "",
  product: { k: { id: "", productCode: "", part: "" } as Product, l: { id: "", productCode: "", part: "" } as Product },
  o: {} as Record<string, string>,
};

// The order as its SELLING team reads it — every write below must have landed there.
async function orderAsSeller(orderId: string): Promise<OrderRead> {
  return (await asRoot<{ order: OrderRead }>(`${RPC}/OrderDetail`, { teamId: ground.k, orderId })).order;
}

// Root, signed in, working in the ROOT team (team 1) — the active team is per tab, in sessionStorage.
async function rootInRootTeam(page: Page) {
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ROOT_TEAM);
}

// The team id a write was SENT as, read off its request.
const sentAs = (answer: Response) => (JSON.parse(answer.request().postData() ?? "{}") as { teamId?: string }).teamId;

// The list, narrowed to one order by its marketplace ref — the root team's list mixes every team's orders.
async function rowOf(page: Page, key: string): Promise<Locator> {
  await page.goto(`/orders?q=${encodeURIComponent(refOf(key))}`, { timeout: 60_000 });
  const row = page.getByTestId(`order-row-${ground.o[key]}`);
  await expect(row).toBeVisible({ timeout: 20_000 });

  return row;
}

// A row's action menu opened, once `waitFor` (an item the order must offer) is drawn — the test ids of every item in it.
async function rowMenu(page: Page, orderId: string, waitFor: string): Promise<string[]> {
  await page.getByTestId(`order-actions-${orderId}`).click();
  const menu = page.getByRole("menu");
  await expect(menu.getByTestId(waitFor)).toBeVisible();

  return (await menu.getByRole("menuitem").evaluateAll((els) => els.map((el) => el.getAttribute("data-testid") ?? ""))).sort();
}

async function openOrder(page: Page, orderId: string) {
  await page.goto(`/orders/${orderId}`, { timeout: 60_000 });
  await expect(page.getByTestId("order-detail-page")).toBeVisible({ timeout: 20_000 });
}

// Catatan's box: the note typed, Add Note pressed — the OrderNoteCreate the page sent.
async function addNote(page: Page, text: string): Promise<Response> {
  const box = page.getByTestId("section-notes");
  const input = box.getByTestId("notes-input");
  await expect(input).toBeVisible({ timeout: 15_000 });
  await input.fill(text);
  const [answer] = await Promise.all([
    page.waitForResponse((res) => res.url().endsWith(`${RPC}/OrderNoteCreate`)),
    box.getByTestId("notes-add").click(),
  ]);
  expect(answer.status(), await answer.text()).toBe(200);
  await expect(input).toHaveValue("");

  return answer;
}

// ── the order form's steps (orders.spec.ts's) ──────────────────────────────────────────────────────────────────────────

async function tickProduct(page: Page, productCode: string) {
  await page.getByTestId("product-picker-search").fill(productCode);
  const row = page
    .getByTestId("product-picker-list")
    .locator('[data-testid^="product-picker-option-"]')
    .filter({ hasText: productCode });
  await expect(row).toHaveCount(1);
  await row.locator('[data-part="control"]').click();
}

async function pickOrderDate(page: Page) {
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

async function pickCourier(page: Page, code = "jne") {
  await page.getByTestId("shipment-channel-select").getByRole("combobox").click();
  await page.getByTestId(`shipment-channel-option-${code}`).click();
}

// A ShopSelect's options inside `scope` — drawn (hidden while closed) once its list has landed.
const shopOptions = (scope: Page | Locator, name: string) =>
  scope.locator('[data-testid^="shop-select-option-"]').filter({ hasText: name });

test.describe("from the root team, Root and the Administrator manage a selling team's orders", () => {
  test.describe.configure({ timeout: 150_000 });

  test.beforeAll(async () => {
    test.setTimeout(300_000);

    const team = async (name: string, teamCode: string, type: string, ownerUserId: string) =>
      String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId })).team.id);

    ground.warehouse = await team(TEAM_NAME.w, CODE.w, "TEAM_TYPE_WAREHOUSE", ROOT_USER_ID);
    await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 1, minFee: 0 });

    // The selling teams' owner — made first, in W, so root holds no role in K or L (TeamCreate names an existing person).
    const owner = String(
      (
        await asRoot("user.v1.UserService/CreateUser", {
          teamId: ground.warehouse,
          username: OWNER,
          password: PASSWORD,
          name: `Owner RootMgr ${SUFFIX}`,
          role: "ROLE_WAREHOUSE_STAFF",
        })
      ).user.id,
    );
    ground.k = await team(TEAM_NAME.k, CODE.k, "TEAM_TYPE_SELLING", owner);
    ground.l = await team(TEAM_NAME.l, CODE.l, "TEAM_TYPE_SELLING", owner);

    // The Administrator: a member of the root team only.
    ground.admin = String(
      (
        await asRoot("user.v1.UserService/CreateUser", {
          teamId: ROOT_TEAM,
          username: ADMIN,
          password: PASSWORD,
          name: ADMIN_NAME,
          role: "ROLE_ADMINISTRATOR",
        })
      ).user.id,
    );

    const rack = String(
      (await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `ym-${SUFFIX}`, name: "E2E root manages" })).rack
        .id,
    );
    const category = (await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E RootMgr Cat ${SUFFIX}` })).category.id;
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

    // A selling team's kit: W as its return warehouse, a Shopee shop, a product with 20 units on W's rack.
    const kit = async (key: "k" | "l") => {
      const teamId = ground[key];
      const code = `YMP${key.toUpperCase()}${SUFFIX}`;
      await asRoot("selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", { teamId, warehouseId: ground.warehouse });
      const shop = String(
        (
          await asRoot("selling.v1.ShopService/ShopCreate", {
            teamId,
            name: SHOP_NAME[key],
            shopCode: code,
            marketplace: "MARKETPLACE_SHOPEE",
          })
        ).shop.id,
      );
      const product = (
        await asRoot("product.v1.ProductService/ProductCreate", {
          teamId,
          productCodePart: code,
          name: `E2E RootMgr Product ${key.toUpperCase()} ${SUFFIX}`,
          categoryId: category,
        })
      ).product as { id: string; productCode: string; name: string };
      const account = String(
        (
          await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
            teamId,
            type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
            provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
            name: `E2E RootMgr BCA ${key.toUpperCase()} ${SUFFIX}`,
            holderName: "E2E",
            accountNumber: `E2E-YM-${code}`,
            openingBalance: 0,
            openingOn: today,
          })
        ).account.id,
      );
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", { teamId, accountId: account, operational: true });
      const restock = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
        teamId,
        warehouseId: ground.warehouse,
        financeAccountId: account,
        items: [{ productId: product.id, productCode: product.productCode, name: product.name, count: 20, total: 20_000 }],
      });
      await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
        teamId: ground.warehouse,
        requestId: restock.request.id,
        lines: [{ itemId: restock.request.items[0].id, receivedCount: 20, placements: [{ placementId: rack, quantity: 20 }] }],
      });
      ground.product[key] = { id: String(product.id), productCode: product.productCode, part: code };

      return shop;
    };
    const shopK = await kit("k");
    ground.shopK = shopK;
    await kit("l");

    // The orders — each placed by root AS K, then walked by W where the test needs it further on.
    let n = 0;
    for (const key of ORDER_KEYS) {
      n++;
      const placed = await asRoot(`${RPC}/OrderCreate`, {
        idempotencyKey: `e2e-root-manage-${SUFFIX}-${key}`,
        shipmentChannelId: "1",
        teamId: ground.k,
        shopId: shopK,
        warehouseId: ground.warehouse,
        customerName: `E2E RootMgr Buyer ${key} ${SUFFIX}`,
        platformTotal: 100_000 + n * 1_000,
        platformCreatedAtUnix: Math.floor(Date.now() / 1000),
        orderExternalRefId: refOf(key),
        receiptCode: `JYM${SUFFIX}R${n}`,
        items: [{ productId: ground.product.k.id, productCode: ground.product.k.productCode, name: "E2E RootMgr line", quantity: 1 }],
      });
      ground.o[key] = String(placed.order.id);
    }

    // `page` handed to the courier (shipping — the seller's Kirim is next); `ret` on to a return, forced by W.
    const move = async (orderId: string, to: string) => {
      const res = await asRoot<{ results: { moved?: boolean; refusedReason?: string }[] }>(`${RPC}/OrderStatusChange`, {
        teamId: ground.warehouse,
        orderIds: [orderId],
        to: `ORDER_STATUS_${to}`,
      });
      expect(res.results[0]?.moved, `${orderId} → ${to}: ${res.results[0]?.refusedReason}`).toBe(true);
    };
    for (const key of ["page", "ret"]) {
      for (const to of ["PROCESSED", "PACKED", "SHIPPING"]) await move(ground.o[key]!, to);
    }
    await move(ground.o.ret!, "RETURN");
  });

  test("Pesanan: a row's menu offers the selling actions only, and Batalkan cancels the selling team's order — badged by Root team", async ({
    page,
  }) => {
    const id = ground.o.row!;
    await rootInRootTeam(page);

    // A pending order of K's: its menu is the seller's — Batalkan and Edit Resi — and Edit Tags (#233: from the root team
    // as the order's selling team, ubah-tag-is-in-every-tagged-lists-row-menu). (#208b: Lihat Detail left the menu, the
    // row's click opens the order; no Change Shop on the root team's list — its cell is Tim, Root fixes from the order page.)
    const row = await rowOf(page, "row");
    await expect(row).toContainText(TEAM_NAME.k);
    expect(await rowMenu(page, id, `order-cancel-${id}`)).toEqual([`order-cancel-${id}`, `order-editReceipt-${id}`, `order-editTags-${id}`].sort());

    // Batalkan, through its confirm: sent as K — the order's own selling team, never the root team.
    await page.getByRole("menu").getByTestId(`order-cancel-${id}`).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toBeVisible();
    const [answer] = await Promise.all([
      page.waitForResponse((res) => res.url().endsWith(`${RPC}/OrderCancel`)),
      confirm.getByTestId("confirm-action").click(),
    ]);
    expect(answer.status(), await answer.text()).toBe(200);
    expect(sentAs(answer)).toBe(ground.k);
    expect((await orderAsSeller(id)).status).toBe("ORDER_STATUS_CANCEL");

    // The order's page: the cancel step names root, badged by Root team.
    await openOrder(page, id);
    await expect(page.getByTestId("order-timeline-cancel").getByTestId("root-team-badge")).toBeVisible();
  });

  test("Pesanan: a returning order offers the seller's Jadikan Lost only — the warehouse's accept-return is not offered from the root team", async ({
    page,
  }) => {
    const id = ground.o.ret!;
    await rootInRootTeam(page);

    await rowOf(page, "ret");
    // The seller's Jadikan Lost, and Edit Tags (#233 — Root tags as the order's selling team, in every status).
    expect(await rowMenu(page, id, `order-markLost-${id}`)).toEqual([`order-editTags-${id}`, `order-markLost-${id}`].sort());
    await page.keyboard.press("Escape");

    // The order page: the same seller's action, and no warehouse action (accept the return).
    await openOrder(page, id);
    await expect(page.getByTestId("order-action-markLost")).toBeVisible();
    await expect(page.getByTestId("order-accept-return")).toHaveCount(0);
    await expect(page.getByTestId("order-action-bar").locator('[data-testid^="order-action-"]')).toHaveCount(1);
  });

  test("the order page: Kirim, a note and a tag act as the selling team, each stamped by Root team where the page shows it", async ({
    page,
  }) => {
    const id = ground.o.page!;
    const note = `E2E RootMgr catatan ${SUFFIX}`;
    const tagName = `E2E RootMgr Tag ${SUFFIX}`;
    await rootInRootTeam(page);
    await openOrder(page, id);

    // Kirim (the seller's move out of shipping) — sent as K, the order moves, the step badged by Root team.
    const ship = page.getByTestId("order-action-ship");
    await expect(ship).toBeVisible();
    await ship.click();
    // #260: Kirim asks first (main tone); the yes sends the move.
    const shipConfirm = page.getByRole("alertdialog", { name: "Mark as Shipped" });
    await expect(shipConfirm).toBeVisible();
    const [moved] = await Promise.all([
      page.waitForResponse((res) => res.url().endsWith(`${RPC}/OrderStatusChange`)),
      shipConfirm.getByTestId("confirm-action").click(),
    ]);
    expect(moved.status(), await moved.text()).toBe(200);
    expect(sentAs(moved)).toBe(ground.k);
    const result = ((await moved.json()) as { results: { moved?: boolean; refusedReason?: string }[] }).results[0];
    expect(result?.moved, result?.refusedReason).toBe(true);
    await expect(page.getByTestId("order-timeline-shipped").getByTestId("root-team-badge")).toBeVisible();

    // A note — written as K, the row naming root with the badge.
    expect(sentAs(await addNote(page, note))).toBe(ground.k);
    const noteRow = page.getByTestId("section-notes").getByTestId("order-note").filter({ hasText: note });
    await expect(noteRow).toHaveCount(1);
    await expect(noteRow.getByTestId("root-team-badge")).toBeVisible();

    // A tag — a new one typed into the add box, put on as K.
    const tags = page.getByTestId("section-tags").getByTestId("order-tags-box");
    const input = tags.getByTestId("order-tag-add-input");
    await expect(input).toBeVisible();
    await input.click();
    await input.fill(tagName);
    const [tagged] = await Promise.all([
      page.waitForResponse((res) => res.url().endsWith(`${RPC}/OrderTagAdd`)),
      page.getByTestId("order-tag-add-create-custom").click(),
    ]);
    expect(tagged.status(), await tagged.text()).toBe(200);
    expect(sentAs(tagged)).toBe(ground.k);
    await expect(tags.getByTestId("order-tags")).toContainText(tagName);

    // All three landed on the order as K reads it — the note an override in root's name.
    const order = await orderAsSeller(id);
    expect(order.status).toBe("ORDER_STATUS_SHIPPED");
    expect((order.tags ?? []).map((t) => t.name)).toContain(tagName);
    const written = (order.timelineLogs ?? []).find((log) => log.note === note);
    expect(written?.actorId).toBe(ROOT_USER_ID);
    expect(written?.isOverride).toBe(true);
  });

  test("New Order: the Tim penjual picker comes first, keeps the pick in the address, starts over on another team, and places the order for the team picked", async ({
    page,
  }) => {
    const ref = `YM${SUFFIX}NEW`;
    const picker = page.getByTestId("order-create-team-picker");
    await rootInRootTeam(page);

    // Nothing picked: the prompt and the picker, no form.
    await page.goto("/orders/new", { timeout: 60_000 });
    await expect(page.getByTestId("order-create-pick-team")).toBeVisible({ timeout: 20_000 });
    await expect(picker).toBeVisible();
    await expect(page.getByTestId("order-create-team-help")).toBeVisible();
    await expect(page.getByTestId("order-create-page")).toHaveCount(0);
    await expect(page.getByTestId("order-create-customer-name")).toHaveCount(0);

    // Selling teams only: K and L are offered, the warehouse W is not.
    await listLanded(page.locator('[data-testid^="team-select-option-"]'));
    await expect(page.getByTestId(`team-select-option-${CODE.k}`)).toHaveCount(1);
    await expect(page.getByTestId(`team-select-option-${CODE.l}`)).toHaveCount(1);
    await expect(page.getByTestId(`team-select-option-${CODE.w}`)).toHaveCount(0);

    // K picked: in the address, the prompt gone, the form drawn with K's shop — not L's.
    await pickTeam(page, picker, CODE.k);
    await expect(page).toHaveURL(new RegExp(`/orders/new\\?(.*&)?team=${ground.k}(&|$)`));
    await expect(page.getByTestId("order-create-pick-team")).toHaveCount(0);
    await expect(page.getByTestId("order-create-page")).toBeVisible();
    await listLanded(page.locator('[data-testid^="shop-select-option-"]'));
    await expect(shopOptions(page, SHOP_NAME.k)).toHaveCount(1);
    await expect(shopOptions(page, SHOP_NAME.l)).toHaveCount(0);
    await page.getByTestId("order-create-customer-name").fill("half typed for K");

    // L picked instead: the form starts again, empty, on L's shops.
    await pickTeam(page, picker, CODE.l);
    await expect(page).toHaveURL(new RegExp(`/orders/new\\?(.*&)?team=${ground.l}(&|$)`));
    await expect(page.getByTestId("order-create-customer-name")).toHaveValue("");
    await expect(shopOptions(page, SHOP_NAME.l)).toHaveCount(1);
    await expect(shopOptions(page, SHOP_NAME.k)).toHaveCount(0);

    // Back on K, the order placed through the form.
    await pickTeam(page, picker, CODE.k);
    await expect(page).toHaveURL(new RegExp(`/orders/new\\?(.*&)?team=${ground.k}(&|$)`));
    await expect(page.getByTestId("order-create-customer-name")).toHaveValue("");
    await page.getByTestId("order-create-customer-name").fill(`E2E RootMgr New Buyer ${SUFFIX}`);
    await openShops(page);
    await page.getByRole("option").filter({ hasText: SHOP_NAME.k }).click();
    await pickTeam(page, page.getByTestId("order-warehouse"), CODE.w);
    await page.getByTestId("order-create-add-line").click();
    await tickProduct(page, ground.product.k.part);
    await page.getByTestId("product-picker-confirm").click();
    await page.getByTestId("order-line-qty-0").fill("1");
    await pickOrderDate(page);
    await page.getByTestId("order-marketplace-total").fill("25000");
    await page.getByTestId("order-external-ref-id").fill(ref);
    await pickCourier(page);
    await expect(page.getByTestId("order-create-save")).toBeEnabled();
    const [created] = await Promise.all([
      page.waitForResponse((res) => res.url().endsWith(`${RPC}/OrderCreate`), { timeout: 30_000 }),
      page.getByTestId("order-create-save").click(),
    ]);
    expect(created.status(), await created.text()).toBe(200);
    expect(sentAs(created)).toBe(ground.k);
    const id = String(((await created.json()) as { order: { id: string } }).order.id);
    await expect(page.getByTestId("order-detail-page")).toBeVisible({ timeout: 20_000 });

    // It is K's order — as K reads it, and on the root team's list under K's name, placed by Root team.
    expect((await orderAsSeller(id)).teamId).toBe(ground.k);
    await page.goto(`/orders?q=${encodeURIComponent(ref)}`, { timeout: 60_000 });
    const row = page.getByTestId(`order-row-${id}`);
    await expect(row).toBeVisible({ timeout: 20_000 });
    await expect(row).toContainText(TEAM_NAME.k);
    await expect(row.getByTestId("root-team-badge")).toBeVisible();
  });

  test("Impor Pesanan: the dialog asks the selling team first, and another team goes back to the storefront choice", async ({ page }) => {
    await rootInRootTeam(page);
    await page.goto("/orders", { timeout: 60_000 });
    await page.getByTestId("orders-import").click();

    const dialog = page.getByTestId("import-orders-dialog");
    const picker = dialog.getByTestId("orders-import-team-picker");
    await expect(dialog).toBeVisible();
    await expect(picker).toBeVisible();
    await expect(dialog.getByTestId("import-marketplaces")).toHaveCount(0);

    // K picked: the storefronts; Shopee: K's Shopee shop on offer, not L's.
    await pickTeam(page, picker, CODE.k);
    await expect(dialog.getByTestId("import-marketplaces")).toBeVisible();
    await dialog.getByTestId("import-marketplace-1").click();
    await expect(dialog.getByTestId("import-shop")).toBeVisible();
    await listLanded(dialog.locator('[data-testid^="shop-select-option-"]'));
    await expect(shopOptions(dialog, SHOP_NAME.k)).toHaveCount(1);
    await expect(shopOptions(dialog, SHOP_NAME.l)).toHaveCount(0);

    // L picked instead: back to the storefront choice.
    await pickTeam(page, picker, CODE.l);
    await expect(dialog.getByTestId("import-marketplaces")).toBeVisible();
    await expect(dialog.getByTestId("import-shop")).toHaveCount(0);
  });

  test("inside a selling team nothing changed: New Order and Impor Pesanan ask no team", async ({ page }) => {
    // Root switched INTO K (as All teams does — the tab's active team), not in the root team.
    await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
    await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ground.k);

    // New Order: the form at once, K's shop on it, no picker.
    await page.goto("/orders/new", { timeout: 60_000 });
    await expect(page.getByTestId("order-create-page")).toBeVisible({ timeout: 20_000 });
    await expect(page).not.toHaveURL(/[?&]team=/);
    await listLanded(page.locator('[data-testid^="shop-select-option-"]'));
    await expect(shopOptions(page, SHOP_NAME.k)).toHaveCount(1);
    await expect(page.getByTestId("order-create-team-picker")).toHaveCount(0);
    await expect(page.getByTestId("order-create-pick-team")).toHaveCount(0);

    // Impor Pesanan: the storefront choice first, no team picker.
    await page.goto("/orders", { timeout: 60_000 });
    await page.getByTestId("orders-import").click();
    const dialog = page.getByTestId("import-orders-dialog");
    await expect(dialog.getByTestId("import-marketplaces")).toBeVisible();
    await expect(dialog.getByTestId("orders-import-team-picker")).toHaveCount(0);
  });

  test("the Administrator, from the root team, writes a note on a selling team's order — as that team, badged by Root team", async ({
    page,
  }) => {
    const id = ground.o.adm!;
    const note = `E2E RootMgr admin catatan ${SUFFIX}`;
    await signInAs(page, ADMIN, PASSWORD, ROOT_TEAM);
    await openOrder(page, id);

    expect(sentAs(await addNote(page, note))).toBe(ground.k);
    const noteRow = page.getByTestId("section-notes").getByTestId("order-note").filter({ hasText: note });
    await expect(noteRow.getByTestId("order-note-by")).toContainText(ADMIN_NAME);
    await expect(noteRow.getByTestId("root-team-badge")).toBeVisible();

    const written = ((await orderAsSeller(id)).timelineLogs ?? []).find((log) => log.note === note);
    expect(written?.actorId).toBe(ground.admin);
    expect(written?.isOverride).toBe(true);
  });

  // #186 — the Settlement section read and posted as the ORDER's selling team, not the root team (whose own id the
  // settlement read refuses: it read *Not settled yet* before #186 for every order).
  test("the order page: the Settlement section shows the selling team's ledger, and an entry posted there is sent as that team, badged by Root team (#186)", async ({
    page,
  }) => {
    const id = ground.o.stl!;
    const PAYOUT = 7_000;
    type Entry = { id: string; actorId?: string; isOverride?: boolean };
    const detail = () =>
      asRoot<{ settlement?: { initialTotal?: string | number }; entries?: Entry[] }>("settlement.v1.SettlementService/OrderSettlementDetail", {
        teamId: ground.k,
        orderId: id,
      });
    // The order's own event opens its account with the Estimate — wait for it (404 until the listener ran).
    await expect
      .poll(async () => Number((await detail().catch(() => ({ settlement: { initialTotal: -1 } }))).settlement?.initialTotal ?? 0), {
        timeout: 30_000,
      })
      .toBeGreaterThan(0);

    await rootInRootTeam(page);
    const read = page.waitForResponse((res) => res.url().endsWith("/warehouse.settlement.v1.SettlementService/OrderSettlementDetail"), {
      timeout: 60_000,
    });
    await openOrder(page, id);
    const answer = await read;
    expect(answer.status(), await answer.text()).toBe(200);
    expect(sentAs(answer)).toBe(ground.k);

    // The ledger, not *Not settled yet* and not an error.
    const section = page.getByTestId("section-settlement");
    const panel = section.getByTestId("order-ledger-panel");
    await expect(panel).toBeVisible({ timeout: 20_000 });
    await expect(entriesOfType(panel, "Estimate").first()).toBeVisible({ timeout: 10_000 });
    await expect(section.getByTestId("settlement-absent")).toHaveCount(0);
    await expect(section.getByTestId("settlement-read-error")).toHaveCount(0);

    // Add Entry › Payout, Reached us — posted as K.
    await panel.getByTestId("add-entry").click();
    const dialog = page.getByTestId("add-entry-dialog");
    await expect(dialog).toBeVisible({ timeout: 5_000 });
    await dialog.getByTestId("entry-type").click();
    await expect(dialog.getByTestId("entry-type-option-fund")).toBeVisible({ timeout: 5_000 });
    await dialog.getByTestId("entry-type-option-fund").click();
    await dialog.getByTestId("direction-in").click();
    await dialog.getByTestId("entry-amount").fill(String(PAYOUT));
    const [posted] = await Promise.all([
      page.waitForResponse((res) => res.url().endsWith("/warehouse.settlement.v1.SettlementWriteService/SettlementPost"), { timeout: 30_000 }),
      dialog.getByTestId("entry-submit").click(),
    ]);
    expect(posted.status(), await posted.text()).toBe(200);
    expect(sentAs(posted)).toBe(ground.k);
    const entryId = String(((await posted.json()) as { entry: { id: string } }).entry.id);
    await expect(dialog).toBeHidden({ timeout: 5_000 });

    // The new row: Manual, badged by Root team.
    const row = panel.getByTestId(`entry-${entryId}`);
    await expect(row).toBeVisible({ timeout: 10_000 });
    await expect(row.getByTestId("source-badge-manual")).toBeVisible();
    await expect(row.getByTestId("root-team-badge")).toHaveText("by Root team");

    // As K reads its account: the entry is root's, an override.
    const written = ((await detail()).entries ?? []).find((e) => String(e.id) === entryId);
    expect(written?.actorId).toBe(ROOT_USER_ID);
    expect(written?.isOverride).toBe(true);
  });

  test("New Order from the root team: the duplicate Order ID warning links root's own draft with the picked team (`&team=`), and the link opens that team's form seeded from the draft (#186)", async ({
    page,
  }) => {
    const ref = `YM${SUFFIX}DUP`;
    // GIVEN — root's own draft of that Order ID on K's shop (a draft is its author's: pushed with root's token, as K).
    const pushed = await asRoot<{ draft: { id: string } }>("selling.v1.OrderDraftService/OrderDraftPush", {
      teamId: ground.k,
      source: "e2e-scraper",
      externalId: ref,
      shopId: ground.shopK,
      warehouseId: ground.warehouse,
      customerName: `E2E RootMgr Draft Buyer ${SUFFIX}`,
      platformCreatedAtUnix: String(Math.floor(Date.now() / 1000)),
      platformTotal: 25_000,
      items: [{ externalSku: `YM-DUP-${SUFFIX}`, externalName: "E2E RootMgr draft line", quantity: 1, unitPrice: 25_000 }],
    });
    const draft = String(pushed.draft.id);

    // Every OrderCreate the page sends — the warning stands before anything is sent.
    let sent = 0;
    page.on("request", (req) => {
      if (req.method() === "POST" && req.url().endsWith(`/warehouse.${RPC}/OrderCreate`)) sent++;
    });

    // WHEN — New Order from the root team, K picked, the form typed in with the draft's Order ID, Create.
    await rootInRootTeam(page);
    await page.goto("/orders/new", { timeout: 60_000 });
    const picker = page.getByTestId("order-create-team-picker");
    await expect(picker).toBeVisible({ timeout: 20_000 });
    await pickTeam(page, picker, CODE.k);
    await expect(page).toHaveURL(new RegExp(`/orders/new\\?(.*&)?team=${ground.k}(&|$)`));
    await expect(page.getByTestId("order-create-page")).toBeVisible();
    await page.getByTestId("order-create-customer-name").fill(`E2E RootMgr Dup Buyer ${SUFFIX}`);
    await openShops(page);
    await page.getByRole("option").filter({ hasText: SHOP_NAME.k }).click();
    await pickTeam(page, page.getByTestId("order-warehouse"), CODE.w);
    await page.getByTestId("order-create-add-line").click();
    await tickProduct(page, ground.product.k.part);
    await page.getByTestId("product-picker-confirm").click();
    await page.getByTestId("order-line-qty-0").fill("1");
    await pickOrderDate(page);
    await page.getByTestId("order-marketplace-total").fill("25000");
    await page.getByTestId("order-external-ref-id").fill(ref);
    await pickCourier(page);
    await expect(page.getByTestId("order-create-save")).toBeEnabled();
    await page.getByTestId("order-create-save").click();

    // The warning names root's draft, its link carrying K.
    const dialog = page.getByTestId("duplicate-ref-dialog");
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    await expect(dialog.getByTestId("duplicate-ref-lead")).toContainText(ref);
    const link = dialog.getByTestId(`duplicate-ref-draft-link-${draft}`);
    await expect(link).toHaveText(`Draft #${draft}`);
    await expect(link).toHaveAttribute("href", `/orders/new?draft=${draft}&team=${ground.k}`);
    expect(sent).toBe(0);

    // The link's target (it opens in a new tab): K's form, seeded from the draft — no team to pick again.
    await page.goto(`/orders/new?draft=${draft}&team=${ground.k}`, { timeout: 60_000 });
    await expect(page.getByTestId("order-create-page")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("order-create-pick-team")).toHaveCount(0);
    await expect(page.getByTestId("order-create-draft-ref")).toHaveText(`Draft ${ref}`);
    await expect(page).toHaveURL(new RegExp(`[?&]team=${ground.k}(&|$)`));
  });
});
