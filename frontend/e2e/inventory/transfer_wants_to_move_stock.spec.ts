import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";
import { pickTeam } from "../shared/pickers";

// THE WAREHOUSE TRANSFER, END TO END (docs/business/inventory/warehouse_transfer.md) — the selling team moves its own
// stock from warehouse A to warehouse B: it opens the transfer on the form with a shipping cost paid from an operational
// account, A processes and ships it, and B counts it in with a courier's charge at the door.
//
// What it proves, beyond each screen:
//   · the stock MOVED — off A's rack, onto B's;
//   · the paying account went down by the shipping cost (a-transfers-shipping-posts-as-an-expense) — posted by
//     financial_account's listener from the transfer's event, so POLLED;
//   · the team balance shows the courier's charge as owed to B (the transfer fee) — posted by liability's listener from
//     the accept's event, so POLLED.
//
// ⚠ NAMED TO SORT AFTER orders.spec.ts AND statement_wants_to_read_day_by_day.spec.ts. The suite shares one database, orders.spec asserts the
// orders screen starts empty and counts stages over every team root can read; nothing here places an order, but the
// spec stays clear of that window anyway.
//
// Team 1 (root) plays the selling team that owns the goods; root owns both warehouses, so the team switch reaches each
// side. Every RPC seed goes through the real contract.

const SUFFIX = Date.now().toString().slice(-6);
const SKU = `TRF${SUFFIX}`;
const SHIPPING = 20_000;
const COURIER = 15_000;
const SENT = 4;
const STOCKED = 10;

const rp = (n: number) => `Rp ${n.toLocaleString("id-ID")}`;

async function login(page: Page, username: string, password: string) {
  await signIn(page, username, password);
}

// The real contract under the signed-in token; a refusal fails here, by name.
async function rpc<T = Record<string, unknown>>(page: Page, method: string, body: unknown): Promise<T> {
  return page.evaluate(
    async ([m, b, apiUrl]) => {
      const token =
        window.sessionStorage.getItem("warehouse_revamp.token") ??
        window.localStorage.getItem("warehouse_revamp.token");

      const res = await fetch(`${apiUrl}/warehouse.${m as string}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(b),
      });
      if (!res.ok) throw new Error(`${m as string}: ${res.status} ${await res.text()}`);

      return res.json();
    },
    [method, body, API_URL] as const,
  ) as Promise<T>;
}

// Work in the given team: the active team is per tab, in sessionStorage (TeamContext).
async function useTeam(page: Page, teamId: string) {
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamId);
}

const state = {
  whA: "",
  whB: "",
  codeA: `TA${SUFFIX}`,
  codeB: `TB${SUFFIX}`,
  rackA: "",
  rackB: "",
  product: "",
  account: "",
  transfer: "",
};

// What a rack says it holds of the product, read off its own page as that warehouse.
async function onRack(page: Page, warehouse: string, rack: string): Promise<string> {
  await useTeam(page, warehouse);
  await page.goto(`/inventories/racks/${rack}`);
  const cell = page.getByTestId("rack-detail-stock").getByTestId(`rack-stock-onhand-${state.product}`);
  await expect(cell).toBeVisible();

  return (await cell.innerText()).trim();
}

// The transfer's pick list, opened by its Pick (the-transfers-are-picked-on-the-orders-page): the product counted by
// hand (Fill — a-product-is-fulfilled-by-scan-or-by-hand), the transfer ticked once fulfilled, the button under the list
// marking it Processed — the call must process — then Back, to wherever Pick was pressed.
async function markOnPickList(page: Page, transfer: string) {
  await expect(page).toHaveURL(new RegExp(`/inventories/transfer/pick\\?ids=${transfer}(&|$)`));
  const row = page.getByTestId(`pick-order-row-${transfer}`);
  await expect(row).toBeVisible();
  await page.getByTestId(`pick-line-fill-${state.product}`).click();
  await expect(row).toHaveAttribute("data-fulfilled", "true");
  await page.getByTestId(`pick-order-check-${transfer}`).click();
  // a-button-says-its-act-and-counts-in-a-circle: the button reads its act, the count in a circle beside it (it read
  // *Mark 1 Transfer Processed*).
  const mark = page.getByTestId("pick-order-set-packed");
  await expect(mark).toContainText("Processed");
  await expect(mark.getByTestId("pick-order-set-count")).toHaveText("1");
  const answer = page.waitForResponse(
    (res) =>
      res.url().endsWith("/warehouse.inventory.v1.WarehouseTransferService/WarehouseTransferProcess") &&
      res.request().method() === "POST",
  );
  await mark.click();
  const res = await answer;
  expect(res.ok(), `WarehouseTransferProcess: ${res.status()}`).toBe(true);
  await expect(page.getByTestId(`pick-order-left-out-${transfer}`)).toBeVisible();
  await page.getByTestId("pick-order-back").click();
}

// A just-opened transfer's Pick on its own page — its one act, no dialog before it.
async function pickAndMark(page: Page, transfer: string) {
  await page.getByTestId(`transfer-action-pick-${transfer}`).click();
  await markOnPickList(page, transfer);
}

// HELD, a phone's block is SELECTED for the card over the list (a-held-card-is-selected; lib/useHold: a press kept past
// its long-press time) — pressed until `held` shows the hold was heard, then let go; the click that ends a hold is
// swallowed, so the block opens nothing. (A held block opened a sheet of its acts; a phone's acts are on the transfer's
// page now.)
async function holdBlock(block: Locator, held: () => Promise<void>): Promise<void> {
  const box = await block.boundingBox();
  expect(box, "the block is on screen").toBeTruthy();
  const at = { button: 0, clientX: box!.x + 12, clientY: box!.y + 12 };
  await block.dispatchEvent("pointerdown", { ...at, isPrimary: true });
  await held();
}

test.describe.configure({ mode: "serial" });

test("Transfer: two warehouses, stock at A, and an operational account to pay the trip", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const warehouse = async (code: string, name: string) =>
    (
      await rpc<{ team: { id: string } }>(page, "team.v1.TeamService/TeamCreate", {
        name,
        teamCode: code,
        type: "TEAM_TYPE_WAREHOUSE",
        ownerUserId: ROOT_USER_ID,
      })
    ).team.id;
  state.whA = await warehouse(state.codeA, `E2E Transfer A ${SUFFIX}`);
  state.whB = await warehouse(state.codeB, `E2E Transfer B ${SUFFIX}`);

  const rack = async (teamId: string, code: string) =>
    (await rpc<{ rack: { id: string } }>(page, "inventory.v1.RackService/RackCreate", { teamId, code, name: code })).rack
      .id;
  state.rackA = await rack(state.whA, "e2e-trf-a");
  state.rackB = await rack(state.whB, "e2e-trf-b");

  const category = await rpc<{ category: { id: string } }>(page, "category.v1.CategoryService/CategoryCreate", {
    name: `E2E Transfer ${SUFFIX}`,
  });
  const product = await rpc<{ product: { id: string; productCode: string } }>(page, "product.v1.ProductService/ProductCreate", {
    teamId: "1",
    productCodePart: SKU,
    name: "Kaos Pindah",
    categoryId: category.category.id,
  });
  state.product = product.product.id;

  // The account that pays the trip — any active one (any-active-account-pays). Opened at the shipping cost,
  // so it ends at 0 and root's team total is where it started for every spec that reads it.
  const account = await rpc<{ account: { id: string } }>(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
    teamId: "1",
    type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
    provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
    name: `E2E transfer ${SUFFIX}`,
    holderName: "E2E",
    accountNumber: `E2E-TRF-${SUFFIX}`,
    openingBalance: SHIPPING,
    openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
  });
  state.account = account.account.id;

  // Stock at A: a restock of ten at Rp 0, counted in onto A's rack. Rp 0 and no freight, so it moves no money.
  const restock = await rpc<{ request: { id: string; items: { id: string; count: string }[] } }>(
    page,
    "inventory.v1.RestockRequestService/RestockRequestCreate",
    {
      teamId: "1",
      warehouseId: state.whA,
      financeAccountId: state.account,
      items: [{ productId: state.product, productCode: product.product.productCode, name: "Kaos Pindah", count: STOCKED, total: 0 }],
    },
  );
  await rpc(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: state.whA,
    requestId: restock.request.id,
    lines: restock.request.items.map((item) => ({
      itemId: item.id,
      receivedCount: item.count,
      placements: [{ placementId: state.rackA, quantity: item.count }],
    })),
  });

  expect(await onRack(page, state.whA, state.rackA)).toBe(String(STOCKED));
});

test("Transfer: the team opens it on the form, paying the trip from the operational account", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await useTeam(page, "1");

  await page.goto("/inventories/transfer/new");
  await expect(page.getByTestId("transfer-form")).toBeVisible();

  // Both pickers list warehouses, so an option's testid is on the page twice — pickTeam clicks the open list's.
  await pickTeam(page, page.getByTestId("transfer-form-from"), state.codeA);
  await pickTeam(page, page.getByTestId("transfer-form-to"), state.codeB);

  await page.getByTestId("transfer-form-pick").click();
  await page.getByTestId(`product-picker-option-${state.product}`).click();
  await page.getByTestId("product-picker-confirm").click();
  await expect(page.getByTestId(`transfer-form-available-${state.product}`)).toContainText(String(STOCKED));
  await page.getByTestId(`transfer-form-count-${state.product}`).fill(String(SENT));

  await page.getByTestId("transfer-form-cost").fill(String(SHIPPING));
  await page.getByTestId("transfer-form-account").click();
  await page.getByTestId(`transfer-form-account-option-${state.account}`).click();

  await expect(page.getByTestId("transfer-form-submit")).toBeEnabled();
  await page.getByTestId("transfer-form-submit").click();

  await expect(page).toHaveURL(/\/inventories\/transfer\/\d+$/);
  state.transfer = /\/inventories\/transfer\/(\d+)$/.exec(page.url())![1]!;

  const detail = await rpc<{ transfer: { shipmentCost: number; financeAccountId: string; items: { count: string }[] } }>(
    page,
    "inventory.v1.WarehouseTransferService/WarehouseTransferDetail",
    { teamId: "1", transferId: state.transfer },
  );
  expect(detail.transfer.shipmentCost).toBe(SHIPPING);
  expect(detail.transfer.financeAccountId).toBe(state.account);
  expect(detail.transfer.items[0]!.count).toBe(String(SENT));
});

test("Transfer: A processes and ships it", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await useTeam(page, state.whA);

  // the-transfers-are-picked-on-the-orders-page: a just-opened transfer's one act is Pick — its pick list, no dialog;
  // counted there (Fill), ticked, and marked Processed by the button under the list; Back returns to the transfer.
  // (It was the page's Process and the dialog's confirm.)
  await page.goto(`/inventories/transfer/${state.transfer}`);
  await pickAndMark(page, state.transfer);
  await expect(page).toHaveURL(new RegExp(`/inventories/transfer/${state.transfer}$`));
  await expect(page.getByTestId(`transfer-action-ship-${state.transfer}`)).toBeVisible();

  await page.getByTestId(`transfer-action-ship-${state.transfer}`).click();
  await page.getByTestId("transfer-ship-tracking").fill(`JP${SUFFIX}`);
  await page.getByTestId("confirm-action").click();
  await expect(page.getByTestId(`transfer-action-ship-${state.transfer}`)).toBeHidden();

  // The goods LEFT A at ship (the outbound leg).
  expect(await onRack(page, state.whA, state.rackA)).toBe(String(STOCKED - SENT));
});

test("Transfer: B counts it in with the courier's charge — the stock is at B", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await useTeam(page, state.whB);

  // terima-transfer-is-the-restocks-accept-page: the count page is the restock's accept body (ReceiveBoxView), its line
  // keyed by the PRODUCT (it was keyed by the transfer's line, accept-line-<item>-arrived / -placements / -placement-0-qty,
  // with the charge typed in place as accept-charge-amount / -note).
  const detail = await rpc<{ transfer: { items: { productId: string }[] } }>(
    page,
    "inventory.v1.WarehouseTransferService/WarehouseTransferDetail",
    { teamId: state.whB, transferId: state.transfer },
  );
  const pid = String(detail.transfer.items[0]!.productId);
  expect(pid, "the transfer's one line is the product").toBe(state.product);

  await page.goto(`/inventories/transfer/${state.transfer}/accept`);
  await expect(page.getByTestId("accept-page")).toBeVisible();
  await expect(page.getByTestId(`accept-ordered-${pid}-pcs`)).toHaveText(`${SENT} pcs`);

  await page.getByTestId(`accept-received-${pid}`).fill(String(SENT));
  // The first placement row follows the good units: only its rack is chosen (inline list — the option is in its row).
  const place = page.getByTestId(`accept-placement-${pid}-0`);
  await place.getByTestId("rack-select").click();
  await place.getByTestId(`rack-select-option-${state.rackB}`).click();
  await expect(page.getByTestId(`accept-placement-qty-${pid}-0`)).toHaveValue(String(SENT));
  await expect(page.getByTestId(`accept-balanced-${pid}`)).toBeVisible();

  // the-accept-cod-is-its-info-and-a-button: Add opens the charge's dialog (portalled), Save writes it to the page.
  await page.getByTestId("accept-courier-add").click();
  const charge = page.getByTestId("accept-courier-dialog");
  await expect(charge).toBeVisible();
  await page.getByTestId("accept-courier-charge").fill(String(COURIER));
  await page.getByTestId("accept-courier-note").fill("courier at the door");
  await page.getByTestId("accept-courier-save").click();
  await expect(charge).toHaveCount(0);
  await expect(page.getByTestId("accept-courier-owed")).toHaveText(rp(COURIER));

  await expect(page.getByTestId("accept-submit")).toBeEnabled();
  await page.getByTestId("accept-submit").click();
  await page.getByTestId("confirm-action").click();
  await expect(page).toHaveURL(new RegExp(`/inventories/transfer/${state.transfer}$`));

  expect(await onRack(page, state.whB, state.rackB)).toBe(String(SENT));
  expect(await onRack(page, state.whA, state.rackA)).toBe(String(STOCKED - SENT));
});

// The money travels by event: inventory publishes, the Pub/Sub emulator pushes to the e2e API, the listeners post —
// so both are re-read until they land.
test("Transfer: the paying account dropped by the shipping cost", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await useTeam(page, "1");

  await expect(async () => {
    await page.goto(`/financial-accounts/${state.account}`);
    await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(0), { timeout: 3_000 });
  }).toPass({ timeout: 45_000 });
});

test("Transfer: the team balance shows the transfer fee owed to B", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await useTeam(page, "1");

  // Team 1 OWES B the courier's charge B paid at its door — the Payable column of B's row.
  await expect(async () => {
    await page.goto("/liability");
    const row = page.getByTestId(`liability-row-${state.whB}`);
    await expect(row).toContainText(rp(COURIER), { timeout: 3_000 });
  }).toPass({ timeout: 45_000 });

  // A is owed nothing: A paid nothing at its door.
  await expect(page.getByTestId(`liability-row-${state.whA}`)).toHaveCount(0);
});

// every-side-of-a-transfer-opens-its-label-photo — A ships a second transfer WITH a photo of the label (A's own upload,
// an order receipt), and every side opens it through WarehouseTransferLabelPhoto: B's floor STAFF, created here with
// that one role, matching the parcel at its door, and the owning selling team (team 1). A fourth team — a third
// warehouse root owns — is refused NotFound. Nothing is shared: as the document's owner, B still reads NotFound.
test("Transfer: every side opens the label photo, a fourth team is refused", async ({ page }) => {
  const STAFF = `e2etrfstaff${SUFFIX}`;
  const PASSWORD = "e2e-trf-photo-1";

  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const requested = await rpc<{ uploadUrl: string; method: string; headers?: Record<string, string>; uploadToken: string }>(
    page,
    "document.v1.DocumentService/RequestUpload",
    {
      teamId: state.whA,
      filename: "transfer-label.png",
      contentType: "image/png",
      sizeBytes: "70",
      resourceType: "DOCUMENT_RESOURCE_TYPE_ORDER_RECEIPT",
    },
  );
  const put = await page.evaluate(
    async ([url, method, headers]) => {
      const png = Uint8Array.from(
        atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="),
        (c) => c.charCodeAt(0),
      );
      const res = await fetch(url as string, { method: method as string, headers: headers as Record<string, string>, body: png });
      return res.status;
    },
    [requested.uploadUrl, requested.method, requested.headers ?? {}] as const,
  );
  expect(put).toBeLessThan(300);
  const confirmed = await rpc<{ document: { id: string } }>(page, "document.v1.DocumentService/ConfirmUpload", {
    uploadToken: requested.uploadToken,
  });
  const documentId = String(confirmed.document.id);

  // One unit, no cost — it moves no money, so the account and balance checks above stay true.
  const created = await rpc<{ transfer: { id: string } }>(page, "inventory.v1.WarehouseTransferService/WarehouseTransferCreate", {
    teamId: "1",
    fromWarehouseId: state.whA,
    toWarehouseId: state.whB,
    lines: [{ productId: state.product, count: "1" }],
  });
  const transfer = created.transfer.id;
  await rpc(page, "inventory.v1.WarehouseTransferService/WarehouseTransferProcess", { teamId: state.whA, transferId: transfer });
  await rpc(page, "inventory.v1.WarehouseTransferService/WarehouseTransferShip", {
    teamId: state.whA,
    transferId: transfer,
    receipt: `JPH${SUFFIX}`,
    receiptFile: documentId,
  });

  const opensFor = async (teamId: string) => {
    await useTeam(page, teamId);
    await page.goto(`/inventories/transfer/${transfer}`);
    const button = page.getByTestId("transfer-detail-label-photo-open");
    await expect(button).toBeVisible();

    // The link comes from INVENTORY and names A's file. (Headless Chromium's popup never settles, so the answer that
    // minted the link is what is read, beside the tab opening.)
    const [answer, popup] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/warehouse.inventory.v1.WarehouseTransferService/WarehouseTransferLabelPhoto")),
      page.waitForEvent("popup"),
      button.click(),
    ]);
    expect(answer.status()).toBe(200);
    const body = (await answer.json()) as { url: string; expiresAtUnix: string };
    expect(String(body.url)).toContain("transfer-label.png");
    expect(Number(body.expiresAtUnix)).toBeGreaterThan(Date.now() / 1000);
    await popup.close();
  };

  // The owning selling team.
  await opensFor("1");

  // A fourth team: a warehouse that is no side of this transfer.
  const other = await rpc<{ team: { id: string } }>(page, "team.v1.TeamService/TeamCreate", {
    name: `E2E Transfer C ${SUFFIX}`,
    teamCode: `TC${SUFFIX}`,
    type: "TEAM_TYPE_WAREHOUSE",
    ownerUserId: ROOT_USER_ID,
  });
  await expect(
    rpc(page, "inventory.v1.WarehouseTransferService/WarehouseTransferLabelPhoto", { teamId: other.team.id, transferId: transfer }),
  ).rejects.toThrow(/404|not_found/);

  // B's floor staff, with that one role.
  await rpc(page, "user.v1.UserService/CreateUser", {
    teamId: state.whB,
    username: STAFF,
    password: PASSWORD,
    name: STAFF,
    role: "ROLE_WAREHOUSE_STAFF",
  });
  await login(page, STAFF, PASSWORD);
  await opensFor(state.whB);

  // Never shared: asked as the document's owner, B reads NotFound.
  await expect(
    rpc(page, "document.v1.DocumentService/GetDownloadUrl", { teamId: state.whB, documentId }),
  ).rejects.toThrow(/404|not_found/);
});

// the-transfer-lists-read-as-blocks-on-a-phone — A's desktop row names who opened the transfer under the owning team; on a
// 390px phone both lists draw a block per transfer. TAPPED, a block is selected for the card over the list, whose Pick
// opens the transfers' pick list, where A marks it Processed (a-phones-selectable-card-is-tapped-to-pick-and-held-to-open
// — it replaces a-held-card-is-selected, where the hold picked; the-transfers-are-picked-on-the-orders-page); tapped
// again, a processed block says it cannot be picked; HELD, it opens the transfer, whose next act, Ship, is at the foot of
// a phone's page. One unit, no cost — it moves no money, so the account and balance checks above stay true.
test("Transfer: on a phone the lists read as blocks, and A processes one from its block", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const created = await rpc<{ transfer: { id: string } }>(page, "inventory.v1.WarehouseTransferService/WarehouseTransferCreate", {
    teamId: "1",
    fromWarehouseId: state.whA,
    toWarehouseId: state.whB,
    lines: [{ productId: state.product, count: "1" }],
  });
  const transfer = created.transfer.id;

  // The desktop row says who opened it, small under the date it was opened — the-transfer-lists-columns (2026-12-24: the
  // owner is its name over its code, *oleh Ani* under Dibuat; was under the owning team, the-inbound-row-says-who-and-when).
  await useTeam(page, state.whA);
  await page.goto("/inventories/transfer");
  await expect(page.getByTestId("transfers-table")).toBeVisible();
  const createdBy = page.getByTestId(`transfer-row-${transfer}`).getByTestId(`transfer-created-by-${transfer}`);
  await expect(createdBy).toHaveText(/^by \S/);
  await expect(page.getByTestId(`transfer-owner-${transfer}`).getByTestId(`transfer-created-by-${transfer}`)).toHaveCount(0);
  const opener = (await createdBy.locator("span").first().innerText()).trim().replace(/^by /, "");
  expect(opener, "the desktop row names who opened it").not.toBe("");

  // A phone — signed in on the desktop shell first (login waits for its current-user), then narrowed.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/inventories/transfer");
  await expect(page.getByTestId("transfers-table")).toHaveAttribute("data-layout", "phone");
  await expect(page.locator("table")).toHaveCount(0);
  const block = page.getByTestId(`transfer-row-${transfer}`);
  await expect(block).toBeVisible();
  // the-phones-restock-card-is-held-to-select (the restock card's shape): the person sits by its icon on the team's
  // line, without "by" — the same person the desktop row names.
  await expect(block.getByTestId(`transfer-created-by-${transfer}`)).toContainText(opener);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

  // A TAPPED BLOCK IS SELECTED (a-phones-selectable-card-is-tapped-to-pick-and-held-to-open — the tap and the hold
  // swapped) for the card over the list, whose Pick opens the pick list — a phone's card has no button and no ⋯
  // (the-dots-never-repeat-the-rows-button). Marked there, Back returns to the list.
  await block.click({ position: { x: 12, y: 12 } });
  await expect(block).toHaveAttribute("data-picked", "true");
  await expect(page.getByTestId("transfer-bulk-count")).toHaveText("1 selected");
  await page.getByTestId("transfer-bulk-pick").click();
  await markOnPickList(page, transfer);
  await expect(page).toHaveURL(/\/inventories\/transfer(\?[^/]*)?$/);
  const detail = await rpc<{ transfer: { status: string } }>(page, "inventory.v1.WarehouseTransferService/WarehouseTransferDetail", {
    teamId: state.whA,
    transferId: transfer,
  });
  expect(detail.transfer.status).toBe("WAREHOUSE_TRANSFER_STATUS_PROCESS");
  // Tapped again, the processed block is no longer one to pick — it says why, and nothing is selected.
  await block.click({ position: { x: 12, y: 12 } });
  await expect(page.getByText("Only transfers just opened can be selected to pick.", { exact: true }).first()).toBeVisible();
  await expect(block).not.toHaveAttribute("data-picked", "true");
  await expect(page.getByTestId("transfer-bulk-pick")).toHaveCount(0);

  // HELD, the block opens the transfer (a-phones-selectable-card-is-tapped-to-pick-and-held-to-open) — where a phone's
  // acts are, at the foot of its page: its next act, Ship, and Pick no more.
  await holdBlock(block, () => expect(page).toHaveURL(new RegExp(`/inventories/transfer/${transfer}$`)));
  await expect(page.getByTestId("transfer-detail-foot").getByTestId(`transfer-action-ship-${transfer}`)).toBeVisible();
  await expect(page.getByTestId(`transfer-action-pick-${transfer}`)).toHaveCount(0);

  // The team's own list reads as blocks too.
  await useTeam(page, "1");
  await page.goto("/inventories/transfer");
  await expect(page.getByTestId("transfers-table")).toHaveAttribute("data-layout", "phone");
  await expect(page.getByTestId(`transfer-row-${transfer}`)).toBeVisible();
  await expect(page.getByTestId(`transfer-route-${transfer}`)).toContainText(`E2E Transfer A ${SUFFIX}`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});
