import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, login, api, readyAt } from "../shared/restock_helpers";
import { API_URL } from "../env";
import { openPayments } from "../shared/payments_page";

// ── selling:owner wants to cancel an order — the checks behind docs/acceptances/inventory/order.md (## create) ──────
//
// An acceptance has no test file of its own (docs/acceptances/guide.md#acceptances-are-markdown): its checks live in the
// regression spec of the feature its WHEN belongs to — cancel order. orders.spec.ts is one serial chain of 2.000 lines,
// so the acceptance block is its own file beside it, as create order's is (order_selling_wants_to_create.spec.ts). The
// rows' statuses are the owner's, set by hand on the owner's instruction — never by this file.
//
// ONE role (e2e-tests-one-role): every test runs as selling:owner, through the seller's own order page — Cancel Order and
// its confirm. Each THEN is its own step, named exactly as its row, and checked SOFTLY so one failing then does not hide
// the next. What this file checks:
// - doc 23 (e2e) — (status: pending · Product 1 own product, 1 unit Rp 10.000 · Warehouse 1 fee Rp 1.000 · Rack 1 ·
//   Supplier 1). Its steps also read the lower thens of the same case, docs 24 and 25.
// - doc 28 (integration ⬜, its one e2e test) — (… warehouse fee Rp 1.000 already paid from Account 1).
// - doc 29 (integration ⬜, its one e2e test) — (… Product 2 of Selling 2 , cross product · … product fee Rp 12.000
//   already paid).
// Removed — each proven by a cheaper test (A = backend/services/selling_service/selling_v1/order_acceptance_test.go,
// B = backend/cmd/app_development/inventory_order_acceptance_test.go): docs 26 + 27 (pending · cross product) →
// A › TestInventoryOrderAcceptance_26_ACrossOrderIsCancelled + B › TestInventoryOrderAcceptance_27_ACrossCancelGivesTheLenderBackItsStockAndFee;
// doc 30 (status: processed) → A › TestInventoryOrderAcceptance_30_AProcessedOrderCannotBeCancelled; doc 31 (opname
// running on its rack) → B › TestInventoryOrderAcceptance_31_ACountOnTheRackRefusesTheCancel; and the selling:admin /
// selling:cs runs (who else may cancel is proven by the Go acceptance tests).
// Seed words → this file's data: Selling 1 = "E2E Okc Seller" · Product 1 = "E2E OKOWNPO…" (doc 28: "E2E OKOWNPF…") ·
// Warehouse 1 = "E2E Okc Warehouse" (doc 28: W·r, "E2E Okc Paid Warehouse own") · Rack 1 = rack "ok-…" · Supplier 1 =
// "E2E Okc Supplier" · Account 1 = "E2E Okc Paid own pf" · Selling 2 = X·r, "E2E Okc Paid Cross own", and Product 2 =
// its "E2E OKOWNPC…".
//
// Each case cancels its OWN order on its OWN product (10 units restocked at Rp 10.000 a unit) through its OWN shop, so a
// figure read in one test is never moved by another. The ground — the orders included — is seeded in beforeAll, so the
// placement's figures (fee, sale, supplier) have landed before a cancel takes them back, and a worker restarted after a
// failure seeds its own instead of reading a moved SUFFIX.
//
// The order in the GIVEN — 1 unit, the marketplace paid Rp 100.000, the warehouse charges 10% of the goods:
//   goods Rp 10.000 · warehouse fee Rp 1.000 · total Rp 11.000 (cross product: Rp 12.000 goods, product fee Rp 12.000).
// Each test first reads the GIVEN where a then says it moves (Ready 9, the rack's 9, the fee entry, the sale, 1 sold).
//
// How each then is read:
// - `status changed from pending to cancelled` — the order's own page: the stepper reads cancel (it read pending), the
//   header says Cancelled, and Cancel Order is gone (a cancelled order is an end).
// - `cancel recorded in order timeline` — the order's Timeline: ONE cancel row, naming the owner who cancelled.
// - `ready stock of 1 product increases at 1 warehouse` — the seller's Ready at the warehouse, on its product picker:
//   9 → 10 (inventory releases the take on OrderCancelled, inventory-returns-stock-on-order-cancelled — so polled).
// - `stock on 1 rack increases` — the warehouse (warehouse:staff), the rack's page: the product's on-hand 9 → 10.
// - `recorded in product history` — the selling team's product page, Stock history: a +1 row beside the order's −1.
// - `warehouse sees order cancelled` — the warehouse's orders screen narrowed by the Order ID: All lists it as
//   Cancelled, To Confirm no longer does.
// - `warehouse fee reversed in liability` — the seller's ledger with the warehouse: the order's "Order fee" entry and
//   its Reversal, both Rp 1.000 (the-order-fee-posts-at-creation-and-reverses-on-cancel).
// - `sale cancelled in order settlement` — the order's Settlement (it read Rp 100.000 sold): the sale's "Estimate" row
//   stays and an "Estimate cancelled" row stands beside it, and the panel no longer reads Rp 100.000
//   (a-cancel-is-an-opposite-row, cancel-zeroes-the-live-sale). ⚠ With the live sale at 0 the panel shows its
//   no-estimate notice ("No marketplace selling price was recorded") — reported, not pinned.
// - `cancel recorded in analytic metric` — Analytic › Orders cancelled, last 7 days, by shop, the order's shop: 1.
// - `cancel recorded at 1 supplier` — the supplier's Statistics by product, the product's row: 1 sold → 0.
// (warehouse fee already paid) — the order's fee was owed, PAID and accepted before the cancel. The order ships from a
// warehouse of its OWN (W·r, 10%), so the pair read here moves with this one order alone; the selling team paid the
// Rp 1.000 from Account 1 (Paid from), W·r accepted it, and *Liability Payment Accepted* reached the accounts (pushed as
// the broker would — its event id is liability's own, so a second delivery posts nothing). The GIVEN, read before the
// cancel: the pair is square, the payment Accepted, the account down by the fee.
// - `warehouse fee reversed in liability` — the seller's ledger with W·r: "Order fee" and its Reversal, both Rp 1.000.
// - `warehouse owes the selling team the fee` — the pair turns: the seller's page reads Rp 1.000 *They owe you*, W·r's
//   (warehouse:admin) Rp 1.000 *You owe them*, and the server's position is +Rp 1.000 from the seller's side.
// - `payment stays accepted, money not returned to the account` — My Payment still reads Accepted (CONFIRMED on the
//   server — an-accepted-payment-is-final), and the account it was paid from keeps its balance (read three times over
//   4 s, after the reversal landed) and its rows: nothing is posted back to it.
// (product fee already paid) — the same with a borrowed product: the cross team is one of its OWN (X·r, 20% markup, its
// product restocked onto the rack), owed Rp 12.000, paid and accepted:
// - `product fee reversed in liability` — the seller's ledger with X·r: "Product fee" and its Reversal, both Rp 12.000.
// - `cross team owes the selling team the fee` — the seller's page reads Rp 12.000 *They owe you*, X·r's (selling:owner)
//   Rp 12.000 *You owe them*, the server's position +Rp 12.000.
test.describe("selling:owner wants to cancel an order", () => {
  test.describe.configure({ timeout: 180_000 });

  const PASSWORD = "e2e-acceptance-pass-1";
  const OWNER = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "own" } as const;
  const CASES = {
    pending: {
      cond: "status: pending · Product 1 own product, 1 unit Rp 10.000 · Warehouse 1 fee Rp 1.000 · Rack 1 · Supplier 1",
      key: "po",
    },
    paid: {
      cond: "status: pending · Product 1 own product · Warehouse 1 · warehouse fee Rp 1.000 already paid from Account 1",
      key: "pf",
    },
    paidCross: {
      cond: "status: pending · Product 2 of Selling 2 , cross product · Warehouse 1 · product fee Rp 12.000 already paid",
      key: "pc",
    },
  } as const;
  type Case = (typeof CASES)[keyof typeof CASES];

  const STOCK = 10;
  const RESTOCK_TOTAL = 100_000; // Rp 10.000 a unit
  const QTY = 1;
  const FEE_PERCENT = 10; // of the goods — Rp 1.000 on 1 unit at Rp 10.000
  const PLATFORM_TOTAL = 100_000;
  const CROSS_MARKUP_BPS = 2_000; // 20% — a borrowed unit costs the seller Rp 12.000
  // (fee already paid) — the order's warehouse fee and a borrowed order's product fee, as the server holds them.
  const FEE = 1_000;
  const CROSS_FEE = 12_000;
  const PAID_OPENING = 1_000_000; // Account 1, the account the selling team paid a fee from
  const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

  const username = (role: string) => `e2eok${role}${SUFFIX}`;
  const displayName = (given: string) => `Okc ${given} ${SUFFIX}`;
  const WH_USER = `e2eokwh${SUFFIX}`;
  const WH_CODE = `OKW${SUFFIX}`;
  const at = (c: Case) => `${OWNER.key}-${c.key}`;
  const sku = (c: Case) => `OK${OWNER.key.toUpperCase()}${c.key.toUpperCase()}${SUFFIX}`;
  // The marketplace's Order ID, unique per case — what the warehouse narrows its screen by.
  const ref = (c: Case) => `OK${SUFFIX}${OWNER.key.toUpperCase()}${c.key.toUpperCase()}`;

  const ground = {
    team: "",
    warehouse: "",
    rack: "",
    supplier: "",
    products: {} as Record<string, string>,
    shops: {} as Record<string, string>,
    orders: {} as Record<string, string>,
    // (fee already paid) — by `at(c)`: the fee's creditor (W·r or X·r), its person, the payment, and the account the
    // selling team paid it from (Account 1).
    paid: {} as Record<string, { creditor: string; user: string; payment: string; account: string }>,
  };

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(480_000);
    const page = await browser.newPage();
    await login(page, ROOT_USERNAME, ROOT_PASSWORD);

    const team = async (name: string, teamCode: string, type: string) =>
      String((await api(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
    ground.team = await team(`E2E Okc Seller ${SUFFIX}`, `OKS${SUFFIX}`, "TEAM_TYPE_SELLING");
    ground.warehouse = await team(`E2E Okc Warehouse ${SUFFIX}`, WH_CODE, "TEAM_TYPE_WAREHOUSE");
    const rackOf = async (teamId: string, code: string) =>
      String((await api(page, "inventory.v1.RackService/RackCreate", { teamId, code, name: "E2E cancel shelf" })).rack.id);
    ground.rack = await rackOf(ground.warehouse, `ok-${SUFFIX}`);

    const ownerUser = String(
      (
        await api(page, "user.v1.UserService/CreateUser", {
          teamId: ground.team,
          username: username(OWNER.key),
          password: PASSWORD,
          name: displayName(OWNER.given),
          role: OWNER.role,
        })
      ).user.id,
    );
    await api(page, "user.v1.UserService/CreateUser", {
      teamId: ground.warehouse,
      username: WH_USER,
      password: PASSWORD,
      name: `Okc warehouse:staff ${SUFFIX}`,
      role: "ROLE_WAREHOUSE_STAFF",
    });

    // The warehouse charges 10% of the goods (a warehouse with no rate takes no orders); the seller returns to it.
    await api(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: FEE_PERCENT, minFee: 0 });
    await api(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
      teamId: ground.team,
      warehouseId: ground.warehouse,
    });

    ground.supplier = String(
      (await api(page, "supplier.v1.SupplierService/SupplierCreate", { teamId: ground.team, name: `E2E Okc Supplier ${SUFFIX}` }))
        .supplier.id,
    );
    const category = await api(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E Okc Cat ${SUFFIX}` });
    // An operational account per selling team — a restock is paid from the raising team's own.
    const accountOf = async (teamId: string, tail: string) => {
      const id = String(
        (
          await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
            teamId,
            type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
            provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
            name: `E2E Okc BCA ${tail} ${SUFFIX}`,
            holderName: "E2E",
            accountNumber: `80${SUFFIX}${tail}`,
            openingBalance: 10_000_000,
            openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
          })
        ).account.id,
      );
      return id;
    };
    const account = await accountOf(ground.team, "01");

    // (product fee already paid) — the seller's own product the borrowed product's return map points at.
    const mapTo = String(
      (
        await api(page, "product.v1.ProductService/ProductCreate", {
          teamId: ground.team,
          productCodePart: `OKMAP${SUFFIX}`,
          name: `E2E OKMAP${SUFFIX}`,
          categoryId: category.category.id,
        })
      ).product.id,
    );

    // Each order is placed by root on a shop of its own that the owner may write to — 1 unit, pending.
    let n = 0;
    const placeOrder = async (c: Case, productId: string, warehouse: string) => {
      const code = sku(c);
      const shop = String(
        (
          await api(page, "selling.v1.ShopService/ShopCreate", {
            teamId: ground.team,
            name: `E2E Okc Shop ${OWNER.key} ${c.key} ${SUFFIX}`,
            shopCode: `K${++n}${SUFFIX}`,
            marketplace: "MARKETPLACE_SHOPEE",
          })
        ).shop.id,
      );
      ground.shops[at(c)] = shop;
      await api(page, "selling.v1.ShopService/ShopUserAdd", { teamId: ground.team, shopId: shop, userId: ownerUser });
      const placed = await api(page, "selling.v1.OrderService/OrderCreate", {
        idempotencyKey: `e2e-okc-${SUFFIX}-${OWNER.key}-${c.key}`,
        shipmentChannelId: "1",
        teamId: ground.team,
        shopId: shop,
        warehouseId: warehouse,
        customerName: `E2E Okc Buyer ${OWNER.key} ${c.key}`,
        platformTotal: PLATFORM_TOTAL,
        platformCreatedAtUnix: Math.floor(Date.now() / 1000),
        orderExternalRefId: ref(c),
        items: [{ productId, productCode: code, name: `E2E ${code}`, quantity: QTY }],
      });
      ground.orders[at(c)] = String(placed.order.id);
    };
    // The case's product: 10 restocked at Rp 10.000 a unit and accepted onto `rack` — from `supplierId` when the case
    // names a supplier.
    const stockUp = async (
      c: Case,
      owner: string,
      warehouse: string,
      rack: string,
      paidFrom: string,
      cross: boolean,
      supplierId?: string,
    ) => {
      const code = sku(c);
      const productId = String(
        (
          await api(page, "product.v1.ProductService/ProductCreate", {
            teamId: owner,
            productCodePart: code,
            name: `E2E ${code}`,
            categoryId: category.category.id,
            ...(cross ? { crossMarkupBps: CROSS_MARKUP_BPS } : {}),
          })
        ).product.id,
      );
      ground.products[at(c)] = productId;
      const raised = await api(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
        teamId: owner,
        warehouseId: warehouse,
        financeAccountId: paidFrom,
        items: [
          { productId, productCode: code, name: `E2E ${code}`, count: STOCK, total: RESTOCK_TOTAL, ...(supplierId ? { supplierId } : {}) },
        ],
      });
      await api(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
        teamId: warehouse,
        requestId: raised.request.id,
        lines: [{ itemId: raised.request.items[0].id, receivedCount: STOCK, placements: [{ placementId: rack, quantity: STOCK }] }],
      });

      return productId;
    };

    // GIVEN (doc 23) — Product 1, 10 restocked from Supplier 1 and accepted onto Rack 1 of Warehouse 1, and the order on
    // it — 1 unit, pending.
    const product1 = await stockUp(CASES.pending, ground.team, ground.warehouse, ground.rack, account, false, ground.supplier);
    await placeOrder(CASES.pending, product1, ground.warehouse);

    // The fee paid: recorded by the selling team from an account of its own (Account 1), accepted by the creditor into
    // `into`, and *Liability Payment Accepted* pushed to the accounts as the broker would.
    const payFee = async (c: Case, creditor: string, creditorUser: string, into: string, amount: number, tail: string) => {
      // The fee posted at placement: the selling team owes it (negative from its side).
      await expect.poll(() => balanceWith(page, ground.team, creditor), { timeout: 30_000 }).toBe(-amount);
      const from = String(
        (
          await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
            teamId: ground.team,
            type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
            provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
            name: `E2E Okc Paid ${OWNER.key} ${c.key} ${SUFFIX}`,
            holderName: "E2E",
            accountNumber: `80${SUFFIX}${tail}`,
            openingBalance: PAID_OPENING,
            openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
          })
        ).account.id,
      );
      const proof = await uploadProof(page, ground.team, creditor);
      const recorded = await api(page, "liability.v1.LiabilityPaymentService/LiabilityPaymentRecord", {
        teamId: ground.team,
        creditorTeamId: creditor,
        amount: String(amount),
        note: "the fee, transferred",
        documentIds: [proof],
        fromAccountId: from,
      });
      const confirmed = await api(page, "liability.v1.LiabilityPaymentService/LiabilityPaymentConfirm", {
        teamId: creditor,
        paymentId: recorded.payment.id,
        toAccountId: into,
      });
      expect(confirmed.payment.status).toBe("LIABILITY_PAYMENT_STATUS_CONFIRMED");
      const pushed = await page.request.post(`${API_URL}/event/financial-account-team-payment/push`, {
        data: pushPaymentAccepted(confirmed.payment),
      });
      expect(pushed.status()).toBe(200);
      await expect.poll(() => balanceWith(page, ground.team, creditor), { timeout: 30_000 }).toBe(0);
      await expect.poll(() => accountBalance(page, ground.team, from), { timeout: 30_000 }).toBe(PAID_OPENING - amount);
      ground.paid[at(c)] = { creditor, user: creditorUser, payment: String(recorded.payment.id), account: from };
    };

    // (warehouse fee / product fee already paid) — the fee's creditor is a team of its OWN (see the head of this file):
    // W·r, the warehouse the own-product order ships from, and X·r, the cross team (Selling 2) the borrowed order's
    // product belongs to. Each order is placed by root, then its fee is paid from an account of the selling team's own
    // and accepted by the creditor — so before the cancel, the pair is square and the money is out of the account.
    let tail = 10;
    const k = OWNER.key.slice(0, 1).toUpperCase();
    // W·r — 10% like Warehouse 1, its own rack, account and warehouse:admin (who reads its side of the pair).
    const wr = await team(`E2E Okc Paid Warehouse ${OWNER.key} ${SUFFIX}`, `OKP${k}${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
    await api(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: wr, feePercent: FEE_PERCENT, minFee: 0 });
    const wrRack = await rackOf(wr, `okp-${OWNER.key}-${SUFFIX}`);
    const wrUser = `e2eokpw${OWNER.key}${SUFFIX}`;
    await api(page, "user.v1.UserService/CreateUser", {
      teamId: wr,
      username: wrUser,
      password: PASSWORD,
      name: `Okc paid warehouse:admin ${OWNER.key} ${SUFFIX}`,
      role: "ROLE_WAREHOUSE_ADMIN",
    });
    const wrAccount = await accountOf(wr, String(++tail));
    const own = await stockUp(CASES.paid, ground.team, wr, wrRack, account, false);
    await placeOrder(CASES.paid, own, wr);
    await payFee(CASES.paid, wr, wrUser, wrAccount, FEE, String(++tail));

    // X·r — the borrowed product's team (Selling 2), its own account and selling:owner; Product 2 restocked onto the rack.
    const xr = await team(`E2E Okc Paid Cross ${OWNER.key} ${SUFFIX}`, `OKQ${k}${SUFFIX}`, "TEAM_TYPE_SELLING");
    const xrUser = `e2eokpx${OWNER.key}${SUFFIX}`;
    await api(page, "user.v1.UserService/CreateUser", {
      teamId: xr,
      username: xrUser,
      password: PASSWORD,
      name: `Okc paid cross selling:owner ${OWNER.key} ${SUFFIX}`,
      role: "ROLE_SELLING_OWNER",
    });
    const xrAccount = await accountOf(xr, String(++tail));
    const borrowed = await stockUp(CASES.paidCross, xr, ground.warehouse, ground.rack, xrAccount, true);
    await api(page, "selling.v1.TeamReturnConfigurationService/ProductReturnMapCreate", {
      teamId: ground.team,
      sharedProductId: borrowed,
      ownProductId: mapTo,
    });
    await placeOrder(CASES.paidCross, borrowed, ground.warehouse);
    await payFee(CASES.paidCross, xr, xrUser, xrAccount, CROSS_FEE, String(++tail));
    await page.close();
  });

  async function signIn(page: Page, user: string, team: string) {
    await login(page, user, PASSWORD);
    await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), team);
  }

  // WHEN — cancel order on the order's own page, as whoever is signed in: Cancel Order, then its confirm.
  async function cancel(page: Page, orderId: string) {
    await page.goto(`/orders/${orderId}`);
    await expect(page.getByTestId("order-detail-page")).toBeVisible();
    await page.getByTestId("order-action-cancel").click();
    await page.getByTestId("confirm-action").click();
  }

  // The product's on-hand on the one rack, as the warehouse's rack page shows it.
  async function onRack(page: Page, productId: string) {
    await page.goto(`/inventories/racks/${ground.rack}`);
    await expect(page.getByTestId("rack-detail-page")).toBeVisible();
    return page.getByTestId(`rack-stock-onhand-${productId}`);
  }

  // The seller's ledger with one counterparty: the entries this order caused.
  async function entriesOf(ledger: Page, counterparty: string, orderId: string) {
    await ledger.goto(`/liability/${counterparty}`);
    return ledger
      .getByTestId("liability-detail-all")
      .locator('[data-testid^="liability-detail-entry-"]')
      .filter({ hasText: new RegExp(`order #${orderId}(?!\\d)`) });
  }

  // The order's Settlement: the sale's figure on its summary.
  async function soldOf(page: Page, orderId: string) {
    await page.goto(`/orders/${orderId}`);
    // 10 s, not 3: under a long run's load the order page can still be "Loading" past 3 s on every try of the caller's
    // 30 s toPass (red once in the #148 affected run, 2026-11-27 — passed alone).
    await expect(page.getByTestId("order-ledger-panel")).toBeVisible({ timeout: 10_000 });
    return page.getByTestId("settlement-summary").getByTestId("sold-value");
  }

  // The supplier's Statistics by product: this product's Sales cell.
  async function supplierSales(page: Page, code: string) {
    await page.goto(`/inventories/suppliers/${ground.supplier}`);
    await page.getByTestId("supplier-tab-statistics").click();
    await page.getByTestId("statistics-view-product").click();
    const row = page
      .getByTestId("supplier-statistics")
      .locator('[data-testid^="statistics-product-row-"]')
      .filter({ hasText: code });
    await expect(row).toHaveCount(1, { timeout: 2_000 });
    return row.getByTestId("figure-sales");
  }

  // "Order fee" / "Product fee" and its Reversal — the order's two entries on one ledger, each of the same amount.
  async function expectReversed(ledger: Page, counterparty: string, orderId: string, cause: string, amount: string) {
    await expect
      .soft(async () => {
        const entries = await entriesOf(ledger, counterparty, orderId);
        await expect(entries).toHaveCount(2, { timeout: 3_000 });
        const reversal = entries.filter({ has: ledger.locator('[data-testid^="liability-detail-reversal-"]') });
        await expect(reversal).toHaveCount(1);
        for (const e of [entries.first(), entries.last()]) {
          await expect(e).toContainText(cause);
          await expect(e).toContainText(amount);
        }
      })
      .toPass({ timeout: 30_000 });
  }

  // The order's page reads it cancelled: the stepper, the header, and no Cancel Order left.
  async function expectCancelled(page: Page, orderId: string) {
    await page.goto(`/orders/${orderId}`);
    await expect(page.getByTestId("order-detail-page")).toBeVisible();
    await expect.soft(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "cancel");
    await expect.soft(page.getByTestId("order-detail-header")).toContainText("Cancelled");
    await expect.soft(page.getByTestId("order-action-cancel")).toHaveCount(0);
  }

  // ── (fee already paid) — the pair, the payment and the account, as their pages and the server read them ──────────

  // The pair page with one counterparty, loaded: its balance has rendered.
  async function openPair(p: Page, counterparty: string) {
    await p.goto(`/liability/${counterparty}`);
    await expect(p.getByTestId("liability-detail-balance")).toBeVisible();
  }

  // The pair as its page reads it — the figure and which way it runs.
  async function pairReads(p: Page, counterparty: string, amount: string, direction: "They owe you" | "You owe them" | "Square") {
    await openPair(p, counterparty);
    await expect(p.getByTestId("liability-detail-balance")).toHaveText(amount, { timeout: 3_000 });
    await expect(p.getByTestId("liability-detail-direction")).toHaveText(direction, { timeout: 3_000 });
  }

  // The paying team's own payments with the counterparty: Pembayaran ▸ My Payment, filtered by it (#458 — the team page
  // lists no payment any more; shared/payments_page.ts).
  async function openMine(p: Page, counterparty: string) {
    return openPayments(p, "mine", counterparty);
  }

  // The team's balance with ONE counterparty, by the server — positive: they owe the team; negative: the team owes.
  // `+ 0` because a magnitude of nothing comes back as -0.
  async function balanceWith(p: Page, teamId: string, counterpartyId: string) {
    const res = await api(p, "liability.v1.LiabilityService/LiabilityPositionList", {
      teamId,
      filter: { counterpartyId },
      page: { page: 1, limit: 50 },
    });
    const items = (res.items ?? []) as { position?: { mapData: Record<string, { balance?: string | number }> } }[];
    const map = items.find((it) => it.position)?.position?.mapData;

    return Number(map?.[counterpartyId]?.balance ?? 0) + 0;
  }

  // One payment's status, as the paying team lists it.
  async function paymentStatus(p: Page, teamId: string, counterpartyId: string, id: string) {
    const res = await api(p, "liability.v1.LiabilityPaymentService/LiabilityPaymentList", {
      teamId,
      filter: { counterpartyId },
      page: { page: 1, limit: 50 },
    });
    const items = (res.items ?? []) as { payment?: { mapData: Record<string, { id?: string; status?: string }> } }[];
    const map = items.find((it) => it.payment)?.payment?.mapData;

    return String(Object.values(map ?? {}).find((x) => String(x.id) === id)?.status ?? "");
  }

  // The account's balance as its team reads it — proto3 JSON leaves a zero out.
  async function accountBalance(p: Page, teamId: string, accountId: string) {
    const res = await api(p, "financial_account.v1.FinancialAccountService/FinancialAccountOverview", {
      teamId,
      filter: { accountIds: [accountId] },
      metricRequest: ["FINANCIAL_ACCOUNT_METRIC_DATA_TYPE_BALANCE"],
    });

    return Number(res.items?.[0]?.balance?.mapData?.[accountId]?.balance ?? 0);
  }

  // The account's own page: its rows, once the page has drawn.
  async function accountRows(p: Page, accountId: string) {
    await p.goto(`/financial-accounts/${accountId}`);
    await expect(p.getByTestId("financial-account-page")).toBeVisible();

    return p.getByTestId("account-log-table").locator('[data-testid^="account-log-row-"]');
  }

  // The payer's proof, uploaded and shared with the creditor (a-payment-must-carry-proof).
  async function uploadProof(p: Page, ownerTeam: string, shareWith: string) {
    const requested = await api(p, "document.v1.DocumentService/RequestUpload", {
      teamId: ownerTeam,
      filename: "transfer.png",
      contentType: "image/png",
      sizeBytes: "70",
      resourceType: "DOCUMENT_RESOURCE_TYPE_PAYMENT_PROOF",
    });
    const put = await p.evaluate(
      async ([url, method, headers, png]) => {
        const bytes = Uint8Array.from(atob(png as string), (ch) => ch.charCodeAt(0));
        const res = await fetch(url as string, { method: method as string, headers: headers as Record<string, string>, body: bytes });

        return res.status;
      },
      [requested.uploadUrl, requested.method, requested.headers ?? {}, PNG] as const,
    );
    expect(put).toBeLessThan(300);
    const confirmed = await api(p, "document.v1.DocumentService/ConfirmUpload", { uploadToken: requested.uploadToken });
    await api(p, "document.v1.DocumentService/ShareDocument", {
      teamId: ownerTeam,
      documentId: confirmed.document.id,
      withTeamId: shareWith,
    });

    return String(confirmed.document.id);
  }

  // *Liability Payment Accepted* as the broker pushes it to the financial accounts — the money leaving the payer's
  // account and landing in the creditor's. Its event id is liability's own, so a second delivery posts nothing.
  function pushPaymentAccepted(payment: Record<string, string>) {
    const event = {
      eventId: `liability-payment-accepted:${payment.id}`,
      occurredAt: new Date(Number(payment.confirmedAtUnix) * 1000).toISOString(),
      aggregateId: `liability-payment:${payment.id}`,
      liabilityPaymentAccepted: {
        paymentId: payment.id,
        payerTeamId: payment.payerTeamId,
        creditorTeamId: payment.creditorTeamId,
        amount: payment.amount,
        fromAccountId: payment.fromAccountId,
        toAccountId: payment.toAccountId,
        actorId: payment.confirmedBy,
      },
    };

    return {
      message: {
        data: Buffer.from(JSON.stringify(event)).toString("base64"),
        attributes: { event_type: "warehouse.events.v1.LiabilityPaymentAccepted" },
        messageId: `${event.eventId}-${Date.now()}`,
      },
      subscription: "projects/warehouse-dev/subscriptions/financial-account-team-payment",
    };
  }

  test(`${OWNER.given} cancel order (${CASES.pending.cond})`, async ({ page, browser }) => {
    const c = CASES.pending;
    const code = sku(c);
    const productId = ground.products[at(c)]!;
    const shop = ground.shops[at(c)]!;
    const orderId = ground.orders[at(c)]!;

    // The GIVEN, read where a then says it moves — as the owner, then the warehouse on a page of its own, and the
    // seller's ledger.
    await signIn(page, username(OWNER.key), ground.team);
    await page.goto(`/orders/${orderId}`);
    await expect(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "pending");
    await expect(async () => {
      await expect(await readyAt(page, WH_CODE, code)).toHaveText(String(STOCK - QTY), { timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await expect(async () => {
      await expect(await soldOf(page, orderId)).toHaveText("Rp 100.000", { timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await expect(async () => {
      await expect(await supplierSales(page, code)).toHaveText(/^1\s*Rp\s?100\.000$/, { timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await expect(async () => {
      await expect(await entriesOf(page, ground.warehouse, orderId)).toHaveCount(1, { timeout: 3_000 });
    }).toPass({ timeout: 30_000 });
    const wh = await browser.newPage();
    await signIn(wh, WH_USER, ground.warehouse);
    await expect(await onRack(wh, productId)).toHaveText(String(STOCK - QTY));

    // WHEN — through the seller's own order page, as the owner.
    await cancel(page, orderId);

    // THEN — as the seller, on the order it just cancelled.
    await test.step("then: status changed from pending to cancelled", async () => {
      await expect.soft(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "cancel");
      await expectCancelled(page, orderId);
    });

    await test.step("then: cancel recorded in order timeline", async () => {
      const rows = page.getByTestId("section-timeline").getByTestId("order-timeline-cancel");
      await expect.soft(rows).toHaveCount(1);
      await expect.soft(rows).toContainText(displayName(OWNER.given));
    });

    await test.step("then: ready stock of 1 product increases at 1 warehouse", async () => {
      await expect
        .soft(async () => {
          await expect(await readyAt(page, WH_CODE, code)).toHaveText(String(STOCK), { timeout: 2_000 });
        })
        .toPass({ timeout: 45_000 });
    });

    await test.step("then: recorded in product history", async () => {
      await page.goto(`/products/${productId}`);
      await page.getByTestId("pd-tab-history").click();
      const rows = page.getByTestId("pd-panel-history").locator('[data-testid^="pd-history-row-"]');
      // The order's −1 stays, and the cancel's +1 stands beside it (a row's cells run together in its text).
      await expect.soft(rows.locator("td").filter({ hasText: new RegExp(`^\\s*[−-]${QTY}\\s*$`) })).toHaveCount(1);
      await expect.soft(rows.locator("td").filter({ hasText: new RegExp(`^\\s*\\+${QTY}\\s*$`) })).toHaveCount(1);
    });

    await test.step("then: sale cancelled in order settlement", async () => {
      await expect
        .soft(async () => {
          await page.goto(`/orders/${orderId}`);
          const panel = page.getByTestId("order-ledger-panel");
          await expect(panel).toBeVisible({ timeout: 3_000 });
          const types = panel.locator('[data-testid^="ledger-type-"]');
          // The sale's row stays and its cancel stands beside it — the log keeps both (a-cancel-is-an-opposite-row).
          await expect(types.filter({ hasText: /^\s*Estimate\s*$/ })).toHaveCount(1, { timeout: 2_000 });
          await expect(types.filter({ hasText: "Estimate cancelled" })).toHaveCount(1, { timeout: 2_000 });
          // And the live sale no longer reads Rp 100.000 (cancel-zeroes-the-live-sale).
          await expect(panel.getByText("Rp 100.000", { exact: true })).toHaveCount(0, { timeout: 2_000 });
        })
        .toPass({ timeout: 30_000 });
    });

    await test.step("then: cancel recorded in analytic metric", async () => {
      await expect
        .soft(async () => {
          await page.goto(`/analytic?g=shop&m=metrics/orders/cancelled&r=7d&shop=${shop}`);
          await expect(page.getByTestId(`analytic-cell-${shop}-cancel_count`)).toHaveText("1", { timeout: 3_000 });
        })
        .toPass({ timeout: 30_000 });
    });

    await test.step("then: cancel recorded at 1 supplier", async () => {
      await expect
        .soft(async () => {
          await expect(await supplierSales(page, code)).toHaveText(/^0$/, { timeout: 2_000 });
        })
        .toPass({ timeout: 30_000 });
    });

    await test.step("then: warehouse fee reversed in liability", async () => {
      await expectReversed(page, ground.warehouse, orderId, "Order fee", "Rp 1.000");
    });

    // THEN — as the warehouse the order was to ship from (warehouse:staff).
    await test.step("then: stock on 1 rack increases", async () => {
      await expect
        .soft(async () => {
          await expect(await onRack(wh, productId)).toHaveText(String(STOCK), { timeout: 2_000 });
        })
        .toPass({ timeout: 45_000 });
    });

    await test.step("then: warehouse sees order cancelled", async () => {
      await wh.goto(`/warehouse-orders?q=${ref(c)}`);
      await wh.getByTestId("pick-tab-all").click();
      await expect(wh.getByTestId("pick-tab-all")).toHaveAttribute("aria-selected", "true");
      const row = wh.getByTestId(`pick-queue-row-${orderId}`);
      await expect.soft(row).toBeVisible();
      await expect.soft(row).toContainText("Cancelled");
      await wh.getByTestId("pick-tab-toConfirm").click();
      await expect(wh.getByTestId("pick-tab-toConfirm")).toHaveAttribute("aria-selected", "true");
      await expect.soft(row).toHaveCount(0);
    });
    await wh.close();
  });

  test(`${OWNER.given} cancel order (${CASES.paid.cond})`, async ({ page, browser }) => {
    const c = CASES.paid;
    const orderId = ground.orders[at(c)]!;
    const paid = ground.paid[at(c)]!;
    const paymentRow = new RegExp(`Team payment #${paid.payment}(?!\\d)`);

    // The GIVEN — the fee was owed, paid and accepted: the pair with W·r is square, the payment Accepted, and the
    // account it was paid from (Account 1) down by the fee. The selling team's side as the owner; W·r's on a page of
    // its own.
    await signIn(page, username(OWNER.key), ground.team);
    await pairReads(page, paid.creditor, "Rp 0", "Square");
    const mine = await openMine(page, paid.creditor);
    await expect(mine.getByTestId(`liability-payments-status-${paid.payment}`)).toHaveText("Accepted");
    const balance = await accountBalance(page, ground.team, paid.account);
    expect(balance).toBe(PAID_OPENING - FEE);
    const rows = await accountRows(page, paid.account);
    await expect(rows.filter({ hasText: paymentRow })).toHaveCount(1);
    const rowCount = await rows.count();
    const creditor = await browser.newPage();
    await signIn(creditor, paid.user, paid.creditor);

    // WHEN — through the seller's own order page, as the owner.
    await page.goto(`/orders/${orderId}`);
    await expect(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "pending");
    await cancel(page, orderId);
    await expect(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "cancel", { timeout: 15_000 });

    await test.step("then: warehouse fee reversed in liability", async () => {
      await expectReversed(page, paid.creditor, orderId, "Order fee", "Rp 1.000");
    });

    await test.step("then: warehouse owes the selling team the fee", async () => {
      // The selling team's side turns: W·r owes it the fee now…
      await expect.soft(async () => pairReads(page, paid.creditor, "Rp 1.000", "They owe you")).toPass({ timeout: 30_000 });
      expect.soft(await balanceWith(page, ground.team, paid.creditor)).toBe(FEE);
      // …and W·r reads the same debt, its own way round.
      await expect.soft(async () => pairReads(creditor, ground.team, "Rp 1.000", "You owe them")).toPass({ timeout: 15_000 });
    });

    await test.step("then: payment stays accepted, money not returned to the account", async () => {
      const after = await openMine(page, paid.creditor);
      await expect.soft(after.getByTestId(`liability-payments-status-${paid.payment}`)).toHaveText("Accepted");
      expect.soft(await paymentStatus(page, ground.team, paid.creditor, paid.payment)).toBe("LIABILITY_PAYMENT_STATUS_CONFIRMED");
      // The account the fee was paid from keeps what it had — read three times over 4 s, after the reversal landed…
      for (let i = 0; i < 3; i++) {
        if (i > 0) await page.waitForTimeout(2_000);
        expect.soft(await accountBalance(page, ground.team, paid.account)).toBe(balance);
      }
      // …and nothing was posted back to it: the payment's row, and no row more.
      const rowsAfter = await accountRows(page, paid.account);
      await expect.soft(rowsAfter.filter({ hasText: paymentRow })).toHaveCount(1);
      await expect.soft(rowsAfter).toHaveCount(rowCount);
    });
    await creditor.close();
  });

  test(`${OWNER.given} cancel order (${CASES.paidCross.cond})`, async ({ page, browser }) => {
    const c = CASES.paidCross;
    const orderId = ground.orders[at(c)]!;
    const paid = ground.paid[at(c)]!;

    // The GIVEN — the product fee was owed to X·r, paid and accepted: the pair with X·r is square, the order's fee entry
    // on its ledger. The selling team's side as the owner; X·r's on a page of its own.
    await signIn(page, username(OWNER.key), ground.team);
    await pairReads(page, paid.creditor, "Rp 0", "Square");
    await expect(await entriesOf(page, paid.creditor, orderId)).toHaveCount(1);
    const crossPage = await browser.newPage();
    await signIn(crossPage, paid.user, paid.creditor);

    // WHEN — through the seller's own order page, as the owner.
    await page.goto(`/orders/${orderId}`);
    await expect(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "pending");
    await cancel(page, orderId);
    await expect(page.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "cancel", { timeout: 15_000 });

    await test.step("then: product fee reversed in liability", async () => {
      await expectReversed(page, paid.creditor, orderId, "Product fee", "Rp 12.000");
    });

    await test.step("then: cross team owes the selling team the fee", async () => {
      // The selling team's side turns: X·r owes it the fee now…
      await expect.soft(async () => pairReads(page, paid.creditor, "Rp 12.000", "They owe you")).toPass({ timeout: 30_000 });
      expect.soft(await balanceWith(page, ground.team, paid.creditor)).toBe(CROSS_FEE);
      // …and X·r reads the same debt, its own way round.
      await expect.soft(async () => pairReads(crossPage, ground.team, "Rp 12.000", "You owe them")).toPass({ timeout: 15_000 });
    });
    await crossPage.close();
  });
});

// ── regression: an order's settlement closes whichever of its two events arrives first (#548) ───────────────────────
//
// ordering-is-each-services-job (docs/technical/event_architecture/context_decision.md): selling publishes Order Placed
// and Order Cancelled on two topics with no ordering key, so a cancel can reach a consumer before the placement it
// cancels, and every consumer's result must not depend on that order. Settlement's cancel takes its amount from the
// LIVE sale (CancelSale, changeFromLiveSale): a cancel arriving first finds none, is ACKed as nothing to cancel
// (settlement_v1/order_sale.go cancelSale), and the late placement then opens (openSale) a sale nothing ever closes — a
// cancelled order left with its Estimasi live. Seen while testing (#548): order_selling_wants_to_edit_shop's seed
// cancelled an order right after placing it and, under the e2e PC's load, three times its cancel row never came.
// Fixed by #549: settlement KEEPS every cancel (order_settlement_cancels) before it reads the live sale, and a placement
// reads that after posting its rows — a late placement opens its sale and closes it at once, with exactly the rows of a
// cancel in order (settlement_v1/order_sale.go cancelSale → keepCancel, openSale → closeIfCancelled).
// The events are pushed straight to settlement's push routes, as the broker would (the liability specs push theirs the
// same way), for an order id selling never issued — no real delivery races the test, so the arrival order is the
// test's own. In order first, the CONTROL (the pushes are well-formed and close the sale); then the cancel first, which
// must end with the same rows, and stay so when the broker redelivers both.
test.describe("regression: an order's settlement closes whichever of its placement and cancel arrives first (#548)", () => {
  const SALE = 120_000;
  const g = { team: "", shop: "" };

  test.beforeAll(async ({ browser }) => {
    const page = await browser.newPage();
    await login(page, ROOT_USERNAME, ROOT_PASSWORD);
    g.team = String(
      (
        await api(page, "team.v1.TeamService/TeamCreate", {
          name: `E2E Okc Arrival ${SUFFIX}`,
          teamCode: `OKA${SUFFIX}`,
          type: "TEAM_TYPE_SELLING",
          ownerUserId: ROOT_USER_ID,
        })
      ).team.id,
    );
    g.shop = String(
      (
        await api(page, "selling.v1.ShopService/ShopCreate", {
          teamId: g.team,
          name: `E2E Okc Arrival ${SUFFIX}`,
          shopCode: `OKA${SUFFIX}`,
          marketplace: "MARKETPLACE_SHOPEE",
        })
      ).shop.id,
    );
    await page.close();
  });

  // An order id selling never issued — this run's and the case's own (a real order's id is a small sequence number).
  const orderIdOf = (n: number) => `9${SUFFIX}${n}`;

  // One of the order's events, delivered to settlement's own push route as the broker pushes it.
  async function deliver(page: Page, kind: "placed" | "cancelled", orderId: string) {
    const order = { teamId: g.team, orderId, shopId: g.shop, actorId: ROOT_USER_ID, idempotencyKey: `e2e-oka-${orderId}` };
    const event = {
      eventId: `order-${kind}:${orderId}`,
      occurredAt: new Date().toISOString(),
      aggregateId: `order:${orderId}`,
      ...(kind === "placed" ? { orderPlaced: { ...order, platformTotal: SALE } } : { orderCancelled: order }),
    };
    const subscription = `settlement-order-${kind}`;
    const res = await page.request.post(`${API_URL}/event/${subscription}/push`, {
      data: {
        message: {
          data: Buffer.from(JSON.stringify(event)).toString("base64"),
          attributes: { event_type: `warehouse.events.v1.Order${kind === "placed" ? "Placed" : "Cancelled"}` },
          messageId: `${event.eventId}-${Date.now()}`,
        },
        subscription: `projects/warehouse-e2e/subscriptions/${subscription}`,
      },
    });
    expect(res.status(), `${subscription} for order ${orderId}: ${await res.text()}`).toBe(200);
  }

  // The order's settlement account as the server holds it: its live sale, and its sale and cancel rows.
  async function accountOf(page: Page, orderId: string) {
    const d = await api(page, "settlement.v1.SettlementService/OrderSettlementDetail", { teamId: g.team, orderId });
    const rows = (d.entries ?? []) as { settlementType?: string }[];
    const n = (type: string) => rows.filter((e) => e.settlementType === `SETTLEMENT_TYPE_${type}`).length;

    return {
      live: Number(d.settlement?.initialTotal ?? 0),
      read: `live sale ${Math.abs(Number(d.settlement?.initialTotal ?? 0))} · sale rows ${n("INITIAL_TOTAL")} · cancel rows ${n("INITIAL_TOTAL_CANCEL")}`,
    };
  }

  test("placed, then cancelled — the sale is closed (the control)", async ({ page }) => {
    await login(page, ROOT_USERNAME, ROOT_PASSWORD);
    const orderId = orderIdOf(1);

    await deliver(page, "placed", orderId);
    expect((await accountOf(page, orderId)).read, "the placement opened the sale").toBe(`live sale ${SALE} · sale rows 1 · cancel rows 0`);
    await deliver(page, "cancelled", orderId);
    expect((await accountOf(page, orderId)).read).toBe("live sale 0 · sale rows 1 · cancel rows 1");
  });

  test("cancelled, then placed — the sale is closed all the same", async ({ page }) => {
    await login(page, ROOT_USERNAME, ROOT_PASSWORD);
    const orderId = orderIdOf(2);

    await deliver(page, "cancelled", orderId);
    await deliver(page, "placed", orderId);
    const account = await accountOf(page, orderId);
    expect(account.live, `the cancelled order's sale is not left live — ${account.read}`).toBe(0);
    // The same rows a cancel in order leaves (the control above): the sale, and one cancel closing it.
    expect(account.read).toBe("live sale 0 · sale rows 1 · cancel rows 1");

    // At least once: the broker may deliver either event again, and a redelivery writes nothing.
    await deliver(page, "placed", orderId);
    await deliver(page, "cancelled", orderId);
    expect((await accountOf(page, orderId)).read, "redelivered, both").toBe("live sale 0 · sale rows 1 · cancel rows 1");
  });
});

// ── regression: an order's fees are reversed whichever of its placement and cancel arrives first (#549) ───────────────
//
// The same ordering-is-each-services-job case on liability's side (Team Balance). An order's placement charges the
// selling team the warehouse's fee (to the fulfilling warehouse) and a product fee (to the team owning the goods); its
// cancel reverses what it finds charged (liability_v1/order_fees.go ReverseOrder). Before #549 a cancel arriving first
// found nothing, was ACKed, and the late placement charged both fees for good — a cancelled order left owing. #549
// keeps every cancel (liability_order_cancels) before it reads, and the placement reverses its own fees when it finds
// one (ChargeOrder → reverseIfCancelled), named by the canceller.
// Pushed straight to liability's own routes (liability-order-placed / -cancelled), as the settlement pair above, for an
// order id selling never issued; a selling team, its warehouse and the goods' owner of this describe's own, so each
// pair's balance is these orders' alone. In order first — the CONTROL — then the cancel first: both must end with each
// fee charged once and reversed once, every pair square, and stay so when the broker redelivers both.
test.describe("regression: an order's fees are reversed whichever of its placement and cancel arrives first (#549)", () => {
  const WAREHOUSE_FEE = 4_500;
  const GOODS = 60_000;
  const g = { seller: "", warehouse: "", owner: "" };

  test.beforeAll(async ({ browser }) => {
    const page = await browser.newPage();
    await login(page, ROOT_USERNAME, ROOT_PASSWORD);
    const team = async (name: string, code: string, type: string) =>
      String((await api(page, "team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);
    g.seller = await team(`E2E Okf Seller ${SUFFIX}`, `OKFS${SUFFIX}`, "TEAM_TYPE_SELLING");
    g.warehouse = await team(`E2E Okf Warehouse ${SUFFIX}`, `OKFW${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
    g.owner = await team(`E2E Okf Goods Owner ${SUFFIX}`, `OKFO${SUFFIX}`, "TEAM_TYPE_SELLING");
    await page.close();
  });

  // An order id selling never issued — this run's and the case's own (settlement's pair above uses 9…).
  const orderIdOf = (n: number) => `8${SUFFIX}${n}`;

  // One of the order's events, delivered to liability's own push route as the broker pushes it.
  async function deliver(page: Page, kind: "placed" | "cancelled", orderId: string) {
    const order = { teamId: g.seller, orderId, actorId: ROOT_USER_ID };
    const event = {
      eventId: `order-${kind}:${orderId}`,
      occurredAt: new Date().toISOString(),
      aggregateId: `order:${orderId}`,
      ...(kind === "placed"
        ? {
            orderPlaced: {
              ...order,
              warehouseId: g.warehouse,
              warehouseFee: WAREHOUSE_FEE,
              lines: [{ owningTeamId: g.owner, quantity: 2, total: GOODS }],
            },
          }
        : { orderCancelled: order }),
    };
    const subscription = `liability-order-${kind}`;
    const res = await page.request.post(`${API_URL}/event/${subscription}/push`, {
      data: {
        message: {
          data: Buffer.from(JSON.stringify(event)).toString("base64"),
          attributes: { event_type: `warehouse.events.v1.Order${kind === "placed" ? "Placed" : "Cancelled"}` },
          messageId: `${event.eventId}-${Date.now()}`,
        },
        subscription: `projects/warehouse-e2e/subscriptions/${subscription}`,
      },
    });
    expect(res.status(), `${subscription} for order ${orderId}: ${await res.text()}`).toBe(200);
  }

  type Log = { amount?: number | string; sourceType?: string; sourceId?: string; reversal?: boolean };

  // The selling team's side of one pair, as the server holds it: the pair's balance, and this order's legs on it.
  async function pairOf(page: Page, counterpartyId: string, sourceType: string, orderId: string) {
    const res = await api(page, "liability.v1.LiabilityService/LiabilityLogList", {
      teamId: g.seller,
      filter: { counterpartyId },
      dataRequest: ["LIABILITY_LOG_LIST_DATA_TYPE_LOG"],
      page: { page: 1, limit: 50 },
    });
    const byId: Record<string, Log> = Object.assign({}, ...(res.items ?? []).map((it: { log?: { mapData?: object } }) => it.log?.mapData ?? {}));
    const legs = ((res.ids ?? []) as unknown[])
      .map((id) => byId[String(id)])
      .filter((l): l is Log => !!l && l.sourceType === sourceType && String(l.sourceId) === orderId);
    const n = (reversal: boolean) => legs.filter((l) => !!l.reversal === reversal);

    return `balance ${Number(res.balance ?? 0)} · charged ${n(false).map((l) => Number(l.amount)).join(",") || "none"} · reversed ${
      n(true).map((l) => Number(l.amount)).join(",") || "none"
    }`;
  }

  // Both pairs the order touches, read whole: what a cancelled order leaves — each fee charged once, reversed once, square.
  async function feesOf(page: Page, orderId: string) {
    return [
      `warehouse fee: ${await pairOf(page, g.warehouse, "LIABILITY_SOURCE_TYPE_ORDER_FEE", orderId)}`,
      `product fee: ${await pairOf(page, g.owner, "LIABILITY_SOURCE_TYPE_PRODUCT_FEE", orderId)}`,
    ];
  }
  const SQUARE = [
    `warehouse fee: balance 0 · charged -${WAREHOUSE_FEE} · reversed ${WAREHOUSE_FEE}`,
    `product fee: balance 0 · charged -${GOODS} · reversed ${GOODS}`,
  ];

  test("placed, then cancelled — the fees are reversed (the control)", async ({ page }) => {
    await login(page, ROOT_USERNAME, ROOT_PASSWORD);
    const orderId = orderIdOf(1);

    await deliver(page, "placed", orderId);
    expect(await feesOf(page, orderId), "the placement charged both fees").toEqual([
      `warehouse fee: balance -${WAREHOUSE_FEE} · charged -${WAREHOUSE_FEE} · reversed none`,
      `product fee: balance -${GOODS} · charged -${GOODS} · reversed none`,
    ]);
    await deliver(page, "cancelled", orderId);
    expect(await feesOf(page, orderId)).toEqual(SQUARE);
  });

  test("cancelled, then placed — the fees are reversed all the same", async ({ page }) => {
    await login(page, ROOT_USERNAME, ROOT_PASSWORD);
    const orderId = orderIdOf(2);

    await deliver(page, "cancelled", orderId);
    await deliver(page, "placed", orderId);
    expect(await feesOf(page, orderId), "the cancelled order is not left owing").toEqual(SQUARE);

    // At least once: either event again writes nothing.
    await deliver(page, "placed", orderId);
    await deliver(page, "cancelled", orderId);
    expect(await feesOf(page, orderId), "redelivered, both").toEqual(SQUARE);
  });
});
