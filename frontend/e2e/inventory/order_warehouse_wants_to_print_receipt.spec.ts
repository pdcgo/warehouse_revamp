import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Page, Request } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, login, api } from "../shared/restock_helpers";

// ── warehouse:owner wants to print receipts — print receipt order's givens of docs/acceptances/inventory/order.md ─────
//
// print receipt order's regression spec. An acceptance has no test file of its own (docs/acceptances/guide.md): the
// checks for its thens live here, one test.describe per given + when, one test.step("then: …") per then. The rows'
// statuses are the owner's, set by hand — never by this file.
//
// Checks docs 48 and 51 (e2e) as warehouse:owner only — an e2e given runs as its ONE role (e2e-tests-one-role); who
// else may act is proven by the Go acceptance tests. Doc 48's test also reads doc 49's thens (labels printed in one
// session, unboxing video warning printed).
// Removed: warehouse:admin / warehouse:staff of docs 48 and 51; the per-role tests of `(… unboxing warning off)` = doc 50
// (order_acceptance_test.go › _50_ThePrintWithTheWarningOff), `(… status change off)` = doc 52 (frontend ✅,
// frontend/src/pages/print-receipts/stories/Print.stories.tsx › Confirm after printing off) and `(status: processed · 1
// order · reprint)` = doc 53 (order_acceptance_test.go › _53_AReprintMovesNothing) — with their orders and the reprint's
// first print.
// Seed words: Selling 1 = the E2E "Prt Seller" team · Warehouse 1 = the E2E "Prt Warehouse" team · Shop 1 = the E2E
// "Prt Shop" · Product 1 = the E2E `PRK…` product · Rack 1 = the `prt-…` shelf.
//
// Business rules:
// - docs/business/inventory/order.md, How Warehouse Process The Order — the warehouse's first step: staff open the web,
//   print the order's `receipt_file`, and the order is set Processed.
// - docs/technical/frontend/warehouse_order_list_decision.md:
//   · the-print-page-and-the-courier-count-prototype-is-accepted — the list's Cetak Resi opens the print page
//     (/warehouse-orders/print) with the ticked orders, in the list's order; "Konfirmasi setelah dicetak" is ON each time
//     the page opens; an order left out (no label) keeps its step;
//   · the-print-page-previews-each-label (#238b, hfrada's page) — a PREVIEW of every label: each order's marker and
//     papers (`print-receipts-row-<id>`), the orders listed by their AWB (`print-receipts-nav-<id>`: its tick, its status
//     `-step-<id>`, its label as an icon `-label-<id>`); each label read through OrderLabels with that ONE order,
//     recording nothing, and drawn by pdf.js (a canvas — so this file reads the page's ids and words, never the pixels);
//   · the-labels-print-through-the-browser — Print is the browser's print of the ticked labels the page drew, one paper a
//     page (100 × 150 mm by default, a-resi-prints-on-100-by-150-by-default); before it ONE OrderLabels with
//     `record_print` for them; the merged PDF is not opened;
//   · a-label-is-invalid-by-three-simple-checks / a-tick-chooses-what-prints — an order with no label is Tidak valid: it
//     opens unticked, is never sent, and the toast names it (the-print-is-answered-in-toasts — no result alert);
//   · the-confirm-is-asked-before-printing — with the switch on and To confirm orders among what prints, Konfirmasi
//     Pesanan asks BEFORE anything prints; Ubah Status prints, then ONE OrderStatusChange moves the asked orders to
//     Picking (Pengambilan — picked-stands-between-confirmed-and-packed, 61b116a7: `processed` reads Picking, was
//     Packing / Dikemas);
//   · the-warning-box-prints-at-the-labels-foot — the unboxing switch puts the owner's box (WARNING !!! …) at the foot of
//     EVERY label page, drawn by the page (OrderLabels' `unboxing_warning` is no longer asked); remembered on the device
//     (`print-receipts.settings.v1`).
// - one-status-change-for-every-plain-move (the same decision file) — one OrderStatusChange carries the whole list.
//
// Run as warehouse:owner in its own browser session (a fresh device: nothing remembered, nothing printed before).
//
// The ground (beforeAll, root): one warehouse with a rack; one seller (its return warehouse = that warehouse) with a shop
// and a product restocked onto the rack. Per given, orders of 1 unit placed by root, each with a resi of letters and
// digits (an empty resi is Tidak valid) and its own uploaded marketplace label (a 2-page Lazada or a 1-page Shopee),
// except the one the 1-order-without-label given leaves bare. Each order's Order ID starts with a term of its given, so
// the list is narrowed to it (`?q=`).
//
// The WHEN — the owner prints the receipts: Orders › To Confirm, its orders ticked, the bulk bar's Cetak Resi; on the
// print page the switches as the given says, then Print (*Print n Labels*) once every label is drawn, and Konfirmasi
// Pesanan answered *Change Status*. The browser's print is stubbed with a counter and window.open with a recorder
// (headless opens no dialog), so what printed and what opened are counted.
//
// How each then is read:
// - `print page shows chosen orders` — opened at /warehouse-orders/print?ids=<the ticked, in the list's order>, the page
//   shows exactly them in that order, on the preview and in the AWB list (each by its resi, its step To Confirm, its
//   label attached, ticked), and not the order left unticked; the summary counts them. Read before Print.
// - `labels printed in one session` — ONE recording OrderLabels for the warehouse carrying every chosen id in that order,
//   every one included (the preview read each label alone, recording nothing); ONE browser print, no PDF opened; what
//   went to the printer is a paper per label page (Lazada 2 + Shopee 1), in that order, each 100 × 150 mm; the toast says
//   n labels went to the printer.
// - `unboxing video warning printed` — the switch's hint says the box prints; EVERY printed paper carries the box with
//   the owner's words; the server's sentence is not asked; the switch is remembered on the device.
// - `message names order without label` — before Print the order's AWB row and its preview say No label, it opens
//   unticked and the summary counts 1 invalid; the print never sends it — the recording OrderLabels carries the two
//   labelled orders, both in — and the toast names it: "Not printed: #<id> no label".
// - `status of every order changed from pending to processed` — Konfirmasi Pesanan asked BEFORE the print (nothing
//   printed or recorded while it stood), naming exactly the chosen orders; then ONE OrderStatusChange carried them to
//   processed and each came back moved; the toast says they moved to Picking and each AWB row's step reads it; each
//   order's own record says ORDER_STATUS_PROCESSED; on Orders they left To Confirm and stand on Pengambilan (`confirm`).

const RPC = "/warehouse.selling.v1.OrderService";
const PASSWORD = "e2e-acceptance-pass-1";
// The one role the e2e givens run as.
const OWNER = { given: "warehouse:owner", role: "ROLE_WAREHOUSE_OWNER", key: "own" } as const;

const SAMPLES = new URL("../../../examples/receipt_file_samples/", import.meta.url);
type Label = { name: string; pages: number };
const LAZADA: Label = { name: "lazada_lex_03.pdf", pages: 2 };
const SHOPEE: Label = { name: "shopee_reg_01.pdf", pages: 1 };

// The owner's box, as the page draws it at a paper's foot (UnboxingWarning.tsx) — Indonesian in every language.
const WARNING_TITLE = "WARNING !!!";
const WARNING_RULE = "TANPA VIDEO UNBOXING, KOMPLAIN KERUSAKAN / KEKURANGAN TIDAK DITERIMA";
// The print settings this device remembers (settings.ts) — only what differs from the defaults.
const SETTINGS_KEY = "print-receipts.settings.v1";

const PENDING = "ORDER_STATUS_PENDING";
const PROCESSED = "ORDER_STATUS_PROCESSED";
// OrderStatus as the page's status badges carry it (data-status).
const STEP = { [PENDING]: "1", [PROCESSED]: "2" } as const;

// Per given: its condition and its orders' labels, in the order they are placed (null — no label).
const GIVENS = {
  on: { code: "ON", cond: "status: pending · multi orders · unboxing warning on", labels: [LAZADA, SHOPEE, SHOPEE] },
  noLabel: { code: "NL", cond: "status: pending · multi orders · 1 order without label", labels: [SHOPEE, null, SHOPEE] },
} as const;
type Given = keyof typeof GIVENS;

const USERNAME = `e2eprt${OWNER.key}${SUFFIX}`;
// The Order ID's start for a given's orders — the list is searched by it.
const termOf = (g: Given) => `PR${SUFFIX}${GIVENS[g].code}${OWNER.key.toUpperCase()}`;
// The resi an order is placed with — letters and digits, as a label's must be (a-label-is-invalid-by-three-simple-checks).
const resiOf = (g: Given, n: number) => `${termOf(g)}R${n}`;
const SKU = `PRK${SUFFIX}`;

const ground = {
  warehouse: "",
  // given → its orders, in the order they were placed.
  orders: {} as Partial<Record<Given, string[]>>,
  // order id → its resi.
  resis: {} as Record<string, string>,
};
const ordersOf = (g: Given) => ground.orders[g]!;

type LabelsAnswer = { url?: string; expiresAtUnix?: string; results: { orderId: string; included?: boolean; reason?: string }[] };
type Asked = { teamId?: string; orderIds?: string[]; unboxingWarning?: boolean; recordPrint?: boolean };

// The seller's real two-phase upload of one label: RequestUpload, the PUT of the bytes, ConfirmUpload.
async function uploadLabel(page: Page, teamId: string, name: string): Promise<string> {
  const content = readFileSync(new URL(name, SAMPLES));
  const up = await api(page, "document.v1.DocumentService/RequestUpload", {
    teamId,
    resourceType: "DOCUMENT_RESOURCE_TYPE_ORDER_RECEIPT",
    contentType: "application/pdf",
    sizeBytes: content.length,
    filename: name,
  });
  const put = await page.request.fetch(up.uploadUrl, { method: up.method, headers: up.headers, data: content });
  expect(put.status(), `PUT ${name}`).toBe(200);

  return String((await api(page, "document.v1.DocumentService/ConfirmUpload", { uploadToken: up.uploadToken })).document.id);
}

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string) =>
    String((await api(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);

  const seller = await team(`E2E Prt Seller ${SUFFIX}`, `PRTS${SUFFIX}`, "TEAM_TYPE_SELLING");
  ground.warehouse = await team(`E2E Prt Warehouse ${SUFFIX}`, `PRTW${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
  const rack = String(
    (await api(page, "inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `prt-${SUFFIX}`, name: "E2E prt shelf" }))
      .rack.id,
  );
  await api(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 10, minFee: 0 });
  await api(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
    teamId: seller,
    warehouseId: ground.warehouse,
  });

  // The owner's user.
  await api(page, "user.v1.UserService/CreateUser", {
    teamId: ground.warehouse,
    username: USERNAME,
    password: PASSWORD,
    name: `Prt ${OWNER.given} ${SUFFIX}`,
    role: OWNER.role,
  });

  // The seller's product, restocked from its supplier and accepted onto the warehouse's rack — a unit per order.
  const stock = Object.values(GIVENS).reduce((n, g) => n + g.labels.length, 0) + 2;
  const category = await api(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E Prt Cat ${SUFFIX}` });
  const product = String(
    (
      await api(page, "product.v1.ProductService/ProductCreate", {
        teamId: seller,
        productCodePart: SKU,
        name: `E2E ${SKU}`,
        categoryId: category.category.id,
      })
    ).product.id,
  );
  const supplier = String(
    (await api(page, "supplier.v1.SupplierService/SupplierCreate", { teamId: seller, name: `E2E Prt Supplier ${SUFFIX}` })).supplier.id,
  );
  const account = String(
    (
      await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: seller,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E Prt BCA ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-PRT-${SUFFIX}`,
        openingBalance: 10_000_000,
        openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
      })
    ).account.id,
  );
  const raised = await api(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: seller,
    warehouseId: ground.warehouse,
    financeAccountId: account,
    items: [{ productId: product, productCode: SKU, name: `E2E ${SKU}`, count: stock, total: 10_000 * stock, supplierId: supplier }],
  });
  await api(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.warehouse,
    requestId: raised.request.id,
    lines: (raised.request.items as { id: string }[]).map((item) => ({
      itemId: item.id,
      receivedCount: stock,
      placements: [{ placementId: rack, quantity: stock }],
    })),
  });

  const shop = String(
    (
      await api(page, "selling.v1.ShopService/ShopCreate", {
        teamId: seller,
        name: `E2E Prt Shop ${SUFFIX}`,
        shopCode: `PRT${SUFFIX}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  await api(page, "selling.v1.ShopService/ShopUserAdd", { teamId: seller, shopId: shop, userId: ROOT_USER_ID });

  // GIVEN — per given, the orders, pending, each with its resi and its own label (or none, as the given says).
  for (const g of Object.keys(GIVENS) as Given[]) {
    const placed: string[] = [];
    let n = 0;
    for (const label of GIVENS[g].labels) {
      n += 1;
      const document = label ? await uploadLabel(page, seller, label.name) : "";
      const made = await api(page, "selling.v1.OrderService/OrderCreate", {
        idempotencyKey: `e2e-prt-${SUFFIX}-${g}-${OWNER.key}-${n}`,
        shipmentChannelId: "1",
        teamId: seller,
        shopId: shop,
        warehouseId: ground.warehouse,
        customerName: `E2E Prt Buyer ${n}`,
        platformTotal: 100_000,
        platformCreatedAtUnix: Math.floor(Date.now() / 1000),
        orderExternalRefId: `${termOf(g)}${n}`,
        receiptCode: resiOf(g, n),
        items: [{ productId: product, productCode: SKU, name: `E2E ${SKU}`, quantity: 1 }],
        ...(label ? { receipt: { documentId: document, filename: label.name, mimeType: "application/pdf" } } : {}),
      });
      placed.push(String(made.order.id));
      ground.resis[String(made.order.id)] = resiOf(g, n);
    }
    ground.orders[g] = placed;
  }

  await page.close();
});

// ── The owner's session ─────────────────────────────────────────────────────────────────────────────────────────────

// What the page sent: each preview's OrderLabels (one order, nothing recorded), each recording one (Print), each move.
type Sent = { previews: Asked[]; prints: Request[]; moves: Request[] };

// The owner signed in on a fresh device, working in the warehouse — the browser's print counted and window.open
// recorded instead of run, and every OrderLabels / OrderStatusChange the page sends kept.
async function enter(page: Page): Promise<Sent> {
  await page.addInitScript(() => {
    const w = window as unknown as {
      __opened: string[];
      __printed: number;
      open: (url?: string | URL) => Window | null;
      print: () => void;
    };
    w.__opened = [];
    w.__printed = 0;
    w.open = (url?: string | URL) => {
      w.__opened.push(String(url));
      return null;
    };
    w.print = () => {
      w.__printed += 1;
    };
  });
  const sent: Sent = { previews: [], prints: [], moves: [] };
  page.on("request", (req) => {
    if (req.url().endsWith(`${RPC}/OrderLabels`)) {
      const asked = JSON.parse(req.postData() ?? "{}") as Asked;
      if (asked.recordPrint) sent.prints.push(req);
      else sent.previews.push(asked);
    }
    if (req.url().endsWith(`${RPC}/OrderStatusChange`)) sent.moves.push(req);
  });

  await login(page, USERNAME, PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ground.warehouse);

  return sent;
}

// The order's own record, read with the owner's token — its status, as the server keeps it.
async function statusOf(page: Page, orderId: string): Promise<string> {
  const res = await api(page, "selling.v1.OrderService/OrderDetail", { teamId: ground.warehouse, orderId });
  return String(res.order?.status ?? "");
}

const opened = (page: Page) => page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);
const printedCount = (page: Page) => page.evaluate(() => (window as unknown as { __printed: number }).__printed);

// The toasts the page answers a print with (the-print-is-answered-in-toasts).
const toast = (page: Page, text: string) => page.locator('[data-scope="toast"][data-part="root"]').filter({ hasText: text });

// The ids behind the rows of a list, top to bottom.
const rowIds = (page: Page, prefix: string) =>
  page
    .locator(`[data-testid^="${prefix}"]`)
    .evaluateAll((rows, p) => rows.map((row) => row.getAttribute("data-testid")!.slice(p.length)).filter((id) => /^\d+$/.test(id)), prefix);

// What went to the browser's print — its papers as `<order id>-<page>`, in the print's order, and each paper's size.
const printedPapers = (page: Page) =>
  page
    .getByTestId("print-receipts-print-root")
    .locator("[data-paper]")
    .evaluateAll((papers) =>
      papers.map((p) => ({ id: p.getAttribute("data-testid")!.replace("print-receipts-print-paper-", ""), size: p.getAttribute("data-paper") })),
    );

// WHEN, the list's door — the given's orders on To Confirm (narrowed by their Order ID), `ticked` ticked, the bulk bar's
// Cetak Resi. The print page opens with them in the list's order, which is returned.
async function openFromBulkBar(page: Page, term: string, ticked: string[]): Promise<string[]> {
  await page.goto(`/warehouse-orders?q=${term}`);
  await expect(page.getByTestId("pick-tab-toConfirm")).toHaveAttribute("aria-selected", "true");
  for (const id of ticked) {
    await expect(page.getByTestId(`pick-queue-row-${id}`)).toBeVisible();
    await page.getByTestId(`pick-queue-select-${id}`).click();
  }
  await expect(page.getByTestId("pick-queue-bulk-count")).toContainText(String(ticked.length));
  const inListOrder = (await rowIds(page, "pick-queue-row-")).filter((id) => ticked.includes(id));
  expect(inListOrder).toHaveLength(ticked.length);

  await page.getByTestId("pick-queue-bulk-print").click();
  await expect(page).toHaveURL(new RegExp(`/warehouse-orders/print\\?ids=${inListOrder.join("(,|%2C)")}$`));
  await expect(page.getByTestId("print-receipts-orders")).toBeVisible();
  for (const id of inListOrder) await expect(page.getByTestId(`print-receipts-step-${id}`)).toBeVisible();

  return inListOrder;
}

// Konfirmasi Pesanan as it stood: its sentence, the orders it named, and what had printed / been recorded by then.
type Question = { message: string; orders: string[]; printedBefore: number; recordedBefore: number };

// Print pressed once every label is drawn — Print says how many it sends (`sends`) and is off while one is still being
// drawn. Konfirmasi Pesanan, when `answer` expects it, is read while it stands, then `answer` is pressed. Returns the
// recording OrderLabels and its answer once the toast says the labels went to the printer — and what that toast says.
async function print(page: Page, sent: Sent, sends: number, answer: "confirm-action" | "print-receipts-print-only" | null) {
  const button = page.getByTestId("print-receipts-print");
  await expect(button).toHaveText(`Print ${sends} Label${sends === 1 ? "" : "s"}`);
  await expect(button).toBeEnabled({ timeout: 30_000 });
  const recorded = page.waitForResponse(
    (res) => res.url().endsWith(`${RPC}/OrderLabels`) && Boolean((JSON.parse(res.request().postData() ?? "{}") as Asked).recordPrint),
  );
  await button.click();

  let question: Question | null = null;
  if (answer) {
    const dialog = page.getByRole("alertdialog");
    await expect(dialog.getByTestId("print-receipts-confirm-dialog")).toBeVisible();
    question = {
      message: ((await dialog.getByTestId("print-receipts-confirm-message").textContent()) ?? "").replace(/\s+/g, " ").trim(),
      orders: await rowIds(page, "print-receipts-confirm-order-"),
      printedBefore: await printedCount(page),
      recordedBefore: sent.prints.length,
    };
    await dialog.getByTestId(answer).click();
  }
  const res = await recorded;
  const said = toast(page, "sent to the printer").first();
  await expect(said).toBeVisible();

  return {
    status: res.status(),
    asked: JSON.parse(res.request().postData() ?? "{}") as Asked,
    answer: (await res.json()) as LabelsAnswer,
    question,
    said: ((await said.textContent()) ?? "").replace(/\s+/g, " ").trim(),
  };
}
type Printed = Awaited<ReturnType<typeof print>>;

// `labels printed in one session` — ONE recording OrderLabels for the warehouse with every chosen id in order, every one
// in (the preview read each label alone, recording nothing); ONE browser print and no PDF opened; `papers`
// (`<id>-<page>`) went to the printer in that order, each on a 100 × 150 mm paper; the toast says so.
async function expectOneSession(page: Page, sent: Sent, printed: Printed, chosen: string[], papers: string[]) {
  expect.soft(printed.status).toBe(200);
  expect.soft(sent.prints, "recording OrderLabels calls").toHaveLength(1);
  expect.soft(printed.asked.teamId).toBe(ground.warehouse);
  expect.soft(printed.asked.orderIds).toEqual(chosen);
  expect.soft(printed.answer.results).toEqual(chosen.map((orderId) => ({ orderId, included: true })));
  expect.soft(sent.previews.filter((a) => (a.orderIds ?? []).length !== 1), "previews asking more than one order").toEqual([]);
  expect.soft([...new Set(sent.previews.flatMap((a) => a.orderIds ?? []))].sort(), "the labels the preview read").toEqual([...chosen].sort());

  expect.soft(await printedCount(page), "browser prints").toBe(1);
  expect.soft(await opened(page), "PDFs opened").toEqual([]);
  const went = await printedPapers(page);
  expect.soft(went.map((p) => p.id), "papers printed").toEqual(papers);
  expect.soft(went.filter((p) => p.size !== "100x150"), "papers not 100 × 150 mm").toEqual([]);
  expect.soft(printed.said).toContain(`${chosen.length} labels sent to the printer`);
}

// On Orders (narrowed by the term): the orders are not on the `away` tab and stand on `here`.
async function expectOnTab(page: Page, term: string, ids: string[], here: "toConfirm" | "confirm") {
  const away = here === "toConfirm" ? "confirm" : "toConfirm";
  await page.goto(`/warehouse-orders?step=${away}&q=${term}`);
  await expect(page.getByTestId(`pick-tab-${away}`)).toHaveAttribute("aria-selected", "true");
  // An empty tab draws its table's header and the empty hint below it — either says the list has loaded.
  await expect(page.getByTestId("pick-queue-table").or(page.getByTestId("pick-queue-empty")).first()).toBeVisible();
  for (const id of ids) await expect.soft(page.getByTestId(`pick-queue-row-${id}`)).toHaveCount(0);
  await page.getByTestId(`pick-tab-${here}`).click();
  await expect(page.getByTestId(`pick-tab-${here}`)).toHaveAttribute("aria-selected", "true");
  for (const id of ids) await expect.soft(page.getByTestId(`pick-queue-row-${id}`)).toBeVisible();
}

// A Chakra switch on the page: its label pressed, its hidden checkbox read.
async function setSwitch(page: Page, testId: string, label: string, on: boolean) {
  const box = page.getByTestId(testId).locator('input[type="checkbox"]');
  if ((await box.isChecked()) !== on) await page.getByTestId(testId).getByText(label).click();
  if (on) {
    await expect(box).toBeChecked();
  } else {
    await expect(box).not.toBeChecked();
  }
}

// ── The givens ──────────────────────────────────────────────────────────────────────────────────────────────────────

test.describe(`warehouse:owner wants to print receipts (${GIVENS.on.cond})`, () => {
  test(`${OWNER.given} print receipt order`, async ({ page }) => {
    const sent = await enter(page);
    const term = termOf("on");
    // Two of the three ticked — a Lazada (2 pages) and a Shopee (1); the third is not chosen.
    const [lazada, shopee, notChosen] = ordersOf("on") as [string, string, string];
    for (const id of [lazada, shopee, notChosen]) expect(await statusOf(page, id)).toBe(PENDING);

    // WHEN — ticked on To Confirm, Cetak Resi; on the print page the unboxing switch on, then Print, Change Status.
    const chosen = await openFromBulkBar(page, term, [lazada, shopee]);

    // Read as the page opened, before Print moves anything.
    await test.step("then: print page shows chosen orders", async () => {
      await expect.soft(page.getByTestId("print-receipts-heading")).toHaveText("Print Labels");
      expect.soft(await rowIds(page, "print-receipts-row-"), "the preview's labels").toEqual(chosen);
      expect.soft(await rowIds(page, "print-receipts-nav-"), "the AWB list's rows").toEqual(chosen);
      for (const id of chosen) {
        await expect.soft(page.getByTestId(`print-receipts-nav-awb-${id}`)).toHaveText(ground.resis[id]!);
        await expect.soft(page.getByTestId(`print-receipts-step-${id}`)).toHaveAttribute("data-status", STEP[PENDING]);
        await expect.soft(page.getByTestId(`print-receipts-label-${id}`)).toHaveAttribute("data-label", "attached");
        await expect.soft(page.getByTestId(`print-receipts-check-${id}`).locator('input[type="checkbox"]')).toBeChecked();
      }
      await expect.soft(page.getByTestId(`print-receipts-row-${notChosen}`)).toHaveCount(0);
      await expect.soft(page.getByTestId(`print-receipts-nav-${notChosen}`)).toHaveCount(0);
      await expect.soft(page.getByTestId("print-receipts-summary-total")).toHaveText(String(chosen.length));
      await expect.soft(page.getByTestId("print-receipts-summary-invalid")).toHaveText("0");
    });

    // "Konfirmasi setelah dicetak" is ON as the page opens; the unboxing switch, never touched on this device, is off.
    await expect(page.getByTestId("print-receipts-status-change").locator('input[type="checkbox"]')).toBeChecked();
    await setSwitch(page, "print-receipts-unboxing", "Unboxing warning", true);
    await expect(page.getByTestId("print-receipts-unboxing-hint")).toHaveText("The warning box prints at the foot of every label page.");
    const printed = await print(page, sent, chosen.length, "confirm-action");
    // Ubah Status moves them once the labels are sent — its toast, while it stands. picked-stands-between-confirmed-and-
    // packed: `processed` reads Picking (was Packing).
    const movedSaid = await toast(page, `${chosen.length} orders moved to Picking`)
      .waitFor({ state: "visible", timeout: 15_000 })
      .then(
        () => true,
        () => false,
      );

    await test.step("then: labels printed in one session", async () => {
      // In the print's order — the list's: a paper per page, the Lazada's two.
      const papers = chosen.flatMap((id) => (id === lazada ? [`${id}-1`, `${id}-2`] : [`${id}-1`]));
      await expectOneSession(page, sent, printed, chosen, papers);
    });

    await test.step("then: unboxing video warning printed", async () => {
      // Drawn by the page — the server's one sentence is no longer asked for.
      expect.soft(printed.asked.unboxingWarning ?? false, "the print asked the server's sentence").toBe(false);
      // EVERY paper that went to the printer carries the owner's box, with his words.
      const papers = page.getByTestId("print-receipts-print-root").locator("[data-paper]");
      await expect.soft(papers).toHaveCount(LAZADA.pages + SHOPEE.pages);
      for (const paper of await papers.all()) {
        const box = paper.getByTestId("resi-warning");
        await expect.soft(box, `the box on ${await paper.getAttribute("data-testid")}`).toHaveCount(1);
        await expect.soft(box).toContainText(WARNING_TITLE);
        await expect.soft(box).toContainText(WARNING_RULE);
      }
      // Remembered on this device.
      const stored = await page.evaluate((k) => window.localStorage.getItem(k), SETTINGS_KEY);
      expect.soft((JSON.parse(stored ?? "{}") as { warning?: boolean }).warning, `${SETTINGS_KEY} warning`).toBe(true);
    });

    await test.step("then: status of every order changed from pending to processed", async () => {
      // Asked BEFORE the print — Konfirmasi Pesanan named exactly the chosen orders while nothing had printed.
      expect.soft(printed.question, "Konfirmasi Pesanan asked").not.toBeNull();
      if (printed.question) {
        // picked-stands-between-confirmed-and-packed: `processed` reads Picking (was Packing).
        expect.soft(printed.question.message).toContain(`${chosen.length} orders at To confirm will be changed to Picking together with the print.`);
        expect.soft(printed.question.orders, "the orders it names").toEqual(chosen);
        expect.soft(printed.question.printedBefore, "browser prints before the answer").toBe(0);
        expect.soft(printed.question.recordedBefore, "recording OrderLabels before the answer").toBe(0);
      }
      // ONE OrderStatusChange, after the print, carrying exactly the chosen orders to processed — each moved.
      expect.soft(sent.moves, "OrderStatusChange calls").toHaveLength(1);
      const move = sent.moves[0];
      if (move) {
        const body = JSON.parse(move.postData() ?? "{}") as { orderIds?: string[]; to?: string };
        expect.soft([...(body.orderIds ?? [])].sort()).toEqual([...chosen].sort());
        expect.soft(body.to).toBe(PROCESSED);
        const results = ((await (await move.response())?.json()) as { results?: { orderId: string; moved?: boolean }[] })?.results ?? [];
        for (const id of chosen) expect.soft(results.find((x) => x.orderId === id)?.moved, `#${id} moved`).toBe(true);
      }
      expect.soft(movedSaid, `the toast "${chosen.length} orders moved to Picking"`).toBe(true);
      for (const id of chosen) {
        await expect.soft(page.getByTestId(`print-receipts-step-${id}`)).toHaveAttribute("data-status", STEP[PROCESSED]);
        expect.soft(await statusOf(page, id)).toBe(PROCESSED);
      }
      await expectOnTab(page, term, chosen, "confirm");
    });

    // Not a then of this given — the order not chosen was not touched.
    expect.soft(await statusOf(page, notChosen)).toBe(PENDING);
  });
});

test.describe(`warehouse:owner wants to print receipts (${GIVENS.noLabel.cond})`, () => {
  test(`${OWNER.given} print receipt order`, async ({ page }) => {
    const sent = await enter(page);
    const ids = ordersOf("noLabel");
    const bare = ids[1]!;

    // WHEN — all three ticked, Cetak Resi, Print, Change Status.
    const chosen = await openFromBulkBar(page, termOf("noLabel"), ids);
    // The two with a label, in the page's order (the list's).
    const labelled = chosen.filter((id) => id !== bare);
    // Before the print: the page names the order with no label — its AWB row, its preview, the summary.
    const before = {
      label: await page.getByTestId(`print-receipts-label-${bare}`).getAttribute("data-label"),
      labelText: (await page.getByTestId(`print-receipts-paper-label-${bare}`).textContent()) ?? "",
      inPlace: (await page.getByTestId(`print-receipts-missing-${bare}`).textContent()) ?? "",
      invalid: (await page.getByTestId("print-receipts-summary-invalid").textContent()) ?? "",
      ticked: await page.getByTestId(`print-receipts-check-${bare}`).locator('input[type="checkbox"]').isChecked(),
    };
    const printed = await print(page, sent, labelled.length, "confirm-action");

    await test.step("then: message names order without label", async () => {
      expect.soft(before.label, "its AWB row before the print").toBe("noLabel");
      expect.soft(before.labelText, "its preview's label line").toContain("No label");
      expect.soft(before.inPlace, "said in its paper's place").toContain("No label — ask the seller to attach it.");
      expect.soft(before.invalid, "the summary's Invalid").toBe("1");
      expect.soft(before.ticked, "it opens unticked").toBe(false);

      // The print never sends it — the recording OrderLabels carries the two labelled orders, both in.
      expect.soft(sent.prints, "recording OrderLabels calls").toHaveLength(1);
      expect.soft(printed.asked.orderIds).toEqual(labelled);
      expect.soft(printed.answer.results).toEqual(labelled.map((orderId) => ({ orderId, included: true })));
      // The toast names it.
      expect.soft(printed.said).toContain(`${labelled.length} labels sent to the printer`);
      expect.soft(printed.said).toContain(`Not printed: #${bare} no label`);
      await expect.soft(page.getByTestId(`print-receipts-label-${bare}`)).toHaveAttribute("data-label", "noLabel");
    });

    // Not a then of this given — the print holds the two labels, and the order left out keeps its step while the two
    // printed move (the-print-page-and-the-courier-count-prototype-is-accepted: "an order left out (no label) keeps its
    // step").
    expect.soft((await printedPapers(page)).map((p) => p.id)).toEqual(labelled.map((id) => `${id}-1`));
    expect.soft(printed.question?.orders, "Konfirmasi Pesanan names the two").toEqual(labelled);
    // picked-stands-between-confirmed-and-packed: `processed` reads Picking (was Packing).
    await expect.soft(toast(page, `${labelled.length} orders moved to Picking`)).toBeVisible({ timeout: 15_000 });
    const move = sent.moves[0];
    expect.soft([...((JSON.parse(move?.postData() ?? "{}") as { orderIds?: string[] }).orderIds ?? [])].sort()).toEqual([...labelled].sort());
    expect.soft(await statusOf(page, bare)).toBe(PENDING);
  });
});
