import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { asRoot, signInAs, today } from "../shared/metric_ground";
import { openShops, pickTeam } from "../shared/pickers";

// selling:owner wants to create an order — docs/acceptances/product/bundle.md, section *order*, the when *add bundle to
// order*, givens 13–14. An acceptance has no test file of its own (docs/acceptances/guide.md): the WHEN is add bundle
// to order, so these checks sit in a file of the WHEN's own beside bundle_selling_wants_to_create / _edit / _delete.
//
// Realigned 2026-12-02 to ONE sample role (guide.md e2e-tests-one-role). Givens 13 and 14 are typed `frontend` now,
// but each still has a then that is not ok — 13's *the order gets 3 of Product 1 and 6 of Product 2* was ❌ error
// (fixed by #268), 14's
// *the slot can be filled with another product, up to its quantity × the bundles ordered* is ⬜ untested — so their e2e
// tests stay, as the givens' one role selling:owner ONLY. The selling:admin and selling:cs tests were removed; the
// cheaper tests that check the thens now:
//   13 *the order keeps the products, not the bundle*   frontend/src/features/orders/form/bundles.test.ts › bundle 13
//   14 *Product 3's slot shown unavailable*             pages/order-create/stories/Bundles.stories.tsx ›
//                                                       ALockedProductLeavesItsSlotEmpty
//   14 *the slot can be filled …* (the cap figure)      frontend/src/features/orders/form/bundles.test.ts › bundle 14
// One test.describe per given, its case in parentheses in the doc's seed words, one `test.step("then: …")` per then.
//
// The doc's seed words → this spec's data (the data keeps its own names):
//   Selling 1 = team V, the seller          Selling 2 = team X, the OTHER team        Warehouse 1 = warehouse W
//   Bundle 1  = the seeded Paket Hemat (given 13's: ground key "10", given 14's: ground key "11")
//   Product 1 = V's product A (BDOA…)       Product 2 = V's product B (BDOB…)        Product 3 = X's product L (BDOL…)
//   (V's product C is the stand-in that fills Product 3's slot — not a seed word)
//
// The rules behind the thens (docs/business/product/product_bundle_decision.md):
//   a-bundle-line-carries-its-quantity        a line is units per ONE bundle; on the order a slot's limit is
//                                             `quantity × bundles ordered` (Paket Hemat × 3 → A 3, B 6)
//   the-order-keeps-only-product-lines        the order saves product lines, nothing records that a bundle was used
//   a-borrowed-product-never-blocks-its-owner another team's product locked since it went into the bundle: its slot
//                                             shows unavailable on the order form, and is filled with another product,
//                                             up to `quantity × bundles ordered`
//
// Ground (root, from the test runner, once): a selling team V with its owner and a shop of the owner's; V's products
// A, B and C stocked in a warehouse W (W charges 10%, V returns to W); another selling team X with a product L, open
// when it went into a bundle. Two bundles of V, made by root:
//   13 ("10")   Paket Hemat = A × 1 + B × 2
//   14 ("11")   Paket Hemat = A × 1 + L × 2 (L is the given's Product 3) — then X locks L
//
// The WHEN, as the owner: the order form (/orders/new, W picked) → What is sold: Bundles → Add Bundle → the bundle →
// its Qty set to the bundles ordered → Create.
// How each then is read:
// - *the order gets 3 of Product 1 and 6 of Product 2* — with the bundle's Qty at 3 and NOTHING else touched, the order
//   saved lists A × 3 and B × 6. Its own owner test. Until #268 it was ❌ (test.fail): the Qty moved only the slots'
//   ceilings (1 / 3, 2 / 6), every slot kept ONE bundle's units, Create was not held, and the order was saved as A × 1,
//   B × 2. #268 (a-bundle-line-carries-its-quantity): the Qty scales every FULL slot to quantity × its per-bundle units,
//   and Create waits (`order-create-blocked-slots`) while any slot is short or over — read here after the scaling.
// - *the order keeps the products, not the bundle* — the order (its slots brought to 3 and 6 by hand, so it holds the
//   three bundles' goods) shows exactly two product lines, A × 3 and B × 6, and Paket Hemat nowhere on its page; the
//   OrderCreate sent product items only, with nothing naming the bundle.
// - *Product 3's slot shown unavailable* — L's slot is marked `Locked by its owner — fill this slot with something
//   else.`, holds no product and reads 0 / 2, while A's slot beside it holds A at 1 / 1 with no mark.
// - *the slot can be filled with another product, up to its quantity × the bundles ordered* — Substitute in L's slot →
//   the picker → C ticked: C sits in the slot at 2 (its rule), the slot reads 2 / 2 — the ceiling is 2 × 1 bundle — and
//   the order saved lists A × 1 and C × 2, no L.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-bdo-pass-1";

// The givens' cases, verbatim from bundle.md (its HTML stripped) — the marking script finds the tests by them.
const C13 = "Bundle 1 : Product 1 × 1, Product 2 × 2 · 3 bundles ordered";
const C14 = "Bundle 1 with Product 3 of Selling 2 · Product 3 locked by its owner now · 1 bundle ordered";
const GIVEN = "selling:owner wants to create an order";
const WHEN = "add bundle to order";
const PAKET = "Paket Hemat";

// The one role the givens name (e2e-tests-one-role).
type Role = { given: string; role: string; key: string };
const OWNER: Role = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "O" };

// Team codes "BDO" + V|W|X + the 6-digit SUFFIX (10), the shop's code "BDS" + the owner's key — no other spec's start so.
const V_CODE = `BDOV${SUFFIX}`;
const WH_CODE = `BDOW${SUFFIX}`;
const X_CODE = `BDOX${SUFFIX}`;
const user = (r: Role) => `e2ebndo${r.key.toLowerCase()}${SUFFIX}`;
const CATEGORY = `E2E BundleOrder Cat ${SUFFIX}`;

type Made = { id: string; part: string; name: string };

const ground = {
  v: "",
  x: "",
  products: {} as Record<string, Made>,
  users: {} as Record<string, string>,
  shops: {} as Record<string, string>,
  bundles: {} as Record<string, string>,
};

test.describe.configure({ timeout: 150_000 });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  const team = async (name: string, code: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);

  const category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: CATEGORY })).category.id);

  ground.v = await team(`E2E BundleOrder Seller ${SUFFIX}`, V_CODE, "TEAM_TYPE_SELLING");
  ground.x = await team(`E2E BundleOrder Other ${SUFFIX}`, X_CODE, "TEAM_TYPE_SELLING");
  const warehouse = await team(`E2E BundleOrder Gudang ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");
  const rack = String(
    (await asRoot("inventory.v1.RackService/RackCreate", { teamId: warehouse, code: `bdo-${SUFFIX}`, name: "E2E BundleOrder shelf" })).rack.id,
  );
  // The warehouse charges 10% of the goods; the seller returns to it (an order refuses a team with no return warehouse).
  await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: warehouse, feePercent: 10, minFee: 0 });
  await asRoot("selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", { teamId: ground.v, warehouseId: warehouse });

  const made = await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.v,
    username: user(OWNER),
    password: PASSWORD,
    name: `BundleOrder ${OWNER.given} ${SUFFIX}`,
    role: OWNER.role,
  });
  ground.users[OWNER.key] = String(made.user.id);

  // V pays its restock from an operational account of its own, bought from its own supplier.
  const account = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground.v,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E BundleOrder BCA ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `49${SUFFIX}03`,
        openingBalance: 10_000_000,
        openingOn: today(),
      })
    ).account.id,
  );
  const supplier = String((await asRoot("supplier.v1.SupplierService/SupplierCreate", { teamId: ground.v, name: `E2E BundleOrder Sup ${SUFFIX}` })).supplier.id);

  const product = async (key: string, teamId: string) => {
    const part = `BDO${key}${SUFFIX}`;
    const name = `E2E BundleOrder Produk ${key} ${SUFFIX}`;
    const created = await asRoot("product.v1.ProductService/ProductCreate", { teamId, productCodePart: part, name, categoryId: category, crossLocked: false });
    ground.products[key] = { id: String(created.product.id), part, name };
    return ground.products[key]!;
  };
  const a = await product("A", ground.v);
  const b = await product("B", ground.v);
  const c = await product("C", ground.v);
  const l = await product("L", ground.x);

  // A, B and C on W's shelf — given 13 takes A 3 + B 6 (and A 1 + B 2 for the ❌ check), given 14 A 1 + C 2.
  const counts: [Made, number][] = [
    [a, 20],
    [b, 30],
    [c, 10],
  ];
  const raised = (await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground.v,
    warehouseId: warehouse,
    financeAccountId: account,
    items: counts.map(([p, count]) => ({ productId: p.id, productCode: p.part, name: p.name, count, total: count * 10_000, supplierId: supplier })),
  })) as { request: { id: string; items: { id: string; productId: string }[] } };
  await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: warehouse,
    requestId: raised.request.id,
    lines: raised.request.items.map((it) => {
      const count = counts.find(([p]) => p.id === String(it.productId))![1];
      return { itemId: it.id, receivedCount: count, placements: [{ placementId: rack, quantity: count }] };
    }),
  });

  // The owner's shop, the owner on it.
  ground.shops[OWNER.key] = String(
    (
      await asRoot("selling.v1.ShopService/ShopCreate", {
        teamId: ground.v,
        name: `E2E BundleOrder Shop ${OWNER.key} ${SUFFIX}`,
        shopCode: `BDS${OWNER.key}${SUFFIX}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  await asRoot("selling.v1.ShopService/ShopUserAdd", { teamId: ground.v, shopId: ground.shops[OWNER.key], userId: ground.users[OWNER.key] });

  const bundle = async (lines: [Made, number][]) =>
    String(
      (await asRoot("product.v1.BundleService/BundleCreate", { teamId: ground.v, name: PAKET, lines: lines.map(([p, quantity]) => ({ productId: p.id, quantity })) }))
        .bundle.id,
    );
  // Given 13's bundle.
  ground.bundles["10"] = await bundle([
    [a, 1],
    [b, 2],
  ]);
  // Given 14's bundle — L was open to other teams when it went in.
  ground.bundles["11"] = await bundle([
    [a, 1],
    [l, 2],
  ]);
  // GIVEN 14 — X locks L now, after it went into the bundle.
  await asRoot("product.v1.ProductService/ProductUpdate", { teamId: ground.x, productId: l.id, crossLocked: true });
});

const product = (key: string) => ground.products[key]!;

// The marketplace's order date — today's cell, in the browser's own clock (order_selling_wants_to_create's).
async function pickOrderDate(page: Page) {
  await page.getByTestId("order-create-order-date").click();
  // Jakarta's day, never the browser's: the e2e PC's browser runs on UTC, a day behind from 00:00 to 07:00 WIB,
  // and the order form's calendar opens on Jakarta's day (todayWibDateInput).
  const day = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  await page.getByTestId("order-create-order-date-content").locator(`[data-part="table-cell-trigger"][data-value="${day}"]`).click();
  await page.keyboard.press("Escape");
}

// WHEN, its first half — the order form with W picked, What is sold: Bundles → Add Bundle → the given's Paket Hemat.
// Returns the added bundle's key (its slots' test ids carry it).
async function addBundle(page: Page, r: Role, given: string, lines: string): Promise<string> {
  const id = ground.bundles[given]!;

  await page.goto("/outbound/orders/new");
  await expect(page.getByTestId("order-create-page")).toBeVisible();
  await page.getByTestId("order-create-customer-name").fill(`E2E BundleOrder Buyer ${given} ${r.key}`);
  await openShops(page);
  await page.getByTestId(`shop-select-option-${ground.shops[r.key]}`).click();
  await pickTeam(page, page.getByTestId("order-warehouse"), WH_CODE);

  await page.getByTestId("order-contents-bundles").click();
  await expect(page.getByTestId("bundle-add")).toBeEnabled();
  await page.getByTestId("bundle-add").click();
  await expect(page.getByTestId("bundle-picker-dialog")).toBeVisible();
  await page.getByTestId("bundle-picker-search").fill(PAKET);
  const pick = page.getByTestId(`bundle-pick-${id}`);
  await expect(pick).toBeVisible();
  await expect(pick).toContainText(lines);
  await pick.locator('[data-part="control"]').click();
  await page.getByTestId("bundle-picker-confirm").click();

  const key = `${id}-1`;
  await expect(page.getByTestId(`bundle-${key}`)).toBeVisible();
  await expect(page.getByTestId(`bundle-${key}`)).toContainText(PAKET);

  return key;
}

// The bundle's Qty — how many bundles were ordered.
async function setBundles(page: Page, key: string, n: number) {
  const qty = page.getByTestId(`bundle-qty-${key}`);
  await qty.fill(String(n));
  await qty.press("Tab");
  await expect(qty).toHaveValue(String(n));
}

// WHEN, its last half — the marketplace side, the courier, Create. Returns the OrderCreate request and the order's id.
async function create(page: Page, ref: string): Promise<{ sent: any; orderId: string }> {
  await pickOrderDate(page);
  await page.getByTestId("order-marketplace-total").fill("300000");
  await page.getByTestId("order-external-ref-id").fill(ref);
  await page.getByTestId("shipment-channel-select").getByRole("combobox").click();
  await page.getByTestId("shipment-channel-option-jne").click();

  await expect(page.getByTestId("order-create-save")).toBeEnabled();
  const created = page.waitForResponse((q) => q.url().includes("OrderService/OrderCreate"));
  await page.getByTestId("order-create-save").click();
  const res = await created;
  expect(res.status(), "OrderCreate").toBe(200);
  await expect(page).toHaveURL(/\/orders\/\d+$/);
  await expect(page.getByTestId("order-detail-page")).toBeVisible();

  return { sent: res.request().postDataJSON(), orderId: /\/orders\/(\d+)$/.exec(page.url())![1]! };
}

// An order's lines on its page: exactly these products at these quantities (the qty is the row's 4th cell).
async function expectOrderLines(page: Page, orderId: string, want: [string, string][]) {
  await page.goto(`/outbound/orders/${orderId}`);
  await expect(page.getByTestId("order-detail-page")).toBeVisible();
  const lines = page.getByTestId("section-items").locator('[data-testid^="order-item-"]');
  await expect(lines).toHaveCount(want.length);
  for (const [key, qty] of want) {
    const row = lines.filter({ hasText: product(key).name });
    await expect(row).toHaveCount(1);
    await expect(row.locator(":scope > td").nth(3)).toHaveText(qty);
  }
}

// What OrderCreate sent: product items only, the given product → quantity, and nothing naming the bundle.
function expectSentProducts(sent: any, want: [string, number][]) {
  const items = (sent.items ?? []) as { productId: string; quantity: number }[];
  const byProduct = new Map<string, number>();
  for (const it of items) byProduct.set(String(it.productId), (byProduct.get(String(it.productId)) ?? 0) + Number(it.quantity));
  expect(Object.fromEntries(byProduct), "the items OrderCreate sent").toEqual(Object.fromEntries(want.map(([k, q]) => [product(k).id, q])));
  expect(Object.keys(sent).filter((k) => /bundle/i.test(k)), "a bundle field on OrderCreate").toEqual([]);
  expect(JSON.stringify(sent), "the bundle's name on OrderCreate").not.toContain(PAKET);
}

test.describe(`${GIVEN} (${C13})`, () => {
  test(`${OWNER.given} ${WHEN} (${C13})`, async ({ page }) => {
    const a = product("A");
    const b = product("B");

    await signInAs(page, user(OWNER), PASSWORD, ground.v);
    const key = await addBundle(page, OWNER, "10", `1 × ${a.name}, 2 × ${b.name}`);
    await expect(page.getByTestId(`slot-fill-${key}-${a.id}`)).toHaveText("1 / 1");
    await expect(page.getByTestId(`slot-fill-${key}-${b.id}`)).toHaveText("2 / 2");
    await setBundles(page, key, 3);

    await test.step("regression: 3 bundles ordered make the slots' ceilings 3 and 6, filled to them on the slots", async () => {
      await expect(page.getByTestId(`slot-fill-${key}-${a.id}`)).toHaveText(/ \/ 3$/);
      await expect(page.getByTestId(`slot-fill-${key}-${b.id}`)).toHaveText(/ \/ 6$/);
      // #268: a slot left short holds Create, with a line under it — gone once the slot is full again.
      await page.getByTestId(`slot-qty-${a.id}`).fill("2");
      await expect(page.getByTestId(`slot-fill-${key}-${a.id}`)).toHaveText("2 / 3");
      await expect(page.getByTestId("order-create-blocked-slots")).toBeVisible();
      await page.getByTestId(`slot-qty-${a.id}`).fill("3");
      await page.getByTestId(`slot-qty-${b.id}`).fill("6");
      await expect(page.getByTestId(`slot-fill-${key}-${a.id}`)).toHaveText("3 / 3");
      await expect(page.getByTestId(`slot-fill-${key}-${b.id}`)).toHaveText("6 / 6");
      await expect(page.getByTestId("order-create-blocked-slots")).toHaveCount(0);
    });

    const { sent, orderId } = await create(page, `BDO${SUFFIX}10${OWNER.key}`);

    await test.step("then: the order keeps the products, not the bundle", async () => {
      expectSentProducts(sent, [
        ["A", 3],
        ["B", 6],
      ]);
      await expectOrderLines(page, orderId, [
        ["A", "3"],
        ["B", "6"],
      ]);
      await expect(page.getByTestId("order-detail-page")).not.toContainText(PAKET);
    });
  });

  // Was ❌ until #268 — the bundle's Qty alone did not put 3 bundles' goods on the order (bundle.md's Errors entry).
  test(`${OWNER.given} ${WHEN} (${C13}) — the bundles ordered alone`, async ({ page }) => {
    const a = product("A");
    const b = product("B");

    await signInAs(page, user(OWNER), PASSWORD, ground.v);
    const key = await addBundle(page, OWNER, "10", `1 × ${a.name}, 2 × ${b.name}`);
    await setBundles(page, key, 3);
    // The Qty took: the full slots scaled with it, 3 / 3 and 6 / 6, and nothing holds Create.
    await expect(page.getByTestId(`slot-fill-${key}-${a.id}`)).toHaveText("3 / 3");
    await expect(page.getByTestId(`slot-fill-${key}-${b.id}`)).toHaveText("6 / 6");
    await expect(page.getByTestId("order-create-blocked-slots")).toHaveCount(0);

    const { sent, orderId } = await create(page, `BDO${SUFFIX}10F`);

    await test.step("then: the order gets 3 of Product 1 and 6 of Product 2", async () => {
      await expectOrderLines(page, orderId, [
        ["A", "3"],
        ["B", "6"],
      ]);
      expectSentProducts(sent, [
        ["A", 3],
        ["B", 6],
      ]);
    });
  });
});

test.describe(`${GIVEN} (${C14})`, () => {
  test(`${OWNER.given} ${WHEN} (${C14})`, async ({ page }) => {
    const a = product("A");
    const l = product("L");
    const c = product("C");

    await signInAs(page, user(OWNER), PASSWORD, ground.v);
    const key = await addBundle(page, OWNER, "11", a.name);
    await expect(page.getByTestId(`bundle-qty-${key}`)).toHaveValue("1");

    await test.step("then: Product 3's slot shown unavailable", async () => {
      const slot = page.getByTestId(`slot-${key}-${l.id}`);
      await expect(slot).toBeVisible();
      await expect(slot).toContainText(l.name);
      await expect(page.getByTestId(`slot-unavailable-${key}-${l.id}`)).toHaveText("Locked by its owner — fill this slot with something else.");
      await expect(page.getByTestId(`slot-fill-${key}-${l.id}`)).toHaveText("0 / 2");
      await expect(slot.locator('[data-testid^="slot-qty-"]')).toHaveCount(0);
      // A's slot beside it: A in it at 1 / 1, no mark.
      await expect(page.getByTestId(`slot-fill-${key}-${a.id}`)).toHaveText("1 / 1");
      await expect(page.getByTestId(`slot-qty-${a.id}`)).toHaveValue("1");
      await expect(page.getByTestId(`slot-unavailable-${key}-${a.id}`)).toHaveCount(0);
    });

    await test.step("then: the slot can be filled with another product, up to its quantity × the bundles ordered", async () => {
      const slot = page.getByTestId(`slot-${key}-${l.id}`);
      await slot.getByRole("button", { name: "Substitute" }).click();
      await expect(page.getByTestId("product-picker-dialog")).toBeVisible();
      await page.getByTestId("product-picker-search").fill(c.name);
      const option = page.getByTestId(`product-picker-option-${c.id}`);
      await expect(option).toBeVisible();
      // The CONTROL, as orders.spec.ts explains: Chakra's hidden input listens there, not on the row's centre.
      await option.locator('[data-part="control"]').click();
      await page.getByTestId("product-picker-confirm").click();

      // C stands in at the slot's rule; the ceiling is 2 × 1 bundle.
      await expect(slot).toContainText(c.name);
      await expect(page.getByTestId(`slot-qty-${c.id}`)).toHaveValue("2");
      await expect(page.getByTestId(`slot-fill-${key}-${l.id}`)).toHaveText("2 / 2");

      const { sent, orderId } = await create(page, `BDO${SUFFIX}11${OWNER.key}`);
      expectSentProducts(sent, [
        ["A", 1],
        ["C", 2],
      ]);
      await expectOrderLines(page, orderId, [
        ["A", "1"],
        ["C", "2"],
      ]);
      await expect(page.getByTestId("section-items")).not.toContainText(l.name);
    });
  });
});
