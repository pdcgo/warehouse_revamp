import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { asRoot, signInAs, today } from "../shared/metric_ground";

// selling:owner wants to find products to sell — docs/acceptances/product/cross.md, when *open menu Products ▸ Discover
// Product*, givens 1 and 4. An acceptance has no test file of its own (docs/acceptances/guide.md): these checks sit beside
// the older regression product_selling_wants_to_see_discover_cards.spec.ts (root-only, its own ground) in a file of the
// WHEN's own. One test.describe per given, its case in parentheses VERBATIM, one `test.step("then: …")` per then.
//
// Realigned 2026-12-02 to ONE sample role (guide.md *e2e-tests-one-role*): givens 1 and 4 are `e2e`, run as
// selling:owner only. Their selling:admin and selling:cs tests were removed — every selling role's Discover read is
// checked per role by the Go acceptance tests (backend/cmd/app_development/cross_acceptance_test.go, `selling:all`
// subtests). Given 5 (`frontend`, the lock badges) is checked by the story
// frontend/src/pages/product-discover/stories/Cards.stories.tsx › TheThreeLockBadges; its two then-steps (and the
// `regression:` step) stay in given 4's owner test — the same screen, cheap to keep.
//
// The WHEN is the side menu, as a person opens it: signed in, the team in sessionStorage, `/`, the Products group, then
// its Discover Product item. Then — not a then — the grid is narrowed to the given's own products by typing its token
// into the search: the shared DB holds every run's products (backlog #50: a spec asserts only on its own rows).
//
// The seed's words → this spec's data (root seeds it from the test runner, once — the WHEN only reads):
//   Selling 1 = the viewer team V (`E2E DiscoverOpen Viewer`), its owner the person signed in;
//   Selling 2 = the OTHER selling team X (an operational account and a supplier) — given 4's products;
//   Warehouse 1 = the warehouse W with one rack;
//   Product 1 / 2 / 3 = X's given-4 products …Terbuka / …Dikunci / …Kurang (`DSB<SUFFIX>TER|DIK|KUR`).
//
//   given 1 — products of other teams, one per division (`DSA<SUFFIX>…`), no stock. BUILT since #343 on #342's server
//             (products_decision.md an-administrator-marks-a-team-prioritas + a-research-team-marks-its-research-products):
//             Prioritas is the product's TEAM mark (TeamPrioritySet, Root / Administrator), Riset a product marked
//             through ProductUpdate.research inside a research team (TeamResearchSet), Umum neither. So the three products
//             need three teams: P's …Prioritas (P marked priority), R's …Riset (R a research team, the product marked),
//             Y's …Umum (no mark).
//             ⚠ P's mark is PLATFORM-WIDE: while any team is priority, Discover opens on Prioritas for every person in
//             this worker's database (discover-opens-on-priority). It is set for given 1's describe only and taken off in
//             its afterAll, so given 4 below — and every later spec of the batch — opens on Semua again.
//   given 4 — X: Product 1 open (10% markup, 20 @ Rp 10.000 accepted + 5 raised, on their way)
//                Product 2 always locked (20% markup, 2 @ Rp 20.000 accepted + 4 raised)
//                Product 3 minimum 10 (10% markup, 8 @ Rp 15.000 accepted + 2 raised — 8 ready across every
//                warehouse, under 10)
//
// How each then of given 1 is read, as the owner, on its Discover grid:
// - *only Prioritas products shown at first* = no `division` in the address, the Prioritas chip
//   (`discover-division-priority`) pressed, the narrowed ProductDiscover asking PRODUCT_DIVISION_PRIORITY, and of the
//   given's three cards only P's.
// - *each product shows its division badge* = on Semua (`discover-division-all`, not a then — the three together), each
//   card's badge group `discover-division-badge-<id>` holding its OWN division's badge
//   (`discover-division-badge-<id>-priority|research|general`) and no other.
// How each then of given 4 is read:
// - ready stock = `discover-stock-ready-<id>` (20 / 2 / 8 pcs), ongoing = `discover-stock-ongoing-<id>` (5 / 4 / 2 pcs),
//   cross price = `discover-price-cross-<id>`, the cost plus the markup (Rp 11.000 / Rp 24.000 / Rp 16.500).
// - (given 5) *marked Locked* = the cover's lock badge, `discover-lock-<id>` data-mode always, reading Locked.
// - (given 5) *marked Locked · Min N* = the same badge in force now (data-now, the every-warehouse ready total under the
//   minimum): Locked · Min 10 pcs.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-dso-pass-1";

// The givens' cases, verbatim from cross.md — the marking script finds the tests by them.
const C1 = "products of other teams · some Prioritas, some Riset, some Umum";
const C4 =
  "Product 1 of Selling 2 : ready 20, ongoing 5, cost Rp 10.000, markup 10% · Product 2 of Selling 2 : always locked · Product 3 of Selling 2 : minimum stock 10, ready 8";
const GIVEN = "selling:owner wants to find products to sell";
const WHEN = "open menu Products ▸ Discover Product";

// Team codes "DSO" + V|X|Y|P|R|W + the 6-digit SUFFIX (10) — no other spec's codes start "DSO".
const VIEWER_CODE = `DSOV${SUFFIX}`;
const X_CODE = `DSOX${SUFFIX}`;
const Y_CODE = `DSOY${SUFFIX}`;
const P_CODE = `DSOP${SUFFIX}`;
const R_CODE = `DSOR${SUFFIX}`;
const WH_CODE = `DSOW${SUFFIX}`;
const VIEWER_NAME = `E2E DiscoverOpen Viewer ${SUFFIX}`;
// Selling 1's owner — the person signed in.
const OWNER = `e2ediscopenown${SUFFIX}`;
const CATEGORY = `E2E DiscoverOpen Cat ${SUFFIX}`;
// Each given's search token — in every one of its products' names and codes, in no other spec's.
const T1 = `DSA${SUFFIX}`;
const T4 = `DSB${SUFFIX}`;

const ACCEPT = "inventory.v1.RestockRequestService/RestockRequestAccept";
const PRIORITY_SET = "team.v1.TeamService/TeamPrioritySet";

// Given 1's products, each with the one division it is — and that badge's words (English, or the Indonesian names).
const DIVISIONS = ["priority", "research", "general"] as const;
type Division = (typeof DIVISIONS)[number];
const GIVEN1: [string, Division][] = [
  ["1-priority", "priority"],
  ["1-research", "research"],
  ["1-general", "general"],
];
const LABEL: Record<Division, RegExp> = {
  priority: /^\s*(Prioritas|Priority)\s*$/,
  research: /^\s*(Riset|Research)\s*$/,
  general: /^\s*(Umum|General)\s*$/,
};

type Made = { id: string; code: string; part: string; name: string };
type Raised = { request: { id: string; items: { id: string; productId: string; count: string | number }[] } };

const ground = {
  team: "",
  x: "",
  y: "",
  p: "",
  r: "",
  warehouse: "",
  rack: "",
  products: {} as Record<string, Made>,
};

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const team = async (name: string, code: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);

  const category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: CATEGORY })).category.id);

  ground.team = await team(VIEWER_NAME, VIEWER_CODE, "TEAM_TYPE_SELLING");
  ground.x = await team(`E2E DiscoverOpen X ${SUFFIX}`, X_CODE, "TEAM_TYPE_SELLING");
  ground.y = await team(`E2E DiscoverOpen Y ${SUFFIX}`, Y_CODE, "TEAM_TYPE_SELLING");
  ground.p = await team(`E2E DiscoverOpen P ${SUFFIX}`, P_CODE, "TEAM_TYPE_SELLING");
  ground.r = await team(`E2E DiscoverOpen R ${SUFFIX}`, R_CODE, "TEAM_TYPE_SELLING");
  ground.warehouse = await team(`E2E DiscoverOpen Gudang ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");
  ground.rack = String(
    (await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `dso-${SUFFIX}`, name: "E2E DiscoverOpen shelf" }))
      .rack.id,
  );

  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.team,
    username: OWNER,
    password: PASSWORD,
    name: `DiscoverOpen selling:owner ${SUFFIX}`,
    role: "ROLE_SELLING_OWNER",
  });

  // Selling 2's operational account and its supplier — a restock is paid from the raising team's own.
  const account = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground.x,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E DiscoverOpen BCA 01 ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `94${SUFFIX}01`,
        openingBalance: 10_000_000,
        openingOn: today(),
      })
    ).account.id,
  );
  const supplier = String(
    (await asRoot("supplier.v1.SupplierService/SupplierCreate", { teamId: ground.x, name: `E2E DiscoverOpen Sup 01 ${SUFFIX}` })).supplier.id,
  );

  // key → [team, token, what, markup bps, always locked, minimum]
  const catalogue: Record<string, [string, string, string, number, boolean, number]> = {
    // Given 1 — one product per division, each of its own team.
    "1-priority": [ground.p, T1, "Prioritas", 1000, false, 0],
    "1-research": [ground.r, T1, "Riset", 1000, false, 0],
    "1-general": [ground.y, T1, "Umum", 1000, false, 0],
    // Product 1, 2 and 3 — every one Selling 2's.
    "4-open": [ground.x, T4, "Terbuka", 1000, false, 0],
    "4-always": [ground.x, T4, "Dikunci", 2000, true, 0],
    "4-min": [ground.x, T4, "Kurang", 1000, false, 10],
  };
  for (const [key, [teamId, token, what, markup, locked, minimum]] of Object.entries(catalogue)) {
    const part = `${token}${what.slice(0, 3).toUpperCase()}`;
    const name = `E2E Discover ${token} ${what}`;
    const created = await asRoot("product.v1.ProductService/ProductCreate", {
      teamId,
      productCodePart: part,
      name,
      categoryId: category,
      crossMarkupBps: markup,
      crossLocked: locked,
      reservedStock: minimum,
    });
    ground.products[key] = { id: String(created.product.id), code: String(created.product.productCode), part, name };
  }

  // GIVEN 1's Riset: R made a research team, then its product marked (ProductUpdate.research — refused while the team is
  // not one). Neither mark changes what Discover opens on: only a PRIORITY team does, set in given 1's describe.
  await asRoot("team.v1.TeamService/TeamResearchSet", { teamId: ground.r, research: true });
  await asRoot("product.v1.ProductService/ProductUpdate", {
    teamId: ground.r,
    productId: ground.products["1-research"]!.id,
    research: true,
  });

  // One restock of Selling 2's — key → [count, total] — counted whole onto W's rack unless `accept` is false.
  const restock = async (lines: Record<string, [number, number]>, accept: boolean) => {
    const raised = (await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: ground.x,
      warehouseId: ground.warehouse,
      financeAccountId: account,
      items: Object.entries(lines).map(([key, [count, total]]) => {
        const p = ground.products[key]!;
        return { productId: p.id, productCode: p.part, name: p.name, count, total, supplierId: supplier };
      }),
    })) as Raised;
    if (!accept) return;

    await asRoot(ACCEPT, {
      teamId: ground.warehouse,
      requestId: raised.request.id,
      lines: raised.request.items.map((item) => ({
        itemId: item.id,
        receivedCount: Number(item.count),
        placements: [{ placementId: ground.rack, quantity: Number(item.count) }],
      })),
    });
  };

  // GIVEN 4 — ready on W's rack (Product 1: 20 at Rp 10.000 each), then more raised and not accepted: on their way
  // (Product 1: 5).
  await restock({ "4-open": [20, 200_000], "4-always": [2, 40_000], "4-min": [8, 120_000] }, true);
  await restock({ "4-open": [5, 50_000], "4-always": [4, 80_000], "4-min": [2, 30_000] }, false);
});

const product = (key: string) => ground.products[key]!;
const card = (page: Page, key: string) => page.getByTestId(`discover-card-${product(key).code}`);

// WHEN — open menu Products ▸ Discover Product as Selling 1's owner: the owner signs in, works in the viewer team (the
// active team is per tab, in sessionStorage — signInAs plants it), and opens the sidebar's Products group, then its
// Discover Product item (the group's children stay mounted while it is shut, hidden — open it first). Then, not a then,
// the grid narrowed to this given's own products: its token typed into the search. Returns that narrowed
// ProductDiscover request's body.
async function openMenuDiscover(page: Page, token: string): Promise<string> {
  await signInAs(page, OWNER, PASSWORD, ground.team);
  await page.goto("/");
  await expect(page.getByTestId("team-switcher")).toContainText(VIEWER_NAME);

  const group = page.getByTestId("nav-group-toggle-nav.products");
  await expect(group).toContainText("Products");
  const item = page.getByTestId("nav-group-nav.products").locator('a[href="/products/discover"]');
  await expect(item).toHaveCount(1);
  if (!(await item.isVisible())) await group.click();
  await expect(item).toHaveText("Discover Product");
  await item.click();

  await expect(page).toHaveURL(/\/products\/discover(\?|$)/);
  await expect(page.getByTestId("discover-page")).toBeVisible();

  const narrowed = page.waitForResponse((r) => {
    if (!r.url().includes("ProductService/ProductDiscover")) return false;
    try {
      return JSON.parse(r.request().postData() ?? "{}").filter?.q === token;
    } catch {
      return false;
    }
  });
  await page.getByTestId("discover-search").fill(token);

  return (await narrowed).request().postData() ?? "";
}

test.describe(`${GIVEN} (${C1})`, () => {
  // P is the priority team for this describe ONLY — its mark is platform-wide (see the header).
  test.beforeAll(async () => {
    await asRoot(PRIORITY_SET, { teamId: ground.p, priority: true });
  });
  test.afterAll(async () => {
    await asRoot(PRIORITY_SET, { teamId: ground.p, priority: false });
  });

  test(`selling:owner ${WHEN} (${C1}) — only Prioritas at first`, async ({ page }) => {
    const body = await openMenuDiscover(page, T1);

    await test.step("then: only Prioritas products shown at first", async () => {
      // No pick in the address — the default: Prioritas chosen, the read asks for it, and of the given's three products
      // only the priority team's is listed.
      expect(new URL(page.url()).searchParams.has("division"), "a division in the address").toBe(false);
      await expect(page.getByTestId("discover-division-priority")).toHaveAttribute("aria-pressed", "true");
      expect(JSON.parse(body).division, "the narrowed ProductDiscover's division").toBe("PRODUCT_DIVISION_PRIORITY");
      await expect(card(page, "1-priority")).toBeVisible();
      await expect(card(page, "1-research")).toHaveCount(0);
      await expect(card(page, "1-general")).toHaveCount(0);
    });
  });

  test(`selling:owner ${WHEN} (${C1}) — each product's division badge`, async ({ page }) => {
    await openMenuDiscover(page, T1);
    // Not a then: Semua, so the given's three products are on the grid together (the search is kept).
    await page.getByTestId("discover-division-all").click();
    await expect(page.getByTestId("discover-division-all")).toHaveAttribute("aria-pressed", "true");
    for (const [key] of GIVEN1) await expect(card(page, key)).toBeVisible();

    await test.step("then: each product shows its division badge: Prioritas, Riset or Umum", async () => {
      // Each card's badge group holds its own division's badge and no other — Umum's too (the row, 2026-11-26).
      for (const [key, own] of GIVEN1) {
        const id = product(key).id;
        await expect(page.getByTestId(`discover-division-badge-${id}`)).toBeVisible();
        await expect(page.getByTestId(`discover-division-badge-${id}-${own}`)).toHaveText(LABEL[own]);
        for (const other of DIVISIONS.filter((d) => d !== own)) {
          await expect(page.getByTestId(`discover-division-badge-${id}-${other}`)).toHaveCount(0);
        }
      }
    });

    await test.step("regression: each chip keeps only its own division (a-research-team-marks-its-research-products)", async () => {
      for (const [key, own] of [GIVEN1[1]!, GIVEN1[2]!, GIVEN1[0]!]) {
        const chip = page.getByTestId(`discover-division-${own}`);
        await chip.click();
        await expect(chip).toHaveAttribute("aria-pressed", "true");
        await expect(page).toHaveURL(new RegExp(`division=${own}`));
        await expect(card(page, key)).toBeVisible();
        for (const [otherKey] of GIVEN1.filter(([k]) => k !== key)) {
          await expect(card(page, otherKey)).toHaveCount(0);
        }
      }
    });
  });
});

test.describe(`${GIVEN} (${C4})`, () => {
  test(`selling:owner ${WHEN} (${C4})`, async ({ page }) => {
    // The narrowed grid's stock read — the one asking for Product 1.
    const stockRead = page.waitForResponse(
      (q) => q.url().includes("InventoryService/DiscoverStockByIds") && (q.request().postData() ?? "").includes(`"${product("4-open").id}"`),
    );
    await openMenuDiscover(page, T4);
    await stockRead;
    for (const key of ["4-open", "4-always", "4-min"]) {
      await expect(card(page, key)).toBeVisible();
    }

    await test.step("regression: with no priority team Discover opens on Semua (discover-opens-on-priority)", async () => {
      // Given 1's describe took P's mark off again — X has none, so its products are listed under Semua.
      await expect(page.getByTestId("discover-division-all")).toHaveAttribute("aria-pressed", "true");
    });

    await test.step("then: each product shows its ready stock, its ongoing stock and its cross price", async () => {
      // key → [ready, ongoing, cross price] — Product 1: 20 ready, 5 on their way, Rp 10.000 + 10% = Rp 11.000.
      const figures: Record<string, [number, number, RegExp]> = {
        "4-open": [20, 5, /^Rp\s?11\.000$/],
        "4-always": [2, 4, /^Rp\s?24\.000$/],
        "4-min": [8, 2, /^Rp\s?16\.500$/],
      };
      for (const [key, [ready, ongoing, cross]] of Object.entries(figures)) {
        const id = product(key).id;
        await expect.soft(page.getByTestId(`discover-stock-ready-${id}`)).toHaveText(new RegExp(`(^|\\D)${ready} pcs`));
        await expect.soft(page.getByTestId(`discover-stock-ongoing-${id}`)).toHaveText(new RegExp(`(^|\\D)${ongoing} pcs`));
        await expect.soft(page.getByTestId(`discover-price-cross-${id}`)).toHaveText(cross);
        // Another team's card never says its cost.
        await expect.soft(page.getByTestId(`discover-price-cost-${id}`)).toHaveCount(0);
      }
    });

    await test.step("then: the always locked one marked Locked", async () => {
      const badge = page.getByTestId(`discover-lock-${product("4-always").id}`);
      await expect.soft(badge).toHaveAttribute("data-mode", "always");
      await expect.soft(badge).toHaveText(/^\s*Locked\s*$/);
    });

    await test.step("then: the one under its minimum marked Locked · Min N", async () => {
      // 8 ready across every warehouse, its minimum 10: in force now.
      const badge = page.getByTestId(`discover-lock-${product("4-min").id}`);
      await expect.soft(badge).toHaveAttribute("data-now", "true");
      await expect.soft(badge).toHaveText(/^\s*Locked · Min 10 pcs\s*$/);
    });

    await test.step("regression: the open one carries no lock badge", async () => {
      await expect.soft(page.getByTestId(`discover-lock-${product("4-open").id}`)).toHaveCount(0);
    });
  });
});
