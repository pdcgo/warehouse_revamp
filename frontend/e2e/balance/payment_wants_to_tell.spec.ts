import { expect, test } from "@playwright/test";
import type { Browser, Page, Response } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, login, api, tick } from "../shared/restock_helpers";
import { listLanded, pickTeam } from "../shared/pickers";

// ── tell to make payment — the checks behind docs/acceptances/balance/payment.md ──────────────────────────────────────
//
// tell to make payment's regression spec. An acceptance has no test file of its own (docs/acceptances/guide.md): the
// checks for its thens live here, one test.describe per given + when, one test.step("then: …") per then. The rows'
// statuses are the owner's, set by hand — never by this file.
// What CLEARS a tell (the debtor recording a payment) is make payment's then, checked in payment_wants_to_make.spec.ts.
//
// Realigned 2026-12-02 to ONE sample role (guide.md e2e-tests-one-role): the `e2e` given 26 (tell to make payment), one
// test as warehouse:owner, its case in the doc's seed words. Givens 27 (`liability balance unchanged`, unittest) and 28
// (`selling team can still create orders`, integration) share its case: their steps stay inside the test.
// The doc's seed words → this spec's data: Selling 1 = selling team `E2E PayTell BO…` (TKBO…, its selling:owner signs in
// for the debtor's side); Warehouse 1 = warehouse W (TKW…, its warehouse:owner tells).
// Removed — ✅ by the cheaper test: warehouse:admin's test of given 26; given 29 + 30 (at credit limit) —
// backend/services/liability_service/liability_v1/payment_acceptance_test.go ›
// TestPaymentAcceptance_29_TheSellingTeamSeesTheTellWithTheAmount and backend/cmd/app_development/
// payment_acceptance_test.go › TestPaymentAcceptance_30_TheOrderIsRefusedByTheLimitNotTheTell; given 31 (told before) —
// liability › _31_ANewTellReplacesTheOld; given 32 (selling:owner · selling:admin, cross team owes product fee) —
// liability › _32_TheOtherSellingTeamSeesTheTell. Who may tell: liability › TestPaymentAcceptance_0_WhoMayActOnAPayment.
//
// Business rules (docs/business/balance/context_decision.md):
// - a-creditor-may-request-payment — the creditor team's owner and admin send a PAYMENT REQUEST from the pair detail: a
//   notice to the debtor saying who asks, the amount owed at that moment, and when. It posts NOTHING and blocks NOTHING;
//   the debtor sees it on its balance and its pair detail until it pays or the request is replaced (one per pair).
// - the-block-stops-orders-only — only at or over the credit limit is the next order refused; a tell refuses nothing.
//
// The WHEN, as the person does it: the creditor's /liability/<debtor> page → Request Payment → the confirm ("<debtor>
// will see that you ask it to pay <amount> …") → Send Request.
//
// GROUND (beforeAll, as root, through the API):
//   warehouse W (TKW…, a warehouse:owner user, 10% fee); selling team B (TKBO…) with its own selling:owner, operational
//   account, supplier, product (10 units on W's rack at Rp 250.000 a unit), shop and return warehouse W, owing W
//   Rp 50.000 — an earlier order's fee (10% of 2 × Rp 250.000) — below its credit limit (Rp 100.000, set by root).
//
// Where each then is read:
// - `selling team sees tell to make payment with amount owed` — the debtor's own /liability/<creditor> page: ONE warning
//   "<creditor> asks you to pay <the debt>", beside a balance of that debt; its /liability list badges the creditor's
//   row "Asks you to pay"; the server's position carries the request, from that creditor, for that amount.
// - `liability balance unchanged` — the pair balance on BOTH sides (the debtor's page and W's) and their ledger entries,
//   as before the tell; the server's balance and the debtor's total payable as before.
// - `selling team can still create orders` — the debtor's order form at W creates: 200, the order's page, pending.

const PASSWORD = "e2e-paytell-pass-1";
const STOCK = 10;
const RESTOCK_TOTAL = 2_500_000; // Rp 250.000 a unit
const QTY = 2;
const FEE_PERCENT = 10;
// The marketplace total of each order: 2 × Rp 250.000 cost leaves a 50% margin, over the order form's 35% floor
// (the-margin-floor-is-35-percent-for-every-team) — below it the form asks first and sends nothing.
const PLATFORM_TOTAL = 1_000_000;
// An order's fee: 10% of 2 × Rp 250.000.
const DEBT = 50_000;
const BELOW_LIMIT = 100_000;

// The one role the given names (e2e-tests-one-role).
const OWNER = { key: "own", code: "O", role: "ROLE_WAREHOUSE_OWNER" } as const;

const user = (tag: string) => `e2etk${tag}${SUFFIX}`;
const rp = (n: number) => `Rp ${new Intl.NumberFormat("id-ID").format(n)}`;

interface Debtor {
  team: string;
  name: string;
  // the debtor's person: its selling:owner
  user: string;
  shop: string;
  productCode: string;
}

const ground = {
  wh: "",
  whCode: `TKW${SUFFIX}`,
  whName: `E2E PayTell WH ${SUFFIX}`,
  // Selling 1: below its credit limit
  debtor: {} as Debtor,
};

// Work in the given team: the active team is per tab, in sessionStorage (TeamContext).
async function useTeam(page: Page, teamId: string) {
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamId);
}

// Somebody else on a page of their own, signed in through the form, working in their team.
async function pageOf(browser: Browser, username: string, teamId: string) {
  const p = await browser.newPage();
  await login(p, username, PASSWORD);
  await useTeam(p, teamId);

  return p;
}

// The team's position with ONE counterparty, by the server.
async function positionOf(page: Page, teamId: string, counterpartyId: string): Promise<Record<string, any> | undefined> {
  const res = await api(page, "liability.v1.LiabilityService/LiabilityPositionList", {
    teamId,
    filter: { counterpartyId },
    page: { page: 1, limit: 50 },
  });
  const map = (res.items as { position?: { mapData: Record<string, Record<string, any>> } }[] | undefined)?.find(
    (it) => it.position,
  )?.position?.mapData;

  return map?.[counterpartyId];
}

// What a team owes in total, by the server (`+ 0`: a magnitude of nothing comes back as -0).
async function totalPayable(page: Page, teamId: string) {
  const res = await api(page, "liability.v1.LiabilityService/LiabilityPositionList", { teamId, page: { page: 1, limit: 50 } });

  return Number(res.totalPayable ?? 0) + 0;
}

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

// The pair page, loaded: its balance has rendered.
async function openPair(page: Page, counterpartyId: string) {
  await page.goto(`/liability/${counterpartyId}`);
  await expect(page.getByTestId("liability-detail-tab-all")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("liability-detail-balance")).toBeVisible();
}

// What the pair page shows of the balance and the ledger, to compare before and after.
async function pairReading(page: Page, counterpartyId: string) {
  await openPair(page, counterpartyId);

  return {
    balance: await page.getByTestId("liability-detail-balance").innerText(),
    direction: await page.getByTestId("liability-detail-direction").innerText(),
    entries: await page.locator('[data-testid^="liability-detail-entry-"]').count(),
  };
}

// THE WHEN — Request Payment on the creditor's pair page for `debtor`, the confirm read, Send Request.
async function tellToPay(page: Page, debtor: Debtor, amount: number) {
  await openPair(page, debtor.team);
  await page.getByTestId("liability-detail-request-payment").click();

  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText(`${debtor.name} will see that you ask it to pay ${rp(amount)}`);
  await dialog.getByTestId("confirm-action").click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("liability-detail-payment-requested")).toBeVisible();
}

// `<debtor> sees tell to make payment with amount owed` — on the debtor's own page and list, and by the server.
async function debtorSeesTell(seen: Page, debtor: Debtor, creditor: string, creditorName: string, amount: number) {
  await openPair(seen, creditor);
  const notice = seen.getByTestId("liability-detail-payment-request");
  await expect.soft(notice).toHaveCount(1);
  await expect.soft(notice).toContainText(`${creditorName} asks you to pay ${rp(amount)}`);
  // …the amount it owes: the pair's balance, owed to the creditor.
  await expect.soft(seen.getByTestId("liability-detail-balance")).toHaveText(rp(amount));
  await expect.soft(seen.getByTestId("liability-detail-direction")).toHaveText("You owe them");

  // The debtor's liability list badges the creditor's row.
  await seen.goto(`/liability?q=${encodeURIComponent(creditorName)}`);
  await expect.soft(seen.getByTestId(`liability-row-${creditor}`)).toBeVisible();
  await expect.soft(seen.getByTestId(`liability-request-${creditor}`)).toHaveText("Asks you to pay");

  const request = (await positionOf(seen, debtor.team, creditor))?.paymentRequest;
  expect.soft(request, "the server's position carries the request").toBeTruthy();
  expect.soft(String(request?.creditorTeamId)).toBe(creditor);
  expect.soft(String(request?.debtorTeamId)).toBe(debtor.team);
  expect.soft(Number(request?.amount)).toBe(amount);

  return request;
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

// The debtor's order form, typed in up to Create and sent: its shop, W, 2 units of its product there, the order date,
// Rp 1.000.000 paid, a fresh Order ID, JNE. The OrderCreate answer it got.
async function orderAtW(page: Page, debtor: Debtor, orderRef: string): Promise<Response> {
  await page.goto("/orders/new");
  await expect(page.getByTestId("order-create-page")).toBeVisible();
  await page.getByTestId("order-create-customer-name").fill(`E2E Buyer ${orderRef}`);
  await listLanded(page.locator('[data-testid^="shop-select-option-"]'));
  await page.getByTestId("shop-select").click();
  await page.getByTestId(`shop-select-option-${debtor.shop}`).click();
  await pickTeam(page, page.getByTestId("order-warehouse"), ground.whCode);
  await page.getByTestId("order-create-add-line").click();
  await tick(page, debtor.productCode);
  await page.getByTestId("product-picker-confirm").click();
  await page.getByTestId("order-line-qty-0").fill(String(QTY));
  await pickOrderDate(page);
  await page.getByTestId("order-marketplace-total").fill(String(PLATFORM_TOTAL));
  await page.getByTestId("order-external-ref-id").fill(orderRef);
  await page.getByTestId("shipment-channel-select").getByRole("combobox").click();
  await page.getByTestId("shipment-channel-option-jne").click();
  await expect(page.getByTestId("order-create-save")).toBeEnabled();

  const [answer] = await Promise.all([
    page.waitForResponse((res) => res.url().endsWith("/warehouse.selling.v1.OrderService/OrderCreate")),
    page.getByTestId("order-create-save").click(),
  ]);

  return answer;
}

test.describe.configure({ timeout: 180_000 });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(420_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string) =>
    String((await api(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
  const member = async (teamId: string, tag: string, role: string) =>
    String(
      (await api(page, "user.v1.UserService/CreateUser", { teamId, username: user(tag), password: PASSWORD, name: `PayTell ${tag} ${SUFFIX}`, role }))
        .user.id,
    );
  const accountOf = async (teamId: string, tail: string) => {
    const id = String(
      (
        await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E PayTell BCA ${tail} ${SUFFIX}`,
          holderName: "PT E2E",
          accountNumber: `E2E-TK-${tail}-${SUFFIX}`,
          openingBalance: 10_000_000,
          openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
        })
      ).account.id,
    );
    await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
      teamId,
      accountId: id,
      operational: true,
    });

    return id;
  };
  const supplierOf = async (teamId: string, tag: string) =>
    String((await api(page, "supplier.v1.SupplierService/SupplierCreate", { teamId, name: `E2E PayTell Supplier ${tag} ${SUFFIX}` })).supplier.id);
  const category = String((await api(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E PayTell ${SUFFIX}` })).category.id);
  const productOf = async (owner: string, code: string) =>
    (
      await api(page, "product.v1.ProductService/ProductCreate", {
        teamId: owner,
        productCodePart: code,
        name: `E2E ${code}`,
        categoryId: category,
      })
    ).product as { id: string; productCode: string };
  // STOCK units, raised by the owner from its supplier and accepted onto the warehouse's rack.
  const restock = async (owner: string, wh: string, rack: string, product: { id: string; productCode: string }, tag: string) => {
    const raised = await api(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: owner,
      warehouseId: wh,
      financeAccountId: await accountOf(owner, tag),
      items: [
        {
          productId: product.id,
          productCode: product.productCode,
          name: `E2E ${product.productCode}`,
          count: STOCK,
          total: RESTOCK_TOTAL,
          supplierId: await supplierOf(owner, tag),
        },
      ],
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
  let shops = 0;
  const shopOf = async (teamId: string, tag: string) =>
    String(
      (
        await api(page, "selling.v1.ShopService/ShopCreate", {
          teamId,
          name: `E2E PayTell Shop ${tag} ${SUFFIX}`,
          shopCode: `TK${++shops}${SUFFIX}`,
          marketplace: "MARKETPLACE_SHOPEE",
        })
      ).shop.id,
    );
  const order = async (debtor: string, shop: string, wh: string, product: { id: string; productCode: string }, tag: string) =>
    api(page, "selling.v1.OrderService/OrderCreate", {
      idempotencyKey: `e2e-tk-${SUFFIX}-${tag}`,
      shipmentChannelId: "1",
      teamId: debtor,
      shopId: shop,
      warehouseId: wh,
      customerName: `E2E PayTell Buyer ${tag}`,
      platformTotal: PLATFORM_TOTAL,
      platformCreatedAtUnix: Math.floor(Date.now() / 1000),
      orderExternalRefId: `TK${SUFFIX}E${tag.toUpperCase()}`,
      items: [{ productId: product.id, productCode: product.productCode, name: `E2E ${product.productCode}`, quantity: QTY }],
    });

  // ── W, its owner, its rack and its fee.
  ground.wh = await team(ground.whName, ground.whCode, "TEAM_TYPE_WAREHOUSE");
  await member(ground.wh, `w${OWNER.key}`, OWNER.role);
  const rack = String((await api(page, "inventory.v1.RackService/RackCreate", { teamId: ground.wh, code: `tk-${SUFFIX}`, name: "E2E tell shelf" })).rack.id);
  await api(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.wh, feePercent: FEE_PERCENT, minFee: 0 });

  // ── Selling 1 (b, below its limit), owing W an earlier order's fee.
  const key = `b${OWNER.key}`;
  const tag = `B${OWNER.code}`;
  const name = `E2E PayTell ${tag} ${SUFFIX}`;
  const id = await team(name, `TK${tag}${SUFFIX}`, "TEAM_TYPE_SELLING");
  const owner = await member(id, `s${key}`, "ROLE_SELLING_OWNER");
  // A team with no return warehouse cannot order.
  await api(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", { teamId: id, warehouseId: ground.wh });
  const product = await productOf(id, `TKP${tag}${SUFFIX}`);
  await restock(id, ground.wh, rack, product, tag);
  const shop = await shopOf(id, tag);
  await api(page, "selling.v1.ShopService/ShopUserAdd", { teamId: id, shopId: shop, userId: owner });
  ground.debtor = { team: id, name, user: user(`s${key}`), shop, productCode: product.productCode };
  await order(id, shop, ground.wh, product, `${tag}1`);

  // The fee lands through the ledger's listener — wait until the debt reads.
  await expect.poll(() => debtTo(page, ground.debtor.team, ground.wh), { timeout: 60_000 }).toBe(DEBT);

  // GIVEN — the limit standing before the WHEN (root writes it as an override, so with a reason).
  await api(page, "liability.v1.LiabilityTermsService/LiabilityTermsSet", {
    teamId: ground.wh,
    counterpartyId: ground.debtor.team,
    creditLimit: BELOW_LIMIT,
    reason: "e2e acceptance: tell to make payment givens",
  });

  await page.close();
});

test.describe("warehouse:owner wants a team to pay its debt (Selling 1 owes us Rp 50.000 · below credit limit Rp 100.000)", () => {
  test("warehouse:owner tell to make payment (Selling 1 owes us Rp 50.000 · below credit limit Rp 100.000)", async ({ page, browser }) => {
    const d = ground.debtor;
    await login(page, user(`w${OWNER.key}`), PASSWORD);
    await useTeam(page, ground.wh);
    const seller = await pageOf(browser, d.user, d.team);

    // THE GIVEN: it owes W Rp 50.000, below its Rp 100.000 limit, and nobody has asked yet.
    const whBefore = await pairReading(page, d.team);
    expect(whBefore.balance).toBe(rp(DEBT));
    expect(whBefore.direction).toBe("They owe you");
    await expect(page.getByTestId("liability-detail-payment-requested")).toHaveCount(0);
    const sellerBefore = await pairReading(seller, ground.wh);
    await expect(seller.getByTestId("liability-detail-payment-request")).toHaveCount(0);
    const serverBefore = Number((await positionOf(seller, d.team, ground.wh))?.balance ?? 0);
    const payableBefore = await totalPayable(seller, d.team);
    expect(payableBefore).toBe(DEBT);

    await tellToPay(page, d, DEBT);

    await test.step("then: selling team sees tell to make payment with amount owed", async () => {
      await debtorSeesTell(seller, d, ground.wh, ground.whName, DEBT);
    });

    await test.step("then: liability balance unchanged", async () => {
      expect.soft(await pairReading(seller, ground.wh)).toEqual(sellerBefore);
      expect.soft(await pairReading(page, d.team)).toEqual(whBefore);
      expect.soft(Number((await positionOf(seller, d.team, ground.wh))?.balance ?? 0)).toBe(serverBefore);
      expect.soft(await totalPayable(seller, d.team)).toBe(payableBefore);
      expect.soft(await debtTo(seller, d.team, ground.wh)).toBe(DEBT);
    });

    await test.step("then: selling team can still create orders", async () => {
      const answer = await orderAtW(seller, d, `TK${SUFFIX}B${OWNER.code}`);
      expect.soft(answer.status()).toBe(200);
      await expect.soft(seller).toHaveURL(/\/orders\/\d+$/);
      await expect.soft(seller.getByTestId("order-detail-page")).toBeVisible();
      const lines = seller.getByTestId("section-items").locator('[data-testid^="order-item-"]');
      await expect.soft(lines).toHaveCount(1);
      await expect.soft(lines.first()).toContainText(d.productCode);
      await expect.soft(seller.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "pending");
    });

    await seller.close();
  });
});
