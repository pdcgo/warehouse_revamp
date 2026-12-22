import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { asRoot, call, login, signInAs, today } from "../shared/metric_ground";

// warehouse owner · admin wants to correct the stock on a rack — the checks behind docs/acceptances/inventory/adjustment.md,
// givens 1–3 (when *adjust recount*). The givens (warehouse:owner, warehouse:admin) run as ONE sample role, warehouse:owner
// (e2e-tests-one-role, #445 realign — who may act is the Go acceptance tests' job), signed
// in as a person of that role in a WAREHOUSE OF ITS OWN (a pair, a daily statement and a product per test), where the
// selling team's product X sits on rack A: 5 units from two restocks, the OLDER batch 1 at Rp 10.000, the NEWER batch 4
// at Rp 12.000. The role recounts rack A as a person does: product X's page → Adjust → rack A, Recount, the counted
// figure, a note → Adjust → StockAdjust (business rules: adjustment_decision.md a-recount-shortfall-is-written-off-and-owed,
// opname_decision.md a-shortage-writes-a-row-per-batch, last-price-is-the-teams-newest-batch-here).
//
//   1 (rack A · product X 5 in system · counted 5)
//     then: no stock or debt changes — the dialog's preview *5 → 5 (0)*; after, ready 5, rack A 5, the same two batches
//           (ready 1 and 4), the pair's balance and entries unchanged.
//     then: last stock-take of product X shows today — before, the product page's *Last opname* reads *Never counted* and
//           rack A's Placement row *—*; after, rack A's row reads today, and the tile shows today's Jakarta date and time
//           in the detail page's full form (#226 — *Dec 2, 2026, 12:01 AM*; *2 Des 2026, 00.01* in Indonesian), never
//           the raw UTC RFC3339 stamp.
//   2 (rack A · product X 5 in system · counted 3)
//     then: ready stock of product X on rack A decreases by 2 — rack A 5 → 3, ready 5 → 3, the page's On hand and rack A's
//           Placement row 3.
//     then: taken from product X's oldest batches first — the older batch 1 → 0, the newer 4 → 3 (BatchDetail and the
//           batch pages).
//     then: the warehouse owes the selling team for the 2 units — one *Goods lost* entry on the recount's transaction,
//           −Rp 22.000 (1 × 10.000 + 1 × 12.000) from the warehouse's side, on its liability page too.
//     then: stock loss on the warehouse's daily statement — today's row's Stock loss Rp 22.000, *of which Rp 22.000 stock
//           written off*.
//     then: recorded in lost stock analytic metric — built by #226 (was a 🚧 test.fail of its own): the recount writes
//           the stock count's `lost` problem rows, one per batch taken at its price, on its own adjustment transaction,
//           and Lost stock folds them — product X's Lost stock, last 7 days: 2 units, Rp 22.000 (the debt and the
//           write-off still posted once). Read in its own test, on a warehouse of its own.
//   3 (rack A · product X 5 in system · counted 7)
//     then: ready stock of product X on rack A increases by 2 — rack A 5 → 7, ready 5 → 7, On hand and rack A's row 7.
//     then: a new batch at product X's newest price here — a third batch: arrived 2, ready 2, Rp 12.000 (the newer batch's
//           price, not the older's Rp 10.000); the two batches before it unchanged.
//     then: no debt between the warehouse and the selling team changes — the pair's balance and entries unchanged.
//
// The ground (root, once): a selling team with an operational account and a category. Per (given, role) a warehouse with
// its fee, rack A, product X restocked twice onto rack A, and the role's person.

test.use({ timezoneId: "Asia/Jakarta" });

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-adjust-recount-1";
const ROLES = [
  { given: "warehouse:owner", role: "ROLE_WAREHOUSE_OWNER", key: "o" },
] as const;
type Role = (typeof ROLES)[number];
type Key = Role["key"];

// A given naming two roles is written with neither token in the describe — the marker reads the role from each test.
const GIVEN = "warehouse owner · admin wants to correct the stock on a rack";
const WHEN = "adjust recount";
// Each given's case text, verbatim from adjustment.md — the marking script finds the tests by it.
const CASE = {
  1: "rack A · product X 5 in system · counted 5",
  2: "rack A · product X 5 in system · counted 3",
  3: "rack A · product X 5 in system · counted 7",
} as const;
type Given = keyof typeof CASE;
const COUNTED: Record<Given, number> = { 1: 5, 2: 3, 3: 7 };
// The restocks onto rack A, oldest first: 1 at Rp 10.000, then 4 at Rp 12.000 — a shortfall of 2 taken oldest first
// costs Rp 22.000 (newest first would be Rp 24.000), a surplus minted at the newest price is Rp 12.000 a unit.
const RESTOCKS = [
  { unit: 10_000, count: 1 },
  { unit: 12_000, count: 4 },
];

interface Ground {
  tag: string;
  warehouse: string;
  user: string;
  token: string;
  rack: { id: string; code: string };
  product: { id: string; code: string; name: string };
  // The product's batches before the recount, oldest first.
  batches: string[];
}

const ground = {
  seller: "",
  account: "",
  category: "",
  g: {} as Record<string, Record<Key, Ground>>,
};

const num = (v: unknown) => Number(v ?? 0);

async function batchIds(b: Ground): Promise<string[]> {
  const res = await call(b.token, "inventory.v1.InventoryService/BatchList", {
    teamId: b.warehouse,
    filter: { productId: b.product.id },
    page: { page: 1, limit: 20 },
  });

  return ((res.ids ?? []) as unknown[]).map(String).sort((a, c) => Number(a) - Number(c));
}

interface Batch {
  id: string;
  unitCost?: number;
  arrived?: string;
  ready?: string;
}
async function batchOf(b: Ground, id: string): Promise<Batch> {
  return (await call(b.token, "inventory.v1.InventoryService/BatchDetail", { teamId: b.warehouse, batchId: id })).batch as Batch;
}

// The product's READY units in this warehouse, as the role reads them (ProductStockSummary).
async function readyOf(b: Ground): Promise<number> {
  return num(
    (await call(b.token, "inventory.v1.InventoryService/ProductStockSummary", { teamId: b.warehouse, productId: b.product.id })).readyQty,
  );
}

// The product's units on rack A, as the role reads them (RackStock).
async function onRack(b: Ground): Promise<number> {
  const res = await call(b.token, "inventory.v1.RackService/RackStock", {
    teamId: b.warehouse,
    filter: { rackId: b.rack.id },
    page: { page: 1, limit: 20 },
  });
  for (const it of res.items ?? []) {
    for (const l of Object.values(it.rackStock?.mapData ?? {}) as { productId: string; onHand?: string }[]) {
      if (String(l.productId) === b.product.id) return num(l.onHand);
    }
  }

  return 0;
}

interface Log {
  id: string;
  amount?: number;
  sourceType?: string;
  sourceId?: string;
  reversal?: boolean;
}
// What the warehouse and the selling team owe each other, from the warehouse's side (a payable is negative), and the
// pair's entries — the role's own LiabilityLogList.
async function pairOf(b: Ground): Promise<{ balance: number; logs: Log[] }> {
  const res = await call(b.token, "liability.v1.LiabilityService/LiabilityLogList", {
    teamId: b.warehouse,
    filter: { counterpartyId: ground.seller },
    dataRequest: ["LIABILITY_LOG_LIST_DATA_TYPE_LOG"],
    page: { page: 1, limit: 50 },
  });
  const byId: Record<string, Log> = Object.assign({}, ...(res.items ?? []).map((it: { log?: { mapData?: object } }) => it.log?.mapData ?? {}));

  return { balance: num(res.balance), logs: ((res.ids ?? []) as unknown[]).map((id) => byId[String(id)]!).filter(Boolean) };
}

async function build(tag: string, r: Role): Promise<Ground> {
  const warehouse = String(
    (
      await asRoot("team.v1.TeamService/TeamCreate", {
        name: `E2E Recount ${tag} ${SUFFIX}`,
        teamCode: `AR${tag}${SUFFIX}`,
        type: "TEAM_TYPE_WAREHOUSE",
        ownerUserId: ROOT_USER_ID,
      })
    ).team.id,
  );
  await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: warehouse, feePercent: 10, minFee: 0 });

  const user = `e2ear${tag.toLowerCase()}${SUFFIX}`;
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: warehouse,
    username: user,
    password: PASSWORD,
    name: `Recount ${r.given} ${tag} ${SUFFIX}`,
    role: r.role,
  });

  const code = `ar${tag.toLowerCase()}-a-${SUFFIX}`;
  const rack = { id: String((await asRoot("inventory.v1.RackService/RackCreate", { teamId: warehouse, code })).rack.id), code };

  const name = `Kaos X Recount ${tag} ${SUFFIX}`;
  const p = (
    await asRoot("product.v1.ProductService/ProductCreate", {
      teamId: ground.seller,
      productCodePart: `AR${tag}X${SUFFIX}`,
      name,
      categoryId: ground.category,
    })
  ).product;
  const product = { id: String(p.id), code: String(p.productCode), name };

  // GIVEN — the 5 units on rack A, by the selling team's two restocks, one after the other (the later one is the newest
  // batch).
  for (const rs of RESTOCKS) {
    const restock = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: ground.seller,
      warehouseId: warehouse,
      financeAccountId: ground.account,
      items: [{ productId: product.id, productCode: product.code, name, count: rs.count, total: rs.count * rs.unit }],
    });
    await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
      teamId: warehouse,
      requestId: restock.request.id,
      lines: [{ itemId: restock.request.items[0].id, receivedCount: rs.count, placements: [{ placementId: rack.id, quantity: rs.count }] }],
    });
  }

  const b: Ground = { tag, warehouse, user, token: await login(user, PASSWORD), rack, product, batches: [] };
  b.batches = await batchIds(b);
  expect(b.batches, `${tag}: one batch a restock`).toHaveLength(RESTOCKS.length);

  return b;
}

// The GIVEN as the role reads it: 5 of X on rack A, ready 5, the older batch 1 at Rp 10.000 and the newer 4 at Rp 12.000.
async function givenHolds(b: Ground) {
  expect([await readyOf(b), await onRack(b)]).toEqual([5, 5]);
  const before = await Promise.all(b.batches.map((id) => batchOf(b, id)));
  expect(before.map((x) => [num(x.ready), num(x.unitCost)])).toEqual([
    [1, 10000],
    [4, 12000],
  ]);
}

interface Adjusted {
  movement?: { id?: string; delta?: string; balance?: string };
}
// THE WHEN — product X's page → Adjust → rack A, Recount, the counted figure, a note → Adjust → StockAdjust. The page is
// left on product X's page. Returns the answer.
async function recount(page: Page, b: Ground, counted: number, note: string): Promise<Adjusted> {
  await signInAs(page, b.user, PASSWORD, b.warehouse);
  await page.goto(`/inventories/products/${b.product.id}`);
  await expect(page.getByTestId("warehouse-product-page")).toBeVisible();
  await expect(page.getByTestId("warehouse-product-onhand")).toHaveText("5");
  await page.getByTestId("wp-action-adjust").click();
  const dialog = page.getByTestId("adjust-dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByTestId("rack-select").click();
  await dialog.getByTestId(`rack-select-option-${b.rack.id}`).click();
  await dialog.getByTestId("adjust-reason-option-recount").click();
  // a recount is batch-agnostic: the form asks for no batch
  await expect(dialog.getByTestId("adjust-batch")).toHaveCount(0);
  await dialog.getByTestId("adjust-amount").fill(String(counted));
  await dialog.getByTestId("adjust-reason").fill(note);
  const delta = counted - 5;
  // The preview is a receipt (a-count-change-previews-as-a-receipt, owner "oke" 2026-11-28): the stock before, the
  // counted figure, the difference with its badge (Decreased / Increased / Unchanged), the total.
  const preview = dialog.getByTestId("adjust-delta");
  const signed = delta > 0 ? `+${delta}` : delta < 0 ? `−${-delta}` : "0";
  await expect(preview.getByTestId("adjust-delta-before")).toHaveText("5");
  await expect(preview.getByTestId("adjust-delta-reason")).toHaveText(String(counted));
  await expect(preview.getByTestId("adjust-delta-badge")).toHaveAttribute(
    "data-direction",
    delta < 0 ? "down" : delta > 0 ? "up" : "same",
  );
  await expect(preview.getByTestId("adjust-delta-diff")).toContainText(signed);
  await expect(preview.getByTestId("adjust-delta-total")).toHaveText(String(counted));

  const answer = page.waitForResponse((res) => res.url().endsWith("InventoryService/StockAdjust"));
  await dialog.getByTestId("submit-adjust").click();
  const res = await answer;
  const json = (await res.json().catch(() => ({}))) as Adjusted;
  expect(res.ok(), JSON.stringify(json)).toBe(true);
  await expect(dialog).toBeHidden();
  await expect(page.getByText(`Adjusted ${b.product.code} to ${counted} at this place`)).toBeVisible();

  return json;
}

// The product page's On hand and rack A's row in its Racks section (its on-hand cell), as the role sees them (#446: one page of sections, no tab to open).
async function shownOnPage(page: Page, b: Ground, n: number) {
  await page.goto(`/inventories/products/${b.product.id}`);
  await expect(page.getByTestId("warehouse-product-onhand")).toHaveText(String(n));
  const row = page.getByTestId("wp-placement-table").locator("tbody tr").filter({ hasText: b.rack.code });
  await expect(row.locator("td").nth(1)).toHaveText(String(n));
}

// Rack A's row in the product page's Racks section: its Last opname cell (Place · On hand · Last out · Last in · Last
// opname) — since #446 the last count as its badge (LastCountBadge): the SHORT day, the full date its hover (title),
// "Never" while never counted (data-state never · fresh · overdue).
async function lastOpnameCell(page: Page, b: Ground) {
  await page.goto(`/inventories/products/${b.product.id}`);
  await expect(page.getByTestId("warehouse-product-page")).toBeVisible();
  const row = page.getByTestId("wp-placement-table").locator("tbody tr").filter({ hasText: b.rack.code });
  await expect(row).toHaveCount(1);

  // the badge itself (wp-placement-opname-<rackId>) — its text is the cell's, and it carries the hover and the state
  return row.locator("td").nth(4).getByTestId(/^wp-placement-opname-\d+$/);
}

const RP = (n: number) => new RegExp(`^Rp\\s?${n.toLocaleString("id-ID").replace(/\./g, "\\.")}$`);

test.describe.configure({ timeout: 150_000 });

test.beforeAll(async () => {
  test.setTimeout(300_000);
  ground.seller = String(
    (
      await asRoot("team.v1.TeamService/TeamCreate", {
        name: `E2E Recount Seller ${SUFFIX}`,
        teamCode: `ARX${SUFFIX}`,
        type: "TEAM_TYPE_SELLING",
        ownerUserId: ROOT_USER_ID,
      })
    ).team.id,
  );
  ground.account = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground.seller,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E recount ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-AR-${SUFFIX}`,
        openingBalance: 0,
        openingOn: today(),
      })
    ).account.id,
  );
  ground.category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E Recount ${SUFFIX}` })).category.id);

  // A warehouse per (given, role) — and per role one more for given 2's lost-stock check, its own shortfall.
  for (const g of ["1", "2", "3", "M"]) {
    ground.g[g] = {} as Record<Key, Ground>;
    for (const r of ROLES) ground.g[g][r.key] = await build(`${g}${r.key.toUpperCase()}`, r);
  }
});

// ── 1 (rack A · product X 5 in system · counted 5) ─────────────────────────────────────────────────────────────────────

test.describe(`${GIVEN} (${CASE[1]})`, () => {
  for (const r of ROLES) {
    test(`${r.given} ${WHEN} (${CASE[1]})`, async ({ page }) => {
      const b = ground.g["1"][r.key];
      await givenHolds(b);
      const pairBefore = await pairOf(b);

      // GIVEN — never counted: no stock-take of X here yet
      await signInAs(page, b.user, PASSWORD, b.warehouse);
      const cellBefore = await lastOpnameCell(page, b);
      await expect(cellBefore).toHaveText("Never");
      await expect(cellBefore).toHaveAttribute("data-state", "never");
      await expect(page.getByTestId("warehouse-product-last-opname")).toHaveText("Never counted");
      await expect(page.getByTestId("warehouse-product-last-opname-full")).toHaveText("Never counted");

      const done = await recount(page, b, COUNTED[1], `cocok, dihitung ulang ${r.key}${SUFFIX}`);

      await test.step("then: no stock or debt changes", async () => {
        expect(num(done.movement?.delta)).toBe(0);
        expect([await readyOf(b), await onRack(b)]).toEqual([5, 5]);
        expect(await batchIds(b)).toEqual(b.batches);
        expect((await Promise.all(b.batches.map((id) => batchOf(b, id)))).map((x) => num(x.ready))).toEqual([1, 4]);
        const pairAfter = await pairOf(b);
        expect(pairAfter.balance).toBeCloseTo(pairBefore.balance, 3);
        expect(pairAfter.logs.map((l) => l.id)).toEqual(pairBefore.logs.map((l) => l.id));
        await shownOnPage(page, b, 5);
      });

      await test.step("then: last stock-take of product X shows today", async () => {
        // today as the app writes a date: the app's language (documentElement.lang = i18next's, appLocale) and Jakarta's
        // day (APP_TIME_ZONE) — lib/datetime.ts's formatUnixDate
        const todayShown = await page.evaluate(() =>
          new Date().toLocaleDateString(document.documentElement.lang || undefined, {
            day: "numeric",
            month: "short",
            year: "numeric",
            timeZone: "Asia/Jakarta",
          }),
        );
        // … and today's SHORT day as a table cell writes it (lib/datetime formatUnixDateShort: "14 Dec" — the year only past
        // six months): the badge on rack A's row and the Last counted figure read it, the full date their hover (#446)
        const todayShort = await page.evaluate(() => {
          const p = Object.fromEntries(
            new Intl.DateTimeFormat(document.documentElement.lang || undefined, {
              day: "numeric",
              month: "short",
              year: "numeric",
              timeZone: "Asia/Jakarta",
            })
              .formatToParts(new Date())
              .map((x) => [x.type, x.value]),
          );
          return `${p.day} ${p.month}`;
        });
        await expect(async () => {
          const cell = await lastOpnameCell(page, b);
          await expect(cell).toHaveText(todayShort, { timeout: 3_000 });
          await expect(cell).toHaveAttribute("title", todayShown, { timeout: 3_000 });
          await expect(cell).toHaveAttribute("data-state", "fresh", { timeout: 3_000 });
        }).toPass({ timeout: 20_000 });
        const figure = page.getByTestId("warehouse-product-last-opname");
        await expect(figure).toHaveText(todayShort);
        await expect(figure).toHaveAttribute("data-state", "fresh");
        await expect(page.getByTestId("wp-figure-counted")).toContainText("today");
        // the Info section names the stock-take in full (#226 → #446's warehouse-product-last-opname-full): Jakarta's
        // date and time in the detail page's full form — today's date as the app writes it, never the raw UTC RFC3339 stamp
        const tile = page.getByTestId("warehouse-product-last-opname-full");
        await expect(tile).not.toHaveText("Never counted");
        await expect(tile).toContainText(todayShown);
        await expect(tile).not.toHaveText(/\dT\d/);
        await expect(tile).not.toHaveText(/Z\s*$/);
        test.info().annotations.push({
          type: "last counted",
          description: `tile "${(await tile.innerText()).trim()}" · today "${todayShown}"`,
        });
      });
    });
  }
});

// ── 2 (rack A · product X 5 in system · counted 3) ─────────────────────────────────────────────────────────────────────

test.describe(`${GIVEN} (${CASE[2]})`, () => {
  for (const r of ROLES) {
    test(`${r.given} ${WHEN} (${CASE[2]})`, async ({ page }) => {
      const b = ground.g["2"][r.key];
      await givenHolds(b);
      const pairBefore = await pairOf(b);

      const done = await recount(page, b, COUNTED[2], `kurang 2, sudah dicek di bawah rak ${r.key}${SUFFIX}`);
      const txId = String(done.movement?.id ?? "");
      expect(txId).not.toBe("");

      await test.step("then: ready stock of product X on rack A decreases by 2", async () => {
        expect(num(done.movement?.delta)).toBe(-2);
        expect([await readyOf(b), await onRack(b)]).toEqual([3, 3]);
        await shownOnPage(page, b, 3);
      });

      await test.step("then: taken from product X's oldest batches first", async () => {
        // the older batch's 1 unit, then 1 of the newer's 4 — no new batch
        expect(await batchIds(b)).toEqual(b.batches);
        expect((await Promise.all(b.batches.map((id) => batchOf(b, id)))).map((x) => num(x.ready))).toEqual([0, 3]);
        for (const [i, ready] of [0, 3].entries()) {
          await page.goto(`/inventories/batches/${b.batches[i]}`);
          await expect(page.getByTestId("batch-detail-ready")).toHaveText(String(ready));
        }
      });

      await test.step("then: the warehouse owes the selling team for the 2 units", async () => {
        const after = await pairOf(b);
        const added = after.logs.filter((l) => !pairBefore.logs.some((x) => x.id === l.id));
        expect(added.map((l) => [l.sourceType, String(l.sourceId), num(l.amount), l.reversal ?? false])).toEqual([
          ["LIABILITY_SOURCE_TYPE_LOST_GOOD", txId, -22000, false],
        ]);
        expect(after.balance - pairBefore.balance).toBeCloseTo(-22000, 3);
        await page.goto(`/liability/${ground.seller}`);
        const entry = page
          .getByTestId("liability-detail-all")
          .locator('[data-testid^="liability-detail-entry-"]')
          .filter({ hasText: `Goods lost · movement #${txId}` });
        await expect(entry).toHaveCount(1);
        await expect(entry).toContainText(/−\s?Rp\s?22\.000/);
      });

      await test.step("then: stock loss on the warehouse's daily statement", async () => {
        await expect(async () => {
          await page.goto("/statement");
          const row = page.getByTestId(`statement-row-${today()}`);
          await expect(row.locator("td").nth(3)).toHaveText(RP(22000), { timeout: 5_000 });
          await expect(page.getByTestId("statement-total-stock-loss")).toHaveText(/^of which Rp\s?22\.000 stock written off$/, {
            timeout: 2_000,
          });
        }).toPass({ timeout: 45_000 });
      });
    });

    // Built by #226 (was 🚧, a test.fail of its own): the recount's shortfall is in Lost stock. Its own test, on a
    // warehouse of its own (ground.g.M).
    test(`${r.given} ${WHEN} (${CASE[2]}) — lost stock metric`, async ({ page }) => {
      const b = ground.g["M"][r.key];
      await givenHolds(b);
      const pairBefore = await pairOf(b);
      await recount(page, b, COUNTED[2], `kurang 2, metrik hilang ${r.key}${SUFFIX}`);
      // the shortfall did post: ready 3, owed Rp 22.000
      expect(await readyOf(b)).toBe(3);
      expect((await pairOf(b)).balance - pairBefore.balance).toBeCloseTo(-22000, 3);

      await test.step("then: recorded in lost stock analytic metric", async () => {
        await expect(async () => {
          await page.goto(`/analytic?g=product&m=metrics/inventory/lost&r=7d&product=${b.product.id}`);
          await expect(page.getByTestId(`analytic-cell-${b.product.id}-lost_count`)).toHaveText("2", { timeout: 5_000 });
          await expect(page.getByTestId(`analytic-cell-${b.product.id}-lost_amount`)).toHaveText(RP(22000), { timeout: 2_000 });
        }).toPass({ timeout: 30_000 });
      });
    });
  }
});

// ── 3 (rack A · product X 5 in system · counted 7) ─────────────────────────────────────────────────────────────────────

test.describe(`${GIVEN} (${CASE[3]})`, () => {
  for (const r of ROLES) {
    test(`${r.given} ${WHEN} (${CASE[3]})`, async ({ page }) => {
      const b = ground.g["3"][r.key];
      await givenHolds(b);
      const pairBefore = await pairOf(b);

      const done = await recount(page, b, COUNTED[3], `lebih 2, ketemu di balik kardus ${r.key}${SUFFIX}`);

      await test.step("then: ready stock of product X on rack A increases by 2", async () => {
        expect(num(done.movement?.delta)).toBe(2);
        expect([await readyOf(b), await onRack(b)]).toEqual([7, 7]);
        await shownOnPage(page, b, 7);
      });

      await test.step("then: a new batch at product X's newest price here", async () => {
        const ids = await batchIds(b);
        const minted = ids.filter((id) => !b.batches.includes(id));
        expect(minted).toHaveLength(1);
        const m = await batchOf(b, minted[0]!);
        // the newer batch's Rp 12.000, not the older's Rp 10.000
        expect([num(m.arrived), num(m.ready), num(m.unitCost)]).toEqual([2, 2, 12000]);
        expect((await Promise.all(b.batches.map((id) => batchOf(b, id)))).map((x) => num(x.ready))).toEqual([1, 4]);
        await page.goto(`/inventories/batches/${minted[0]}`);
        await expect(page.getByTestId("batch-detail-unit-cost")).toContainText("Rp 12.000");
        await expect(page.getByTestId("batch-detail-arrived")).toHaveText("2");
        await expect(page.getByTestId("batch-detail-ready")).toHaveText("2");
      });

      await test.step("then: no debt between the warehouse and the selling team changes", async () => {
        const after = await pairOf(b);
        expect(after.balance).toBeCloseTo(pairBefore.balance, 3);
        expect(after.logs.map((l) => l.id)).toEqual(pairBefore.logs.map((l) => l.id));
      });
    });
  }
});
