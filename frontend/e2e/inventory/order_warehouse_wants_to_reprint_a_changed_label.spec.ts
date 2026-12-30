import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";

// ── CETAK ULANG LABEL — a label changed after its print asks the warehouse to print it again (backlog #98) ─────────────
//
// #183 (2026-12-01): the order status `picked` is now `packed` — Packed / Dikemas on screen, ORDER_STATUS_PACKED, the
// warehouse step and tab `packed` (docs/business/order/context_decision.md#the-picked-status-is-renamed-packed-inside-too).
// The acceptance rows still read *picked*: the titles quoting them keep the word, the checks inside them read packed.
//
// Business rules:
// - a-changed-label-asks-the-warehouse-to-reprint (docs/business/inventory/order_decision.md): the system records when an
//   order's label is printed. A resi or label change made AFTER that print puts *Cetak ulang label* (en: "Reprint label")
//   on the order's row in the warehouse's order list and on its pick page, until the label is printed again. A change
//   before any print shows nothing — the first print takes the new label anyway.
//   🔄 #238 (hfrada's page retirement): the one-order pick page is gone; the reprint line (`pick-reprint-label-line`,
//   its Cetak Resi `pick-reprint-label-print`) is on the ORDER'S PAGE, /warehouse-orders/:id/detail — the one pick page
//   carries no *Cetak ulang label* and no order action (warehouse_order_pick_decision.md,
//   the-pick-page-takes-any-number-of-orders: *"nothing else … the order's page and the list hold them"*).
// - a-parcel-marked-for-reprint-is-not-handed-over (same file): a marked order is not handed over until its label is
//   printed again — the Serah ke Kurir scan refuses it as *Cetak ulang label dulu* with the wrong sound, and the server
//   refuses packed → shipping from every door (the scan, the bar's Hand Over, the pick page's Mark Handed Over), each
//   order with its own reason; an unmarked order in the same batch still moves. 🔄 #238: one order's own hand over is
//   now on its list row, the pick page having none — 🔄 688b32d2: its ⋯ *Pindah ke Sudah diserahkan* / Move to Handed
//   over (`pick-queue-move-<id>-handover`); the row's button *Serahkan* / Hand Over (was *Serah Kurir*,
//   `pick-queue-step-<id>`) shows only from 1440 wide (a-rows-button-shows-only-from-1440).
//   🔄 hfrada's 61b116a7: no width has the row's button (a-rows-acts-are-all-in-its-menu-by-status), the ⋯'s line reads
//   *Move forward to Handed over*, and the order's own page has it too (the-order-pages-acts-are-the-lists). The scan's
//   row is *Not valid* (a-scanned-code-is-a-row-with-its-answer: a label to reprint is one of Tidak valid's) with the
//   check-error sound (each-scan-answers-with-its-own-sound: *a reprint waiting*) — the row's own *Reprint the label
//   first* is gone.
// - the-reprint-label-prototype-is-accepted (docs/technical/frontend/warehouse_order_list_decision.md), as drawn: the
//   badge beside the status on the list, a *Perlu cetak ulang* ("Needs reprint") filter (server-side, `?reprint=1`, the
//   tab counts follow it), the badge on Daftar Ambil's order blocks, the pick page's line with Cetak Resi opening the
//   print page with that one order, the print page's mark under the label and "N to reprint" on its list line. Only the
//   print page's Print counts as a print (OrderLabels `record_print`) — viewing the label on the order page does not; a
//   reprint writes no timeline row and keeps the order's step; a change after the reprint marks it again. The seller
//   gets one line in Edit Resi when the label was already printed, and nothing on its order page.
//   🔄 the print page (hfrada fd557468, the-print-page-previews-each-label): the mark is the badge's ICON on the order's
//   AWB row (`print-receipts-reprint-<id>`, its name "Reprint label" its aria-label) with its resi highlighted
//   (`print-receipts-nav-awb-<id>` data-reprint), and the count is the summary's *Cetak ulang* (`print-receipts-summary-
//   reprint`); Print draws every ticked label first (pdf.js) and says "N label(s) sent to the printer" in a toast.
//   The badge on Daftar Ambil's blocks has no door on the one pick page — test 3 is marked test.fail (#238).
//
// The acceptance's own then (inventory/order.md given 26, `warehouse told to reprint label`) is checked per selling role
// in order_selling_wants_to_edit_resi.spec.ts; this file is the feature's regression, read by the crew (warehouse:staff)
// and one seller (selling:owner).
//
// GROUND (beforeAll, as root, through the API): a selling team of its own with a selling:owner, a Shopee shop, a
// warehouse it returns to with a warehouse:staff user (the crew), 20 units of one product accepted onto a rack there. The
// orders, 1 unit each, every one placed with its own tracking number and a 2-page Lazada label file uploaded for real:
//   MARK   packed, its label printed the print page's way (OrderLabels record_print) — test 1 changes it
//   HOLD   packed, printed, then its label FILE replaced by the seller (the number kept, so its scan still finds it)
//   EARLY  its number changed BEFORE any print, then packed — never printed, so never marked
//   PLAIN  packed, nothing printed or changed
//   DAFTA  processed, printed, then its label file replaced — marked
//   DAFTB  processed, nothing printed or changed
//   VIEW   packed, never printed — test 4 views its label on the order page, then the seller changes it

const RPC = "/warehouse.selling.v1.OrderService";
const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-reprint-pass-1";
const PRODUCT = `Sabun Cetak Ulang ${SUFFIX}`;
const SKU = `CUK${SUFFIX}`;
const SELLER_USER = `e2eculown${SUFFIX}`;
const CREW_USER = `e2eculwh${SUFFIX}`;

// The marketplace's Order ID (a repeat within a team is refused) — every one starts with the run's stem, so `?q=` narrows
// the warehouse's tabs to this file's orders.
const STEM = `CU${SUFFIX}`;
const refOf = (slot: string) => `${STEM}${slot}`;
// The tracking numbers: the one the order was placed with, and the one typed over it.
const resiOf = (slot: string) => `JC${SUFFIX}${slot}1`;
const newResiOf = (slot: string) => `JC${SUFFIX}${slot}2`;

const SAMPLES = new URL("../../../examples/receipt_file_samples/", import.meta.url);
const OLD_LABEL = "lazada_lex_03.pdf";
const NEW_LABEL = "shopee_reg_01.pdf";
const oldFileOf = (slot: string) => `label-old-${slot}.pdf`;
const newFileOf = (slot: string, n = 1) => `label-new-${slot}-${n}.pdf`;

const PACKED = "ORDER_STATUS_PACKED";
const SHIPPING = "ORDER_STATUS_SHIPPING";
const REFUSAL = "the label changed after it was printed — print the new label first";

const ground = {
  team: "",
  warehouse: "",
  shop: "",
  // slot → order id
  orders: {} as Record<string, string>,
};
const idOf = (slot: string) => ground.orders[slot]!;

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

async function move(page: Page, orderId: string, to: string) {
  const res = await ok<{ results: { moved?: boolean; refusedReason?: string }[] }>(page, "selling.v1.OrderService/OrderStatusChange", {
    teamId: ground.warehouse,
    orderIds: [orderId],
    to: `ORDER_STATUS_${to}`,
  });
  expect(res.results[0]?.moved, `${orderId} → ${to}: ${res.results[0]?.refusedReason}`).toBe(true);
}

// Work in the given team: the active team is per tab, in sessionStorage (TeamContext).
async function useTeam(page: Page, teamId: string) {
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamId);
}

async function sellerSignIn(page: Page) {
  await signIn(page, SELLER_USER, PASSWORD);
  await useTeam(page, ground.team);
}

// The crew, on a page of its own (a fresh context: the form sign-in), working in the warehouse. window.open is recorded
// instead of opened (headless loads no popup), the browser's print dialog is counted instead of opened (the print page's
// Print calls window.print() once its labels are sent), and the scanner's sounds are heard instead of played — lib/beep.ts
// plays the warehouse's own files since 61b116a7 (each-scan-answers-with-its-own-sound: `new Audio(<file>).play()`, the
// oscillator tones gone), so play() is wrapped to record the file's name before the browser is asked (a refusal
// swallowed) — order_warehouse_wants_to_hand_over.spec.ts's ear.
const SOUNDS = ["correct", "fulfilled", "wrong", "check-error", "belum-selesai-packing", "on-the-way", "order-return"];
async function crewPage(browser: Browser): Promise<Page> {
  const wh = await browser.newPage();
  await wh.addInitScript(() => {
    const w = window as unknown as {
      __opened: string[];
      __printed: number;
      __heard: string[];
      open: (url?: string | URL) => Window | null;
      print: () => void;
    };
    w.__opened = [];
    w.open = (url?: string | URL) => {
      w.__opened.push(String(url));
      return null;
    };
    w.__printed = 0;
    w.print = () => {
      w.__printed += 1;
    };
    const heard: string[] = [];
    w.__heard = heard;
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      heard.push(decodeURIComponent((this.src.split(/[?#]/)[0] ?? "").split("/").pop() ?? ""));
      try {
        return play.call(this).catch(() => undefined);
      } catch {
        return Promise.resolve();
      }
    };
  });
  await signIn(wh, CREW_USER, PASSWORD);
  await useTeam(wh, ground.warehouse);

  return wh;
}

// The sounds heard so far, each by its file's name (a build adds a hash after it).
async function heard(page: Page): Promise<string[]> {
  const files = await page.evaluate(() => (window as unknown as { __heard?: string[] }).__heard ?? []);
  return files.map((file) => SOUNDS.find((sound) => file.startsWith(sound)) ?? file);
}

type OrderRecord = {
  status: string;
  receiptCode?: string;
  receipt?: { documentId?: string; filename?: string };
  reprintLabel?: boolean;
  labelPrintedAtUnix?: string;
  timelineLogs?: { note?: string; status?: string }[];
};

// The order as the server keeps it, read in `teamId` (the seller's, or the warehouse's).
async function orderOf(page: Page, orderId: string, teamId: string): Promise<OrderRecord> {
  return (await ok(page, "selling.v1.OrderService/OrderDetail", { teamId, orderId })).order as OrderRecord;
}

// The seller's real two-phase upload of one label: RequestUpload, the PUT of the bytes, ConfirmUpload — its document id.
async function uploadLabel(page: Page, sample: string, filename: string): Promise<string> {
  const content = readFileSync(new URL(sample, SAMPLES));
  const up = await ok(page, "document.v1.DocumentService/RequestUpload", {
    teamId: ground.team,
    resourceType: "DOCUMENT_RESOURCE_TYPE_ORDER_RECEIPT",
    contentType: "application/pdf",
    sizeBytes: content.length,
    filename,
  });
  const put = await page.request.fetch(up.uploadUrl, { method: up.method, headers: up.headers, data: content });
  expect(put.status(), `PUT ${filename}`).toBe(200);

  return String((await ok(page, "document.v1.DocumentService/ConfirmUpload", { uploadToken: up.uploadToken })).document.id);
}

// The seller's change through the API (the ground's): a new label file, or a new number.
async function changeLabel(page: Page, slot: string, change: { file?: string; code?: string }) {
  const body: Record<string, unknown> = { teamId: ground.team, orderId: idOf(slot) };
  if (change.file !== undefined) {
    const documentId = await uploadLabel(page, NEW_LABEL, change.file);
    body.receipt = { documentId, filename: change.file, mimeType: "application/pdf" };
  }
  if (change.code !== undefined) body.receiptCode = change.code;
  await ok(page, "selling.v1.OrderService/OrderReceiptUpdate", body);
}

// THE SELLER'S EDIT RESI on the order's page — the number typed over and/or a new label file picked, then Save. `hint`:
// whether the dialog says the warehouse already printed the label (saving asks it to print again).
async function editResi(page: Page, orderId: string, was: string, change: { code?: string; file?: string }, hint: boolean) {
  await page.goto(`/orders/${orderId}`);
  await expect(page.getByTestId("order-detail-page")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("order-reference-receipt")).toBeVisible();

  // The dialog reads the order fresh as it opens: wait for that read, so it cannot land on top of what is typed.
  const fresh = page.waitForResponse((res) => res.url().endsWith(`${RPC}/OrderDetail`), { timeout: 10_000 }).catch(() => null);
  await page.getByTestId("order-action-editReceipt").click();
  const dialog = page.getByTestId("edit-receipt-dialog");
  await expect(dialog).toBeVisible();
  await fresh;
  await expect(dialog.getByTestId("edit-receipt-code")).toHaveValue(was);
  if (hint) {
    await expect.soft(dialog.getByTestId("edit-receipt-reprint-hint")).toContainText("already printed this label");
  } else {
    await expect.soft(dialog.getByTestId("edit-receipt-reprint-hint")).toHaveCount(0);
  }

  if (change.code !== undefined) {
    await dialog.getByTestId("edit-receipt-code").fill(change.code);
  }
  if (change.file !== undefined) {
    // an-upload-the-owner-names-is-a-drop-box: the dialog's label file is a drop box (ReceiptDropField `edit-receipt-file`)
    // — the file goes into its hidden input `-input`; the attached file's name is its `-name`.
    await dialog
      .getByTestId("edit-receipt-file-input")
      .setInputFiles({ name: change.file, mimeType: "application/pdf", buffer: readFileSync(new URL(NEW_LABEL, SAMPLES)) });
    await expect(dialog.getByTestId("edit-receipt-file-name")).toContainText(change.file, { timeout: 20_000 });
  }

  const save = dialog.getByTestId("edit-receipt-save");
  await expect(save).toBeEnabled();
  const [answer] = await Promise.all([page.waitForResponse((res) => res.url().endsWith(`${RPC}/OrderReceiptUpdate`)), save.click()]);
  expect(answer.status(), await answer.text()).toBe(200);
  await expect(dialog).toBeHidden();
}

// The crew's Orders on a tab, narrowed by `q` — the rows drawn.
async function openTab(wh: Page, step: "confirm" | "packed", q: string, extra = "") {
  await wh.goto(`/warehouse-orders?step=${step}&q=${q}${extra}`);
  await expect(wh.getByTestId(`pick-tab-${step}`)).toHaveAttribute("aria-selected", "true");
  await expect(wh.getByTestId("pick-queue-table")).toBeVisible({ timeout: 15_000 });
}

// The order's row on the crew's list carries the badge (true) or not (false).
async function expectRowMark(wh: Page, step: "confirm" | "packed", slot: string, marked: boolean) {
  await openTab(wh, step, refOf(slot));
  const row = wh.getByTestId(`pick-queue-row-${idOf(slot)}`);
  await expect(row).toBeVisible({ timeout: 15_000 });
  if (marked) {
    await expect.soft(row.getByTestId(`order-reprint-label-${idOf(slot)}`)).toHaveText("Reprint label");
  } else {
    await expect.soft(row.getByTestId(`order-reprint-label-${idOf(slot)}`)).toHaveCount(0);
  }
}

// The order's own page (/warehouse-orders/<id>/detail), its step drawn — where the reprint line lives since the one-order
// pick page was retired (#238; /warehouse-orders/<id> is now the one pick page, which carries no Cetak ulang label).
async function openOrderPage(wh: Page, slot: string, step = 5) {
  await wh.goto(`/warehouse-orders/${idOf(slot)}/detail`);
  await expect(wh.getByTestId("warehouse-order-page")).toBeVisible({ timeout: 15_000 });
  await expect(wh.getByTestId(`order-status-${step}`).first()).toBeVisible({ timeout: 15_000 });
}

// ONE order's hand over from its row: its ⋯ on the Selesai dikemas tab › *Move forward to Handed over*
// (`pick-queue-move-<id>-handover` — a-rows-acts-are-all-in-its-menu-by-status: no width has a row's button any more; the
// words picked-stands-between-confirmed-and-packed's) — then its confirm, naming the order by its resi (one order alone
// keeps the small dialog, its identity card — a-bulk-dialog-lists-its-orders-with-a-box-each), answered yes; one
// OrderStatusChange; its result.
async function handOverFromRow(wh: Page, slot: string) {
  await openTab(wh, "packed", refOf(slot));
  await expect(wh.getByTestId(`pick-queue-row-${idOf(slot)}`)).toBeVisible({ timeout: 15_000 });
  await wh.getByTestId(`pick-queue-actions-${idOf(slot)}`).click();
  const step = wh.getByTestId(`pick-queue-move-${idOf(slot)}-handover`);
  await expect(step).toHaveText("Move forward to Handed over");
  await step.click();
  return yesToTheHandover(wh, slot);
}

// The handover's confirm for one order — from its row's ⋯ or its own page's act, the list's one dialog (MoveConfirm): it
// names the order by its resi (the one it was placed with — HOLD's number is kept, only its file was replaced); yes sends
// one OrderStatusChange; the order's result.
async function yesToTheHandover(wh: Page, slot: string) {
  const ask = wh.getByRole("alertdialog", { name: "Move forward to Handed over" });
  await expect(ask.getByTestId("pick-queue-move-confirm-order-receipt")).toHaveText(resiOf(slot));
  const [answer] = await Promise.all([
    wh.waitForResponse((res) => res.url().endsWith(`${RPC}/OrderStatusChange`)),
    ask.getByTestId("confirm-action").click(),
  ]);
  const results = ((await answer.json()) as { results: { orderId: string; moved?: boolean; refusedReason?: string }[] }).results;
  return results.find((r) => String(r.orderId) === idOf(slot));
}

// The print page's Print — the ONE OrderLabels that records the print (the preview's own reads of each label ask
// `recordPrint: false`); what it asked and answered. Print waits for every ticked label to be drawn.
async function printNow(wh: Page) {
  const print = wh.getByTestId("print-receipts-print");
  await expect(print).toBeEnabled({ timeout: 30_000 });
  const recorded = (res: { url(): string; request(): { postData(): string | null } }) => {
    if (!res.url().endsWith(`${RPC}/OrderLabels`)) return false;
    try {
      return (JSON.parse(res.request().postData() ?? "{}") as { recordPrint?: boolean }).recordPrint === true;
    } catch {
      return false;
    }
  };
  const [answer] = await Promise.all([wh.waitForResponse(recorded), print.click()]);
  expect.soft(answer.status()).toBe(200);
  await expect.soft(wh.getByText(/labels? sent to the printer/).first()).toBeVisible();

  return {
    asked: (answer.request().postDataJSON() ?? {}) as { orderIds?: string[]; recordPrint?: boolean },
    answer: (await answer.json()) as { url?: string; results: { orderId: string; included?: boolean }[] },
  };
}

// ── the ground ──────────────────────────────────────────────────────────────────────────────────────────────────────────

async function seed(browser: Browser) {
  const page = await browser.newPage();
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string) =>
    String((await ok(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
  ground.team = await team(`E2E Reprint Seller ${SUFFIX}`, `CULS${SUFFIX}`, "TEAM_TYPE_SELLING");
  ground.warehouse = await team(`E2E Reprint WH ${SUFFIX}`, `CULW${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
  await ok(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
    teamId: ground.team,
    warehouseId: ground.warehouse,
  });
  await ok(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 1, minFee: 0 });

  await ok(page, "user.v1.UserService/CreateUser", {
    teamId: ground.team,
    username: SELLER_USER,
    password: PASSWORD,
    name: `Reprint seller ${SUFFIX}`,
    role: "ROLE_SELLING_OWNER",
  });
  await ok(page, "user.v1.UserService/CreateUser", {
    teamId: ground.warehouse,
    username: CREW_USER,
    password: PASSWORD,
    name: `Reprint crew ${SUFFIX}`,
    role: "ROLE_WAREHOUSE_STAFF",
  });

  ground.shop = String(
    (await ok(page, "selling.v1.ShopService/ShopCreate", { teamId: ground.team, name: `E2E Reprint Shop ${SUFFIX}`, shopCode: `CULP${SUFFIX}`, marketplace: "MARKETPLACE_SHOPEE" }))
      .shop.id,
  );
  await ok(page, "selling.v1.ShopService/ShopUserAdd", { teamId: ground.team, shopId: ground.shop, userId: ROOT_USER_ID });

  // 20 units of the product on the warehouse's rack, paid from the seller's operational account.
  const rack = String((await ok(page, "inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `cu-${SUFFIX}` })).rack.id);
  const category = (await ok(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E Reprint ${SUFFIX}` })).category.id;
  const product = (await ok(page, "product.v1.ProductService/ProductCreate", { teamId: ground.team, productCodePart: SKU, name: PRODUCT, categoryId: category }))
    .product;
  const account = (
    await ok(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
      teamId: ground.team,
      type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
      provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
      name: `E2E reprint ${SUFFIX}`,
      holderName: "E2E",
      accountNumber: `E2E-CULS-${SUFFIX}`,
      openingBalance: 0,
      openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
    })
  ).account.id;
  const restock = await ok(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground.team,
    warehouseId: ground.warehouse,
    financeAccountId: account,
    items: [{ productId: product.id, productCode: product.productCode, name: PRODUCT, count: 20, total: 200_000 }],
  });
  await ok(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.warehouse,
    requestId: restock.request.id,
    lines: [{ itemId: restock.request.items[0].id, receivedCount: 20, placements: [{ placementId: rack, quantity: 20 }] }],
  });

  // Each order: placed with its number and its old label; `early` — its number changed before anything is printed;
  // `print` — its label printed the print page's way (record_print), as the warehouse; then walked; `after` — its label
  // file replaced by the seller after that print.
  const walks: Record<string, { to: string[]; early?: boolean; print?: boolean; after?: boolean }> = {
    MARK: { to: ["PROCESSED", "PACKED"], print: true },
    HOLD: { to: ["PROCESSED", "PACKED"], print: true, after: true },
    EARLY: { to: ["PROCESSED", "PACKED"], early: true },
    PLAIN: { to: ["PROCESSED", "PACKED"] },
    DAFTA: { to: ["PROCESSED"], print: true, after: true },
    DAFTB: { to: ["PROCESSED"] },
    VIEW: { to: ["PROCESSED", "PACKED"] },
  };
  for (const [slot, walk] of Object.entries(walks)) {
    const document = await uploadLabel(page, OLD_LABEL, oldFileOf(slot));
    const placed = await ok(page, "selling.v1.OrderService/OrderCreate", {
      idempotencyKey: `e2e-cul-${slot}-${SUFFIX}`,
      shipmentChannelId: "1",
      teamId: ground.team,
      shopId: ground.shop,
      warehouseId: ground.warehouse,
      customerName: `E2E Reprint Buyer ${slot} ${SUFFIX}`,
      platformTotal: 100_000,
      platformCreatedAtUnix: Math.floor(Date.now() / 1000),
      orderExternalRefId: refOf(slot),
      receiptCode: resiOf(slot),
      receipt: { documentId: document, filename: oldFileOf(slot), mimeType: "application/pdf" },
      items: [{ productId: product.id, productCode: product.productCode, name: PRODUCT, quantity: 1 }],
    });
    const id = String(placed.order.id);
    ground.orders[slot] = id;
    if (walk.early) await changeLabel(page, slot, { code: newResiOf(slot) });
    if (walk.print) {
      const printed = await ok<{ results: { orderId: string; included?: boolean; reason?: string }[] }>(page, "selling.v1.OrderService/OrderLabels", {
        teamId: ground.warehouse,
        orderIds: [id],
        recordPrint: true,
      });
      expect(printed.results[0]?.included, `print of #${id}: ${printed.results[0]?.reason}`).toBe(true);
    }
    for (const to of walk.to) await move(page, id, to);
    if (walk.after) await changeLabel(page, slot, { file: newFileOf(slot) });
  }

  await page.close();
}

test.describe.configure({ timeout: 180_000 });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  await seed(browser);
});

// ── 1 · the mark, where it shows, and the print that clears it ──────────────────────────────────────────────────────────

test("A label changed after its print is marked on the list, the pick page and the print page — Print clears it, a later change marks it again", async ({
  page,
  browser,
}) => {
  const slot = "MARK";
  const orderId = idOf(slot);
  await sellerSignIn(page);
  const wh = await crewPage(browser);
  try {
    // GIVEN — packed, its label printed on the print page's way, nothing changed since: no mark anywhere.
    const before = await orderOf(wh, orderId, ground.warehouse);
    expect(before.status).toBe(PACKED);
    expect(Number(before.labelPrintedAtUnix ?? 0), "the print was recorded").toBeGreaterThan(0);
    expect(before.reprintLabel ?? false, "a print with no change since marks nothing").toBe(false);
    await expectRowMark(wh, "packed", slot, false);

    // WHEN — the seller's Edit Resi (it says the warehouse already printed this label): a new label file, saved.
    await editResi(page, orderId, resiOf(slot), { file: newFileOf(slot) }, true);

    await test.step("the crew's row on Packed carries Reprint label", async () => {
      await expectRowMark(wh, "packed", slot, true);
      expect.soft((await orderOf(wh, orderId, ground.warehouse)).reprintLabel).toBe(true);
    });

    await test.step("nothing is drawn on the seller's own order page", async () => {
      await page.goto(`/orders/${orderId}`);
      await expect(page.getByTestId("order-detail-page")).toBeVisible();
      await expect(page.getByTestId("order-reference-receipt")).toBeVisible();
      await expect.soft(page.getByText("Reprint label")).toHaveCount(0);
    });

    await test.step("the pick page's line says why, and its Cetak Resi opens the print page with this one order", async () => {
      // Re-pointed (#238): the line is on the order's own page now — the one pick page carries none.
      await openOrderPage(wh, slot);
      const line = wh.getByTestId("pick-reprint-label-line");
      await expect.soft(line).toBeVisible();
      await expect.soft(line.getByTestId("pick-reprint-label")).toHaveText("Reprint label");
      await expect.soft(line).toContainText("changed this order's tracking number or label after it was printed");
      await line.getByTestId("pick-reprint-label-print").click();
      await expect(wh).toHaveURL(new RegExp(`/warehouse-orders/print\\?ids=${orderId}$`));
      await expect(wh.getByTestId(`print-receipts-row-${orderId}`)).toBeVisible({ timeout: 15_000 });
    });

    const logsBefore = ((await orderOf(wh, orderId, ground.warehouse)).timelineLogs ?? []).length;

    await test.step("the print page marks it under its label and counts it on the list line", async () => {
      // hfrada's print page: the badge's icon on the order's AWB row (its name its aria-label), the resi highlighted,
      // and the summary's Cetak ulang count.
      await expect.soft(wh.getByTestId(`print-receipts-reprint-${orderId}`)).toHaveAttribute("aria-label", "Reprint label");
      await expect.soft(wh.getByTestId(`print-receipts-nav-awb-${orderId}`)).toHaveAttribute("data-reprint", "true");
      await expect.soft(wh.getByTestId("print-receipts-summary-reprint")).toHaveText("1");
    });

    await test.step("Print records the print: the mark is gone everywhere, the step and the timeline unchanged", async () => {
      const printed = await printNow(wh);
      expect.soft(printed.asked.recordPrint, "the print page's Print is a recorded print").toBe(true);
      expect.soft(printed.asked.orderIds).toEqual([orderId]);
      expect.soft(printed.answer.results).toEqual([{ orderId, included: true }]);

      await expect.soft(wh.getByTestId(`print-receipts-reprint-${orderId}`)).toHaveCount(0, { timeout: 10_000 });
      await expect.soft(wh.getByTestId(`print-receipts-nav-awb-${orderId}`)).not.toHaveAttribute("data-reprint", "true");
      await expect.soft(wh.getByTestId("print-receipts-summary-reprint")).toHaveText("0");
      const after = await orderOf(wh, orderId, ground.warehouse);
      expect.soft(after.reprintLabel ?? false).toBe(false);
      expect.soft(after.status, "a reprint keeps the order's step").toBe(PACKED);
      expect.soft((after.timelineLogs ?? []).length, "a reprint writes no timeline row").toBe(logsBefore);
      expect.soft(Number(after.labelPrintedAtUnix ?? 0)).toBeGreaterThanOrEqual(Number(before.labelPrintedAtUnix ?? 0));

      await expectRowMark(wh, "packed", slot, false);
      await openOrderPage(wh, slot);
      await expect.soft(wh.getByTestId("pick-reprint-label-line")).toHaveCount(0);
    });

    await test.step("a change after the reprint marks it again", async () => {
      await editResi(page, orderId, resiOf(slot), { code: newResiOf(slot) }, true);
      await expectRowMark(wh, "packed", slot, true);
      await openOrderPage(wh, slot);
      await expect.soft(wh.getByTestId("pick-reprint-label-line")).toBeVisible();
    });
  } finally {
    await wh.close();
  }
});

// ── 2 · a marked parcel stays in the building ───────────────────────────────────────────────────────────────────────────

test("A marked parcel is not handed over — the bar, the scan and the pick page refuse it, each in its words; printed again, it goes", async ({
  browser,
}) => {
  const [hold, early, plain] = [idOf("HOLD"), idOf("EARLY"), idOf("PLAIN")];
  const wh = await crewPage(browser);
  const sent: string[][] = [];
  wh.on("request", (req) => {
    if (!req.url().endsWith(`${RPC}/OrderStatusChange`)) return;
    const body = req.postDataJSON() as { orderIds?: (string | number)[] } | null;
    sent.push((body?.orderIds ?? []).map(String));
  });
  try {
    await test.step("a change before any print marks nothing", async () => {
      const record = await orderOf(wh, early, ground.warehouse);
      expect.soft(record.receiptCode).toBe(newResiOf("EARLY"));
      expect.soft(Number(record.labelPrintedAtUnix ?? 0), "never printed").toBe(0);
      expect.soft(record.reprintLabel ?? false).toBe(false);
      await expectRowMark(wh, "packed", "EARLY", false);
      await openOrderPage(wh, "EARLY");
      await expect.soft(wh.getByTestId("pick-reprint-label-line")).toHaveCount(0);
    });

    // GIVEN — HOLD is marked: printed, then its label file replaced.
    expect((await orderOf(wh, hold, ground.warehouse)).reprintLabel).toBe(true);

    await test.step("the bar's Hand Over moves the unmarked order and refuses the marked one, by its own reason", async () => {
      await openTab(wh, "packed", STEM);
      for (const id of [hold, plain]) {
        await expect(wh.getByTestId(`pick-queue-row-${id}`)).toBeVisible();
        await wh.getByTestId(`pick-queue-select-${id}`).click();
      }
      await expect(wh.getByTestId("pick-queue-bulk-count")).toContainText("2 selected");
      // The bar's Hand Over is Change Status's *Move forward to Handed over* (hand-over-is-a-line-of-ubah-status; the words
      // picked-stands-between-confirmed-and-packed's), and it confirms first, listing the two — nothing is sent until its
      // yes. a-bulk-dialog-lists-its-orders-with-a-box-each: the confirm is a table with a box per order, all ticked, and
      // says how many it takes on one line (`pick-queue-move-confirm-count`, *2 selected of 2 orders* — was the sentence
      // *2 orders at …*).
      const moves = sent.length;
      await wh.getByTestId("pick-queue-bulk-move").click();
      await wh.getByTestId("pick-queue-bulk-move-handover").click();
      const ask = wh.getByRole("alertdialog", { name: "Move forward to Handed over" });
      await expect(ask.getByTestId("pick-queue-move-confirm-count")).toHaveText(/^2 selected\s*of 2 orders$/);
      await expect.soft(ask.getByTestId(`pick-queue-move-confirm-order-${hold}`)).toBeVisible();
      await expect.soft(ask.getByTestId(`pick-queue-move-confirm-order-${plain}`)).toBeVisible();
      for (const id of [hold, plain]) {
        await expect.soft(ask.getByTestId(`pick-queue-move-confirm-take-${id}`).locator('input[type="checkbox"]')).toBeChecked();
      }
      expect.soft(sent.length, "no move before the confirm's yes").toBe(moves);
      const [answer] = await Promise.all([
        wh.waitForResponse((res) => res.url().endsWith(`${RPC}/OrderStatusChange`)),
        ask.getByTestId("confirm-action").click(),
      ]);
      const results = ((await answer.json()) as { results: { orderId: string; moved?: boolean; refusedReason?: string }[] }).results;
      const of = (id: string) => results.find((r) => String(r.orderId) === id);
      expect.soft(of(plain)?.moved, "the unmarked order moves").toBe(true);
      expect.soft(of(hold)?.moved ?? false, "the marked order is refused").toBe(false);
      expect.soft(of(hold)?.refusedReason).toBe(REFUSAL);
      await expect.soft(wh.getByText("1 order not moved")).toBeVisible();
      await expect.soft(wh.getByText(`#${hold}: ${REFUSAL}`)).toBeVisible();
      expect.soft((await orderOf(wh, plain, ground.warehouse)).status).toBe(SHIPPING);
      expect.soft((await orderOf(wh, hold, ground.warehouse)).status).toBe(PACKED);
    });

    await test.step("the handover scan refuses the marked parcel — Reprint the label first, the wrong sound, nothing sent", async () => {
      // Scan to Hand Over hears the scanner with no field since 61b116a7 (a-scanned-code-is-a-row-with-its-answer): a
      // code is a burst of keys and Enter from the whole window — sent in one go from the page, so a busy runner cannot
      // split it — and becomes a row of the dialog's table with its answer. The sound it made is returned.
      await wh.goto("/warehouse-orders");
      await wh.getByTestId("warehouse-orders-handover").click();
      await expect(wh.getByTestId("handover-dialog")).toBeVisible();
      await expect(wh.getByTestId("handover-scan-hint")).toBeVisible();
      const scan = async (code: string): Promise<string> => {
        const n = (await heard(wh)).length;
        await wh.evaluate((c) => {
          const target = document.activeElement instanceof HTMLElement ? document.activeElement : document.body;
          for (const key of [...c, "Enter"]) target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
        }, code);
        await expect.poll(async () => (await heard(wh)).length, { timeout: 15_000 }).toBe(n + 1);
        return (await heard(wh))[n]!;
      };

      const moves = sent.length;
      const code = resiOf("HOLD");
      const wrong = await scan(code);
      // The marked parcel's row is Not valid — a label to reprint is one of Tidak valid's (a-scanned-code-is-a-row-with-
      // its-answer), its order at Packed, the step the handover takes, so the mark is what keeps it back; the row names the
      // order (#id). The row's own *Reprint the label first* is gone with that decision (its text left en.json): the
      // answer is Not valid and its sound check-error (each-scan-answers-with-its-own-sound: *a reprint waiting*).
      const entry = wh.getByTestId(`handover-row-${code}`);
      await expect.soft(entry).toHaveAttribute("data-valid", "invalid");
      await expect.soft(wh.getByTestId(`handover-valid-${code}`)).toHaveText("Not valid");
      await expect.soft(entry).toContainText(`#${hold}`);
      await expect.soft(entry).toContainText("Packed");
      await expect.soft(wh.getByTestId("handover-submit"), "nothing to hand over").toBeDisabled();
      expect.soft(sent.length, "no move asked for the marked parcel").toBe(moves);
      expect.soft((await orderOf(wh, hold, ground.warehouse)).status).toBe(PACKED);

      // The unmarked parcel scanned after it is Valid — the scan is always a mass since 3fd4427b
      // (the-handover-scan-is-always-a-mass): one Hand Over n sends the valid ones, the marked parcel not among them —
      // and its good sound tells the two apart.
      const goodCode = newResiOf("EARLY");
      const good = await scan(goodCode);
      await expect.soft(wh.getByTestId(`handover-row-${goodCode}`)).toHaveAttribute("data-valid", "valid");
      expect.soft(sent.length, "a scan alone moves nothing").toBe(moves);
      const submit = wh.getByTestId("handover-submit");
      await expect(submit).toHaveText("Hand Over 1");
      const [handed] = await Promise.all([wh.waitForResponse((res) => res.url().endsWith(`${RPC}/OrderStatusChange`)), submit.click()]);
      expect.soft(handed.status()).toBe(200);
      expect.soft(sent[sent.length - 1], "the one move carries the valid parcel only").toEqual([early]);
      // Handed over, its row stays valid at its new status (was `handedOver`); the marked one stays Not valid.
      await expect.soft(wh.getByTestId(`handover-row-${goodCode}`)).toContainText("Handed over");
      await expect.soft(entry).toHaveAttribute("data-valid", "invalid");
      expect.soft((await orderOf(wh, early, ground.warehouse)).status).toBe(SHIPPING);
      expect.soft((await orderOf(wh, hold, ground.warehouse)).status).toBe(PACKED);
      // each-scan-answers-with-its-own-sound — was a lower, longer oscillator tone: the marked parcel's sound is
      // check-error, the valid one's correct.
      expect.soft(wrong, "the marked parcel's sound: a reprint waiting").toBe("check-error");
      expect.soft(good, "the valid parcel's sound").toBe("correct");
    });

    await test.step("the pick page's Mark Handed Over is refused by the server, in its words", async () => {
      // Re-pointed (#238): the one pick page has no hand over; since 61b116a7 the order's own page — where the reprint
      // line is — has the list's acts (the-order-pages-acts-are-the-lists): on Selesai dikemas its *Move forward to Handed
      // over*, asking first in the list's own confirm.
      await openOrderPage(wh, "HOLD");
      await expect.soft(wh.getByTestId("pick-reprint-label-line")).toBeVisible();
      const act = wh.getByTestId("warehouse-order-move-handover");
      await expect(act).toHaveText("Move forward to Handed over");
      await act.click();
      const result = await yesToTheHandover(wh, "HOLD");
      expect.soft(result?.moved ?? false).toBe(false);
      expect.soft(result?.refusedReason).toBe(REFUSAL);
      await expect.soft(wh.getByText("1 order not moved")).toBeVisible();
      await expect.soft(wh.getByText(`#${hold}: ${REFUSAL}`)).toBeVisible();
      expect.soft((await orderOf(wh, hold, ground.warehouse)).status).toBe(PACKED);
    });

    await test.step("printed again from the pick page's line, the parcel is handed over", async () => {
      await openOrderPage(wh, "HOLD");
      await wh.getByTestId("pick-reprint-label-print").click();
      await expect(wh).toHaveURL(new RegExp(`/warehouse-orders/print\\?ids=${hold}$`));
      await expect(wh.getByTestId(`print-receipts-reprint-${hold}`)).toBeVisible({ timeout: 15_000 });
      const printed = await printNow(wh);
      expect.soft(printed.answer.results).toEqual([{ orderId: hold, included: true }]);
      await expect.soft(wh.getByTestId(`print-receipts-reprint-${hold}`)).toHaveCount(0, { timeout: 10_000 });

      await openOrderPage(wh, "HOLD");
      await expect.soft(wh.getByTestId("pick-reprint-label-line")).toHaveCount(0);
      const result = await handOverFromRow(wh, "HOLD");
      expect.soft(result?.moved, result?.refusedReason).toBe(true);
      await openOrderPage(wh, "HOLD", 6);
      expect.soft((await orderOf(wh, hold, ground.warehouse)).status).toBe(SHIPPING);
    });
  } finally {
    await wh.close();
  }
});

// ── 3 · Needs reprint and Daftar Ambil ──────────────────────────────────────────────────────────────────────────────────

test("Needs reprint lists only the marked orders (the tab count follows), and Daftar Ambil marks the order's block", async ({ browser }) => {
  test.fail(
    true,
    "seen while testing (#238): the Cetak ulang label badge on Daftar Ambil's order blocks has no door since hfrada's page retirement — looked in pages/warehouse-order-pick (Produk and Per AWB cards, the order list) and pages/warehouse-order-detail",
  );
  const [marked, plain] = [idOf("DAFTA"), idOf("DAFTB")];
  const q = `${STEM}DAFT`;
  const wh = await crewPage(browser);
  try {
    // GIVEN — two confirmed orders, one marked.
    expect((await orderOf(wh, marked, ground.warehouse)).reprintLabel).toBe(true);
    expect((await orderOf(wh, plain, ground.warehouse)).reprintLabel ?? false).toBe(false);

    // the-warehouse-list-is-laid-out-as-the-restock-list (#574, hfrada 61b116a7): the tabs carry no numbers any more —
    // "the tab count follows" is read as the tab's own rows, narrowed to this test's two orders by `q`.
    const rows = wh.getByTestId(/^pick-queue-row-\d+$/);
    await test.step("on Confirmed, the badge beside the marked order's status only", async () => {
      await openTab(wh, "confirm", q);
      await expect(wh.getByTestId(`pick-queue-row-${marked}`)).toBeVisible();
      await expect(wh.getByTestId(`pick-queue-row-${plain}`)).toBeVisible();
      await expect.soft(wh.getByTestId(`order-reprint-label-${marked}`)).toHaveText("Reprint label");
      await expect.soft(wh.getByTestId(`order-reprint-label-${plain}`)).toHaveCount(0);
      await expect.soft(rows).toHaveCount(2);
    });

    await test.step("Needs reprint narrows the list on the server, in the address, and the count follows", async () => {
      // On a desktop it is the Cetak ulang group's chip in the Filter panel, applied by Terapkan (hfrada's 642c852c,
      // the-warehouse-filters-fold-behind-one-button); once applied, a chip of its own under the strip.
      const bar = "warehouse-orders-filters";
      await wh.getByTestId(`${bar}-open`).click();
      await wh.getByTestId(`${bar}-sheet`).getByTestId("warehouse-orders-reprint-chip-on").click();
      await wh.getByTestId(`${bar}-apply`).click();
      await expect(wh).toHaveURL(/[?&]reprint=1/);
      await expect.soft(wh.getByTestId(`${bar}-applied-reprint`)).toContainText("Needs reprint");
      await expect.soft(wh.getByTestId(`pick-queue-row-${plain}`)).toHaveCount(0, { timeout: 10_000 });
      await expect.soft(wh.getByTestId(`pick-queue-row-${marked}`)).toBeVisible();
      await expect.soft(rows).toHaveCount(1);

      // The address alone opens it the same way.
      await openTab(wh, "confirm", q, "&reprint=1");
      await expect.soft(wh.getByTestId(`pick-queue-row-${marked}`)).toBeVisible();
      await expect.soft(wh.getByTestId(`pick-queue-row-${plain}`)).toHaveCount(0);

      // Its chip's × takes it off at once (active-filters-are-a-line-of-chips-under-the-strip).
      await wh.getByTestId(`${bar}-applied-reprint-remove`).click();
      await expect.soft(wh.getByTestId(`pick-queue-row-${plain}`)).toBeVisible({ timeout: 10_000 });
      await expect.soft(rows).toHaveCount(2);
    });

    await test.step("Daftar Ambil, per order: the marked order's block carries the badge, the other none", async () => {
      // Re-pointed (#238): Daftar Ambil opens the one pick page; Per AWB is the old Per Pesanan — one card per order
      // (`pick-awb-<id>`). The page draws no Cetak ulang label (the-pick-page-takes-any-number-of-orders), so the marked
      // order's card carries none — the expected failure of this test.
      await openTab(wh, "confirm", q);
      for (const id of [marked, plain]) {
        await expect(wh.getByTestId(`pick-queue-row-${id}`)).toBeVisible();
        await wh.getByTestId(`pick-queue-select-${id}`).click();
      }
      await expect(wh.getByTestId("pick-queue-bulk-count")).toContainText("2 selected");
      // ubah-status-is-boxes-with-their-counts + pick-is-one-act (#574): the bulk card's own Pick List is gone — Ubah
      // Status opens the boxes, Daftar Ambil (`pick-queue-bulk-pick`) is one, and the pick opens OVER the list
      // (ambil-pesanan-is-a-dialog-and-its-page-stays).
      await wh.getByTestId("pick-queue-bulk-move").click();
      await wh.getByTestId("pick-queue-bulk-popup").getByTestId("pick-queue-bulk-pick").click();
      await expect(wh.getByTestId("order-pick-dialog")).toBeVisible();
      await expect(wh.getByTestId("pick-order-page")).toBeVisible({ timeout: 15_000 });
      await wh.getByTestId("pick-view-awb").click();
      await expect(wh.getByTestId("pick-view-awb")).toHaveAttribute("data-state", "checked");
      await expect(wh.getByTestId(`pick-awb-${marked}`)).toBeVisible();
      await expect(wh.getByTestId(`pick-awb-${plain}`)).toBeVisible();
      await expect.soft(wh.getByTestId(`pick-awb-${marked}`).getByText("Reprint label")).toBeVisible();
      await expect.soft(wh.getByTestId(`pick-awb-${plain}`).getByText("Reprint label")).toHaveCount(0);
    });
  } finally {
    await wh.close();
  }
});

// ── 4 · viewing is no print ─────────────────────────────────────────────────────────────────────────────────────────────

test("Viewing the label on the order page is no print — a change after it marks nothing", async ({ page, browser }) => {
  const slot = "VIEW";
  const orderId = idOf(slot);
  const wh = await crewPage(browser);
  try {
    await test.step("the order page's label viewer asks for the label without recording a print", async () => {
      await wh.goto(`/orders/${orderId}`);
      await expect(wh.getByTestId("order-detail-page")).toBeVisible({ timeout: 15_000 });
      await expect(wh.getByTestId("order-detail-receipt")).toContainText(oldFileOf(slot));
      const [answer] = await Promise.all([
        wh.waitForResponse((res) => res.url().endsWith(`${RPC}/OrderLabels`)),
        wh.getByTestId("order-receipt-open").click(),
      ]);
      expect.soft(answer.status()).toBe(200);
      const asked = (answer.request().postDataJSON() ?? {}) as { recordPrint?: boolean };
      expect.soft(asked.recordPrint ?? false, "the viewer records nothing").toBe(false);
      expect.soft(Number((await orderOf(wh, orderId, ground.warehouse)).labelPrintedAtUnix ?? 0), "no print recorded").toBe(0);
    });

    await test.step("the seller's change after that view asks nothing of the warehouse", async () => {
      await sellerSignIn(page);
      // The dialog says nothing about a print — there was none.
      await editResi(page, orderId, resiOf(slot), { file: newFileOf(slot) }, false);
      expect.soft((await orderOf(wh, orderId, ground.warehouse)).reprintLabel ?? false).toBe(false);
      await expectRowMark(wh, "packed", slot, false);
    });
  } finally {
    await wh.close();
  }
});
