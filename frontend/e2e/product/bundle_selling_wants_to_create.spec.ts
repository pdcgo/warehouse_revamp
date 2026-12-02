import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { asRoot, signInAs, today } from "../shared/metric_ground";
import { pickTeam } from "../shared/pickers";

// selling:owner wants to sell products as a package — docs/acceptances/product/bundle.md, *create bundle* (section
// *set up*, given 1) and *add products to bundle* (section *ready stock*, given 15). An acceptance has no test file of
// its own (docs/acceptances/guide.md): the WHEN is create bundle, so these checks sit in a file of the WHEN's own beside
// the older root-only regression bundle_selling_wants_to_manage.spec.ts (its own ground).
//
// Realigned 2026-12-02 to ONE sample role (guide.md e2e-tests-one-role). The `e2e` givens here, each as its one role:
//   1    selling:owner — create bundle; its step for given 2's then (*can be chosen when making an order*) stays in it
//   15   selling:owner — add products to bundle, its own describe at the foot of this file
// Removed: the selling:admin and selling:cs runs of given 1, and the tests of the givens now typed `unittest` — each is
// checked now in backend/cmd/app_development/bundle_acceptance_test.go:
//   2    selling:all, can be chosen when making an order        TestBundleAcceptance_2_ChosenWhenMakingAnOrder
//   3    Product 3 of Selling 2, open to other teams            TestBundleAcceptance_3_AnOpenBorrowedProductIsAdded
//   4    Product 3 of Selling 2, locked by its owner            TestBundleAcceptance_4_ALockedBorrowedProductIsRefused
//   5    name Bundle 1 already used by another bundle           TestBundleAcceptance_5_ANameMayRepeat
// One test.describe per given, its case in parentheses in the doc's seed words, one `test.step("then: …")` per then.
//
// The doc's seed words → this spec's data (the data keeps its own names):
//   given 1    Selling 1 = team V (BNCV…), its owner signed in   Bundle 1 = the name Paket Hemat
//              Product 1 = V's product A (BNA…A)                 Product 2 = V's product B (BNA…B)
//              (the order form's warehouse W, BNCW…, is no seed word of the given — the form needs one)
//   given 15   the seed's own names, in teams of their own (its block below)
//
// Ground for given 1 (root, from the test runner, once): a selling team V with its owner, its own products A and B; a
// warehouse W with its fee set, for the order form.
//
// The WHEN, given 1: the owner's Bundles → New Bundle form, the products ticked in the form's product picker (My
// Product), Save — the bundle's id from the BundleCreate answer.
// How each then is read:
// - *shown on Bundles with its 2 products* — the owner's /products/bundles: the row `bundle-row-<id>` named Paket
//   Hemat, its lines cell reading `1 × A · 2 × B`, and the BundleCreate request carrying exactly A × 1, B × 2.
// - *can be chosen when making an order* (given 2's then) — /orders/new, warehouse W, What is sold → Bundles, Add
//   Bundle: the picker lists it (its row reads 1 × A, 2 × B), ticked and confirmed it lands on the form as
//   `bundle-<id>-1`, its slots filled A 1 / 1 and B 2 / 2.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-bnc-pass-1";

// Given 1's case, verbatim from bundle.md — the marking script finds the test by it. In the seed's names: Bundle 1 =
// Paket Hemat, Product 1 = product A, Product 2 = product B (the data keeps its names).
const C1 = "name Bundle 1 · Product 1 × 1 · Product 2 × 2";
const GIVEN = "selling:owner wants to sell products as a package";
const WHEN = "create bundle";
const PAKET = "Paket Hemat";

// The one role given 1 names (e2e-tests-one-role).
type Role = { given: string; role: string; key: string };
const OWNER: Role = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "O" };

// Team codes "BNC" + V|W + the 6-digit SUFFIX (10) — no other spec's codes start "BNC".
const V_CODE = `BNCV${SUFFIX}`;
const WH_CODE = `BNCW${SUFFIX}`;
const user = (r: Role) => `e2ebndcr${r.key.toLowerCase()}${SUFFIX}`;
const CATEGORY = `E2E BundleCreate Cat ${SUFFIX}`;
// Given 1's search token — in both its products' names and codes, in no other spec's.
const T1 = `BNA${SUFFIX}`;

type Made = { id: string; name: string };

const ground = {
  v: "",
  products: {} as Record<string, Made>,
};

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const team = async (name: string, code: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);

  const category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: CATEGORY })).category.id);
  const product = async (key: string, teamId: string, part: string, name: string, locked: boolean) => {
    const created = await asRoot("product.v1.ProductService/ProductCreate", {
      teamId,
      productCodePart: part,
      name,
      categoryId: category,
      crossLocked: locked,
    });
    ground.products[key] = { id: String(created.product.id), name };
  };

  ground.v = await team(`E2E BundleCreate Seller ${SUFFIX}`, V_CODE, "TEAM_TYPE_SELLING");
  const warehouse = await team(`E2E BundleCreate Gudang ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");
  // A warehouse with no rate takes no orders (a-warehouse-with-no-rate-takes-no-orders) — the form is only filled here,
  // never sent, but the band then reads as a usable warehouse.
  await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: warehouse, feePercent: 10, minFee: 0 });

  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.v,
    username: user(OWNER),
    password: PASSWORD,
    name: `BundleCreate ${OWNER.given} ${SUFFIX}`,
    role: OWNER.role,
  });

  // V's own products A and B — given 1's Product 1 and Product 2.
  await product("A", ground.v, `${T1}A`, `E2E BundleCreate ${T1} Produk A`, false);
  await product("B", ground.v, `${T1}B`, `E2E BundleCreate ${T1} Produk B`, false);
});

const product = (key: string) => ground.products[key]!;

// WHEN, its first half — the owner's Bundles → New Bundle, the name typed (given 15 names none: only its products are
// picked).
async function openForm(page: Page, name?: string) {
  await page.goto("/products/bundles");
  await expect(page.getByTestId("bundles-page")).toBeVisible();
  await page.getByTestId("open-create-bundle").click();
  await expect(page).toHaveURL(/\/products\/bundles\/new$/);
  await expect(page.getByTestId("bundle-create-page")).toBeVisible();
  if (name !== undefined) await page.getByTestId("bundle-name").fill(name);
}

// The form's product picker on a tab, searched to a token — waits for the answer that searched it.
async function openPicker(page: Page, tab: "own" | "other", token: string) {
  await page.getByTestId("bundle-pick-products").click();
  await expect(page.getByTestId("product-picker-dialog")).toBeVisible();
  if (tab === "other") await page.getByTestId("product-picker-tab-other").click();
  const read = tab === "other" ? "ProductService/ProductDiscover" : "ProductService/ProductList";
  const answered = page.waitForResponse((q) => q.url().includes(read) && (q.request().postData() ?? "").includes(token));
  await page.getByTestId("product-picker-search").fill(token);

  return answered;
}

async function tick(page: Page, ids: string[]) {
  for (const id of ids) {
    const option = page.getByTestId(`product-picker-option-${id}`);
    await expect(option).toBeVisible();
    // The CONTROL, as orders.spec.ts explains: Chakra's hidden input listens there, not on the row's centre.
    await option.locator('[data-part="control"]').click();
  }
  await page.getByTestId("product-picker-confirm").click();
}

// WHEN, its last half — Save: the BundleCreate answer, the lines it sent, and the bundle's own page.
async function save(page: Page): Promise<{ id: string; lines: string[] }> {
  const answered = page.waitForResponse((q) => q.url().includes("BundleService/BundleCreate"));
  await page.getByTestId("bundle-save").click();
  const res = await answered;
  expect(res.status(), "BundleCreate").toBe(200);
  const id = String((await res.json()).bundle.id);
  const sent = res.request().postDataJSON() as { lines: { productId: string; quantity: number }[] };
  await expect(page).toHaveURL(new RegExp(`/products/bundles/${id}$`));

  return { id, lines: sent.lines.map((l) => `${l.productId}×${l.quantity}`) };
}

// A Bundles row's name — the first cell's bold line.
const rowName = (page: Page, id: string) => page.getByTestId(`bundle-row-${id}`).locator("td").first().locator("p").first();

test.describe(`${GIVEN} (${C1})`, () => {
  test(`${OWNER.given} ${WHEN} (${C1})`, async ({ page }) => {
    const a = product("A");
    const b = product("B");

    await signInAs(page, user(OWNER), PASSWORD, ground.v);
    await openForm(page, PAKET);
    await openPicker(page, "own", T1);
    await tick(page, [a.id, b.id]);
    await expect(page.getByTestId("bundle-line-0")).toContainText(a.name);
    await expect(page.getByTestId("bundle-line-1")).toContainText(b.name);
    // B × 2 — one more on its line.
    await page.getByTestId("bundle-line-1-quantity-plus").click();
    await expect(page.getByTestId("bundle-line-1-quantity")).toHaveValue("2");
    const made = await save(page);
    await expect(page.getByTestId("bundle-detail-title")).toHaveText(PAKET);

    await test.step("then: the bundle shown on Bundles with its 2 products: Product 1 × 1, Product 2 × 2", async () => {
      // Product 1 = a, Product 2 = b.
      expect(made.lines, "the lines saved").toEqual([`${a.id}×1`, `${b.id}×2`]);
      await page.goto("/products/bundles");
      await expect(page.getByTestId(`bundle-row-${made.id}`)).toBeVisible();
      await expect(rowName(page, made.id)).toHaveText(PAKET);
      await expect(page.getByTestId(`bundle-row-${made.id}-lines`)).toHaveText(`1 × ${a.name} · 2 × ${b.name}`);
    });

    await test.step("then: can be chosen when making an order", async () => {
      await page.goto("/orders/new");
      await expect(page.getByTestId("order-create-page")).toBeVisible();
      await pickTeam(page, page.getByTestId("order-warehouse"), WH_CODE);
      await page.getByTestId("order-contents-bundles").click();
      await expect(page.getByTestId("bundle-add")).toBeEnabled();
      await page.getByTestId("bundle-add").click();
      await expect(page.getByTestId("bundle-picker-dialog")).toBeVisible();
      await page.getByTestId("bundle-picker-search").fill(PAKET);

      const pick = page.getByTestId(`bundle-pick-${made.id}`);
      await expect(pick).toBeVisible();
      await expect(pick).toContainText(`1 × ${a.name}, 2 × ${b.name}`);
      await pick.locator('[data-part="control"]').click();
      await page.getByTestId("bundle-picker-confirm").click();

      const key = `${made.id}-1`;
      await expect(page.getByTestId(`bundle-${key}`)).toContainText(PAKET);
      await expect(page.getByTestId(`slot-${key}-${a.id}`)).toContainText(a.name);
      await expect(page.getByTestId(`slot-fill-${key}-${a.id}`)).toHaveText("1 / 1");
      await expect(page.getByTestId(`slot-${key}-${b.id}`)).toContainText(b.name);
      await expect(page.getByTestId(`slot-fill-${key}-${b.id}`)).toHaveText("2 / 2");
    });
  });
});

// ── Given 15 — docs/acceptances/product/bundle.md, section *ready stock*, the when *add products to bundle* ──────────
// What the product picker's Siap (ready) shows while a bundle's products are picked. A bundle has no warehouse, so Siap
// is every warehouse's shelf stock together, as an order would find it — another team's product included (owner,
// 2026-12-01, "A": StockAvailability summed over the warehouses). test_type `e2e`, ONE role — the given's
// selling:owner (e2e-tests-one-role).
//
// Ground (root, once), the seed's names in teams of their own (a team's and a product's name may repeat; the codes and
// the username carry SUFFIX): Selling 1 with its owner — the person signed in — and Product 1; Selling 2 with Product 3,
// open to other teams; Warehouse 1 and Warehouse 2, a rack each. Selling 1 restocks Product 1 into both (4 at
// Warehouse 1, 3 at Warehouse 2) and Selling 2 restocks Product 3 into Warehouse 1 (5); each warehouse accepts every
// unit onto its rack. StockAvailability, asked per warehouse as Selling 1, proves the ground before the check.
// The WHEN: the owner's Bundles → New Bundle → Add Products (`bundle-pick-products`), searched to the product's code;
// the row's Siap cell is `product-picker-ready-<id>`:
//   then: Product 1 ready shown as Warehouse 1 and Warehouse 2 together — My Product tab: 7 (4 + 3)
//   then: Product 3 ready shown as on the shelf at Warehouse 1        — Other Product tab: 5
// 🚧 both: the bundle form gives AllProductPicker no warehouse (pages/bundle-edit/index.tsx), so Siap reads "—". One
// test.fail test per then, and test.fail is called only once the ground and the picker's row are proven — anything
// before it fails loud, so the expected failure can only be the then's own read. The figure is matched as the whole
// number 7 / 5 within the cell (a unit beside it still passes, 17 or 70 do not).

const C15 = "Product 1 in stock at Warehouse 1 and Warehouse 2 · Product 3 of Selling 2 , open to other teams, in stock at Warehouse 1";
const GIVEN15 = "selling:owner wants to sell products as a package";
const WHEN15 = "add products to bundle";
const UNBUILT15 =
  "🚧 unimplemented — the bundle form gives AllProductPicker no warehouse (pages/bundle-edit/index.tsx), so Siap reads — " +
  "instead of every warehouse's shelf stock summed (bundle.md given 15, owner 2026-12-01 A)";
// Team codes "BN5" + S|T|W|X + SUFFIX (10 characters) — no other spec's codes start "BN5".
const S15 = {
  selling1: `BN5S${SUFFIX}`,
  selling2: `BN5T${SUFFIX}`,
  warehouse1: `BN5W${SUFFIX}`,
  warehouse2: `BN5X${SUFFIX}`,
  owner: `e2ebnd5o${SUFFIX}`,
  p1: `BN5P1${SUFFIX}`,
  p3: `BN5P3${SUFFIX}`,
};
const READY15 = { p1w1: 4, p1w2: 3, p3w1: 5 };

test.describe(`${GIVEN15} (${C15})`, () => {
  const g15 = { selling1: "", w1: "", w2: "", p1: "", p3: "" };

  test.beforeAll(async () => {
    test.setTimeout(180_000);
    const team = async (name: string, code: string, type: string) =>
      String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);
    const category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E BundleReady Cat ${SUFFIX}` })).category.id);

    g15.selling1 = await team("Selling 1", S15.selling1, "TEAM_TYPE_SELLING");
    const selling2 = await team("Selling 2", S15.selling2, "TEAM_TYPE_SELLING");
    g15.w1 = await team("Warehouse 1", S15.warehouse1, "TEAM_TYPE_WAREHOUSE");
    g15.w2 = await team("Warehouse 2", S15.warehouse2, "TEAM_TYPE_WAREHOUSE");
    const rack = async (warehouse: string, n: number) =>
      String((await asRoot("inventory.v1.RackService/RackCreate", { teamId: warehouse, code: `bn5-${n}-${SUFFIX}`, name: `Rack ${n}` })).rack.id);
    const racks: Record<string, string> = { [g15.w1]: await rack(g15.w1, 1), [g15.w2]: await rack(g15.w2, 2) };

    await asRoot("user.v1.UserService/CreateUser", {
      teamId: g15.selling1,
      username: S15.owner,
      password: PASSWORD,
      name: `BundleReady owner ${SUFFIX}`,
      role: "ROLE_SELLING_OWNER",
    });

    const product = async (teamId: string, part: string, name: string) =>
      String(
        (await asRoot("product.v1.ProductService/ProductCreate", { teamId, productCodePart: part, name, categoryId: category, crossLocked: false }))
          .product.id,
      );
    g15.p1 = await product(g15.selling1, S15.p1, "Product 1");
    g15.p3 = await product(selling2, S15.p3, "Product 3");

    // Each selling team pays its restocks from an operational account of its own, bought from its own supplier.
    const buyer = async (teamId: string, n: string) => {
      const account = String(
        (
          await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
            teamId,
            type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
            provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
            name: "Account 1",
            holderName: "E2E",
            accountNumber: `55${SUFFIX}${n}`,
            openingBalance: 10_000_000,
            openingOn: today(),
          })
        ).account.id,
      );
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", { teamId, accountId: account, operational: true });
      const supplier = String((await asRoot("supplier.v1.SupplierService/SupplierCreate", { teamId, name: `E2E BundleReady Sup ${n} ${SUFFIX}` })).supplier.id);
      return { account, supplier };
    };
    const b1 = await buyer(g15.selling1, "01");
    const b2 = await buyer(selling2, "02");

    // A restock raised by the product's team into one warehouse, accepted there in full onto its rack.
    const stock = async (
      teamId: string,
      by: { account: string; supplier: string },
      warehouse: string,
      productId: string,
      part: string,
      name: string,
      count: number,
    ) => {
      const raised = (await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
        teamId,
        warehouseId: warehouse,
        financeAccountId: by.account,
        items: [{ productId, productCode: part, name, count, total: count * 10_000, supplierId: by.supplier }],
      })) as { request: { id: string; items: { id: string }[] } };
      await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
        teamId: warehouse,
        requestId: raised.request.id,
        lines: raised.request.items.map((it) => ({
          itemId: it.id,
          receivedCount: count,
          placements: [{ placementId: racks[warehouse], quantity: count }],
        })),
      });
    };
    await stock(g15.selling1, b1, g15.w1, g15.p1, S15.p1, "Product 1", READY15.p1w1);
    await stock(g15.selling1, b1, g15.w2, g15.p1, S15.p1, "Product 1", READY15.p1w2);
    await stock(selling2, b2, g15.w1, g15.p3, S15.p3, "Product 3", READY15.p3w1);
  });

  // What a pick at one warehouse would find, as Selling 1 asks it — the ground, before the check.
  async function availableAt(warehouseId: string): Promise<Record<string, number>> {
    const res = (await asRoot("inventory.v1.InventoryService/StockAvailability", {
      teamId: g15.selling1,
      warehouseId,
      productIds: [g15.p1, g15.p3],
    })) as { items?: { productId: string; available?: string | number }[] };
    return Object.fromEntries((res.items ?? []).map((it) => [String(it.productId), Number(it.available ?? 0)]));
  }

  // The given on the server, then the WHEN up to the product's row in the picker — everything test.fail must not cover.
  async function pickerRow(page: Page, tab: "own" | "other", code: string, productId: string) {
    const w1 = await availableAt(g15.w1);
    const w2 = await availableAt(g15.w2);
    expect(w1[g15.p1] ?? 0, "Product 1 on Warehouse 1's shelf").toBe(READY15.p1w1);
    expect(w2[g15.p1] ?? 0, "Product 1 on Warehouse 2's shelf").toBe(READY15.p1w2);
    expect(w1[g15.p3] ?? 0, "Product 3 on Warehouse 1's shelf").toBe(READY15.p3w1);
    expect(w2[g15.p3] ?? 0, "Product 3 nowhere else").toBe(0);

    await signInAs(page, S15.owner, PASSWORD, g15.selling1);
    await openForm(page);
    await (await openPicker(page, tab, code)).finished();
    await expect(page.getByTestId(`product-picker-tab-${tab}`)).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId(`product-picker-option-${productId}`)).toBeVisible();
    const ready = page.getByTestId(`product-picker-ready-${productId}`);
    await expect(ready).toBeVisible();

    return ready;
  }

  test(`selling:owner ${WHEN15} (${C15}) — Product 1`, async ({ page }) => {
    const ready = await pickerRow(page, "own", S15.p1, g15.p1);
    test.fail(true, UNBUILT15);
    await test.step("then: Product 1 ready shown as Warehouse 1 and Warehouse 2 together", async () => {
      await expect(ready).toHaveText(new RegExp(`(^|\\D)${READY15.p1w1 + READY15.p1w2}(\\D|$)`));
    });
  });

  test(`selling:owner ${WHEN15} (${C15}) — Product 3`, async ({ page }) => {
    const ready = await pickerRow(page, "other", S15.p3, g15.p3);
    test.fail(true, UNBUILT15);
    await test.step("then: Product 3 ready shown as on the shelf at Warehouse 1", async () => {
      await expect(ready).toHaveText(new RegExp(`(^|\\D)${READY15.p3w1}(\\D|$)`));
    });
  });
});
