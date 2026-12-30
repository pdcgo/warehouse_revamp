import { expect, test } from "@playwright/test";
import type { Browser, Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";

// ── add order note — the checks behind docs/acceptances/inventory/order.md (## edit) ─────────────────────────────────────
//
// add order note's regression spec. An acceptance has no test file of its own (docs/acceptances/guide.md): the checks
// for its thens live here, one test.describe per given + when, one test.step("then: …") per then. The rows' statuses are
// the owner's, set by hand — never by this file.
//
// ONE role (e2e-tests-one-role: an e2e given runs as its role cell): doc given 45 as selling:owner, on a pending order of
// its own. Its test also reads the lower given 46's then `warehouse sees note`, by one warehouse role (warehouse:staff,
// the crew) on a second page of the same test. Kept beside it, unchanged: the regression "Add Note: the box is held
// while blank and stops at 500 — …". Removed, each proven by a cheaper test:
// - given 45 as selling:admin / selling:cs — who may act is backend/services/selling_service/selling_v1/
//   order_acceptance_test.go (A) › TestInventoryOrderAcceptance_46_TheWarehouseSeesTheSellersNote, a subtest per
//   selling role.
// - the `warehouse:all … (status: processed · 1 order)` tests, one per warehouse role = given 47 (unittest ✅) — A ›
//   TestInventoryOrderAcceptance_47_TheWarehousesNoteIsMarkedAndReachesTheSeller.
//
// Seed words: Selling 1 = the "E2E Add Note Seller" team · Shop 1 = its "E2E Note Shop" · Product 1 = the "Sabun
// Catatan" product · Warehouse 1 = "E2E Add Note WH" · Rack 1 = its `on-` rack · Account 1 = the "E2E add note" BCA
// account (Rp 0).
//
// Business rules:
// - a-note-is-a-timeline-row (docs/technical/frontend/order_detail_decision.md): an order's note is ONE row of the
//   order's timeline with NO status — the text, the side it came from (`selling` when the writing team is the order's
//   team, `warehouse` when it is the order's warehouse), who wrote it and when. Either end adds one from the order's
//   detail (Catatan › Add Note); a note is never edited and never deleted; any other team reads NotFound. The detail's
//   Catatan lists the note rows, newest first, each with its side, its writer and its time; the warehouse's own order
//   page (/warehouse-orders/<id>/detail) lists them too — the pick page no longer does (#238).
// - the-two-note-limits-stay-different: a note added later is 1 to 500 characters, trimmed — the box counts to 500 and
//   stops there.
// - docs/business/order/context.md §Table That Must Have — order_timeline_logs carries note, from and actor_id.
//
// The WHEN — the owner opens its order's page (/orders/<id>, the seller's detail), types the note into Catatan's box and
// presses Add Note.
//
// How each then is read:
// - `note shown in order timeline` — reloaded, the page's Catatan holds the note, once, and it is the order's only note;
//   the order's record (OrderDetail) has exactly one timeline row with that note, and it carries no status (a note moves
//   nothing: the order keeps its status).
// - `note shown as from selling team` — the note's row is marked as the seller's (data-from, and its meta line names
//   it: "Seller"), names the owner's own person as its writer, and the record's row has that `from` and that person's id
//   as its actor.
// - `warehouse sees note` — the crew, in the warehouse, opens the same order: its detail's Catatan has it, marked
//   as from the seller, and so does its own order page's Catatan (/warehouse-orders/<id>/detail, what the warehouse
//   list's row opens — the pick page lists no notes since #238); the order read as the warehouse carries it.
//
// Regression beside them (no then): the box is held while empty or blank and stops at 500 characters; the server refuses
// a blank note, one past 500, and a team that is neither end (NotFound) — and writes nothing.
//
// GROUND (beforeAll, as root, through the API): a selling team of its own (root owns it) with a selling:owner user, a
// warehouse it returns to with a warehouse:staff user (the crew), a Shopee shop (root on it), 20 units of one product
// accepted onto a rack there. Two orders of 1 unit, placed with no note and left pending: the owner's and the
// regression's. Seeded in beforeAll so a worker restarted after a failure seeds its own.

const RPC = "/warehouse.selling.v1.OrderService";
const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-addnote-pass-1";
const PRODUCT = `Sabun Catatan ${SUFFIX}`;
const SKU = `ONK${SUFFIX}`;
const NOTE_MAX = 500;

// The one role this spec runs as (e2e-tests-one-role), and the crew that reads its note from the warehouse's end.
const OWNER = { key: "own", role: "ROLE_SELLING_OWNER", label: "selling:owner" } as const;
const CREW = { key: "wstf", role: "ROLE_WAREHOUSE_STAFF", label: "warehouse:staff" } as const;
type Key = typeof OWNER.key | typeof CREW.key;

const userOf = (key: string) => `e2eon${key}${SUFFIX}`;
const nameOf = (label: string) => `Add Note ${label} ${SUFFIX}`;
// The marketplace's Order ID — carries the run's suffix (a repeat within a team is refused).
const refOf = (slot: string) => `ON${SUFFIX}${slot.toUpperCase()}`;
// Each role's note is its own, so a note found on a page can only be the one that role wrote.
const sellerNoteOf = (key: string) => `Titip bubble wrap, barangnya pecah belah — ${key} ${SUFFIX}`;

const ground = {
  team: "",
  warehouse: "",
  shop: "",
  // role key (or "reg") → order id
  orders: {} as Record<string, string>,
  // role key → user id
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

// Work in the given team: the active team is per tab, in sessionStorage (TeamContext).
async function useTeam(page: Page, teamId: string) {
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamId);
}

async function signInAs(page: Page, key: Key, teamId: string) {
  await signIn(page, userOf(key), PASSWORD);
  await useTeam(page, teamId);
}

// The other end's reader, on a page of its own (a fresh context: the form sign-in).
async function readerPage(browser: Browser, key: Key, teamId: string): Promise<Page> {
  const p = await browser.newPage();
  await signInAs(p, key, teamId);

  return p;
}

type Log = { note?: string; status?: string; from?: string; actorId?: string };
type OrderRecord = { status: string; timelineLogs?: Log[] };

// The order as the server keeps it, read in `teamId` (the seller's, or the warehouse's).
async function orderOf(page: Page, orderId: string, teamId: string): Promise<OrderRecord> {
  return (await ok(page, "selling.v1.OrderService/OrderDetail", { teamId, orderId })).order as OrderRecord;
}

// The record's note rows — its timeline rows with no status (a-note-is-a-timeline-row).
function notesIn(order: OrderRecord): Log[] {
  return (order.timelineLogs ?? []).filter((l) => !l.status && (l.note ?? "") !== "");
}

// The order's page, drawn.
async function openOrder(page: Page, orderId: string) {
  await page.goto(`/orders/${orderId}`);
  await expect(page.getByTestId("order-detail-page")).toBeVisible({ timeout: 15_000 });
}

// Catatan on the seller's detail (a section of the one page) and on the warehouse's (a card on its Info tab).
const sellerNotes = (page: Page): Locator => page.getByTestId("section-notes");
const warehouseNotes = (page: Page): Locator => page.getByTestId("order-detail-notes");

// One note's row in a Catatan, by its text.
const noteRow = (box: Locator, text: string): Locator => box.getByTestId("order-note").filter({ hasText: text });

// THE WHEN — Catatan's box: the note typed, Add Note pressed. Returns the OrderNoteCreate the page sent; the box is
// emptied once it is written.
async function addNote(page: Page, box: Locator, text: string) {
  const input = box.getByTestId("notes-input");
  const add = box.getByTestId("notes-add");
  await expect(input).toBeVisible({ timeout: 15_000 });

  await input.fill(text);
  await expect(box.getByTestId("notes-count")).toHaveText(`${text.length} / ${NOTE_MAX}`);
  await expect(add).toBeEnabled();
  const [answer] = await Promise.all([
    page.waitForResponse((res) => res.url().endsWith(`${RPC}/OrderNoteCreate`)),
    add.click(),
  ]);
  expect(answer.status(), await answer.text()).toBe(200);
  await expect(input).toHaveValue("");

  return JSON.parse(answer.request().postData() ?? "{}") as { teamId?: string; orderId?: string; note?: string };
}

// ── the ground ──────────────────────────────────────────────────────────────────────────────────────────────────────────

async function seed(browser: Browser) {
  const page = await browser.newPage();
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string) =>
    String((await ok(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
  ground.team = await team(`E2E Add Note Seller ${SUFFIX}`, `ONS${SUFFIX}`, "TEAM_TYPE_SELLING");
  ground.warehouse = await team(`E2E Add Note WH ${SUFFIX}`, `ONW${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
  await ok(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", {
    teamId: ground.team,
    warehouseId: ground.warehouse,
  });
  await ok(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.warehouse, feePercent: 1, minFee: 0 });

  const made = await ok(page, "user.v1.UserService/CreateUser", {
    teamId: ground.team,
    username: userOf(OWNER.key),
    password: PASSWORD,
    name: nameOf(OWNER.label),
    role: OWNER.role,
  });
  ground.users[OWNER.key] = String(made.user.id);
  await ok(page, "user.v1.UserService/CreateUser", {
    teamId: ground.warehouse,
    username: userOf(CREW.key),
    password: PASSWORD,
    name: nameOf(CREW.label),
    role: CREW.role,
  });

  ground.shop = String(
    (await ok(page, "selling.v1.ShopService/ShopCreate", { teamId: ground.team, name: `E2E Note Shop ${SUFFIX}`, shopCode: `ONP${SUFFIX}`, marketplace: "MARKETPLACE_SHOPEE" }))
      .shop.id,
  );
  // Root on it — the first grant is the shop's primary CS.
  await ok(page, "selling.v1.ShopService/ShopUserAdd", { teamId: ground.team, shopId: ground.shop, userId: ROOT_USER_ID });

  // 20 units of the product on the warehouse's rack, paid from the seller's operational account.
  const rack = String((await ok(page, "inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: `on-${SUFFIX}` })).rack.id);
  const category = (await ok(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E Add Note ${SUFFIX}` })).category.id;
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
      name: `E2E add note ${SUFFIX}`,
      holderName: "E2E",
      accountNumber: `E2E-ONS-${SUFFIX}`,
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

  // The orders, placed with NO note and left pending: the regression's and the owner's.
  for (const slot of ["reg", OWNER.key]) {
    const placed = await ok(page, "selling.v1.OrderService/OrderCreate", {
      idempotencyKey: `e2e-onnote-${slot}-${SUFFIX}`,
      shipmentChannelId: "1",
      teamId: ground.team,
      shopId: ground.shop,
      warehouseId: ground.warehouse,
      customerName: `E2E Add Note Buyer ${slot} ${SUFFIX}`,
      platformTotal: 100_000,
      platformCreatedAtUnix: Math.floor(Date.now() / 1000),
      orderExternalRefId: refOf(slot),
      items: [{ productId: product.id, productCode: product.productCode, name: PRODUCT, quantity: 1 }],
    });
    ground.orders[slot] = String(placed.order.id);
  }

  await page.close();
}

test.describe.configure({ timeout: 150_000 });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  await seed(browser);
});

// ── selling:owner · (status: pending · 1 order) ────────────────────────────────────────────────────────────────────────

test.describe("selling:owner wants to leave a note on an order (status: pending · 1 order)", () => {
  test("selling:owner add order note", async ({ page, browser }) => {
    const orderId = ground.orders[OWNER.key]!;
    const note = sellerNoteOf(OWNER.key);
    await signInAs(page, OWNER.key, ground.team);

    // GIVEN — pending, and no note on it yet.
    const before = await orderOf(page, orderId, ground.team);
    expect(before.status).toBe("ORDER_STATUS_PENDING");
    expect(notesIn(before)).toEqual([]);

    // WHEN — Catatan › the note typed › Add Note, on the seller's detail.
    await openOrder(page, orderId);
    await expect(sellerNotes(page).getByTestId("notes-empty")).toBeVisible();
    const sent = await addNote(page, sellerNotes(page), note);
    expect.soft(sent.teamId, "written as the selling team").toBe(ground.team);
    expect.soft(sent.orderId).toBe(orderId);

    await test.step("then: note shown in order timeline", async () => {
      await openOrder(page, orderId);
      const box = sellerNotes(page);
      await expect.soft(box.getByTestId("order-note-text").filter({ hasText: note })).toHaveCount(1);
      await expect.soft(box.getByTestId("order-note"), "the order's only note").toHaveCount(1);
      await expect.soft(box.getByTestId("notes-empty")).toHaveCount(0);
      const after = await orderOf(page, orderId, ground.team);
      const rows = (after.timelineLogs ?? []).filter((l) => l.note === note);
      expect.soft(rows.length, `timeline rows noting "${note}"`).toBe(1);
      expect.soft(rows.filter((l) => l.status).length, "a note row carries no status").toBe(0);
      expect.soft(after.status, "a note moves nothing").toBe("ORDER_STATUS_PENDING");
    });

    await test.step("then: note shown as from selling team", async () => {
      const row = noteRow(sellerNotes(page), note);
      await expect.soft(row).toHaveAttribute("data-from", "selling");
      await expect.soft(row.getByTestId("order-note-meta")).toContainText("Seller");
      await expect.soft(row.getByTestId("order-note-meta")).not.toContainText("Warehouse");
      await expect.soft(row.getByTestId("order-note-by")).toContainText(nameOf(OWNER.label));
      const log = notesIn(await orderOf(page, orderId, ground.team)).find((l) => l.note === note);
      expect.soft(log?.from).toBe("ORDER_TIMELINE_FROM_SELLING");
      expect.soft(String(log?.actorId ?? ""), "its writer").toBe(ground.users[OWNER.key]);
    });

    await test.step("then: warehouse sees note", async () => {
      const wh = await readerPage(browser, CREW.key, ground.warehouse);

      // The warehouse's detail of the order: Catatan has it, marked as the seller's.
      await openOrder(wh, orderId);
      const row = noteRow(warehouseNotes(wh), note);
      await expect.soft(row).toHaveCount(1, { timeout: 15_000 });
      await expect.soft(row).toHaveAttribute("data-from", "selling");
      await expect.soft(row.getByTestId("order-note-meta")).toContainText("Seller");

      // The warehouse's own order page (/warehouse-orders/<id>/detail — what its list's row opens): Catatan has it. Since
      // #238 the pick page at /warehouse-orders/<id> lists no notes (the-pick-page-takes-any-number-of-orders).
      // the-trail-and-the-notes-are-one-drawing: a note there is a grey card with the side's badge under its words — the
      // seller's mark is that badge (`order-side-selling`), no longer a `data-from` on the row.
      await wh.goto(`/warehouse-orders/${orderId}/detail`);
      const ownPage = wh.getByTestId("warehouse-order-notes-panel");
      await expect.soft(ownPage.getByTestId("order-note-text").filter({ hasText: note })).toHaveCount(1, { timeout: 15_000 });
      await expect.soft(noteRow(ownPage, note).getByTestId("order-side-selling")).toBeVisible();
      await expect.soft(noteRow(ownPage, note).getByTestId("order-side-warehouse")).toHaveCount(0);

      // …and the order read as the warehouse carries it.
      const asWarehouse = await orderOf(wh, orderId, ground.warehouse);
      expect.soft(notesIn(asWarehouse).filter((l) => l.note === note).length).toBe(1);

      await wh.close();
    });
  });
});

// ── regression (no then) ───────────────────────────────────────────────────────────────────────────────────────────────

test("Add Note: the box is held while blank and stops at 500 — the server refuses a blank note, one past 500 and a team at neither end, and writes nothing", async ({
  page,
  browser,
}) => {
  const orderId = ground.orders.reg!;
  await signInAs(page, "own", ground.team);

  // The box: held while empty and while only spaces; 600 typed keep 500, and the count says so.
  await openOrder(page, orderId);
  const box = sellerNotes(page);
  const input = box.getByTestId("notes-input");
  await expect(input).toBeVisible({ timeout: 15_000 });
  await expect(box.getByTestId("notes-add")).toBeDisabled();
  await input.fill("    ");
  await expect(box.getByTestId("notes-add")).toBeDisabled();
  await input.fill("x".repeat(600));
  await expect(input).toHaveValue("x".repeat(NOTE_MAX));
  await expect(box.getByTestId("notes-count")).toHaveText(`${NOTE_MAX} / ${NOTE_MAX}`);
  await input.fill("");

  // The server: a blank note and one past 500 are invalid; a team that is neither end of the order reads NotFound (the
  // root team — root passes every scope, so only the order's two ends decide).
  const blank = await call(page, "selling.v1.OrderService/OrderNoteCreate", { teamId: ground.team, orderId, note: "   " });
  expect.soft(blank.status, JSON.stringify(blank.body)).toBe(400);
  const long = await call(page, "selling.v1.OrderService/OrderNoteCreate", { teamId: ground.team, orderId, note: "y".repeat(NOTE_MAX + 1) });
  expect.soft(long.status, JSON.stringify(long.body)).toBe(400);

  const root = await browser.newPage();
  await signIn(root, ROOT_USERNAME, ROOT_PASSWORD);
  const neither = await call(root, "selling.v1.OrderService/OrderNoteCreate", { teamId: "1", orderId, note: "from nowhere" });
  expect.soft(neither.status, JSON.stringify(neither.body)).toBe(404);
  await root.close();

  // Nothing was written.
  expect(notesIn(await orderOf(page, orderId, ground.team))).toEqual([]);
});
