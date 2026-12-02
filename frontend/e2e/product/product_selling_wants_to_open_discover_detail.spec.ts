import { expect, test } from "@playwright/test";
import type { Page, Response } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { asRoot, signInAs, today } from "../shared/metric_ground";

// selling:owner wants to find products to sell — docs/acceptances/product/cross.md, *open discover product detail*, given
// 15. An acceptance has no test file of its own (docs/acceptances/guide.md): the WHEN is open discover product detail, so
// these checks sit beside the older regression product_selling_wants_to_see_discover_gallery_and_history.spec.ts (root-only, its
// own ground) in a file of the WHEN's own. One test.describe for the given, its case in parentheses VERBATIM, one
// `test.step("then: …")` per then.
//
// Realigned 2026-12-02 to ONE sample role (guide.md *e2e-tests-one-role*): given 15 is `e2e`, run as selling:owner only
// (the role its row names). Its selling:admin and selling:cs tests were removed. ⚠ No cheaper per-role test of this
// page's reads (DiscoverStockHistory, ProductSupplierGoods, ProductDailyMoves) was found in
// backend/cmd/app_development — cross_acceptance_test.go runs each `selling:all` role on ProductDiscover and
// DiscoverStockByIds only.
//
// The seed's words → this spec's data (root, from the test runner, once — the WHEN only reads):
//   Selling 1 = the viewer team V (`E2E DiscoverDetail Viewer`), its owner the person signed in;
//   Selling 2 = ANOTHER selling team X (`E2E DiscoverDetail Owner`: an operational account, a supplier, a shop);
//   Warehouse 1 / Warehouse 2 = warehouses A / B, a rack each;
//   Product 1 = X's product `E2E Discover DSE<SUFFIX> Kaos`: three pictures, markup 10%; 5 bought from X's supplier at
//   Rp 10.000 into A (cost Rp 10.000 in Warehouse 1), 3 at Rp 12.000 into B (Rp 12.000 in Warehouse 2), then an order of
//   X's own taking 2 at A — so today 8 came in and 2 went out, and A keeps 3 at Rp 10.000 (cross Rp 11.000), B 3 at
//   Rp 12.000 (cross Rp 13.200).
//
// The WHEN, as the owner: Discover searched to the product's own token, then its card's link — the page a person reaches.
// How each then is read there:
// - its photos = the gallery: the three thumbnails in order, the cover first and drawn (ProductByIds' IMAGES slice);
// - its cross price per warehouse = Harga per Gudang's `discover-stock-cross-<warehouse>` — A Rp 11.000, B Rp 13.200;
//   never its cost (no cost cell, no Rp 10.000 / Rp 12.000 anywhere on the page, no cost field in DiscoverStockByIds) or
//   its markup (no "10%", no "markup" on the page);
// - its stock history = Riwayat Stok (DiscoverStockHistory): the owner's three rows, units only — no Rp, no batch, no
//   supplier, buyer or shop name on screen, and no field past units, building and time on the wire;
// - its suppliers = Pemasok: X's supplier, 2 deliveries · 8 pcs — no cost cell, column or Rp, no cost on the wire;
// - its stock in and out per day = Keluar Masuk Harian: fourteen days, today +8 in, −2 out, 6 on hand.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-dsd-pass-1";

// The given's case, verbatim from cross.md — the marking script finds the test by it.
const C15 = "Product 1 of Selling 2 · cost Rp 10.000 in Warehouse 1 , Rp 12.000 in Warehouse 2 · markup 10%";
const GIVEN = "selling:owner wants to find products to sell";
const WHEN = "open discover product detail";

// Team codes "DSD" + V|X|A|B + the 6-digit SUFFIX (10) — no other spec's codes start "DSD".
const VIEWER_CODE = `DSDV${SUFFIX}`;
const X_CODE = `DSDX${SUFFIX}`;
const A_CODE = `DSDA${SUFFIX}`;
const B_CODE = `DSDB${SUFFIX}`;
// Selling 1's owner — the person signed in.
const OWNER = `e2edscdetailown${SUFFIX}`;
const VIEWER_NAME = `E2E DiscoverDetail Viewer ${SUFFIX}`;
const X_NAME = `E2E DiscoverDetail Owner ${SUFFIX}`;
const A_NAME = `E2E DiscoverDetail Gudang A ${SUFFIX}`;
const B_NAME = `E2E DiscoverDetail Gudang B ${SUFFIX}`;
const CATEGORY = `E2E DiscoverDetail Cat ${SUFFIX}`;
const SUPPLIER = `E2E DiscoverDetail Sup ${SUFFIX}`;
const SHOP = `E2E DiscoverDetail Shop ${SUFFIX}`;
const BUYER = `E2E DiscoverDetail Buyer ${SUFFIX}`;
// The product's search token — in its name and code, in no other spec's.
const TOKEN = `DSE${SUFFIX}`;
const NAME = `E2E Discover ${TOKEN} Kaos`;

// A small square of one colour, drawn by the browser with no network — each picture its own colour, so the order shows.
const square = (fill: string, size: number) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'><rect width='${size}' height='${size}' fill='${fill}'/></svg>`,
  )}`;
const PICTURES = ["#e11d48", "#4f46e5", "#059669"].map((fill) => ({ url: square(fill, 16), thumbnailUrl: square(fill, 8) }));

type Raised = { request: { id: string; items: { id: string; count: string | number }[] } };
type Movement = Record<string, unknown> & { id: string };

const ground = {
  team: "",
  x: "",
  a: "",
  b: "",
  rackA: "",
  rackB: "",
  supplier: "",
  product: "",
  code: "",
  // The owner's ledger, in its own order: the two receipts and the order's take.
  ownerRows: [] as Movement[],
};

// A ledger / goods / days answer's rows in its own order — `ids`, each looked up in the slice named `slice`.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function rowsOf(body: any, slice: string): Movement[] {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const map: Record<string, Record<string, unknown>> = body?.items?.find((item: any) => item[slice])?.[slice]?.mapData ?? {};

  return ((body?.ids ?? []) as string[]).map((id) => ({ ...(map[id] ?? {}), id }) as Movement);
}

// Every key anywhere in an answer.
function keysOf(v: unknown, out: string[] = []): string[] {
  if (v === null || typeof v !== "object") return out;
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    out.push(k);
    keysOf(x, out);
  }

  return out;
}

test.describe.configure({ timeout: 120_000 });
test.use({ timezoneId: "Asia/Jakarta" });

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const team = async (name: string, code: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);

  const category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: CATEGORY })).category.id);

  ground.team = await team(VIEWER_NAME, VIEWER_CODE, "TEAM_TYPE_SELLING");
  ground.x = await team(X_NAME, X_CODE, "TEAM_TYPE_SELLING");
  ground.a = await team(A_NAME, A_CODE, "TEAM_TYPE_WAREHOUSE");
  ground.b = await team(B_NAME, B_CODE, "TEAM_TYPE_WAREHOUSE");
  const rack = async (teamId: string, tail: string) =>
    String((await asRoot("inventory.v1.RackService/RackCreate", { teamId, code: `dsd-${tail}-${SUFFIX}`, name: `E2E DiscoverDetail ${tail}` })).rack.id);
  ground.rackA = await rack(ground.a, "a");
  ground.rackB = await rack(ground.b, "b");

  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.team,
    username: OWNER,
    password: PASSWORD,
    name: `DiscoverDetail selling:owner ${SUFFIX}`,
    role: "ROLE_SELLING_OWNER",
  });

  // X's operational account and its supplier — a restock is paid from the raising team's own.
  const account = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground.x,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E DiscoverDetail BCA ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `96${SUFFIX}01`,
        openingBalance: 10_000_000,
        openingOn: today(),
      })
    ).account.id,
  );
  await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
    teamId: ground.x,
    accountId: account,
    operational: true,
  });
  ground.supplier = String((await asRoot("supplier.v1.SupplierService/SupplierCreate", { teamId: ground.x, name: SUPPLIER })).supplier.id);

  const created = await asRoot("product.v1.ProductService/ProductCreate", {
    teamId: ground.x,
    productCodePart: TOKEN,
    name: NAME,
    categoryId: category,
    crossMarkupBps: 1000,
    images: PICTURES,
  });
  ground.product = String(created.product.id);
  ground.code = String(created.product.productCode);

  // A restock of `count` for `total` from X's supplier, counted whole onto the warehouse's rack.
  const receive = async (warehouse: string, rackId: string, count: number, total: number) => {
    const raised = (await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: ground.x,
      warehouseId: warehouse,
      financeAccountId: account,
      items: [{ productId: ground.product, productCode: TOKEN, name: NAME, count, total, supplierId: ground.supplier }],
    })) as Raised;
    await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
      teamId: warehouse,
      requestId: raised.request.id,
      lines: [{ itemId: raised.request.items[0]!.id, receivedCount: count, placements: [{ placementId: rackId, quantity: count }] }],
    });
  };
  await receive(ground.a, ground.rackA, 5, 50_000);
  await receive(ground.b, ground.rackB, 3, 36_000);

  // An order of X's own taking 2 at A: its shop (root a member), A's rate, X's return warehouse.
  const shop = String(
    (
      await asRoot("selling.v1.ShopService/ShopCreate", {
        teamId: ground.x,
        name: SHOP,
        shopCode: `DSDH${SUFFIX}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  await asRoot("selling.v1.ShopService/ShopUserAdd", { teamId: ground.x, shopId: shop, userId: ROOT_USER_ID });
  await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.a, feePercent: 1, minFee: 0 });
  await asRoot("selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", { teamId: ground.x, warehouseId: ground.a });
  await asRoot("selling.v1.OrderService/OrderCreate", {
    idempotencyKey: `e2e-dsd-${SUFFIX}`,
    // Every order names its courier (no-order-without-a-courier).
    shipmentChannelId: "1",
    teamId: ground.x,
    shopId: shop,
    warehouseId: ground.a,
    customerName: BUYER,
    platformTotal: 40_000,
    platformCreatedAtUnix: Math.floor(Date.now() / 1000),
    orderExternalRefId: `DSDR${SUFFIX}`,
    items: [{ productId: ground.product, productCode: ground.code, name: NAME, quantity: 2 }],
  });

  // The fold has the restocks and the order's take: today ends on 6 on hand, 2 out; the owner's ledger holds 3 rows.
  await expect
    .poll(
      async () => {
        const days = rowsOf(
          await asRoot("inventory.v1.InventoryService/ProductDailyMoves", {
            teamId: ground.x,
            filter: { productId: ground.product },
            dataRequest: ["PRODUCT_DAILY_MOVES_DATA_TYPE_DAY"],
          }),
          "day",
        );

        return `${days[0]?.inUnits ?? 0} ${days[0]?.outUnits ?? 0} ${days[0]?.onHand ?? 0}`;
      },
      { timeout: 45_000 },
    )
    .toBe("8 2 6");

  ground.ownerRows = rowsOf(
    await asRoot("inventory.v1.InventoryService/OwnerStockHistory", {
      teamId: ground.x,
      filter: { productId: ground.product, warehouseId: "0" },
      dataRequest: ["OWNER_STOCK_HISTORY_DATA_TYPE_MOVEMENT"],
      page: { page: 1, limit: 50 },
    }),
    "movement",
  );
  expect(ground.ownerRows, JSON.stringify(ground.ownerRows)).toHaveLength(3);
});

// A response of `method` asked by the viewer team — optionally with a check on its request body.
const answerOf =
  (method: string, check: (asked: Record<string, unknown>) => boolean = () => true) =>
  (r: Response) => {
    if (!r.url().includes(method)) return false;
    const asked = JSON.parse(r.request().postData() ?? "{}");

    return String(asked.teamId) === ground.team && check(asked);
  };

// The picture an <img> draws once loaded — 0 while it has not.
const drawn = (page: Page, testId: string) =>
  expect.poll(() =>
    page.getByTestId(testId).evaluate((el) => ((el as HTMLImageElement).complete ? (el as HTMLImageElement).naturalWidth : 0)),
  );

test.describe(`${GIVEN} (${C15})`, () => {
  test(`selling:owner ${WHEN} (${C15})`, async ({ page }) => {
    // Every DiscoverStockByIds answer the page reads, to prove none carries a cost.
    const stockAnswers: unknown[] = [];
    page.on("response", async (res) => {
      if (!answerOf("InventoryService/DiscoverStockByIds")(res)) return;
      stockAnswers.push(await res.json().catch(() => null));
    });

    // WHEN — Discover as the owner, searched to the product, then its card's link.
    await signInAs(page, OWNER, PASSWORD, ground.team);
    await page.goto(`/products/discover?q=${TOKEN}`);
    await expect(page.getByTestId("discover-page")).toBeVisible();
    await expect(page.getByTestId("team-switcher")).toContainText(VIEWER_NAME);
    const gallery = page.waitForRequest(
      (q) => q.url().includes("ProductService/ProductByIds") && (q.postData() ?? "").includes("PRODUCT_BY_IDS_DATA_TYPE_IMAGES"),
    );
    await page.getByTestId(`discover-open-${ground.code}`).click();
    await expect(page).toHaveURL(new RegExp(`/products/discover/${ground.product}$`));
    const detail = page.getByTestId("discover-detail-page");
    await expect(detail).toBeVisible();
    await expect(page.getByTestId("discover-detail-owner")).toContainText(X_NAME);

    await test.step("then: its photos", async () => {
      const asked = JSON.parse((await gallery).postData() ?? "{}");
      expect(asked.teamId).toBe(ground.team);
      expect(asked.filter.ids).toEqual([ground.product]);

      // Three thumbnails, in the gallery's order; the first picture shown is the cover, drawn.
      for (const [i, picture] of PICTURES.entries()) {
        await expect.soft(page.getByTestId(`discover-detail-thumb-${i}`).locator("img")).toHaveAttribute("src", picture.thumbnailUrl);
      }
      await expect.soft(page.getByTestId(`discover-detail-thumb-${PICTURES.length}`)).toHaveCount(0);
      await expect.soft(page.getByTestId("discover-detail-image-0")).toHaveAttribute("src", PICTURES[0]!.url);
      await drawn(page, "discover-detail-image-0").toBeGreaterThan(0);
      await expect.soft(page.getByTestId("discover-detail-no-images")).toHaveCount(0);
    });

    await test.step("then: its cross price per warehouse, never its cost or its markup", async () => {
      // Harga per Gudang: each warehouse its own ready stock and its own cross price — its cost with 10% on top.
      const price = page.getByTestId("dd-section-price");
      await expect.soft(price.getByTestId(`discover-stock-cross-${ground.a}`)).toHaveText(/^Rp\s?11\.000$/);
      await expect.soft(price.getByTestId(`discover-stock-cross-${ground.b}`)).toHaveText(/^Rp\s?13\.200$/);
      await expect.soft(price.getByTestId(`discover-stock-ready-${ground.a}`)).toHaveText(/(^|\D)3 pcs/);
      await expect.soft(price.getByTestId(`discover-stock-ready-${ground.b}`)).toHaveText(/(^|\D)3 pcs/);
      // Info's cross price is the two warehouses' range.
      await expect.soft(page.getByTestId("discover-detail-cross")).toContainText(/Rp\s?11\.000 – Rp\s?13\.200/);

      // Never the cost: no cost cell, no cost row, and neither warehouse's cost anywhere on the page.
      await expect.soft(page.locator('[data-testid^="discover-stock-cost-"]')).toHaveCount(0);
      await expect.soft(page.getByTestId("discover-detail-cost")).toHaveCount(0);
      const text = await detail.innerText();
      expect.soft(text, "a cost on the page").not.toMatch(/Rp\s?10\.000|Rp\s?12\.000/);
      // Never the markup: no percentage and no markup on the page.
      expect.soft(text, "the markup on the page").not.toMatch(/\d\s?%|markup/i);
      // …nor a cost on the wire.
      expect(stockAnswers.length, "DiscoverStockByIds answered").toBeGreaterThan(0);
      expect.soft(keysOf(stockAnswers).filter((k) => /cost|markup/i.test(k))).toEqual([]);
    });

    await test.step("then: its stock history, without prices or names", async () => {
      const answered = page.waitForResponse(answerOf("InventoryService/DiscoverStockHistory"));
      await page.getByTestId("dd-tab-history").click();
      const body = await (await answered).json();
      const history = page.getByTestId("dd-history");
      await expect(history).toBeVisible();

      // The owner's three rows, in its own order — two receipts and the order's take — each in its building with the
      // owner's balance there after it.
      const rows = history.locator('[data-testid^="pd-history-row-"]');
      await expect.soft(rows).toHaveCount(3);
      expect.soft(rowsOf(body, "movement").map((m) => m.id)).toEqual(ground.ownerRows.map((m) => m.id));
      const expected: Record<string, [string, RegExp, string]> = {};
      for (const m of ground.ownerRows) {
        const where = String(m.warehouseId) === ground.a ? A_NAME : B_NAME;
        const delta = Number(m.delta);
        expected[m.id] = [where, new RegExp(`^${delta > 0 ? "\\+" : "-"}${Math.abs(delta)}$`), String(m.balance)];
      }
      // +5 → 5 in A, +3 → 3 in B, −2 → 3 in A.
      expect.soft(Object.values(expected).map(([w, d, b]) => `${w === A_NAME ? "A" : "B"} ${d.source} ${b}`).sort()).toEqual(
        ["A ^-2$ 3", "A ^\\+5$ 5", "B ^\\+3$ 3"].sort(),
      );
      for (const [id, [where, delta, balance]] of Object.entries(expected)) {
        const cells = history.getByTestId(`pd-history-row-${id}`).locator("td");
        await expect.soft(cells.nth(2)).toHaveText(where);
        await expect.soft(cells.nth(3)).toHaveText(delta);
        await expect.soft(cells.nth(4)).toHaveText(balance);
      }

      // Waktu · Transaksi · Gudang · Perubahan · Sesudahnya — no price and no name: no Rp, no batch, no supplier, buyer
      // or shop on screen…
      await expect.soft(history.locator("th")).toHaveCount(5);
      await expect.soft(history).not.toContainText("Rp");
      for (const name of [SUPPLIER, BUYER, SHOP, `DSDR${SUFFIX}`]) await expect.soft(history).not.toContainText(name);
      // …and nothing past units, building and time on the wire.
      const allowed = ["id", "productId", "warehouseId", "kind", "delta", "balance", "createdAtUnix"];
      for (const m of rowsOf(body, "movement")) {
        expect.soft(Object.keys(m).filter((k) => !allowed.includes(k)), `row ${m.id}`).toEqual([]);
      }
      expect.soft(keysOf(body).filter((k) => /price|value|cost|amount|actor|user|name|reason|ref/i.test(k))).toEqual([]);
    });

    await test.step("then: its suppliers, without costs", async () => {
      const answered = page.waitForResponse(answerOf("InventoryService/ProductSupplierGoods"));
      await page.getByTestId("dd-tab-suppliers").click();
      const body = await (await answered).json();
      const panel = page.getByTestId("dd-panel-suppliers");

      // X's supplier, named (a live supplier's name opens its discover page), with its keeper team under it, its two
      // deliveries and their 8 units.
      const rows = panel.locator('[data-testid^="pd-supplier-row-"]');
      await expect.soft(rows).toHaveCount(1);
      const row = panel.locator(`[data-testid^="pd-supplier-row-"][data-supplier-id="${ground.supplier}"]`);
      await expect.soft(row.getByTestId(`supplier-open-${ground.supplier}`)).toHaveText(SUPPLIER);
      await expect.soft(row).toContainText(X_NAME);
      await expect.soft(row.locator('[data-testid^="pd-supplier-deliveries-"]')).toHaveText("2");
      await expect.soft(row.locator('[data-testid^="pd-supplier-units-"]')).toHaveText(/(^|\D)8 pcs/);

      // No cost: no cell, no column, no Rp — and none on the wire.
      await expect.soft(panel.locator('[data-testid^="pd-supplier-cost-"]')).toHaveCount(0);
      await expect.soft(panel.getByRole("columnheader", { name: /cost/i })).toHaveCount(0);
      await expect.soft(panel).not.toContainText("Rp");
      expect.soft(rowsOf(body, "goods")).toHaveLength(1);
      expect.soft(keysOf(body).filter((k) => /cost|price|value|amount/i.test(k))).toEqual([]);
    });

    await test.step("then: its stock in and out per day", async () => {
      const answered = page.waitForResponse(answerOf("InventoryService/ProductDailyMoves"));
      await page.getByTestId("dd-tab-daily").click();
      await answered;
      const panel = page.getByTestId("dd-panel-daily");
      await expect(panel.getByTestId("pd-daily-table")).toBeVisible();

      // Fourteen days, today first: 8 in, 2 out, 6 on hand — and nothing earlier (the product was made today).
      await expect.soft(panel.locator('[data-testid^="pd-daily-row-"]')).toHaveCount(14);
      await expect.soft(panel.getByTestId("pd-daily-row-0")).toHaveAttribute("data-day", today());
      await expect.soft(panel.getByTestId("pd-daily-in-0")).toHaveText(/^\+8 pcs$/);
      await expect.soft(panel.getByTestId("pd-daily-out-0")).toHaveText(/^[−-]2 pcs$/);
      await expect.soft(panel.getByTestId("pd-daily-balance-0")).toHaveText(/^6 pcs$/);
      await expect.soft(panel.getByTestId("pd-daily-in-1")).toHaveText("—");
      await expect.soft(panel.getByTestId("pd-daily-out-1")).toHaveText("—");
      await expect.soft(panel.getByTestId("pd-daily-balance-1")).toHaveText(/^0 pcs$/);
      // Units only.
      await expect.soft(panel).not.toContainText("Rp");
    });
  });
});
