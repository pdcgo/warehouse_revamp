import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { asRoot, call, login, signInAs, today } from "../shared/metric_ground";

// warehouse:all wants to receive a transfer — the checks behind docs/acceptances/inventory/warehouse_transfer.md, section
// *receive*, givens 15–16 (when *arrive transfer*). The givens name warehouse:all; each runs as ONE sample role,
// warehouse:owner (decision e2e-tests-one-role, #445 realign — who may act is the Go acceptance tests' job), signed in
// as a person of that role in warehouse B, signing for the box as a
// person does: the transfer's page › Set Arrived › the dialog's Set Arrived.
// transfer_warehouse_wants_to_ship.spec.ts is the step before; transfer_wants_to_move_stock.spec.ts the transfer's end-to-end regression.
//
// Business rules (docs/business/inventory/warehouse_transfer_decision.md):
// - a-transfer-has-seven-statuses — `arrived` is set by Warehouse B, from `shipped` or `lost`: a lost box that turns up
//   is signed for as arrived (a-late-lost-box-is-signed-for-as-arrived, the restock's rule).
// - the-transfer-is-where-goods-in-transit-are / the-team-opens-the-sender-ships-the-receiver-accepts — the units stay
//   in transit until B ACCEPTS: signing for the box adds nothing to B's stock.
// - every-transfer-status-change-is-logged — the arrive is a step of the transfer's trail, by B's person.
//
// GROUND (beforeAll, as root, through the API from the test runner): a selling team S with a selling:owner and an
// operational account paying the restocks; warehouse A with a rack; warehouse B with a person per role and a rack. Per
// role a product of S's with 4 on A's rack and 2 already on B's rack, and two transfers of 1 of it A → B, no shipping
// cost, processed and shipped by A — the second then marked lost by S's owner (with S's owner's own token).
//   15  then: status arrived — the page's status Arrived, Set Arrived gone and Accept left, the role's own
//             WarehouseTransferDetail, and the trail's step Shipped → Arrived by the role's person.
//       then: ready stock at warehouse B unchanged — 2 before and after, as the role reads it (ProductStockSummary and
//             the product's page On hand at B) and as S's owner reads it (Products under B's lens, Ready).
//   16  then: status arrived — the lost transfer offers B only Set Arrived (its dialog says the box turned up after
//             all); after it the page reads Arrived, the role's own WarehouseTransferDetail too.
//       then: lost, then arrived, in transfer timeline — the trail's step Shipped → Lost by S's owner, and AFTER it (by
//             id; OVER it on the page, the trail reading newest first — a-timeline-reads-newest-first) the step
//             Lost → Arrived by the role's person.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-transfer-arrive-1";

const GIVEN = "warehouse:all wants to receive a transfer";
const WHEN = "arrive transfer";
const C15 = "warehouse B · status: shipped";
const C16 = "warehouse B · status: lost · box turned up";

// ONE sample role (decision e2e-tests-one-role, #445 realign) — who may act is the Go acceptance tests' job.
const WAREHOUSE = [{ given: "warehouse:owner", role: "ROLE_WAREHOUSE_OWNER", key: "o" }] as const;
type Role = (typeof WAREHOUSE)[number];

const STOCK_A = 4;
const STOCK_B = 2;
const PRICE = 10_000;

const WH = {
  a: { name: `E2E Transfer Arrive A ${SUFFIX}`, code: `XRWA${SUFFIX}` },
  b: { name: `E2E Transfer Arrive B ${SUFFIX}`, code: `XRWB${SUFFIX}` },
};
const RACK_A = `xra-r-${SUFFIX}`;
const RACK_B = `xrb-r-${SUFFIX}`;
const username = (r: Role) => `xtr${r.key}${SUFFIX}`;
const personName = (r: Role) => `Transfer Arrive ${r.key} ${SUFFIX}`;
const SELLER_OWNER = `xtrso${SUFFIX}`;
const SELLER_NAME = `Transfer Arrive Seller ${SUFFIX}`;
const lostReason = (r: Role) => `Kurir tidak bisa dihubungi ${r.key} ${SUFFIX}`;

interface Product {
  id: string;
  code: string;
  name: string;
}

const ground = {
  seller: "",
  sellerToken: "",
  whA: "",
  whB: "",
  rackA: "",
  rackB: "",
  restockAccount: "",
  category: "",
  r: {} as Record<string, { product: Product; t15: string; t16: string }>,
};

// A call that may be refused — its status and JSON, never a throw.
async function send(token: string, method: string, body: unknown) {
  const res = await fetch(`${API_URL}/warehouse.${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, any> };
}

async function team(name: string, code: string, type: string): Promise<string> {
  return String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode: code, type, ownerUserId: ROOT_USER_ID })).team.id);
}

async function product(tag: string): Promise<Product> {
  const name = `Kaos Tiba ${tag} ${SUFFIX}`;
  const made = (
    await asRoot("product.v1.ProductService/ProductCreate", {
      teamId: ground.seller,
      productCodePart: `R${tag}${SUFFIX}`,
      name,
      categoryId: ground.category,
    })
  ).product;

  return { id: String(made.id), code: made.productCode, name };
}

// One restock of every role's product into a warehouse, accepted onto its rack.
async function restockInto(warehouse: string, rack: string, products: Product[], count: number) {
  const restock = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground.seller,
    warehouseId: warehouse,
    financeAccountId: ground.restockAccount,
    items: products.map((p) => ({ productId: p.id, productCode: p.code, name: p.name, count, total: count * PRICE })),
  });
  await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: warehouse,
    requestId: restock.request.id,
    lines: (restock.request.items as { id: string; count: string }[]).map((i) => ({
      itemId: i.id,
      receivedCount: i.count,
      placements: [{ placementId: rack, quantity: String(count) }],
    })),
  });
}

const T = "inventory.v1.WarehouseTransferService/";

test.describe.configure({ timeout: 150_000 });

test.beforeAll(async () => {
  test.setTimeout(240_000);

  ground.seller = await team(`E2E Transfer Arrive Seller ${SUFFIX}`, `XRSL${SUFFIX}`, "TEAM_TYPE_SELLING");
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.seller,
    username: SELLER_OWNER,
    password: PASSWORD,
    name: SELLER_NAME,
    role: "ROLE_SELLING_OWNER",
  });
  ground.whA = await team(WH.a.name, WH.a.code, "TEAM_TYPE_WAREHOUSE");
  ground.whB = await team(WH.b.name, WH.b.code, "TEAM_TYPE_WAREHOUSE");
  for (const r of WAREHOUSE) {
    await asRoot("user.v1.UserService/CreateUser", {
      teamId: ground.whB,
      username: username(r),
      password: PASSWORD,
      name: personName(r),
      role: r.role,
    });
  }
  ground.rackA = String((await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.whA, code: RACK_A, name: RACK_A })).rack.id);
  ground.rackB = String((await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.whB, code: RACK_B, name: RACK_B })).rack.id);
  ground.category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E Transfer Arrive ${SUFFIX}` })).category.id);

  // The account that pays the restocks — any active account pays (any-active-account-pays).
  ground.restockAccount = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground.seller,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E transfer arrive restock ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-XTR-R-${SUFFIX}`,
        openingBalance: 10_000_000,
        openingOn: today(),
      })
    ).account.id,
  );

  const products: Record<string, Product> = {};
  for (const r of WAREHOUSE) products[r.key] = await product(r.key.toUpperCase());
  const all = WAREHOUSE.map((r) => products[r.key]!);

  // Each role's product: 4 on A's rack, and 2 already on B's — so "unchanged at B" reads a held figure, not an absence.
  await restockInto(ground.whA, ground.rackA, all, STOCK_A);
  await restockInto(ground.whB, ground.rackB, all, STOCK_B);

  // S's owner marks the second transfer lost with his own token, so the trail's lost step names a person of S's.
  ground.sellerToken = await login(SELLER_OWNER, PASSWORD);

  // Per role two transfers of 1 unit A → B, processed and shipped by A (own vehicle — Ship asks for no courier).
  const shipped = async (p: Product) => {
    const made = await asRoot(`${T}WarehouseTransferCreate`, {
      teamId: ground.seller,
      fromWarehouseId: ground.whA,
      toWarehouseId: ground.whB,
      lines: [{ productId: p.id, count: "1" }],
    });
    const id = String(made.transfer.id);
    await asRoot(`${T}WarehouseTransferProcess`, { teamId: ground.whA, transferId: id });
    await asRoot(`${T}WarehouseTransferShip`, { teamId: ground.whA, transferId: id });

    return id;
  };
  for (const r of WAREHOUSE) {
    const p = products[r.key]!;
    const t15 = await shipped(p);
    const t16 = await shipped(p);
    await call(ground.sellerToken, `${T}WarehouseTransferMarkLost`, {
      teamId: ground.seller,
      transferId: t16,
      description: lostReason(r),
    });
    ground.r[r.key] = { product: p, t15, t16 };
  }
});

// ── the screens ─────────────────────────────────────────────────────────────────────────────────────────────────────

async function openTransfer(page: Page, transfer: string, status: string) {
  await page.goto(`/inventories/transfer/${transfer}`);
  await expect(page.getByTestId("transfer-detail-page")).toBeVisible();
  await expect(page.getByTestId("transfer-detail-title")).toContainText(`#${transfer}`);
  await expect(page.getByTestId("transfer-detail-status")).toHaveText(status);
}

// Set Arrived on the transfer's page: the dialog (its message as `message` says), then its Set Arrived.
async function arriveIt(page: Page, transfer: string, message: RegExp) {
  await page.getByTestId(`transfer-action-arrive-${transfer}`).click();
  const dialog = page.getByRole("alertdialog", { name: `Set Arrived — Transfer #${transfer}` });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(message);
  // Which box it is: the card names where it comes from (the-tandai-tiba-restock-info-is-drawn-as-the-picture).
  await expect(dialog.getByTestId("transfer-arrive-info-other")).toHaveText(WH.a.name);

  const answer = page.waitForResponse((res) => res.url().includes(`${T}WarehouseTransferArrive`));
  await dialog.getByTestId("confirm-action").click();
  const res = await answer;
  expect(res.ok(), `WarehouseTransferArrive: ${res.status()}`).toBe(true);
  await expect(dialog).toBeHidden();
}

async function detail(token: string, teamId: string, transfer: string) {
  const res = await send(token, `${T}WarehouseTransferDetail`, { teamId, transferId: transfer });
  expect(res.status, JSON.stringify(res.json)).toBe(200);

  return res.json.transfer as Record<string, any>;
}

const STATUS = {
  shipped: "WAREHOUSE_TRANSFER_STATUS_SHIPPED",
  lost: "WAREHOUSE_TRANSFER_STATUS_LOST",
  arrived: "WAREHOUSE_TRANSFER_STATUS_ARRIVED",
};

// A trail step on the page: its move (from → to) and who took it.
async function stepShown(page: Page, logId: string, from: string, to: string, by: string): Promise<Locator> {
  const step = page.getByTestId(`transfer-timeline-${logId}`);
  await expect(step).toBeVisible();
  await expect(step.getByTestId(`transfer-timeline-${logId}-move`)).toContainText(from);
  await expect(step.getByTestId(`transfer-timeline-${logId}-move`)).toContainText(to);
  await expect(step.getByTestId(`transfer-timeline-${logId}-by`)).toContainText(by);

  return step;
}

// The product's READY units at B, as the role reads them: the server (ProductStockSummary) and the product's page.
async function readyAtB(page: Page, token: string, p: Product, ready: number) {
  const res = await send(token, "inventory.v1.InventoryService/ProductStockSummary", { teamId: ground.whB, productId: p.id });
  expect(res.status, JSON.stringify(res.json)).toBe(200);
  expect(Number(res.json.readyQty ?? 0)).toBe(ready);

  await page.goto(`/inventories/products/${p.id}`);
  await expect(page.getByTestId("warehouse-product-page")).toBeVisible();
  await expect(page.getByTestId("warehouse-product-onhand")).toHaveText(new RegExp(`(^|\\D)${ready}$`));
}

// The product's Ready cell on S's Products under B's lens — the column found by its header, not by position.
async function sellerReadyAtB(page: Page, p: Product, ready: number) {
  await page.goto(`/products?warehouse=${ground.whB}`);
  const row = page.getByTestId(`product-row-${p.code}`);
  await expect(row).toBeVisible();
  const headers = (await page.getByTestId("products-table").getByRole("columnheader").allInnerTexts()).map((h) => h.trim());
  const i = headers.findIndex((h) => /^Ready/.test(h));
  expect(i, `a Ready column among ${JSON.stringify(headers)}`).toBeGreaterThanOrEqual(0);
  await expect(row.getByRole("cell").nth(i)).toHaveText(new RegExp(`^${ready} pcs`));
}

// ── 15 · warehouse B, shipped ───────────────────────────────────────────────────────────────────────────────────────

test.describe(`${GIVEN} (${C15})`, () => {
  for (const r of WAREHOUSE) {
    test(`${r.given} ${WHEN} (${C15})`, async ({ page, browser }) => {
      const g = ground.r[r.key]!;
      const token = await login(username(r), PASSWORD);

      // Before: 2 of the product ready at B, as the role and as S's owner read it.
      await signInAs(page, username(r), PASSWORD, ground.whB);
      await readyAtB(page, token, g.product, STOCK_B);
      const seller = await browser.newPage();
      await signInAs(seller, SELLER_OWNER, PASSWORD, ground.seller);
      await sellerReadyAtB(seller, g.product, STOCK_B);

      // The given: B's person opens the transfer — incoming, shipped, Set Arrived and Accept its next acts.
      await openTransfer(page, g.t15, "Shipped");
      await expect(page.getByTestId("transfer-detail-side")).toHaveText("Incoming");
      await expect(page.getByTestId(`transfer-action-accept-${g.t15}`)).toBeVisible();

      // THE WHEN — Set Arrived.
      // the-tandai-tiba-dialog-shows-the-restock (the restock's Tandai Tiba, drawn for a transfer): the dialog names the box
      // and what confirming does — it said "The box is here".
      await arriveIt(page, g.t15, /The transfer will be marked as arrived/);

      await test.step("then: status arrived", async () => {
        await expect(page.getByTestId("transfer-detail-status")).toHaveText("Arrived");
        await expect(page.getByTestId(`transfer-action-arrive-${g.t15}`)).toHaveCount(0);

        await openTransfer(page, g.t15, "Arrived");
        await expect(page.getByTestId(`transfer-action-arrive-${g.t15}`)).toHaveCount(0);
        await expect(page.getByTestId(`transfer-action-accept-${g.t15}`)).toBeVisible();
        const t = await detail(token, ground.whB, g.t15);
        expect(t.status).toBe(STATUS.arrived);
        const log = (t.logs as Record<string, any>[]).find((l) => l.toStatus === STATUS.arrived);
        expect(log, JSON.stringify(t.logs)).toBeTruthy();
        expect(log!.fromStatus).toBe(STATUS.shipped);
        await stepShown(page, String(log!.id), "Shipped", "Arrived", personName(r));
      });

      await test.step("then: ready stock at warehouse B unchanged", async () => {
        await readyAtB(page, token, g.product, STOCK_B);
        await sellerReadyAtB(seller, g.product, STOCK_B);
      });

      await seller.close();
    });
  }
});

// ── 16 · warehouse B, lost, the box turned up ───────────────────────────────────────────────────────────────────────

test.describe(`${GIVEN} (${C16})`, () => {
  for (const r of WAREHOUSE) {
    test(`${r.given} ${WHEN} (${C16})`, async ({ page }) => {
      const g = ground.r[r.key]!;
      const token = await login(username(r), PASSWORD);

      // The given: B's person opens the lost transfer — only Set Arrived is offered (no Accept on a lost box).
      await signInAs(page, username(r), PASSWORD, ground.whB);
      await openTransfer(page, g.t16, "Lost");
      await expect(page.getByTestId("transfer-detail-side")).toHaveText("Incoming");
      await expect(page.getByTestId(`transfer-action-arrive-${g.t16}`)).toBeVisible();
      await expect(page.getByTestId(`transfer-action-accept-${g.t16}`)).toHaveCount(0);

      // THE WHEN — the box turned up: Set Arrived, its dialog saying so.
      await arriveIt(page, g.t16, /marked lost.*turned up after all/);

      await test.step("then: status arrived", async () => {
        await expect(page.getByTestId("transfer-detail-status")).toHaveText("Arrived");
        await openTransfer(page, g.t16, "Arrived");
        await expect(page.getByTestId(`transfer-action-arrive-${g.t16}`)).toHaveCount(0);
        const t = await detail(token, ground.whB, g.t16);
        expect(t.status).toBe(STATUS.arrived);
      });

      await test.step("then: lost, then arrived, in transfer timeline", async () => {
        const t = await detail(token, ground.whB, g.t16);
        const logs = t.logs as Record<string, any>[];
        const lost = logs.find((l) => l.toStatus === STATUS.lost);
        const arrived = logs.find((l) => l.toStatus === STATUS.arrived);
        expect(lost, JSON.stringify(logs)).toBeTruthy();
        expect(arrived, JSON.stringify(logs)).toBeTruthy();
        expect(lost!.fromStatus).toBe(STATUS.shipped);
        expect(arrived!.fromStatus).toBe(STATUS.lost);
        expect(BigInt(arrived!.id)).toBeGreaterThan(BigInt(lost!.id));

        // On the page: the lost step by S's owner (with his reason), and the arrive after it by the role's person — drawn
        // OVER it, the trail opening newest first (a-timeline-reads-newest-first).
        await openTransfer(page, g.t16, "Arrived");
        const lostStep = await stepShown(page, String(lost!.id), "Shipped", "Lost", SELLER_NAME);
        await expect(lostStep.getByTestId(`transfer-timeline-${lost!.id}-description`)).toHaveText(lostReason(r));
        await stepShown(page, String(arrived!.id), "Lost", "Arrived", personName(r));

        const order = await page
          .getByTestId("transfer-detail-timeline")
          .locator('[data-testid^="transfer-timeline-"][data-kind]')
          .evaluateAll((els) => els.map((el) => el.getAttribute("data-testid")));
        const at = (id: string) => order.indexOf(`transfer-timeline-${id}`);
        // a-timeline-reads-newest-first: the default order, the later step on top — the arrive above the lost.
        await expect(page.getByTestId("transfer-detail-timeline-sort")).toHaveAttribute("data-order", "newest");
        expect(at(String(arrived!.id)), JSON.stringify(order)).toBeGreaterThanOrEqual(0);
        expect(at(String(lost!.id)), JSON.stringify(order)).toBeGreaterThan(at(String(arrived!.id)));
      });
    });
  }
});
