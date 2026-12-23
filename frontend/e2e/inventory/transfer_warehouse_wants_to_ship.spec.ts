import { expect, test } from "@playwright/test";
import type { Locator, Page, Response as PwResponse } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { asRoot, login, signInAs, today } from "../shared/metric_ground";

// warehouse:all wants to send a transfer — the checks behind docs/acceptances/inventory/warehouse_transfer.md, section
// *send*, givens 13–14 (when *ship transfer*). The givens name warehouse:all; each runs as ONE sample role,
// warehouse:owner (decision e2e-tests-one-role, #445 realign — who may act is the Go acceptance tests' job), signed in
// as a person of that role in warehouse A, shipping as a person does: the transfer's
// page › Ship › the dialog's fields › Ship. The thens the OTHER sides see are read by one role there: the selling team's
// owner, and warehouse B's floor staff (who matches the parcel at its door), each on a page of its own.
// transfer_warehouse_wants_to_process.spec.ts is the step before; transfer_wants_to_move_stock.spec.ts the transfer's end-to-end regression.
//
// Business rules (docs/business/inventory/warehouse_transfer_decision.md):
// - the-sender-enters-the-courier-at-ship — A's Ship asks for the courier, the tracking number and a photo of the
//   label, moving process → shipped.
// - a-transfer-may-travel-without-a-courier — all three are optional: a warehouse's own vehicle has none, still valid.
// - a-transfer-may-carry-a-tracking-number — `receipt` (the tracking number) and `receipt_file` (the label photo).
// - every-side-of-a-transfer-opens-its-label-photo — A, B and the owning selling team open it, through
//   WarehouseTransferLabelPhoto.
// - every-transfer-status-change-is-logged — the ship is a step of the transfer's trail.
//
// GROUND (beforeAll, as root, through the API from the test runner): a selling team S with a selling:owner and an
// operational account paying the restock; warehouse A with a person per role and a rack; warehouse B with a
// warehouse:staff. Per role a product of S's with 4 on A's rack, and two transfers of 1 of it A → B, no shipping cost,
// already processed by A — one for each given.
//   13  then: status shipped — the page's status Shipped, Ship gone, the role's own WarehouseTransferDetail, and the
//             trail's step Process → Shipped by the role's person.
//       then: courier and tracking number shown to the selling team and warehouse B — on S's page and on B's page the
//             parcel card's Courier is the JNE badge and its Tracking number the one A typed.
//       then: label photo opens for the selling team and warehouse B — on both pages Open Photo mints the link
//             (WarehouseTransferLabelPhoto 200, naming A's file), a tab opens, and the link serves the photo A attached.
//   14  then: status shipped, without a courier — Ship with every field left empty: the request carries no courier,
//             tracking number or photo; the status reads Shipped (the trail's step by the role's person), and A's and
//             S's pages read no courier (—), no tracking number (—) and no photo of the label.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-transfer-ship-1";

const GIVEN = "warehouse:all wants to send a transfer";
const WHEN = "ship transfer";
// Given 20 (C13) in the split's seed names: Warehouse 1 = warehouse A (the sender), Warehouse 2 = warehouse B.
const C13 = "Warehouse 1 · status: process · courier · tracking number · label photo";
const C14 = "warehouse A · status: process · own vehicle · no courier, tracking number or label photo";

// ONE sample role (decision e2e-tests-one-role, #445 realign) — who may act is the Go acceptance tests' job.
const WAREHOUSE = [{ given: "warehouse:owner", role: "ROLE_WAREHOUSE_OWNER", key: "o" }] as const;
type Role = (typeof WAREHOUSE)[number];

const STOCK = 4;
const PRICE = 10_000;
const COURIER = "jne";

const WH = {
  a: { name: `E2E Transfer Ship A ${SUFFIX}`, code: `XSWA${SUFFIX}` },
  b: { name: `E2E Transfer Ship B ${SUFFIX}`, code: `XSWB${SUFFIX}` },
};
const RACK = `xs-r-${SUFFIX}`;
const username = (r: Role) => `xts${r.key}${SUFFIX}`;
const personName = (r: Role) => `Transfer Ship ${r.key} ${SUFFIX}`;
const SELLER_OWNER = `xtsso${SUFFIX}`;
const B_STAFF = `xtsbs${SUFFIX}`;
const tracking = (r: Role) => `JXS${r.key.toUpperCase()}${SUFFIX}`;
const labelName = (r: Role) => `transfer-ship-label-${r.key}-${SUFFIX}.png`;

// A real 1×1 PNG — the label photo.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

interface Product {
  id: string;
  code: string;
  name: string;
}

const ground = {
  seller: "",
  whA: "",
  whB: "",
  rack: "",
  restockAccount: "",
  category: "",
  r: {} as Record<string, { product: Product; t13: string; t14: string }>,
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
  const name = `Kaos Kirim ${tag} ${SUFFIX}`;
  const made = (
    await asRoot("product.v1.ProductService/ProductCreate", {
      teamId: ground.seller,
      productCodePart: `S${tag}${SUFFIX}`,
      name,
      categoryId: ground.category,
    })
  ).product;

  return { id: String(made.id), code: made.productCode, name };
}

const T = "inventory.v1.WarehouseTransferService/";

test.describe.configure({ timeout: 150_000 });

test.beforeAll(async () => {
  test.setTimeout(240_000);

  ground.seller = await team(`E2E Transfer Ship Seller ${SUFFIX}`, `XSSL${SUFFIX}`, "TEAM_TYPE_SELLING");
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.seller,
    username: SELLER_OWNER,
    password: PASSWORD,
    name: `Transfer Ship Seller ${SUFFIX}`,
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
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.whB,
    username: B_STAFF,
    password: PASSWORD,
    name: `Transfer Ship B staff ${SUFFIX}`,
    role: "ROLE_WAREHOUSE_STAFF",
  });
  ground.rack = String((await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.whA, code: RACK, name: RACK })).rack.id);
  ground.category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E Transfer Ship ${SUFFIX}` })).category.id);

  // The account that pays the restock — any active account pays (any-active-account-pays).
  ground.restockAccount = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground.seller,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E transfer ship restock ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-XTS-R-${SUFFIX}`,
        openingBalance: 10_000_000,
        openingOn: today(),
      })
    ).account.id,
  );

  const products: Record<string, Product> = {};
  for (const r of WAREHOUSE) products[r.key] = await product(r.key.toUpperCase());

  // One restock onto A's rack: each role's product, 4 of it.
  const restock = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground.seller,
    warehouseId: ground.whA,
    financeAccountId: ground.restockAccount,
    items: WAREHOUSE.map((r) => {
      const p = products[r.key]!;
      return { productId: p.id, productCode: p.code, name: p.name, count: STOCK, total: STOCK * PRICE };
    }),
  });
  await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.whA,
    requestId: restock.request.id,
    lines: (restock.request.items as { id: string; count: string }[]).map((i) => ({
      itemId: i.id,
      receivedCount: i.count,
      placements: [{ placementId: ground.rack, quantity: String(STOCK) }],
    })),
  });

  // Per role two transfers of 1 unit A → B, processed by A — the givens' "status: process".
  const processed = async (p: Product) => {
    const made = await asRoot(`${T}WarehouseTransferCreate`, {
      teamId: ground.seller,
      fromWarehouseId: ground.whA,
      toWarehouseId: ground.whB,
      lines: [{ productId: p.id, count: "1" }],
    });
    const id = String(made.transfer.id);
    await asRoot(`${T}WarehouseTransferProcess`, { teamId: ground.whA, transferId: id });

    return id;
  };
  for (const r of WAREHOUSE) {
    const p = products[r.key]!;
    ground.r[r.key] = { product: p, t13: await processed(p), t14: await processed(p) };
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

// Ship on the transfer's page: the dialog's fields filled as `fill` says, then its Ship. Returns what was sent.
async function shipIt(page: Page, transfer: string, fill?: (dialog: Locator) => Promise<void>) {
  await page.getByTestId(`transfer-action-ship-${transfer}`).click();
  const dialog = page.getByRole("alertdialog", { name: `Ship Transfer #${transfer}` });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("transfer-ship-courier")).toBeVisible();
  await expect(dialog.getByTestId("transfer-ship-tracking")).toBeVisible();
  await expect(dialog.getByTestId("transfer-ship-label")).toBeVisible();
  if (fill) await fill(dialog);

  const answer = page.waitForResponse((res) => res.url().includes(`${T}WarehouseTransferShip`));
  await dialog.getByTestId("confirm-action").click();
  const res = await answer;
  expect(res.ok(), `WarehouseTransferShip: ${res.status()}`).toBe(true);
  await expect(dialog).toBeHidden();

  return res.request().postDataJSON() as Record<string, any>;
}

async function detail(token: string, teamId: string, transfer: string) {
  const res = await send(token, `${T}WarehouseTransferDetail`, { teamId, transferId: transfer });
  expect(res.status, JSON.stringify(res.json)).toBe(200);

  return res.json.transfer as Record<string, any>;
}

// The trail's step Process → Shipped, by the role's person.
async function shippedStep(page: Page, token: string, transfer: string, r: Role) {
  const t = await detail(token, ground.whA, transfer);
  expect(t.status).toBe("WAREHOUSE_TRANSFER_STATUS_SHIPPED");
  const log = (t.logs as Record<string, any>[]).find((l) => l.toStatus === "WAREHOUSE_TRANSFER_STATUS_SHIPPED");
  expect(log, JSON.stringify(t.logs)).toBeTruthy();

  const step = page.getByTestId(`transfer-timeline-${log!.id}`);
  await expect(step).toBeVisible();
  await expect(step.getByTestId(`transfer-timeline-${log!.id}-move`)).toContainText("Processed");
  await expect(step.getByTestId(`transfer-timeline-${log!.id}-move`)).toContainText("Shipped");
  await expect(step.getByTestId(`transfer-timeline-${log!.id}-by`)).toContainText(personName(r));

  return t;
}

// Open Photo on a side's page: the link is minted by inventory for A's file, a tab opens, and the link serves the photo.
async function photoOpens(page: Page, r: Role) {
  const button = page.getByTestId("transfer-detail-label-photo-open");
  await expect(button).toBeVisible();
  // Headless Chromium's popup never settles, so the answer that minted the link is read beside the tab opening.
  const [answer, popup] = await Promise.all([
    page.waitForResponse((res) => res.url().endsWith(`/warehouse.${T}WarehouseTransferLabelPhoto`)),
    page.waitForEvent("popup"),
    button.click(),
  ]);
  expect(answer.status()).toBe(200);
  const body = (await answer.json()) as { url: string; expiresAtUnix: string };
  expect(String(body.url)).toContain(labelName(r));
  expect(Number(body.expiresAtUnix)).toBeGreaterThan(Date.now() / 1000);
  await popup.close();

  // The link serves the very photo A attached.
  const file = await fetch(body.url);
  expect(file.status, `GET label photo: ${file.status}`).toBe(200);
  expect(Buffer.from(await file.arrayBuffer()).equals(PNG)).toBe(true);
}

// ── 13 · warehouse A, process, by courier ───────────────────────────────────────────────────────────────────────────

test.describe(`${GIVEN} (${C13})`, () => {
  for (const r of WAREHOUSE) {
    test(`${r.given} ${WHEN} (${C13})`, async ({ page, browser }) => {
      const g = ground.r[r.key]!;
      const token = await login(username(r), PASSWORD);

      // The other two sides, on pages of their own: before the ship no courier is named.
      const seller = await browser.newPage();
      await signInAs(seller, SELLER_OWNER, PASSWORD, ground.seller);
      await openTransfer(seller, g.t13, "Processed");
      await expect(seller.getByTestId("transfer-detail-courier")).toContainText("Not shipped yet");
      const whB = await browser.newPage();
      await signInAs(whB, B_STAFF, PASSWORD, ground.whB);
      await openTransfer(whB, g.t13, "Processed");
      await expect(whB.getByTestId("transfer-detail-side")).toHaveText("Incoming");

      // The given: A's person opens the transfer — outgoing, in process, Ship its next act.
      await signInAs(page, username(r), PASSWORD, ground.whA);
      await openTransfer(page, g.t13, "Processed");
      await expect(page.getByTestId("transfer-detail-side")).toHaveText("Outgoing");

      // THE WHEN — Ship, with the courier, the tracking number and a photo of the label.
      const sent = await shipIt(page, g.t13, async (dialog) => {
        await dialog.getByTestId("transfer-ship-courier").getByRole("combobox").click();
        await page.getByTestId(`shipment-channel-option-${COURIER}`).click();
        await dialog.getByTestId("transfer-ship-tracking").fill(tracking(r));
        // an-upload-the-owner-names-is-a-drop-box: the label photo is a drop box (ReceiptDropField `transfer-ship-label`)
        // — the file goes into its hidden input `-input`; the attached file's name is its `-name`.
        await dialog
          .getByTestId("transfer-ship-label-input")
          .setInputFiles({ name: labelName(r), mimeType: "image/png", buffer: PNG });
        await expect(dialog.getByTestId("transfer-ship-label-name")).toContainText(labelName(r));
      });
      expect(Number(sent.shipmentId ?? 0), JSON.stringify(sent)).toBeGreaterThan(0);
      expect(sent.receipt).toBe(tracking(r));
      expect(String(sent.receiptFile ?? ""), JSON.stringify(sent)).not.toBe("");

      await test.step("then: status shipped", async () => {
        await expect(page.getByTestId("transfer-detail-status")).toHaveText("Shipped");
        await expect(page.getByTestId(`transfer-action-ship-${g.t13}`)).toHaveCount(0);

        await openTransfer(page, g.t13, "Shipped");
        const t = await shippedStep(page, token, g.t13, r);
        expect(String(t.shipmentId)).toBe(String(sent.shipmentId));
        expect(t.receipt).toBe(tracking(r));
        expect(String(t.receiptFile)).toBe(String(sent.receiptFile));
      });

      await test.step("then: courier and tracking number shown to the selling team and warehouse B", async () => {
        for (const side of [seller, whB]) {
          await openTransfer(side, g.t13, "Shipped");
          await expect(side.getByTestId("transfer-detail-courier").getByTestId(`shipment-channel-badge-${COURIER}`)).toBeVisible();
          await expect(side.getByTestId("transfer-detail-tracking")).toContainText(tracking(r));
        }
      });

      await test.step("then: label photo opens for the selling team and Warehouse 2", async () => {
        for (const side of [seller, whB]) {
          await openTransfer(side, g.t13, "Shipped");
          await photoOpens(side, r);
        }
      });

      await seller.close();
      await whB.close();
    });
  }
});

// ── 14 · warehouse A, process, own vehicle ──────────────────────────────────────────────────────────────────────────

test.describe(`${GIVEN} (${C14})`, () => {
  for (const r of WAREHOUSE) {
    test(`${r.given} ${WHEN} (${C14})`, async ({ page, browser }) => {
      const g = ground.r[r.key]!;
      const token = await login(username(r), PASSWORD);

      await signInAs(page, username(r), PASSWORD, ground.whA);
      await openTransfer(page, g.t14, "Processed");
      await expect(page.getByTestId("transfer-detail-side")).toHaveText("Outgoing");

      // THE WHEN — Ship with every field left empty: no courier, no tracking number, no photo.
      const sent = await shipIt(page, g.t14);
      expect(String(sent.shipmentId ?? "0"), JSON.stringify(sent)).toBe("0");
      expect(sent.receipt ?? "").toBe("");
      expect(sent.receiptFile ?? "").toBe("");

      await test.step("then: status shipped, without a courier", async () => {
        await expect(page.getByTestId("transfer-detail-status")).toHaveText("Shipped");
        await expect(page.getByTestId(`transfer-action-ship-${g.t14}`)).toHaveCount(0);

        await openTransfer(page, g.t14, "Shipped");
        const t = await shippedStep(page, token, g.t14, r);
        expect(String(t.shipmentId ?? "0")).toBe("0");
        expect(t.receipt ?? "").toBe("");
        expect(t.receiptFile ?? "").toBe("");

        // A's page and the selling team's: shipped, and no courier, tracking number or photo named.
        const seller = await browser.newPage();
        await signInAs(seller, SELLER_OWNER, PASSWORD, ground.seller);
        for (const side of [page, seller]) {
          await openTransfer(side, g.t14, "Shipped");
          await expect(side.getByTestId("transfer-detail-courier").getByTestId("shipment-channel-badge-none")).toBeVisible();
          // Both pages in their restock page's shape (TransferTitleRow — the selling team's too since
          // the-selling-transfer-page-reads-as-the-restock-page): the tracking number sits under the transfer's number only
          // once there is one — none is drawn, where the old parcel card wrote "—".
          await expect(side.getByTestId("transfer-detail-tracking")).toHaveCount(0);
          await expect(side.getByTestId("transfer-detail-label-photo")).toContainText("No photo of the label");
          await expect(side.getByTestId("transfer-detail-label-photo-open")).toHaveCount(0);
        }
        await seller.close();
      });
    });
  }
});

// ── 37 · Warehouse 1, two processed, a label scanned for each ───────────────────────────────────────────────────────
//
// docs/acceptances/inventory/warehouse_transfer.md, section *send several*, given 37 (when *ship transfer*), as its ONE
// role warehouse:owner, through the transfer list's scan tab (docs/technical/frontend/warehouse_transfer_decision.md —
// it was Keluar's *Scan to Ship* dialog, boxes-are-shipped-by-scanning-their-labels, 🔄 replaced):
// - scanned-boxes-sort-themselves-by-status: *Scan Boxes* (Pindai Paket), the list's third tab, takes the boxes in hand.
//   A scan (a burst of keys and Enter, no field) finds its transfer by its tracking number, else by the transfer's own
//   number — a transfer has no label before it ships, so each box goes in by its #number; the list groups itself by
//   direction and status, a scanned one ticked, and each status acts on what is ticked in it.
// - a-bulk-act-answers-box-by-box: the status's Ship is a DIALOG with a card per box — each box's tracking number typed
//   or scanned into its own field (the first has the focus and Enter moves on to the next, so a gun fills them in a
//   row), one courier for all, one ship call per transfer; with every box done the dialog closes.
// Seed words: Warehouse 1 = warehouse A, Warehouse 2 = warehouse B; the given's own product of S's (its own restock, 2
// onto A's rack) and its own two transfers of 1 unit A → B, processed by A.
//   then: both transfers status shipped — the dialog's Ship sends one ship call per transfer, both OK; every box done,
//         the dialog closes (*2 transfers shipped*); on the scan tab both moved by themselves to Outgoing - Shipped,
//         nothing left to ship; on Keluar each row reads Shipped; each transfer's own record is shipped and its page
//         reads Shipped, the trail's step Processed → Shipped by the role's person.
//   then: each transfer with the tracking number scanned for it — each call carried its own box's label; the scan tab's
//         row, Keluar's row, the transfer's own record and its page each name that label, the other's nowhere.
//   then: courier on both — both calls carried the one courier picked (JNE); each record holds it; the scan tab names
//         each box by it (*#id - JNE*, where it named the warehouse it leaves), and each transfer's page and Keluar row
//         show the JNE badge.

const C37 = "Warehouse 1 · status: process · 2 transfers · courier · a label scanned for each";
// Two labels, different, unique to the run — the first box's in the dialog and the second's.
const LABELS_37 = [`JXS37A${SUFFIX}`, `JXS37B${SUFFIX}`] as const;

const g37 = { transfers: [] as string[] };

// A HANDHELD SCANNER on the scan tab — no field (useScannerEvents): the code as a burst of keys and Enter, heard by the
// whole window from whatever is focused. Sent in one go from the page, so a busy runner's gap between two keys (over
// 100 ms starts the code again) can never split the burst (order_warehouse_wants_to_confirm.spec.ts's scanItem).
async function scanLabel(page: Page, code: string) {
  await page.evaluate((c) => {
    const target = document.activeElement instanceof HTMLElement ? document.activeElement : document.body;
    for (const key of [...c, "Enter"]) target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  }, code);
}

test.describe(`warehouse:owner wants to send several transfers (${C37})`, () => {
  const r = WAREHOUSE[0];

  // The given's own product, its own restock onto A's rack, and its two transfers — processed by A.
  test.beforeAll(async () => {
    test.setTimeout(120_000);
    const p = await product("37");
    const restock = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: ground.seller,
      warehouseId: ground.whA,
      financeAccountId: ground.restockAccount,
      items: [{ productId: p.id, productCode: p.code, name: p.name, count: 2, total: 2 * PRICE }],
    });
    await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
      teamId: ground.whA,
      requestId: restock.request.id,
      lines: (restock.request.items as { id: string; count: string }[]).map((i) => ({
        itemId: i.id,
        receivedCount: i.count,
        placements: [{ placementId: ground.rack, quantity: "2" }],
      })),
    });
    g37.transfers = [];
    for (let i = 0; i < 2; i++) {
      const made = await asRoot(`${T}WarehouseTransferCreate`, {
        teamId: ground.seller,
        fromWarehouseId: ground.whA,
        toWarehouseId: ground.whB,
        lines: [{ productId: p.id, count: "1" }],
      });
      const id = String(made.transfer.id);
      await asRoot(`${T}WarehouseTransferProcess`, { teamId: ground.whA, transferId: id });
      g37.transfers.push(id);
    }
  });

  test(`warehouse:owner ship transfer (${C37})`, async ({ page, browser }) => {
    const token = await login(username(r), PASSWORD);
    const both = [...g37.transfers];
    // The label given to each box, by transfer — in the dialog's own order of its cards.
    const scanned: Record<string, string> = {};

    // Keluar and each transfer's page are read on a second page of the same person: the scan tab keeps what was scanned
    // only while its page stays open (scanned-boxes-sort-themselves-by-status — *kept while the page is open*).
    const look = await browser.newPage();
    await signInAs(look, username(r), PASSWORD, ground.whA);

    // The given: A's person on Keluar — both rows processed, waiting to ship.
    await signInAs(page, username(r), PASSWORD, ground.whA);
    await page.goto("/inventories/transfer?direction=outgoing");
    await expect(page.getByTestId("transfer-page")).toBeVisible();
    for (const id of both) {
      await expect(page.getByTestId(`transfer-row-${id}`).getByTestId(/^transfer-status-/)).toHaveText("Processed");
    }

    // THE WHEN — the Scan Boxes tab: each box scanned in by its transfer's own number (no label yet). Both land under
    // Outgoing - Processed, ticked, with no number; the status's Ship counts them in its circle.
    await page.getByTestId("transfer-direction-scan").click();
    await expect(page.getByTestId("transfer-scan")).toBeVisible();
    await expect(page.getByTestId("transfer-scan-hint")).toBeVisible();
    const waiting = page.getByTestId("transfer-scan-group-outgoing-process");
    for (const id of both) {
      const row = waiting.getByTestId(`transfer-scan-row-${id}`);
      // A scan sent before the tab's ear is on is lost; one sent again for a box already in only says so.
      await expect(async () => {
        await scanLabel(page, `#${id}`);
        await expect(row).toBeVisible({ timeout: 3_000 });
      }).toPass({ timeout: 20_000 });
      await expect(row).toHaveAttribute("data-ticked", "true");
      await expect(row).toContainText("No number yet");
    }
    const act = waiting.getByTestId("transfer-scan-act-outgoing-process");
    // The act's name + its circle (a-button-says-its-act-and-counts-in-a-circle) — the circle read by its own id (#499).
    await expect(act).toContainText("Ship");
    await expect(act.getByTestId("transfer-scan-act-outgoing-process-count")).toHaveText("2");
    await act.click();

    // Bulk Ship: a card per box, each waiting, each with its tracking number's field, the first field focused. A gun
    // scans each label into the focused field and ends with Enter, which moves on to the next box's; one courier for all.
    const dialog = page.getByRole("alertdialog", { name: "Ship 2 Transfers" });
    await expect(dialog).toBeVisible();
    const cards = dialog.getByTestId(/^scanned-box-\d+$/);
    await expect(cards).toHaveCount(2);
    const order = await cards.evaluateAll((els) => els.map((el) => (el.getAttribute("data-testid") ?? "").replace("scanned-box-", "")));
    expect([...order].sort()).toEqual([...both].sort());
    for (const id of order) await expect(dialog.getByTestId(`scanned-box-step-${id}`)).toHaveAttribute("data-step", "waiting");
    for (const [i, id] of order.entries()) {
      scanned[id] = LABELS_37[i]!;
      const field = dialog.getByTestId(`ship-scan-number-${id}`);
      await expect(field).toBeFocused();
      await field.fill(scanned[id]!);
      await field.press("Enter");
    }
    await expect(dialog.getByTestId(/^ship-scan-same-/)).toHaveCount(0);
    await dialog.getByTestId("ship-scan-courier").getByRole("combobox").click();
    await page.getByTestId(`shipment-channel-option-${COURIER}`).click();
    const submit = dialog.getByTestId("confirm-action");
    await expect(submit).toHaveText("Ship");
    await expect(submit).toBeEnabled();
    const answers: PwResponse[] = [];
    page.on("response", (res) => {
      if (res.url().endsWith(`/warehouse.${T}WarehouseTransferShip`)) answers.push(res);
    });
    await submit.click();
    await expect.poll(() => answers.length, { timeout: 15_000 }).toBe(2);
    // What each call carried, by its transfer.
    const sent: Record<string, Record<string, any>> = {};
    for (const res of answers) {
      const body = res.request().postDataJSON() as Record<string, any>;
      sent[String(body.transferId)] = body;
    }

    await test.step("then: both transfers status shipped", async () => {
      for (const res of answers) expect(res.ok(), `WarehouseTransferShip: ${res.status()}`).toBe(true);
      expect(Object.keys(sent).sort()).toEqual([...both].sort());
      // Every box done, the dialog closes and says how many left (a-bulk-act-answers-box-by-box).
      await expect(dialog).toBeHidden();
      await expect(page.locator('[data-scope="toast"][data-part="root"]').filter({ hasText: "2 transfers shipped" })).toBeVisible();
      // The scan tab: each moved on to its next status by itself — both under Outgoing - Shipped, nothing left to ship.
      const gone = page.getByTestId("transfer-scan-group-outgoing-shipped");
      for (const id of both) await expect(gone.getByTestId(`transfer-scan-row-${id}`)).toBeVisible();
      await expect(page.getByTestId("transfer-scan-group-outgoing-process")).toHaveCount(0);
      await expect(page.getByTestId("transfer-scan-no-act-outgoing-shipped")).toBeVisible();

      // Keluar: each row Shipped.
      await look.goto("/inventories/transfer?direction=outgoing");
      await expect(look.getByTestId("transfer-page")).toBeVisible();
      for (const id of both) {
        await expect(look.getByTestId(`transfer-row-${id}`).getByTestId(/^transfer-status-/)).toHaveText("Shipped");
      }
      // Each transfer's own record and page: shipped, the trail's step Processed → Shipped by the role's person.
      for (const id of both) {
        await openTransfer(look, id, "Shipped");
        await shippedStep(look, token, id, r);
      }
    });

    await test.step("then: each transfer with the tracking number scanned for it", async () => {
      // Each call carried its own box's label.
      for (const id of both) expect(sent[id]!.receipt).toBe(scanned[id]);

      // The scan tab's row, then Keluar's, names its own label — not the other's.
      for (const id of both) {
        const other = both.find((x) => x !== id)!;
        await expect(page.getByTestId(`transfer-scan-receipt-${id}`)).toContainText(scanned[id]!);
        await expect(page.getByTestId(`transfer-scan-receipt-${id}`)).not.toContainText(scanned[other]!);
      }
      await look.goto("/inventories/transfer?direction=outgoing");
      await expect(look.getByTestId("transfer-page")).toBeVisible();
      for (const id of both) {
        const other = both.find((x) => x !== id)!;
        await expect(look.getByTestId(`transfer-receipt-${id}`)).toContainText(scanned[id]!);
        await expect(look.getByTestId(`transfer-receipt-${id}`)).not.toContainText(scanned[other]!);
      }
      for (const id of both) {
        const t = await detail(token, ground.whA, id);
        expect(t.receipt).toBe(scanned[id]);
        await openTransfer(look, id, "Shipped");
        await expect(look.getByTestId("transfer-detail-tracking")).toContainText(scanned[id]!);
      }
    });

    await test.step("then: courier on both", async () => {
      // Both calls carried the one courier picked.
      const channel = String(sent[both[0]!]!.shipmentId ?? "0");
      expect(Number(channel), JSON.stringify(sent)).toBeGreaterThan(0);
      for (const id of both) {
        expect(String(sent[id]!.shipmentId)).toBe(channel);
        const t = await detail(token, ground.whA, id);
        expect(String(t.shipmentId)).toBe(channel);
        // The scan tab names the box by its courier now — with none, it named the warehouse it leaves.
        await expect(page.getByTestId(`transfer-scan-name-${id}`)).toHaveText(`#${id} - JNE`);
        await openTransfer(look, id, "Shipped");
        await expect(look.getByTestId("transfer-detail-courier").getByTestId(`shipment-channel-badge-${COURIER}`)).toBeVisible();
      }
      await look.goto("/inventories/transfer?direction=outgoing");
      await expect(look.getByTestId("transfer-page")).toBeVisible();
      for (const id of both) {
        await expect(look.getByTestId(`transfer-row-${id}`).getByTestId(`shipment-channel-badge-${COURIER}`)).toBeVisible();
      }
    });

    await look.close();
  });
});
