import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { addMetric, asRoot, call, login, rupiah, signInAs, slugOf, today } from "../shared/metric_ground";

// ── add analytic metric, Assets — the e2e checks behind docs/acceptances/analytic/asset_metric.md ────────────────────
//
// #518 (docs/business/analytic/rpc_provide_decision.md — analytic-gains-an-assets-category,
// ready-stock-moves-to-assets-with-its-change): Analitik's category Aset (Assets), LAST — Stok siap (Ready stock,
// `metrics/inventory/ready`, moved out of Inventaris, gaining Perubahan unit / Perubahan nilai = change_count /
// change_amount, #519) first, then Stok dalam perjalanan (Ongoing stock, `metrics/inventory/ongoing`, #517): a selling
// team's restocks, transfers and returns on the way — ongoing_transaction_count · ongoing_count · ongoing_amount, each
// the position at the period's end.
//
// GIVEN 1 (e2e, selling:owner) — group daily · add Ongoing stock · a restock of 10 Product 1 from Supplier 1 into
// Warehouse 1, ongoing → ongoing transaction count 1 · ongoing count 10 · ongoing amount Rp 100.000. One test.describe
// named as the given (its case VERBATIM as acceptance_mark.case_of joins the doc's list — `Warehouse 1 , ongoing` keeps
// the space the stripped <code> leaves), one test for the row's one role, one test.step("then: …") per then.
//
// GIVEN 20 (e2e, selling:owner) — group daily · add Ready stock · a restock of 20 Product 1 accepted today · a restock
// of 10 Product 1 accepted today → ready count 30 · ready amount Rp 300.000 · change count +30 · change amount
// +Rp 300.000. Reworded on the owner's A (2026-12-22, #536 — 🔄 under docs/business/analytic/rpc_provide_decision.md
// #ready-stock-moves-to-assets-with-its-change): its old ground, 20 ready at YESTERDAY's end, needs stock stamped before
// today's Jakarta midnight, and no RPC back-dates one (the day is the stock transaction's clock, inventory_ledgers.TxNow
// → time.Now()). Same shape as given 1: one test.describe named as the given, one test for its one role, one
// test.step("then: …") per then. Both accepts land in beforeAll — the given's ground, before the when — each waited for
// through InventoryAnalyticService/MetricData as the seller's owner (today 20 · Rp 200.000 · change 20 · Rp 200.000,
// then 30 · Rp 300.000 · 30 · Rp 300.000), so the restock of 10 moving today's ready AND change by exactly +10 /
// +Rp 100.000 stays proven on the wire. The day-edge rule itself (a change is the position at the period's end minus at
// its start) is proven with back-dated rows in Go: backend/services/inventory_service/inventory_v1/
// asset_metric_acceptance_test.go (givens 21–25).
// A rise reads without a + and a fall with − (the accepted Stok siap prototype, rpc_provide_decision.md 🔄 2026-12-22 —
// "a rise reads without a +"), so a then's *+30* / *+Rp 300.000* reads the cell's 30 / Rp 300.000.
//
// Not here, each proven cheaper: given 19 (frontend · a warehouse has no ongoing amount column) →
// frontend/src/pages/analytic/stories/OngoingStock.stories.tsx › "10 · Daily — as Gudang Pusat, no amount column";
// givens 26–27 (frontend · Aset lists Stok siap then Stok dalam perjalanan, Inventaris no longer lists it, a saved link
// opens it under Aset) → OngoingStock.stories.tsx 01, ReadyStock.stories.tsx 15 and 16 — kept here as `regression:`
// steps on the real app too; givens 2–18 and 21–25 (unittest / integration) → asset_metric_acceptance_test.go in
// inventory_v1 and cmd/app_development.
//
// GROUND (beforeAll, as root, from the test runner) — each given its own seller, so neither reads the other's stock:
//   given 1:  Selling 1 = "E2E Asset Metric S1 <SUFFIX>" with its owner, Warehouse 1 = "E2E Asset Metric W1 <SUFFIX>",
//             Supplier 1, Product 1 at Rp 10.000 a unit; a restock of 10 raised (never accepted) — on the way.
//   given 20: "E2E Asset Ready S1 <SUFFIX>" with its owner, "E2E Asset Ready W1 <SUFFIX>" with a rack, Product 1 at
//             Rp 10.000 a unit; a restock of 20, then a restock of 10, each raised and accepted in beforeAll.
// The figures are written in the create's / accept's own transaction, but a read is still re-loaded until it lands.

const DIGITS = Date.now().toString().slice(-6);
// This spec's own letter: usernames, names and codes carry it, so no other spec collides.
const SUFFIX = `${DIGITS}a`;
const PASSWORD = "e2e-asset-metric-pass-1";
const PER_UNIT = 10_000;

const READY = "metrics/inventory/ready";
const ONGOING = "metrics/inventory/ongoing";

// A username is lowercase letters and digits only.
const ONGOING_OWNER = `e2eamongo${SUFFIX}`;
const READY_OWNER = `e2eamready${SUFFIX}`;

/** A Jakarta day `ago` days before today. */
const day = (ago: number) =>
  new Date(Date.now() - ago * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

type Product = { id: string; code: string; name: string };

const ground = {
  ongoing: { seller: "", warehouse: "", supplier: "", product: { id: "", code: "", name: "" } as Product },
  ready: { seller: "", warehouse: "", rack: "", account: "", ownerToken: "", product: { id: "", code: "", name: "" } as Product },
};

const team = async (name: string, teamCode: string, type: string) =>
  String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);

async function owner(teamId: string, username: string) {
  await asRoot("user.v1.UserService/CreateUser", {
    teamId,
    username,
    password: PASSWORD,
    name: `Asset Metric ${username}`,
    role: "ROLE_SELLING_OWNER",
  });
}

async function product(teamId: string, codePart: string, name: string, category: string): Promise<Product> {
  const made = (await asRoot("product.v1.ProductService/ProductCreate", { teamId, productCodePart: codePart, name, categoryId: category }))
    .product;

  return { id: String(made.id), code: String(made.productCode), name };
}

async function account(teamId: string, tag: string) {
  return String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E asset metric ${tag} ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-AM-${tag}-${SUFFIX}`,
        openingBalance: 10_000_000,
        openingOn: day(10),
      })
    ).account.id,
  );
}

/** A restock of `count` Product 1 at Rp 10.000 a unit, raised by the given's seller. */
async function raise(g: { seller: string; warehouse: string }, account: string, p: Product, count: number, supplierId?: string) {
  return asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: g.seller,
    warehouseId: g.warehouse,
    financeAccountId: account,
    items: [{ productId: p.id, productCode: p.code, name: p.name, count, total: count * PER_UNIT, ...(supplierId ? { supplierId } : {}) }],
  });
}

/** Given 20's ground: a restock of `count` raised and accepted today, every unit good on the rack. */
async function acceptedToday(count: number) {
  const g = ground.ready;
  const restock = await raise(g, g.account, g.product, count);
  await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: g.warehouse,
    requestId: restock.request.id,
    lines: [{ itemId: restock.request.items[0].id, receivedCount: count, placements: [{ placementId: g.rack, quantity: count }] }],
  });
}

const num = (v: unknown) => Number(v ?? 0);

type Ready = { onHandCount?: string | number; onHandValue?: number; changeCount?: string | number; changeAmount?: number };

/**
 * Today's Stok siap as given 20's owner reads it, daily — [ready count, ready amount, change count, change amount] —
 * the wait on an accept. A field left out of the JSON is 0 (proto3), an int64 comes as a string.
 */
async function readyToday(): Promise<number[]> {
  const d = today();
  const res = await call(ground.ready.ownerToken, "inventory.v1.InventoryAnalyticService/MetricData", {
    teamId: ground.ready.seller,
    groupBy: "GROUP_TYPE_DAILY",
    filters: [{ dateRangeFilter: { dateMin: d, dateMax: d } }],
    keys: { days: { days: [d] } },
    metricIds: [READY],
  });
  const row = ((res.metricDatas?.[0]?.readyByDay?.items ?? {}) as Record<string, Ready>)[d];

  return [num(row?.onHandCount), num(row?.onHandValue), num(row?.changeCount), num(row?.changeAmount)];
}

async function seed() {
  const category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E Asset Metric ${SUFFIX}` })).category.id);

  // GIVEN 1 — a restock of 10 Product 1 from Supplier 1 into Warehouse 1, raised and never accepted: on the way.
  const o = ground.ongoing;
  o.seller = await team(`E2E Asset Metric S1 ${SUFFIX}`, `AMS${DIGITS}`, "TEAM_TYPE_SELLING");
  o.warehouse = await team(`E2E Asset Metric W1 ${SUFFIX}`, `AMW${DIGITS}`, "TEAM_TYPE_WAREHOUSE");
  await owner(o.seller, ONGOING_OWNER);
  o.supplier = String(
    (await asRoot("supplier.v1.SupplierService/SupplierCreate", { teamId: o.seller, name: `E2E Asset Metric Supplier 1 ${SUFFIX}` }))
      .supplier.id,
  );
  o.product = await product(o.seller, `AM1${DIGITS}`, `E2E Asset Metric Product 1 ${SUFFIX}`, category);
  await raise(o, await account(o.seller, "O"), o.product, 10, o.supplier);

  // GIVEN 20 — a restock of 20 Product 1 accepted today, then a restock of 10 Product 1 accepted today: both before the
  // when. Each accept is waited for through MetricData, read as the seller's owner: the day started on 0, the 20 read
  // 20 · Rp 200.000 · change 20 · Rp 200.000, and the 10 moves ready AND change by exactly +10 · +Rp 100.000.
  const r = ground.ready;
  r.seller = await team(`E2E Asset Ready S1 ${SUFFIX}`, `ARS${DIGITS}`, "TEAM_TYPE_SELLING");
  r.warehouse = await team(`E2E Asset Ready W1 ${SUFFIX}`, `ARW${DIGITS}`, "TEAM_TYPE_WAREHOUSE");
  await owner(r.seller, READY_OWNER);
  r.ownerToken = await login(READY_OWNER, PASSWORD);
  r.rack = String((await asRoot("inventory.v1.RackService/RackCreate", { teamId: r.warehouse, code: `am-${DIGITS}` })).rack.id);
  r.product = await product(r.seller, `AR1${DIGITS}`, `E2E Asset Ready Product 1 ${SUFFIX}`, category);
  r.account = await account(r.seller, "R");
  expect(await readyToday(), "nothing ready before the restocks").toEqual([0, 0, 0, 0]);
  await acceptedToday(20);
  await expect
    .poll(readyToday, { timeout: 60_000, message: "the restock of 20 accepted today: ready 20 · Rp 200.000 · change 20 · Rp 200.000" })
    .toEqual([20, 20 * PER_UNIT, 20, 20 * PER_UNIT]);
  await acceptedToday(10);
  await expect
    .poll(readyToday, { timeout: 60_000, message: "the restock of 10 accepted today: ready 30 · Rp 300.000 · change 30 · Rp 300.000" })
    .toEqual([30, 30 * PER_UNIT, 30, 30 * PER_UNIT]);
}

const cell = (page: Page, key: string, field: string) => page.getByTestId(`analytic-cell-${key}-${field}`);

/** The cell, re-read (the address carries the metric) until it reads `want`. */
async function lands(page: Page, testId: string, want: string) {
  await expect(async () => {
    await page.reload();
    await expect(page.getByTestId(testId)).toHaveText(want, { timeout: 3_000 });
  }).toPass({ timeout: 45_000 });
}

/** The test ids of what a picker list holds, in order — `prefix` + a slug, the `-reason` lines left out. */
const idsIn = (scope: ReturnType<Page["getByTestId"]>, prefix: string, shape: RegExp) =>
  scope
    .locator(`[data-testid^="${prefix}"]`)
    .evaluateAll((els, re) => els.map((e) => e.getAttribute("data-testid") ?? "").filter((id) => new RegExp(re).test(id)), shape.source);

test.describe.configure({ mode: "serial", timeout: 180_000 });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  await seed();
});

// The given's role and case, VERBATIM (· is U+00B7), as acceptance_mark.case_of reads the doc's list.
const G1 = {
  role: "selling:owner",
  case: "group: daily · add type: ongoing stock · restock of 10 Product 1 from Supplier 1 into Warehouse 1 , ongoing",
};

// ── given 1 · add analytic metric — Ongoing stock ────────────────────────────────────────────────────────────────────
test.describe(`${G1.role} wants to see statistics (${G1.case})`, () => {
  test(`${G1.role} add analytic metric`, async ({ page }) => {
    const d = today();
    await signInAs(page, ONGOING_OWNER, PASSWORD, ground.ongoing.seller);
    // group: daily — Analitik over the last 7 days, a row a day.
    await page.goto("/analytic?g=daily&r=7d");
    await expect(page.getByTestId("current-user")).toHaveText(ONGOING_OWNER);

    await test.step("regression: the picker's last category is Aset, holding Stok siap first, then Stok dalam perjalanan — and Inventaris no longer lists Stok siap", async () => {
      await page.getByTestId("analytic-add-metric").click();
      const menu = page.getByTestId("analytic-metric-menu");
      await expect(menu).toBeVisible();
      const categories = await idsIn(menu, "analytic-category-", /^analytic-category-[a-z]+$/);
      expect(categories.at(-1), `the categories: ${categories.join(", ")}`).toBe("analytic-category-asset");

      await menu.getByTestId("analytic-category-inventory").click();
      const inventory = menu.getByTestId("analytic-category-inventory-metrics");
      await expect(inventory.getByTestId("analytic-metric-metrics-inventory-restock")).toBeVisible();
      await expect(inventory.getByTestId(`analytic-metric-${slugOf(READY)}`)).toHaveCount(0);

      await menu.getByTestId("analytic-category-asset").click();
      const assets = menu.getByTestId("analytic-category-asset-metrics");
      await expect(assets.getByTestId(`analytic-metric-${slugOf(ONGOING)}`)).toBeVisible();
      expect(await idsIn(assets, "analytic-metric-", /^analytic-metric-(?!.*-reason$)[a-z-]+$/)).toEqual([
        `analytic-metric-${slugOf(READY)}`,
        `analytic-metric-${slugOf(ONGOING)}`,
      ]);
      await menu.getByTestId("analytic-metric-done").click();
      await expect(menu).toBeHidden();
    });

    // THE WHEN — add analytic metric, type: ongoing stock: Add Metric › Aset › Stok dalam perjalanan, Done.
    await addMetric(page, "asset", ONGOING);
    await expect(page).toHaveURL(new RegExp(`[?&]m=${ONGOING.replaceAll("/", "(/|%2F)")}(&|$)`));
    await lands(page, `analytic-cell-${d}-ongoing_count`, "10");

    await test.step("then: ongoing transaction count 1", async () => {
      // The one restock, raised today and never accepted: on the way at today's end.
      await expect(cell(page, d, "ongoing_transaction_count")).toHaveText("1");
    });

    await test.step("then: ongoing count 10", async () => {
      await expect(cell(page, d, "ongoing_count")).toHaveText("10");
    });

    await test.step("then: ongoing amount Rp 100.000", async () => {
      // The restock line's total: 10 at Rp 10.000.
      await expect(cell(page, d, "ongoing_amount")).toHaveText(rupiah(10 * PER_UNIT));
    });

    await test.step("regression: a position, never summed — the headline is the last day's (1 · 10 · Rp 100.000) and yesterday, before the restock, had nothing on the way", async () => {
      await expect.soft(page.getByTestId("analytic-headline-ongoing_transaction_count-value")).toHaveText("1");
      await expect.soft(page.getByTestId("analytic-headline-ongoing_count-value")).toHaveText("10");
      await expect.soft(page.getByTestId("analytic-headline-ongoing_amount-value")).toHaveText(rupiah(10 * PER_UNIT));
      await expect.soft(cell(page, day(1), "ongoing_transaction_count")).toHaveText("0");
      await expect.soft(cell(page, day(1), "ongoing_count")).toHaveText("0");
    });
  });
});

// ── given 20 · add analytic metric — Ready stock, under Aset ─────────────────────────────────────────────────────────
const G20 = {
  role: "selling:owner",
  case: "group: daily · add type: ready stock · restock of 20 Product 1 accepted today · restock of 10 Product 1 accepted today",
};

test.describe(`${G20.role} wants to see statistics (${G20.case})`, () => {
  test(`${G20.role} add analytic metric`, async ({ page }) => {
    const d = today();
    await signInAs(page, READY_OWNER, PASSWORD, ground.ready.seller);
    // group: daily — Analitik over the last 7 days, a row a day.
    await page.goto("/analytic?g=daily&r=7d");
    await expect(page.getByTestId("current-user")).toHaveText(READY_OWNER);

    // THE WHEN — add analytic metric, type: ready stock: Add Metric › Aset › Stok siap, Done.
    await addMetric(page, "asset", READY);
    await expect(page).toHaveURL(new RegExp(`[?&]m=${READY.replaceAll("/", "(/|%2F)")}(&|$)`));
    await lands(page, `analytic-cell-${d}-on_hand_count`, "30");

    await test.step("then: ready count 30", async () => {
      // 20 + 10, both accepted today, every unit good on the rack: on hand at today's end.
      await expect(cell(page, d, "on_hand_count")).toHaveText("30");
    });

    await test.step("then: ready amount Rp 300.000", async () => {
      // Their value at today's end: 30 at Rp 10.000.
      await expect(cell(page, d, "on_hand_value")).toHaveText(rupiah(30 * PER_UNIT));
    });

    await test.step("then: change count +30", async () => {
      // Today's end minus today's start (0, nothing before the restocks) — a rise reads without a +.
      await expect(cell(page, d, "change_count")).toHaveText("30");
    });

    await test.step("then: change amount +Rp 300.000", async () => {
      await expect(cell(page, d, "change_amount")).toHaveText(rupiah(30 * PER_UNIT));
    });

    await test.step("regression: yesterday's row reads 0 everywhere (nothing before today), and the headline holds the last day's ready with the window's change — 30 · Rp 300.000 · 30 · Rp 300.000", async () => {
      for (const f of ["on_hand_count", "change_count"]) await expect.soft(cell(page, day(1), f), `yesterday ${f}`).toHaveText("0");
      for (const f of ["on_hand_value", "change_amount"]) await expect.soft(cell(page, day(1), f), `yesterday ${f}`).toHaveText(rupiah(0));
      await expect.soft(page.getByTestId("analytic-headline-on_hand_count-value")).toHaveText("30");
      await expect.soft(page.getByTestId("analytic-headline-on_hand_value-value")).toHaveText(rupiah(30 * PER_UNIT));
      await expect.soft(page.getByTestId("analytic-headline-change_count-value")).toHaveText("30");
      await expect.soft(page.getByTestId("analytic-headline-change_amount-value")).toHaveText(rupiah(30 * PER_UNIT));
    });

    await test.step("regression: a saved link carrying Stok siap still opens it, its chip on the bar", async () => {
      await page.goto(`/analytic?g=daily&r=7d&m=${READY}`);
      await expect(page.getByTestId(`analytic-chip-${slugOf(READY)}`)).toBeVisible();
      await expect(cell(page, d, "on_hand_count")).toHaveText("30");
    });
  });
});
