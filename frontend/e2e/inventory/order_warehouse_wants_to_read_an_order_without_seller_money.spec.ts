import { writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { signIn } from "../session";
import { SUFFIX, api } from "../shared/restock_helpers";
import { PASSWORD, sellingGround, shopOf } from "../shared/settlement_import_helpers";
import type { Ground } from "../shared/settlement_import_helpers";
import { readXlsx } from "../shared/xlsx";

// ── regression: a warehouse reading an order gets none of the seller's money (#503) ─────────────────────────────────────
//
// No acceptance row names it (the hand-off's *Acceptance thens: none*), so every step is a `regression:` the acceptance
// marker cannot match. The rule, docs/business/order/order_statistic_metric_decision.md:
//
//   a-warehouse-sees-no-seller-money (🔄 2026-12-21, owner "A") — every read a warehouse scope can call that answers an
//     order leaves the seller's money UNSET, so it never crosses the network: OrderDetail (each line's unit_cost, total,
//     unit_cost_with_markup and markup_total too), OrderList, OrderStat, OrderExport's seller view (its money cells
//     empty). A money sort (TOTAL, PLATFORM TOTAL) is refused, InvalidArgument. The old warehouse page /orders/:id keeps
//     only *Other costs* — the warehouse fee, its own money (a-warehouse-sees-its-own-fee-amount). A selling team reads
//     exactly as before; the root team reads every order's money.
//
// Proved on the wire: a field the service leaves unset is ABSENT from the JSON answer (proto3 JSON drops a 0 double and
// an unset message; an `optional` line figure the seller is sent appears even at 0), so the warehouse's answers are
// read for the property's absence, and the same order read by its seller for its presence — the positive control.
//
// GROUND (beforeAll, as root): sellingGround — a selling team of its own with a user per selling role, a warehouse that
// charges 10% (no floor) and is its return warehouse, one product restocked at Rp 10.000 a unit; a warehouse:staff user;
// a Shopee shop the selling OWNER works. The owner places two orders with its own token:
//   A — from a draft it pushed with the marketplace's breakdown (#495): 1 unit, buyer paid 105.000, sub_total 100.000,
//       deductions −8.000 −4.000, payout 88.000 → goods 10.000, fee 1.000, total 11.000;
//   B — a plain order: 2 units, platform total 50.000 → goods 20.000, fee 2.000, total 22.000.

const TAG = "NM";
const CREW = `e2enmwh${SUFFIX}`;
const ORDERS = "selling.v1.OrderService";
const DRAFTS = "selling.v1.OrderDraftService";
const SOURCE = "e2e-shopee-extension";
const WIDE = { width: 1280, height: 800 };

type Deduction = { name: string; code: string; amount: number };
type Breakdown = { subTotal: number; deductions: Deduction[]; total: number };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

const BREAKDOWN: Breakdown = {
  subTotal: 100_000,
  deductions: [
    { name: "Biaya Platform", code: "PLATFORM_FEES", amount: -8_000 },
    { name: "Biaya Layanan", code: "SERVICE_FEES", amount: -4_000 },
  ],
  total: 88_000,
};

// What each order cost the seller, as placeOrder froze it — the money a warehouse must not be sent, and its own fee.
const MONEY = {
  a: { qty: 1, paid: 105_000, sale: 100_000, goods: 10_000, fee: 1_000, total: 11_000 },
  b: { qty: 2, paid: 50_000, sale: 50_000, goods: 20_000, fee: 2_000, total: 22_000 },
} as const;
type Key = keyof typeof MONEY;

// The seller's money on an order and on a line — every one of them unset for a warehouse.
const ORDER_MONEY = ["goodsCost", "totalCost", "platformTotal", "incomeBreakdown"] as const;
const LINE_MONEY = ["unitCost", "total", "unitCostWithMarkup", "markupTotal"] as const;

let g: Ground;
const ground = { courier: "", shop: "", orders: { a: "", b: "" } as Record<Key, string> };
const keyOf = (id: string): Key => (id === ground.orders.a ? "a" : "b");

async function useTeam(page: Page, teamId: string) {
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamId);
}

async function crewPage(browser: Browser): Promise<Page> {
  const wh = await browser.newPage({ viewport: WIDE });
  await signIn(wh, CREW, PASSWORD);
  await useTeam(wh, g.warehouse);
  return wh;
}

async function ownerPage(browser: Browser): Promise<Page> {
  const page = await browser.newPage({ viewport: WIDE });
  await signIn(page, g.usernames.own, PASSWORD);
  await useTeam(page, g.team);
  return page;
}

// A call that may be REFUSED: the status and the body, never a throw.
async function send(page: Page, method: string, body: unknown): Promise<{ status: number; body: Json }> {
  return page.evaluate(
    async ([m, b, apiUrl]) => {
      const token =
        window.sessionStorage.getItem("warehouse_revamp.token") ?? window.localStorage.getItem("warehouse_revamp.token");
      const res = await fetch(`${apiUrl}/warehouse.${m as string}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(b),
      });
      return { status: res.status, body: (await res.json()) as Record<string, unknown> };
    },
    [method, body, API_URL] as const,
  );
}

// A SERVER STREAM as the signed-in person, over the Connect protocol's JSON envelopes: the request is one enveloped
// message; the answer is a message per step and an end-of-stream envelope (flag 0x02) carrying the error, if any.
async function stream(page: Page, method: string, body: unknown) {
  return page.evaluate(
    async ([m, b, apiUrl]) => {
      const bearer =
        window.sessionStorage.getItem("warehouse_revamp.token") ?? window.localStorage.getItem("warehouse_revamp.token");
      const json = new TextEncoder().encode(JSON.stringify(b));
      const frame = new Uint8Array(5 + json.length);
      new DataView(frame.buffer).setUint32(1, json.length);
      frame.set(json, 5);
      const res = await fetch(`${apiUrl}/warehouse.${m as string}`, {
        method: "POST",
        headers: { "Content-Type": "application/connect+json", "Connect-Protocol-Version": "1", Authorization: `Bearer ${bearer}` },
        body: frame,
      });
      const buf = new Uint8Array(await res.arrayBuffer());
      const messages: Record<string, unknown>[] = [];
      let error: { code: string; message?: string } | null = null;
      let at = 0;
      while (at + 5 <= buf.length) {
        const flags = buf[at]!;
        const size = new DataView(buf.buffer, buf.byteOffset + at + 1, 4).getUint32(0);
        const text = new TextDecoder().decode(buf.subarray(at + 5, at + 5 + size));
        const parsed = text ? JSON.parse(text) : {};
        if (flags & 0x02) error = parsed.error ?? null;
        else messages.push(parsed);
        at += 5 + size;
      }
      return { status: res.status, messages, error };
    },
    [method, body, API_URL] as const,
  );
}

// OrderExport in the SELLER's columns, then the file it stored, read back: its header and one row per order id.
async function exportSellerView(page: Page, teamId: string, tag: string) {
  const res = await stream(page, `${ORDERS}/OrderExport`, {
    teamId,
    filter: { productId: g.productId },
    view: "ORDER_EXPORT_VIEW_SELLER",
  });
  expect(res.error, `OrderExport as ${tag}: ${JSON.stringify(res.error)}`).toBeNull();
  const url = String(res.messages.map((m) => m.downloadUrl).filter(Boolean).pop() ?? "");
  expect(url, `OrderExport as ${tag} ends in a link`).not.toBe("");
  const file = await page.request.get(new URL(url, API_URL).toString());
  expect(file.status(), `the stored file for ${tag}`).toBe(200);
  const path = test.info().outputPath(`orders-${tag}.xlsx`);
  writeFileSync(path, await file.body());
  const [rows = []] = [...readXlsx(path).values()];
  const [header = [], ...body] = rows;
  const col = (name: string) => header.indexOf(name);
  for (const name of ["Order ID", "Goods cost", "Warehouse fee", "Platform total"]) {
    expect(col(name), `${tag}'s header ${JSON.stringify(header)} has ${name}`).toBeGreaterThanOrEqual(0);
  }
  const byId = Object.fromEntries(body.map((r) => [r[col("Order ID")] ?? "", r]));
  return { cell: (id: string, name: string) => byId[id]?.[col(name)], ids: Object.keys(byId) };
}

const detailOf = async (page: Page, teamId: string, orderId: string): Promise<Json> =>
  (await api(page, `${ORDERS}/OrderDetail`, { teamId, orderId })).order as Json;

const listRows = (res: Json): Record<string, Json> =>
  Object.assign({}, ...((res.items ?? []) as Json[]).map((item) => item.order?.mapData ?? {}));

const listOf = (page: Page, teamId: string, sort?: string) =>
  send(page, `${ORDERS}/OrderList`, {
    teamId,
    filter: { productId: g.productId },
    ...(sort ? { sort: { sortType: "COMMON_SORT_TYPE_DESC", order: sort } } : {}),
    dataRequest: ["ORDER_LIST_DATA_TYPE_ORDER"],
    page: { page: 1, limit: 20 },
  });

// A warehouse's copy of an order: its fee and its lines, and none of the seller's money.
function expectNoSellerMoney(o: Json, key: Key, who: string, lines: boolean) {
  for (const k of ORDER_MONEY) expect.soft(o, `${who}: ${k} is not sent`).not.toHaveProperty(k);
  expect.soft(Number(o.warehouseFee), `${who}: its own fee stays`).toBe(MONEY[key].fee);
  if (!lines) return;
  const items = (o.items ?? []) as Json[];
  expect.soft(items.length, `${who}: its lines`).toBe(1);
  for (const line of items) {
    expect.soft(Number(line.quantity), `${who}: a line keeps its quantity`).toBe(MONEY[key].qty);
    expect.soft(String(line.productCode ?? ""), `${who}: a line keeps its code`).toBe(g.code);
    for (const k of LINE_MONEY) expect.soft(line, `${who}: the line's ${k} is not sent`).not.toHaveProperty(k);
  }
}

// The seller's copy of the same order: every figure, as placeOrder froze it.
function expectSellerMoney(o: Json, key: Key, who: string, lines: boolean) {
  const m = MONEY[key];
  expect.soft(Number(o.goodsCost), `${who}: goods cost`).toBe(m.goods);
  expect.soft(Number(o.totalCost), `${who}: total cost`).toBe(m.total);
  expect.soft(Number(o.platformTotal), `${who}: platform total`).toBe(m.paid);
  expect.soft(Number(o.warehouseFee), `${who}: warehouse fee`).toBe(m.fee);
  if (key === "a") expect.soft(o.incomeBreakdown, `${who}: the marketplace's breakdown`).toEqual(BREAKDOWN);
  else expect.soft(o, `${who}: no breakdown on a plain order`).not.toHaveProperty("incomeBreakdown");
  if (!lines) return;
  for (const line of (o.items ?? []) as Json[]) {
    expect.soft(Number(line.unitCost), `${who}: the line's unit cost`).toBe(10_000);
    // The `optional` line figures are SET for the seller — present even at 0 (markup_total on an own product).
    for (const k of ["total", "unitCostWithMarkup", "markupTotal"]) expect.soft(line, `${who}: the line's ${k}`).toHaveProperty(k);
    expect.soft(Number(line.total), `${who}: the line's total`).toBe(m.goods);
  }
}

test.describe("regression: a warehouse reading an order gets none of the seller's money (#503)", () => {
  test.describe.configure({ timeout: 120_000 });

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000);
    const root = await browser.newPage({ viewport: WIDE });
    await signIn(root, ROOT_USERNAME, ROOT_PASSWORD);
    g = await sellingGround(root, TAG, 6);
    await api(root, "user.v1.UserService/CreateUser", {
      teamId: g.warehouse,
      username: CREW,
      password: PASSWORD,
      name: `NM crew ${SUFFIX}`,
      role: "ROLE_WAREHOUSE_STAFF",
    });
    ground.shop = await shopOf(root, g, `E2E NoMoney Shop ${SUFFIX}`, `NMP${SUFFIX}`, "MARKETPLACE_SHOPEE", [ROOT_USER_ID, g.users.own]);

    // The courier the app maps the platform's text to — JNE, seeded in every database.
    const channels = (await api(root, "shipment.v1.ShipmentChannelService/ShipmentChannelList", {
      dataRequest: ["SHIPMENT_CHANNEL_LIST_DATA_TYPE_CHANNEL"],
      page: { page: 1, limit: 100 },
    })) as { items: { channel?: { mapData: Record<string, { code: string }> } }[] };
    const map = channels.items.find((item) => item.channel)?.channel?.mapData ?? {};
    const jne = Object.entries(map).find(([, channel]) => channel.code === "jne");
    if (!jne) throw new Error("the seeded courier jne is not in the catalogue");
    ground.courier = jne[0];
    await root.close();

    // The OWNER places both orders with its own token — a draft is its author's (A), and B is a plain order.
    const owner = await ownerPage(browser);
    const createdAt = String(Math.floor((Date.now() - 60 * 60_000) / 60_000) * 60);
    const order = (key: Key, ref: string, draftId?: string) => ({
      idempotencyKey: `e2e-nm-${ref}`,
      shipmentChannelId: ground.courier,
      teamId: g.team,
      shopId: ground.shop,
      warehouseId: g.warehouse,
      customerName: `E2E NM Buyer ${ref}`,
      platformTotal: MONEY[key].paid,
      platformCreatedAtUnix: createdAt,
      orderExternalRefId: ref,
      items: [{ productId: g.productId, productCode: g.code, name: `E2E ${g.code}`, quantity: MONEY[key].qty }],
      ...(draftId ? { orderDraftId: draftId } : {}),
    });
    const refA = `E2E-NM-A-${SUFFIX}`;
    const pushed = await api(owner, `${DRAFTS}/OrderDraftPush`, {
      teamId: g.team,
      source: SOURCE,
      externalId: refA,
      shopId: ground.shop,
      warehouseId: g.warehouse,
      customerName: `E2E NM Buyer ${refA}`,
      customerPhone: `0813${SUFFIX}7`,
      shipmentChannelId: ground.courier,
      platformCreatedAtUnix: createdAt,
      platformTotal: MONEY.a.paid,
      items: [{ externalSku: `MP-NM-${refA}`, externalName: "Kaos NM Putih M", quantity: 1, unitPrice: MONEY.a.paid }],
      incomeBreakdown: BREAKDOWN,
    });
    expect(pushed.created).toBe(true);
    const a = await api(owner, `${ORDERS}/OrderCreate`, order("a", refA, String(pushed.draft.id)));
    ground.orders.a = String(a.order.id);
    // The order's own seller is answered its money by OrderCreate, as before.
    expect(a.order.incomeBreakdown).toEqual(BREAKDOWN);
    const b = await api(owner, `${ORDERS}/OrderCreate`, order("b", `E2E-NM-B-${SUFFIX}`));
    ground.orders.b = String(b.order.id);
    await owner.close();
  });

  test("warehouse:staff reads the orders it ships with no seller money — OrderDetail, OrderList, OrderStat, OrderExport", async ({
    browser,
  }) => {
    const wh = await crewPage(browser);
    try {
      await test.step("regression: OrderDetail answers its fee and its lines, and no goods cost, total, platform total, breakdown or line money", async () => {
        for (const key of ["a", "b"] as const) {
          expectNoSellerMoney(await detailOf(wh, g.warehouse, ground.orders[key]), key, `OrderDetail ${key.toUpperCase()}`, true);
        }
      });

      await test.step("regression: OrderList's rows carry the fee and no seller money", async () => {
        const res = await listOf(wh, g.warehouse);
        expect(res.status, JSON.stringify(res.body)).toBe(200);
        const rows = listRows(res.body);
        expect(Object.keys(rows).sort()).toEqual([ground.orders.a, ground.orders.b].sort());
        for (const [id, row] of Object.entries(rows)) expectNoSellerMoney(row, keyOf(id), `OrderList row #${id}`, false);
      });

      await test.step("regression: a money sort is refused, invalid_argument — the id sort answers", async () => {
        for (const sort of ["ORDER_ROW_SORT_TOTAL", "ORDER_ROW_SORT_PLATFORM_TOTAL"]) {
          const res = await listOf(wh, g.warehouse, sort);
          expect.soft(res.status, `${sort}: ${JSON.stringify(res.body)}`).toBe(400);
          expect.soft(res.body.code, sort).toBe("invalid_argument");
          expect.soft(res.body, `${sort}: no rows`).not.toHaveProperty("items");
        }
        const byId = await listOf(wh, g.warehouse, "ORDER_ROW_SORT_ID");
        expect.soft(byId.status, JSON.stringify(byId.body)).toBe(200);
        expect.soft(((byId.body.ids ?? []) as string[]).map(String)).toEqual([ground.orders.b, ground.orders.a]);
      });

      await test.step("regression: OrderStat counts the orders and their units, and sums none of the seller's money", async () => {
        const stat = (await api(wh, `${ORDERS}/OrderStat`, { teamId: g.warehouse, filter: { productId: g.productId } })) as Json;
        const pending = ((stat.byStatus ?? []) as Json[]).find((row) => row.status === "ORDER_STATUS_PENDING") ?? {};
        expect.soft(Number(pending.count), "pending orders").toBe(2);
        expect.soft(Number(pending.itemCount), "their units").toBe(3);
        for (const k of ["value", "mpValue", "goodsCost"]) expect.soft(pending, `OrderStat's ${k} is not sent`).not.toHaveProperty(k);
        expect.soft(Number(stat.preview?.orders30d), "orders in 30 days").toBe(2);
        expect.soft(stat.preview ?? {}, "OrderStat's 30-day revenue is not sent").not.toHaveProperty("revenue30d");
      });

      await test.step("regression: OrderExport in the seller's columns leaves Goods cost and Platform total empty — the fee is written", async () => {
        const file = await exportSellerView(wh, g.warehouse, "warehouse");
        expect(file.ids.sort()).toEqual([ground.orders.a, ground.orders.b].sort());
        for (const key of ["a", "b"] as const) {
          const id = ground.orders[key];
          expect.soft(file.cell(id, "Goods cost") ?? "", `#${id} goods cost`).toBe("");
          expect.soft(file.cell(id, "Platform total") ?? "", `#${id} platform total`).toBe("");
          expect.soft(Number(file.cell(id, "Warehouse fee")), `#${id} warehouse fee`).toBe(MONEY[key].fee);
        }
      });
    } finally {
      await wh.close();
    }
  });

  test("warehouse:staff's order page shows only Other costs — no cost price, line total, product, system or platform total", async ({
    browser,
  }) => {
    const wh = await crewPage(browser);
    try {
      const id = ground.orders.a;
      // The page's own read: what crossed the network to this screen.
      const read = wh.waitForResponse(
        (res) => res.url().endsWith(`.${ORDERS.split(".").pop()}/OrderDetail`) && (res.request().postData() ?? "").includes(`"${id}"`),
      );
      await wh.goto(`/orders/${id}`);
      const answer = ((await (await read).json()) as Json).order as Json;
      await test.step("regression: the screen's own OrderDetail answer carries no seller money", async () => {
        expectNoSellerMoney(answer, "a", "the page's OrderDetail", true);
      });

      await test.step("regression: Info shows Other costs, the warehouse's own fee, and none of the seller's figures", async () => {
        // The load marker first: the fee line with its amount — the absences below are read on a drawn panel.
        await expect(wh.getByTestId("order-detail-fee")).toContainText(/Rp\s?1\.000/, { timeout: 15_000 });
        for (const gone of ["order-detail-goods-cost", "order-detail-total", "order-detail-marketplace-total"]) {
          await expect.soft(wh.getByTestId(gone), gone).toHaveCount(0);
        }
      });

      await test.step("regression: the line table is the product and its quantity — no Cost price or Line total column", async () => {
        const items = wh.getByTestId("order-detail-items");
        const heads = (await items.locator("thead th").allInnerTexts()).map((t) => t.trim());
        expect.soft(heads, "the columns").toContain("Qty");
        for (const gone of ["Cost price", "Line total"]) expect.soft(heads, "the columns").not.toContain(gone);
        const line = items.getByTestId(`order-item-${g.code}`);
        await expect.soft(line).toContainText(`E2E ${g.code}`);
        await expect.soft(line.locator("td")).toHaveCount(3);
        await expect.soft(line).not.toContainText("Rp");
      });
    } finally {
      await wh.close();
    }
  });

  test("selling:owner reads the same orders with all of their money — and the root team reads every order's", async ({ browser }) => {
    const owner = await ownerPage(browser);
    try {
      await test.step("regression: OrderDetail answers the seller its goods cost, total, platform total, breakdown and line money", async () => {
        for (const key of ["a", "b"] as const) {
          expectSellerMoney(await detailOf(owner, g.team, ground.orders[key]), key, `OrderDetail ${key.toUpperCase()}`, true);
        }
      });

      await test.step("regression: OrderList's rows carry the seller's money, and its money sorts answer", async () => {
        const res = await listOf(owner, g.team);
        expect(res.status, JSON.stringify(res.body)).toBe(200);
        for (const [id, row] of Object.entries(listRows(res.body))) expectSellerMoney(row, keyOf(id), `OrderList row #${id}`, false);
        // TOTAL (total_cost): B 22.000 above A 11.000. PLATFORM TOTAL (the sale, A's sub_total 100.000): A above B.
        const byTotal = await listOf(owner, g.team, "ORDER_ROW_SORT_TOTAL");
        expect.soft(byTotal.status, JSON.stringify(byTotal.body)).toBe(200);
        expect.soft(((byTotal.body.ids ?? []) as string[]).map(String)).toEqual([ground.orders.b, ground.orders.a]);
        const bySale = await listOf(owner, g.team, "ORDER_ROW_SORT_PLATFORM_TOTAL");
        expect.soft(bySale.status, JSON.stringify(bySale.body)).toBe(200);
        expect.soft(((bySale.body.ids ?? []) as string[]).map(String)).toEqual([ground.orders.a, ground.orders.b]);
      });

      await test.step("regression: OrderStat sums the seller's sale and goods cost", async () => {
        const stat = (await api(owner, `${ORDERS}/OrderStat`, { teamId: g.team, filter: { productId: g.productId } })) as Json;
        const pending = ((stat.byStatus ?? []) as Json[]).find((row) => row.status === "ORDER_STATUS_PENDING") ?? {};
        expect.soft(Number(pending.count), "pending orders").toBe(2);
        expect.soft(Number(pending.value), "the sale").toBe(MONEY.a.sale + MONEY.b.sale);
        expect.soft(Number(pending.mpValue), "the measurable sale").toBe(MONEY.a.sale + MONEY.b.sale);
        expect.soft(Number(pending.goodsCost), "the goods cost").toBe(MONEY.a.goods + MONEY.b.goods);
        expect.soft(Number(pending.fees), "the fees").toBe(MONEY.a.fee + MONEY.b.fee);
        expect.soft(Number(stat.preview?.revenue30d), "30-day revenue").toBe(MONEY.a.sale + MONEY.b.sale);
      });

      await test.step("regression: OrderExport in the seller's columns writes Goods cost, Platform total and the fee", async () => {
        const file = await exportSellerView(owner, g.team, "seller");
        for (const key of ["a", "b"] as const) {
          const id = ground.orders[key];
          expect.soft(Number(file.cell(id, "Goods cost")), `#${id} goods cost`).toBe(MONEY[key].goods);
          expect.soft(Number(file.cell(id, "Platform total")), `#${id} platform total`).toBe(MONEY[key].paid);
          expect.soft(Number(file.cell(id, "Warehouse fee")), `#${id} warehouse fee`).toBe(MONEY[key].fee);
        }
      });
    } finally {
      await owner.close();
    }

    await test.step("regression: the root team (team 1) reads every order's money", async () => {
      const root = await browser.newPage({ viewport: WIDE });
      try {
        await signIn(root, ROOT_USERNAME, ROOT_PASSWORD);
        expectSellerMoney(await detailOf(root, "1", ground.orders.a), "a", "root's OrderDetail A", true);
      } finally {
        await root.close();
      }
    });
  });
});
