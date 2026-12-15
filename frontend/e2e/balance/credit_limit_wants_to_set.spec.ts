import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, login, api, tick } from "../shared/restock_helpers";
import { listLanded, pickTeam } from "../shared/pickers";

// ── set credit limit — the checks behind docs/acceptances/balance/credit_limit.md ─────────────────────────────────────
//
// set credit limit's regression spec. An acceptance has no test file of its own (docs/acceptances/guide.md): the checks
// for its thens live here, one test.describe per given + when, one test.step("then: …") per then. The rows' statuses are
// the owner's, set by hand — never by this file.
//
// Realigned 2026-12-02 to ONE sample role (guide.md e2e-tests-one-role): the `e2e` givens 1, 3 and 5 (set credit limit),
// each one test as warehouse:owner, its case in the doc's seed words. Given 2's then (`limit recorded in history`,
// unittest, given 1's case) stays a step inside given 1's test.
// The doc's seed words → this spec's data: Selling 1 = seller S (KLS…, its selling:owner signs in for the debtor's side);
// Selling 2 = seller S2 (KLT…, no users); Warehouse 1 = a warehouse of each given's own: W1 (KLA…) given 1, W2 (KLB…)
// given 3, W3 (KLC…) given 5.
// Removed — typed lower now, ✅ by the cheaper test: given 4 (limit Rp 0) — backend/cmd/app_development/
// credit_limit_acceptance_test.go › TestCreditLimitAcceptance_4_ALimitOfZeroStopsTheNextOrder; given 6 (selling:owner ·
// selling:admin, Selling 2 owes product fee) — backend/services/liability_service/liability_v1/
// credit_limit_acceptance_test.go › TestCreditLimitAcceptance_6_SellingCreditorsLimitShownOnTheTeam; given 7 (at limit ·
// limit raised) — app › _7_ARaisedLimitLetsOrdersThrough; given 8 (limit lowered below debt) — app ›
// _8_ALimitLoweredBelowTheDebtStopsOrders; given 9 (default · team set to no limit) — liability ›
// _9_TheTeamsOwnNoLimitBeatsTheDefault. Who may set a limit: liability › TestCreditLimitAcceptance_0_WhoMaySetAndRemoveALimit.
//
// Business rules (docs/business/balance/context_decision.md):
// - the-threshold-defaults-to-unlimited — no terms row (or a NULL limit) is unlimited. A creditor's DEFAULT row
//   (`counterparty_id = 0`, Default Terms on the liability list) applies to every team without a row of its own.
// - the-threshold-warns-at-eighty-percent — at debt ≥ 80% of the limit a warning shows; it refuses nothing.
// - a-limit-change-is-recorded — every change is a log row: who, the old and the new limit, the reason.
// - warehouse-roles-count-as-their-own-team (+ the 2026-10-06 🔄: a warehouse's terms are its OWNER's alone).
// - the-debtor-sees-the-limits-set-on-it (frontend) — the debtor reads the limit a creditor set on it on its own
//   /liability/<creditor> page, worded from its side.
//
// The WHEN, as the person does it: Kewajiban ▸ Batas & Ketentuan (/liability/limits) → Set Terms → the team → Credit
// limit (Limit of + the amount) → Save. The DEFAULT is the page's first row: its ⋯ → Edit Terms. (#448,
// docs/technical/frontend/liability_list_decision.md#liability-is-its-own-menu-of-three, moved both there from the
// creditor's /liability/<debtor> Terms tab and the liability list's Default Terms; the team page keeps the limit's meter,
// `limit-you-set`.) ⚠ Set Terms offers the teams this one TRADES with (its positions) — so given 1's W1 gets a small
// debt of S's (one earlier order, Rp 40.000) for S to be offered; the case's "no limit before" still holds.
//
// GROUND (beforeAll, as root, through the API) — every given its own warehouse, so no given's limit leaks into another:
//   seller S (a selling:owner user, one shop, returning to W1) and seller S2 (no users);
//   warehouses W1…W3, each with a warehouse:owner user; W1 and W3 also a rack, a 10% fee and 10 units of a product of
//   S's own at Rp 400.000 a unit, so S can order there through its form;
//   (debt) root places one earlier order at W1 (1 unit → Rp 40.000 fee owed to W1) and one of 2 units at W3 (Rp 800.000
//   of goods → Rp 80.000 fee owed to W3) and waits until LiabilityCreditByIds reads each debt. No limit stands anywhere
//   before the WHEN.
//
// How each then is read:
// - `limit shown on the team` — W1's Batas & Ketentuan: S's own row with the limit and how much is used (Rp 40.000 ·
//   40%); W1's page for S: the meter reads "<debt> of <limit>" and its percentage, not "Using the default terms".
// - `limit recorded in history` — Batas & Ketentuan › Change history (every team's changes): ONE change row, S's,
//   Unlimited → the limit, by the owner, with the reason typed.
// - `selling team sees the limit set on it` — the seller's own /liability/<warehouse>: "Limit set on you" with the limit,
//   naming the warehouse as who set it.
// - `every team without its own limit follows the default` — the default row reads the limit, and W2's pages for S and
//   S2 both read it under "Using the default terms"; S's own page shows that limit set on it.
// - `warning shown on liability and in the order form` — W3's Batas & Ketentuan marks S's row 80% with Near limit, W3's
//   page for S reads 80% with the Near limit badge, the warehouse's liability list marks S's row Near limit, the
//   seller's own liability page reads 80% of the limit, and the seller's order form marks the warehouse's Debt Limits row
//   Near limit with Create not held.

const PASSWORD = "e2e-acceptance-pass-1";
const STOCK = 10;
const RESTOCK_TOTAL = 4_000_000; // Rp 400.000 a unit
const QTY = 2;
const FEE_PERCENT = 10;
const PLATFORM_TOTAL = 100_000;
// The doc's limit, in every given here.
const LIMIT = 100_000;
// Given 5's debt — an earlier order's fee, 10% of 2 × Rp 400.000: 80% of LIMIT.
const DEBT = 80_000;
// Given 1's — one unit at W1, 10% of Rp 400.000: S trades with W1, so Set Terms offers it (40% of LIMIT).
const DEBT_A = 40_000;

const rp = (n: number) => `Rp ${new Intl.NumberFormat("id-ID").format(n)}`;

// The warehouses, one per given. `stock` = S has a product there (its form can order there).
const WAREHOUSES = [
  { key: "a", code: `KLA${SUFFIX}`, stock: true }, // given 1 (Selling 1 , no limit before · limit Rp 100.000)
  { key: "b", code: `KLB${SUFFIX}`, stock: false }, // given 3 (default limit Rp 100.000 · Selling 1 without its own limit)
  { key: "c", code: `KLC${SUFFIX}`, stock: true }, // given 5 (Selling 1 owes us Rp 80.000 · new limit Rp 100.000, …)
] as const;
type WKey = (typeof WAREHOUSES)[number]["key"];
const codeOf = (k: WKey) => WAREHOUSES.find((w) => w.key === k)!.code;
// Selling 1's team code — what the Set Terms dialog's team picker (a TeamSelect since #452) is picked by.
const SELLER_CODE = `KLS${SUFFIX}`;
const productOf = (k: WKey) => `KLP${k.toUpperCase()}${SUFFIX}`;

const user = (tag: string) => `e2ekl${tag}${SUFFIX}`;
const personName = (tag: string) => `Kl ${tag} ${SUFFIX}`;

const ground = {
  seller: "",
  sellerName: `E2E Kl Seller ${SUFFIX}`,
  seller2: "",
  shop: "",
  warehouses: {} as Record<string, string>,
  warehouseNames: {} as Record<string, string>,
};

test.describe.configure({ timeout: 180_000 });

// What `debtor` owes `creditor` right now, as the order form and the create's check read it.
async function debtTo(page: Page, debtor: string, creditor: string): Promise<number> {
  const res = await api(page, "liability.v1.LiabilityService/LiabilityCreditByIds", {
    teamId: debtor,
    filter: { ids: [creditor] },
    dataRequest: ["LIABILITY_CREDIT_BY_IDS_DATA_TYPE_CREDIT"],
  });
  for (const item of res.items?.[creditor]?.items ?? []) {
    const credit = item.credit?.mapData?.[creditor];
    if (credit) return Number(credit.debt ?? 0);
  }
  return 0;
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string) =>
    String((await api(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
  const member = async (teamId: string, tag: string, role: string) =>
    api(page, "user.v1.UserService/CreateUser", { teamId, username: user(tag), password: PASSWORD, name: personName(tag), role });

  ground.seller = await team(ground.sellerName, SELLER_CODE, "TEAM_TYPE_SELLING");
  ground.seller2 = await team(`E2E Kl Seller Two ${SUFFIX}`, `KLT${SUFFIX}`, "TEAM_TYPE_SELLING");
  const sellerOwner = String((await member(ground.seller, "s", "ROLE_SELLING_OWNER")).user.id);

  const racks: Record<string, string> = {};
  for (const w of WAREHOUSES) {
    const name = `E2E Kl Warehouse ${w.key.toUpperCase()} ${SUFFIX}`;
    const id = await team(name, w.code, "TEAM_TYPE_WAREHOUSE");
    ground.warehouses[w.key] = id;
    ground.warehouseNames[w.key] = name;
    await member(id, `w${w.key}`, "ROLE_WAREHOUSE_OWNER");
    if (w.stock) {
      racks[w.key] = String(
        (await api(page, "inventory.v1.RackService/RackCreate", { teamId: id, code: `kl-${w.key}`, name: "E2E limit shelf" })).rack.id,
      );
      await api(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: id, feePercent: FEE_PERCENT, minFee: 0 });
    }
  }
  // The seller returns to W1 (create refuses a team with no return warehouse).
  await api(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
    teamId: ground.seller,
    warehouseId: ground.warehouses.a,
  });

  const category = await api(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E Kl Cat ${SUFFIX}` });
  const supplierOf = async (teamId: string, tag: string) =>
    String((await api(page, "supplier.v1.SupplierService/SupplierCreate", { teamId, name: `E2E Kl Supplier ${tag} ${SUFFIX}` })).supplier.id);
  const accountOf = async (teamId: string, tail: string) => {
    const id = String(
      (
        await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E Kl BCA ${tail} ${SUFFIX}`,
          holderName: "E2E",
          accountNumber: `90${SUFFIX}${tail}`,
          openingBalance: 10_000_000,
          openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
        })
      ).account.id,
    );
    return id;
  };
  const products: Record<string, string> = {};
  const product = async (owner: string, code: string) => {
    products[code] = String(
      (
        await api(page, "product.v1.ProductService/ProductCreate", {
          teamId: owner,
          productCodePart: code,
          name: `E2E ${code}`,
          categoryId: category.category.id,
        })
      ).product.id,
    );
    return products[code]!;
  };
  // 10 units, raised by the owner from its supplier and accepted onto the warehouse's rack.
  const restock = async (owner: string, account: string, supplier: string, wh: string, rack: string, code: string) => {
    const raised = await api(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: owner,
      warehouseId: wh,
      financeAccountId: account,
      items: [{ productId: products[code], productCode: code, name: `E2E ${code}`, count: STOCK, total: RESTOCK_TOTAL, supplierId: supplier }],
    });
    await api(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
      teamId: wh,
      requestId: raised.request.id,
      lines: (raised.request.items as { id: string }[]).map((item) => ({
        itemId: item.id,
        receivedCount: STOCK,
        placements: [{ placementId: rack, quantity: STOCK }],
      })),
    });
  };
  const sellerSupplier = await supplierOf(ground.seller, "Seller");
  const sellerAccount = await accountOf(ground.seller, "01");
  for (const w of WAREHOUSES.filter((x) => x.stock)) {
    await product(ground.seller, productOf(w.key));
    await restock(ground.seller, sellerAccount, sellerSupplier, ground.warehouses[w.key]!, racks[w.key]!, productOf(w.key));
  }
  ground.shop = String(
    (
      await api(page, "selling.v1.ShopService/ShopCreate", {
        teamId: ground.seller,
        name: `E2E Kl Shop ${SUFFIX}`,
        shopCode: `KL1${SUFFIX}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  await api(page, "selling.v1.ShopService/ShopUserAdd", { teamId: ground.seller, shopId: ground.shop, userId: sellerOwner });

  const earlier = async (debtor: string, shop: string, wh: string, code: string, tag: string, quantity = QTY) =>
    api(page, "selling.v1.OrderService/OrderCreate", {
      idempotencyKey: `e2e-kl-${SUFFIX}-${tag}`,
      shipmentChannelId: "1",
      teamId: debtor,
      shopId: shop,
      warehouseId: wh,
      customerName: `E2E Earlier Buyer ${tag}`,
      platformTotal: PLATFORM_TOTAL,
      platformCreatedAtUnix: Math.floor(Date.now() / 1000),
      orderExternalRefId: `KL${SUFFIX}EARLY${tag.toUpperCase()}`,
      items: [{ productId: products[code], productCode: code, name: `E2E ${code}`, quantity }],
    });

  // GIVEN — S's debt at W3: one earlier order of 2 units; and at W1 one of 1 unit, so W1's Set Terms offers S.
  await earlier(ground.seller, ground.shop, ground.warehouses.c!, productOf("c"), "c");
  await earlier(ground.seller, ground.shop, ground.warehouses.a!, productOf("a"), "a", 1);

  // The fee lands through the ledger's listener — wait until each debt reads.
  await expect.poll(() => debtTo(page, ground.seller, ground.warehouses.c!), { timeout: 60_000 }).toBe(DEBT);
  await expect.poll(() => debtTo(page, ground.seller, ground.warehouses.a!), { timeout: 60_000 }).toBe(DEBT_A);

  await page.close();
});

async function signInAs(page: Page, tag: string, teamId: string) {
  await login(page, user(tag), PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamId);
}

// Kewajiban ▸ Batas & Ketentuan, loaded: every limit this team set, the default row first.
async function openLimits(page: Page) {
  await page.goto("/liability/limits");
  await expect(page.getByTestId("liability-limits-page")).toBeVisible();
  await expect(page.getByTestId("liability-limits-list")).toBeVisible();
  await expect(page.getByTestId("liability-limits-row-0")).toBeVisible();
}

// The creditor's page for `debtor`, its limit meter drawn (the meter stayed there when Terms moved).
async function openPair(page: Page, debtor: string) {
  await page.goto(`/liability/${debtor}`);
  await expect(page.getByTestId("liability-detail-page")).toBeVisible();
  await expect(page.getByTestId("limit-you-set")).toBeVisible();
}

// Every team's change-log rows (Batas & Ketentuan › Change history), newest first.
async function historyRows(page: Page) {
  await openLimits(page);
  await page.getByTestId("liability-limits-tab-history").click();
  await expect(page.getByTestId("terms-history")).toBeVisible();
  return page.getByTestId("terms-history-table").locator('[data-testid^="terms-change-"]');
}

// WHEN — the Terms dialog (already open): Limit of the amount, an optional reason, Save; the dialog closes.
async function saveLimit(page: Page, limit: number, reason = "") {
  await page.getByTestId("terms-limit-capped").click();
  await page.getByTestId("terms-limit-amount").fill(String(limit));
  if (reason) await page.getByTestId("terms-reason").fill(reason);
  await page.getByTestId("terms-submit").click();
  await expect(page.getByTestId("terms-submit")).toBeHidden();
}

// WHEN — the creditor sets a debtor's own limit: Batas & Ketentuan → Set Terms → the team → the limit → Save; the
// team's own row lands on the page. Since #452 (the-liability-popups-pick-a-team-with-team-select) the team field is
// the shared TeamSelect (picked by the team's code), and it starts EMPTY — Save stays off until a team is picked.
async function setLimit(page: Page, debtor: string, debtorCode: string, limit: number, reason = "") {
  await openLimits(page);
  await page.getByTestId("liability-limits-set").click();
  const team = page.getByTestId("terms-counterparty");
  await expect(team).toBeVisible();
  await expect.soft(page.getByTestId("terms-submit"), "Save before a team is picked").toBeDisabled();
  await pickTeam(page, team, debtorCode);
  await saveLimit(page, limit, reason);
  await expect(page.getByTestId(`liability-limits-row-${debtor}`)).toBeVisible();
}

// The marketplace's order date — today's cell, in the browser's own clock (orders.spec.ts's pickOrderDate).
async function pickOrderDate(page: Page) {
  await page.getByTestId("order-create-order-date").click();
  // Jakarta's day, never the browser's: the e2e PC's browser runs on UTC, a day behind from 00:00 to 07:00 WIB,
  // and the order form's calendar opens on Jakarta's day (todayWibDateInput).
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  await page.getByTestId("order-create-order-date-content").locator(`[data-part="table-cell-trigger"][data-value="${today}"]`).click();
  await page.keyboard.press("Escape");
}

// The seller's order form, typed in up to Create: S's shop, the warehouse, 2 units of S's product there, the order date,
// Rp 100.000 paid, a fresh Order ID, JNE.
async function fill(page: Page, k: WKey, orderRef: string) {
  await page.goto("/orders/new");
  await expect(page.getByTestId("order-create-page")).toBeVisible();
  await page.getByTestId("order-create-customer-name").fill(`E2E Buyer ${orderRef}`);
  await listLanded(page.locator('[data-testid^="shop-select-option-"]'));
  await page.getByTestId("shop-select").click();
  await page.getByTestId(`shop-select-option-${ground.shop}`).click();
  await pickTeam(page, page.getByTestId("order-warehouse"), codeOf(k));
  await page.getByTestId("order-create-add-line").click();
  await tick(page, productOf(k));
  await page.getByTestId("product-picker-confirm").click();
  await page.getByTestId("order-line-qty-0").fill(String(QTY));
  await pickOrderDate(page);
  await page.getByTestId("order-marketplace-total").fill(String(PLATFORM_TOTAL));
  await page.getByTestId("order-external-ref-id").fill(orderRef);
  await page.getByTestId("shipment-channel-select").getByRole("combobox").click();
  await page.getByTestId("shipment-channel-option-jne").click();
  await expect(page.getByTestId("order-create-save")).toBeEnabled();
}

test.describe("warehouse:owner wants to cap a team's debt (Selling 1 , no limit before · limit Rp 100.000)", () => {
  test("warehouse:owner set credit limit (Selling 1 , no limit before · limit Rp 100.000)", async ({ page, browser }) => {
    const reason = `agreed with their owner ${SUFFIX}`;
    await signInAs(page, "wa", ground.warehouses.a!);

    // GIVEN — no limit before: no row of S's own on Batas & Ketentuan, and no default either (its row reads Unlimited).
    await openLimits(page);
    await expect(page.getByTestId(`liability-limits-row-${ground.seller}`)).toHaveCount(0);
    await expect(page.getByTestId("liability-limits-limit-0")).toContainText("Unlimited");

    // WHEN — Set Terms → S → Limit of Rp 100.000, a reason, Save.
    await setLimit(page, ground.seller, SELLER_CODE, LIMIT, reason);

    await test.step("then: limit shown on the team", async () => {
      // Batas & Ketentuan: S's own row — its limit, and how much of it S's Rp 40.000 uses.
      await expect.soft(page.getByTestId(`liability-limits-limit-${ground.seller}`)).toContainText(rp(LIMIT));
      await expect.soft(page.getByTestId(`liability-limits-used-${ground.seller}`)).toContainText(`${rp(DEBT_A)} · 40%`);
      // W1's page for S: the limit card (#458 — the credit limit is a stat card among the pair's figures): S's own limit
      // (not the default's) as its figure, and how much of it S's Rp 40.000 uses.
      await openPair(page, ground.seller);
      await expect.soft(page.getByTestId("liability-detail-summary").getByTestId("limit-you-set")).toBeVisible();
      await expect.soft(page.getByTestId("limit-you-set-value")).toHaveText(rp(LIMIT));
      await expect.soft(page.getByTestId("limit-you-set-meter")).toContainText(`${rp(DEBT_A)} used`);
      await expect.soft(page.getByTestId("limit-you-set-meter-pct")).toHaveText("40%");
      await expect.soft(page.getByTestId("limit-you-set-inherited")).toHaveCount(0);
    });

    // regression (#458, the-team-page-links-its-payments-to-pembayaran): the team page's views are All · Receivable ·
    // Payable · Limit changes — the last the pair's limit log, S's change in it.
    await test.step("regression: W1's page for S lists the change under Limit changes (#458)", async () => {
      const nav = page.locator('[role="tab"][data-testid^="liability-detail-tab-"]');
      expect
        .soft(await nav.evaluateAll((els) => els.map((e) => e.getAttribute("data-testid"))))
        .toEqual(["liability-detail-tab-all", "liability-detail-tab-receivable", "liability-detail-tab-payable", "liability-detail-tab-limits"]);
      await expect.soft(page.getByTestId("liability-detail-tab-limits")).toContainText("Limit changes");
      await page.getByTestId("liability-detail-tab-limits").click();
      await expect(page.getByTestId("liability-detail-tab-limits")).toHaveAttribute("aria-selected", "true");
      const changes = page.getByTestId("liability-detail-limits").locator('[data-testid^="terms-change-"]');
      await expect.soft(changes).toHaveCount(1);
      await expect.soft(changes.first()).toContainText(rp(LIMIT));
      await expect.soft(changes.first()).toContainText(reason);
    });

    await test.step("then: limit recorded in history", async () => {
      const rows = await historyRows(page);
      await expect.soft(rows).toHaveCount(1);
      await expect.soft(rows.first()).toContainText(ground.sellerName);
      await expect.soft(rows.first()).toContainText("Unlimited");
      await expect.soft(rows.first()).toContainText(rp(LIMIT));
      await expect.soft(rows.first()).toContainText(personName("wa"));
      await expect.soft(rows.first()).toContainText(reason);
    });

    await test.step("then: selling team sees the limit set on it", async () => {
      const seller = await browser.newPage();
      await signInAs(seller, "s", ground.seller);
      await seller.goto(`/liability/${ground.warehouses.a}`);
      await expect.soft(seller.getByTestId("liability-detail-page")).toBeVisible();
      const onYou = seller.getByTestId("limit-on-you");
      await expect.soft(onYou).toBeVisible();
      await expect.soft(seller.getByTestId("limit-on-you-value")).toHaveText(rp(LIMIT));
      await expect.soft(seller.getByTestId("limit-on-you-note")).toHaveText(`Set by ${ground.warehouseNames.a!}`);
      await seller.close();
    });
  });
});

test.describe("warehouse:owner wants to cap a team's debt (default limit Rp 100.000 · Selling 1 without its own limit)", () => {
  test("warehouse:owner set credit limit (default limit Rp 100.000 · Selling 1 without its own limit)", async ({ page, browser }) => {
    await signInAs(page, "wb", ground.warehouses.b!);

    // WHEN — Batas & Ketentuan → the default row's ⋯ → Edit Terms (pinned to the default) → Limit of Rp 100.000, Save.
    await openLimits(page);
    await page.getByTestId("liability-limits-actions-0").click();
    await page.getByTestId("liability-limits-edit-0").click();
    await expect(page.getByTestId("terms-counterparty-fixed")).toContainText("Default");
    await saveLimit(page, LIMIT);

    await test.step("then: every team without its own limit follows the default", async () => {
      // The default row carries it…
      await expect.soft(page.getByTestId("liability-limits-limit-0")).toContainText(rp(LIMIT));
      // …and both sellers, neither with a row of its own, read the default's limit, said to be the default.
      for (const debtor of [ground.seller, ground.seller2]) {
        await openPair(page, debtor);
        await expect.soft(page.getByTestId("limit-you-set-inherited")).toBeVisible();
        await expect.soft(page.getByTestId("limit-you-set-value")).toHaveText(rp(LIMIT));
      }
      // And the seller reads that limit as set on it.
      const seller = await browser.newPage();
      await signInAs(seller, "s", ground.seller);
      await seller.goto(`/liability/${ground.warehouses.b}`);
      await expect.soft(seller.getByTestId("limit-on-you-value")).toHaveText(rp(LIMIT));
      await seller.close();
    });
  });
});

test.describe("warehouse:owner wants to cap a team's debt (Selling 1 owes us Rp 80.000 · new limit Rp 100.000, debt at 80% of it)", () => {
  test("warehouse:owner set credit limit (Selling 1 owes us Rp 80.000 · new limit Rp 100.000, debt at 80% of it)", async ({ page, browser }) => {
    await signInAs(page, "wc", ground.warehouses.c!);

    // WHEN — Set Terms → S → Limit of Rp 100.000 (the Rp 80.000 owed is 80% of it), Save.
    await setLimit(page, ground.seller, SELLER_CODE, LIMIT);

    await test.step("then: warning shown on liability and in the order form", async () => {
      // W3's Batas & Ketentuan: S's row at 80%, Near limit.
      await expect.soft(page.getByTestId(`liability-limits-used-${ground.seller}`)).toContainText(`${rp(DEBT)} · 80%`);
      await expect.soft(page.getByTestId(`liability-limits-used-${ground.seller}-warn`)).toHaveText("Near limit");
      // W3's page for S — the limit card: Rp 100.000, Rp 80.000 used, 80%, Near limit.
      await openPair(page, ground.seller);
      await expect.soft(page.getByTestId("limit-you-set-value")).toHaveText(rp(LIMIT));
      await expect.soft(page.getByTestId("limit-you-set-meter")).toContainText(`${rp(DEBT)} used`);
      await expect.soft(page.getByTestId("limit-you-set-meter-pct")).toHaveText("80%");
      await expect.soft(page.getByTestId("limit-you-set-meter-warn")).toHaveText("Near limit");
      // The warehouse's liability list: S's row marked near its limit.
      await page.goto("/liability");
      await expect.soft(page.getByTestId(`liability-row-${ground.seller}`)).toBeVisible();
      await expect.soft(page.getByTestId(`liability-near-limit-${ground.seller}`)).toContainText("80%");

      const seller = await browser.newPage();
      await signInAs(seller, "s", ground.seller);
      // The seller's own liability page: the limit the warehouse set, 80% of it used, Near limit.
      await seller.goto(`/liability/${ground.warehouses.c}`);
      await expect.soft(seller.getByTestId("limit-on-you-value")).toHaveText(rp(LIMIT));
      await expect.soft(seller.getByTestId("limit-on-you-meter-pct")).toHaveText("80%");
      await expect.soft(seller.getByTestId("limit-on-you-meter-warn")).toHaveText("Near limit");
      // The seller's order form: the warehouse's Debt Limits row marked Near limit — a warning, never a hold.
      await fill(seller, "c", `KL${SUFFIX}C8`);
      const warn = seller.getByTestId(`credit-row-${ground.warehouses.c}`).getByTestId(`credit-warn-${ground.warehouses.c}`);
      await expect.soft(warn).toBeVisible();
      await expect.soft(warn).toHaveAttribute("aria-label", "Near limit");
      await expect.soft(seller.getByTestId("order-create-save")).toBeEnabled();
      await seller.close();
    });
  });
});
