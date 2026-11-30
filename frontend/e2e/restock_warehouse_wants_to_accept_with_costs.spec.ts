import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "./global-setup";
import { asRoot, call, login, signInAs, today } from "./metric_ground";

// warehouse:all wants to accept a restock — docs/acceptances/product/pricing.md, *accept restock*, givens 1–3: the
// price a batch is born with. An acceptance has no test file of its own (docs/acceptances/guide.md): the WHEN is accept
// restock, so these checks sit beside restock_warehouse_wants_to_accept.spec.ts (the accept's other givens, from
// inventory/restock.md) in a file of its own — that one is past a thousand lines. One test.describe per given, its case
// in parentheses VERBATIM, a test per role the given names (warehouse:owner, warehouse:admin, warehouse:staff), one
// `test.step("then: …")` per then.
//
// The rule behind the thens: unit-price-is-line-price-plus-costs-per-unit (docs/business/inventory/restock_decision.md)
// — a batch's unit price is its line's total ÷ its units, plus the restock's shipping and the courier's charge at the
// door spread over EVERY unit of the restock, by quantity, never by value. And a-cost-range-reads-as-a-range: the
// selling team's product list writes the cheapest and dearest units it holds as one range.
//
// Ground (root, from the test runner, once): a selling team (its owner, an operational account, a supplier), a
// warehouse with one rack and a person per warehouse role. Per role, products of its own and the restocks root raises
// for the selling team:
//   1   G1    one line, 10 units for Rp 100.000, shipping Rp 20.000
//   2   G2A   10 units for Rp 100.000   ┐ one restock, shipping Rp 30.000
//       G2B    5 units for Rp 100.000   ┘
//   3   G3X   5 units for Rp 50.000 (no shipping) — accepted onto the rack by root: the batch at Rp 10.000 it already has
//             5 units for Rp 60.000 (no shipping) — the restock the role accepts: the batch at Rp 12.000
//
// The WHEN goes through the API with the role's own token, as in restock_warehouse_wants_to_accept.spec.ts: the accept
// FORM has its own coverage there and in its stories, and what these givens check is the price the count leaves on the
// batch. Given 1's courier's charge is typed at the accept (`warehouseAdditionalCost`), as Terima takes it.
//
// How each then is read:
// - givens 1–2 — as the role: its warehouse's Batches searched by the restock's number, the product's row, its page —
//   `batch-detail-unit-cost`. (10.000 + (20.000 + 10.000) ÷ 10 = 13.000; 10.000 + 30.000 ÷ 15 = 12.000 and
//   20.000 + 2.000 = 22.000 — the same Rp 2.000 share on the cheap unit and the dear one.)
// - given 3 — the product list is the SELLING team's catalogue: a warehouse's Products is what it holds, with the
//   seller's figures left out (a-warehouses-products-is-what-it-holds), so the then is read by the team that owns
//   product X — its owner, on /products searched by the code, the Cost range cell. Before the accept it reads the one
//   price (Rp 10.000); after it, Rp 10.000 – Rp 12.000. The role's own batch list shows the new batch at Rp 12.000
//   (a regression step: it is the given's second half, not a then).

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-ucp-pass-1";

// The givens' cases, verbatim from pricing.md — the marking script finds the tests by them.
const C1 = "1 product · 10 units, line total Rp 100.000 · shipping Rp 20.000 · courier's charge at the door Rp 10.000";
const C2 = "product A 10 units, line total Rp 100.000 · product B 5 units, line total Rp 100.000 · shipping Rp 30.000";
const C3 = "product X already has a batch with price Rp 10.000 · the new restock brings a batch with price Rp 12.000";

type Role = { given: string; role: string; key: string };
const ROLES: readonly Role[] = [
  { given: "warehouse:owner", role: "ROLE_WAREHOUSE_OWNER", key: "OWN" },
  { given: "warehouse:admin", role: "ROLE_WAREHOUSE_ADMIN", key: "ADM" },
  { given: "warehouse:staff", role: "ROLE_WAREHOUSE_STAFF", key: "STF" },
];

// Team codes "UCP" + S|W + the 6-digit SUFFIX (10) — no other spec's codes start "UCP".
const SELLING_CODE = `UCPS${SUFFIX}`;
const WH_CODE = `UCPW${SUFFIX}`;
const user = (r: Role) => `e2eucp${r.key.toLowerCase()}${SUFFIX}`;
const SELLER = `e2eucpseller${SUFFIX}`;
const CATEGORY = `E2E UnitCost Cat ${SUFFIX}`;
// A product's code PART per given and role; none is a substring of another.
const part = (what: string, r: Role) => `UCP${what}${r.key}${SUFFIX}`;

const ACCEPT = "inventory.v1.RestockRequestService/RestockRequestAccept";

type Made = { id: string; code: string; part: string };
type Raised = { request: { id: string; items: { id: string; productId: string }[] } };

const ground = {
  team: "",
  warehouse: "",
  rack: "",
  account: "",
  supplier: "",
  // per `${what}-${role.key}`
  products: {} as Record<string, Made>,
  restocks: {} as Record<string, Raised>,
};
const at = (what: string, r: Role) => `${what}-${r.key}`;

test.describe.configure({ timeout: 180_000 });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  const team = async (name: string, code: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);

  const category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: CATEGORY })).category.id);

  ground.team = await team(`E2E UnitCost Seller ${SUFFIX}`, SELLING_CODE, "TEAM_TYPE_SELLING");
  ground.warehouse = await team(`E2E UnitCost Gudang ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");
  ground.rack = String(
    (await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `ucp-${SUFFIX}`, name: "E2E UnitCost shelf" }))
      .rack.id,
  );

  for (const r of ROLES) {
    await asRoot("user.v1.UserService/CreateUser", {
      teamId: ground.warehouse,
      username: user(r),
      password: PASSWORD,
      name: `UnitCost ${r.given} ${SUFFIX}`,
      role: r.role,
    });
  }
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.team,
    username: SELLER,
    password: PASSWORD,
    name: `UnitCost selling:owner ${SUFFIX}`,
    role: "ROLE_SELLING_OWNER",
  });

  ground.account = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground.team,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E UnitCost BCA ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `92${SUFFIX}01`,
        openingBalance: 10_000_000,
        openingOn: today(),
      })
    ).account.id,
  );
  await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
    teamId: ground.team,
    accountId: ground.account,
    operational: true,
  });
  ground.supplier = String(
    (await asRoot("supplier.v1.SupplierService/SupplierCreate", { teamId: ground.team, name: `E2E UnitCost Sup ${SUFFIX}` })).supplier.id,
  );

  const product = async (what: string, r: Role) => {
    const p = part(what, r);
    const created = await asRoot("product.v1.ProductService/ProductCreate", {
      teamId: ground.team,
      productCodePart: p,
      name: `E2E ${p}`,
      categoryId: category,
    });
    ground.products[at(what, r)] = { id: String(created.product.id), code: String(created.product.productCode), part: p };
  };

  // A restock of the given lines raised for the selling team by root, its shipping typed at create.
  const raise = async (lines: { what: string; r: Role; count: number; total: number }[], shipmentCost: number) =>
    (await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: ground.team,
      warehouseId: ground.warehouse,
      financeAccountId: ground.account,
      shipmentCost,
      items: lines.map((l) => {
        const made = ground.products[at(l.what, l.r)];
        return {
          productId: made.id,
          productCode: made.code,
          name: `E2E ${made.part}`,
          count: l.count,
          total: l.total,
          supplierId: ground.supplier,
        };
      }),
    })) as Raised;

  for (const r of ROLES) {
    for (const what of ["1", "2A", "2B", "3X"]) await product(what, r);

    // GIVEN 1 — one product, 10 units, Rp 100.000, shipping Rp 20.000 (the courier's charge comes at the accept).
    ground.restocks[at("1", r)] = await raise([{ what: "1", r, count: 10, total: 100_000 }], 20_000);

    // GIVEN 2 — product A 10 units for Rp 100.000, product B 5 for Rp 100.000, shipping Rp 30.000, in ONE restock.
    ground.restocks[at("2", r)] = await raise(
      [
        { what: "2A", r, count: 10, total: 100_000 },
        { what: "2B", r, count: 5, total: 100_000 },
      ],
      30_000,
    );

    // GIVEN 3 — product X's batch at Rp 10.000 (5 for Rp 50.000, no costs), counted onto the rack by root…
    const first = await raise([{ what: "3X", r, count: 5, total: 50_000 }], 0);
    await asRoot(ACCEPT, {
      teamId: ground.warehouse,
      requestId: first.request.id,
      lines: first.request.items.map((item) => ({ itemId: item.id, receivedCount: 5, placements: [{ placementId: ground.rack, quantity: 5 }] })),
    });
    // …and the new restock that brings the batch at Rp 12.000 (5 for Rp 60.000, no costs), waiting for the role.
    ground.restocks[at("3", r)] = await raise([{ what: "3X", r, count: 5, total: 60_000 }], 0);
  }
});

// WHEN — `r` counts every line of the restock in whole onto the rack, with its own token; `charge` is the courier's
// charge at the door, typed at the accept (its note with it).
async function acceptWhole(r: Role, restock: Raised, counts: Record<string, number>, charge = 0) {
  const token = await login(user(r), PASSWORD);
  await call(token, ACCEPT, {
    teamId: ground.warehouse,
    requestId: restock.request.id,
    ...(charge > 0 ? { warehouseAdditionalCost: charge, warehouseAdditionalCostNote: `courier asked at the door ${SUFFIX}` } : {}),
    lines: restock.request.items.map((item) => ({
      itemId: item.id,
      receivedCount: counts[String(item.productId)],
      placements: [{ placementId: ground.rack, quantity: counts[String(item.productId)] }],
    })),
  });
}

// The unit price on the batch the restock minted for `made`, as the warehouse's own Batches and the batch's page show it.
// ⚠ Found by the RESTOCK's number, then the product: the list's search reads the restock number and the receipt only.
async function batchUnitCost(page: Page, restockId: string, made: Made) {
  await page.goto(`/inventories/batches?q=${restockId}`);
  const row = page.locator('[data-testid^="batches-row-"]').filter({ hasText: made.part });
  await expect(row).toHaveCount(1);
  await row.click();
  return page.getByTestId("batch-detail-unit-cost");
}

// The Cost range cell of `made`'s row on the selling team's product list, searched by its code — found by its header,
// so a column added before it does not move the read.
async function costRange(page: Page, made: Made) {
  await page.goto(`/products?q=${encodeURIComponent(made.code)}`);
  const row = page.getByTestId(`product-row-${made.code}`);
  await expect(row).toBeVisible();
  const table = page.locator("table", { has: row });
  const heads = (await table.locator("thead th").allInnerTexts()).map((h) => h.trim());
  const idx = heads.findIndex((h) => h.startsWith("Cost range"));
  expect(idx, `a Cost range column among ${JSON.stringify(heads)}`).toBeGreaterThan(-1);
  return row.locator(":scope > td").nth(idx).locator("p").first();
}

test.describe(`warehouse:all wants to accept a restock (${C1})`, () => {
  for (const r of ROLES) {
    test(`${r.given} accept restock (${C1})`, async ({ page }) => {
      const restock = ground.restocks[at("1", r)];
      const made = ground.products[at("1", r)];

      await acceptWhole(r, restock, { [made.id]: 10 }, 10_000);

      await signInAs(page, user(r), PASSWORD, ground.warehouse);
      await test.step("then: batch unit price Rp 13.000: the shipping and the courier's charge spread over 10 units total", async () => {
        await expect.soft(await batchUnitCost(page, restock.request.id, made)).toHaveText("Rp 13.000");
      });
    });
  }
});

test.describe(`warehouse:all wants to accept a restock (${C2})`, () => {
  for (const r of ROLES) {
    test(`${r.given} accept restock (${C2})`, async ({ page }) => {
      const restock = ground.restocks[at("2", r)];
      const a = ground.products[at("2A", r)];
      const b = ground.products[at("2B", r)];

      await acceptWhole(r, restock, { [a.id]: 10, [b.id]: 5 });

      await signInAs(page, user(r), PASSWORD, ground.warehouse);
      await test.step("then: the shipping spread over 15 units total: product A Rp 12.000, product B Rp 22.000", async () => {
        await expect.soft(await batchUnitCost(page, restock.request.id, a)).toHaveText("Rp 12.000");
        await expect.soft(await batchUnitCost(page, restock.request.id, b)).toHaveText("Rp 22.000");
      });
    });
  }
});

test.describe(`warehouse:all wants to accept a restock (${C3})`, () => {
  for (const r of ROLES) {
    test(`${r.given} accept restock (${C3})`, async ({ page, browser }) => {
      const restock = ground.restocks[at("3", r)];
      const x = ground.products[at("3X", r)];

      // THEN is read by the team that owns product X, on a page of its own.
      const seller = await browser.newPage();
      await signInAs(seller, SELLER, PASSWORD, ground.team);

      await test.step("given: product X's cost reads its one batch, Rp 10.000", async () => {
        await expect(await costRange(seller, x)).toHaveText("Rp 10.000");
      });

      await acceptWhole(r, restock, { [x.id]: 5 });

      await signInAs(page, user(r), PASSWORD, ground.warehouse);
      await test.step("regression: the new restock's batch is priced Rp 12.000", async () => {
        await expect.soft(await batchUnitCost(page, restock.request.id, x)).toHaveText("Rp 12.000");
      });

      await test.step("then: the product list shows product X's cost range Rp 10.000 – Rp 12.000", async () => {
        await expect
          .soft(async () => {
            await expect(await costRange(seller, x)).toHaveText("Rp 10.000 – Rp 12.000", { timeout: 3_000 });
          })
          .toPass({ timeout: 30_000 });
      });

      await seller.close();
    });
  }
});
