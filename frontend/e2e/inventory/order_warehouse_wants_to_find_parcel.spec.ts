import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";

// ── find parcel — the checks behind docs/acceptances/inventory/order.md (### process: hand over) ─────────────────────
//
// find parcel's regression spec. An acceptance has no test file of its own (docs/acceptances/guide.md): the checks for
// its thens live here, one test.describe per given + when, one test.step("then: …") per then. The rows' statuses are the
// owner's, set by hand — never by this file.
//
// ONE role (e2e-tests-one-role): givens 91–95 are typed frontend with their thens still ⬜, so each keeps ONE e2e test,
// as warehouse:owner. Removed: their warehouse:admin / warehouse:staff runs and the orders only those used.
//
// Seed words: Selling 1 = the E2E Find Parcel Seller team · Shop 1 = its E2E Find Parcel Shop · Warehouse 1 = the E2E
// Find Parcel WH team · Product 1 = the E2E "Kaos Biru Cari …" product · Rack 1 = its rack fp-… · Account 1 = the E2E
// find parcel BCA account (Rp 0).
//
// #183 (2026-12-01): the order status `picked` is now `packed` — Packed / Dikemas on screen, ORDER_STATUS_PACKED, the
// warehouse step and tab `packed` (docs/business/order/context_decision.md#the-picked-status-is-renamed-packed-inside-too).
// The acceptance rows still read *picked*: the titles quoting them keep the word, the checks inside them read packed.
//
// Business rules:
// - scanning-is-the-crews-hands (docs/technical/frontend/warehouse_order_list_decision.md): packed parcels go straight
//   into sacks and piles; to get one out again the crew opens Find Parcel for THAT order and scans the labels in the pile
//   until one sounds a match. The dialog is opened for ONE order; every scan is compared with that order's resi, its MP
//   order id (the Order ID) and its id, on screen, with no API; a match is the right sound and a green answer,
//   anything else the wrong sound. each-scan-answers-with-its-own-sound (hfrada 61b116a7): the sounds are the
//   warehouse's own files — the parcel found plays `correct`, not this one plays `wrong` (were the browser's two tones).
// - a-label-scan-reads-the-ref-or-the-receipt (docs/business/inventory/order_decision.md): a label is read by its
//   Order ID or its receipt — so an order with no resi recorded is still found by its Order ID.
// - the-seller-edits-the-resi-until-handover (same file): the resi can change after the label was printed; the old
//   label then carries a number the order no longer has.
// - the acceptance's own risk, a-same-order-id-matches-another-parcel (docs/acceptances/inventory/order.md): an Order ID
//   may sit on two live orders of one shop (warned at create, not refused), so scanning the OTHER order's label reads
//   Match when the scan is the Order ID printed on it. A different resi tells them apart; the Order ID does not. The
//   given checks the system as it is.
//
// The WHEN — warehouse:owner opens Orders on the order's tab (Selesai dikemas for packed, Sudah diserahkan for
// shipping), narrowed by its Order ID, opens the row's menu › Find Parcel, and scans a label's code. The dialog hears the
// scanner alone — no field (find-parcel-listens-to-the-scanner-alone): the scanner types the code in a burst and presses
// Enter, heard from the whole window.
// ⚠ Find Parcel is in a row's ⋯ only once handed over (a-rows-acts-are-all-in-its-menu-by-status: *Cari Paket only once
// handed over*; the order's own page likewise, a-handed-over-order-offers-cari-paket). The givens at *picked* (packed:
// 91, 93, 94) find no Find Parcel at Selesai dikemas — a then-vs-decision conflict, reported (#574); those tests are left
// failing at the door (openFind).
//
// How each then is read:
// - `scan shows match with right sound` — the dialog's answer is green (data-match true, find-parcel-stage *found*):
//   "Parcel found", with the scanned code under it; and the sound it played is the RIGHT one — the file `correct`
//   (each-scan-answers-with-its-own-sound: *the parcel found*), recorded as the page plays it (headless has no speaker) —
//   not the one the same dialog plays right after for a code no order carries (`wrong`).
// - `scan shows not this parcel with wrong sound` — the answer is red (data-match false, stage *wrong*): "Not this
//   parcel", with the scanned code; and the sound is the WRONG one — the file `wrong` (*not found, or not this one*) —
//   not the one the same dialog plays right after for the order's own label (`correct`).
// - `order status unchanged` — nothing was sent to change a status while the dialog was open; after it the order's own
//   record still reads ORDER_STATUS_PACKED with no new status row on its timeline, and it still stands on Selesai dikemas.
//
// Which code is scanned:
//   (its label scanned)                         the order's resi.
//   (another order's label scanned)             another order's resi, then its Order ID — both "not this parcel".
//   (no resi recorded · its Order ID scanned)   its Order ID; the dialog's "looking for" shows no resi (—).
//   (resi changed after label printed · …)      the FIRST resi (the one on the old label); the order's own label now
//                                               carries the new one, which is the right sound's reference.
//   (2 orders with same Order ID · other …)     the Order ID printed on the twin's label — the risk's case. Its resi, which
//                                               tells them apart, is scanned after the then as a regression (no then).
//
// Regression beside them (no then): the order's own id matches too (the third of the codes the dialog compares). It
// signs in as warehouse:staff, so the warehouse keeps that user. Its order is handed over (shipping): Find Parcel is
// offered on a handed-over order alone (a-rows-acts-are-all-in-its-menu-by-status) — it was a picked one; the codes the
// dialog compares do not read the status.
//
// GROUND (beforeAll, as root, through the API): a selling team of its own (root owns it), a warehouse it returns to with
// a warehouse:owner and the regression's warehouse:staff, a Shopee shop, 24 units of one product accepted onto a rack
// there. Six orders of 1 unit, each with its own Order ID and resi unless the given says otherwise: picked (its label),
// shipping (another order's label), picked with no resi, picked whose resi the seller changed after
// (OrderReceiptUpdate), and two shipping twins sharing one Order ID; one shipping order for the regression. Seeded in
// beforeAll so a worker restarted after a failure seeds its own.

const RPC = "/warehouse.selling.v1.OrderService";
const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-findparcel-pass-1";
const PRODUCT = `Kaos Biru Cari ${SUFFIX}`;
const SKU = `FPK${SUFFIX}`;

// The givens' role. The regression signs in as the warehouse's staff ("wstf"): a user of its own, not a role tested.
const OWNER = { key: "wown", role: "ROLE_WAREHOUSE_OWNER", label: "warehouse:owner" } as const;
const STAFF = { key: "wstf", role: "ROLE_WAREHOUSE_STAFF", label: "warehouse:staff" } as const;

const COND_LABEL = "status: picked · 1 order · its label scanned";
const COND_OTHER = "status: shipping · 1 order · another order's label scanned";
const COND_NO_RESI = "status: picked · 1 order · no resi recorded · its Order ID scanned";
const COND_RESI_CHANGED = "status: picked · 1 order · resi changed after label printed · old label scanned";
const COND_SAME_REF = "status: shipping · 2 orders with same Order ID · other order's label scanned";

// ⚠ CONFLICT (#574, the merge of hfrada 61b116a7): givens 91, 93 and 94 find a parcel at *picked* (= packed since
// #183, Selesai dikemas). a-rows-acts-are-all-in-its-menu-by-status (warehouse_order_list_decision.md, owner 2026-12-29)
// offers Cari Paket ONLY once handed over — *before that the parcel is on the packing table, not in a pile* — and so do
// find-parcel-listens-to-the-scanner-alone (*opened from a row's ⋯ at Sudah diserahkan, and the order's own page*) and
// a-handed-over-order-offers-cari-paket (warehouse_order_detail_decision.md). The rows (docs/acceptances/inventory/order.md,
// hfrada 2026-11-17) are older than the decision: no door opens Find Parcel for a packed order any more
// (RowActions.tsx `from === "handover"`, warehouse-order-detail `inThePile`). Each of the three keeps its then-steps on the
// row's literal given and is expected to fail at the door; the same dialog, its codes and sounds are proven on the
// shipping givens 92 and 95 and on the regression below. The rows' rewording (or Cari Paket at Selesai dikemas) is the
// owner's pick, reported in #574's tester report.
const CONFLICT_FIND_AT_PACKED =
  "conflict: a-rows-acts-are-all-in-its-menu-by-status — Cari Paket is offered only once handed over (the parcel is on the packing table before that); the given is at picked (= packed), so no door opens Find Parcel for it";

const userOf = (key: string) => `e2efp${key}${SUFFIX}`;
const nameOf = (label: string) => `Find Parcel ${label} ${SUFFIX}`;
// The marketplace's Order ID and the resi on the label — each carries the run's suffix. The twins share one Order ID
// (the slot "tw"), each with a resi of its own.
const refOf = (slot: string) => `FPO${SUFFIX}${slot.toUpperCase()}`;
const resiOf = (slot: string) => `FPR${SUFFIX}${slot.toUpperCase()}`;
// The number the resi-changed order carries now — its seller changed it after the label (resiOf) was printed.
const newResiOf = (slot: string) => `${resiOf(slot)}NEW`;
// A label no order carries.
const UNKNOWN = `FPX${SUFFIX}NONE`;

const ground = {
  team: "",
  warehouse: "",
  shop: "",
  // slot ("pk", "sh", "nr", "rc", "twa", "twb", "reg") → order id
  orders: {} as Record<string, string>,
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

type MoveResult = { orderId?: string; moved?: boolean; status?: string; refusedReason?: string };

async function move(page: Page, teamId: string, orderId: string, to: string): Promise<MoveResult> {
  const res = await ok<{ results: MoveResult[] }>(page, "selling.v1.OrderService/OrderStatusChange", {
    teamId,
    orderIds: [orderId],
    to: `ORDER_STATUS_${to}`,
  });

  return res.results[0] ?? {};
}

async function signInAs(page: Page, key: string, teamId: string) {
  await signIn(page, userOf(key), PASSWORD);
  // Work in the warehouse: the active team is per tab, in sessionStorage (TeamContext).
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamId);
}

type Log = { status?: string };
type OrderRecord = { status: string; receiptCode?: string; timelineLogs?: Log[] };

// The order as the server keeps it, read in the warehouse.
async function orderOf(page: Page, orderId: string): Promise<OrderRecord> {
  return (await ok(page, "selling.v1.OrderService/OrderDetail", { teamId: ground.warehouse, orderId })).order as OrderRecord;
}

// The order's status rows on its timeline (a note row carries no status).
const statusRows = (order: OrderRecord) => (order.timelineLogs ?? []).filter((l) => Boolean(l.status)).length;

// ── the scanner's ear ───────────────────────────────────────────────────────────────────────────────────────────────────

// lib/beep.ts plays the warehouse's own sound files, each on an audio element (each-scan-answers-with-its-own-sound —
// they were two oscillator tones). Headless has no speaker, so the page writes down which FILE each play asked for — its
// name (correct, wrong, …) — before the browser's own play runs, whose refusal is swallowed. Installed before the app
// loads.
type Sound = string;

async function installEar(page: Page) {
  await page.addInitScript(() => {
    const heard: string[] = [];
    (window as unknown as { __heard: string[] }).__heard = heard;
    const NAMES = ["belum-selesai-packing", "check-error", "order-return", "on-the-way", "fulfilled", "correct", "wrong"];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      const file = decodeURIComponent((this.currentSrc || this.src).split(/[?#]/)[0]!.split("/").pop() ?? "");
      heard.push(NAMES.find((name) => file.startsWith(`${name}.`) || file.startsWith(`${name}-`)) ?? file);
      try {
        return play.call(this).catch(() => {});
      } catch {
        return Promise.resolve();
      }
    };
  });
}

async function heard(page: Page): Promise<Sound[]> {
  return page.evaluate(() => (window as unknown as { __heard?: string[] }).__heard ?? []);
}

// Watch the page for a status change being sent.
function watchMoves(page: Page) {
  const sent = { n: 0 };
  page.on("request", (req) => {
    if (req.url().endsWith(`${RPC}/OrderStatusChange`)) sent.n += 1;
  });

  return sent;
}

// ── the WHEN ────────────────────────────────────────────────────────────────────────────────────────────────────────────

// Orders on the order's tab, narrowed by its Order ID › the row's menu › Find Parcel.
// ⚠ a-rows-acts-are-all-in-its-menu-by-status: Find Parcel is a line of the ⋯ at Sudah diserahkan alone (*before that the
// parcel is on the packing table*) — so at Selesai dikemas (`packed`) it is looked for, and missed, here.
async function openFind(page: Page, step: "packed" | "handover", slot: string, refSlot = slot) {
  const orderId = ground.orders[slot]!;
  await page.goto(`/warehouse-orders?step=${step}&q=${refOf(refSlot)}`);
  await expect(page.getByTestId(`pick-tab-${step}`)).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId(`pick-queue-row-${orderId}`)).toBeVisible({ timeout: 15_000 });

  await page.getByTestId(`pick-queue-actions-${orderId}`).click();
  const find = page.getByTestId(`pick-queue-find-${orderId}`);
  await expect(find, `Find Parcel in the ⋯ of #${orderId} on ${step}`).toBeVisible();
  await find.click();
  const dialog = page.getByTestId("find-parcel-dialog");
  await expect(dialog).toBeVisible();
  // find-parcel-listens-to-the-scanner-alone: no field to type into — it is looking, and hears the scanner from the window.
  await expect(page.getByTestId("find-parcel-stage")).toHaveAttribute("data-state", "looking");
  await expect(dialog.getByRole("textbox"), "no scan field").toHaveCount(0);
}

// One scan into the dialog — the scanner types the code in a burst and presses Enter, heard with no field — and the ONE
// sound it played. A burst a slow machine broke (nothing heard, or a part of the code taken) is scanned again.
async function scan(page: Page, code: string): Promise<Sound> {
  let sound: Sound = "";
  await expect(async () => {
    const before = (await heard(page)).length;
    if (code.length >= 2) {
      await page.keyboard.type(code);
      await page.keyboard.press("Enter");
    } else {
      // A one-digit order id (a fresh worker database's first orders) is no scan: a burst is 2 keys or more
      // (useScannerEvents SCAN_MIN_LENGTH — a stray key is no code), and no label carries a one-digit number. It goes in
      // by the dialog's other door, a paste — find-parcel-listens-to-the-scanner-alone: *a number pasted with the dialog
      // open counts as one scan*.
      await page.evaluate((text) => {
        const data = new DataTransfer();
        data.setData("text", text);
        window.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data }));
      }, code);
    }
    await expect.poll(async () => (await heard(page)).length, { timeout: 2_000 }).toBeGreaterThan(before);
    // The scanned text, under the answer.
    await expect(page.getByTestId("find-parcel-code")).toHaveText(code, { timeout: 1_000 });
    const now = await heard(page);
    expect(now.length, `${code}: one scan, one sound`).toBe(before + 1);
    sound = now[before]!;
  }).toPass({ timeout: 20_000 });
  await expect(page.getByTestId("find-parcel-result")).toContainText(code);
  // (The field that emptied itself for the next parcel is gone — find-parcel-listens-to-the-scanner-alone: the next scan
  // is heard as this one was.)

  return sound;
}

async function expectMatch(page: Page, code: string) {
  const result = page.getByTestId("find-parcel-result");
  await expect.soft(result, `${code}: the answer is a match`).toHaveAttribute("data-match", "true");
  // find-parcel-listens-to-the-scanner-alone: one place says it — *found*, "Parcel found" (was "Match — this is the parcel").
  await expect.soft(page.getByTestId("find-parcel-stage"), `${code}: found`).toHaveAttribute("data-state", "found");
  await expect.soft(result).toContainText("Parcel found");
  await expect.soft(result).toContainText(code);
}

async function expectNoMatch(page: Page, code: string) {
  const result = page.getByTestId("find-parcel-result");
  await expect.soft(result, `${code}: the answer is not a match`).toHaveAttribute("data-match", "false");
  await expect.soft(page.getByTestId("find-parcel-stage"), `${code}: not this one`).toHaveAttribute("data-state", "wrong");
  await expect.soft(result).toContainText("Not this parcel");
  await expect.soft(result).toContainText(code);
}

// The right sound (each-scan-answers-with-its-own-sound — *the parcel found*): the file `correct`, not the `wrong` one the
// same dialog plays right after for a code no order carries. (Was: a tone higher and shorter than the wrong one.)
async function expectRightSound(page: Page, sound: Sound, unknown: string) {
  const wrong = await scan(page, unknown);
  await expect(page.getByTestId("find-parcel-result"), "the reference scan is a no-match").toHaveAttribute("data-match", "false");
  expect.soft(sound, "the match's sound differs from the wrong one").not.toEqual(wrong);
  expect.soft(sound, "the right sound is the file correct").toBe("correct");
  expect.soft(wrong, "the reference no-match plays the file wrong").toBe("wrong");
}

// The wrong sound (each-scan-answers-with-its-own-sound — *not found, or not this one*): the file `wrong`, not the
// `correct` one the same dialog plays right after for the order's own label. (Was: a tone lower and longer.)
async function expectWrongSound(page: Page, sound: Sound, ownLabel: string) {
  const good = await scan(page, ownLabel);
  await expect(page.getByTestId("find-parcel-result"), "the reference scan is a match").toHaveAttribute("data-match", "true");
  expect.soft(sound, "the no-match's sound differs from the right one").not.toEqual(good);
  expect.soft(sound, "the wrong sound is the file wrong").toBe("wrong");
  expect.soft(good, "the reference match plays the file correct").toBe("correct");
}

// ── the ground ──────────────────────────────────────────────────────────────────────────────────────────────────────────

async function seed(browser: Browser) {
  const page = await browser.newPage();
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string) =>
    String((await ok(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
  ground.team = await team(`E2E Find Parcel Seller ${SUFFIX}`, `FPS${SUFFIX}`, "TEAM_TYPE_SELLING");
  ground.warehouse = await team(`E2E Find Parcel WH ${SUFFIX}`, `FPW${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
  await ok(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
    teamId: ground.team,
    warehouseId: ground.warehouse,
  });
  await ok(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 1, minFee: 0 });

  for (const r of [OWNER, STAFF]) {
    await ok(page, "user.v1.UserService/CreateUser", {
      teamId: ground.warehouse,
      username: userOf(r.key),
      password: PASSWORD,
      name: nameOf(r.label),
      role: r.role,
    });
  }

  ground.shop = String(
    (
      await ok(page, "selling.v1.ShopService/ShopCreate", {
        teamId: ground.team,
        name: `E2E Find Parcel Shop ${SUFFIX}`,
        shopCode: `FPP${SUFFIX}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  await ok(page, "selling.v1.ShopService/ShopUserAdd", { teamId: ground.team, shopId: ground.shop, userId: ROOT_USER_ID });

  // 24 units of the product on the warehouse's rack, paid from the seller's operational account.
  const rack = String((await ok(page, "inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `fp-${SUFFIX}` })).rack.id);
  const category = (await ok(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E Find Parcel ${SUFFIX}` })).category.id;
  const product = (
    await ok(page, "product.v1.ProductService/ProductCreate", {
      teamId: ground.team,
      productCodePart: SKU,
      name: PRODUCT,
      categoryId: category,
    })
  ).product;
  const account = (
    await ok(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
      teamId: ground.team,
      type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
      provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
      name: `E2E find parcel ${SUFFIX}`,
      holderName: "E2E",
      accountNumber: `E2E-OFP-${SUFFIX}`,
      openingBalance: 0,
      openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
    })
  ).account.id;
  const restock = await ok(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground.team,
    warehouseId: ground.warehouse,
    financeAccountId: account,
    items: [{ productId: product.id, productCode: product.productCode, name: PRODUCT, count: 24, total: 240_000 }],
  });
  await ok(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.warehouse,
    requestId: restock.request.id,
    lines: [{ itemId: restock.request.items[0].id, receivedCount: 24, placements: [{ placementId: rack, quantity: 24 }] }],
  });

  // The orders. `ref` names the slot whose Order ID it carries (the twins share one); `resi` false = none recorded.
  const PICKED = ["PROCESSED", "PACKED"];
  const SHIPPING = ["PROCESSED", "PACKED", "SHIPPING"];
  const walks: { slot: string; ref?: string; resi?: boolean; to: string[] }[] = [
    { slot: "pk", to: PICKED },
    { slot: "sh", to: SHIPPING },
    { slot: "nr", resi: false, to: PICKED },
    { slot: "rc", to: PICKED },
    { slot: "twa", ref: "tw", to: SHIPPING },
    { slot: "twb", ref: "tw", to: SHIPPING },
    // Handed over: Find Parcel is offered there alone (a-rows-acts-are-all-in-its-menu-by-status) — it was PICKED.
    { slot: "reg", to: SHIPPING },
  ];

  for (const w of walks) {
    const placed = await ok(page, "selling.v1.OrderService/OrderCreate", {
      idempotencyKey: `e2e-findparcel-${w.slot}-${SUFFIX}`,
      shipmentChannelId: "1",
      teamId: ground.team,
      shopId: ground.shop,
      warehouseId: ground.warehouse,
      customerName: `E2E Find Parcel Buyer ${w.slot} ${SUFFIX}`,
      platformTotal: 100_000,
      platformCreatedAtUnix: Math.floor(Date.now() / 1000),
      orderExternalRefId: refOf(w.ref ?? w.slot),
      receiptCode: w.resi === false ? "" : resiOf(w.slot),
      items: [{ productId: product.id, productCode: product.productCode, name: PRODUCT, quantity: 1 }],
    });
    const id = String(placed.order.id);
    for (const status of w.to) {
      const moved = await move(page, ground.warehouse, id, status);
      expect(moved.moved, `${w.slot} → ${status}: ${moved.refusedReason}`).toBe(true);
    }
    ground.orders[w.slot] = id;
  }

  // The resi-changed order: picked with its first number on the label, then the seller changes the number
  // (the-seller-edits-the-resi-until-handover).
  const changed = await ok(page, "selling.v1.OrderService/OrderReceiptUpdate", {
    teamId: ground.team,
    orderId: ground.orders.rc,
    receiptCode: newResiOf("rc"),
  });
  expect(String(changed.order?.receiptCode ?? ""), "resi of rc changed").toBe(newResiOf("rc"));

  await page.close();
}

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  await seed(browser);
});

// ── warehouse:owner · (status: picked · 1 order · its label scanned) ────────────────────────────────────────────────────

test.describe(`warehouse:owner wants to find a parcel in a pile (${COND_LABEL})`, () => {
  test(`${OWNER.label} find parcel`, async ({ page }) => {
    test.fail(true, CONFLICT_FIND_AT_PACKED);
    const slot = "pk";
    const orderId = ground.orders[slot]!;
    await installEar(page);
    await signInAs(page, OWNER.key, ground.warehouse);

    // GIVEN — packed: boxed and in the pile, its label carrying its resi.
    const before = await orderOf(page, orderId);
    expect(before.status).toBe("ORDER_STATUS_PACKED");
    const sent = watchMoves(page);

    // WHEN — Selesai dikemas › the row's menu › Find Parcel, its label scanned. (⚠ no Find Parcel there since
    // a-rows-acts-are-all-in-its-menu-by-status — the reported then-vs-decision conflict: openFind fails at the door.)
    await openFind(page, "packed", slot);
    await expect.soft(page.getByTestId("find-parcel-resi"), "looking for its resi").toHaveText(resiOf(slot));
    const tone = await scan(page, resiOf(slot));

    await test.step("then: scan shows match with right sound", async () => {
      await expectMatch(page, resiOf(slot));
      await expectRightSound(page, tone, UNKNOWN);
    });

    await test.step("then: order status unchanged", async () => {
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("find-parcel-dialog")).toBeHidden();
      expect.soft(sent.n, "no status change sent while finding the parcel").toBe(0);

      const after = await orderOf(page, orderId);
      expect.soft(after.status).toBe("ORDER_STATUS_PACKED");
      expect.soft(statusRows(after), "no new status row on its timeline").toBe(statusRows(before));

      // Still on Selesai dikemas.
      await page.goto(`/warehouse-orders?step=packed&q=${refOf(slot)}`);
      await expect(page.getByTestId("pick-tab-packed")).toHaveAttribute("aria-selected", "true");
      await expect.soft(page.getByTestId(`pick-queue-row-${orderId}`)).toBeVisible({ timeout: 15_000 });
    });
  });
});

// ── warehouse:owner · (status: shipping · 1 order · another order's label scanned) ────────────────────────────────────

test.describe(`warehouse:owner wants to find a parcel in a pile (${COND_OTHER})`, () => {
  test(`${OWNER.label} find parcel`, async ({ page }) => {
    const slot = "sh";
    // Another order's label — the picked order's, its resi and its Order ID.
    const other = "pk";
    await installEar(page);
    await signInAs(page, OWNER.key, ground.warehouse);

    // GIVEN — shipping: handed over, the parcel in the courier's pile.
    expect((await orderOf(page, ground.orders[slot]!)).status).toBe("ORDER_STATUS_SHIPPING");

    // WHEN — Sudah diserahkan › the row's menu › Find Parcel, another order's label scanned.
    await openFind(page, "handover", slot);
    const tone = await scan(page, resiOf(other));

    await test.step("then: scan shows not this parcel with wrong sound", async () => {
      await expectNoMatch(page, resiOf(other));
      await expectWrongSound(page, tone, resiOf(slot));

      // The other code on that label — its Order ID — is not this parcel either, with the same wrong sound.
      const byRef = await scan(page, refOf(other));
      await expectNoMatch(page, refOf(other));
      expect.soft(byRef, "the other label's Order ID makes the wrong sound too").toEqual(tone);
    });
  });
});

// ── warehouse:owner · (status: picked · 1 order · no resi recorded · its Order ID scanned) ────────────────────────────

test.describe(`warehouse:owner wants to find a parcel in a pile (${COND_NO_RESI})`, () => {
  test(`${OWNER.label} find parcel`, async ({ page }) => {
    test.fail(true, CONFLICT_FIND_AT_PACKED);
    const slot = "nr";
    const orderId = ground.orders[slot]!;
    await installEar(page);
    await signInAs(page, OWNER.key, ground.warehouse);

    // GIVEN — packed, with no resi recorded.
    const before = await orderOf(page, orderId);
    expect(before.status).toBe("ORDER_STATUS_PACKED");
    expect(before.receiptCode ?? "").toBe("");

    // WHEN — Selesai dikemas › the row's menu › Find Parcel, its Order ID scanned. (⚠ no Find Parcel there — as 91.)
    await openFind(page, "packed", slot);
    await expect.soft(page.getByTestId("find-parcel-resi"), "no resi to look for").toHaveText("—");
    const tone = await scan(page, refOf(slot));

    await test.step("then: scan shows match with right sound", async () => {
      await expectMatch(page, refOf(slot));
      await expectRightSound(page, tone, UNKNOWN);
    });
  });
});

// ── warehouse:owner · (status: picked · 1 order · resi changed after label printed · old label scanned) ───────────────

test.describe(`warehouse:owner wants to find a parcel in a pile (${COND_RESI_CHANGED})`, () => {
  test(`${OWNER.label} find parcel`, async ({ page }) => {
    test.fail(true, CONFLICT_FIND_AT_PACKED);
    const slot = "rc";
    const orderId = ground.orders[slot]!;
    await installEar(page);
    await signInAs(page, OWNER.key, ground.warehouse);

    // GIVEN — packed; the label was printed with its first resi, and the seller changed the number after.
    const before = await orderOf(page, orderId);
    expect(before.status).toBe("ORDER_STATUS_PACKED");
    expect(before.receiptCode).toBe(newResiOf(slot));

    // WHEN — Selesai dikemas › the row's menu › Find Parcel, the OLD label scanned. (⚠ no Find Parcel there — as 91.)
    await openFind(page, "packed", slot);
    await expect.soft(page.getByTestId("find-parcel-resi"), "looking for the resi it carries now").toHaveText(newResiOf(slot));
    const tone = await scan(page, resiOf(slot));

    await test.step("then: scan shows not this parcel with wrong sound", async () => {
      await expectNoMatch(page, resiOf(slot));
      await expectWrongSound(page, tone, newResiOf(slot));
    });
  });
});

// ── warehouse:owner · (status: shipping · 2 orders with same Order ID · other order's label scanned) ──────────────────

test.describe(`warehouse:owner wants to find a parcel in a pile (${COND_SAME_REF})`, () => {
  test(`${OWNER.label} find parcel`, async ({ page }) => {
    const slot = "twa";
    const twin = "twb";
    const ref = refOf("tw");
    await installEar(page);
    await signInAs(page, OWNER.key, ground.warehouse);

    // GIVEN — two shipping orders of one shop carrying the same Order ID, each with its own resi.
    expect((await orderOf(page, ground.orders[slot]!)).status).toBe("ORDER_STATUS_SHIPPING");
    expect((await orderOf(page, ground.orders[twin]!)).status).toBe("ORDER_STATUS_SHIPPING");

    // WHEN — Sudah diserahkan (narrowed by the shared Order ID: both rows) › the first's menu › Find Parcel, the
    // Order ID on the twin's label scanned.
    await openFind(page, "handover", slot, "tw");
    await expect.soft(page.getByTestId(`pick-queue-row-${ground.orders[twin]!}`), "the twin is on the list too").toBeVisible();
    const tone = await scan(page, ref);

    await test.step("then: scan shows match with right sound", async () => {
      await expectMatch(page, ref);
      await expectRightSound(page, tone, UNKNOWN);
    });

    // Regression (no then) — the risk's other half: the twin's resi tells them apart.
    await scan(page, resiOf(twin));
    await expectNoMatch(page, resiOf(twin));
  });
});

// ── regression (no then) ────────────────────────────────────────────────────────────────────────────────────────────────

test("find parcel: the order's own id matches too, as its Order ID and resi do", async ({ page }) => {
  const orderId = ground.orders.reg!;
  await installEar(page);
  await signInAs(page, "wstf", ground.warehouse);

  await openFind(page, "handover", "reg");
  for (const code of [orderId, refOf("reg"), resiOf("reg")]) {
    await scan(page, code);
    await expectMatch(page, code);
  }
  // Unchanged — still handed over (it was a picked order; a-rows-acts-are-all-in-its-menu-by-status).
  expect.soft((await orderOf(page, orderId)).status).toBe("ORDER_STATUS_SHIPPING");
});
