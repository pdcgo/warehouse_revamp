import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "./global-setup";
import { asRoot, signInAs, today } from "./metric_ground";

// selling:all wants to find products to sell — docs/acceptances/product/cross.md, *open discover product*, givens 1 and
// 4. An acceptance has no test file of its own (docs/acceptances/guide.md): the WHEN is open discover product, so these
// checks sit beside the older regression the_discover_cards.spec.ts (root-only, its own ground) in a file of the WHEN's
// own. One test.describe per given, its case in parentheses VERBATIM, a test per role the given names (selling:owner,
// selling:admin, selling:cs — `selling:all`), one `test.step("then: …")` per then.
//
// Ground (root, from the test runner, once — the WHEN only reads, so every role shares it): a selling team V (a person of
// every selling role — the viewer), two OTHER selling teams X and Y (an operational account and a supplier each), a
// warehouse W with one rack. Every product is searched by its given's token in the URL (`?q=`), so no other spec's
// product is on the grid (backlog #50: a spec asserts only on its own rows).
//
//   given 1 — X: …Prioritas, …Riset · Y: …Umum — no stock. ⚠ NOTHING CAN SET A DIVISION: it is stored nowhere (cross.md's
//             📝, pending.ts `division` dropped / `divisionBadge` sample — the chips narrow nothing, the badge is
//             invented from the product id). So each then is its OWN test with test.fail (🚧), reading where the then
//             must land: the screen's own pending mark gone, the read asking for a division, the product its name says.
//             Once the division is built, the setup must set each product's division and the test.fail goes.
//   given 4 — X: open (10% markup, 5 @ Rp 10.000 accepted + 3 raised, on their way)
//                always locked (20% markup, 2 @ Rp 20.000 accepted + 4 raised)
//             Y: minimum 10 (10% markup, 6 @ Rp 15.000 accepted + 2 raised — 6 ready across every warehouse, under 10)
//
// How each then of given 4 is read, as the role, on its Discover grid:
// - ready stock = `discover-stock-ready-<id>` (5 / 2 / 6 pcs), ongoing = `discover-stock-ongoing-<id>` (3 / 4 / 2 pcs),
//   cross price = `discover-price-cross-<id>`, the cost plus the markup (Rp 11.000 / Rp 24.000 / Rp 16.500).
// - *marked Locked* = the cover's lock badge, `discover-lock-<id>` data-mode always, reading Locked.
// - *marked Locked · Min N* = the same badge in force now (data-now, the every-warehouse ready total under the minimum):
//   Locked · Min 10 pcs.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-dso-pass-1";

// The givens' cases, verbatim from cross.md — the marking script finds the tests by them.
const C1 = "products of other teams · some Prioritas, some Riset, some Umum";
const C4 = "products of other teams · one always locked · one under its minimum stock";
const GIVEN = "selling:all wants to find products to sell";
const WHEN = "open discover product";

const UNBUILT =
  "🚧 unimplemented — a product's division (Prioritas · Riset · Umum) is stored nowhere: the chips narrow nothing and the card's badge is a sample (product-discover/pending.ts division, divisionBadge; cross.md's 📝)";

type Role = { given: string; role: string; key: string };
const ROLES: readonly Role[] = [
  { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "OWN" },
  { given: "selling:admin", role: "ROLE_SELLING_ADMIN", key: "ADM" },
  { given: "selling:cs", role: "ROLE_SELLING_CS", key: "CS" },
];

// Team codes "DSO" + V|X|Y|W + the 6-digit SUFFIX (10) — no other spec's codes start "DSO".
const VIEWER_CODE = `DSOV${SUFFIX}`;
const X_CODE = `DSOX${SUFFIX}`;
const Y_CODE = `DSOY${SUFFIX}`;
const WH_CODE = `DSOW${SUFFIX}`;
const user = (r: Role) => `e2ediscopen${r.key.toLowerCase()}${SUFFIX}`;
const CATEGORY = `E2E DiscoverOpen Cat ${SUFFIX}`;
// Each given's search token — in every one of its products' names and codes, in no other spec's.
const T1 = `DSA${SUFFIX}`;
const T4 = `DSB${SUFFIX}`;

const ACCEPT = "inventory.v1.RestockRequestService/RestockRequestAccept";

type Made = { id: string; code: string; part: string; name: string };
type Raised = { request: { id: string; items: { id: string; productId: string; count: string | number }[] } };

const ground = {
  team: "",
  x: "",
  y: "",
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

  ground.team = await team(`E2E DiscoverOpen Viewer ${SUFFIX}`, VIEWER_CODE, "TEAM_TYPE_SELLING");
  ground.x = await team(`E2E DiscoverOpen X ${SUFFIX}`, X_CODE, "TEAM_TYPE_SELLING");
  ground.y = await team(`E2E DiscoverOpen Y ${SUFFIX}`, Y_CODE, "TEAM_TYPE_SELLING");
  ground.warehouse = await team(`E2E DiscoverOpen Gudang ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");
  ground.rack = String(
    (await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `dso-${SUFFIX}`, name: "E2E DiscoverOpen shelf" }))
      .rack.id,
  );

  for (const r of ROLES) {
    await asRoot("user.v1.UserService/CreateUser", {
      teamId: ground.team,
      username: user(r),
      password: PASSWORD,
      name: `DiscoverOpen ${r.given} ${SUFFIX}`,
      role: r.role,
    });
  }

  // An operational account and a supplier per other team — a restock is paid from the raising team's own.
  const fundsOf = async (teamId: string, tail: string) => {
    const account = String(
      (
        await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E DiscoverOpen BCA ${tail} ${SUFFIX}`,
          holderName: "E2E",
          accountNumber: `94${SUFFIX}${tail}`,
          openingBalance: 10_000_000,
          openingOn: today(),
        })
      ).account.id,
    );
    await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", { teamId, accountId: account, operational: true });
    const supplier = String(
      (await asRoot("supplier.v1.SupplierService/SupplierCreate", { teamId, name: `E2E DiscoverOpen Sup ${tail} ${SUFFIX}` })).supplier.id,
    );
    return { account, supplier };
  };
  const funds = { [ground.x]: await fundsOf(ground.x, "01"), [ground.y]: await fundsOf(ground.y, "02") };

  // key → [team, token, what, markup bps, always locked, minimum]
  const catalogue: Record<string, [string, string, string, number, boolean, number]> = {
    "1-priority": [ground.x, T1, "Prioritas", 1000, false, 0],
    "1-research": [ground.x, T1, "Riset", 1000, false, 0],
    "1-general": [ground.y, T1, "Umum", 1000, false, 0],
    "4-open": [ground.x, T4, "Terbuka", 1000, false, 0],
    "4-always": [ground.x, T4, "Dikunci", 2000, true, 0],
    "4-min": [ground.y, T4, "Kurang", 1000, false, 10],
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

  // One restock per team and lines — key → [count, total] — counted whole onto W's rack unless `accept` is false.
  const restock = async (teamId: string, lines: Record<string, [number, number]>, accept: boolean) => {
    const raised = (await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId,
      warehouseId: ground.warehouse,
      financeAccountId: funds[teamId]!.account,
      items: Object.entries(lines).map(([key, [count, total]]) => {
        const p = ground.products[key]!;
        return { productId: p.id, productCode: p.part, name: p.name, count, total, supplierId: funds[teamId]!.supplier };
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

  // GIVEN 4 — ready on W's rack, then more raised and not accepted: on their way.
  await restock(ground.x, { "4-open": [5, 50_000], "4-always": [2, 40_000] }, true);
  await restock(ground.y, { "4-min": [6, 90_000] }, true);
  await restock(ground.x, { "4-open": [3, 30_000], "4-always": [4, 80_000] }, false);
  await restock(ground.y, { "4-min": [2, 30_000] }, false);
});

const product = (key: string) => ground.products[key]!;
const card = (page: Page, key: string) => page.getByTestId(`discover-card-${product(key).code}`);

// WHEN — open Discover Product as the signed-in role, searched to this given's own products. Returns the first
// ProductDiscover request's body.
async function openDiscover(page: Page, r: Role, token: string): Promise<string> {
  await signInAs(page, user(r), PASSWORD, ground.team);
  const asked = page.waitForRequest((q) => q.url().includes("ProductService/ProductDiscover"));
  await page.goto(`/products/discover?q=${token}`);
  await expect(page.getByTestId("discover-page")).toBeVisible();
  await expect(page.getByTestId("team-switcher")).toContainText(`E2E DiscoverOpen Viewer ${SUFFIX}`);

  return (await asked).postData() ?? "";
}

test.describe(`${GIVEN} (${C1})`, () => {
  for (const r of ROLES) {
    // 🚧 — each then its own test, so a test.fail hides no other then.
    test(`${r.given} ${WHEN} (${C1}) — only Prioritas at first`, async ({ page }) => {
      test.fail(true, UNBUILT);
      const body = await openDiscover(page, r, T1);

      await test.step("then: only Prioritas products shown at first", async () => {
        // Built: Discover opens with Prioritas chosen, and the Prioritas product is listed.
        await expect(page.getByTestId("discover-division-priority")).toHaveAttribute("aria-pressed", "true");
        await expect(card(page, "1-priority")).toBeVisible();
        // Not built: the screen marks the chips as narrowing nothing, the read asks for no division, and the Riset and
        // Umum products are listed beside it.
        await expect.soft(page.getByTestId("not-implemented-division")).toHaveCount(0, { timeout: 2_000 });
        expect.soft(body, "ProductDiscover asks for a division").toMatch(/divis/i);
        await expect.soft(card(page, "1-research")).toHaveCount(0, { timeout: 2_000 });
        await expect.soft(card(page, "1-general")).toHaveCount(0, { timeout: 2_000 });
      });
    });

    test(`${r.given} ${WHEN} (${C1}) — each product's division badge`, async ({ page }) => {
      test.fail(true, UNBUILT);
      await openDiscover(page, r, T1);

      await test.step("then: each product shows its division badge: Prioritas, Riset or Umum", async () => {
        // Each division's chip, then its product's own badge (the row, 2026-11-26, names Umum's too).
        const each: [string, string, RegExp][] = [
          ["priority", "1-priority", /^(Prioritas|Priority)$/],
          ["research", "1-research", /^(Riset|Research)$/],
          ["general", "1-general", /^(Umum|General)$/],
        ];
        for (const [chip, key, label] of each) {
          await page.getByTestId(`discover-division-${chip}`).click();
          await expect(card(page, key)).toBeVisible();
          await expect.soft(page.getByTestId(`discover-division-badge-${product(key).id}`)).toHaveText(label, { timeout: 2_000 });
        }
        // Not built: the screen marks the badge as a sample.
        await expect.soft(page.getByTestId("not-implemented-divisionBadge")).toHaveCount(0, { timeout: 2_000 });
      });
    });
  }
});

test.describe(`${GIVEN} (${C4})`, () => {
  for (const r of ROLES) {
    test(`${r.given} ${WHEN} (${C4})`, async ({ page }) => {
      const stockRead = page.waitForResponse((q) => q.url().includes("InventoryService/DiscoverStockByIds"));
      await openDiscover(page, r, T4);
      await stockRead;
      for (const key of ["4-open", "4-always", "4-min"]) {
        await expect(card(page, key)).toBeVisible();
      }

      await test.step("then: each product shows its ready stock, its ongoing stock and its cross price", async () => {
        // key → [ready, ongoing, cross price]
        const figures: Record<string, [number, number, RegExp]> = {
          "4-open": [5, 3, /^Rp\s?11\.000$/],
          "4-always": [2, 4, /^Rp\s?24\.000$/],
          "4-min": [6, 2, /^Rp\s?16\.500$/],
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
        // 6 ready across every warehouse, its minimum 10: in force now.
        const badge = page.getByTestId(`discover-lock-${product("4-min").id}`);
        await expect.soft(badge).toHaveAttribute("data-now", "true");
        await expect.soft(badge).toHaveText(/^\s*Locked · Min 10 pcs\s*$/);
      });

      await test.step("regression: the open one carries no lock badge", async () => {
        await expect.soft(page.getByTestId(`discover-lock-${product("4-open").id}`)).toHaveCount(0);
      });
    });
  }
});
