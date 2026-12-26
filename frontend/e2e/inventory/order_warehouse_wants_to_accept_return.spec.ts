import { expect, test } from "@playwright/test";
import type { Browser, Page, Response } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";
import { readyAt } from "../shared/restock_helpers";
import { pickRack } from "../shared/pickers";

// ── accept return — the checks behind docs/acceptances/inventory/order.md (## return) ─────────────────────────────────────
//
// accept return's regression spec. An acceptance has no test file of its own (docs/acceptances/guide.md): the checks for
// its thens live here, one test.describe per given + when, one test.step("then: …") per then. The rows' statuses are the
// owner's, set by hand — never by this file. (return_warehouse_wants_to_accept.spec.ts keeps the older end-to-end
// regression of the same page: wrong warehouse, door rows on the note, the minted batch.)
//
// Checks, as warehouse:owner only — an e2e given runs as its ONE role (e2e-tests-one-role); who else may act is proven
// by the Go acceptance tests:
// - doc 109 (e2e) — its test also reads docs 110 / 111's thens (ready stock, rack, product history, selling team sees,
//   return arrival in analytic metric);
// - doc 114 (e2e, 🚧) — its own test.fail test (brokens on rack).
// Removed: warehouse:admin / warehouse:staff of doc 109, and the per-role tests of
// `(… brokens thrown away · missing items …)` = docs 112 + 113 (B › _112_OnlyTheGoodUnitsComeBack + A ›
// _113_BrokenAndMissingOnTheTimeline); `(… cross product · return map chosen …)` = docs 115 (frontend ✅) + 116
// (frontend/src/pages/order-return-accept/index.stories.tsx › ABorrowedLineShowsTheCodeToPrint + B ›
// _116_ABorrowedLineComesBackAsTheMappedProduct); `(… courier charge with note)` = doc 117 (integration ✅, B ›
// _117_TheCourierChargeReachesTheLedger); `(… return warehouse changed after order created · parcel at old return
// warehouse)` = doc 118 (A › _118_TheOldReturnWarehouseIsRefused); `(… opname running on chosen rack)` = doc 119 (B ›
// _119_ACountOnTheChosenRackRefusesTheAccept) — with their orders, products, the lender, seller C, R2 and the count.
// A = backend/services/selling_service/selling_v1/order_acceptance_test.go, B =
// backend/cmd/app_development/inventory_order_acceptance_test.go (TestInventoryOrderAcceptance_<id>_…).
// Seed words: Selling 1 = seller A (the E2E "AcceptRet Seller A") · Warehouse 1 = warehouse R (the E2E "AcceptRet Return
// WH", seller A's return warehouse; S ships) · Rack 1 = R's rack (`aq-r-…`) · Product 1 = the E2E `AQG1WHOWN…` own
// product (doc 109) / the E2E `AQSHARED…` own product (doc 114).
// Figures (doc 109): Product 1's order holds 2 units, both returned — the spec's order was 1 unit, re-grounded to 2.
//
// Business rules:
// - only-the-return-warehouse-accepts-a-return (docs/business/order/context_decision.md): only the selling team's return
//   warehouse accepts — here R, not the S that shipped the order.
// - a-return-mints-one-batch-per-batch-the-order-took, a-broken-returned-unit-is-thrown-away-at-the-door
//   (docs/business/inventory/return_decision.md): the sound units go onto the racks chosen, the broken are thrown away.
//
// Run as warehouse:owner, signed in as itself. A then the selling team reads is read by selling:owner of seller A.
//
// The WHEN: the return warehouse's crew opens the order's page (/warehouse-orders/<id>/detail — since #238 the pick page
// at /warehouse-orders/<id> carries no order act, the-pick-page-takes-any-number-of-orders), Accept Return
// (`warehouse-order-accept-return`) — which opens Retur's accept page, /inventories/returns/<id>/accept, since hfrada's
// 3a8d1755 (returns-are-handled-by-retur-not-the-order-list) — counts the parcel there (missing, broken, the sound units'
// rack), Accept Return, confirmed — and the accept goes back to the order's page.
//
// How each then is read:
// - `status changed from return to return completed` — the record says ORDER_STATUS_RETURN_COMPLETED; the order stands
//   on the crew's Retur list, its Accepted tab, with the Return received badge (order-status-12) — the order list has
//   no Retur tab since 3a8d1755.
// - `accept recorded in order timeline` — the crew's order page › Timeline: ONE "Return received by the warehouse" step
//   by the crew's @username, marked Warehouse; the record has one return_completed row, from the warehouse, by that user.
// - `ready stock of 1 product increases at return warehouse` — the SELLER's Ready of the product at the return warehouse
//   (the restock form's picker, as restock's specs read it). The product is the order's own and had no stock there, so
//   Ready reads exactly the sound units: 2.
// - `stock on 1 rack increases` — the rack's page: the product's on-hand on that rack, 2.
// - `recorded in product history` — the seller's product page › History: ONE return row, +2.
// - `selling team sees order return completed` — selling:owner's order page: the stepper on Return received, the badge,
//   one return_completed step from the Warehouse; the seller's record reads RETURN_COMPLETED.
// - `return arrival recorded in analytic metric` — Analytic › Return arrived, last 7 days, by shop, the order's own shop
//   (its only accepted return): 1, re-read until the fold lands. Read by selling:owner: a warehouse's Analytic reads only
//   the orders it ships (a-warehouse-reads-the-orders-it-ships), and S shipped it, not R.
// - `brokens on rack` is 🚧 and goes against a-broken-returned-unit-is-thrown-away-at-the-door: its own test, marked
//   test.fail, as warehouse:owner — the page offers no rack for broken units (field-agnostic: the day one is offered,
//   this turns red; ask the owner).
//
// GROUND (beforeAll, as root, through the API):
// - SELLER A returns to warehouse R and ships from warehouse S. Its shops: one for the all-returned order alone (its shop
//   counts ONE arrival) and one more (brokens on rack). Own products: one for (all returned) and one for (brokens on
//   rack), both stocked at S.
// - R has a warehouse:owner user and a rack the returns go onto.
// - The all-returned order holds 2 units, the brokens-on-rack order 1; each walked processed → packed → shipping by S and
//   claimed back to `return` by seller A.

const RPC = "/warehouse.selling.v1.OrderService";
const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-accept-return-pass-1";
const DOOR_NOTE = "sobek di sudut";
const R_CODE = `AQR${SUFFIX}`;
// Product 1's order (all returned): 2 units, both back.
const UNITS = 2;

// The one role the e2e givens run as.
const OWNER = { key: "whown", role: "ROLE_WAREHOUSE_OWNER", label: "warehouse:owner" } as const;

const userOf = (key: string) => `e2eaq${key}${SUFFIX}`;
const A_OWNER = `e2eaqao${SUFFIX}`;
// The marketplace's Order ID and the label's resi — both carry the run's suffix (a repeat within a team is refused).
const refOf = (slot: string) => `AQ${SUFFIX}${slot.toUpperCase()}`;
const resiOf = (slot: string) => `JQ${SUFFIX}${slot.toUpperCase()}`;
// Product codes, per case.
const codeOf = (tag: string) => `AQ${tag.toUpperCase()}${SUFFIX}`;

const ground = {
  sellerA: "",
  ship: "", // warehouse S
  ret: "", // warehouse R — seller A's return warehouse
  shipRack: "",
  retRack: "",
  shop: "",
  shopG1: "", // the all-returned order's own shop — it counts ONE arrival
  // product code → id
  products: {} as Record<string, string>,
  // slot → order id; order id → its one item's id
  orders: {} as Record<string, string>,
  items: {} as Record<string, string>,
  // order id → its one item's product — Terima Retur's line is keyed by the PRODUCT (terima-retur-is-terimas-own-body)
  lineProducts: {} as Record<string, string>,
  // user key → user id
  users: {} as Record<string, string>,
};

// ── the session ─────────────────────────────────────────────────────────────────────────────────────────────────────────

// An RPC as the signed-in person — the status and the JSON body, never thrown.
async function call(page: Page, method: string, body: unknown) {
  return page.evaluate(
    async ([m, b, apiUrl]) => {
      const token =
        window.sessionStorage.getItem("warehouse_revamp.token") ?? window.localStorage.getItem("warehouse_revamp.token");

      const res = await fetch(`${apiUrl}/warehouse.${m as string}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(b),
      });
      const text = await res.text();
      let json: any = {};
      try {
        json = JSON.parse(text);
      } catch {
        json = { raw: text };
      }

      return { status: res.status, body: json };
    },
    [method, body, API_URL] as const,
  );
}

// A call that must succeed — its JSON body.
async function ok<T = any>(page: Page, method: string, body: unknown): Promise<T> {
  const res = await call(page, method, body);
  expect(res.status, `${method}: ${JSON.stringify(res.body)}`).toBe(200);

  return res.body as T;
}

async function move(page: Page, teamId: string, orderId: string, to: string) {
  const res = await ok<{ results: { moved?: boolean; refusedReason?: string }[] }>(
    page,
    "selling.v1.OrderService/OrderStatusChange",
    { teamId, orderIds: [orderId], to: `ORDER_STATUS_${to}` },
  );
  expect(res.results[0]?.moved, `${orderId} → ${to}: ${res.results[0]?.refusedReason}`).toBe(true);
}

// Work in the given team: the active team is per tab, in sessionStorage (TeamContext).
async function useTeam(page: Page, teamId: string) {
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamId);
}

// A person on a page of their own (a fresh context: the form sign-in), working in `teamId`.
async function pageAs(browser: Browser, username: string, teamId: string): Promise<Page> {
  const p = await browser.newPage();
  await signIn(p, username, PASSWORD);
  await useTeam(p, teamId);

  return p;
}

type Log = { status?: string; from?: string; actorId?: string; note?: string };
type OrderRecord = { status: string; timelineLogs?: Log[] };

// The order as the server keeps it, read in `teamId`.
async function orderOf(page: Page, orderId: string, teamId: string): Promise<OrderRecord> {
  return (await ok(page, "selling.v1.OrderService/OrderDetail", { teamId, orderId })).order as OrderRecord;
}

// ── the WHEN ────────────────────────────────────────────────────────────────────────────────────────────────────────────

type Count = { missing?: number; broken?: number; rack: string; charge?: number; chargeNote?: string };

// THE CREW OPENS THE ACCEPT — the order's page, Accept Return — and the accept page is on the order's line.
// terima-retur-is-terimas-own-body: the accept page is the shared accept body (ReceiveBoxView, source="return"), its line
// keyed by the PRODUCT — accept-line-<pid> (the page's own line, by the order's item, is gone).
async function openAccept(page: Page, orderId: string) {
  await page.goto(`/warehouse-orders/${orderId}/detail`);
  const accept = page.getByTestId("warehouse-order-accept-return");
  await expect(accept).toBeVisible({ timeout: 15_000 });
  await accept.click();
  await expect(page).toHaveURL(new RegExp(`/inventories/returns/${orderId}/accept$`));
  await expect(page.getByTestId(`accept-line-${ground.lineProducts[orderId]!}`)).toBeVisible({ timeout: 15_000 });
}

// THE LINE'S ONE NOTE (terima-retur-is-terimas-own-body: one optional note a line, for its broken and its missing units
// together) — info on the line with one button (the-problem-notes-are-info-that-opens-a-dialog): Add opens the block's
// dialog (portalled, so read from the page), the note is typed there, and Save writes it to the line, which then says it.
// It was one field on the line, in the page's own components (gone).
async function writeLineNote(page: Page, productId: string, note: string) {
  const block = `accept-problem-block-${productId}`;
  await page.getByTestId(`${block}-edit`).click();
  const dialog = page.getByTestId(`${block}-dialog`);
  await expect(dialog).toBeVisible();
  await page.getByTestId(`accept-problem-note-${productId}`).fill(note);
  await page.getByTestId(`${block}-save`).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId(`${block}-note`)).toHaveText(note);
}

// …counts the parcel, puts the sound units on `rack`, Accept Return, confirmed. Returns the OrderReturnAccept answer.
// terima-retur-is-terimas-own-body: the parcel opens WHOLE, so a whole one asks only for its rack; what is short or broken
// is typed in the shared line's Missing / Broken boxes (Missing first: it sets Received to the rest,
// received-and-missing-set-each-other; Broken is among those received), and the courier's charge goes in the shared COD
// dialog (the-accept-cod-is-its-info-and-a-button) — in place of the page's own fields, rack row, ready box and Accept,
// gone with its components.
async function countAndAccept(page: Page, orderId: string, c: Count): Promise<Response> {
  const pid = ground.lineProducts[orderId]!;
  if (c.missing) await page.getByTestId(`accept-missing-input-${pid}`).fill(String(c.missing));
  if (c.broken) await page.getByTestId(`accept-broken-${pid}`).fill(String(c.broken));
  if (c.missing || c.broken) await writeLineNote(page, pid, DOOR_NOTE);

  // The first rack row follows the good units — only the rack is asked (a checked pick: pickRack).
  await pickRack(page.getByTestId(`accept-placement-${pid}-0`), c.rack);

  if (c.charge) {
    await page.getByTestId("accept-courier-add").click();
    const dialog = page.getByTestId("accept-courier-dialog");
    await expect(dialog).toBeVisible();
    await page.getByTestId("accept-courier-charge").fill(String(c.charge));
    await page.getByTestId("accept-courier-note").fill(c.chargeNote ?? "");
    await page.getByTestId("accept-courier-save").click();
    await expect(dialog).toHaveCount(0);
  }
  await expect(page.getByTestId("accept-ready-line-ready")).toBeVisible();

  await page.getByTestId("accept-submit").click();
  const [answer] = await Promise.all([
    page.waitForResponse((res) => res.url().endsWith(`${RPC}/OrderReturnAccept`)),
    page.getByTestId("confirm-action").click(),
  ]);

  return answer;
}

async function accepted(page: Page, orderId: string, c: Count) {
  await openAccept(page, orderId);
  const answer = await countAndAccept(page, orderId, c);
  expect(answer.status(), await answer.text()).toBe(200);
  await expect.soft(page).toHaveURL(new RegExp(`/warehouse-orders/${orderId}/detail$`));

  return answer;
}

// ── the reads ───────────────────────────────────────────────────────────────────────────────────────────────────────────

// A product's on-hand on one rack, as the rack's page shows it (its stock table — the page draws the product twice).
async function onRack(page: Page, rackId: string, productId: string) {
  await page.goto(`/inventories/racks/${rackId}`);
  await expect(page.getByTestId("rack-detail-stock")).toBeVisible({ timeout: 15_000 });

  return page.getByTestId("rack-detail-stock").getByTestId(`rack-stock-onhand-${productId}`);
}

// A figure of Analytic, re-read until the fold lands.
async function metric(page: Page, url: string, cell: string, value: string) {
  await expect
    .soft(async () => {
      await page.goto(url);
      await expect(page.getByTestId(cell)).toHaveText(value, { timeout: 3_000 });
    })
    .toPass({ timeout: 30_000 });
}

// The seller's Ready of a product at the return warehouse — on a page of seller A's owner.
async function sellerReady(browser: Browser, code: string, value: string) {
  const seller = await pageAs(browser, A_OWNER, ground.sellerA);
  try {
    await expect.soft(await readyAt(seller, R_CODE, code)).toHaveText(value);
  } finally {
    await seller.close();
  }
}

// ── the ground ──────────────────────────────────────────────────────────────────────────────────────────────────────────

async function seed(browser: Browser) {
  const page = await browser.newPage();
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string) =>
    String((await ok(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
  ground.sellerA = await team(`E2E AcceptRet Seller A ${SUFFIX}`, `AQA${SUFFIX}`, "TEAM_TYPE_SELLING");
  ground.ship = await team(`E2E AcceptRet Ship WH ${SUFFIX}`, `AQS${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
  ground.ret = await team(`E2E AcceptRet Return WH ${SUFFIX}`, R_CODE, "TEAM_TYPE_WAREHOUSE");

  const returnsTo = async (teamId: string, warehouseId: string) =>
    ok(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", { teamId, warehouseId });
  await returnsTo(ground.sellerA, ground.ret);
  for (const wh of [ground.ship, ground.ret]) {
    await ok(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: wh, feePercent: 1, minFee: 0 });
  }

  const user = async (teamId: string, key: string, username: string, role: string) => {
    const made = await ok(page, "user.v1.UserService/CreateUser", {
      teamId,
      username,
      password: PASSWORD,
      name: `AcceptRet ${key} ${SUFFIX}`,
      role,
    });
    ground.users[key] = String(made.user.id);
  };
  await user(ground.ret, OWNER.key, userOf(OWNER.key), OWNER.role);
  await user(ground.sellerA, "ao", A_OWNER, "ROLE_SELLING_OWNER");

  const shop = async (teamId: string, name: string, shopCode: string) => {
    const id = String(
      (await ok(page, "selling.v1.ShopService/ShopCreate", { teamId, name, shopCode, marketplace: "MARKETPLACE_SHOPEE" })).shop
        .id,
    );
    await ok(page, "selling.v1.ShopService/ShopUserAdd", { teamId, shopId: id, userId: ROOT_USER_ID });

    return id;
  };
  ground.shop = await shop(ground.sellerA, `E2E AcceptRet Shop ${SUFFIX}`, `AQP${SUFFIX}`);
  ground.shopG1 = await shop(ground.sellerA, `E2E AcceptRet Shop ${OWNER.key} ${SUFFIX}`, `AQ${OWNER.key.toUpperCase()}${SUFFIX}`);

  const rack = async (teamId: string, code: string) =>
    String((await ok(page, "inventory.v1.RackService/RackCreate", { teamId, code })).rack.id);
  ground.shipRack = await rack(ground.ship, `aq-s-${SUFFIX}`);
  ground.retRack = await rack(ground.ret, `aq-r-${SUFFIX}`);
  const category = (await ok(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E AcceptRet ${SUFFIX}` })).category.id;

  const product = async (teamId: string, code: string) => {
    const made = (
      await ok(page, "product.v1.ProductService/ProductCreate", {
        teamId,
        productCodePart: code,
        name: `E2E ${code}`,
        categoryId: category,
      })
    ).product as { id: string; productCode: string };
    ground.products[code] = String(made.id);

    return made;
  };
  const account = async (teamId: string, tag: string) => {
    const id = (
      await ok(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E accept return ${tag} ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-AQ-${tag}-${SUFFIX}`,
        openingBalance: 0,
        openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
      })
    ).account.id;

    return id;
  };
  // `count` of each product, restocked by its owner into `warehouse` and accepted onto `rackId`.
  const restock = async (teamId: string, accountId: string, warehouse: string, rackId: string, lines: [string, number][]) => {
    const raised = await ok(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId,
      warehouseId: warehouse,
      financeAccountId: accountId,
      items: lines.map(([code, count]) => ({
        productId: ground.products[code],
        productCode: code,
        name: `E2E ${code}`,
        count,
        total: count * 10_000,
      })),
    });
    await ok(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
      teamId: warehouse,
      requestId: raised.request.id,
      lines: (raised.request.items as { id: string }[]).map((item, i) => ({
        itemId: item.id,
        receivedCount: lines[i]![1],
        placements: [{ placementId: rackId, quantity: lines[i]![1] }],
      })),
    });
  };

  // Seller A's own products, stocked at S.
  const accountA = await account(ground.sellerA, "A");
  await product(ground.sellerA, codeOf(`g1${OWNER.key}`));
  await product(ground.sellerA, codeOf("shared"));
  await restock(ground.sellerA, accountA, ground.ship, ground.shipRack, [
    [codeOf(`g1${OWNER.key}`), UNITS + 1],
    [codeOf("shared"), 2],
  ]);

  // GIVEN — every order placed by root, walked to the courier by its warehouse and claimed back by its seller.
  const place = async (slot: string, seller: string, shopId: string, warehouse: string, code: string, quantity = 1) => {
    const placed = await ok(page, "selling.v1.OrderService/OrderCreate", {
      idempotencyKey: `e2e-accept-return-${slot}-${SUFFIX}`,
      shipmentChannelId: "1",
      teamId: seller,
      shopId,
      warehouseId: warehouse,
      customerName: `E2E AcceptRet Buyer ${slot} ${SUFFIX}`,
      platformTotal: 100_000,
      platformCreatedAtUnix: Math.floor(Date.now() / 1000),
      orderExternalRefId: refOf(slot),
      receiptCode: resiOf(slot),
      items: [{ productId: ground.products[code], productCode: code, name: `E2E ${code}`, quantity }],
    });
    const id = String(placed.order.id);
    ground.orders[slot] = id;
    ground.items[id] = String(placed.order.items[0].id);
    ground.lineProducts[id] = String(ground.products[code]);
    for (const s of ["PROCESSED", "PACKED", "SHIPPING"]) await move(page, warehouse, id, s);
    await move(page, seller, id, "RETURN");
  };
  await place(`g1${OWNER.key}`, ground.sellerA, ground.shopG1, ground.ship, codeOf(`g1${OWNER.key}`), UNITS);
  await place("g3", ground.sellerA, ground.shop, ground.ship, codeOf("shared"));
  await page.close();
}

test.describe.configure({ timeout: 150_000 });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  await seed(browser);
});

// ── (status: return · Product 1 own product, 2 units · all returned · Rack 1 · Warehouse 1 return warehouse · no courier charge) ───

test.describe("warehouse:owner wants to accept a return (status: return · Product 1 own product, 2 units · all returned · Rack 1 · Warehouse 1 return warehouse · no courier charge)", () => {
  test(`${OWNER.label} accept return`, async ({ page, browser }) => {
    const slot = `g1${OWNER.key}`;
    const orderId = ground.orders[slot]!;
    const code = codeOf(slot);
    const productId = ground.products[code]!;
    const shop = ground.shopG1;
    await signIn(page, userOf(OWNER.key), PASSWORD);
    await useTeam(page, ground.ret);

    // GIVEN — in return, addressed to R, the crew holding the whole parcel.
    expect((await orderOf(page, orderId, ground.ret)).status).toBe("ORDER_STATUS_RETURN");

    // WHEN — Accept Return: nothing missing, nothing broken, both units onto R's rack, confirmed.
    await accepted(page, orderId, { rack: ground.retRack });

    await test.step("then: status changed from return to return completed", async () => {
      expect.soft((await orderOf(page, orderId, ground.ret)).status).toBe("ORDER_STATUS_RETURN_COMPLETED");
      // Retur's Accepted tab (Inventaris › Retur — the order list has no Retur tab since hfrada's 3a8d1755).
      await page.goto(`/inventories/returns?state=accepted&q=${refOf(slot)}`);
      await expect(page.getByTestId("return-list-tab-accepted")).toHaveAttribute("aria-selected", "true");
      const row = page.getByTestId(`return-list-row-${orderId}`);
      await expect.soft(row).toBeVisible({ timeout: 15_000 });
      await expect.soft(row.getByTestId("order-status-12")).toBeVisible();
    });

    await test.step("then: accept recorded in order timeline", async () => {
      await page.goto(`/orders/${orderId}`);
      await expect(page.getByTestId("order-detail-page")).toBeVisible({ timeout: 15_000 });
      await page.getByTestId("order-detail-tab-timeline").click();
      await expect(page.getByTestId("order-detail-timeline")).toBeVisible();
      const step = page.getByTestId("order-timeline-return_completed");
      await expect.soft(step).toHaveCount(1);
      await expect.soft(step).toContainText("Return received");
      await expect.soft(page.getByTestId("order-timeline-return_completed-by")).toContainText(userOf(OWNER.key));
      await expect.soft(page.getByTestId("order-timeline-return_completed-when")).toContainText("Warehouse");
      const rows = ((await orderOf(page, orderId, ground.ret)).timelineLogs ?? []).filter(
        (l) => l.status === "ORDER_STATUS_RETURN_COMPLETED",
      );
      expect.soft(rows.length, "return_completed rows on the record's timeline").toBe(1);
      expect.soft(rows[0]?.from).toBe("ORDER_TIMELINE_FROM_WAREHOUSE");
      expect.soft(String(rows[0]?.actorId ?? "")).toBe(ground.users[OWNER.key]);
    });

    await test.step("then: ready stock of 1 product increases at return warehouse", async () => {
      await sellerReady(browser, code, String(UNITS));
    });

    await test.step("then: stock on 1 rack increases", async () => {
      await expect.soft(await onRack(page, ground.retRack, productId)).toHaveText(String(UNITS));
    });

    const seller = await pageAs(browser, A_OWNER, ground.sellerA);
    try {
      // Read by the selling team: a warehouse's Analytic reads only the orders it SHIPS
      // (a-warehouse-reads-the-orders-it-ships), and S shipped this one — R, which accepted it, does not see it there.
      await test.step("then: return arrival recorded in analytic metric", async () => {
        await metric(
          seller,
          `/analytic?g=shop&m=metrics/orders/return_arrived&r=7d&shop=${shop}`,
          `analytic-cell-${shop}-return_arrived_count`,
          "1",
        );
      });

      await test.step("then: recorded in product history", async () => {
        await seller.goto(`/products/${productId}`);
        await seller.getByTestId("pd-tab-history").click();
        const rows = seller
          .getByTestId("pd-panel-history")
          .locator('[data-testid^="pd-history-row-"]')
          .filter({ hasText: /Return/ });
        await expect.soft(rows).toHaveCount(1, { timeout: 15_000 });
        await expect.soft(rows.first()).toContainText(`+${UNITS}`);
      });

      await test.step("then: selling team sees order return completed", async () => {
        await seller.goto(`/orders/${orderId}`);
        const detail = seller.getByTestId("order-detail-page");
        await expect(detail).toBeVisible({ timeout: 15_000 });
        await expect.soft(seller.getByTestId("stage-stepper")).toHaveAttribute("data-stage", "return_completed");
        await expect.soft(detail.getByTestId("order-status-12").first()).toBeVisible();
        const step = seller.getByTestId("section-timeline").getByTestId("order-timeline-return_completed");
        await expect.soft(step).toHaveCount(1);
        await expect.soft(step).toContainText("Warehouse");
        expect.soft((await orderOf(seller, orderId, ground.sellerA)).status, "the order as its seller reads it").toBe(
          "ORDER_STATUS_RETURN_COMPLETED",
        );
      });
    } finally {
      await seller.close();
    }
  });
});

// ── 🚧 — its own test, so the expected failure hides none of the thens above ───────────────────────────────────────────

test(`warehouse:owner accept return (status: return · Product 1 own product · brokens on rack · Rack 1 · Warehouse 1 return warehouse): brokens on rack`, async ({
  page,
}) => {
  test.fail(
    true,
    "🚧 unimplemented (docs/acceptances/inventory/order.md) — against a business decision: a-broken-returned-unit-is-thrown-away-at-the-door (a broken returned unit is thrown away, never shelved)",
  );

  const orderId = ground.orders.g3!;
  const pid = ground.lineProducts[orderId]!;
  await signIn(page, userOf("whown"), PASSWORD);
  await useTeam(page, ground.ret);
  await openAccept(page, orderId);
  await page.getByTestId(`accept-broken-${pid}`).fill("1");
  // terima-retur-is-terimas-own-body: the broken units are the shared line's Broken figure — on a return thrown away
  // (a-broken-returned-unit-is-thrown-away-at-the-door); it was the page's own thrown-away count.
  await expect(page.getByTestId(`accept-broken-count-${pid}`)).toHaveText("1");

  // The page offers a rack for the broken unit — field-agnostic: any rack control named for the broken units. The day one
  // is offered, this turns red — ask the owner. terima-retur-is-terimas-own-body: the controls are the shared body's
  // (`accept-…-<pid>`), so the names looked for are its own, as restock's brokens-on-rack test looks for them.
  await test.step("then: brokens on rack", async () => {
    await expect(
      page
        .locator(
          `[data-testid^="accept-broken-rack-${pid}"], [data-testid^="accept-broken-to-rack-${pid}"], [data-testid^="accept-broken-place-${pid}"], [data-testid^="accept-placement-broken-${pid}"]`,
        )
        .first(),
    ).toBeVisible({ timeout: 5_000 });
  });
});
