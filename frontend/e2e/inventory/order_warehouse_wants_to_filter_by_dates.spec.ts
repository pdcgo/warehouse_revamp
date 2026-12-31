import { expect, test } from "@playwright/test";
import type { Page, Request } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { api } from "../shared/restock_helpers";
import { cancelOrderByApi, login, orderGround, workIn } from "../shared/order_ground";
import type { OrderGround } from "../shared/order_ground";
import { readXlsx } from "../shared/xlsx";

// THE WAREHOUSE ORDER LIST'S TWO DATE FILTERS, END TO END on the real server (#576 — both were marked not ready until
// their server part landed; docs/technical/frontend/warehouse_order_list_decision.md):
//
//   · BATAS KIRIM (the-warehouse-list-filters-by-ship-by-deadline) — the Filter panel's first group: Semua, Terlewat,
//     Hari ini, Besok & seterusnya, on the marketplace's ship-by deadline (`platform_shipment_deadline`).
//       Terlewat            the deadline has passed and the parcel is still in the building
//       Hari ini            the rest of today, Asia/Jakarta
//       Besok & seterusnya  from tomorrow on
//       no deadline         under none of the three, only under Semua
//     Applied by Terapkan as the panel's other groups, a chip of its own under the strip with its ×, kept in the address
//     (`?deadline=overdue|today|later`); the rows, the list's count, the stat and Ekspor read it alike (#576's note).
//     "Still in the building" = the order's clock still runs: pending, processed, picked (Pengemasan) or packed — a
//     cancelled order past its deadline is under none (the twin of features/orders/deadline.ts `orderDeadline`).
//     The day is JAKARTA's (the-system-runs-on-jakarta-time) — the e2e runner's clock is UTC, so an order due at tomorrow
//     00:00 WIB and one at 03:00 WIB tell the Jakarta day from the UTC one.
//
//   · THE DATE'S TYPE (the-warehouse-lists-date-has-a-type-per-status) — the date filter says which date it means: when
//     the order was created, or the day it FIRST entered one of the warehouse's statuses. Pengemasan (`?date=picked`) and
//     Dibatalkan (`?date=cancelled`) are the two that waited for the server (`ORDER_DATE_FIELD_ENTERED_PICKED` /
//     `_ENTERED_CANCEL`): picked, the window used to be dropped, so the list was never narrowed. Now each narrows to the
//     orders that entered that status inside the window.
//
// No acceptance row covers either filter (docs/acceptances holds none on the warehouse list's Batas kirim or its date
// types) — these are regressions of the decisions above. The phone's select is the stories' (Filters › *Phone — ship by,
// as a select*): it sets the same applied pick this spec reads through the address.
//
// ROOT, the Owner of the ground's warehouse, works IN that warehouse — every order here ships from it and no other
// spec's does, so the warehouse's list holds exactly this spec's orders.

const HOUR = 3600;
const DAY = 86_400;
const WIB = 7 * HOUR;

type Slot = "over" | "today" | "laterEdge" | "later" | "none" | "pickedOver" | "cancelOver";
const SLOTS: Slot[] = ["over", "today", "laterEdge", "later", "none", "pickedOver", "cancelOver"];

let g: OrderGround;
const id: Partial<Record<Slot, string>> = {};
const ids = (...slots: Slot[]) => slots.map((s) => id[s]!).sort();

// The next Jakarta midnight, unix seconds — read from the runner's clock, which the API shares.
function nextWibMidnight(nowS: number) {
  return Math.floor((nowS + WIB) / DAY) * DAY + DAY - WIB;
}

// Too close to a Jakarta midnight, "today" and the 1-day window would roll over mid-spec.
const nowAtLoad = Math.floor(Date.now() / 1000);
const NEAR_MIDNIGHT = nextWibMidnight(nowAtLoad) - nowAtLoad < 45 * 60;

async function place(page: Page, slot: Slot, deadlineUnix?: number): Promise<string> {
  const ref = `DL${g.suffix}${slot}`;
  const placed = await api(page, "selling.v1.OrderService/OrderCreate", {
    idempotencyKey: `e2e-ord-${ref}`,
    shipmentChannelId: "1",
    teamId: g.sellerId,
    shopId: g.shopId,
    warehouseId: g.warehouseId,
    customerName: `${g.customer} ${slot}`,
    platformTotal: 25000,
    platformCreatedAtUnix: Math.floor(Date.now() / 1000),
    ...(deadlineUnix === undefined ? {} : { platformShipmentDeadlineUnix: deadlineUnix }),
    orderExternalRefId: ref,
    items: [{ productId: g.productId, productCode: g.code, name: g.productName, quantity: 1 }],
  });

  return String(placed.order.id);
}

async function moveTo(page: Page, orderId: string, to: string) {
  const res = await api(page, "selling.v1.OrderService/OrderStatusChange", { teamId: g.warehouseId, orderIds: [orderId], to });
  const result = (res.results as { moved?: boolean; refusedReason?: string }[])[0];
  expect(result?.moved, `${orderId} → ${to}: ${result?.refusedReason}`).toBe(true);
}

// The list as the warehouse's crew sees it — Semua, so every status is on it.
async function openAll(page: Page, extra = "") {
  await page.goto(`/warehouse-orders?step=all${extra}`);
  await expect(page.getByTestId("pick-tab-all")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("pick-queue-table").or(page.getByTestId("pick-queue-empty")).first()).toBeVisible({
    timeout: 15_000,
  });
}

const rows = (page: Page) => page.getByTestId(/^pick-queue-row-\d+$/);

// The rows drawn, by order id (sorted) — waited until it holds `want`.
async function expectRows(page: Page, want: string[]) {
  await expect
    .poll(
      async () =>
        (await rows(page).evaluateAll((els) => els.map((el) => (el.getAttribute("data-testid") ?? "").replace("pick-queue-row-", "")))).sort(),
      { timeout: 15_000 },
    )
    .toEqual(want);
}

// The list's next OrderList read carrying `marker` in its body (the page reads again on every filter change).
function listRead(page: Page, marker: string) {
  return page.waitForRequest((r: Request) => r.url().endsWith("/OrderList") && (r.postData() ?? "").includes(marker), {
    timeout: 15_000,
  });
}

// The server's answer for one window — the list's ids and count, and the stat's figures per status.
async function serverRead(page: Page, window: string) {
  const list = await api(page, "selling.v1.OrderService/OrderList", {
    teamId: g.warehouseId,
    filter: { shipmentDeadline: window },
    page: { page: 1, limit: 50 },
  });
  const stat = await api(page, "selling.v1.OrderService/OrderStat", { teamId: g.warehouseId, filter: { shipmentDeadline: window } });
  const byStatus = Object.fromEntries(
    ((stat.byStatus ?? []) as { status: string; count: string }[]).map((s) => [s.status, Number(s.count)]),
  );

  return {
    ids: ((list.ids ?? []) as string[]).map(String).sort(),
    total: Number(list.pageInfo?.totalItems ?? 0),
    byStatus,
  };
}

test.describe("the warehouse order list's date filters", () => {
  test.describe.configure({ mode: "serial", timeout: 120_000 });
  test.skip(NEAR_MIDNIGHT, "within 45 minutes of a Jakarta midnight — the day's windows would roll over mid-spec");

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    const page = await browser.newPage();
    try {
      await login(page, ROOT_USERNAME, ROOT_PASSWORD);
      g = await orderGround(page, "DL");

      const nowS = Math.floor(Date.now() / 1000);
      const midnight = nextWibMidnight(nowS);
      id.over = await place(page, "over", nowS - 3 * HOUR);
      // Halfway to tonight's Jakarta midnight — at least 22 minutes ahead (NEAR_MIDNIGHT).
      id.today = await place(page, "today", nowS + Math.floor((midnight - nowS) / 2));
      // Tomorrow from its first second, Jakarta's: never today's.
      id.laterEdge = await place(page, "laterEdge", midnight);
      id.later = await place(page, "later", midnight + 3 * HOUR);
      id.none = await place(page, "none");
      // Pengemasan — confirmed, then every good off the racks (picked-stands-between-confirmed-and-packed): its clock
      // still runs, so past its deadline it is Terlewat.
      id.pickedOver = await place(page, "pickedOver", nowS - 2 * HOUR);
      await moveTo(page, id.pickedOver, "ORDER_STATUS_PROCESSED");
      await moveTo(page, id.pickedOver, "ORDER_STATUS_PICKED");
      // Called off — past its deadline, but no longer in the building: under none.
      id.cancelOver = await place(page, "cancelOver", nowS - HOUR);
      await cancelOrderByApi(page, g, id.cancelOver);
    } finally {
      await page.close();
    }
  });

  test.beforeEach(async ({ page }) => {
    await login(page, ROOT_USERNAME, ROOT_PASSWORD);
    await workIn(page, g.warehouseId);
  });

  test("Batas kirim narrows the list to Terlewat, Hari ini or Besok & seterusnya — the rows, the count, the stat and Ekspor alike", async ({
    page,
  }) => {
    const bar = "warehouse-orders-filters";

    await test.step("Semua: every order of the warehouse, the four with a running clock and none, the picked and the cancelled", async () => {
      await openAll(page);
      await expectRows(page, ids(...SLOTS));
      const all = await serverRead(page, "ORDER_DEADLINE_WINDOW_UNSPECIFIED");
      expect.soft(all.ids).toEqual(ids(...SLOTS));
      expect.soft(all.total).toBe(SLOTS.length);
    });

    await test.step("Terlewat, picked in the panel and applied by Terapkan: past the deadline and still in the building", async () => {
      await page.getByTestId(`${bar}-open`).click();
      const panel = page.getByTestId(`${bar}-sheet`);
      // The panel's first group (🔄 2026-12-30), with no ⚠ beside it any more.
      await expect(panel.getByTestId("warehouse-orders-deadline-filter")).toBeVisible();
      await expect.soft(panel.getByTestId("not-implemented-deadline")).toHaveCount(0);
      await panel.getByTestId("warehouse-orders-deadline-chip-overdue").click();
      await expect(panel.getByTestId("warehouse-orders-deadline-chip-overdue")).toHaveAttribute("aria-pressed", "true");
      // A draft until Terapkan: the address and the rows stay.
      expect.soft(new URL(page.url()).searchParams.get("deadline")).toBeNull();

      const read = listRead(page, "ORDER_DEADLINE_WINDOW_OVERDUE");
      await panel.getByTestId(`${bar}-apply`).click();
      await expect(panel).toBeHidden();
      // The page asks the server for the window — the list is narrowed THERE, not on the screen.
      const sent = JSON.parse((await read).postData() ?? "{}") as { filter?: { shipmentDeadline?: string } };
      expect.soft(sent.filter?.shipmentDeadline).toBe("ORDER_DEADLINE_WINDOW_OVERDUE");

      await expect(page).toHaveURL(/[?&]deadline=overdue(&|$)/);
      await expectRows(page, ids("over", "pickedOver"));
      await expect.soft(page.getByTestId(`${bar}-applied-deadline`)).toContainText("Overdue");
      await expect.soft(page.getByTestId(`${bar}-count`)).toHaveText("1");
    });

    await test.step("Terlewat on the server: the list's ids and count, and the stat's figures per status, are the same two", async () => {
      const over = await serverRead(page, "ORDER_DEADLINE_WINDOW_OVERDUE");
      expect.soft(over.ids).toEqual(ids("over", "pickedOver"));
      expect.soft(over.total).toBe(2);
      // The cancelled one, also past its deadline, is counted nowhere.
      expect.soft(over.byStatus).toEqual({ ORDER_STATUS_PENDING: 1, ORDER_STATUS_PICKED: 1 });
    });

    await test.step("Ekspor writes the two the window shows (the header's ⋯)", async () => {
      await page.getByTestId("warehouse-orders-actions").click();
      const [download, request] = await Promise.all([
        page.waitForEvent("download", { timeout: 60_000 }),
        page.waitForRequest((r) => r.url().endsWith("/OrderExport")),
        page.getByTestId("pick-queue-bulk-export").click(),
      ]);
      expect.soft(request.postData() ?? "").toContain("ORDER_DEADLINE_WINDOW_OVERDUE");
      expect.soft(download.suggestedFilename()).toMatch(/\.xlsx$/);
      const [sheet = []] = [...readXlsx(await download.path()).values()];
      const [header = [], ...body] = sheet;
      const col = header.indexOf("Order ID");
      expect(col, `the header: ${JSON.stringify(header)}`).toBeGreaterThanOrEqual(0);
      expect.soft(body.map((r) => r[col] ?? "").sort()).toEqual(ids("over", "pickedOver"));
    });

    await test.step("Hari ini, from the address alone: the rest of today, Jakarta's — not tomorrow's first second", async () => {
      await openAll(page, "&deadline=today");
      await expectRows(page, ids("today"));
      await expect.soft(page.getByTestId(`${bar}-applied-deadline`)).toContainText("Today");
      const today = await serverRead(page, "ORDER_DEADLINE_WINDOW_TODAY");
      expect.soft(today.ids).toEqual(ids("today"));
      expect.soft(today.total).toBe(1);
      expect.soft(today.byStatus).toEqual({ ORDER_STATUS_PENDING: 1 });
    });

    await test.step("Besok & seterusnya: from tomorrow 00:00 WIB on — both tomorrow's orders, the first second included", async () => {
      await page.getByTestId(`${bar}-open`).click();
      const panel = page.getByTestId(`${bar}-sheet`);
      // Opening the panel copies what is applied into its draft.
      await expect(panel.getByTestId("warehouse-orders-deadline-chip-today")).toHaveAttribute("aria-pressed", "true");
      await panel.getByTestId("warehouse-orders-deadline-chip-later").click();
      await panel.getByTestId(`${bar}-apply`).click();
      await expect(panel).toBeHidden();
      await expect(page).toHaveURL(/[?&]deadline=later(&|$)/);
      await expectRows(page, ids("laterEdge", "later"));
      await expect.soft(page.getByTestId(`${bar}-applied-deadline`)).toContainText("Tomorrow & later");
      const later = await serverRead(page, "ORDER_DEADLINE_WINDOW_LATER");
      expect.soft(later.ids).toEqual(ids("laterEdge", "later"));
      expect.soft(later.total).toBe(2);
      expect.soft(later.byStatus).toEqual({ ORDER_STATUS_PENDING: 2 });
    });

    await test.step("its chip's × takes it off: Semua again — the order with no deadline was under none of the three", async () => {
      await page.getByTestId(`${bar}-applied-deadline-remove`).click();
      await expectRows(page, ids(...SLOTS));
      expect.soft(new URL(page.url()).searchParams.get("deadline")).toBeNull();
      // Under none: the three windows' answers never held it.
      for (const window of ["ORDER_DEADLINE_WINDOW_OVERDUE", "ORDER_DEADLINE_WINDOW_TODAY", "ORDER_DEADLINE_WINDOW_LATER"]) {
        expect.soft((await serverRead(page, window)).ids, window).not.toContain(id.none);
      }
    });
  });

  test("the date's type Pengemasan or Dibatalkan narrows to the orders that entered that status in the window", async ({ page }) => {
    // Every order here was created today; one entered Pengemasan today, one was cancelled today.
    const yesterday = new Date((Math.floor(Date.now() / 1000) + WIB - DAY) * 1000).toISOString().slice(0, 10);

    await test.step("created, today: all seven — the control", async () => {
      await openAll(page, "&date=created&range=1d");
      await expectRows(page, ids(...SLOTS));
    });

    await test.step("Pengemasan picked in the date panel, today: the one that entered Pengemasan today", async () => {
      await page.getByTestId("warehouse-orders-date").click();
      const panel = page.getByTestId("warehouse-orders-date-panel");
      await expect(panel).toBeVisible();
      // No ⚠ beside the type any more.
      await expect.soft(panel.getByTestId("not-implemented-dateType")).toHaveCount(0);
      const read = listRead(page, "ORDER_DATE_FIELD_ENTERED_PICKED");
      await panel.getByTestId("warehouse-orders-date-field-picked").click();
      // The window's two ends are `created_from_unix` / `created_to_unix` on the wire, whichever date they read.
      type Sent = { filter?: { dateField?: string; createdFromUnix?: string; createdToUnix?: string } };
      const sent = JSON.parse((await read).postData() ?? "{}") as Sent;
      // The window travels with it — before #576 a Pengemasan pick sent none, and the list was never narrowed.
      expect.soft(sent.filter?.dateField).toBe("ORDER_DATE_FIELD_ENTERED_PICKED");
      expect.soft(Number(sent.filter?.createdFromUnix ?? 0)).toBeGreaterThan(0);
      expect.soft(Number(sent.filter?.createdToUnix ?? 0)).toBeGreaterThan(0);
      await page.keyboard.press("Escape");
      await expect(page).toHaveURL(/[?&]date=picked(&|$)/);
      await expect.soft(page.getByTestId("warehouse-orders-date-field-label")).toContainText("Packing");
      await expectRows(page, ids("pickedOver"));
    });

    await test.step("Dibatalkan, today: the one cancelled today", async () => {
      await page.getByTestId("warehouse-orders-date").click();
      const panel = page.getByTestId("warehouse-orders-date-panel");
      await expect(panel).toBeVisible();
      const read = listRead(page, "ORDER_DATE_FIELD_ENTERED_CANCEL");
      await panel.getByTestId("warehouse-orders-date-field-cancelled").click();
      const sent = JSON.parse((await read).postData() ?? "{}") as { filter?: { dateField?: string; createdFromUnix?: string } };
      expect.soft(sent.filter?.dateField).toBe("ORDER_DATE_FIELD_ENTERED_CANCEL");
      expect.soft(Number(sent.filter?.createdFromUnix ?? 0)).toBeGreaterThan(0);
      await page.keyboard.press("Escape");
      await expect(page).toHaveURL(/[?&]date=cancelled(&|$)/);
      await expectRows(page, ids("cancelOver"));
    });

    await test.step("a window that ends yesterday holds none of them — for either type", async () => {
      for (const type of ["picked", "cancelled"]) {
        await openAll(page, `&date=${type}&range=..${yesterday}`);
        await expect(rows(page)).toHaveCount(0, { timeout: 15_000 });
        await expect.soft(page.getByTestId("pick-queue-empty")).toBeVisible();
      }
    });
  });
});
