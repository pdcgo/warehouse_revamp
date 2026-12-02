import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { asRoot, call, login, signInAs, today } from "../shared/metric_ground";

// warehouse owner · admin wants to correct the stock on a rack — the checks behind docs/acceptances/inventory/adjustment.md,
// given 5 (when *adjust lost*). One test per role the given names — warehouse:owner, warehouse:admin — each signed in as a
// person of that role in a WAREHOUSE OF ITS OWN (a pair, a daily statement and a product per test), where the selling
// team's product X sits on rack A: 5 units from two restocks, the OLDER batch 1 at Rp 10.000, the NEWER batch 4 at
// Rp 12.000 — the NEWER one is the given's *batch #12*, so a unit taken oldest first (Rp 10.000) cannot pass for it.
// The role reports the lost unit as a person does: product X's page → Adjust → rack A, Lost, the batch picked by its
// number, 1, a note → Adjust → StockAdjust (business rules: opname_decision.md an-adjustment-writes-the-same-problem-row;
// business_level §Warehouse 5 — the warehouse owes for what it lost; inventory-lost-counts-the-warehouses-custody-losses —
// a Stock Adjust "lost" is one of the Lost stock fold's two doors).
//
//   5 (rack A · product X batch #12 · 1 lost · note)
//     then: ready stock of product X decreases by 1, from batch #12 — the request names batch #12, the answer's movement
//           −1 on it; ready 5 → 4, rack A 5 → 4, batch #12 4 → 3 and the older batch still 1, no new batch; the page's
//           On hand, rack A's Placement row and both batch pages agree.
//     then: lost 1 recorded at batch #12's price — Stock History's newest row: −1 on batch #12 at rack A (4 after),
//           carrying the note, and no broken row; batch #12's own history −1 (3 after); valued at batch #12's Rp 12.000
//           (its unit cost): the pair's one new entry is a LOST good (LOST_GOOD, not BROKEN_GOOD) of Rp 12.000, never the
//           older batch's Rp 10.000.
//           ⚠ The row's What reads as an adjustment (*Counted*) — kindOf names only a broken and a found unit by their own
//           word (#143); the label is not pinned here (it is reported), so a future *Lost* label does not turn this red.
//     then: the warehouse owes the selling team for it — one *Goods lost* entry on the adjust's transaction, −Rp 12.000
//           from the warehouse's side, on its liability page too.
//     then: stock loss on the warehouse's daily statement — today's row's Stock loss Rp 12.000, *of which Rp 12.000 stock
//           written off*.
//     then: recorded in lost stock analytic metric — Analytic › Lost stock by product: lost 1, Rp 12.000.
//
// The ground (root, once): a selling team with an operational account and a category. Per role a warehouse with its fee,
// rack A, product X restocked twice onto rack A, and the role's person.

test.use({ timezoneId: "Asia/Jakarta" });

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-adjust-lost-1";
const ROLES = [
  { given: "warehouse:owner", role: "ROLE_WAREHOUSE_OWNER", key: "o" },
  { given: "warehouse:admin", role: "ROLE_WAREHOUSE_ADMIN", key: "a" },
] as const;
type Role = (typeof ROLES)[number];
type Key = Role["key"];

// A given naming two roles is written with neither token in the describe — the marker reads the role from each test.
const GIVEN = "warehouse owner · admin wants to correct the stock on a rack";
const WHEN = "adjust lost";
// The given's case text, verbatim from adjustment.md (given 9, the split's seed names: Rack 1 = rack A, Product 1 =
// product X, batch #12 = the newer batch) — the marking script finds the tests by it.
const CASE =
  "Rack 1 · Product 1 5 in system: 1 in an older batch at Rp 10.000, 4 in batch #12 at Rp 12.000 · 1 lost from batch #12 · note";
// The restocks onto rack A, oldest first: 1 at Rp 10.000, then 4 at Rp 12.000. The lost unit is the NEWER batch's.
const RESTOCKS = [
  { unit: 10_000, count: 1 },
  { unit: 12_000, count: 4 },
];
const LOST_PRICE = 12_000;

interface Ground {
  tag: string;
  warehouse: string;
  user: string;
  token: string;
  rack: { id: string; code: string };
  product: { id: string; code: string; name: string };
  // The product's batches before the loss, oldest first — [1] is the given's batch #12.
  batches: string[];
}

const ground = {
  seller: "",
  account: "",
  category: "",
  g: {} as Record<Key, Ground>,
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
        name: `E2E Lost ${tag} ${SUFFIX}`,
        teamCode: `AL${tag}${SUFFIX}`,
        type: "TEAM_TYPE_WAREHOUSE",
        ownerUserId: ROOT_USER_ID,
      })
    ).team.id,
  );
  await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: warehouse, feePercent: 10, minFee: 0 });

  const user = `e2eal${tag.toLowerCase()}${SUFFIX}`;
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: warehouse,
    username: user,
    password: PASSWORD,
    name: `Lost ${r.given} ${tag} ${SUFFIX}`,
    role: r.role,
  });

  const code = `al${tag.toLowerCase()}-a-${SUFFIX}`;
  const rack = { id: String((await asRoot("inventory.v1.RackService/RackCreate", { teamId: warehouse, code })).rack.id), code };

  const name = `Kaos X Lost ${tag} ${SUFFIX}`;
  const p = (
    await asRoot("product.v1.ProductService/ProductCreate", {
      teamId: ground.seller,
      productCodePart: `AL${tag}X${SUFFIX}`,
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
// THE WHEN — product X's page → Adjust → rack A, Lost, batch #12 by its number, 1, a note → Adjust → StockAdjust. The
// page is left on product X's page. Returns the request the screen sent and the answer.
async function loseOne(page: Page, b: Ground, batchId: string, note: string): Promise<{ sent: Record<string, unknown>; done: Adjusted }> {
  await signInAs(page, b.user, PASSWORD, b.warehouse);
  await page.goto(`/inventories/products/${b.product.id}`);
  await expect(page.getByTestId("warehouse-product-page")).toBeVisible();
  await expect(page.getByTestId("warehouse-product-onhand")).toHaveText("5");
  await page.getByTestId("wp-action-adjust").click();
  const dialog = page.getByTestId("adjust-dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByTestId("rack-select").click();
  await dialog.getByTestId(`rack-select-option-${b.rack.id}`).click();
  await dialog.getByTestId("adjust-reason-option-lost").click();
  // a lost unit is a specific batch's: the form asks which, by the batch's own number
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

// The product page's On hand and rack A's Placement row (its on-hand cell), as the role sees them.
async function shownOnPage(page: Page, b: Ground, n: number) {
  await page.goto(`/inventories/products/${b.product.id}`);
  await expect(page.getByTestId("warehouse-product-onhand")).toHaveText(String(n));
  await page.getByTestId("wp-tab-placement").click();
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
        name: `E2E Lost Seller ${SUFFIX}`,
        teamCode: `ALX${SUFFIX}`,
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
        name: `E2E lost ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-ADL-${SUFFIX}`,
        openingBalance: 0,
        openingOn: today(),
      })
    ).account.id,
  );
  // A restock is paid from an OPERATIONAL account (a-restock-names-its-paying-account).
  await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
    teamId: ground.seller,
    accountId: ground.account,
    operational: true,
  });
  ground.category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E Lost ${SUFFIX}` })).category.id);

  // A warehouse per role.
  for (const r of ROLES) ground.g[r.key] = await build(`5${r.key.toUpperCase()}`, r);
});

// ── 5 (rack A · product X batch #12 · 1 lost · note) ───────────────────────────────────────────────────────────────────

test.describe(`${GIVEN} (${CASE})`, () => {
  for (const r of ROLES) {
    test(`${r.given} ${WHEN} (${CASE})`, async ({ page }) => {
      const b = ground.g[r.key];
      await givenHolds(b);
      const pairBefore = await pairOf(b);
      const [older, named] = [b.batches[0]!, b.batches[1]!];
      const note = `tidak ada di rak saat dicari ${r.key}${SUFFIX}`;

      const { sent, done } = await loseOne(page, b, named, note);
      const txId = String(done.movement?.id ?? "");
      expect(txId).not.toBe("");

      await test.step("then: ready stock of Product 1 decreases by 1, from batch #12", async () => {
        // the screen named batch #12 and one unit, as lost
        expect([sent.reasonType, String(sent.batchId), String(sent.quantity)]).toEqual(["STOCK_ADJUST_REASON_LOST", named, "1"]);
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

      await test.step("then: lost 1 recorded at batch #12's price", async () => {
        // the record: Stock History's newest row — one unit gone off batch #12 on rack A, with the note; not a broken one
        const rows = await history(b);
        const lost = rows[0];
        expect(lost, JSON.stringify(rows.slice(0, 3))).toBeDefined();
        expect([lost!.delta, String(lost!.batchId), String(lost!.rackId), lost!.balance, lost!.reason]).toEqual(["-1", named, b.rack.id, "4", note]);
        expect(rows.filter((m) => m.kind === "MOVEMENT_KIND_BROKEN")).toHaveLength(0);
        // … as the role reads it on product X's Stock History tab (its What is reported, not pinned)
        await page.goto(`/inventories/products/${b.product.id}`);
        await page.getByTestId("wp-tab-history").click();
        await expect(page.getByTestId("wp-history-table")).toBeVisible();
        const cells = page.getByTestId(`wp-history-row-${lost!.id}`).locator(":scope > td");
        await expect(cells.nth(BATCH)).toHaveText(`#${named}`);
        await expect(cells.nth(PLACE)).toContainText(b.rack.code);
        await expect(cells.nth(CHANGE)).toHaveText("-1");
        await expect(cells.nth(AFTER)).toHaveText("4");
        test.info().annotations.push({ type: "stock history what", description: `${lost!.kind} · ${(await cells.nth(WHAT).innerText()).trim()}` });
        // … and on batch #12's own history: one unit off it, 3 left
        await page.goto(`/inventories/batches/${named}`);
        await expect(page.getByTestId("batch-detail-unit-cost")).toContainText("Rp 12.000");
        await expect
          .poll(async () => (await batchHistoryRows(page)).filter((x) => x["Change"] === "-1").map((x) => x["Ready after"]))
          .toEqual(["3"]);
        // recorded as LOST, valued at batch #12's price — its unit cost, not the older batch's Rp 10.000
        const d = await batchOf(b, named);
        expect(num(d.unitCost)).toBe(LOST_PRICE);
        const added = (await pairOf(b)).logs.filter((l) => !pairBefore.logs.some((x) => x.id === l.id));
        expect(added.map((l) => [l.sourceType, Math.abs(num(l.amount))])).toEqual([["LIABILITY_SOURCE_TYPE_LOST_GOOD", num(d.unitCost)]]);
      });

      await test.step("then: the warehouse owes the selling team for it", async () => {
        const after = await pairOf(b);
        const added = after.logs.filter((l) => !pairBefore.logs.some((x) => x.id === l.id));
        expect(added.map((l) => [l.sourceType, String(l.sourceId), num(l.amount), l.reversal ?? false])).toEqual([
          ["LIABILITY_SOURCE_TYPE_LOST_GOOD", txId, -LOST_PRICE, false],
        ]);
        expect(after.balance - pairBefore.balance).toBeCloseTo(-LOST_PRICE, 3);
        await page.goto(`/liability/${ground.seller}`);
        const entry = page
          .getByTestId("liability-detail-all")
          .locator('[data-testid^="liability-detail-entry-"]')
          .filter({ hasText: `Goods lost · movement #${txId}` });
        await expect(entry).toHaveCount(1);
        await expect(entry).toContainText(/−\s?Rp\s?12\.000/);
      });

      await test.step("then: stock loss on the warehouse's daily statement", async () => {
        await expect(async () => {
          await page.goto("/statement");
          const row = page.getByTestId(`statement-row-${today()}`);
          await expect(row.locator("td").nth(3)).toHaveText(RP(LOST_PRICE), { timeout: 5_000 });
          await expect(page.getByTestId("statement-total-stock-loss")).toHaveText(/^of which Rp\s?12\.000 stock written off$/, {
            timeout: 2_000,
          });
        }).toPass({ timeout: 45_000 });
      });

      await test.step("then: recorded in lost stock analytic metric", async () => {
        await expect(async () => {
          await page.goto(`/analytic?g=product&m=metrics/inventory/lost&r=7d&product=${b.product.id}`);
          await expect(page.getByTestId(`analytic-cell-${b.product.id}-lost_count`)).toHaveText("1", { timeout: 5_000 });
          await expect(page.getByTestId(`analytic-cell-${b.product.id}-lost_amount`)).toHaveText(RP(LOST_PRICE), { timeout: 2_000 });
        }).toPass({ timeout: 45_000 });
      });
    });
  }
});
