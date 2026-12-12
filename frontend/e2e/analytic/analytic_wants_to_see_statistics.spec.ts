import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { addMetric, asRoot, rupiah, signInAs, slugOf, today } from "../shared/metric_ground";
import { readXlsx } from "../shared/xlsx";
import { signIn } from "../session";

// ── the Analitik screen itself — docs/acceptances/analytic/report.md's e2e givens, as selling:owner ──────────────────
//
// e2e-tests-one-role: an acceptance typed `e2e` runs as ONE role, its role cell — selling:owner for every given here.
// Who may read what is proven by the Go tests; a given typed `frontend` by its Storybook story. An acceptance has no
// test file of its own (docs/acceptances/guide.md): one test.describe per given (named as the given, its case in
// parentheses VERBATIM), the role cell's test, and one test.step("then: …") per then, stored verbatim
// (acceptance_mark.py matches the literal text). A step that is no then is named `regression: …`.
//
// Kept, as selling:owner:
// - given 1 (first open · open menu Analytic · grouped by shop over the last 30 days), with the #187 default report
//   as a regression step; given 2 (frontend, ⬜) keeps its conflict test.fail at the same one role.
// - given 3 (group: daily · add type: orders created, ads expense · add analytic metric · each metric shown as its own
//   column); given 4's thens (frontend — one row per day, as-of date and time shown) stay steps of that test.
// - given 7 (group: shop · type: orders created · sort analytic report · rows ordered by orders created).
// - given 9 (report built · link opened in another tab · open analytic link · the same report shown).
// - the #187 regression tests: the team's default report (seller, warehouse #188, root team #189) and the report
//   remembered on the device.
// Removed: the selling:admin and selling:cs tests of givens 1, 3, 7, 9, and every role's test of the givens now typed
// lower — each ✅ by its cheaper test:
// - given 5 (group: daily · type: ads expense · add type: expenses · filter shop: Shop 1) →
//   frontend/src/pages/analytic/stories/Report.stories.tsx › AddingExpensesRemovesTheShopFilterAndSaysWhy.
// - given 6 (group: daily · change to group: shop · type: expenses) → Report.stories.tsx ›
//   AShopGroupRemovesExpensesAndSaysWhy. Its step "regression: Expenses stays in Add Metric, greyed with the same
//   reason" is pinned by src/pages/analytic/expense.stories.tsx › TheGroupsAndFiltersAsDecided (the menu's Expenses
//   greyed, reason "shops", `data-disabled`) and index.stories.tsx › InventoryGreyedByShop.
// - given 8 (group: daily · type: orders created · view analytic as graph) → Report.stories.tsx › TheSameRowsAsAGraph.
//   Its step "regression: the Table tab draws the same rows again" is pinned by index.stories.tsx › TheViewIsInTheLink.
// - given 10 (range longer than a year) → index.stories.tsx › ARangeOverAYearDrawsNoReport (+ …Indonesian).
// - given 11 (warehouse:owner · group: seller · add type: restock) → Report.stories.tsx › AWarehouseBySellerSeesNoMoney.
//   Its step "regression: the seller itself reads those columns on the same report" is pinned by
//   backend/services/inventory_service/inventory_v1/restock_metric_data_test.go ›
//   TestRestockMetric_SumsTheAcceptsOnTheirDays and the e2e
//   analytic/inventory_metric_wants_to_see_restock_transfer_and_ready_stock.spec.ts (the seller reads Restock's value).
//
// Business rules (docs/business/analytic/rpc_provide.md, rpc_provide_decision.md):
// - the-report-lives-in-the-url — the group, the metrics, the filters, the sort, the page and the view (`v=graph`) are
//   the address, so a link opened in another tab is the same report (compare-in-another-tab-for-now); a link carries
//   the report, never access.
// - a-table-sorts-from-its-headings / one-sort-field-per-table — a heading sorts largest first, then flips.
// - a-money-metric-says-as-of-when — the figures say as of when.
// - a-warehouse-sees-no-seller-money — a warehouse's Orders created comes without the seller's money (the #188 test).
// - the-rows-are-the-keys-step-one-sends — a time group sorted by its period is the window's every day (the spine).
// - analytic-opens-on-the-teams-default-report (#187, owner "A", 2026-12-01) — a bare /analytic, the menu's entry, opens
//   the team's default report and the link is rewritten to it: a seller Orders created by shop over the last 30 days,
//   most orders first; a warehouse Orders created by seller (Penjual) over the last 30 days, most orders first, counts
//   only (🔄 owner "B", #188); the root team Daily × Orders created over the last 30 days — every team's orders per day,
//   newest day first, money shown (🔄 owner "A", #189). A link carrying a report wins.
// - the-analytic-report-downloads-as-excel (#377, owner A, 2026-12-11) — Ekspor reads the report page after page with
//   the table's own reads and writes ONE .xlsx in the browser: the screen's columns and headings, every row in its sort,
//   exact numbers, a warehouse's file without the seller's money (the regression describe at the end).
// - the-last-report-is-remembered-on-the-device (#187) — every change is kept on the device per person per team
//   (`analytic.report.v1:<user id>:<team id>`) while it differs from the default; the menu opens it again; opening a
//   link changes nothing kept; Reset to default puts the default back and forgets it.
//
// GROUND (beforeAll, as root, through the API from the test runner): one selling team S with its owner and THREE
// shops — A, B, C — the owner on each; one warehouse W with its owner and a rack, stocked by S's restock of 10 units
// (Rp 100.000, created and accepted today) — the stock the orders take. Today S places ONE order on A (platform total
// Rp 900.000), THREE on B (Rp 100.000 each) and TWO on C (Rp 200.000 each) — so by orders created the shops rank B, C, A
// while by MP total they rank A, C, B. Ads expense: A Rp 100.000 today and Rp 70.000 two days ago, B Rp 50.000 today.
// Nothing is written to the server after the seed: every test only reads it.
// The doc's seed words: Selling 1 = S ("E2E Analytic Report Seller <SUFFIX>"), Warehouse 1 = W ("E2E Analytic Report
// WH <SUFFIX>"), Shop 1 / Shop 2 = shops A / B ("E2E Analytic Shop A|B <SUFFIX>"); C is a third shop the sort reads.

const DIGITS = Date.now().toString().slice(-6);
const SUFFIX = `${DIGITS}a`;
const PASSWORD = "e2e-analytic-report-pass-1";
const PRODUCT = `Sabun Analitik ${SUFFIX}`;
const STOCK = 10;
const RESTOCK_TOTAL = 100_000;

const ORDERS = "metrics/orders/created";
const ADS = "metrics/ads";

// The users the tests sign in as: the role cell (selling:owner), and the warehouse owner the #188 test opens as.
const SELLING = [{ role: "ROLE_SELLING_OWNER", key: "sown", side: "selling" }] as const;
const WAREHOUSE = [{ role: "ROLE_WAREHOUSE_OWNER", key: "wown", side: "warehouse" }] as const;
type Role = (typeof SELLING)[number] | (typeof WAREHOUSE)[number];
const OWNER = SELLING[0];

// The shops: their orders today (count, platform total each) and their ads expense (today, two days ago).
const SHOPS = {
  A: { orders: 1, platformTotal: 900_000, adsToday: 100_000, adsBefore: 70_000 },
  B: { orders: 3, platformTotal: 100_000, adsToday: 50_000, adsBefore: 0 },
  C: { orders: 2, platformTotal: 200_000, adsToday: 0, adsBefore: 0 },
} as const;
type ShopKey = keyof typeof SHOPS;
const ORDERS_TODAY = 6;
const ADS_TODAY = 150_000;

const username = (key: string) => `e2eua${key}${SUFFIX}`;

const ground = {
  team: "",
  warehouse: "",
  shops: {} as Record<ShopKey, { id: string; name: string }>,
  users: {} as Record<string, string>,
};

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** The window's days, newest first — the spine a time group sorted by its period draws. */
const lastDays = (n: number) => Array.from({ length: n }, (_, i) => addDays(today(), -i));

async function seed() {
  const team = async (name: string, teamCode: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
  ground.team = await team(`E2E Analytic Report Seller ${SUFFIX}`, `UAS${DIGITS}`, "TEAM_TYPE_SELLING");
  ground.warehouse = await team(`E2E Analytic Report WH ${SUFFIX}`, `UAW${DIGITS}`, "TEAM_TYPE_WAREHOUSE");
  await asRoot("selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
    teamId: ground.team,
    warehouseId: ground.warehouse,
  });
  await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 1, minFee: 0 });

  const users: Record<string, string> = {};
  for (const r of [...SELLING, ...WAREHOUSE]) {
    const made = await asRoot("user.v1.UserService/CreateUser", {
      teamId: r.side === "selling" ? ground.team : ground.warehouse,
      username: username(r.key),
      password: PASSWORD,
      name: `Analytic Report ${r.key} ${SUFFIX}`,
      role: r.role,
    });
    users[r.key] = String(made.user.id);
  }
  ground.users = users;

  // The product's units on W's rack, paid from S's operational account — the stock the orders below take (an order
  // with no stock to take is refused).
  const rack = String((await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `ua-${DIGITS}` })).rack.id);
  const category = (await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E Analytic Report ${SUFFIX}` })).category.id;
  const product = (
    await asRoot("product.v1.ProductService/ProductCreate", {
      teamId: ground.team,
      productCodePart: `UAK${DIGITS}`,
      name: PRODUCT,
      categoryId: category,
    })
  ).product;
  const account = (
    await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
      teamId: ground.team,
      type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
      provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
      name: `E2E analytic report ${SUFFIX}`,
      holderName: "E2E",
      accountNumber: `E2E-UA-${SUFFIX}`,
      openingBalance: 10_000_000,
      openingOn: addDays(today(), -7),
    })
  ).account.id;
  const restock = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground.team,
    warehouseId: ground.warehouse,
    financeAccountId: account,
    items: [{ productId: product.id, productCode: product.productCode, name: PRODUCT, count: STOCK, total: RESTOCK_TOTAL }],
  });
  await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.warehouse,
    requestId: restock.request.id,
    lines: [{ itemId: restock.request.items[0].id, receivedCount: STOCK, placements: [{ placementId: rack, quantity: STOCK }] }],
  });

  for (const k of Object.keys(SHOPS) as ShopKey[]) {
    const s = SHOPS[k];
    const name = `E2E Analytic Shop ${k} ${SUFFIX}`;
    const shop = String(
      (
        await asRoot("selling.v1.ShopService/ShopCreate", {
          teamId: ground.team,
          name,
          shopCode: `UA${k}${DIGITS}`,
          marketplace: "MARKETPLACE_SHOPEE",
        })
      ).shop.id,
    );
    // Root first — the first grant is the shop's primary CS; then the selling owner, so it reads the shop as a filter.
    await asRoot("selling.v1.ShopService/ShopUserAdd", { teamId: ground.team, shopId: shop, userId: ROOT_USER_ID });
    await asRoot("selling.v1.ShopService/ShopUserAdd", { teamId: ground.team, shopId: shop, userId: users[OWNER.key] });
    ground.shops[k] = { id: shop, name };

    for (let i = 1; i <= s.orders; i++) {
      const ref = `UA${DIGITS}${k}${i}`;
      await asRoot("selling.v1.OrderService/OrderCreate", {
        idempotencyKey: `e2e-analytic-report-${k}-${i}-${SUFFIX}`,
        shipmentChannelId: "1",
        teamId: ground.team,
        shopId: shop,
        warehouseId: ground.warehouse,
        customerName: `E2E Analytic Buyer ${k}${i} ${SUFFIX}`,
        platformTotal: s.platformTotal,
        platformCreatedAtUnix: Math.floor(Date.now() / 1000),
        orderExternalRefId: ref,
        receiptCode: `J${ref}`,
        items: [{ productId: product.id, productCode: product.productCode, name: PRODUCT, quantity: 1 }],
      });
    }

    const ads = async (amount: number, occurredAt: string) =>
      asRoot("expense.v1.ExpenseService/ExpenseCreate", {
        teamId: ground.team,
        kind: "EXPENSE_KIND_ADS",
        type: "EXPENSE_TYPE_ADS_MARKETPLACE",
        amount,
        occurredAt,
        shopId: shop,
        note: `E2E analytic report ads ${k} ${SUFFIX}`,
        financeAccountId: account,
      });
    if (s.adsToday > 0) await ads(s.adsToday, today());
    if (s.adsBefore > 0) await ads(s.adsBefore, addDays(today(), -2));
  }
}

const sign = (page: Page, r: Role) =>
  signInAs(page, username(r.key), PASSWORD, r.side === "selling" ? ground.team : ground.warehouse);

/** Signed in as the role, on the report's address, re-read until `testId` reads `want` (the folds are asynchronous). */
async function open(page: Page, r: Role, address: string, testId: string, want: string | RegExp) {
  await sign(page, r);
  await expect(async () => {
    await page.goto(address);
    await expect(page.getByTestId("current-user")).toHaveText(username(r.key), { timeout: 5_000 });
    await expect(page.getByTestId(testId)).toHaveText(want, { timeout: 3_000 });
  }).toPass({ timeout: 45_000 });
}

/** The table's rows, top to bottom, by their keys. */
async function rowKeys(page: Page): Promise<string[]> {
  return (await page.locator('[data-testid^="analytic-row-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid") ?? ""))).map(
    (id) => id.replace(/^analytic-row-/, ""),
  );
}

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(300_000);
  await seed();
});

// ── given 1 · open menu Analytic — first open (and given 2's conflict) ───────────────────────────────────────────────
//
// #187 (analytic-opens-on-the-teams-default-report, owner "A", 2026-12-01): the menu's bare /analytic now opens the
// seller's default report — Orders created by shop over the last 30 days, most orders first — and rewrites the link to
// it. Given 1's then still holds, with Orders created on it. Given 2's then (frontend, ⬜), "hint to add a metric
// shown", contradicts that later decision: it is the test.fail (conflict) below, and given 1's test proves the default
// instead (regression step). Given 2's row is the owner's / hfrada's to reword (the hand-off reported it to him).

/** The menu's entry: signed in as the role, on its home, Analytic clicked in the sidebar. */
async function openFromMenu(page: Page, r: Role) {
  await sign(page, r);
  await page.goto("/");
  await expect(page.getByTestId("current-user")).toHaveText(username(r.key));
  await page.getByTestId("sidebar").locator('a[href="/analytic"]').click();
  await expect(page.getByTestId("analytic-page")).toBeVisible();
}

/** The address's report keys, sorted by name — what a menu open is rewritten to. */
const reportParams = (page: Page) => [...new URL(page.url()).searchParams.entries()].sort(([a], [b]) => a.localeCompare(b));
const SELLER_DEFAULT = [
  ["g", "shop"],
  ["m", ORDERS],
  ["r", "30d"],
];
// #188: a warehouse groups by seller (`g=team`, the selling teams it ships for).
const WAREHOUSE_DEFAULT = [
  ["g", "team"],
  ["m", ORDERS],
  ["r", "30d"],
];
// #189: the root team (team 1) reads every team's orders by day.
const ROOT_TEAM = "1";
const ROOT_DEFAULT = [
  ["g", "daily"],
  ["m", ORDERS],
  ["r", "30d"],
];

test.describe("selling:owner wants to see statistics (first open)", () => {
  test("selling:owner open menu Analytic", async ({ page }) => {
    const { A, B, C } = ground.shops;
    // WHEN — Analytic, from the menu.
    await openFromMenu(page, OWNER);

    await test.step("then: grouped by shop over the last 30 days", async () => {
      await expect(page.getByTestId("analytic-group")).toHaveText("Shop");
      await expect(page.getByTestId("analytic-range")).toHaveText("Last 30 days");
    });

    await test.step("regression: the seller's default report — Orders created by shop, most orders first (#187)", async () => {
      // The link is rewritten to the report it opened on, so a sent link or a new tab carries it.
      await expect.poll(() => reportParams(page)).toEqual(SELLER_DEFAULT);
      await expect(page.getByTestId(`analytic-chip-${slugOf(ORDERS)}`)).toBeVisible();
      await expect(page.getByTestId("analytic-empty")).toHaveCount(0);
      // The default itself has nothing to reset to.
      await expect(page.getByTestId("analytic-reset")).toHaveCount(0);
      // The orders' fold is asynchronous: re-read the rewritten link (the same report) until B has its three.
      await expect(async () => {
        await page.reload();
        await expect(page.getByTestId(`analytic-cell-${B.id}-created_count`)).toHaveText(String(SHOPS.B.orders), { timeout: 3_000 });
      }).toPass({ timeout: 45_000 });
      await expect(page.getByTestId("analytic-sort-created_count")).toHaveAttribute("data-sort", "desc");
      await expect.poll(() => rowKeys(page)).toEqual([B.id, C.id, A.id]);
      await expect(page.getByTestId(`analytic-cell-${A.id}-created_count`)).toHaveText(String(SHOPS.A.orders));
    });
  });

  // CONFLICT — given 2's then, as written, against the owner's later decision (the section's note above).
  test("selling:owner open menu Analytic (conflict: analytic-opens-on-the-teams-default-report)", async ({ page }) => {
    test.fail(
      true,
      "conflict: analytic-opens-on-the-teams-default-report (owner \"A\", 2026-12-01, #187) — the menu's bare /analytic opens the seller's default report (Orders created by shop), so a first open shows no add-a-metric hint; report.md given 2's then is the owner's / hfrada's to reword",
    );
    await openFromMenu(page, SELLING[0]);
    await expect(page.getByTestId("analytic-group")).toHaveText("Shop");

    await test.step("then: hint to add a metric shown", async () => {
      await expect(page.getByTestId("analytic-empty")).toHaveText(
        "Add a metric to start — each metric becomes columns, and each of the shops a row.",
        { timeout: 5_000 },
      );
      await expect(page.getByTestId("analytic-add-metric")).toBeVisible();
      await expect(page.getByTestId("analytic-table")).toHaveCount(0);
    });
  });
});

// ── #187 · the team's default report, and the report remembered on the device ───────────────────────────────────────
//
// No acceptance row of its own (the hand-off's *new behaviour to spec*), so the describe names no given.

test.describe("regression: Analytic opens on the team's default and remembers the report (#187)", () => {
  test("a warehouse opens on Orders created by seller over the last 30 days, most orders first, counts only (#188)", async ({ page }) => {
    const seller = ground.team;
    await openFromMenu(page, WAREHOUSE[0]);
    // #188 (the owner's later 🔄 "B" on analytic-opens-on-the-teams-default-report): grouped by Seller / Penjual — the
    // selling teams it ships for — no longer Daily; the link is rewritten to it.
    await expect.poll(() => reportParams(page)).toEqual(WAREHOUSE_DEFAULT);
    await expect(page.getByTestId("analytic-group")).toHaveText("Seller");
    await expect(page.getByTestId("analytic-range")).toHaveText("Last 30 days");
    await expect(page.getByTestId(`analytic-chip-${slugOf(ORDERS)}`)).toBeVisible();
    await expect(page.getByTestId("analytic-empty")).toHaveCount(0);
    await expect(page.getByTestId("analytic-reset")).toHaveCount(0);
    // The six orders it ships (its only ones), on its one seller's row and in the headline …
    await expect(async () => {
      await page.reload();
      await expect(page.getByTestId(`analytic-cell-${seller}-created_count`)).toHaveText(String(ORDERS_TODAY), { timeout: 3_000 });
    }).toPass({ timeout: 45_000 });
    await expect(page.getByTestId("analytic-headline-created_count-value")).toHaveText(String(ORDERS_TODAY));
    expect(await rowKeys(page)).toEqual([seller]);
    // … most orders first …
    await expect(page.getByTestId("analytic-sort-created_count")).toHaveAttribute("data-sort", "desc");
    // … and none of the seller's money (a-warehouse-sees-no-seller-money).
    for (const f of ["created_total", "mp_total"]) {
      await expect(page.getByTestId(`analytic-headline-${f}`)).toHaveCount(0);
      await expect(page.getByTestId(`analytic-sort-${f}`)).toHaveCount(0);
      await expect(page.getByTestId(`analytic-cell-${seller}-${f}`)).toHaveCount(0);
    }
  });

  test("the root team opens on Daily × Orders created over the last 30 days — every team's orders per day, newest day first, money shown — and Reset to default goes back to it (#189)", async ({
    page,
  }) => {
    const day = today();
    const key = `analytic.report.v1:${ROOT_USER_ID}:${ROOT_TEAM}`;
    const stored = () => page.evaluate((k) => window.localStorage.getItem(k), key);
    // Root, signed in, working in the ROOT team (team 1) — the active team is per tab, in sessionStorage.
    await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
    await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ROOT_TEAM);
    const menu = async () => {
      await page.goto("/");
      await expect(page.getByTestId("current-user")).toHaveText(ROOT_USERNAME);
      await page.getByTestId("sidebar").locator('a[href="/analytic"]').click();
      await expect(page.getByTestId("analytic-page")).toBeVisible();
    };

    // WHEN — Analytic, from the menu, nothing remembered.
    await menu();
    await expect.poll(() => reportParams(page)).toEqual(ROOT_DEFAULT);
    await expect(page.getByTestId("analytic-group")).toHaveText("Daily");
    await expect(page.getByTestId("analytic-range")).toHaveText("Last 30 days");
    await expect(page.getByTestId(`analytic-chip-${slugOf(ORDERS)}`)).toBeVisible();
    await expect(page.getByTestId("analytic-empty")).toHaveCount(0);
    await expect(page.getByTestId("analytic-reset")).toHaveCount(0);
    expect(await stored()).toBeNull();

    // Every team's orders added up per day: today's row holds at least this spec's six (other specs' orders of today
    // land in it too — the root team reads them all), and so does the headline.
    const atLeast = async (testId: string) => {
      const text = ((await page.getByTestId(testId).textContent({ timeout: 3_000 })) ?? "").trim();
      return /^\d[\d.]*$/.test(text) ? Number(text.replace(/\./g, "")) : -1;
    };
    await expect(async () => {
      await page.reload();
      await expect(page.getByTestId(`analytic-cell-${day}-created_count`)).toHaveText(/^\d[\d.]*$/, { timeout: 3_000 });
      expect(await atLeast(`analytic-cell-${day}-created_count`)).toBeGreaterThanOrEqual(ORDERS_TODAY);
    }).toPass({ timeout: 45_000 });
    await expect(page.getByTestId("analytic-headline-created_count-value")).toHaveText(/^\d[\d.]*$/);
    expect(await atLeast("analytic-headline-created_count-value")).toBeGreaterThanOrEqual(ORDERS_TODAY);
    // Newest day first: the rows are the window's days, from today back.
    const keys = await rowKeys(page);
    expect(keys.length).toBeGreaterThan(0);
    expect(keys).toEqual(lastDays(30).slice(0, keys.length));
    // Money shown — the root team is no warehouse.
    for (const f of ["created_total", "mp_total"]) {
      await expect(page.getByTestId(`analytic-sort-${f}`)).toHaveCount(1);
      await expect(page.getByTestId(`analytic-cell-${day}-${f}`)).toHaveCount(1);
    }

    // A change — another group — is kept, and offers Reset to default …
    await page.getByTestId("analytic-group").click();
    const other = page.locator('[data-testid^="analytic-group-option-"]:not([data-testid="analytic-group-option-daily"])').first();
    await expect(other).toBeVisible();
    await other.click();
    await expect(page.getByTestId("analytic-group")).not.toHaveText("Daily");
    await expect.poll(stored).not.toBeNull();
    await expect(page.getByTestId("analytic-reset")).toBeVisible();

    // … which goes back to the root team's Daily report and forgets the change.
    await page.getByTestId("analytic-reset").click();
    await expect(page.getByTestId("analytic-group")).toHaveText("Daily");
    await expect.poll(() => reportParams(page)).toEqual(ROOT_DEFAULT);
    await expect(page.getByTestId("analytic-reset")).toHaveCount(0);
    await expect.poll(stored).toBeNull();
    await menu();
    await expect(page.getByTestId("analytic-group")).toHaveText("Daily");
    await expect.poll(() => reportParams(page)).toEqual(ROOT_DEFAULT);
  });

  test("a change is remembered for the next visit from the menu, a link opens its own report, Reset to default forgets it", async ({
    page,
  }) => {
    const r = SELLING[0];
    const key = `analytic.report.v1:${ground.users[r.key]}:${ground.team}`;
    const stored = () => page.evaluate((k) => window.localStorage.getItem(k), key);
    const menu = async () => {
      await page.goto("/");
      await expect(page.getByTestId("current-user")).toHaveText(username(r.key));
      await page.getByTestId("sidebar").locator('a[href="/analytic"]').click();
      await expect(page.getByTestId("analytic-page")).toBeVisible();
    };

    await openFromMenu(page, r);
    await expect(page.getByTestId("analytic-group")).toHaveText("Shop");
    await expect.poll(() => reportParams(page)).toEqual(SELLER_DEFAULT);
    // The default stores nothing.
    expect(await stored()).toBeNull();

    // A change — Group by › Daily — is kept by itself, with no Save.
    await page.getByTestId("analytic-group").click();
    const daily = page.getByTestId("analytic-group-option-daily");
    await expect(daily).toBeVisible();
    await daily.click();
    await expect(page.getByTestId("analytic-group")).toHaveText("Daily");
    await expect(page).toHaveURL(/[?&]g=daily(&|$)/);
    await expect.poll(stored).not.toBeNull();
    await expect(page.getByTestId("analytic-reset")).toBeVisible();

    // A new visit from the menu opens the remembered report, not the default.
    await menu();
    await expect(page.getByTestId("analytic-group")).toHaveText("Daily");
    await expect(page.getByTestId(`analytic-chip-${slugOf(ORDERS)}`)).toBeVisible();
    await expect.poll(() => new URL(page.url()).searchParams.get("g")).toBe("daily");
    const kept = await stored();

    // A link carrying a report opens exactly that report, and changes nothing kept.
    await page.goto(`/analytic?g=shop&m=${ADS}&r=7d`);
    await expect(page.getByTestId("analytic-group")).toHaveText("Shop");
    await expect(page.getByTestId(`analytic-chip-${slugOf(ADS)}`)).toBeVisible();
    await expect(page.getByTestId(`analytic-chip-${slugOf(ORDERS)}`)).toHaveCount(0);
    expect(await stored()).toBe(kept);
    await menu();
    await expect(page.getByTestId("analytic-group")).toHaveText("Daily");

    // Reset to default — the default back, the kept report forgotten …
    await page.getByTestId("analytic-reset").click();
    await expect(page.getByTestId("analytic-group")).toHaveText("Shop");
    await expect.poll(() => reportParams(page)).toEqual(SELLER_DEFAULT);
    await expect(page.getByTestId("analytic-reset")).toHaveCount(0);
    await expect.poll(stored).toBeNull();
    // … so the next visit from the menu opens the default again.
    await menu();
    await expect(page.getByTestId("analytic-group")).toHaveText("Shop");
    await expect.poll(() => reportParams(page)).toEqual(SELLER_DEFAULT);
  });
});

// ── given 3 · add analytic metric — group: daily · add type: orders created, ads expense (+ given 4's thens) ─────────

test.describe("selling:owner wants to see statistics (group: daily · add type: orders created, ads expense)", () => {
  test("selling:owner add analytic metric", async ({ page }) => {
    const day = today();
    await sign(page, OWNER);
    await page.goto("/analytic?g=daily&r=7d");
    await expect(page.getByTestId("current-user")).toHaveText(username(OWNER.key));
    await expect(page.getByTestId("analytic-group")).toHaveText("Daily");

    // WHEN — Add Metric › Order › Orders created, then Add Metric › Expense › Ads expense.
    await addMetric(page, "order", ORDERS);
    await addMetric(page, "expense", ADS);
    await expect(page).toHaveURL(new RegExp(`[?&]m=${ORDERS.replaceAll("/", "%2F")}%2C${ADS.replaceAll("/", "%2F")}(&|$)`));
    // The orders' fold is asynchronous: re-read until today's row has them.
    await expect(async () => {
      await page.reload();
      await expect(page.getByTestId(`analytic-cell-${day}-created_count`)).toHaveText(String(ORDERS_TODAY), { timeout: 3_000 });
    }).toPass({ timeout: 45_000 });

    await test.step("then: each metric shown as its own column", async () => {
      await expect(page.getByTestId(`analytic-chip-${slugOf(ORDERS)}`)).toBeVisible();
      await expect(page.getByTestId(`analytic-chip-${slugOf(ADS)}`)).toBeVisible();
      // Each metric its own heading, over its own columns (the-analytic-table-heads-each-metric-over-its-fields, #417):
      // row 1 names Orders created once across its three figures and Ads expense over its one; row 2 holds the figures
      // in the short words under them. The period spans both rows.
      expect(await headingGrid(page)).toEqual([
        ["Period", "Orders created", "", "", "Ads expense"],
        ["", "Count", "Total", "MP total", "Amount"],
      ]);
      await expect(page.getByTestId(`analytic-head-metric-${slugOf(ORDERS)}`)).toHaveText("Orders created");
      await expect(page.getByTestId(`analytic-head-metric-${slugOf(ORDERS)}`)).toHaveAttribute("colspan", "3");
      await expect(page.getByTestId(`analytic-head-metric-${slugOf(ADS)}`)).toHaveText("Ads expense");
      // The sort stays on the figures' own headings.
      await expect(page.getByTestId("analytic-sort-created_count")).toHaveText("Count");
      await expect(page.getByTestId("analytic-sort-amount")).toHaveText("Amount");
      // Today's row carries both: the six orders and the day's ads; two days ago only the ads.
      await expect(page.getByTestId(`analytic-cell-${day}-created_count`)).toHaveText(String(ORDERS_TODAY));
      await expect(page.getByTestId(`analytic-cell-${day}-amount`)).toHaveText(rupiah(ADS_TODAY));
      await expect(page.getByTestId(`analytic-cell-${addDays(day, -2)}-amount`)).toHaveText(rupiah(SHOPS.A.adsBefore));
      await expect(page.getByTestId(`analytic-cell-${addDays(day, -2)}-created_count`)).toHaveText(/^(0|—)$/);
    });

    await test.step("then: one row per day", async () => {
      // The last 7 days, newest first — each day once, none missing, the two metrics on the same row.
      expect(await rowKeys(page)).toEqual(lastDays(7));
      for (const key of lastDays(7)) {
        await expect(page.getByTestId(`analytic-row-${key}`).locator("td")).toHaveCount(5);
      }
    });

    await test.step("then: as-of date and time shown", async () => {
      await expect(page.getByTestId("analytic-as-of")).toHaveText(/^As of \d{1,2} [A-Z][a-z]{2,}( \d{4})? \d{2}:\d{2} WIB$/);
    });
  });
});

// ── given 7 · sort analytic report — group: shop · type: orders created ──────────────────────────────────────────────

test.describe("selling:owner wants to see statistics (group: shop · type: orders created)", () => {
  test("selling:owner sort analytic report", async ({ page }) => {
    const { A, B, C } = ground.shops;
    const counts = async () => {
      const keys = await rowKeys(page);
      return Promise.all(keys.map(async (k) => Number(await page.getByTestId(`analytic-cell-${k}-created_count`).textContent())));
    };
    // GIVEN — Orders created by shop, ranked by MP total: A (Rp 900.000), C (Rp 400.000), B (Rp 300.000).
    await open(
      page,
      OWNER,
      `/analytic?g=shop&m=${ORDERS}&r=7d&s=${ORDERS}:mp_total:desc`,
      `analytic-cell-${B.id}-created_count`,
      String(SHOPS.B.orders),
    );
    await expect.poll(() => rowKeys(page)).toEqual([A.id, C.id, B.id]);

    // WHEN — the Orders created heading: largest first.
    await page.getByTestId("analytic-sort-created_count").click();

    await test.step("then: rows ordered by orders created", async () => {
      await expect(page.getByTestId("analytic-sort-created_count")).toHaveAttribute("data-sort", "desc");
      await expect(page).toHaveURL(new RegExp(`[?&]s=${ORDERS.replaceAll("/", "%2F")}%3Acreated_count%3Adesc(&|$)`));
      await expect.poll(() => rowKeys(page)).toEqual([B.id, C.id, A.id]);
      expect(await counts()).toEqual([3, 2, 1]);
      // The heading again: flipped, smallest first.
      await page.getByTestId("analytic-sort-created_count").click();
      await expect(page.getByTestId("analytic-sort-created_count")).toHaveAttribute("data-sort", "asc");
      await expect.poll(() => rowKeys(page)).toEqual([A.id, C.id, B.id]);
      expect(await counts()).toEqual([1, 2, 3]);
    });
  });
});

// ── given 9 · open analytic link — report built · link opened in another tab ─────────────────────────────────────────

test.describe("selling:owner wants to see statistics (report built · link opened in another tab)", () => {
  test("selling:owner open analytic link", async ({ page }) => {
    const { A, B } = ground.shops;
    // What a tab shows of the report: its group, range, metrics, sort, rows and every cell, in order.
    const report = async (p: Page) => ({
      group: (await p.getByTestId("analytic-group").textContent())?.trim(),
      range: (await p.getByTestId("analytic-range").textContent())?.trim(),
      chips: await p.locator('[data-testid^="analytic-chip-"]:not([data-testid$="-remove"])').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid"))),
      sort: await p.locator('[data-testid^="analytic-sort-"][data-sort]').evaluateAll((els) => els.map((e) => `${e.getAttribute("data-testid")}:${e.getAttribute("data-sort")}`)),
      rows: await p.locator('[data-testid^="analytic-row-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid"))),
      cells: await p.locator('[data-testid^="analytic-cell-"]').evaluateAll((els) => els.map((e) => `${e.getAttribute("data-testid")}=${(e.textContent ?? "").trim()}`)),
    });

    // GIVEN — a report built on the screen: by shop, last 7 days, Orders created and Ads expense, sorted by ads.
    await open(page, OWNER, "/analytic?g=shop&r=7d", "analytic-group", "Shop");
    await addMetric(page, "order", ORDERS);
    await addMetric(page, "expense", ADS);
    await page.getByTestId("analytic-sort-amount").click();
    await expect(page.getByTestId("analytic-sort-amount")).toHaveAttribute("data-sort", "desc");
    await expect(async () => {
      await expect(page.getByTestId(`analytic-cell-${A.id}-amount`)).toHaveText(rupiah(SHOPS.A.adsToday + SHOPS.A.adsBefore), { timeout: 3_000 });
      await expect(page.getByTestId(`analytic-cell-${A.id}-created_count`)).toHaveText(String(SHOPS.A.orders), { timeout: 3_000 });
    }).toPass({ timeout: 45_000 });
    await expect.poll(() => rowKeys(page)).toEqual([A.id, B.id]);
    const built = await report(page);
    const link = page.url();

    // WHEN — the link, opened in another tab.
    const tab = await page.context().newPage();
    await tab.goto(link);

    await test.step("then: the same report shown", async () => {
      await expect(tab).toHaveURL(link);
      await expect(tab.getByTestId(`analytic-cell-${A.id}-amount`)).toHaveText(rupiah(SHOPS.A.adsToday + SHOPS.A.adsBefore));
      await expect.poll(() => report(tab)).toEqual(built);
      expect(built.rows).toEqual([`analytic-row-${A.id}`, `analytic-row-${B.id}`]);
    });
    await tab.close();
  });
});

// ── regression: Ekspor downloads the whole report as Excel, made in the browser (#377) ─────────────────────────────
//
// the-analytic-report-downloads-as-excel (docs/business/analytic/rpc_provide_decision.md, owner A, 2026-12-11): the
// frontend reads the report page after page — the table's own reads, 200 rows a page — until every row is in, then
// writes ONE .xlsx in the browser: the screen's columns and headings, every row in the screen's sort, the figures exact
// numbers, a warehouse's hidden money left out as on its screen (a-report-export-is-the-whole-view-as-a-file). No
// acceptance row names it (the hand-off's *Acceptance thens: none*); the stories (Pages/Every Team/Analytic/Export) pin
// the progress line, Batal and a failed read — these prove the file against the real server.
//
// Daily over the last 300 days: the spine is 300 rows, so the export must read past its first 200-row page. The file is
// checked against the TABLE as drawn — its headings, its first screen page, screen page 11 (rows 201–220, across the
// export's page edge) and its last row — and the seeded figures as exact numbers.

const EXPORT_DAYS = 300;

/** The report's address, daily over the export window — on screen page `p` of 20 rows when given. */
const exportAddress = (metrics: string, p?: number) =>
  `/analytic?g=daily&m=${metrics}&r=${EXPORT_DAYS}d${p === undefined ? "" : `&p=${p}&n=20`}`;

/**
 * The table's heading as it lays out — one list per heading row, a heading at the column it starts, and the cells its
 * spans cover "" (a metric's name across its figures, the group's column down both rows). That is the grid the export's
 * two header rows must hold too (the-analytic-table-heads-each-metric-over-its-fields).
 */
async function headingGrid(page: Page): Promise<string[][]> {
  return page
    .getByTestId("analytic-table")
    .locator("thead")
    .evaluate((thead) => {
      const grid: string[][] = [];
      [...thead.querySelectorAll("tr")].forEach((tr, r) => {
        const row = (grid[r] ??= []);
        let at = 0;
        for (const th of [...tr.querySelectorAll("th")]) {
          while (row[at] !== undefined) at++;
          const text = (th.textContent ?? "").replace(/\s+/g, " ").trim();
          for (let down = 0; down < th.rowSpan; down++) {
            for (let across = 0; across < th.colSpan; across++) {
              (grid[r + down] ??= [])[at + across] = down === 0 && across === 0 ? text : "";
            }
          }
          at += th.colSpan;
        }
      });
      return grid;
    });
}

/** The table as drawn: its heading grid (headingGrid), and each row's cells as text — the period's label, then the figures. */
async function drawnTable(page: Page): Promise<{ headings: string[][]; rows: string[][] }> {
  const headings = await headingGrid(page);
  const rows = await page
    .locator('[data-testid^="analytic-row-"]')
    .evaluateAll((els) => els.map((tr) => [...tr.querySelectorAll("td")].map((td) => (td.textContent ?? "").replace(/\s+/g, " ").trim())));
  return { headings, rows };
}

/**
 * A drawn row as the file must hold it: the label as is; a figure as its number — the screen's "—" (unset) an empty
 * cell, else the digits of what it reads (every figure here is a whole count or a whole rupiah amount).
 */
const asFileRow = (drawn: string[]) => [
  drawn[0]!,
  ...drawn.slice(1).map((text) => (text === "—" ? "" : String(Number(text.replace(/[^\d]/g, ""))))),
];

/** A file row compared the same way: a number cell as its rounded number, an empty one (or none) "". */
const fileRow = (row: string[] | undefined, width: number) =>
  Array.from({ length: width }, (_, i) => {
    const cell = row?.[i] ?? "";
    return i === 0 || cell === "" ? cell : String(Math.round(Number(cell)));
  });

/**
 * The file's header rows: the table's two heading rows (#417 — each metric's name over its fields), so the day rows
 * start on the third.
 */
const HEADER_ROWS = 2;

/** The heading grid as the file reads back — a row ends at its last filled cell (readXlsx). */
const asFileHeader = (grid: string[][]) =>
  grid.map((row) => {
    const out = [...row];
    while (out.length > 0 && out[out.length - 1] === "") out.pop();
    return out;
  });

/** Ekspor pressed, the download taken: its name and its sheets. */
async function exportReport(page: Page) {
  await expect(page.getByTestId("analytic-export")).toBeEnabled();
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), page.getByTestId("analytic-export").click()]);
  return { name: download.suggestedFilename(), sheets: readXlsx(await download.path()) };
}

test.describe("regression: Ekspor downloads the whole report as Excel, made in the browser (#377)", () => {
  test("selling:owner exports Daily × Orders created + Ads expense over 300 days — every day, the table's columns, exact figures", async ({
    page,
  }) => {
    const day = today();
    const metrics = `${ORDERS},${ADS}`;
    // GIVEN — the report on screen, its folds landed: today's six orders and the day's ads.
    await open(page, OWNER, exportAddress(metrics), `analytic-cell-${day}-created_count`, String(ORDERS_TODAY));
    await expect(page.getByTestId(`analytic-cell-${day}-amount`)).toHaveText(rupiah(ADS_TODAY), { timeout: 45_000 });
    const first = await drawnTable(page);
    expect(first.headings).toEqual([
      ["Period", "Orders created", "", "", "Ads expense"],
      ["", "Count", "Total", "MP total", "Amount"],
    ]);
    expect(first.rows).toHaveLength(20);

    // WHEN — Ekspor.
    const { name, sheets } = await exportReport(page);
    const sheet = sheets.get("Analytic") ?? [];
    const width = first.headings[1]!.length;
    // Two header rows (#417) — the day rows start on the file's third.
    const body = sheet.slice(HEADER_ROWS);

    await test.step("regression: the file is named for the report and its window", async () => {
      expect(name).toBe(`analytic-daily-${addDays(day, -(EXPORT_DAYS - 1))}-${day}.xlsx`);
    });

    await test.step("regression: one sheet, headed with the table's own two heading rows", async () => {
      expect([...sheets.keys()]).toEqual(["Analytic"]);
      // Row 1 the metrics' names, each at its first column; row 2 the figures' short words, under the period's merge.
      expect(sheet.slice(0, HEADER_ROWS)).toEqual(asFileHeader(first.headings));
    });

    await test.step("regression: every day of the window — past the export's first 200-row page — once each", async () => {
      expect(body).toHaveLength(EXPORT_DAYS);
      expect(new Set(body.map((r) => r[0])).size).toBe(EXPORT_DAYS);
    });

    await test.step("regression: the rows are the table's, in its order — its first page, page 11 across the edge, its last row", async () => {
      // Screen page 1 = the file's first 20 day rows.
      expect(body.slice(0, 20).map((r) => fileRow(r, width))).toEqual(first.rows.map(asFileRow));
      // Screen page 11 = day rows 201–220: the export's second page starts at day row 201. Polled — the page's figures
      // land a beat after its rows.
      await page.goto(exportAddress(metrics, 11));
      const eleventh = body.slice(200, 220).map((r) => fileRow(r, width));
      await expect.poll(async () => (await drawnTable(page)).rows.map(asFileRow), { timeout: 30_000 }).toEqual(eleventh);
      // Screen page 15 ends the window: its last row is the file's last.
      await page.goto(exportAddress(metrics, 15));
      const lastRow = async () => {
        const rows = (await drawnTable(page)).rows;
        return rows.length === 20 ? asFileRow(rows[19]!) : rows.length;
      };
      await expect.poll(lastRow, { timeout: 30_000 }).toEqual(fileRow(body[EXPORT_DAYS - 1], width));
    });

    await test.step("regression: the figures are exact numbers — today's six orders and Rp 150.000 of ads, Rp 70.000 two days ago", async () => {
      // A figure's column by its heading on the field row: Orders created's Count, Ads expense's Amount.
      const col = (heading: string) => first.headings[1]!.indexOf(heading);
      // Newest first: day row 1 is today, day row 3 two days ago — each cell the number itself, not its rupiah text.
      expect(Number(body[0]![col("Count")])).toBe(ORDERS_TODAY);
      expect(Number(body[0]![col("Amount")])).toBe(ADS_TODAY);
      expect(Number(body[2]![col("Amount")])).toBe(SHOPS.A.adsBefore);
      expect(body[0]![col("Amount")]).toMatch(/^\d+(\.\d+)?$/);
    });
  });

  test("a warehouse's file has the columns its screen has — Orders created counts, none of the seller's money", async ({ page }) => {
    const day = today();
    // GIVEN — the warehouse's Daily × Orders created: the six orders it ships, counts only (a-warehouse-sees-no-seller-money).
    await open(page, WAREHOUSE[0], exportAddress(ORDERS), `analytic-cell-${day}-created_count`, String(ORDERS_TODAY));
    const first = await drawnTable(page);
    expect(first.headings).toEqual([
      ["Period", "Orders created"],
      ["", "Count"],
    ]);

    // WHEN — Ekspor.
    const { name, sheets } = await exportReport(page);
    const sheet = sheets.get("Analytic") ?? [];
    const body = sheet.slice(HEADER_ROWS);

    await test.step("regression: the warehouse's file holds the screen's columns and no money", async () => {
      expect(name).toBe(`analytic-daily-${addDays(day, -(EXPORT_DAYS - 1))}-${day}.xlsx`);
      expect(sheet.slice(0, HEADER_ROWS)).toEqual([
        ["Period", "Orders created"],
        ["", "Count"],
      ]);
      expect(body).toHaveLength(EXPORT_DAYS);
      expect(body.every((r) => r.length <= 2)).toBe(true);
      expect(body.slice(0, 20).map((r) => fileRow(r, 2))).toEqual(first.rows.map(asFileRow));
      expect(Number(body[0]![1])).toBe(ORDERS_TODAY);
    });
  });
});
