import { expect, test } from "@playwright/test";
import type { Locator, Page, Response as PwResponse } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { asRoot, login, signInAs, today } from "../shared/metric_ground";

// warehouse:all wants to send a transfer — the checks behind docs/acceptances/inventory/warehouse_transfer.md, section
// *send*, given 12 (when *process transfer*). The given names warehouse:all; it runs as ONE sample role,
// warehouse:owner (decision e2e-tests-one-role, #445 realign — who may act is the Go acceptance tests' job), signed in
// as a person of that role in warehouse A, processing as a person does: the
// transfer's page › Pick (its one act, no dialog) › its pick list — the product counted (Fill), the transfer ticked once
// fulfilled, the button under the list, *Processed ①* — › Back to the transfer's page
// (the-transfers-are-picked-on-the-orders-page; it was the page's Process and a dialog's Process). The then the SELLING
// team sees is read by one role there (selling:owner, on a page of its own).
// transfer_selling_wants_to_create / _edit_cost / _cancel / _mark_lost.spec.ts are the selling team's acts;
// transfer_wants_to_move_stock.spec.ts the transfer's end-to-end regression.
//
// Business rules (docs/business/inventory/warehouse_transfer_decision.md):
// - the-team-opens-the-sender-ships-the-receiver-accepts — the sending warehouse processes the transfer, then ships it.
// - cancel-before-processed-lost-only-in-transit — a cancel only from `created`: once A confirms (`process`) the team's
//   cancel is refused, the same as an order's.
// - a-transfer-takes-from-the-sender-at-create — the out-leg is written at create, A's racks holding the FEWEST first
//   (an-order-takes-from-the-lowest-shelf-first): the system chooses, and A's pick list names the racks.
// - every-transfer-status-change-is-logged — the process is a step of the transfer's trail.
//
// GROUND (beforeAll, as root, through the API from the test runner): a selling team S with a selling:owner and an
// operational account paying the restock; warehouse A with a person per role, and warehouse B; A's two racks, a small
// one and a big one. Per role a product of S's with 2 on the small rack and 6 on the big one (one restock, two
// placements), and a transfer of 4 of it A → B with no shipping cost, still created — so the out-leg took the small
// rack's 2 first and 2 from the big rack.
//   12  then: status process — the page's status Processed (Selesai Diproses), Ship the next act (Pick gone), the role's
//             own WarehouseTransferDetail, and the trail's step Created → Processed by the role's person.
//       then: selling team can no longer cancel — S's owner saw Cancel Transfer on that transfer BEFORE the process;
//             after it the page reads Processed with Edit Cost and no Cancel Transfer, and the cancel sent anyway under
//             the owner's token is refused, the transfer still in process.
//       then: pick list names the racks to take from — on A's page the pick hint and the line's *Pick from* cell name
//             both racks with their counts (small × 2 · big × 2), exactly the picks the transfer carries (and the pick
//             list the when walks names them so, a pill per rack).

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-transfer-process-1";

const GIVEN = "warehouse:all wants to send a transfer";
const WHEN = "process transfer";
const C12 = "warehouse A · status: created";

// ONE sample role (decision e2e-tests-one-role, #445 realign) — who may act is the Go acceptance tests' job.
const WAREHOUSE = [{ given: "warehouse:owner", role: "ROLE_WAREHOUSE_OWNER", key: "o" }] as const;
type Role = (typeof WAREHOUSE)[number];

const SMALL = 2; // on the small rack — fewer, so taken first
const BIG = 6; // on the big rack
const SENT = 4; // the small rack's 2, then 2 from the big rack
const PRICE = 10_000;

const WH = {
  a: { name: `E2E Transfer Process A ${SUFFIX}`, code: `XPWA${SUFFIX}` },
  b: { name: `E2E Transfer Process B ${SUFFIX}`, code: `XPWB${SUFFIX}` },
};
const RACK_SMALL = `xp-s-${SUFFIX}`;
const RACK_BIG = `xp-b-${SUFFIX}`;
const username = (r: Role) => `xtp${r.key}${SUFFIX}`;
const personName = (r: Role) => `Transfer Process ${r.key} ${SUFFIX}`;
const SELLER_OWNER = `xtpso${SUFFIX}`;

interface Product {
  id: string;
  code: string;
  name: string;
}

const ground = {
  seller: "",
  whA: "",
  whB: "",
  rackSmall: "",
  rackBig: "",
  restockAccount: "",
  category: "",
  r: {} as Record<string, { product: Product; transfer: string }>,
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

async function rack(code: string): Promise<string> {
  return String((await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.whA, code, name: code })).rack.id);
}

async function product(tag: string): Promise<Product> {
  const name = `Kaos Proses ${tag} ${SUFFIX}`;
  const made = (
    await asRoot("product.v1.ProductService/ProductCreate", {
      teamId: ground.seller,
      productCodePart: `P${tag}${SUFFIX}`,
      name,
      categoryId: ground.category,
    })
  ).product;

  return { id: String(made.id), code: made.productCode, name };
}

const T = "inventory.v1.WarehouseTransferService/";

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(240_000);

  ground.seller = await team(`E2E Transfer Process Seller ${SUFFIX}`, `XPSL${SUFFIX}`, "TEAM_TYPE_SELLING");
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.seller,
    username: SELLER_OWNER,
    password: PASSWORD,
    name: `Transfer Process Seller ${SUFFIX}`,
    role: "ROLE_SELLING_OWNER",
  });
  ground.whA = await team(WH.a.name, WH.a.code, "TEAM_TYPE_WAREHOUSE");
  ground.whB = await team(WH.b.name, WH.b.code, "TEAM_TYPE_WAREHOUSE");
  for (const r of WAREHOUSE) {
    await asRoot("user.v1.UserService/CreateUser", {
      teamId: ground.whA,
      username: username(r),
      password: PASSWORD,
      name: personName(r),
      role: r.role,
    });
  }
  ground.rackSmall = await rack(RACK_SMALL);
  ground.rackBig = await rack(RACK_BIG);
  ground.category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E Transfer Process ${SUFFIX}` })).category.id);

  // The account that pays the restock — any active account pays (any-active-account-pays).
  ground.restockAccount = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground.seller,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E transfer process restock ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-XTP-R-${SUFFIX}`,
        openingBalance: 10_000_000,
        openingOn: today(),
      })
    ).account.id,
  );

  const products: Record<string, Product> = {};
  for (const r of WAREHOUSE) products[r.key] = await product(`12${r.key.toUpperCase()}`);

  // One restock onto A: each role's product, 2 on the small rack and 6 on the big one.
  const restock = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground.seller,
    warehouseId: ground.whA,
    financeAccountId: ground.restockAccount,
    items: WAREHOUSE.map((r) => {
      const p = products[r.key]!;
      return { productId: p.id, productCode: p.code, name: p.name, count: SMALL + BIG, total: (SMALL + BIG) * PRICE };
    }),
  });
  await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.whA,
    requestId: restock.request.id,
    lines: (restock.request.items as { id: string; count: string }[]).map((i) => ({
      itemId: i.id,
      receivedCount: i.count,
      placements: [
        { placementId: ground.rackSmall, quantity: String(SMALL) },
        { placementId: ground.rackBig, quantity: String(BIG) },
      ],
    })),
  });

  for (const r of WAREHOUSE) {
    const p = products[r.key]!;
    const made = await asRoot(`${T}WarehouseTransferCreate`, {
      teamId: ground.seller,
      fromWarehouseId: ground.whA,
      toWarehouseId: ground.whB,
      lines: [{ productId: p.id, count: String(SENT) }],
    });
    ground.r[r.key] = { product: p, transfer: String(made.transfer.id) };
  }
});

// ── the screens ─────────────────────────────────────────────────────────────────────────────────────────────────────

// the-transfers-are-picked-on-the-orders-page: status `process` reads "Processed" (Selesai Diproses) — it read "Process".
async function openTransfer(page: Page, transfer: string, status: string) {
  await page.goto(`/inventories/transfer/${transfer}`);
  await expect(page.getByTestId("transfer-detail-page")).toBeVisible();
  await expect(page.getByTestId("transfer-detail-title")).toContainText(`#${transfer}`);
  await expect(page.getByTestId("transfer-detail-status")).toHaveText(status);
}

type Take = { rack: string; code: string; units: number };

// Process from the transfer's page (the-transfers-are-picked-on-the-orders-page): its one act is Pick, which opens its
// pick list — no dialog. There each rack to take from is a pill with its units; the product is counted by hand (Fill —
// a-product-is-fulfilled-by-scan-or-by-hand), which makes the transfer tickable; ticked, the button under the list marks
// it Processed, the line under the button saying the team loses its cancel — the call must process. Back returns to the
// transfer's page. (It was the page's Process and the dialog's Process, the dialog saying the team loses its cancel.)
async function processIt(page: Page, transfer: string, product: string, takes: Take[]) {
  await page.getByTestId(`transfer-action-pick-${transfer}`).click();
  await expect(page).toHaveURL(new RegExp(`/inventories/transfer/pick\\?ids=${transfer}(&|$)`));
  await expect(page.getByTestId("pick-order-page")).toBeVisible();
  const row = page.getByTestId(`pick-order-row-${transfer}`);
  await expect(row).toBeVisible();

  for (const take of takes) {
    const pill = page.getByTestId(`pick-line-${product}`).getByTestId(`pick-shelf-${product}-${take.rack}`);
    await expect(pill).toHaveAttribute("data-rack-code", take.code);
    await expect(pill.getByTestId(`pick-shelf-${product}-${take.rack}-count`)).toHaveText(String(take.units));
  }

  await page.getByTestId(`pick-line-fill-${product}`).click();
  await expect(row).toHaveAttribute("data-fulfilled", "true");
  // a-button-says-its-act-and-counts-in-a-circle: the button reads its act, *Processed*, and how many it marks in a
  // circle after it — none before a tick, 1 once ticked (it read *Mark 1 Transfer Processed*).
  const mark = page.getByTestId("pick-order-set-packed");
  await expect(mark.getByTestId("pick-order-set-count")).toHaveCount(0);
  await page.getByTestId(`pick-order-check-${transfer}`).click();
  await expect(mark).toContainText("Processed");
  await expect(mark.getByTestId("pick-order-set-count")).toHaveText("1");
  await expect(page.getByTestId("pick-order-set-note")).toContainText("can no longer cancel");

  const answer = page.waitForResponse((res) => res.url().includes(`${T}WarehouseTransferProcess`));
  await mark.click();
  const res = await answer;
  expect(res.ok(), `WarehouseTransferProcess: ${res.status()}`).toBe(true);
  // Marked, it stays listed — left out of the walk, its status beside it.
  await expect(page.getByTestId(`pick-order-left-out-${transfer}`)).toBeVisible();
  await expect(page.getByTestId(`pick-order-fulfilled-${transfer}`)).toContainText("Processed");

  await page.getByTestId("pick-order-back").click();
  await expect(page).toHaveURL(new RegExp(`/inventories/transfer/${transfer}$`));
}

// A line's racks to take from on the transfer's page — a pill per rack (RackPill): its code (`data-rack-code`) and its
// units in the circle (`-place-count`). The pill draws the rack's NAME beside its code (here the same words), so its
// text alone reads the code twice; it read "<code> × <n> · …" as text.
async function picksAre(page: Page, item: string, takes: { code: string; units: string }[]) {
  const id = `transfer-line-${item}`;
  const pills = page.getByTestId(`${id}-picks`).getByTestId(`${id}-place`);
  await expect(pills).toHaveCount(takes.length);
  for (const [i, take] of takes.entries()) {
    await expect(pills.nth(i)).toHaveAttribute("data-rack-code", take.code);
    await expect(pills.nth(i).getByTestId(`${id}-place-count`)).toHaveText(take.units);
  }
}

async function detail(token: string, teamId: string, transfer: string) {
  const res = await send(token, `${T}WarehouseTransferDetail`, { teamId, transferId: transfer });
  expect(res.status, JSON.stringify(res.json)).toBe(200);

  return res.json.transfer as Record<string, any>;
}

// ── 12 · warehouse A, created ───────────────────────────────────────────────────────────────────────────────────────

test.describe(`${GIVEN} (${C12})`, () => {
  for (const r of WAREHOUSE) {
    test(`${r.given} ${WHEN} (${C12})`, async ({ page, browser }) => {
      const g = ground.r[r.key]!;
      const token = await login(username(r), PASSWORD);

      // The selling team's own view, on a page of its own: before the process it CAN cancel (the positive control).
      const seller = await browser.newPage();
      await signInAs(seller, SELLER_OWNER, PASSWORD, ground.seller);
      await openTransfer(seller, g.transfer, "Created");
      await expect(seller.getByTestId(`transfer-action-cancel-${g.transfer}`)).toBeVisible();

      // The given: A's person opens the transfer — outgoing, still created, Pick its one act
      // (the-transfers-are-picked-on-the-orders-page: it was Process).
      await signInAs(page, username(r), PASSWORD, ground.whA);
      await openTransfer(page, g.transfer, "Created");
      await expect(page.getByTestId("transfer-detail-side")).toHaveText("Outgoing");
      await expect(page.getByTestId(`transfer-action-pick-${g.transfer}`)).toBeVisible();

      // THE WHEN — Pick, counted on its pick list and marked Processed there: the small rack's 2, then 2 off the big one.
      await processIt(page, g.transfer, g.product.id, [
        { rack: ground.rackSmall, code: RACK_SMALL, units: SMALL },
        { rack: ground.rackBig, code: RACK_BIG, units: SENT - SMALL },
      ]);

      await test.step("then: status process", async () => {
        await expect(page.getByTestId("transfer-detail-status")).toHaveText("Processed");
        await expect(page.getByTestId(`transfer-action-ship-${g.transfer}`)).toBeVisible();
        await expect(page.getByTestId(`transfer-action-pick-${g.transfer}`)).toHaveCount(0);

        const t = await detail(token, ground.whA, g.transfer);
        expect(t.status).toBe("WAREHOUSE_TRANSFER_STATUS_PROCESS");
        const log = (t.logs as Record<string, any>[]).find((l) => l.toStatus === "WAREHOUSE_TRANSFER_STATUS_PROCESS");
        expect(log, JSON.stringify(t.logs)).toBeTruthy();

        await openTransfer(page, g.transfer, "Processed");
        const step = page.getByTestId(`transfer-timeline-${log!.id}`);
        await expect(step).toBeVisible();
        await expect(step.getByTestId(`transfer-timeline-${log!.id}-move`)).toContainText("Created");
        await expect(step.getByTestId(`transfer-timeline-${log!.id}-move`)).toContainText("Processed");
        await expect(step.getByTestId(`transfer-timeline-${log!.id}-by`)).toContainText(personName(r));
      });

      await test.step("then: selling team can no longer cancel", async () => {
        await openTransfer(seller, g.transfer, "Processed");
        // What process still allows (Edit Cost) — and no Cancel Transfer.
        await expect(seller.getByTestId(`transfer-action-edit-cost-${g.transfer}`)).toBeVisible();
        await expect(seller.getByTestId(`transfer-action-cancel-${g.transfer}`)).toHaveCount(0);

        // The cancel sent anyway, as the selling owner: refused, and the transfer stays in process.
        const ownerToken = await login(SELLER_OWNER, PASSWORD);
        const res = await send(ownerToken, `${T}WarehouseTransferCancel`, {
          teamId: ground.seller,
          transferId: g.transfer,
          description: `Sent anyway ${r.key} ${SUFFIX}`,
        });
        expect(res.status, JSON.stringify(res.json)).not.toBe(200);
        const t = await detail(ownerToken, ground.seller, g.transfer);
        expect(t.status).toBe("WAREHOUSE_TRANSFER_STATUS_PROCESS");
      });

      await test.step("then: pick list names the racks to take from", async () => {
        const t = await detail(token, ground.whA, g.transfer);
        const item = (t.items as Record<string, any>[])[0]!;
        const picks = (item.picks as { placementId: string; quantity: string }[]).map((p) => ({
          placementId: String(p.placementId),
          quantity: String(p.quantity),
        }));
        // The fewest first: the small rack's 2, then 2 from the big rack.
        expect([...picks].sort((x, y) => x.placementId.localeCompare(y.placementId))).toEqual(
          [
            { placementId: ground.rackSmall, quantity: String(SMALL) },
            { placementId: ground.rackBig, quantity: String(SENT - SMALL) },
          ].sort((x, y) => x.placementId.localeCompare(y.placementId)),
        );
        const codeOf: Record<string, string> = { [ground.rackSmall]: RACK_SMALL, [ground.rackBig]: RACK_BIG };

        await openTransfer(page, g.transfer, "Processed");
        await expect(page.getByTestId("transfer-detail-pick-hint")).toBeVisible();
        // The page's lines are a table of their own now (transfer-lines-card is gone with the restock page's shape).
        await expect(page.getByTestId("transfer-lines-table").getByRole("columnheader", { name: "Pick from" })).toBeVisible();
        // the-warehouse-detail-reads-a-problem-in-badges-and-a-place-as-a-pill: a pill per rack, its units in a circle.
        await picksAre(
          page,
          String(item.id),
          picks.map((p) => ({ code: codeOf[p.placementId]!, units: p.quantity })),
        );
      });

      await seller.close();
    });
  }
});

// ── 36 · Warehouse 1, two created, both ticked — one walk ───────────────────────────────────────────────────────────
//
// docs/acceptances/inventory/warehouse_transfer.md, section *send several*, given 36 (when *process transfer*), as its ONE
// role warehouse:owner. several-transfers-are-picked-in-one-walk (docs/technical/frontend/warehouse_transfer_decision.md):
// on Keluar a transfer just opened has a box; the BulkBar's *Ambil* (Pick) opens ONE pick list for the ticked ones
// (`/inventories/transfer/pick?ids=a,b`), the product counted there once for both; the button under the list marks the
// ticked ones Processed — each by its own WarehouseTransferProcess call (the long way, each answering for itself).
// Seed words: Warehouse 1 = warehouse A, Warehouse 2 = warehouse B, Rack 1 = the small rack, Rack 2 = the big one, and
// Product 1 = this given's own product of S's — its own restock: 2 on Rack 1, 6 on Rack 2. Two transfers of it A → B,
// 2 units then 3, so the out-leg (the fewest first) takes the first's from Rack 1 and the second's from Rack 2.
//   then: one pick list names the racks of both — read on the list the when walks, BEFORE it is marked (a marked
//         transfer is left out of the walk, its racks leave the list): the one address names both; the details read
//         2 transfers over 2 racks; Product (the view it opens on) has Product 1 once, for 2 transfers, a pill per rack
//         with both transfers' units summed; Per Transfer gives each transfer's card exactly the racks its own picks
//         carry (WarehouseTransferDetail).
//   then: both transfers status process — the button under the list (*Processed ②*) sends one process call per
//         transfer, both OK; on the
//         list each is left out, Processed; back on Keluar each row reads Processed and its box is off; each transfer's
//         own record is in process and its page reads Processed, the trail's step by the role's person.

const C36 = "Warehouse 1 · status: created · 2 transfers to Warehouse 2 · Product 1 on Rack 1 and Rack 2 · both ticked";
const ON_RACK_1 = 2; // Product 1 on Rack 1 (the small rack) — fewer, so taken first
const ON_RACK_2 = 6; // Product 1 on Rack 2 (the big rack)
const SENT_36 = [2, 3]; // the first transfer empties Rack 1, the second takes from Rack 2

type RackTake = { rack: string; units: number };

const g36 = { product: { id: "", code: "", name: "" } as Product, transfers: [] as string[] };

// The racks a card names — exactly these pills (RackStack: `<prefix>-<rack>`, its name `-name` and units `-count` under
// the same prefix, so those are skipped), each its rack's code and its units.
async function pillsAre(scope: Locator, prefix: string, takes: RackTake[]) {
  const codeOf: Record<string, string> = { [ground.rackSmall]: RACK_SMALL, [ground.rackBig]: RACK_BIG };
  await expect(scope.locator(`[data-testid^='${prefix}-']:not([data-testid$='-name']):not([data-testid$='-count'])`)).toHaveCount(
    takes.length,
  );
  for (const take of takes) {
    const pill = scope.getByTestId(`${prefix}-${take.rack}`);
    await expect(pill).toHaveAttribute("data-rack-code", codeOf[take.rack]!);
    await expect(pill).toHaveAttribute("data-quantity", String(take.units));
    await expect(pill.getByTestId(`${prefix}-${take.rack}-count`)).toHaveText(String(take.units));
  }
}

test.describe(`warehouse:owner wants to send several transfers (${C36})`, () => {
  const r = WAREHOUSE[0];

  // The given's own Product 1, its own restock onto Rack 1 and Rack 2, and its two transfers — still created.
  test.beforeAll(async () => {
    test.setTimeout(120_000);
    const p = await product("36");
    const restock = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: ground.seller,
      warehouseId: ground.whA,
      financeAccountId: ground.restockAccount,
      items: [{ productId: p.id, productCode: p.code, name: p.name, count: ON_RACK_1 + ON_RACK_2, total: (ON_RACK_1 + ON_RACK_2) * PRICE }],
    });
    await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
      teamId: ground.whA,
      requestId: restock.request.id,
      lines: (restock.request.items as { id: string; count: string }[]).map((i) => ({
        itemId: i.id,
        receivedCount: i.count,
        placements: [
          { placementId: ground.rackSmall, quantity: String(ON_RACK_1) },
          { placementId: ground.rackBig, quantity: String(ON_RACK_2) },
        ],
      })),
    });
    g36.product = p;
    g36.transfers = [];
    for (const count of SENT_36) {
      const made = await asRoot(`${T}WarehouseTransferCreate`, {
        teamId: ground.seller,
        fromWarehouseId: ground.whA,
        toWarehouseId: ground.whB,
        lines: [{ productId: p.id, count: String(count) }],
      });
      g36.transfers.push(String(made.transfer.id));
    }
  });

  test(`warehouse:owner process transfer (${C36})`, async ({ page }) => {
    const both = [...g36.transfers];
    const pid = g36.product.id;
    const token = await login(username(r), PASSWORD);

    // What each transfer carries — the racks the system chose at create (a-transfer-takes-from-the-sender-at-create).
    const carried: Record<string, RackTake[]> = {};
    for (const id of both) {
      const t = await detail(token, ground.whA, id);
      expect(t.status).toBe("WAREHOUSE_TRANSFER_STATUS_CREATED");
      const item = (t.items as Record<string, any>[])[0]!;
      carried[id] = (item.picks as { placementId: string; quantity: string }[]).map((p) => ({
        rack: String(p.placementId),
        units: Number(p.quantity),
      }));
    }
    // The given: Product 1 on Rack 1 and Rack 2 — between them the two transfers take from both.
    expect([...new Set(both.flatMap((id) => carried[id]!.map((p) => p.rack)))].sort(), JSON.stringify(carried)).toEqual(
      [ground.rackSmall, ground.rackBig].sort(),
    );

    // The given: A's person on Keluar — both rows just opened, both ticked; the card counts them.
    await signInAs(page, username(r), PASSWORD, ground.whA);
    await page.goto("/inventories/transfer?direction=outgoing");
    await expect(page.getByTestId("transfer-page")).toBeVisible();
    for (const id of both) {
      await expect(page.getByTestId(`transfer-row-${id}`).getByTestId(/^transfer-status-/)).toHaveText("Created");
      await page.getByTestId(`transfer-pick-${id}`).click();
      await expect(page.getByTestId(`transfer-pick-${id}`).locator("input")).toBeChecked();
    }
    await expect(page.getByTestId("transfer-bulk-count")).toHaveText("2 selected");

    // THE WHEN — the card's Pick: ONE pick list for both, no dialog.
    await page.getByTestId("transfer-bulk-pick").click();
    await expect(page).toHaveURL(/\/inventories\/transfer\/pick\?/);
    await expect(page.getByTestId("pick-order-page")).toBeVisible({ timeout: 15_000 });
    for (const id of both) await expect(page.getByTestId(`pick-order-row-${id}`)).toBeVisible();

    // Read on the list the when walks, before it is marked: once marked, a transfer is left out and its racks go.
    await test.step("then: one pick list names the racks of both", async () => {
      const asked = (new URL(page.url()).searchParams.get("ids") ?? "").split(",").filter(Boolean);
      expect([...asked].sort()).toEqual([...both].sort());
      await expect(page.getByTestId("pick-details-orders")).toHaveText("2");
      await expect(page.getByTestId("pick-details-racks")).toHaveText("2");

      // Product, the view it opens on: Product 1 once, for both transfers, each rack once with both transfers' units.
      await expect(page.getByTestId("pick-view-product")).toHaveAttribute("data-state", "checked");
      const card = page.getByTestId(`pick-line-${pid}`);
      await expect(card).toContainText("for 2 transfers");
      const summed = new Map<string, number>();
      for (const take of both.flatMap((id) => carried[id]!)) summed.set(take.rack, (summed.get(take.rack) ?? 0) + take.units);
      await pillsAre(card, `pick-shelf-${pid}`, [...summed].map(([rack, units]) => ({ rack, units })));

      // Per Transfer: each transfer's card names exactly the racks its own picks carry.
      await page.getByTestId("pick-view-awb").click();
      await expect(page.getByTestId("pick-view-awb")).toHaveAttribute("data-state", "checked");
      for (const id of both) await pillsAre(page.getByTestId(`pick-awb-${id}`), `pick-awb-shelf-${id}-${pid}`, carried[id]!);
      await page.getByTestId("pick-view-product").click();
      await expect(page.getByTestId("pick-view-product")).toHaveAttribute("data-state", "checked");
    });

    // THE WHEN, on: the product counted by hand once for both (Fill), each transfer ticked once fulfilled, and the button
    // under the list — one process call per transfer, each answering for itself. The button reads its act and counts the
    // ticked ones in a circle (a-button-says-its-act-and-counts-in-a-circle — it read *Mark 2 Transfers Processed*).
    await page.getByTestId(`pick-line-fill-${pid}`).click();
    const mark = page.getByTestId("pick-order-set-packed");
    await expect(mark.getByTestId("pick-order-set-count")).toHaveCount(0);
    for (const id of both) {
      await expect(page.getByTestId(`pick-order-row-${id}`)).toHaveAttribute("data-fulfilled", "true");
      await page.getByTestId(`pick-order-check-${id}`).click();
    }
    await expect(mark).toContainText("Processed");
    await expect(mark.getByTestId("pick-order-set-count")).toHaveText("2");
    await expect(page.getByTestId("pick-order-set-note")).toContainText("can no longer cancel");
    const answers: PwResponse[] = [];
    page.on("response", (res) => {
      if (res.url().endsWith(`/warehouse.${T}WarehouseTransferProcess`)) answers.push(res);
    });
    await mark.click();
    await expect.poll(() => answers.length, { timeout: 15_000 }).toBe(2);

    await test.step("then: both transfers status process", async () => {
      for (const res of answers) expect(res.ok(), `WarehouseTransferProcess: ${res.status()}`).toBe(true);
      const sentFor = answers.map((res) => String((res.request().postDataJSON() as Record<string, unknown>).transferId));
      expect(sentFor.sort()).toEqual([...both].sort());

      // On the list: each marked one stays listed, left out of the walk, Processed beside it.
      for (const id of both) {
        await expect(page.getByTestId(`pick-order-left-out-${id}`)).toBeVisible();
        await expect(page.getByTestId(`pick-order-fulfilled-${id}`)).toContainText("Processed");
      }

      // Back where the list was opened — Keluar: each row Processed, its box off (nothing left to pick).
      await page.getByTestId("pick-order-back").click();
      await expect(page).toHaveURL(/\/inventories\/transfer(\?|$)/);
      await expect(page.getByTestId("transfer-page")).toBeVisible();
      for (const id of both) {
        await expect(page.getByTestId(`transfer-row-${id}`).getByTestId(/^transfer-status-/)).toHaveText("Processed");
        await expect(page.getByTestId(`transfer-pick-${id}`).locator("input")).toBeDisabled();
      }

      // Each transfer's own record and its page: in process, the trail's step Created → Processed by the role's person.
      for (const id of both) {
        const t = await detail(token, ground.whA, id);
        expect(t.status).toBe("WAREHOUSE_TRANSFER_STATUS_PROCESS");
        const log = (t.logs as Record<string, any>[]).find((l) => l.toStatus === "WAREHOUSE_TRANSFER_STATUS_PROCESS");
        expect(log, JSON.stringify(t.logs)).toBeTruthy();

        await openTransfer(page, id, "Processed");
        const step = page.getByTestId(`transfer-timeline-${log!.id}`);
        await expect(step.getByTestId(`transfer-timeline-${log!.id}-move`)).toContainText("Processed");
        await expect(step.getByTestId(`transfer-timeline-${log!.id}-by`)).toContainText(personName(r));
      }
    });
  });
});
