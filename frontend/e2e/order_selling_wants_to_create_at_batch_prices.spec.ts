import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "./global-setup";
import { asRoot, signInAs, today } from "./metric_ground";
import { listLanded, pickTeam } from "./pickers";
import { tick } from "./restock_helpers";

// selling:all wants to create an order — docs/acceptances/product/pricing.md, *create order*, givens 4–5: what an order
// COSTS. An acceptance has no test file of its own (docs/acceptances/guide.md): the WHEN is create order, so these checks
// sit beside order_selling_wants_to_create.spec.ts (the order's other givens, from inventory/order.md) in a file of
// their own — that one is past 800 lines and ~430 s. One test.describe per given, its case in parentheses VERBATIM, a
// test per role the given names (selling:owner, selling:admin, selling:cs — `selling:all`), one `test.step("then: …")`.
//
// The rules behind the thens (pricing.md's own head): stock leaves OLDEST batch first, and an order costs what leaves
// the shelf — the batches its take draws (an-order-is-costed-at-what-leaves-the-shelf); another team's product costs
// that plus its cross markup, the cost plus the markup's share of it, exact (pricing.md's 📝 note:
// `fee = UnitPrice × Fee Markup`).
//
// Ground (root, from the test runner, once): a selling team S (a person of every selling role, an operational account,
// a supplier, a return warehouse), a CROSS selling team X (its account and supplier), a warehouse W charging 10% of the
// goods with one rack. Per role, a shop of S the role writes to for each given, and:
//   4   G4   S's own product — restocked 5 for Rp 50.000 (the batch at Rp 10.000), 2 of them since taken by root's
//            order on another shop (3 left), then restocked 5 for Rp 60.000 (the next batch, Rp 12.000)
//   5   G5   X's product, cross markup 10% (crossMarkupBps 1000) — restocked by X 10 for Rp 100.000 (Rp 10.000); S's
//            return map for it already stands (a borrowed line with no map cannot be created at all)
//
// The WHEN goes through the seller's own order form, as the role (order_selling_wants_to_create.spec.ts's flow): its
// shop, warehouse W, the product (G5 from the picker's Other tab), the count, the order date, Rp 100.000 from the
// marketplace, an Order ID and a courier.
//
// How each then is read — as the role, on the order it just made:
// - *order cost* is the GOODS: the order's line (unit cost · qty · line total) and the money panel's Product total.
//   The warehouse's 10% fee is drawn apart, on its own line, and is not part of these thens.
// - given 4 — Rp 54.000 = 3 × 10.000 + 2 × 12.000: the line's unit cost Rp 10.800 (54.000 ÷ 5), total Rp 54.000, Product
//   total Rp 54.000. *3 from the oldest, 2 from the next* — the product's own page, Batch section: the oldest batch's
//   Ready 3 → 0 pcs, the next one's 5 → 3 pcs (each row by its batch id, its unit cost beside it).
// - given 5 — Rp 11.000 = 10.000 + 10%: the line's unit cost (with the markup) Rp 11.000, total Rp 11.000, Product total
//   Rp 11.000.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-ocp-pass-1";

// The givens' cases, verbatim from pricing.md — the marking script finds the tests by them. Given 5's case carries the
// 📝 of its note link (`<a href=…>📝</a>`): the script strips the tag and keeps the emoji.
const C4 = "own product X · its oldest batch 3 left, with price Rp 10.000 · its next batch with price Rp 12.000 · 5 ordered";
const C5 = "another team's product X · its batch with price Rp 10.000 · cross markup 10% 📝 · 1 ordered";

type Role = { given: string; role: string; key: string };
const ROLES: readonly Role[] = [
  { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "OWN" },
  { given: "selling:admin", role: "ROLE_SELLING_ADMIN", key: "ADM" },
  { given: "selling:cs", role: "ROLE_SELLING_CS", key: "CS" },
];

// Team codes "OCP" + S|X|W + the 6-digit SUFFIX (10) — no other spec's codes start "OCP".
const SELLING_CODE = `OCPS${SUFFIX}`;
const CROSS_CODE = `OCPX${SUFFIX}`;
const WH_CODE = `OCPW${SUFFIX}`;
const user = (r: Role) => `e2eordcost${r.key.toLowerCase()}${SUFFIX}`;
const CATEGORY = `E2E OrderCost Cat ${SUFFIX}`;
// A product's code PART per given and role; none is a substring of another.
const part = (what: string, r: Role) => `OCP${what}${r.key}${SUFFIX}`;
const ref = (what: string, r: Role) => `OCP${SUFFIX}${what}${r.key}`;

const FEE_PERCENT = 10;
const PLATFORM_TOTAL = 100_000;
const CROSS_MARKUP_BPS = 1_000; // 10%

const ACCEPT = "inventory.v1.RestockRequestService/RestockRequestAccept";

type Made = { id: string; part: string };
type Raised = { request: { id: string; items: { id: string; productId: string }[] } };

const ground = {
  team: "",
  crossTeam: "",
  warehouse: "",
  rack: "",
  // per `${what}-${role.key}`
  products: {} as Record<string, Made>,
  shops: {} as Record<string, string>,
  // given 4 — the product's two batches, oldest first
  batches: {} as Record<string, [string, string]>,
  users: {} as Record<string, string>,
};
const at = (what: string, r: Role) => `${what}-${r.key}`;

test.describe.configure({ timeout: 180_000 });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  const team = async (name: string, code: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);

  const category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: CATEGORY })).category.id);

  ground.team = await team(`E2E OrderCost Seller ${SUFFIX}`, SELLING_CODE, "TEAM_TYPE_SELLING");
  ground.crossTeam = await team(`E2E OrderCost Cross ${SUFFIX}`, CROSS_CODE, "TEAM_TYPE_SELLING");
  ground.warehouse = await team(`E2E OrderCost Gudang ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");
  ground.rack = String(
    (await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `ocp-${SUFFIX}`, name: "E2E OrderCost shelf" }))
      .rack.id,
  );

  for (const r of ROLES) {
    const made = await asRoot("user.v1.UserService/CreateUser", {
      teamId: ground.team,
      username: user(r),
      password: PASSWORD,
      name: `OrderCost ${r.given} ${SUFFIX}`,
      role: r.role,
    });
    ground.users[r.key] = String(made.user.id);
  }

  // The warehouse charges 10% of the goods; the seller returns to it (create refuses a team with no return warehouse).
  await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: FEE_PERCENT, minFee: 0 });
  await asRoot("selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
    teamId: ground.team,
    warehouseId: ground.warehouse,
  });

  // An operational account and a supplier per selling team — a restock is paid from the raising team's own.
  const accountOf = async (teamId: string, tail: string) => {
    const id = String(
      (
        await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E OrderCost BCA ${tail} ${SUFFIX}`,
          holderName: "E2E",
          accountNumber: `93${SUFFIX}${tail}`,
          openingBalance: 10_000_000,
          openingOn: today(),
        })
      ).account.id,
    );
    await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", { teamId, accountId: id, operational: true });
    return id;
  };
  const account = await accountOf(ground.team, "01");
  const crossAccount = await accountOf(ground.crossTeam, "02");
  const supplierOf = async (teamId: string, name: string) =>
    String((await asRoot("supplier.v1.SupplierService/SupplierCreate", { teamId, name })).supplier.id);
  const supplier = await supplierOf(ground.team, `E2E OrderCost Sup ${SUFFIX}`);
  const crossSupplier = await supplierOf(ground.crossTeam, `E2E OrderCost Cross Sup ${SUFFIX}`);

  const product = async (what: string, r: Role, teamId: string, markup?: number) => {
    const p = part(what, r);
    const created = await asRoot("product.v1.ProductService/ProductCreate", {
      teamId,
      productCodePart: p,
      name: `E2E ${p}`,
      categoryId: category,
      ...(markup ? { crossMarkupBps: markup } : {}),
    });
    ground.products[at(what, r)] = { id: String(created.product.id), part: p };
    return ground.products[at(what, r)];
  };

  // A restock of `count` units for `total`, raised by `teamId` and counted whole onto the rack by root.
  const stock = async (made: Made, teamId: string, count: number, total: number, cross: boolean) => {
    const raised = (await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId,
      warehouseId: ground.warehouse,
      financeAccountId: cross ? crossAccount : account,
      items: [
        { productId: made.id, productCode: made.part, name: `E2E ${made.part}`, count, total, supplierId: cross ? crossSupplier : supplier },
      ],
    })) as Raised;
    await asRoot(ACCEPT, {
      teamId: ground.warehouse,
      requestId: raised.request.id,
      lines: [{ itemId: raised.request.items[0].id, receivedCount: count, placements: [{ placementId: ground.rack, quantity: count }] }],
    });
  };

  // The seller's own product every borrowed product's return map points at.
  const mapTo = String(
    (
      await asRoot("product.v1.ProductService/ProductCreate", {
        teamId: ground.team,
        productCodePart: `OCPMAP${SUFFIX}`,
        name: `E2E OCPMAP${SUFFIX}`,
        categoryId: category,
      })
    ).product.id,
  );

  let n = 0;
  const shop = async (label: string) =>
    String(
      (
        await asRoot("selling.v1.ShopService/ShopCreate", {
          teamId: ground.team,
          name: `E2E OrderCost Shop ${label} ${SUFFIX}`,
          shopCode: `OCH${++n}${SUFFIX}`,
          marketplace: "MARKETPLACE_SHOPEE",
        })
      ).shop.id,
    );
  // Root's earlier order (given 4's "3 left") sits on a shop of its own, so no role's shop carries it.
  const earlierShop = await shop("earlier");

  for (const r of ROLES) {
    for (const what of ["4", "5"]) {
      ground.shops[at(what, r)] = await shop(`${what} ${r.key}`);
      await asRoot("selling.v1.ShopService/ShopUserAdd", { teamId: ground.team, shopId: ground.shops[at(what, r)], userId: ground.users[r.key] });
    }

    // GIVEN 4 — the batch at Rp 10.000 (5 for Rp 50.000), 2 of it taken by an earlier order (3 left), then the next
    // batch at Rp 12.000 (5 for Rp 60.000).
    const g4 = await product("4", r, ground.team);
    await stock(g4, ground.team, 5, 50_000, false);
    await asRoot("selling.v1.OrderService/OrderCreate", {
      idempotencyKey: `e2e-ocp-${SUFFIX}-${r.key}-earlier`,
      shipmentChannelId: "1",
      teamId: ground.team,
      shopId: earlierShop,
      warehouseId: ground.warehouse,
      customerName: `E2E Earlier Buyer ${r.key}`,
      platformTotal: PLATFORM_TOTAL,
      platformCreatedAtUnix: Math.floor(Date.now() / 1000),
      orderExternalRefId: ref("E", r),
      items: [{ productId: g4.id, productCode: g4.part, name: `E2E ${g4.part}`, quantity: 2 }],
    });
    await stock(g4, ground.team, 5, 60_000, false);
    const batches = await asRoot("inventory.v1.InventoryService/OwnerBatchList", {
      teamId: ground.team,
      filter: { productId: g4.id },
      dataRequest: ["OWNER_BATCH_LIST_DATA_TYPE_BATCH"],
      page: { page: 1, limit: 10 },
    });
    // Batch ids from the rows themselves (items[].batch.mapData, keyed by id), oldest = the lowest id.
    const ids = ((batches.items ?? []) as { batch?: { mapData?: Record<string, unknown> } }[])
      .flatMap((i) => Object.keys(i.batch?.mapData ?? {}))
      .sort((a, b) => Number(a) - Number(b));
    expect(ids, `product ${g4.part}'s batches`).toHaveLength(2);
    ground.batches[r.key] = [ids[0]!, ids[1]!];

    // GIVEN 5 — X's product, its batch at Rp 10.000 (10 for Rp 100.000), its cross markup 10%; S's return map for it.
    const g5 = await product("5", r, ground.crossTeam, CROSS_MARKUP_BPS);
    await stock(g5, ground.crossTeam, 10, 100_000, true);
    await asRoot("selling.v1.TeamReturnConfigurationService/ProductReturnMapCreate", {
      teamId: ground.team,
      sharedProductId: g5.id,
      ownProductId: mapTo,
    });
  }
});

// The marketplace's order date — today's cell, in the browser's own clock (order_selling_wants_to_create's).
async function pickOrderDate(page: Page) {
  await page.getByTestId("order-create-order-date").click();
  const day = await page.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  await page.getByTestId("order-create-order-date-content").locator(`[data-part="table-cell-trigger"][data-value="${day}"]`).click();
  await page.keyboard.press("Escape");
}

// WHEN — create order through the seller's own form, as the signed-in role. Returns the order's id.
async function create(page: Page, r: Role, what: string, qty: number, cross: boolean): Promise<string> {
  const made = ground.products[at(what, r)];
  const shop = ground.shops[at(what, r)];

  await page.goto("/orders/new");
  await expect(page.getByTestId("order-create-page")).toBeVisible();
  await page.getByTestId("order-create-customer-name").fill(`E2E Buyer ${what} ${r.key}`);
  await listLanded(page.locator('[data-testid^="shop-select-option-"]'));
  await page.getByTestId("shop-select").click();
  await page.getByTestId(`shop-select-option-${shop}`).click();
  await pickTeam(page, page.getByTestId("order-warehouse"), WH_CODE);

  await page.getByTestId("order-create-add-line").click();
  // Another team's goods are on the picker's Other tab.
  if (cross) await page.getByTestId("product-picker-tab-other").click();
  await tick(page, made.part);
  await page.getByTestId("product-picker-confirm").click();
  await page.getByTestId("order-line-qty-0").fill(String(qty));
  // The return map that already stands arrives locked on the Return Mapping card.
  if (cross) await expect(page.getByTestId(`return-map-locked-${made.id}`)).toBeVisible();

  await pickOrderDate(page);
  await page.getByTestId("order-marketplace-total").fill(String(PLATFORM_TOTAL));
  await page.getByTestId("order-external-ref-id").fill(ref(what, r));
  await page.getByTestId("shipment-channel-select").getByRole("combobox").click();
  await page.getByTestId("shipment-channel-option-jne").click();

  await expect(page.getByTestId("order-create-save")).toBeEnabled();
  await page.getByTestId("order-create-save").click();
  await expect(page).toHaveURL(/\/orders\/\d+$/);
  await expect(page.getByTestId("order-detail-page")).toBeVisible();

  return /\/orders\/(\d+)$/.exec(page.url())![1]!;
}

// The order's cost as its page draws it: its one line (unit cost · qty · line total) and the money panel's Product total.
async function expectOrderCost(page: Page, orderId: string, unit: string, qty: number, goods: string) {
  await page.goto(`/orders/${orderId}`);
  const lines = page.getByTestId("section-items").locator('[data-testid^="order-item-"]');
  await expect.soft(lines).toHaveCount(1);
  const cells = lines.first().locator(":scope > td");
  await expect.soft(cells.nth(2)).toHaveText(unit);
  await expect.soft(cells.nth(3)).toHaveText(String(qty));
  await expect.soft(cells.nth(4)).toHaveText(goods);
  const amount = goods.replace("Rp ", "").replaceAll(".", "\\.");
  await expect
    .soft(page.getByTestId("order-money-breakdown").locator("div").filter({ hasText: new RegExp(`^Product total\\s*Rp\\s?${amount}$`) }))
    .toHaveCount(1);
}

// Given 4's two batches on the product's own page (Batch section): Unit cost (cell 4) and Ready (cell 5) of each row.
async function expectBatches(page: Page, r: Role, oldestReady: number, nextReady: number) {
  const [oldest, next] = ground.batches[r.key]!;
  await page.goto(`/products/${ground.products[at("4", r)].id}`);
  await expect(page.getByTestId("pd-batch-table")).toBeVisible();
  const row = (id: string) => page.getByTestId(`pd-batch-row-${id}`).locator(":scope > td");
  await expect.soft(row(oldest).nth(4)).toHaveText("Rp 10.000");
  await expect.soft(row(oldest).nth(5)).toHaveText(`${oldestReady} pcs`);
  await expect.soft(row(next).nth(4)).toHaveText("Rp 12.000");
  await expect.soft(row(next).nth(5)).toHaveText(`${nextReady} pcs`);
}

test.describe(`selling:all wants to create an order (${C4})`, () => {
  for (const r of ROLES) {
    test(`${r.given} create order (${C4})`, async ({ page }) => {
      await signInAs(page, user(r), PASSWORD, ground.team);

      await test.step("given: the oldest batch has 3 left at Rp 10.000, the next 5 at Rp 12.000", async () => {
        await expectBatches(page, r, 3, 5);
      });

      const orderId = await create(page, r, "4", 5, false);

      await test.step("then: order cost Rp 54.000: 3 from the oldest batch, 2 from the next", async () => {
        await expectOrderCost(page, orderId, "Rp 10.800", 5, "Rp 54.000");
        await expectBatches(page, r, 0, 3);
      });
    });
  }
});

test.describe(`selling:all wants to create an order (${C5})`, () => {
  for (const r of ROLES) {
    test(`${r.given} create order (${C5})`, async ({ page }) => {
      await signInAs(page, user(r), PASSWORD, ground.team);

      const orderId = await create(page, r, "5", 1, true);

      await test.step("then: order cost Rp 11.000, the 10% markup included", async () => {
        await expectOrderCost(page, orderId, "Rp 11.000", 1, "Rp 11.000");
      });
    });
  }
});
