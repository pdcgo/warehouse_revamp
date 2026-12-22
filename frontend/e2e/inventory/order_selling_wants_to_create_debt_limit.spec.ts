import { expect, test } from "@playwright/test";
import type { Page, Response } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, login, api, tick } from "../shared/restock_helpers";
import { listLanded, pickTeam } from "../shared/pickers";

// ── selling:owner wants to create an order — the DEBT LIMIT givens of docs/acceptances/inventory/order.md ───────────
//
// The rest of create order's checks are order_selling_wants_to_create.spec.ts; these givens are a file of their own so
// neither file grows past the batch cap. An acceptance has no test file of its own (docs/acceptances/guide.md): this is
// still create order's regression spec, and the rows' statuses are the owner's, set by hand — never by this file.
//
// Business rules: over-the-limit-refuses-the-create and the-warehouse-is-a-creditor-on-every-order
// (docs/business/order/context_decision.md) — when ANY creditor of the order (the warehouse that ships it, and every
// team whose goods are on it) is at or over its limit, the create is refused before anything is taken, and the refusal
// names WHICH creditor, what is owed and the limit, because the person who hits it is customer service. The threshold
// warns at 80% (the-threshold-warns-at-eighty-percent, docs/business/balance/context_decision.md) and refuses nothing.
//
// ONE role (e2e-tests-one-role): the givens' own, selling:owner, through the seller's own order form, typed in: 2 units
// of the product, the order date, Rp 100.000 paid, a fresh Order ID, JNE. Three tests:
// - doc 14 (debt at the limit) — `order refused`, and `message names team, debt and limit` in a test of its own.
// - doc 16 (debt at 80% of the limit) — `order created`; its step for doc 17's `has warning in frontend` (frontend,
//   still ⬜, the same case) stays.
// Removed — each proven by a cheaper test:
// - the selling:admin and selling:cs runs (who may create) → A's per-role subtests
//   (backend/services/selling_service/selling_v1/order_acceptance_test.go).
// - (cross product · return map chosen · debt to cross team at limit), doc 15 (unittest) → A ›
//   TestInventoryOrderAcceptance_15_TheCrossTeamsLimitRefusesTheOrder.
// - (at credit limit · payment pending), docs/acceptances/balance/credit_limit.md given 12 (integration) →
//   backend/cmd/app_development/credit_limit_acceptance_test.go › TestCreditLimitAcceptance_12_APendingPaymentDoesNotLiftTheLimit.
//
// The case words are the doc's seed: Product 1 = the seller's own E2E "ODWL…" (at the limit) / "OD8OWN…" (at 80%)
// product · Selling 1 = E2E Odl Seller · Warehouse 1 = E2E Odl Warehouse Limit (at the limit) / E2E Odl Warehouse Near
// (at 80%) — a warehouse per given, since the order the 80% given creates adds its own fee.
//
// The debt is REAL: in beforeAll root places one earlier order at each warehouse — the warehouse charges 10% of the
// goods, so 100 units of Rp 10.000 owe it Rp 100.000 and 80 units Rp 80.000 — waits until LiabilityCreditByIds reads
// that debt, and the warehouse then sets its limit on the seller, Rp 100.000:
//   (debt Rp 100.000 at limit Rp 100.000)      — shared by both of doc 14's tests: a refused create changes nothing,
//                                                so the pair stays at its limit.
//   (debt Rp 80.000, 80% of limit Rp 100.000)  — the warehouse's own pair.
//
// How each then is read:
// - `order refused` — the OrderCreate the form sent is answered failed_precondition, the form stays on /orders/new and
//   shows the refusal, and no order of the team carries the Order ID (OrderByExternalRefs).
// - `message names team, debt and limit` — the refusal shown on the form names the creditor team as the person knows it
//   (its name) and carries the debt and the limit figures (Rp 100.000 each). Its own test (it was test.fail while the
//   app named the creditor by its id — fixed by backlog #74), so it cannot hide `order refused` breaking.
// - `has warning in frontend` — the form's Debt Limits panel marks the warehouse's row Near limit (the triangle beside
//   its name), and Create is not held.
// - `order created` — the order's own page: ONE item line, the product, pending.
test.describe("selling:owner wants to create an order (debt limit)", () => {
  test.describe.configure({ timeout: 180_000 });

  const PASSWORD = "e2e-acceptance-pass-1";
  // ONE role — the givens' own (e2e-tests-one-role).
  const OWNER = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "own" } as const;

  const AT_LIMIT_COND = "Product 1 own product · Warehouse 1 · debt to Warehouse 1 Rp 100.000 at limit Rp 100.000";
  const NEAR_COND = "Product 1 own product · Warehouse 1 · debt to Warehouse 1 Rp 80.000, 80% of limit Rp 100.000";

  const UNIT_COST = 10_000;
  const FEE_PERCENT = 10;
  const QTY = 2;
  const PLATFORM_TOTAL = 100_000;
  // The doc's figures: the limit, and the debt at it and at 80% of it — each the fee of ONE earlier order.
  const CREDIT_LIMIT = 100_000;
  const LIMIT_DEBT = 100_000;
  const NEAR_DEBT = 80_000;
  // The units an earlier order needs for its 10% fee to be `debt`: 100 for Rp 100.000, 80 for Rp 80.000.
  const unitsOwing = (debt: number) => debt / ((UNIT_COST * FEE_PERCENT) / 100);
  const STOCK = 110; // on each warehouse's shelf: the earlier order's units, and room for the form's
  const RESTOCK_TOTAL = UNIT_COST * STOCK; // Rp 10.000 a unit

  const SELLER_USER = `e2eod${OWNER.key}${SUFFIX}`;
  // Team codes are at most 10 characters.
  const SELLER_CODE = `DS${SUFFIX}`;
  const RETURN_CODE = `DW${SUFFIX}`; // the seller's return warehouse — no limit, ships nothing here
  const LIMIT_CODE = `DL${SUFFIX}`;
  const NEAR_CODE = `D8O${SUFFIX}`;
  const LIMIT_SKU = `ODWL${SUFFIX}`;
  const NEAR_SKU = `OD8${OWNER.key.toUpperCase()}${SUFFIX}`;
  // A fresh Order ID per test, so the duplicate warning never stands in the way.
  const ref = (tag: string) => `OD${SUFFIX}${OWNER.key.toUpperCase()}${tag.toUpperCase()}`;

  const ground = {
    team: "",
    shop: "",
    limitWarehouse: "",
    limitName: `E2E Odl Warehouse Limit ${SUFFIX}`,
    nearWarehouse: "",
    products: {} as Record<string, string>,
    debts: {} as Record<string, number>,
  };

  // What the seller owes `creditor` right now, as the order form and the create's check read it.
  async function debtTo(page: Page, creditor: string): Promise<number> {
    const res = await api(page, "liability.v1.LiabilityService/LiabilityCreditByIds", {
      teamId: ground.team,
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
    // A warehouse: its team, one rack, and its 10% fee. Returns [team, rack].
    const warehouse = async (name: string, code: string) => {
      const id = await team(name, code, "TEAM_TYPE_WAREHOUSE");
      const rack = String(
        (await api(page, "inventory.v1.RackService/RackCreate", { teamId: id, code: `od-${code.toLowerCase()}`, name: "E2E debt shelf" }))
          .rack.id,
      );
      await api(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: id, feePercent: FEE_PERCENT, minFee: 0 });
      return [id, rack] as const;
    };

    ground.team = await team(`E2E Odl Seller ${SUFFIX}`, SELLER_CODE, "TEAM_TYPE_SELLING");
    const returnWarehouse = await team(`E2E Odl Warehouse Return ${SUFFIX}`, RETURN_CODE, "TEAM_TYPE_WAREHOUSE");
    const [limit, limitRack] = await warehouse(ground.limitName, LIMIT_CODE);
    ground.limitWarehouse = limit;
    const [near, nearRack] = await warehouse(`E2E Odl Warehouse Near ${SUFFIX}`, NEAR_CODE);
    ground.nearWarehouse = near;

    const seller = String(
      (
        await api(page, "user.v1.UserService/CreateUser", {
          teamId: ground.team,
          username: SELLER_USER,
          password: PASSWORD,
          name: `Odl ${OWNER.given} ${SUFFIX}`,
          role: OWNER.role,
        })
      ).user.id,
    );
    // The seller returns to its return warehouse (create refuses a team with no return warehouse).
    await api(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
      teamId: ground.team,
      warehouseId: returnWarehouse,
    });

    const category = await api(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E Odl Cat ${SUFFIX}` });
    const supplier = String(
      (await api(page, "supplier.v1.SupplierService/SupplierCreate", { teamId: ground.team, name: `E2E Odl Supplier Seller ${SUFFIX}` }))
        .supplier.id,
    );
    // The seller's operational account — a restock is paid from it.
    const account = String(
      (
        await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId: ground.team,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E Odl BCA 01 ${SUFFIX}`,
          holderName: "E2E",
          accountNumber: `85${SUFFIX}01`,
          openingBalance: 10_000_000,
          openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
        })
      ).account.id,
    );

    // Per given, one own product at its own warehouse: STOCK units, restocked from the seller's supplier at Rp 10.000 a
    // unit and accepted onto the warehouse's rack.
    const stocked = async (code: string, wh: string, rack: string) => {
      ground.products[code] = String(
        (
          await api(page, "product.v1.ProductService/ProductCreate", {
            teamId: ground.team,
            productCodePart: code,
            name: `E2E ${code}`,
            categoryId: category.category.id,
          })
        ).product.id,
      );
      const raised = await api(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
        teamId: ground.team,
        warehouseId: wh,
        financeAccountId: account,
        items: [
          {
            productId: ground.products[code],
            productCode: code,
            name: `E2E ${code}`,
            count: STOCK,
            total: RESTOCK_TOTAL,
            supplierId: supplier,
          },
        ],
      });
      await api(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
        teamId: wh,
        requestId: raised.request.id,
        lines: [{ itemId: raised.request.items[0].id, receivedCount: STOCK, placements: [{ placementId: rack, quantity: STOCK }] }],
      });
    };
    await stocked(LIMIT_SKU, ground.limitWarehouse, limitRack);
    await stocked(NEAR_SKU, ground.nearWarehouse, nearRack);

    // The seller's shop, selling:owner on it.
    ground.shop = String(
      (
        await api(page, "selling.v1.ShopService/ShopCreate", {
          teamId: ground.team,
          name: `E2E Odl Shop ${OWNER.key} ${SUFFIX}`,
          shopCode: `D1${SUFFIX}`,
          marketplace: "MARKETPLACE_SHOPEE",
        })
      ).shop.id,
    );
    await api(page, "selling.v1.ShopService/ShopUserAdd", { teamId: ground.team, shopId: ground.shop, userId: seller });

    // GIVEN — the debt: one earlier order per warehouse, placed by root, as many units as make its fee the given's debt.
    const earlier = async (tag: string, wh: string, code: string, debt: number) =>
      api(page, "selling.v1.OrderService/OrderCreate", {
        idempotencyKey: `e2e-odl-${SUFFIX}-${tag}`,
        shipmentChannelId: "1",
        teamId: ground.team,
        shopId: ground.shop,
        warehouseId: wh,
        customerName: `E2E Earlier Buyer ${tag}`,
        platformTotal: PLATFORM_TOTAL,
        platformCreatedAtUnix: Math.floor(Date.now() / 1000),
        orderExternalRefId: `OD${SUFFIX}EARLY${tag.toUpperCase()}`,
        items: [{ productId: ground.products[code], productCode: code, name: `E2E ${code}`, quantity: unitsOwing(debt) }],
      });
    await earlier("wl", ground.limitWarehouse, LIMIT_SKU, LIMIT_DEBT);
    await earlier(`n${OWNER.key}`, ground.nearWarehouse, NEAR_SKU, NEAR_DEBT);

    // The fees land through the ledger's listener — wait until the debt reads, then the creditor sets its limit.
    const limitOn = async (creditor: string, debt: number, creditLimit: number) => {
      await expect.poll(() => debtTo(page, creditor), { timeout: 60_000 }).toBe(debt);
      ground.debts[creditor] = debt;
      await api(page, "liability.v1.LiabilityTermsService/LiabilityTermsSet", {
        teamId: creditor,
        counterpartyId: ground.team,
        creditLimit,
        reason: "e2e acceptance: debt limit givens",
      });
    };
    await limitOn(ground.limitWarehouse, LIMIT_DEBT, CREDIT_LIMIT);
    await limitOn(ground.nearWarehouse, NEAR_DEBT, CREDIT_LIMIT);

    await page.close();
  });

  async function signIn(page: Page, user: string, team: string) {
    await login(page, user, PASSWORD);
    await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), team);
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

  // WHEN, up to Create — the form typed in on the seller's shop: the product, 2 units, the order date, Rp 100.000 paid,
  // the Order ID, JNE.
  async function fill(page: Page, o: { warehouseCode: string; code: string; orderRef: string }) {
    await page.goto("/orders/new");
    await expect(page.getByTestId("order-create-page")).toBeVisible();
    await page.getByTestId("order-create-customer-name").fill(`E2E Buyer ${OWNER.key} ${o.orderRef}`);
    await listLanded(page.locator('[data-testid^="shop-select-option-"]'));
    await page.getByTestId("shop-select").click();
    await page.getByTestId(`shop-select-option-${ground.shop}`).click();
    await pickTeam(page, page.getByTestId("order-warehouse"), o.warehouseCode);
    await page.getByTestId("order-create-add-line").click();
    await tick(page, o.code);
    await page.getByTestId("product-picker-confirm").click();
    await page.getByTestId("order-line-qty-0").fill(String(QTY));

    await pickOrderDate(page);
    await page.getByTestId("order-marketplace-total").fill(String(PLATFORM_TOTAL));
    await page.getByTestId("order-external-ref-id").fill(o.orderRef);
    await page.getByTestId("shipment-channel-select").getByRole("combobox").click();
    await page.getByTestId("shipment-channel-option-jne").click();
    await expect(page.getByTestId("order-create-save")).toBeEnabled();
  }

  // Create — and the OrderCreate answer it got.
  async function createAnswer(page: Page): Promise<Response> {
    const [answer] = await Promise.all([
      page.waitForResponse((res) => res.url().endsWith("/warehouse.selling.v1.OrderService/OrderCreate")),
      page.getByTestId("order-create-save").click(),
    ]);
    return answer;
  }

  test(`${OWNER.given} create order (${AT_LIMIT_COND})`, async ({ page }) => {
    await signIn(page, SELLER_USER, ground.team);
    const orderRef = ref("wlR");

    // WHEN — Create, the warehouse already at its limit.
    await fill(page, { warehouseCode: LIMIT_CODE, code: LIMIT_SKU, orderRef });
    const answer = await createAnswer(page);

    await test.step("then: order refused", async () => {
      expect.soft(answer.status()).not.toBe(200);
      expect.soft(((await answer.json()) as { code?: string }).code).toBe("failed_precondition");
      await expect.soft(page.getByTestId("order-create-error")).toBeVisible();
      await expect.soft(page).toHaveURL(/\/orders\/new$/);
      // No order of the team carries the Order ID.
      const held = await api(page, "selling.v1.OrderService/OrderByExternalRefs", {
        teamId: ground.team,
        filter: { refs: [orderRef] },
        dataRequest: ["ORDER_BY_EXTERNAL_REFS_DATA_TYPE_ORDER_REF"],
      });
      expect.soft(held.items?.[orderRef]).toBeUndefined();
    });
  });

  test(`${OWNER.given} create order (${AT_LIMIT_COND}) — the refusal's message`, async ({ page }) => {
    // This check was `test.fail` on an APP BUG — the refusal named the creditor by its NUMBER ("credit limit reached
    // with team <id>: …"), never by its name (over-the-limit-refuses-the-create: it names WHICH creditor, for customer
    // service, who cannot look it up). Fixed by backlog #74 (snapshot 982120c9): the refusal names the creditor team by
    // its name, so the check runs plain.
    await signIn(page, SELLER_USER, ground.team);
    const creditor = ground.limitWarehouse;
    const name = ground.limitName;
    const debt = new Intl.NumberFormat("id-ID").format(ground.debts[creditor]!);

    // WHEN — Create, the warehouse already at its limit (debt = limit, Rp 100.000).
    await fill(page, { warehouseCode: LIMIT_CODE, code: LIMIT_SKU, orderRef: ref("wlM") });
    const answer = await createAnswer(page);
    expect(answer.status()).not.toBe(200);

    // Since #528 (each-service-declares-its-refusals-as-one-error-oneof) the refusal is TYPED: ONE SellingServiceError
    // detail whose case is `creditLimitReached`, carrying the creditor (its id and name), the debt and the limit as
    // exact figures — the form says the case's own sentence from them, never the server's English.
    await test.step("regression: OrderCreate's refusal carries SellingServiceError.creditLimitReached — creditor, debt, limit", async () => {
      const body = (await answer.json()) as { code?: string; message?: string; details?: { type?: string; debug?: unknown }[] };
      expect(body.code, JSON.stringify(body)).toBe("failed_precondition");
      expect(String(body.message)).toContain(`credit limit reached with ${name}:`);
      const details = (body.details ?? []).filter((d) => d.type === "warehouse.selling.v1.SellingServiceError");
      expect(details, `one SellingServiceError detail — ${JSON.stringify(body)}`).toHaveLength(1);
      expect(details[0]!.debug, "its case is creditLimitReached").toEqual({
        creditLimitReached: { creditorTeamId: creditor, creditorName: name, debt: ground.debts[creditor], limit: CREDIT_LIMIT },
      });
    });

    await test.step("then: message names team, debt and limit", async () => {
      const message = page.getByTestId("order-create-error");
      await expect(message).toBeVisible();
      // The creditor as customer service knows it — by its name.
      await expect.soft(message).toContainText(name);
      // The debt and the limit — the same figure here, so it is said twice.
      const text = (await message.textContent()) ?? "";
      expect.soft(text.split(debt).length - 1).toBeGreaterThanOrEqual(2);
      // The typed sentence (serviceError.selling.creditLimitReached), not the server's English.
      await expect.soft(message).toContainText(`Credit limit with ${name} reached: Rp ${debt} owed of a Rp ${debt} limit`);
      await expect.soft(message).not.toContainText("credit limit reached with");
    });
  });

  test(`${OWNER.given} create order (${NEAR_COND})`, async ({ page }) => {
    await signIn(page, SELLER_USER, ground.team);
    const near = ground.nearWarehouse;

    // WHEN — the form filled in on the warehouse the seller owes 80% of its limit.
    await fill(page, { warehouseCode: NEAR_CODE, code: NEAR_SKU, orderRef: ref("n8") });

    await test.step("then: has warning in frontend", async () => {
      const warn = page.getByTestId(`credit-row-${near}`).getByTestId(`credit-warn-${near}`);
      await expect.soft(warn).toBeVisible();
      await expect.soft(warn).toHaveAttribute("aria-label", "Near limit");
      // A warning, never a hold.
      await expect.soft(page.getByTestId("order-create-save")).toBeEnabled();
    });

    const answer = await createAnswer(page);

    await test.step("then: order created", async () => {
      expect.soft(answer.status()).toBe(200);
      await expect.soft(page).toHaveURL(/\/orders\/\d+$/);
      await expect.soft(page.getByTestId("order-detail-page")).toBeVisible();
      const lines = page.getByTestId("section-items").locator('[data-testid^="order-item-"]');
      await expect.soft(lines).toHaveCount(1);
      await expect.soft(lines.first()).toContainText(NEAR_SKU);
      await expect.soft(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "pending");
    });
  });
});
