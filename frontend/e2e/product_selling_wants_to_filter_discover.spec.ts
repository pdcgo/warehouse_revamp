import { expect, test } from "@playwright/test";
import type { Page, Request } from "@playwright/test";
import { ROOT_USER_ID } from "./global-setup";
import { asRoot, signInAs, today } from "./metric_ground";
import { pickTeam } from "./pickers";

// selling:all wants to find products to sell — docs/acceptances/product/cross.md, *filter discover product*, givens 2–3
// (the division) and 5–12 (discover product). An acceptance has no test file of its own (docs/acceptances/guide.md): the
// WHEN is filter discover product, so these checks sit in a file of the WHEN's own, beside open discover product's
// (product_selling_wants_to_open_discover.spec.ts) and the older root-only regression the_discover_cards.spec.ts. One
// test.describe per given, its case in parentheses VERBATIM, a test per role the given names (selling:owner,
// selling:admin, selling:cs — `selling:all`), one `test.step("then: …")` per then.
//
// Ground (root, from the test runner, once — the WHEN only reads, so every role shares it): a selling team V (a person of
// every selling role — the viewer, which owns given 7's own product), two OTHER selling teams X and Y (an operational
// account and a supplier each), a selling team named Melati (given 6), a warehouse W (= warehouse A) and a warehouse Z
// (= warehouse B), one rack each, and three categories (the spec's own, Minuman, and Kopi filed under Minuman).
// Each given's products carry its own token in name and code, and the WHEN opens `/products/discover?q=<token>` — every
// product of the given on the grid BEFORE the filter (the positive control), and no other spec's — then applies the
// given's filter on the page as a person does (the panel beside the grid, the search box, the chips):
//
//   given 2–3  X: …Prioritas, …Riset · Y: …Umum — no stock. ⚠ NOTHING CAN SET A DIVISION: it is stored nowhere (cross.md's
//              📝, pending.ts `division` dropped — the chips hold their pick and narrow nothing). So each then is a
//              test.fail (🚧) per role, reading where it must land: the chips' pending mark gone, the read asking for a
//              division, the other divisions off the grid. Once the division is built, the setup must set each
//              product's division and the test.fail goes.
//   given 5    typed "Kopi" into the search: …Kopi Susu (in its NAME), …Teh Tarik (code part …KOPI — in its CODE), …Teh
//              Manis (neither). Shared database: other specs' Kopi products may be listed too, so the then is read as
//              "ours with Kopi listed, ours without it gone, and every card on the grid holds Kopi in its name or code".
//   given 6    Melati: two products · X: one — Tim pemilik = Melati.
//   given 7    V (the viewer's own team): one · X: one — ☑ Sembunyikan produk saya.
//   given 8    X: 4 ready in A · X: 3 ready in B · Y: 2 in A and 5 in B — Gudang = A; the two-warehouse one reads 2 pcs
//              (A's), never 7.
//   given 9    ready 5 (X) · 20 (X) · 80 (Y) — Stok siap, a range of one's own 10–50 (no band is 10–50).
//   given 10   cross Rp 8.000 · Rp 15.000 · Rp 25.000 (cost 6.400 · 12.000 · 20.000, 25% markup) — Harga cross, a range
//              of one's own Rp 10.000–20.000 (no band is that either).
//   given 11   one product in Minuman (X), one in Kopi (Y), one in the spec's own category (X) — Kategori = Minuman.
//   given 12   always locked (X, 2 ready) · minimum 10 (Y, 6 ready — under it) · open (X, 5 ready) — Kunci = Terkunci.
//
// Every filter is also proven ON THE SERVER: the wait is on the ProductDiscover answer whose REQUEST carries the filter.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-dsf-pass-1";

// The givens' cases, verbatim from cross.md — the marking script finds the tests by them.
const C2 = "products of other teams · some Prioritas, some Riset, some Umum · filter: Prioritas";
const C3 = "products of other teams · some Prioritas, some Riset, some Umum · filter: Riset";
const C5 = 'products of other teams · search "Kopi"';
const C6 = "products of several teams · filter: owner selling team Melati";
const C7 = "products of other teams and of its own · filter: hide own products";
const C8 = "products with ready stock in warehouse A or warehouse B · filter: warehouse A";
const C9 = "products with ready stock 5, 20 and 80 · filter: ready stock 10–50";
const C10 = "products with cross prices Rp 8.000, Rp 15.000 and Rp 25.000 · filter: cross price Rp 10.000–20.000";
const C11 = "category Minuman with a subcategory Kopi · filter: category Minuman";
const C12 = "one product always locked · one under its minimum stock · one open · filter: lock Locked";
const GIVEN = "selling:all wants to find products to sell";
const WHEN = "filter discover product";

const UNBUILT =
  "🚧 unimplemented — a product's division (Prioritas · Riset · Umum) is stored nowhere: the chips hold their pick and narrow nothing (product-discover/pending.ts division; cross.md's 📝)";

type Role = { given: string; role: string; key: string };
const ROLES: readonly Role[] = [
  { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "OWN" },
  { given: "selling:admin", role: "ROLE_SELLING_ADMIN", key: "ADM" },
  { given: "selling:cs", role: "ROLE_SELLING_CS", key: "CS" },
];

// Team codes "DSF" + V|X|Y|M|W|Z + the 6-digit SUFFIX (10) — no other spec's codes start "DSF".
const VIEWER_CODE = `DSFV${SUFFIX}`;
const X_CODE = `DSFX${SUFFIX}`;
const Y_CODE = `DSFY${SUFFIX}`;
const MELATI_CODE = `DSFM${SUFFIX}`;
const WH_CODE = `DSFW${SUFFIX}`;
const WZ_CODE = `DSFZ${SUFFIX}`;
const VIEWER_NAME = `E2E DiscoverFilter Viewer ${SUFFIX}`;
const MELATI_NAME = `E2E DiscoverFilter Melati ${SUFFIX}`;
const user = (r: Role) => `e2ediscfilt${r.key.toLowerCase()}${SUFFIX}`;
const CATEGORY = `E2E DiscoverFilter Cat ${SUFFIX}`;
const MINUMAN = `E2E DiscoverFilter Minuman ${SUFFIX}`;
const KOPI = `E2E DiscoverFilter Kopi ${SUFFIX}`;
// Each given's search token — in every one of its products' names and codes, in no other spec's.
const T2 = `DFB${SUFFIX}`;
const T5 = `DFE${SUFFIX}`;
const T6 = `DFF${SUFFIX}`;
const T7 = `DFG${SUFFIX}`;
const T8 = `DFH${SUFFIX}`;
const T9 = `DFI${SUFFIX}`;
const T10 = `DFJ${SUFFIX}`;
const T11 = `DFK${SUFFIX}`;
const T12 = `DFL${SUFFIX}`;

const ACCEPT = "inventory.v1.RestockRequestService/RestockRequestAccept";

type Made = { id: string; code: string; part: string; name: string };
type Raised = { request: { id: string; items: { id: string; productId: string; count: string | number }[] } };

const ground = {
  team: "",
  x: "",
  y: "",
  melati: "",
  warehouse: "",
  warehouseZ: "",
  racks: {} as Record<string, string>,
  categories: {} as Record<string, string>,
  products: {} as Record<string, Made>,
};

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  const team = async (name: string, code: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);

  ground.categories.base = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: CATEGORY })).category.id);
  ground.categories.minuman = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: MINUMAN })).category.id);
  ground.categories.kopi = String(
    (await asRoot("category.v1.CategoryService/CategoryCreate", { name: KOPI, parentId: ground.categories.minuman })).category.id,
  );

  ground.team = await team(VIEWER_NAME, VIEWER_CODE, "TEAM_TYPE_SELLING");
  ground.x = await team(`E2E DiscoverFilter X ${SUFFIX}`, X_CODE, "TEAM_TYPE_SELLING");
  ground.y = await team(`E2E DiscoverFilter Y ${SUFFIX}`, Y_CODE, "TEAM_TYPE_SELLING");
  ground.melati = await team(MELATI_NAME, MELATI_CODE, "TEAM_TYPE_SELLING");
  ground.warehouse = await team(`E2E DiscoverFilter Gudang A ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");
  ground.warehouseZ = await team(`E2E DiscoverFilter Gudang B ${SUFFIX}`, WZ_CODE, "TEAM_TYPE_WAREHOUSE");
  for (const [wh, tail] of [
    [ground.warehouse, "a"],
    [ground.warehouseZ, "b"],
  ] as const) {
    ground.racks[wh] = String(
      (await asRoot("inventory.v1.RackService/RackCreate", { teamId: wh, code: `dsf${tail}-${SUFFIX}`, name: `E2E DiscoverFilter shelf ${tail}` }))
        .rack.id,
    );
  }

  for (const r of ROLES) {
    await asRoot("user.v1.UserService/CreateUser", {
      teamId: ground.team,
      username: user(r),
      password: PASSWORD,
      name: `DiscoverFilter ${r.given} ${SUFFIX}`,
      role: r.role,
    });
  }

  // An operational account and a supplier per stocked team — a restock is paid from the raising team's own.
  const fundsOf = async (teamId: string, tail: string) => {
    const account = String(
      (
        await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E DiscoverFilter BCA ${tail} ${SUFFIX}`,
          holderName: "E2E",
          accountNumber: `95${SUFFIX}${tail}`,
          openingBalance: 10_000_000,
          openingOn: today(),
        })
      ).account.id,
    );
    await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", { teamId, accountId: account, operational: true });
    const supplier = String(
      (await asRoot("supplier.v1.SupplierService/SupplierCreate", { teamId, name: `E2E DiscoverFilter Sup ${tail} ${SUFFIX}` })).supplier.id,
    );
    return { account, supplier };
  };
  const funds = { [ground.x]: await fundsOf(ground.x, "01"), [ground.y]: await fundsOf(ground.y, "02") };

  // key → [team, token, name after the token, code part after the token, markup bps, always locked, minimum, category]
  const catalogue: Record<string, [string, string, string, string, number, boolean, number, string]> = {
    "2-priority": [ground.x, T2, "Prioritas", "PRI", 1000, false, 0, "base"],
    "2-research": [ground.x, T2, "Riset", "RIS", 1000, false, 0, "base"],
    "2-general": [ground.y, T2, "Umum", "UMU", 1000, false, 0, "base"],
    "5-name": [ground.x, T5, "Kopi Susu", "SUS", 1000, false, 0, "base"],
    "5-code": [ground.y, T5, "Teh Tarik", "KOPI", 1000, false, 0, "base"],
    "5-none": [ground.x, T5, "Teh Manis", "TEH", 1000, false, 0, "base"],
    "6-melati-1": [ground.melati, T6, "Melati Satu", "MS1", 1000, false, 0, "base"],
    "6-melati-2": [ground.melati, T6, "Melati Dua", "MD2", 1000, false, 0, "base"],
    "6-other": [ground.x, T6, "Lain", "LAI", 1000, false, 0, "base"],
    "7-own": [ground.team, T7, "Sendiri", "SEN", 1000, false, 0, "base"],
    "7-other": [ground.x, T7, "Lain", "LAI", 1000, false, 0, "base"],
    "8-a": [ground.x, T8, "Gudang A", "GDA", 1000, false, 0, "base"],
    "8-b": [ground.x, T8, "Gudang B", "GDB", 1000, false, 0, "base"],
    "8-ab": [ground.y, T8, "Dua Gudang", "GAB", 1000, false, 0, "base"],
    "9-5": [ground.x, T9, "Lima", "LIM", 1000, false, 0, "base"],
    "9-20": [ground.x, T9, "Dua Puluh", "DPL", 1000, false, 0, "base"],
    "9-80": [ground.y, T9, "Delapan Puluh", "DLP", 1000, false, 0, "base"],
    "10-8": [ground.x, T10, "Murah", "MUR", 2500, false, 0, "base"],
    "10-15": [ground.x, T10, "Sedang", "SED", 2500, false, 0, "base"],
    "10-25": [ground.y, T10, "Mahal", "MAH", 2500, false, 0, "base"],
    "11-minuman": [ground.x, T11, "Di Minuman", "MIN", 1000, false, 0, "minuman"],
    "11-kopi": [ground.y, T11, "Di Sub", "SUB", 1000, false, 0, "kopi"],
    "11-other": [ground.x, T11, "Di Lain", "LAI", 1000, false, 0, "base"],
    "12-always": [ground.x, T12, "Dikunci", "DKC", 2000, true, 0, "base"],
    "12-min": [ground.y, T12, "Kurang", "KRG", 1000, false, 10, "base"],
    "12-open": [ground.x, T12, "Terbuka", "TBK", 1000, false, 0, "base"],
  };
  for (const [key, [teamId, token, what, tail, markup, locked, minimum, category]] of Object.entries(catalogue)) {
    const part = `${token}${tail}`;
    const name = `E2E Discover ${token} ${what}`;
    const created = await asRoot("product.v1.ProductService/ProductCreate", {
      teamId,
      productCodePart: part,
      name,
      categoryId: ground.categories[category],
      crossMarkupBps: markup,
      crossLocked: locked,
      reservedStock: minimum,
    });
    ground.products[key] = { id: String(created.product.id), code: String(created.product.productCode), part, name };
  }

  // One restock per (team, warehouse) — key → [count, total] — counted whole onto that warehouse's rack.
  const restock = async (teamId: string, warehouseId: string, lines: Record<string, [number, number]>) => {
    const raised = (await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId,
      warehouseId,
      financeAccountId: funds[teamId]!.account,
      items: Object.entries(lines).map(([key, [count, total]]) => {
        const p = ground.products[key]!;
        return { productId: p.id, productCode: p.part, name: p.name, count, total, supplierId: funds[teamId]!.supplier };
      }),
    })) as Raised;
    await asRoot(ACCEPT, {
      teamId: warehouseId,
      requestId: raised.request.id,
      lines: raised.request.items.map((item) => ({
        itemId: item.id,
        receivedCount: Number(item.count),
        placements: [{ placementId: ground.racks[warehouseId], quantity: Number(item.count) }],
      })),
    });
  };

  await restock(ground.x, ground.warehouse, {
    "8-a": [4, 40_000],
    "9-5": [5, 50_000],
    "9-20": [20, 200_000],
    "10-8": [2, 12_800],
    "10-15": [2, 24_000],
    "12-always": [2, 20_000],
    "12-open": [5, 50_000],
  });
  await restock(ground.x, ground.warehouseZ, { "8-b": [3, 30_000] });
  await restock(ground.y, ground.warehouse, {
    "8-ab": [2, 20_000],
    "9-80": [80, 800_000],
    "10-25": [2, 40_000],
    "12-min": [6, 60_000],
  });
  await restock(ground.y, ground.warehouseZ, { "8-ab": [5, 50_000] });
});

const product = (key: string) => ground.products[key]!;
const card = (page: Page, key: string) => page.getByTestId(`discover-card-${product(key).code}`);

// Which of the given's products the grid lists — every other one of `all` is off it.
async function expectCards(page: Page, all: string[], shown: string[]) {
  for (const key of all) {
    if (shown.includes(key)) {
      await expect(card(page, key)).toBeVisible();
    } else {
      await expect(card(page, key)).toHaveCount(0);
    }
  }
}

// The grid's next ProductDiscover ANSWER whose request passes `pass` — the server narrowed by the filter.
function discoverAnswered(page: Page, pass: (body: Record<string, any>) => boolean) {
  return page.waitForResponse((r) => {
    if (!r.url().includes("ProductService/ProductDiscover")) return false;
    try {
      return pass(JSON.parse(r.request().postData() ?? "{}"));
    } catch {
      return false;
    }
  });
}

// WHEN, its first half — open Discover Product as the signed-in role, searched to this given's own products, and see
// every one of them listed (`all`). Returns every ProductDiscover request body the page sends from then on.
async function openDiscover(page: Page, r: Role, token: string, all: string[]): Promise<string[]> {
  await signInAs(page, user(r), PASSWORD, ground.team);
  const bodies: string[] = [];
  page.on("request", (q: Request) => {
    if (q.url().includes("ProductService/ProductDiscover")) bodies.push(q.postData() ?? "");
  });
  await page.goto(`/products/discover?q=${token}`);
  await expect(page.getByTestId("discover-page")).toBeVisible();
  await expect(page.getByTestId("team-switcher")).toContainText(VIEWER_NAME);
  await expectCards(page, all, all);
  await expect(page.getByTestId("discover-count")).toHaveText(new RegExp(`^${all.length}\\s`));
  return bodies;
}

// ── division (givens 2–3) — 🚧 ─────────────────────────────────────────────────────────────────────────────────────
const DIVISION_KEYS = ["2-priority", "2-research", "2-general"];

// given 2 → Prioritas, given 3 → Riset — each then verbatim (acceptance_coverage.py reads the literal `then: …` text).
for (const [cs, chip, keep, then] of [
  [C2, "priority", "2-priority", "then: only Prioritas products shown"],
  [C3, "research", "2-research", "then: only Riset products shown"],
] as const) {
  test.describe(`${GIVEN} (${cs})`, () => {
    for (const r of ROLES) {
      test(`${r.given} ${WHEN} (${cs})`, async ({ page }) => {
        test.fail(true, UNBUILT);
        const bodies = await openDiscover(page, r, T2, DIVISION_KEYS);

        // The filter, picked: the other chip first, so the pick is a click of the person's own.
        await page.getByTestId(`discover-division-${chip === "priority" ? "research" : "priority"}`).click();
        await page.getByTestId(`discover-division-${chip}`).click();
        await expect(page.getByTestId(`discover-division-${chip}`)).toHaveAttribute("aria-pressed", "true");

        await test.step(then, async () => {
          // Built: the chip holds the pick, and the product of that division is listed.
          await expect(card(page, keep)).toBeVisible();
          // Not built: the screen marks the chips as narrowing nothing, no read asks for a division, and the products
          // of the other two divisions are listed beside it.
          await expect.soft(page.getByTestId("not-implemented-division")).toHaveCount(0, { timeout: 2_000 });
          expect.soft(bodies.some((b) => /divis/i.test(b)), "ProductDiscover asks for a division").toBe(true);
          for (const other of DIVISION_KEYS.filter((k) => k !== keep)) {
            await expect.soft(card(page, other)).toHaveCount(0, { timeout: 2_000 });
          }
        });
      });
    }
  });
}

// ── discover product (givens 5–12) ──────────────────────────────────────────────────────────────────────────────────
test.describe(`${GIVEN} (${C5})`, () => {
  const all = ["5-name", "5-code", "5-none"];
  for (const r of ROLES) {
    test(`${r.given} ${WHEN} (${C5})`, async ({ page }) => {
      await openDiscover(page, r, T5, all);

      const answered = discoverAnswered(page, (b) => b.filter?.q === "Kopi");
      await page.getByTestId("discover-search").fill("Kopi");
      await answered;
      await expect(page).toHaveURL(/[?&]q=Kopi(&|$)/);

      await test.step("then: only products whose name or code matches", async () => {
        // Ours: Kopi in the name, Kopi in the code — listed; neither — gone.
        await expectCards(page, all, ["5-name", "5-code"]);
        // Every card on the grid (other specs' Kopi products may be there too) holds Kopi in its name or its code.
        const cells = page.getByTestId("discover-grid").locator(':scope > [data-testid^="discover-card-"]');
        const n = await cells.count();
        expect(n).toBeGreaterThanOrEqual(2);
        for (let i = 0; i < n; i++) {
          const cell = cells.nth(i);
          const code = ((await cell.getAttribute("data-testid")) ?? "").replace(/^discover-card-/, "");
          const text = await cell.innerText();
          expect.soft(`${code} ${text}`.toLowerCase(), `card ${code} matches Kopi`).toContain("kopi");
        }
      });
    });
  }
});

test.describe(`${GIVEN} (${C6})`, () => {
  const all = ["6-melati-1", "6-melati-2", "6-other"];
  for (const r of ROLES) {
    test(`${r.given} ${WHEN} (${C6})`, async ({ page }) => {
      await openDiscover(page, r, T6, all);

      const answered = discoverAnswered(page, (b) => b.ownerTeamId === ground.melati);
      await pickTeam(page, page.getByTestId("discover-filter-team").getByTestId("team-select"), MELATI_CODE);
      await answered;
      await expect(page).toHaveURL(new RegExp(`[?&]team=${ground.melati}(&|$)`));

      await test.step("then: only team Melati's products", async () => {
        await expectCards(page, all, ["6-melati-1", "6-melati-2"]);
        await expect(page.getByTestId("discover-count")).toHaveText(/^2\s/);
        // Each card on the grid names its owning team: Melati.
        const cells = page.getByTestId("discover-grid").locator(':scope > [data-testid^="discover-card-"]');
        await expect(cells).toHaveCount(2);
        for (let i = 0; i < 2; i++) {
          await expect.soft(cells.nth(i)).toContainText(MELATI_NAME);
        }
      });
    });
  }
});

test.describe(`${GIVEN} (${C7})`, () => {
  const all = ["7-own", "7-other"];
  for (const r of ROLES) {
    test(`${r.given} ${WHEN} (${C7})`, async ({ page }) => {
      await openDiscover(page, r, T7, all);

      const answered = discoverAnswered(page, (b) => b.excludeOwnTeam === true);
      await page.getByTestId("discover-filter-hide-mine").click();
      await answered;
      await expect(page.getByTestId("discover-filter-hide-mine").locator("input")).toBeChecked();
      await expect(page).toHaveURL(/[?&]hideMine=/);

      await test.step("then: the team's own products not listed", async () => {
        // The viewer's own product gone; another team's still there.
        await expectCards(page, all, ["7-other"]);
        await expect(page.getByTestId("discover-count")).toHaveText(/^1\s/);
      });
    });
  }
});

test.describe(`${GIVEN} (${C8})`, () => {
  const all = ["8-a", "8-b", "8-ab"];
  for (const r of ROLES) {
    test(`${r.given} ${WHEN} (${C8})`, async ({ page }) => {
      await openDiscover(page, r, T8, all);

      const answered = discoverAnswered(page, (b) => b.warehouseId === ground.warehouse);
      const cardsRead = page.waitForResponse(
        (q) =>
          q.url().includes("InventoryService/DiscoverStockByIds") &&
          (q.request().postData() ?? "").includes(`"warehouseId":"${ground.warehouse}"`),
      );
      await pickTeam(page, page.getByTestId("discover-filter-warehouse"), WH_CODE);
      await answered;
      await cardsRead;
      await expect(page).toHaveURL(new RegExp(`[?&]warehouse=${ground.warehouse}(&|$)`));

      await test.step("then: only products with ready stock in warehouse A", async () => {
        // A holds 8-a (4) and 8-ab (2) — never 8-b, held in B alone.
        await expectCards(page, all, ["8-a", "8-ab"]);
        await expect(page.getByTestId("discover-count")).toHaveText(/^2\s/);
      });

      await test.step("then: each product shows warehouse A's stock", async () => {
        // 8-ab reads A's 2 — not 7 over both warehouses.
        await expect.soft(page.getByTestId(`discover-stock-ready-${product("8-a").id}`)).toHaveText(/(^|\D)4 pcs/);
        await expect.soft(page.getByTestId(`discover-stock-ready-${product("8-ab").id}`)).toHaveText(/(^|\D)2 pcs/);
        await expect.soft(page.getByTestId(`discover-stock-ready-${product("8-ab").id}`)).not.toHaveText(/(^|\D)7 pcs/);
      });
    });
  }
});

test.describe(`${GIVEN} (${C9})`, () => {
  const all = ["9-5", "9-20", "9-80"];
  for (const r of ROLES) {
    test(`${r.given} ${WHEN} (${C9})`, async ({ page }) => {
      await openDiscover(page, r, T9, all);

      // 10–50 is no band (1–10, 11–50): a range of one's own.
      await page.getByTestId("discover-stock-range-custom").click();
      await page.getByTestId("discover-stock-range-min").fill("10");
      const answered = discoverAnswered(page, (b) => JSON.stringify(b.ready) === JSON.stringify({ min: "10", max: "50" }));
      await page.getByTestId("discover-stock-range-max").fill("50");
      await answered;
      await expect(page).toHaveURL(/stock=custom/);
      await expect(page).toHaveURL(/stockMin=10(&|$)/);
      await expect(page).toHaveURL(/stockMax=50(&|$)/);

      await test.step("then: only the product with ready stock 20", async () => {
        await expectCards(page, all, ["9-20"]);
        await expect(page.getByTestId("discover-count")).toHaveText(/^1\s/);
        await expect.soft(page.getByTestId(`discover-stock-ready-${product("9-20").id}`)).toHaveText(/(^|\D)20 pcs/);
      });
    });
  }
});

test.describe(`${GIVEN} (${C10})`, () => {
  const all = ["10-8", "10-15", "10-25"];
  for (const r of ROLES) {
    test(`${r.given} ${WHEN} (${C10})`, async ({ page }) => {
      await openDiscover(page, r, T10, all);
      // The given: cross prices 8.000, 15.000 and 25.000.
      for (const [key, price] of [
        ["10-8", /^Rp\s?8\.000$/],
        ["10-15", /^Rp\s?15\.000$/],
        ["10-25", /^Rp\s?25\.000$/],
      ] as const) {
        await expect(page.getByTestId(`discover-price-cross-${product(key).id}`)).toHaveText(price);
      }

      // Rp 10.000–20.000 is no band (10–25rb): a range of one's own.
      await page.getByTestId("discover-cross-range-custom").click();
      await page.getByTestId("discover-cross-range-min").fill("10000");
      const answered = discoverAnswered(
        page,
        (b) => JSON.stringify(b.crossPrice) === JSON.stringify({ min: 10000, max: 20000 }),
      );
      await page.getByTestId("discover-cross-range-max").fill("20000");
      await answered;
      await expect(page).toHaveURL(/cross=custom/);
      await expect(page).toHaveURL(/crossMin=10000(&|$)/);
      await expect(page).toHaveURL(/crossMax=20000(&|$)/);

      await test.step("then: only the product with cross price Rp 15.000", async () => {
        await expectCards(page, all, ["10-15"]);
        await expect(page.getByTestId("discover-count")).toHaveText(/^1\s/);
        await expect.soft(page.getByTestId(`discover-price-cross-${product("10-15").id}`)).toHaveText(/^Rp\s?15\.000$/);
      });
    });
  }
});

test.describe(`${GIVEN} (${C11})`, () => {
  const all = ["11-minuman", "11-kopi", "11-other"];
  for (const r of ROLES) {
    test(`${r.given} ${WHEN} (${C11})`, async ({ page }) => {
      await openDiscover(page, r, T11, all);

      const answered = discoverAnswered(page, (b) => b.categoryId === ground.categories.minuman);
      await page.getByTestId("discover-filter-category").getByTestId("category-select").click();
      await page.getByTestId("category-search").fill(MINUMAN);
      await page.getByTestId(`category-node-${MINUMAN}`).click();
      await answered;
      await expect(page).toHaveURL(new RegExp(`[?&]category=${ground.categories.minuman}(&|$)`));

      await test.step("then: the products of Minuman and of Kopi", async () => {
        // Minuman's own and the one filed one level down in Kopi — not the one in another category.
        await expectCards(page, all, ["11-minuman", "11-kopi"]);
        await expect(page.getByTestId("discover-count")).toHaveText(/^2\s/);
      });
    });
  }
});

test.describe(`${GIVEN} (${C12})`, () => {
  const all = ["12-always", "12-min", "12-open"];
  for (const r of ROLES) {
    test(`${r.given} ${WHEN} (${C12})`, async ({ page }) => {
      await openDiscover(page, r, T12, all);

      const answered = discoverAnswered(page, (b) => b.filter?.lock === "PRODUCT_LOCK_FILTER_CLOSED");
      await page.getByTestId("discover-lock-filter-locked").click();
      await answered;
      await expect(page.getByTestId("discover-lock-filter-locked")).toHaveAttribute("aria-pressed", "true");
      await expect(page).toHaveURL(/[?&]lock=locked(&|$)/);

      await test.step("then: only the two other teams cannot order now", async () => {
        // The always locked one and the one under its minimum — not the open one.
        await expectCards(page, all, ["12-always", "12-min"]);
        await expect(page.getByTestId("discover-count")).toHaveText(/^2\s/);
        // Each listed card says why: locked by its owner, and under its minimum now.
        await expect.soft(page.getByTestId(`discover-lock-${product("12-always").id}`)).toHaveAttribute("data-mode", "always");
        await expect.soft(page.getByTestId(`discover-lock-${product("12-min").id}`)).toHaveAttribute("data-now", "true");
      });
    });
  }
});
