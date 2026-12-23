import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { addMetric, asRoot, rupiah, signInAs, today } from "../shared/metric_ground";

// ── add analytic metric, Restock at the accept — the e2e check behind docs/acceptances/analytic/inventory_metric.md given 1 ──
//
// add analytic metric's e2e check for Restock on Analytic › Inventory, run as ONE role — selling:owner (the owner's
// decision e2e-tests-one-role: who may read what is proven by the Go tests). An acceptance has no test file of its own
// (docs/acceptances/guide.md): one test.describe per given + when (named as the given, its case in parentheses VERBATIM)
// and one test.step("then: …") per then, stored verbatim (acceptance_mark.py matches the literal text).
//
// Given 1 (e2e), as selling:owner: restock accepted today · 8 good · 1 broken · 1 missing · Product 1 Rp 10.000 a unit
//   → accepted 8 with its value · broken 1 · missing 1.
// Product 1 = the E2E "Sabun Stok 1 …" product at Rp 10.000 a unit; Selling 1 = the E2E "Stock Counts Seller" team;
// Warehouse 1 = the E2E "Stock Counts WH" team.
//
// Removed — each proven by a cheaper test:
// - given 1's selling:admin and selling:cs tests (role reach is the Go tests').
// - given 2 (frontend, warehouse:owner · value column not shown) → frontend/src/pages/analytic/stories/
//   InventoryMetric.stories.tsx › AWarehouseSeesNoValueColumn. Its step `regression: the warehouse reads the units it
//   took in — 8 good, 1 broken, 1 missing` is pinned by backend/services/inventory_service/inventory_v1/
//   restock_metric_data_test.go › TestRestockMetric_TheWarehouseReadsUnitsOnlyAndAStrangerNothing and the e2e
//   inventory_metric_wants_to_see_restock_transfer_and_ready_stock.spec.ts (Wati, a warehouse member: units only).
// - givens 3–8 (unittest: transfer, returned stock, ready stock, opname lost, adjusted lost, lost yesterday/found today)
//   → backend/services/inventory_service/inventory_v1/inventory_metric_acceptance_test.go ›
//   TestInventoryMetricAcceptance_3_TransferOutCreatedInAccepted, _4_ReturnBackAndBroken, _5_ReadyWithTheirValue,
//   _6_AnOpnameLoss, _7_AnAdjustedLoss, _8_AFoundLeavesYesterdaysLoss.
//
// Business rule (docs/business/analytic/rpc_provide_decision.md):
// - the-inventory-metrics-prototype-is-accepted — Restock: what the warehouse ACCEPTED onto its racks and what its door
//   found broken or missing, on the accept day; the value accepted is the accepted units at the restock's price.
//
// GROUND (beforeAll, as root, through the API from the test runner): a selling team S (Selling 1) with its owner and an
// operational account; a warehouse W (Warehouse 1) with a rack. Product 1 is S's, restocked into W at Rp 10.000 a unit
// and accepted today: 10 ordered — the door finds 9 in the box, 1 of them broken: 8 good on the rack, 1 broken,
// 1 missing. Nothing is written after the seed.
//
// THE WHEN, as the person does it: Analytic over the last 7 days, filtered to Product 1
// (`?g=daily&r=7d&product=<id>`), Add Metric › Inventory › Restock, Done. The thens read today's row. The figures are
// written in the accept's own transaction, but a read is still re-loaded until it lands.
//
// Given 21 (e2e), as selling:owner: restock of 10 Product 1 created today · restock of 5 Product 1 created today,
//   cancelled today → created count 15 · created transaction 2 · cancel count 5 · cancel transaction 1.
// Reworded on the owner's A (2026-12-23, the tester's #521 report) from a restock of 5 made YESTERDAY: a run cannot make
// one — a restock's created lands on its stock transaction's Jakarta day (inventory_ledgers.TxNow — time.Now() in a
// server; only Go's WithNow moves it) and no RPC back-dates it. The yesterday case stays Go's:
// inventory_metric_acceptance_test.go › TestInventoryMetricAcceptance_16_ACancelOnItsOwnDay (Monday's created count
// still 10 after the cancel). Given 21 runs in a team of its own (Selling 21) and reads today's row through the test ids
// #521 names (`analytic-cell-<day>-ordered_count|created_transaction_count|cancel_count|cancel_transaction_count`); the
// amounts (created Rp 150.000, cancel Rp 50.000) stay a `regression:` step beside the thens.
//
// Business rule for given 21 (rpc_provide_decision.md the-restock-metric-is-the-owners-fourteen-fields): created on the
// day it is raised, never lowered by a cancel; cancel count, amount and transaction on the cancel's day.
//
// Given 32 (e2e), as selling:owner: an order with 3 Product 1 marked return today → created count 3 · created
// transaction 1, on Return Stock (`metrics/inventory/return`, #522). Its own selling team (Selling 32) with a Shopee shop,
// W as its shipping AND return warehouse; Product 1 restocked into W at Rp 10.000 a unit, an order of 3 placed by root
// and walked processed → packed → shipping (W) → shipped → return (the seller). Inventory learns the mark from selling's
// OrderStatusChanged (an event), so today's row is re-read until it lands. The cells are #522's
// (`analytic-cell-<day>-created_count|created_transaction_count` — the column shows under its raw field name until #523
// names it); the created amount (Rp 30.000, the units at the batch price the order took) is a `regression:` step.
//
// Business rule for given 32 (rpc_provide_decision.md return-stock-is-the-owners-fourteen-fields): created on the day
// the order is marked return — its units at the batch price the order took, +1 transaction, never lowered later.
//
// Given 42 (e2e), as selling:owner: group warehouse · Warehouse Transfer (`metrics/inventory/transfer`, #524/#525) · a
// transfer of 5 Product 1 from Warehouse 1 to Warehouse 2, created today → Warehouse 1 row: transfer out created count
// 5 · Warehouse 2 row: transfer in created count 5. Its own selling team (Selling 42) restocks 5 of its Product 1 into
// W (Warehouse 1, given 1's) at Rp 10.000 a unit, accepted onto W's rack, then opens the transfer to a warehouse of its
// own (Warehouse 2) — created only: never processed, shipped or accepted. The cells are #525's note's
// (`analytic-cell-<Warehouse 1 id>-sent_count`, `analytic-cell-<Warehouse 2 id>-in_created_count` — sent_* is the proto
// name of out created); the amounts and transactions on both sides, nothing accepted yet, and the sixteen column
// headings in the owner's order with no in transit (given 43's order, read off the real server's descriptor — the
// then itself is the frontend story's) are `regression:` steps.
//
// Business rule for given 42 (rpc_provide_decision.md warehouse-transfer-is-the-owners-sixteen-fields): out under the
// sender and in under the receiver, each created on the day the transfer is opened, at its units' value, +1 transaction.

const DIGITS = Date.now().toString().slice(-6);
const SUFFIX = `${DIGITS}s`;
const PASSWORD = "e2e-stock-counts-pass-1";
const PER_UNIT = 10_000;

const RESTOCK = "metrics/inventory/restock";
const RETURN = "metrics/inventory/return";
const TRANSFER = "metrics/inventory/transfer";
// Warehouse Transfer's sixteen fields in the owner's order (warehouse-transfer-is-the-owners-sixteen-fields) — proto
// names: sent_* = transfer out created, received_* = transfer in accepted.
const TRANSFER_FIELDS = [
  "sent_count",
  "sent_value",
  "sent_transaction_count",
  "in_created_count",
  "in_created_value",
  "in_created_transaction_count",
  "out_accepted_count",
  "out_accepted_value",
  "out_accepted_transaction_count",
  "received_count",
  "received_value",
  "received_transaction_count",
  "missing_count",
  "missing_value",
  "broken_count",
  "broken_value",
];

const OWNER = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "sown" } as const;
// Given 21's seller's owner (Selling 21, a team of its own).
const OWNER21 = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "cown" } as const;
// Given 32's seller's owner (Selling 32, a team of its own).
const OWNER32 = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "rown" } as const;
// Given 42's seller's owner (Selling 42, a team of its own).
const OWNER42 = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "town" } as const;

// The given's case, VERBATIM (· is U+00B7), and its thens.
const G1 = {
  case: "group: daily · add type: restock · restock accepted today · 8 good · 1 broken · 1 missing · Product 1 Rp 10.000 a unit",
  accepted: "then: accepted 8 with its value",
  broken: "then: broken 1",
  missing: "then: missing 1",
};
const G21 = {
  case: "group: daily · add type: restock · restock of 10 Product 1 created today · restock of 5 Product 1 created today, cancelled today",
  createdCount: "then: created count 15",
  createdTransaction: "then: created transaction 2",
  cancelCount: "then: cancel count 5",
  cancelTransaction: "then: cancel transaction 1",
};
const G32 = {
  case: "group: daily · add type: return stock · an order with 3 Product 1 marked return today",
  createdCount: "then: created count 3",
  createdTransaction: "then: created transaction 1",
};
const G42 = {
  case: "group: warehouse · add type: warehouse transfer · a transfer of 5 Product 1 from Warehouse 1 to Warehouse 2 · created today",
  outCreated: "then: Warehouse 1 row: transfer out created count 5",
  inCreated: "then: Warehouse 2 row: transfer in created count 5",
};

const username = (key: string) => `e2eim${key}${SUFFIX}`;

const ground = {
  team: "", // S — Selling 1
  warehouse: "", // W — Warehouse 1
  rack: "", // W's rack
  account: "",
  category: "",
  product: { id: "", code: "", name: "" }, // Product 1
};

// Given 21's ground — its own selling team; the warehouse W and the category are given 1's.
const ground21 = {
  team: "", // Selling 21
  account: "",
  product: { id: "", code: "", name: "" }, // its Product 1
};

// Given 32's ground — its own selling team and shop; W ships its order and takes its returns.
const ground32 = {
  team: "", // Selling 32
  shop: "", // Shop 1
  product: { id: "", code: "", name: "" }, // its Product 1
  order: "",
};

// Given 42's ground — its own selling team and Warehouse 2; Warehouse 1 is W (given 1's).
const ground42 = {
  team: "", // Selling 42
  warehouse2: "", // Warehouse 2
  product: { id: "", code: "", name: "" }, // its Product 1
};

async function seed() {
  const team = async (name: string, teamCode: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
  ground.team = await team(`E2E Stock Counts Seller ${SUFFIX}`, `IMS${DIGITS}`, "TEAM_TYPE_SELLING");
  ground.warehouse = await team(`E2E Stock Counts WH ${SUFFIX}`, `IMW${DIGITS}`, "TEAM_TYPE_WAREHOUSE");
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.team,
    username: username(OWNER.key),
    password: PASSWORD,
    name: `Stock Counts ${OWNER.key} ${SUFFIX}`,
    role: OWNER.role,
  });
  ground.rack = String((await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `im-${DIGITS}` })).rack.id);
  ground.category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E Stock Counts ${SUFFIX}` })).category.id);
  ground.account = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground.team,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E stock counts ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-IM-${SUFFIX}`,
        openingBalance: 10_000_000,
        openingOn: today(),
      })
    ).account.id,
  );

  // GIVEN 1 — Product 1: 10 ordered at Rp 10.000 a unit; the door finds 9 in the box, 1 of them broken: 8 good on the rack.
  const name = `Sabun Stok 1 ${SUFFIX}`;
  const made = (
    await asRoot("product.v1.ProductService/ProductCreate", {
      teamId: ground.team,
      productCodePart: `IM1${DIGITS}`,
      name,
      categoryId: ground.category,
    })
  ).product;
  const p = (ground.product = { id: String(made.id), code: String(made.productCode), name });
  const restock = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground.team,
    warehouseId: ground.warehouse,
    financeAccountId: ground.account,
    items: [{ productId: p.id, productCode: p.code, name: p.name, count: 10, total: 10 * PER_UNIT }],
  });
  await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.warehouse,
    requestId: restock.request.id,
    lines: [
      {
        itemId: restock.request.items[0].id,
        receivedCount: 9,
        brokenCount: 1,
        brokenNote: `sobek ${SUFFIX}`,
        placements: [{ placementId: ground.rack, quantity: 8 }],
      },
    ],
  });
}

// GIVEN 21's ground on TODAY (see the header: a run cannot make a restock yesterday) — Selling 21 raises two restocks of
// its Product 1 into W at Rp 10.000 a unit, 10 and 5, and calls the 5 off (the money not back: it posts nothing).
async function seed21() {
  ground21.team = String(
    (
      await asRoot("team.v1.TeamService/TeamCreate", {
        name: `E2E Stock Counts Canceller ${SUFFIX}`,
        teamCode: `IMC${DIGITS}`,
        type: "TEAM_TYPE_SELLING",
        ownerUserId: ROOT_USER_ID,
      })
    ).team.id,
  );
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground21.team,
    username: username(OWNER21.key),
    password: PASSWORD,
    name: `Stock Counts ${OWNER21.key} ${SUFFIX}`,
    role: OWNER21.role,
  });
  ground21.account = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground21.team,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E stock counts 21 ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-IM21-${SUFFIX}`,
        openingBalance: 10_000_000,
        openingOn: today(),
      })
    ).account.id,
  );
  const name = `Sabun Stok 21 ${SUFFIX}`;
  const made = (
    await asRoot("product.v1.ProductService/ProductCreate", {
      teamId: ground21.team,
      productCodePart: `IMC${DIGITS}`,
      name,
      categoryId: ground.category,
    })
  ).product;
  const p = (ground21.product = { id: String(made.id), code: String(made.productCode), name });
  const raise = async (count: number) =>
    asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: ground21.team,
      warehouseId: ground.warehouse,
      financeAccountId: ground21.account,
      items: [{ productId: p.id, productCode: p.code, name: p.name, count, total: count * PER_UNIT }],
    });
  await raise(10);
  const five = await raise(5);
  await asRoot("inventory.v1.RestockRequestService/RestockRequestCancel", {
    teamId: ground21.team,
    requestId: five.request.id,
    moneyReturned: false,
  });
}

// GIVEN 32's ground on TODAY — Selling 32 restocks 5 of its Product 1 into W at Rp 10.000 a unit (accepted onto W's
// rack), sells 3 of them through its Shopee shop (Shop 1) from W, and the order walks to shipped and is marked return.
// W charges a fee (a-warehouse-with-no-rate-takes-no-orders) and is Selling 32's return warehouse
// (create-refuses-a-team-with-no-return-warehouse). Root places and walks it, as order_wants_to_return.spec.ts does.
async function seed32() {
  ground32.team = String(
    (
      await asRoot("team.v1.TeamService/TeamCreate", {
        name: `E2E Stock Counts Returner ${SUFFIX}`,
        teamCode: `IMR${DIGITS}`,
        type: "TEAM_TYPE_SELLING",
        ownerUserId: ROOT_USER_ID,
      })
    ).team.id,
  );
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground32.team,
    username: username(OWNER32.key),
    password: PASSWORD,
    name: `Stock Counts ${OWNER32.key} ${SUFFIX}`,
    role: OWNER32.role,
  });
  const account = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground32.team,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E stock counts 32 ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-IM32-${SUFFIX}`,
        openingBalance: 10_000_000,
        openingOn: today(),
      })
    ).account.id,
  );
  ground32.shop = String(
    (
      await asRoot("selling.v1.ShopService/ShopCreate", {
        teamId: ground32.team,
        name: `E2E Stock Counts Shop ${SUFFIX}`,
        shopCode: `IMH${DIGITS}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  await asRoot("warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 1, minFee: 0 });
  await asRoot("selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
    teamId: ground32.team,
    warehouseId: ground.warehouse,
  });

  const name = `Sabun Stok 32 ${SUFFIX}`;
  const made = (
    await asRoot("product.v1.ProductService/ProductCreate", {
      teamId: ground32.team,
      productCodePart: `IMR${DIGITS}`,
      name,
      categoryId: ground.category,
    })
  ).product;
  const p = (ground32.product = { id: String(made.id), code: String(made.productCode), name });
  const restock = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground32.team,
    warehouseId: ground.warehouse,
    financeAccountId: account,
    items: [{ productId: p.id, productCode: p.code, name: p.name, count: 5, total: 5 * PER_UNIT }],
  });
  await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.warehouse,
    requestId: restock.request.id,
    lines: [{ itemId: restock.request.items[0].id, receivedCount: 5, placements: [{ placementId: ground.rack, quantity: 5 }] }],
  });

  const placed = await asRoot("selling.v1.OrderService/OrderCreate", {
    idempotencyKey: `e2e-im32-${SUFFIX}`,
    shipmentChannelId: "1",
    teamId: ground32.team,
    shopId: ground32.shop,
    warehouseId: ground.warehouse,
    customerName: `E2E Stock Counts Buyer ${SUFFIX}`,
    platformTotal: 100_000,
    platformCreatedAtUnix: Math.floor(Date.now() / 1000),
    orderExternalRefId: `IM32-${SUFFIX}`,
    receiptCode: `JIM32${SUFFIX}`,
    items: [{ productId: p.id, productCode: p.code, name: p.name, quantity: 3 }],
  });
  ground32.order = String(placed.order.id);

  const move = async (teamId: string, to: string) => {
    const res = await asRoot<{ results: { moved?: boolean; refusedReason?: string }[] }>(
      "selling.v1.OrderService/OrderStatusChange",
      { teamId, orderIds: [ground32.order], to: `ORDER_STATUS_${to}` },
    );
    expect(res.results[0]?.moved, `order ${ground32.order} → ${to}: ${res.results[0]?.refusedReason}`).toBe(true);
  };
  for (const to of ["PROCESSED", "PACKED", "SHIPPING"]) await move(ground.warehouse, to);
  await move(ground32.team, "SHIPPED");
  await move(ground32.team, "RETURN");
}

// GIVEN 42's ground on TODAY — Selling 42 restocks 5 of its Product 1 into W (Warehouse 1) at Rp 10.000 a unit, accepted
// onto W's rack, and opens a transfer of the 5 from W to Warehouse 2. Created only: nobody processes, ships or accepts it.
async function seed42() {
  const team = async (name: string, teamCode: string, type: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
  ground42.team = await team(`E2E Stock Counts Mover ${SUFFIX}`, `IMT${DIGITS}`, "TEAM_TYPE_SELLING");
  ground42.warehouse2 = await team(`E2E Stock Counts WH2 ${SUFFIX}`, `IMV${DIGITS}`, "TEAM_TYPE_WAREHOUSE");
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground42.team,
    username: username(OWNER42.key),
    password: PASSWORD,
    name: `Stock Counts ${OWNER42.key} ${SUFFIX}`,
    role: OWNER42.role,
  });
  const account = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground42.team,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E stock counts 42 ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-IM42-${SUFFIX}`,
        openingBalance: 10_000_000,
        openingOn: today(),
      })
    ).account.id,
  );
  const name = `Sabun Stok 42 ${SUFFIX}`;
  const made = (
    await asRoot("product.v1.ProductService/ProductCreate", {
      teamId: ground42.team,
      productCodePart: `IMT${DIGITS}`,
      name,
      categoryId: ground.category,
    })
  ).product;
  const p = (ground42.product = { id: String(made.id), code: String(made.productCode), name });
  const restock = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground42.team,
    warehouseId: ground.warehouse,
    financeAccountId: account,
    items: [{ productId: p.id, productCode: p.code, name: p.name, count: 5, total: 5 * PER_UNIT }],
  });
  await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.warehouse,
    requestId: restock.request.id,
    lines: [{ itemId: restock.request.items[0].id, receivedCount: 5, placements: [{ placementId: ground.rack, quantity: 5 }] }],
  });
  await asRoot("inventory.v1.WarehouseTransferService/WarehouseTransferCreate", {
    teamId: ground42.team,
    fromWarehouseId: ground.warehouse,
    toWarehouseId: ground42.warehouse2,
    lines: [{ productId: p.id, count: "5" }],
  });
}

/**
 * THE WHEN — Analytic over the last 7 days, by `group` (daily unless named), filtered to Product 1 when a product is
 * given, the metric (Restock unless named) added.
 */
async function when(
  page: Page,
  who: string = username(OWNER.key),
  productId: string = ground.product.id,
  metric: string = RESTOCK,
  group: string = "daily",
) {
  await page.goto(`/analytic?g=${group}&r=7d${productId ? `&product=${productId}` : ""}`);
  await expect(page.getByTestId("current-user")).toHaveText(who);
  await addMetric(page, "inventory", metric);
}

/** The cell, re-read (the address now carries the metric) until it reads `want`. */
async function lands(page: Page, testId: string, want: string, timeout = 45_000) {
  await expect(async () => {
    await page.reload();
    await expect(page.getByTestId(testId)).toHaveText(want, { timeout: 3_000 });
  }).toPass({ timeout });
}

const day = (field: string) => `analytic-cell-${today()}-${field}`;

test.describe.configure({ timeout: 90_000 });

test.beforeAll(async () => {
  test.setTimeout(300_000);
  await seed();
  await seed21();
  await seed32();
  await seed42();
});

// ── 1 · Restock accepted today: 8 good, 1 broken, 1 missing — the seller's owner ────────────────────────────────────

test.describe(`${OWNER.given} wants to see statistics (${G1.case})`, () => {
  test(`${OWNER.given} add analytic metric`, async ({ page }) => {
    await signInAs(page, username(OWNER.key), PASSWORD, ground.team);
    await when(page);
    await lands(page, day("accepted_count"), "8");

    await test.step(G1.accepted, async () => {
      await expect.soft(page.getByTestId(day("accepted_count"))).toHaveText("8");
      await expect.soft(page.getByTestId(day("accepted_value"))).toHaveText(rupiah(8 * PER_UNIT));
    });
    await test.step(G1.broken, async () => {
      await expect.soft(page.getByTestId(day("broken_count"))).toHaveText("1");
    });
    await test.step(G1.missing, async () => {
      await expect.soft(page.getByTestId(day("missing_count"))).toHaveText("1");
    });
  });
});

// ── 21 · two restocks of Product 1 created today, the 5 cancelled today — the seller's owner ────────────────────────

test.describe(`${OWNER21.given} wants to see statistics (${G21.case})`, () => {
  test(`${OWNER21.given} add analytic metric`, async ({ page }) => {
    await signInAs(page, username(OWNER21.key), PASSWORD, ground21.team);
    await when(page, username(OWNER21.key), ground21.product.id);
    await lands(page, day("cancel_count"), "5");

    // the cancel never takes its 5 back from created — today's row and the headline both read 15
    await test.step(G21.createdCount, async () => {
      await expect.soft(page.getByTestId(day("ordered_count"))).toHaveText("15");
      await expect.soft(page.getByTestId("analytic-headline-ordered_count-value")).toHaveText("15");
    });
    // one for each restock raised today
    await test.step(G21.createdTransaction, async () => {
      await expect.soft(page.getByTestId(day("created_transaction_count"))).toHaveText("2");
    });
    // on the cancel's day — today's row and the headline
    await test.step(G21.cancelCount, async () => {
      await expect.soft(page.getByTestId(day("cancel_count"))).toHaveText("5");
      await expect.soft(page.getByTestId("analytic-headline-cancel_count-value")).toHaveText("5");
    });
    await test.step(G21.cancelTransaction, async () => {
      await expect.soft(page.getByTestId(day("cancel_transaction_count"))).toHaveText("1");
    });
    await test.step("regression: created amount Rp 150.000 and cancel amount Rp 50.000 — the units at the restock's price", async () => {
      await expect.soft(page.getByTestId(day("ordered_value"))).toHaveText(rupiah(15 * PER_UNIT));
      await expect.soft(page.getByTestId(day("cancel_value"))).toHaveText(rupiah(5 * PER_UNIT));
    });
  });
});

// ── 32 · an order of 3 Product 1 marked return today — the seller's owner ──────────────────────────────────────────

test.describe(`${OWNER32.given} wants to see statistics (${G32.case})`, () => {
  test(`${OWNER32.given} add analytic metric`, async ({ page }) => {
    // the mark reaches inventory as an event (OrderStatusChanged): the read polls up to 120 s (pitfalls: event-folded
    // figures land late under load), so the test gets 180 s
    test.setTimeout(180_000);
    await signInAs(page, username(OWNER32.key), PASSWORD, ground32.team);
    await when(page, username(OWNER32.key), ground32.product.id, RETURN);
    await lands(page, day("created_count"), "3", 120_000);

    // the units the order took, on the day it is marked return — today's row and the headline
    await test.step(G32.createdCount, async () => {
      await expect.soft(page.getByTestId(day("created_count"))).toHaveText("3");
      await expect.soft(page.getByTestId("analytic-headline-created_count-value")).toHaveText("3");
    });
    // one for the return marked today
    await test.step(G32.createdTransaction, async () => {
      await expect.soft(page.getByTestId(day("created_transaction_count"))).toHaveText("1");
    });
    await test.step("regression: created amount Rp 30.000 — the 3 units at the batch price the order took", async () => {
      await expect.soft(page.getByTestId(day("created_value"))).toHaveText(rupiah(3 * PER_UNIT));
    });
  });
});

// ── 42 · a transfer of 5 Product 1 from Warehouse 1 to Warehouse 2, created today — the seller's owner ──────────────

test.describe(`${OWNER42.given} wants to see statistics (${G42.case})`, () => {
  test(`${OWNER42.given} add analytic metric`, async ({ page }) => {
    const w1 = (field: string) => `analytic-cell-${ground.warehouse}-${field}`;
    const w2 = (field: string) => `analytic-cell-${ground42.warehouse2}-${field}`;
    await signInAs(page, username(OWNER42.key), PASSWORD, ground42.team);
    await when(page, username(OWNER42.key), "", TRANSFER, "warehouse");
    await lands(page, w1("sent_count"), "5");

    // out under the sender, on the day the transfer is opened
    await test.step(G42.outCreated, async () => {
      await expect.soft(page.getByTestId(`analytic-row-${ground.warehouse}`)).toBeVisible();
      await expect.soft(page.getByTestId(w1("sent_count"))).toHaveText("5");
    });
    // in under the receiver, on the same day — before anything ships
    await test.step(G42.inCreated, async () => {
      await expect.soft(page.getByTestId(`analytic-row-${ground42.warehouse2}`)).toBeVisible();
      await expect.soft(page.getByTestId(w2("in_created_count"))).toHaveText("5");
    });
    await test.step("regression: each side Rp 50.000 and one transaction, on its own warehouse only, nothing accepted yet", async () => {
      await expect.soft(page.getByTestId(w1("sent_value"))).toHaveText(rupiah(5 * PER_UNIT));
      await expect.soft(page.getByTestId(w1("sent_transaction_count"))).toHaveText("1");
      await expect.soft(page.getByTestId(w1("in_created_count"))).toHaveText("0");
      await expect.soft(page.getByTestId(w2("in_created_value"))).toHaveText(rupiah(5 * PER_UNIT));
      await expect.soft(page.getByTestId(w2("in_created_transaction_count"))).toHaveText("1");
      await expect.soft(page.getByTestId(w2("sent_count"))).toHaveText("0");
      await expect.soft(page.getByTestId(w1("out_accepted_count"))).toHaveText("0");
      await expect.soft(page.getByTestId(w2("received_count"))).toHaveText("0");
    });
    await test.step("regression: the sixteen columns in the owner's order, no in transit — off the real server's descriptor", async () => {
      const heads = await page
        .getByTestId("analytic-table")
        .locator('[data-testid^="analytic-sort-"]')
        .evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
      expect.soft(heads.filter((h) => h !== "analytic-sort-key")).toEqual(TRANSFER_FIELDS.map((f) => `analytic-sort-${f}`));
      await expect.soft(page.getByTestId("analytic-sort-in_transit_count")).toHaveCount(0);
      await expect.soft(page.getByTestId("analytic-headline-in_transit_count-value")).toHaveCount(0);
    });
  });
});
