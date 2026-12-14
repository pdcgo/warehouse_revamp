import { expect, test } from "@playwright/test";
import type { Browser, Page, Response } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, login, api, tick } from "../shared/restock_helpers";
import { listLanded, pickTeam } from "../shared/pickers";

// ── remove credit limit — the checks behind docs/acceptances/balance/credit_limit.md ──────────────────────────────────
//
// remove credit limit's regression spec. An acceptance has no test file of its own (docs/acceptances/guide.md): the
// checks for its thens live here, one test.describe per given + when, one test.step("then: …") per then. The rows'
// statuses are the owner's, set by hand — never by this file.
//
// Realigned 2026-12-02 to ONE sample role (guide.md e2e-tests-one-role): the `e2e` given 10 (remove credit limit), one
// test as warehouse:owner, its case in the doc's seed words.
// The doc's seed words → this spec's data: Selling 1 = seller S (LRS…, its selling:owner signs in for the debtor's
// side); Warehouse 1 = W1 (LRA…, its warehouse:owner removes).
// Removed — typed lower now, ✅ by the cheaper test: given 11 (Selling 1 limit Rp 50.000 · no default) —
// backend/services/liability_service/liability_v1/credit_limit_acceptance_test.go ›
// TestCreditLimitAcceptance_11_RemovedWithNoDefaultLeavesNoLimit. Who may remove a limit: liability ›
// TestCreditLimitAcceptance_0_WhoMaySetAndRemoveALimit.
//
// Business rules (docs/business/balance/context_decision.md):
// - the-threshold-defaults-to-unlimited — no terms row is unlimited; 0 is NO CREDIT AT ALL. Removing a limit means
//   DELETING the pair's row, never zeroing it — so the pair falls back to the creditor's DEFAULT row (counterparty 0)
//   when there is one, and to unlimited when there is none.
// - a-limit-change-is-recorded — every change is a log row: the pair, the actor, the old and the new limit; a NULL new
//   limit is "they removed the limit", never "they froze the team".
// - the-block-stops-orders-only — the next ORDER is refused only once the debt reaches the limit.
//
// The WHEN, as the person does it: Kewajiban ▸ Batas & Ketentuan (/liability/limits) → the team's row ⋯ → Remove Terms
// → confirm Remove. (#448, docs/technical/frontend/liability_list_decision.md#liability-is-its-own-menu-of-three, moved
// it there from the creditor's /liability/<debtor> page, whose Terms and Limit changes tabs are gone; the team page keeps
// the limit's meter — `limit-you-set`.)
//
// GROUND (beforeAll, as root, through the API):
//   seller S (LRS…, a selling:owner user, one shop, returning to W1);
//   warehouse W1 (LRA…) with a warehouse:owner user, a rack, a 10% fee and 10 units of a product of S's own, so S can
//   order there through its form; S owes W1 nothing;
//   (limits before the WHEN, root with a reason) W1's DEFAULT at Rp 100.000 and W1 → S at Rp 50.000 of its own.
//
// How each then is read:
// - `the team follows the default again` — W1's Batas & Ketentuan has no row of S's own any more and its default row
//   reads Rp 100.000; W1's page for S reads the default's Rp 100.000 under "Using the default terms"; S's own
//   /liability/<W1> reads that Rp 100.000 set on it; the credit S's form reads
//   for W1 carries the default's Rp 100.000; S's form order at W1 creates (200, its page, one line, pending) — a removal
//   that zeroed the row instead would have frozen S.
// - `removal recorded in history` — W1's Batas & Ketentuan › Change history (every team's changes): one row more than
//   before, the newest, S's, by W1's owner, Rp 50.000 → Unlimited (the NULL a removal logs).

const PASSWORD = "e2e-acceptance-pass-1";
const STOCK = 10;
const RESTOCK_TOTAL = 100_000; // Rp 10.000 a unit
const QTY = 2;
const FEE_PERCENT = 10;
const PLATFORM_TOTAL = 100_000;
const OWN_LIMIT = 50_000;
const DEFAULT_LIMIT = 100_000;

const rp = (n: number) => `Rp ${new Intl.NumberFormat("id-ID").format(n)}`;

const WAREHOUSES = [
  { key: "a", code: `LRA${SUFFIX}` }, // given 10 (Selling 1 limit Rp 50.000 · default limit Rp 100.000)
] as const;
type WKey = (typeof WAREHOUSES)[number]["key"];
const codeOf = (k: WKey) => WAREHOUSES.find((w) => w.key === k)!.code;
const productOf = (k: WKey) => `LRP${k.toUpperCase()}${SUFFIX}`;

const user = (tag: string) => `e2elr${tag}${SUFFIX}`;
const personName = (tag: string) => `Lr ${tag} ${SUFFIX}`;

const ground = {
  seller: "",
  sellerName: `E2E Lr Seller ${SUFFIX}`,
  shop: "",
  warehouses: {} as Record<string, string>,
  warehouseNames: {} as Record<string, string>,
};

test.describe.configure({ timeout: 180_000 });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string) =>
    String((await api(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
  const member = async (teamId: string, tag: string, role: string) =>
    api(page, "user.v1.UserService/CreateUser", { teamId, username: user(tag), password: PASSWORD, name: personName(tag), role });

  ground.seller = await team(ground.sellerName, `LRS${SUFFIX}`, "TEAM_TYPE_SELLING");
  const sellerOwner = String((await member(ground.seller, "s", "ROLE_SELLING_OWNER")).user.id);

  const racks: Record<string, string> = {};
  for (const w of WAREHOUSES) {
    const name = `E2E Lr Warehouse ${w.key.toUpperCase()} ${SUFFIX}`;
    const id = await team(name, w.code, "TEAM_TYPE_WAREHOUSE");
    ground.warehouses[w.key] = id;
    ground.warehouseNames[w.key] = name;
    await member(id, `w${w.key}`, "ROLE_WAREHOUSE_OWNER");
    racks[w.key] = String(
      (await api(page, "inventory.v1.RackService/RackCreate", { teamId: id, code: `lr-${w.key}`, name: "E2E limit shelf" })).rack.id,
    );
    await api(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: id, feePercent: FEE_PERCENT, minFee: 0 });
  }
  // The seller returns to W1 (create refuses a team with no return warehouse).
  await api(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
    teamId: ground.seller,
    warehouseId: ground.warehouses.a,
  });

  const category = await api(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E Lr Cat ${SUFFIX}` });
  const supplier = String(
    (await api(page, "supplier.v1.SupplierService/SupplierCreate", { teamId: ground.seller, name: `E2E Lr Supplier ${SUFFIX}` })).supplier.id,
  );
  const account = String(
    (
      await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground.seller,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E Lr BCA ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `91${SUFFIX}01`,
        openingBalance: 10_000_000,
        openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
      })
    ).account.id,
  );

  // 10 units of S's own product at the warehouse, raised from its supplier and accepted onto the rack.
  for (const w of WAREHOUSES) {
    const code = productOf(w.key);
    const productId = String(
      (
        await api(page, "product.v1.ProductService/ProductCreate", {
          teamId: ground.seller,
          productCodePart: code,
          name: `E2E ${code}`,
          categoryId: category.category.id,
        })
      ).product.id,
    );
    const raised = await api(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: ground.seller,
      warehouseId: ground.warehouses[w.key],
      financeAccountId: account,
      items: [{ productId, productCode: code, name: `E2E ${code}`, count: STOCK, total: RESTOCK_TOTAL, supplierId: supplier }],
    });
    await api(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
      teamId: ground.warehouses[w.key],
      requestId: raised.request.id,
      lines: (raised.request.items as { id: string }[]).map((item) => ({
        itemId: item.id,
        receivedCount: STOCK,
        placements: [{ placementId: racks[w.key], quantity: STOCK }],
      })),
    });
  }

  ground.shop = String(
    (
      await api(page, "selling.v1.ShopService/ShopCreate", {
        teamId: ground.seller,
        name: `E2E Lr Shop ${SUFFIX}`,
        shopCode: `LR1${SUFFIX}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  await api(page, "selling.v1.ShopService/ShopUserAdd", { teamId: ground.seller, shopId: ground.shop, userId: sellerOwner });

  // GIVEN — the limits standing before the WHEN (root writes them as an override, so with a reason).
  const terms = async (creditor: string, counterpartyId: string, creditLimit: number) =>
    api(page, "liability.v1.LiabilityTermsService/LiabilityTermsSet", {
      teamId: creditor,
      counterpartyId,
      creditLimit,
      reason: "e2e acceptance: remove credit limit givens",
    });
  await terms(ground.warehouses.a!, "0", DEFAULT_LIMIT); // W1's DEFAULT: Rp 100.000
  await terms(ground.warehouses.a!, ground.seller, OWN_LIMIT); // S's own limit at W1, which wins over the default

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

// WHEN — Batas & Ketentuan → the team's row ⋯ → Remove Terms → confirm Remove; the team's own row is gone.
async function removeLimit(page: Page, debtor: string) {
  await openLimits(page);
  await expect(page.getByTestId(`liability-limits-row-${debtor}`)).toBeVisible();
  await page.getByTestId(`liability-limits-actions-${debtor}`).click();
  await page.getByTestId(`liability-limits-remove-${debtor}`).click();
  await page.getByTestId("confirm-action").click();
  await expect(page.getByTestId("confirm-action")).toBeHidden();
  await expect(page.getByTestId(`liability-limits-row-${debtor}`)).toHaveCount(0);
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

// The seller, on a page of its own, orders at warehouse `k` — and the answer it got.
async function sellerOrders(browser: Browser, k: WKey, tag: string) {
  const seller = await browser.newPage();
  await signInAs(seller, "s", ground.seller);
  const orderRef = `LR${SUFFIX}${tag.toUpperCase()}`;
  await fill(seller, k, orderRef);
  const [answer] = await Promise.all([
    seller.waitForResponse((res) => res.url().endsWith("/warehouse.selling.v1.OrderService/OrderCreate")),
    seller.getByTestId("order-create-save").click(),
  ]);
  return { seller, orderRef, answer };
}

async function expectCreated(seller: Page, answer: Response, k: WKey) {
  expect.soft(answer.status()).toBe(200);
  await expect.soft(seller).toHaveURL(/\/orders\/\d+$/);
  await expect.soft(seller.getByTestId("order-detail-page")).toBeVisible();
  const lines = seller.getByTestId("section-items").locator('[data-testid^="order-item-"]');
  await expect.soft(lines).toHaveCount(1);
  await expect.soft(lines.first()).toContainText(productOf(k));
  await expect.soft(seller.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "pending");
}

test.describe("warehouse:owner wants to lift a team's own limit (Selling 1 limit Rp 50.000 · default limit Rp 100.000)", () => {
  test("warehouse:owner remove credit limit (Selling 1 limit Rp 50.000 · default limit Rp 100.000)", async ({ page, browser }) => {
    await signInAs(page, "wa", ground.warehouses.a!);

    // GIVEN — S's own Rp 50.000 at W1, not the default (Rp 100.000); one change logged so far.
    await openLimits(page);
    await expect(page.getByTestId(`liability-limits-limit-${ground.seller}`)).toContainText(rp(OWN_LIMIT));
    await expect(page.getByTestId("liability-limits-limit-0")).toContainText(rp(DEFAULT_LIMIT));
    await openPair(page, ground.seller);
    await expect(page.getByTestId("limit-you-set-meter")).toContainText(`of ${rp(OWN_LIMIT)}`);
    await expect(page.getByTestId("limit-you-set-inherited")).toHaveCount(0);
    // The history table fills after its own read: wait for the logged change before counting (a bare count() read 0
    // once, in the 20261119-205254 affected run, while the rows were still on their way).
    const logged = await historyRows(page);
    await expect(logged).not.toHaveCount(0);
    const before = await logged.count();
    expect(before).toBeGreaterThanOrEqual(1);

    // WHEN — Batas & Ketentuan → S's row ⋯ → Remove Terms → Remove.
    await removeLimit(page, ground.seller);

    await test.step("then: the team follows the default again", async () => {
      // W1's Batas & Ketentuan: no row of S's own, the default row at Rp 100.000.
      await expect.soft(page.getByTestId(`liability-limits-row-${ground.seller}`)).toHaveCount(0);
      await expect.soft(page.getByTestId("liability-limits-limit-0")).toContainText(rp(DEFAULT_LIMIT));
      // W1's page for S: the default's Rp 100.000, said to be the default.
      await openPair(page, ground.seller);
      await expect.soft(page.getByTestId("limit-you-set-inherited")).toBeVisible();
      await expect.soft(page.getByTestId("limit-you-set-meter")).toContainText(`of ${rp(DEFAULT_LIMIT)}`);
      // S's own page reads the default as set on it.
      const own = await browser.newPage();
      await signInAs(own, "s", ground.seller);
      await own.goto(`/liability/${ground.warehouses.a}`);
      await expect.soft(own.getByTestId("limit-on-you-meter")).toContainText(rp(DEFAULT_LIMIT));
      // And it is what the create obeys: the credit S's order form reads for W1 carries the default's limit, not the
      // removed Rp 50.000…
      const credit = await api(own, "liability.v1.LiabilityService/LiabilityCreditByIds", {
        teamId: ground.seller,
        filter: { ids: [ground.warehouses.a] },
        dataRequest: ["LIABILITY_CREDIT_BY_IDS_DATA_TYPE_CREDIT"],
      });
      let creditLimit: unknown;
      for (const item of credit.items?.[ground.warehouses.a!]?.items ?? []) {
        const read = item.credit?.mapData?.[ground.warehouses.a!];
        if (read) creditLimit = read.creditLimit;
      }
      expect.soft(Number(creditLimit)).toBe(DEFAULT_LIMIT);
      await own.close();
      // …and S, owing W1 nothing, orders there: it creates (a removal that zeroed the row would have frozen S instead).
      const { seller, answer } = await sellerOrders(browser, "a", "a1");
      await expectCreated(seller, answer, "a");
      await seller.close();
    });

    await test.step("then: removal recorded in history", async () => {
      const rows = await historyRows(page);
      await expect.soft(rows).toHaveCount(before + 1);
      // The newest row is the removal: S's, by W1's owner, Rp 50.000 → Unlimited (the NULL a removal logs).
      const removal = rows.first();
      await expect.soft(removal).toContainText(ground.sellerName);
      await expect.soft(removal).toContainText(personName("wa"));
      await expect.soft(removal).toContainText(/Rp\s*50\.000\s*Unlimited/);
      await expect.soft(rows.filter({ hasText: personName("wa") })).toHaveCount(1);
    });
  });
});
