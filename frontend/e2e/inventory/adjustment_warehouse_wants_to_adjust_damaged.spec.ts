import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { asRoot, call, login, signInAs, today } from "../shared/metric_ground";

// warehouse owner · admin wants to correct the stock on a rack — the checks behind docs/acceptances/inventory/adjustment.md,
// given 4 (when *adjust damaged*). The given (warehouse:owner, warehouse:admin) runs as ONE sample role, warehouse:owner
// (e2e-tests-one-role, #445 realign — who may act is the Go acceptance tests' job), signed in
// as a person of that role in a WAREHOUSE OF ITS OWN (a pair, a daily statement and a product per test), where the
// selling team's product X sits on rack A: 5 units from two restocks, the OLDER batch 1 at Rp 10.000, the NEWER batch 4
// at Rp 12.000 — the NEWER one is the given's *batch #12*, so a unit taken oldest first (Rp 10.000) cannot pass for it.
// The role reports the damaged unit as a person does: product X's page → Adjust → rack A, Damaged, the batch picked by
// its number, 1, a note → Adjust → StockAdjust (business rules: opname_decision.md an-adjustment-writes-the-same-problem-row,
// a-shortage-writes-a-row-per-batch; business_level §Warehouse 5 — the warehouse owes for what it broke).
//
//   4 (rack A · product X batch #12 · 1 damaged · note)
//     then: ready stock of product X decreases by 1, from batch #12 — the request names batch #12, the answer's movement
//           −1 on it; ready 5 → 4, rack A 5 → 4, batch #12 4 → 3 and the older batch still 1, no new batch; the page's
//           On hand, rack A's Placement row and both batch pages agree.
//     then: broken 1 recorded at batch #12's price — Stock History's newest row: *Broken* (MOVEMENT_KIND_BROKEN), −1 on
//           batch #12 at rack A (4 after), carrying the note; batch #12's own history −1 (3 after); valued at batch #12's
//           Rp 12.000 (its unit cost), the pair's one new entry −Rp 12.000, never the older batch's Rp 10.000.
//           ⚠ The batch page's Broken card counts only what the DOOR found wrong (restock_problem_items) — a broken unit
//           at the shelf leaves it 0, as a count's broken does (opname finalize's then reads it the same way).
//     then: the warehouse owes the selling team for it — one *Goods broken* entry on the adjust's transaction, −Rp 12.000
//           from the warehouse's side, on its liability page too.
//     then: stock loss on the warehouse's daily statement — today's row's Stock loss Rp 12.000, *of which Rp 12.000 stock
//           written off*.
//     then: recorded in lost stock analytic metric — 🚧 its own test (test.fail): the Lost stock fold skips a broken row
//           (inventory_mutations.foldLost; inventory-lost-counts-the-warehouses-custody-losses, 2026-11-05: *Not counted:
//           broken stock*), and the row (2026-11-25) asks for it.
//
// The ground (root, once): a selling team with an operational account and a category. Per (given, role) a warehouse with
// its fee, rack A, product X restocked twice onto rack A, and the role's person.

test.use({ timezoneId: "Asia/Jakarta" });

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-adjust-damaged-1";
const ROLES = [
  { given: "warehouse:owner", role: "ROLE_WAREHOUSE_OWNER", key: "o" },
] as const;
type Role = (typeof ROLES)[number];
type Key = Role["key"];

// A given naming two roles is written with neither token in the describe — the marker reads the role from each test.
const GIVEN = "warehouse owner · admin wants to correct the stock on a rack";
const WHEN = "adjust damaged";
// The given's case text, verbatim from adjustment.md (given 6, the split's seed names: Rack 1 = rack A, Product 1 =
// product X, batch #12 = the newer batch) — the marking script finds the tests by it.
const CASE =
  "Rack 1 · Product 1 5 in system: 1 in an older batch at Rp 10.000, 4 in batch #12 at Rp 12.000 · 1 damaged from batch #12 · note";
// The restocks onto rack A, oldest first: 1 at Rp 10.000, then 4 at Rp 12.000. The damaged unit is the NEWER batch's.
const RESTOCKS = [
  { unit: 10_000, count: 1 },
  { unit: 12_000, count: 4 },
];
const DAMAGED_PRICE = 12_000;

interface Ground {
  tag: string;
  warehouse: string;
  user: string;
  token: string;
  rack: { id: string; code: string };
  product: { id: string; code: string; name: string };
  // The product's batches before the damage, oldest first — [1] is the given's batch #12.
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
  broken?: string;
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

interface Movement {
  id: string;
  kind: string;
  delta?: string;
  balance?: string;
  rackId?: string;
  batchId?: string;
  reason?: string;
}
// The product's Stock History in this warehouse, newest first — the role's own StockHistory read.
async function history(b: Ground): Promise<Movement[]> {
  const res = await call(b.token, "inventory.v1.InventoryService/StockHistory", {
    warehouseId: b.warehouse,
    filter: { productId: b.product.id },
    dataRequest: ["STOCK_HISTORY_DATA_TYPE_MOVEMENT"],
    page: { page: 1, limit: 50 },
  });
  const byId: Record<string, Movement> = Object.assign({}, ...(res.items ?? []).map((it: { movement?: { mapData?: object } }) => it.movement?.mapData ?? {}));

  return ((res.ids ?? []) as unknown[]).map((id) => byId[String(id)]!).filter(Boolean);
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
        name: `E2E Damaged ${tag} ${SUFFIX}`,
        teamCode: `AD${tag}${SUFFIX}`,
        type: "TEAM_TYPE_WAREHOUSE",
        ownerUserId: ROOT_USER_ID,
      })
    ).team.id,
  );
  await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: warehouse, feePercent: 10, minFee: 0 });

  const user = `e2ead${tag.toLowerCase()}${SUFFIX}`;
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: warehouse,
    username: user,
    password: PASSWORD,
    name: `Damaged ${r.given} ${tag} ${SUFFIX}`,
    role: r.role,
  });

  const code = `ad${tag.toLowerCase()}-a-${SUFFIX}`;
  const rack = { id: String((await asRoot("inventory.v1.RackService/RackCreate", { teamId: warehouse, code })).rack.id), code };

  const name = `Kaos X Damaged ${tag} ${SUFFIX}`;
  const p = (
    await asRoot("product.v1.ProductService/ProductCreate", {
      teamId: ground.seller,
      productCodePart: `AD${tag}X${SUFFIX}`,
      name,
      categoryId: ground.category,
    })
  ).product;
  const product = { id: String(p.id), code: String(p.productCode), name };

  // GIVEN — the 5 units on rack A, by the selling team's two restocks, one after the other (the later one is the newer
  // batch, the given's batch #12).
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

// The GIVEN as the role reads it: 5 of X on rack A, ready 5, the older batch 1 at Rp 10.000 and batch #12 (the newer) 4
// at Rp 12.000.
async function givenHolds(b: Ground) {
  expect([await readyOf(b), await onRack(b)]).toEqual([5, 5]);
  const before = await Promise.all(b.batches.map((id) => batchOf(b, id)));
  expect(before.map((x) => [num(x.ready), num(x.unitCost)])).toEqual([
    [1, 10000],
    [4, 12000],
  ]);
}

interface Adjusted {
  movement?: { id?: string; delta?: string; balance?: string; batchId?: string; rackId?: string };
}
// THE WHEN — product X's page → Adjust → rack A, Damaged, batch #12 by its number, 1, a note → Adjust → StockAdjust. The
// page is left on product X's page. Returns the request the screen sent and the answer.
async function damage(page: Page, b: Ground, batchId: string, note: string): Promise<{ sent: Record<string, unknown>; done: Adjusted }> {
  await signInAs(page, b.user, PASSWORD, b.warehouse);
  await page.goto(`/inventories/products/${b.product.id}`);
  await expect(page.getByTestId("warehouse-product-page")).toBeVisible();
  await expect(page.getByTestId("warehouse-product-onhand")).toHaveText("5");
  await page.getByTestId("wp-action-adjust").click();
  const dialog = page.getByTestId("adjust-dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByTestId("rack-select").click();
  await dialog.getByTestId(`rack-select-option-${b.rack.id}`).click();
  await dialog.getByTestId("adjust-reason-option-damaged").click();
  // a damaged unit is a specific batch's: the form asks which, by the batch's own number
  const pick = dialog.getByTestId("adjust-batch");
  await expect(pick).toBeVisible();
  await pick.click();
  const option = dialog.getByTestId(`adjust-batch-option-${batchId}`);
  await expect(option).toBeVisible();
  await option.click();
  await dialog.getByTestId("adjust-amount").fill("1");
  await dialog.getByTestId("adjust-reason").fill(note);
  // The preview is a receipt (a-count-change-previews-as-a-receipt, owner "oke" 2026-11-28): the stock before, the
  // reason's units, the difference with its Decreased badge, the total.
  const preview = dialog.getByTestId("adjust-delta");
  await expect(preview.getByTestId("adjust-delta-before")).toHaveText("5");
  await expect(preview.getByTestId("adjust-delta-reason")).toHaveText("−1");
  await expect(preview.getByTestId("adjust-delta-badge")).toHaveAttribute("data-direction", "down");
  await expect(preview.getByTestId("adjust-delta-diff")).toContainText("−1");
  await expect(preview.getByTestId("adjust-delta-total")).toHaveText("4");

  const answer = page.waitForResponse((res) => res.url().endsWith("InventoryService/StockAdjust"));
  await dialog.getByTestId("submit-adjust").click();
  const res = await answer;
  const done = (await res.json().catch(() => ({}))) as Adjusted;
  expect(res.ok(), JSON.stringify(done)).toBe(true);
  await expect(dialog).toBeHidden();

  return { sent: (res.request().postDataJSON() ?? {}) as Record<string, unknown>, done };
}

// The product page's On hand and rack A's row in its Racks section (its on-hand cell), as the role sees them (#446: one page of sections, no tab to open).
async function shownOnPage(page: Page, b: Ground, n: number) {
  await page.goto(`/inventories/products/${b.product.id}`);
  await expect(page.getByTestId("warehouse-product-onhand")).toHaveText(String(n));
  const row = page.getByTestId("wp-placement-table").locator("tbody tr").filter({ hasText: b.rack.code });
  await expect(row.locator("td").nth(1)).toHaveText(String(n));
}

// A batch page's history (Change, Ready after, …) by its header words.
async function batchHistoryRows(page: Page): Promise<Record<string, string>[]> {
  const table = page.getByTestId("batch-detail-history-table");
  if ((await table.count()) === 0) return [];

  return table.evaluate((t) => {
    const heads = Array.from(t.querySelectorAll("thead th")).map((th) => th.textContent?.trim() ?? "");
    return Array.from(t.querySelectorAll("tbody tr")).map((tr) => {
      const cells = Array.from(tr.querySelectorAll("td")).map((td) => td.textContent?.trim() ?? "");
      return Object.fromEntries(heads.map((h, i) => [h, cells[i] ?? ""]));
    });
  });
}

// The product's Stock History tab: a row's own cells (When · What · By · Batch · Place · Change · After).
const WHAT = 1,
  BATCH = 3,
  PLACE = 4,
  CHANGE = 5,
  AFTER = 6;

const RP = (n: number) => new RegExp(`^Rp\\s?${n.toLocaleString("id-ID").replace(/\./g, "\\.")}$`);

test.describe.configure({ timeout: 150_000 });

test.beforeAll(async () => {
  test.setTimeout(300_000);
  ground.seller = String(
    (
      await asRoot("team.v1.TeamService/TeamCreate", {
        name: `E2E Damaged Seller ${SUFFIX}`,
        teamCode: `ADX${SUFFIX}`,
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
        name: `E2E damaged ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-ADD-${SUFFIX}`,
        openingBalance: 0,
        openingOn: today(),
      })
    ).account.id,
  );
  ground.category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E Damaged ${SUFFIX}` })).category.id);

  // A warehouse per (given, role) — and per role one more for the lost-stock check, its own damaged unit.
  for (const g of ["4", "M"]) {
    ground.g[g] = {} as Record<Key, Ground>;
    for (const r of ROLES) ground.g[g][r.key] = await build(`${g}${r.key.toUpperCase()}`, r);
  }
  // …and one for the rack page's door (#364), the warehouse Owner only — one sample role.
  ground.g["R"] = { o: await build("RO", ROLES[0]) } as Record<Key, Ground>;
});

// ── 4 (rack A · product X batch #12 · 1 damaged · note) ────────────────────────────────────────────────────────────────

test.describe(`${GIVEN} (${CASE})`, () => {
  for (const r of ROLES) {
    test(`${r.given} ${WHEN} (${CASE})`, async ({ page }) => {
      const b = ground.g["4"][r.key];
      await givenHolds(b);
      const pairBefore = await pairOf(b);
      const [older, named] = [b.batches[0]!, b.batches[1]!];
      const note = `jatuh dari rak, kardus sobek ${r.key}${SUFFIX}`;

      const { sent, done } = await damage(page, b, named, note);
      const txId = String(done.movement?.id ?? "");
      expect(txId).not.toBe("");

      await test.step("then: ready stock of Product 1 decreases by 1, from batch #12", async () => {
        // the screen named batch #12 and one unit, as damaged
        expect([sent.reasonType, String(sent.batchId), String(sent.quantity)]).toEqual(["STOCK_ADJUST_REASON_DAMAGED", named, "1"]);
        expect([num(done.movement?.delta), String(done.movement?.batchId)]).toEqual([-1, named]);
        expect([await readyOf(b), await onRack(b)]).toEqual([4, 4]);
        // off batch #12 only — not the oldest batch, and no batch added
        expect(await batchIds(b)).toEqual(b.batches);
        expect((await Promise.all(b.batches.map((id) => batchOf(b, id)))).map((x) => num(x.ready))).toEqual([1, 3]);
        await shownOnPage(page, b, 4);
        for (const [id, ready] of [
          [named, 3],
          [older, 1],
        ] as const) {
          await page.goto(`/inventories/batches/${id}`);
          await expect(page.getByTestId("batch-detail-ready")).toHaveText(String(ready));
        }
      });

      await test.step("then: broken 1 recorded at batch #12's price", async () => {
        // the record: Stock History's newest row — a broken unit, −1 off batch #12 on rack A, with the note
        const rows = await history(b);
        const broken = rows[0];
        expect(broken, JSON.stringify(rows.slice(0, 3))).toBeDefined();
        expect([broken!.kind, broken!.delta, String(broken!.batchId), String(broken!.rackId), broken!.balance, broken!.reason]).toEqual([
          "MOVEMENT_KIND_BROKEN",
          "-1",
          named,
          b.rack.id,
          "4",
          note,
        ]);
        expect(rows.filter((m) => m.kind === "MOVEMENT_KIND_BROKEN")).toHaveLength(1);
        // … as the role reads it on product X's Stock History section (#446: one page of sections, no tab to open)
        await page.goto(`/inventories/products/${b.product.id}`);
        await expect(page.getByTestId("wp-history-table")).toBeVisible();
        const cells = page.getByTestId(`wp-history-row-${broken!.id}`).locator(":scope > td");
        await expect(cells.nth(WHAT)).toContainText("Broken");
        await expect(cells.nth(BATCH)).toHaveText(`#${named}`);
        await expect(cells.nth(PLACE)).toContainText(b.rack.code);
        await expect(cells.nth(CHANGE)).toHaveText("-1");
        await expect(cells.nth(AFTER)).toHaveText("4");
        // … and on batch #12's own history: one unit off it, 3 left
        await page.goto(`/inventories/batches/${named}`);
        await expect(page.getByTestId("batch-detail-unit-cost")).toContainText("Rp 12.000");
        await expect
          .poll(async () => (await batchHistoryRows(page)).filter((x) => x["Change"] === "-1").map((x) => x["Ready after"]))
          .toEqual(["3"]);
        // valued at batch #12's price — its unit cost, not the older batch's Rp 10.000
        const d = await batchOf(b, named);
        expect(num(d.unitCost)).toBe(DAMAGED_PRICE);
        const added = (await pairOf(b)).logs.filter((l) => !pairBefore.logs.some((x) => x.id === l.id));
        expect(added.map((l) => Math.abs(num(l.amount)))).toEqual([num(d.unitCost)]);
      });

      await test.step("then: the warehouse owes the selling team for it", async () => {
        const after = await pairOf(b);
        const added = after.logs.filter((l) => !pairBefore.logs.some((x) => x.id === l.id));
        expect(added.map((l) => [l.sourceType, String(l.sourceId), num(l.amount), l.reversal ?? false])).toEqual([
          ["LIABILITY_SOURCE_TYPE_BROKEN_GOOD", txId, -DAMAGED_PRICE, false],
        ]);
        expect(after.balance - pairBefore.balance).toBeCloseTo(-DAMAGED_PRICE, 3);
        await page.goto(`/liability/${ground.seller}`);
        const entry = page
          .getByTestId("liability-detail-all")
          .locator('[data-testid^="liability-detail-entry-"]')
          .filter({ hasText: `Goods broken · movement #${txId}` });
        await expect(entry).toHaveCount(1);
        await expect(entry).toContainText(/−\s?Rp\s?12\.000/);
      });

      await test.step("then: stock loss on the warehouse's daily statement", async () => {
        await expect(async () => {
          await page.goto("/statement");
          const row = page.getByTestId(`statement-row-${today()}`);
          await expect(row.locator("td").nth(3)).toHaveText(RP(DAMAGED_PRICE), { timeout: 5_000 });
          await expect(page.getByTestId("statement-total-stock-loss")).toHaveText(/^of which Rp\s?12\.000 stock written off$/, {
            timeout: 2_000,
          });
        }).toPass({ timeout: 45_000 });
      });
    });

    // 🚧 — its own test, so the test.fail hides none of the thens above.
    test(`${r.given} ${WHEN} (${CASE}) — lost stock metric`, async ({ page }) => {
      test.fail(
        true,
        "🚧 unimplemented — a damaged unit is a broken row of the stock-problem register, and the Lost stock fold skips a " +
          "broken row (inventory_mutations.foldLost; inventory-lost-counts-the-warehouses-custody-losses, 2026-11-05: " +
          "*Not counted: broken stock*); the row (2026-11-25) asks for it — e2e_report/tester/20261129-051546-acceptance-adjust-damaged.md",
      );
      const b = ground.g["M"][r.key];
      await givenHolds(b);
      const pairBefore = await pairOf(b);
      await damage(page, b, b.batches[1]!, `rusak, metrik hilang ${r.key}${SUFFIX}`);
      // the damage did post: ready 4, owed Rp 12.000
      expect(await readyOf(b)).toBe(4);
      expect((await pairOf(b)).balance - pairBefore.balance).toBeCloseTo(-DAMAGED_PRICE, 3);

      await test.step("then: recorded in lost stock analytic metric", async () => {
        await expect(async () => {
          await page.goto(`/analytic?g=product&m=metrics/inventory/lost&r=7d&product=${b.product.id}`);
          await expect(page.getByTestId(`analytic-cell-${b.product.id}-lost_count`)).toHaveText("1", { timeout: 5_000 });
          await expect(page.getByTestId(`analytic-cell-${b.product.id}-lost_amount`)).toHaveText(RP(DAMAGED_PRICE), { timeout: 2_000 });
        }).toPass({ timeout: 30_000 });
      });
    });
  }
});

// ── the rack page's door (#364) ───────────────────────────────────────────────────────────────────────────────────────
// broken-is-recorded-by-a-count-or-a-quick-adjust (owner "A", 2026-12-11): the quick change is the Adjust Stock dialog
// itself, and rack detail — the only page without it — now offers it on each product row: the ⋯ → *Adjust Stock*, this
// rack already chosen and the ONLY rack offered, the row's product the one adjusted. One sample role (the warehouse
// Owner); Staff seeing no ⋯ is pinned in rack_warehouse_wants_to_read_a_racks_value.spec.ts (Sari) and in Storybook.
// Not an acceptance row yet (the hand-off: "Acceptance thens: none yet") — a regression check of the door, so its title
// names no given.

test.describe("the rack page offers Adjust Stock on each product row, on that rack (#364)", () => {
  test("the warehouse Owner reports a damaged unit from rack A's product row", async ({ page }) => {
    const b = ground.g["R"]!["o"];
    await givenHolds(b);
    // A second, empty rack in the warehouse: opened from rack A's page, the dialog must not offer it.
    const other = String(
      (await asRoot("inventory.v1.RackService/RackCreate", { teamId: b.warehouse, code: `adro-b-${SUFFIX}` })).rack.id,
    );
    const named = b.batches[1]!;
    const note = `pecah di rak ro${SUFFIX}`;

    await signInAs(page, b.user, PASSWORD, b.warehouse);
    await page.goto(`/inventories/racks/${b.rack.id}`);
    const stock = page.getByTestId("rack-detail-stock");
    await expect(stock.getByTestId(`rack-stock-onhand-${b.product.id}`)).toHaveText("5");
    // a-rack-page-leads-with-its-goods: the actions column is the row's ⋯ — no word over it, its heading named *Product
    // actions* for the ear.
    await expect(stock.getByRole("columnheader").last()).toHaveText("");
    await expect(stock.getByRole("columnheader").last()).toHaveAttribute("aria-label", "Product actions");

    // the row's ⋯ → its menu, titled by the product → Adjust Stock
    await page.getByTestId(`rack-row-actions-${b.product.id}`).click();
    await expect(page.getByTestId(`rack-row-menu-${b.product.id}`)).toBeVisible();
    await page.getByTestId(`rack-action-adjust-${b.product.id}`).click();
    const dialog = page.getByTestId("adjust-dialog");
    await expect(dialog).toBeVisible();

    // rack A already chosen — and the only rack offered, the empty rack B left out
    await expect(dialog.getByTestId("rack-select")).toContainText(b.rack.code);
    await dialog.getByTestId("rack-select").click();
    const option = dialog.getByTestId(`rack-select-option-${b.rack.id}`);
    await expect(option).toBeVisible();
    await expect(dialog.locator('[data-testid^="rack-select-option-"]')).toHaveCount(1);
    await expect(dialog.getByTestId(`rack-select-option-${other}`)).toHaveCount(0);
    await option.click();

    // the same Damaged form as from the product's page: batch #12 by its number, 1, a note
    await dialog.getByTestId("adjust-reason-option-damaged").click();
    const pick = dialog.getByTestId("adjust-batch");
    await expect(pick).toBeVisible();
    await pick.click();
    const batchOption = dialog.getByTestId(`adjust-batch-option-${named}`);
    await expect(batchOption).toBeVisible();
    await batchOption.click();
    await dialog.getByTestId("adjust-amount").fill("1");
    await dialog.getByTestId("adjust-reason").fill(note);
    const preview = dialog.getByTestId("adjust-delta");
    await expect(preview.getByTestId("adjust-delta-before")).toHaveText("5");
    await expect(preview.getByTestId("adjust-delta-total")).toHaveText("4");

    const answer = page.waitForResponse((res) => res.url().endsWith("InventoryService/StockAdjust"));
    await dialog.getByTestId("submit-adjust").click();
    const res = await answer;
    const done = (await res.json().catch(() => ({}))) as Adjusted;
    expect(res.ok(), JSON.stringify(done)).toBe(true);
    await expect(dialog).toBeHidden();
    // the request names rack A, the row's product, batch #12 and one damaged unit
    const sent = (res.request().postDataJSON() ?? {}) as Record<string, unknown>;
    expect([String(sent.rackId), String(sent.productId), sent.reasonType, String(sent.batchId), String(sent.quantity)]).toEqual([
      b.rack.id,
      b.product.id,
      "STOCK_ADJUST_REASON_DAMAGED",
      named,
      "1",
    ]);

    // the rack page reads it again in place: the row 5 → 4, the rack's units 5 → 4
    await expect(stock.getByTestId(`rack-stock-onhand-${b.product.id}`)).toHaveText("4");
    await expect(page.getByTestId("rack-summary-count")).toContainText("4");
    // …and the record is the same broken row as from the product's page: −1 off batch #12 on rack A, with the note
    expect([await readyOf(b), await onRack(b)]).toEqual([4, 4]);
    const newest = (await history(b))[0];
    expect([newest?.kind, newest?.delta, String(newest?.batchId), String(newest?.rackId), newest?.reason]).toEqual([
      "MOVEMENT_KIND_BROKEN",
      "-1",
      named,
      b.rack.id,
      note,
    ]);
  });
});
