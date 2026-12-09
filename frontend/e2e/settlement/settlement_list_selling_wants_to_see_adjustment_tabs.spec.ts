import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { SUFFIX, api, login } from "../shared/restock_helpers";
import { PASSWORD, orderOf, rp, sellingGround, settled, shopOf } from "../shared/settlement_import_helpers";
import type { Ground } from "../shared/settlement_import_helpers";
import { today } from "../shared/settlement_statements";

// ── the settlement list's adjustment tabs, phone blocks and pager (#212) — a REGRESSION spec ─────────────────────────
//
// No acceptance row yet (the hand-off's *Acceptance thens: none*), so no `then:` steps — every step is `regression:`.
// The rules, from docs/technical/frontend/order_settlement_decision.md:
// - the-settlement-list-prototype-is-accepted — the tab row Semua · Belum cair · Penyesuaian minus · Penyesuaian plus ·
//   Tanpa harga jual; besides Semua an order sits in AT MOST ONE tab, checked in order: no recorded sale → Tanpa harga
//   jual; a recorded sale with no payout (a live `fund` row) → Belum cair; else the balance's sign → minus / plus; an
//   exact 0 → Semua only. A payout reversed in full is no payout (back in Belum cair); an ads fee alone is no payout.
//   The count, the page AND the cards follow the tab; the tab is kept in the URL (`?tab=`) and a tab change starts the
//   pager over.
// - the-settlement-list-is-blocks-on-a-phone — on a phone each order is a three-line block (ref + Penyesuaian · shop ·
//   Harga jual / Diterima) and the WHOLE block opens `/outbound/orders/<id>`; the pager is the shared GrowingPager.
// - the-settlement-list-reads-each-orders-ref-and-shop (#232) — each row names its order by the order's CURRENT
//   marketplace ref (selling's OrderRefsByIds, ONE call per page, the caller's selling team only — another team's or an
//   unknown id is left out) and its shop by name (the team's shops the shop filter reads); an order with no marketplace
//   ref reads the order list's em-dash (`OrderRefNone`). Desktop: the Order + Toko cells (`settlement-cell-ref|shop-<id>`);
//   phone: the block's line 1 (`settlement-block-ref-<id>`) and line 2 (`settlement-block-shop-<id>`).
// The server's rules: docs/services/settlement_service/rpc.md §The tab row (`tabClause` in settlement_list.go);
// docs/services/selling_service/rpc.md §OrderRefsByIds.
//
// Ground (seeded by root through the real contract): one selling team (`ZT`) with ONE Shopee shop, the owner granted on
// it, and eleven orders on it, each sold at Rp 100.000 (its Estimate, posted by the order's own event):
//   A1…A5  no payout                                   → Belum cair   balance −100.000
//   F      payout Rp 100.000, then reversed in full     → Belum cair   balance −100.000
//   G      only an ads fee of Rp 5.000                  → Belum cair   balance −105.000
//   B      payout Rp 85.000 (short)                     → minus        balance  −15.000
//   C      payout Rp 110.000 (over)                     → plus         balance  +10.000
//   E      payout Rp 100.000 (exact)                    → Semua only   balance        0
//   D      its Estimate reversed (no recorded sale)     → Tanpa harga jual
// Eleven, so the list has a second page at 10 a page (the pager steps aside while everything fits the smallest page).
// The list is read narrowed to the shop (`?shop=`), so no other spec's order shows. Read as the team's Owner — the one
// sample role (e2e-tests-one-role); who may read the list is the Go tests'.
// For #232 two more pieces of ground, kept off the first shop so its tabs still count the eleven:
//   N      a SECOND shop of the team (`ZT2…`) holding one order with NO marketplace ref. The RPC refuses an empty ref
//          (an-order-ref-is-required-by-the-rpc, `min_len: 1`; only orders placed before the rule hold ""), so the
//          contract's one no-ref order is a BLANK ref ("   "): both lists trim it to nothing (OrderRefCell,
//          `settlementListKnown`) and read the em-dash.
//   X      an order of ANOTHER selling team (`ZU`), which OrderRefsByIds leaves out of this team's answer.
test.describe.configure({ timeout: 180_000 });

const SALE = 100_000; // settlement_import_helpers' PLATFORM_TOTAL — every order's Estimate
const ref = (k: string) => `ZT${SUFFIX}${k}`;
const SHOP_NAME = `E2E ZT shop ${SUFFIX}`;
const NO_REF_SHOP_NAME = `E2E ZT shop two ${SUFFIX}`;
const BLANK_REF = "   ";

const KEYS = ["A1", "A2", "A3", "A4", "A5", "F", "G", "B", "C", "E", "D"] as const;
type Key = (typeof KEYS)[number];

const TAB: Record<"all" | "awaiting" | "minus" | "plus" | "unrecorded", Key[]> = {
  all: [...KEYS],
  awaiting: ["A1", "A2", "A3", "A4", "A5", "F", "G"],
  minus: ["B"],
  plus: ["C"],
  unrecorded: ["D"],
};

// What each tab's cards read — the WHOLE tab, not one page (count · Harga jual · Diterima · Penyesuaian).
const CARDS: Record<keyof typeof TAB, { orders: string; sold: string; received: string; lost: string }> = {
  // 10 recorded sales; balances −500k (A) −100k (F) −105k (G) −15k (B) +10k (C) 0 (E) 0 (D) = −710k
  all: { orders: "11", sold: rp(1_000_000), received: rp(290_000), lost: `−${rp(710_000)}` },
  awaiting: { orders: "7", sold: rp(700_000), received: `−${rp(5_000)}`, lost: `−${rp(705_000)}` },
  minus: { orders: "1", sold: rp(100_000), received: rp(85_000), lost: `−${rp(15_000)}` },
  plus: { orders: "1", sold: rp(100_000), received: rp(110_000), lost: `+${rp(10_000)}` },
  unrecorded: { orders: "1", sold: rp(0), received: rp(0), lost: rp(0) },
};

const ground = {
  g: undefined as Ground | undefined,
  shop: "",
  order: {} as Record<Key, string>,
  noRefShop: "",
  noRef: "", // N — the order with a blank marketplace ref, on noRefShop
  otherOrder: "", // X — another selling team's order
};

test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const g = await sellingGround(page, "ZT", KEYS.length + 2);
  ground.g = g;
  ground.shop = await shopOf(page, g, SHOP_NAME, `ZT1${SUFFIX}`, "MARKETPLACE_SHOPEE", [g.users.own]);
  for (const k of KEYS) ground.order[k] = await orderOf(page, g, ground.shop, ref(k));

  // N — orderOf's call with the blank ref, on the second shop (its own idempotency key: orderOf's is built from the ref).
  ground.noRefShop = await shopOf(page, g, NO_REF_SHOP_NAME, `ZT2${SUFFIX}`, "MARKETPLACE_SHOPEE", [g.users.own]);
  ground.noRef = String(
    (
      await api(page, "selling.v1.OrderService/OrderCreate", {
        idempotencyKey: `e2e-zt-noref-${SUFFIX}`,
        shipmentChannelId: "1",
        teamId: g.team,
        shopId: ground.noRefShop,
        warehouseId: g.warehouse,
        customerName: `E2E ZT Buyer no ref ${SUFFIX}`,
        platformTotal: SALE,
        platformCreatedAtUnix: Math.floor(Date.now() / 1000),
        orderExternalRefId: BLANK_REF,
        items: [{ productId: g.productId, productCode: g.code, name: `E2E ${g.code}`, quantity: 1 }],
      })
    ).order.id,
  );

  // X — another selling team's order. Its own team reads its ref, so the id is a real order, not an unknown one.
  const other = await sellingGround(page, "ZU", 1);
  const otherShop = await shopOf(page, other, `E2E ZU shop ${SUFFIX}`, `ZU1${SUFFIX}`, "MARKETPLACE_SHOPEE", [other.users.own]);
  ground.otherOrder = await orderOf(page, other, otherShop, `ZU${SUFFIX}X`);
  expect((await api(page, "selling.v1.OrderService/OrderRefsByIds", { teamId: other.team, orderIds: [ground.otherOrder] })).refs).toEqual([
    { orderId: ground.otherOrder, orderExternalRefId: `ZU${SUFFIX}X` },
  ]);

  // Every order's Estimate is posted by the order's listener — wait for each account to open on it (404 "no settlement
  // account" until then: caught, or expect.poll stops on the throw).
  const detail = (orderId: string) => api(page, "settlement.v1.SettlementService/OrderSettlementDetail", { teamId: g.team, orderId });
  for (const orderId of [...KEYS.map((k) => ground.order[k]), ground.noRef]) {
    await expect
      .poll(async () => Number((await detail(orderId).catch(() => ({ settlement: { initialTotal: -1 } }))).settlement?.initialTotal ?? 0), {
        timeout: 30_000,
      })
      .toBe(SALE);
  }

  const post = async (k: Key, settlementType: string, change: number, reversesId?: string): Promise<string> =>
    String(
      (
        await api(page, "settlement.v1.SettlementWriteService/SettlementPost", {
          teamId: g.team,
          orderId: ground.order[k],
          shopId: ground.shop,
          uniqueId: `manual-zt-${SUFFIX}-${k}-${settlementType}-${reversesId ?? "new"}`,
          settlementType,
          sourceType: "SOURCE_TYPE_MANUAL",
          change,
          occurredOn: today(),
          ...(reversesId ? { reversesId } : {}),
        })
      ).entry.id,
    );

  await post("B", "SETTLEMENT_TYPE_FUND", 85_000);
  await post("C", "SETTLEMENT_TYPE_FUND", 110_000);
  await post("E", "SETTLEMENT_TYPE_FUND", SALE);
  await post("G", "SETTLEMENT_TYPE_EXTERNAL_ADS_FEE", -5_000);
  const payout = await post("F", "SETTLEMENT_TYPE_FUND", SALE);
  await post("F", "SETTLEMENT_TYPE_FUND", -SALE, payout);

  // D: its Estimate taken down by root's reversal — the account holds no recorded sale.
  const entries = ((await detail(ground.order.D)).entries ?? []) as Array<{ id: string; settlementType: string }>;
  const estimate = entries.find((e) => e.settlementType === "SETTLEMENT_TYPE_INITIAL_TOTAL");
  expect(estimate).toBeTruthy();
  await post("D", "SETTLEMENT_TYPE_INITIAL_TOTAL", SALE, estimate!.id);

  // The balances as the list will read them (proto3 JSON leaves a zero out).
  const want: Partial<Record<Key, [number, number]>> = { B: [SALE, -15_000], C: [SALE, 10_000], E: [SALE, 0], F: [SALE, -SALE], G: [SALE, -105_000], D: [0, 0] };
  for (const [k, [initial, balance]] of Object.entries(want) as [Key, [number, number]][]) {
    await expect
      .poll(async () => {
        const s = (await detail(ground.order[k])).settlement ?? {};
        return [Number(s.initialTotal ?? 0), Number(s.lastBalance ?? 0)];
      }, { timeout: 15_000 })
      .toEqual([initial, balance]);
  }
  await page.close();
});

const rows = (page: Page) => page.locator('[data-testid^="settlement-row-"]');

// The list shows exactly `keys`' orders (every one on the screen, nothing else).
async function expectRows(page: Page, keys: Key[]) {
  await expect(rows(page)).toHaveCount(keys.length);
  for (const k of keys) await expect(page.getByTestId(`settlement-row-${ground.order[k]}`)).toBeVisible();
}

async function expectCards(page: Page, tab: keyof typeof CARDS) {
  const c = CARDS[tab];
  await expect.soft(page.getByTestId("settlement-stat-orders-value")).toHaveText(c.orders);
  await expect.soft(page.getByTestId("settlement-stat-sold-value")).toHaveText(c.sold);
  await expect.soft(page.getByTestId("settlement-stat-received-value")).toHaveText(c.received);
  await expect.soft(page.getByTestId("settlement-stat-lost-value")).toHaveText(c.lost);
}

async function pickTab(page: Page, tab: keyof typeof TAB) {
  await page.getByTestId(`settlement-tab-${tab}`).click();
  await expect(page.getByTestId(`settlement-tab-${tab}`)).toHaveAttribute("aria-selected", "true");
}

// WHEN — Pesanan › Settlement narrowed to the shop, as the team's Owner.
async function openList(page: Page, query = "") {
  await login(page, ground.g!.usernames.own, PASSWORD);
  await page.goto(`/settlement?shop=${ground.shop}${query}`);
  await expect(page.getByTestId("settlement-tabs")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("settlement-list-table")).toBeVisible({ timeout: 10_000 });
  await settled(page);
}

test.describe("selling:owner wants to see the settlement list by its adjustment (#212)", () => {
  test("regression: each tab narrows the rows, the count and the cards", async ({ page }) => {
    await openList(page);

    await test.step("regression: Semua is picked first and holds every order — the cards sum all eleven", async () => {
      await expect(page.getByTestId("settlement-tab-all")).toHaveAttribute("aria-selected", "true");
      expect(new URL(page.url()).searchParams.get("tab")).toBeNull();
      await expectRows(page, TAB.all);
      await expectCards(page, "all");
    });

    await test.step("regression: Belum cair — no payout, a payout reversed in full, an ads fee alone", async () => {
      await pickTab(page, "awaiting");
      await expect(page).toHaveURL(/[?&]tab=awaiting(&|$)/);
      await expectRows(page, TAB.awaiting);
      await expectCards(page, "awaiting");
    });

    await test.step("regression: Penyesuaian minus — the short payout only", async () => {
      await pickTab(page, "minus");
      await expect(page).toHaveURL(/[?&]tab=minus(&|$)/);
      await expectRows(page, TAB.minus);
      await expectCards(page, "minus");
    });

    await test.step("regression: Penyesuaian plus — the over-payout only", async () => {
      await pickTab(page, "plus");
      await expect(page).toHaveURL(/[?&]tab=plus(&|$)/);
      await expectRows(page, TAB.plus);
      await expectCards(page, "plus");
    });

    await test.step("regression: Tanpa harga jual — the order with no recorded sale, its row saying so", async () => {
      await pickTab(page, "unrecorded");
      await expect(page).toHaveURL(/[?&]tab=unrecorded(&|$)/);
      await expectRows(page, TAB.unrecorded);
      await expect.soft(page.getByTestId(`settlement-row-${ground.order.D}`).getByTestId("row-no-estimate")).toBeVisible();
      await expectCards(page, "unrecorded");
    });

    await test.step("regression: the exact match sits in Semua only", async () => {
      // Read on every tab above: E is in none of them (expectRows counts each tab's rows exactly).
      await pickTab(page, "all");
      await expect(page.getByTestId(`settlement-row-${ground.order.E}`)).toBeVisible();
      expect(new URL(page.url()).searchParams.get("tab")).toBeNull();
    });
  });

  test("regression: ?tab= survives a reload, and a tab change starts the pager over", async ({ page }) => {
    await openList(page, "&tab=minus");

    await test.step("regression: opened with ?tab=minus, the minus tab is picked", async () => {
      await expect(page.getByTestId("settlement-tab-minus")).toHaveAttribute("aria-selected", "true");
      await expectRows(page, TAB.minus);
    });

    await test.step("regression: a reload keeps the tab", async () => {
      await pickTab(page, "plus");
      await expect(page).toHaveURL(/[?&]tab=plus(&|$)/);
      await page.reload();
      await expect(page.getByTestId("settlement-tab-plus")).toHaveAttribute("aria-selected", "true", { timeout: 10_000 });
      await expectRows(page, TAB.plus);
      await expectCards(page, "plus");
    });

    await test.step("regression: Semua at 10 a page runs to a second page", async () => {
      await pickTab(page, "all");
      await expect(page.getByTestId("growing-pager")).toBeVisible();
      await page.getByTestId("growing-pager-size").click();
      await page.getByRole("option", { name: "10", exact: true }).click();
      await expect(rows(page)).toHaveCount(10);
      await page.getByTestId("growing-pager-next").click();
      await expect(page.getByTestId("growing-pager-page-2")).toHaveAttribute("aria-current", "page");
      await expect(rows(page)).toHaveCount(1);
      // The cards still read the whole tab, not the page.
      await expectCards(page, "all");
    });

    await test.step("regression: picking Belum cair from page 2 shows its first page — all seven", async () => {
      await pickTab(page, "awaiting");
      await expectRows(page, TAB.awaiting);
      await expectCards(page, "awaiting");
    });
  });

  test("regression: the desktop row names each order by its marketplace ref and its shop (#232)", async ({ page }) => {
    // Every OrderRefsByIds the page sends — the decision's ONE by-ids read per page, never one per row.
    const asked: string[][] = [];
    page.on("request", (r) => {
      if (r.url().endsWith(".OrderService/OrderRefsByIds")) asked.push(((r.postDataJSON()?.orderIds ?? []) as unknown[]).map(String));
    });
    await openList(page);

    await test.step("regression: each row's Order cell reads the order's ref, its Toko cell the shop's name", async () => {
      await expectRows(page, TAB.all);
      for (const k of KEYS) {
        await expect.soft(page.getByTestId(`settlement-cell-ref-${ground.order[k]}`)).toHaveText(ref(k));
        await expect.soft(page.getByTestId(`settlement-cell-shop-${ground.order[k]}`)).toHaveText(SHOP_NAME);
      }
    });

    await test.step("regression: the page asks selling for the refs ONCE, with exactly its own rows' order ids", async () => {
      await settled(page);
      expect(asked).toHaveLength(1);
      expect([...asked[0]].sort()).toEqual(KEYS.map((k) => ground.order[k]).sort());
    });

    await test.step("regression: an order with no marketplace ref reads the order list's em-dash, its shop named", async () => {
      await page.goto(`/settlement?shop=${ground.noRefShop}`);
      await expect(page.getByTestId("settlement-list-table")).toBeVisible({ timeout: 10_000 });
      await expect(rows(page)).toHaveCount(1);
      const cell = page.getByTestId(`settlement-cell-ref-${ground.noRef}`);
      await expect.soft(cell.getByTestId("order-ref-none")).toBeVisible();
      await expect.soft(cell).toHaveText("—");
      await expect.soft(page.getByTestId(`settlement-cell-shop-${ground.noRef}`)).toHaveText(NO_REF_SHOP_NAME);
      await settled(page);
    });
  });

  test("regression: OrderRefsByIds answers the team's own orders only, in the asked order (#232)", async ({ page }) => {
    // As the team's Owner — the settlement list's own reader — through the real contract.
    await login(page, ground.g!.usernames.own, PASSWORD);
    const UNKNOWN = "8999999999999999999"; // no such order
    const answer = await api(page, "selling.v1.OrderService/OrderRefsByIds", {
      teamId: ground.g!.team,
      orderIds: [ground.order.C, ground.otherOrder, ground.noRef, UNKNOWN, ground.order.A1],
    });

    await test.step("regression: another team's order and an unknown id are left out; the blank ref answers as it is stored", async () => {
      expect(answer.refs).toEqual([
        { orderId: ground.order.C, orderExternalRefId: ref("C") },
        { orderId: ground.noRef, orderExternalRefId: BLANK_REF },
        { orderId: ground.order.A1, orderExternalRefId: ref("A1") },
      ]);
    });
  });

  test("regression: on a phone each order is a block, and the whole block opens the order", async ({ page }) => {
    // Signed in wide (the phone shell has no current-user), then the phone's width.
    await login(page, ground.g!.usernames.own, PASSWORD);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/settlement?shop=${ground.shop}&tab=minus`);
    const list = page.getByTestId("settlement-list-table");
    await expect(list).toBeVisible({ timeout: 10_000 });
    await settled(page);

    await test.step("regression: the list is blocks — no table — and the tab row is there", async () => {
      await expect(list).toHaveAttribute("data-layout", "phone");
      await expect(page.locator("table")).toHaveCount(0);
      await expect(page.getByTestId("settlement-tabs")).toBeVisible();
      await expect(page.getByTestId("settlement-tab-minus")).toHaveAttribute("aria-selected", "true");
      await expectRows(page, TAB.minus);
    });

    const b = ground.order.B;
    // #232: line 1 reads the order's marketplace ref and line 2 its shop's name (the-settlement-list-reads-each-orders-
    // ref-and-shop) — until #232 the live list drew the order id and an empty line 2.
    await test.step("regression: the block reads its ref + Penyesuaian, its shop, then Harga jual · Diterima", async () => {
      await expect.soft(page.getByTestId(`settlement-block-ref-${b}`)).toHaveText(ref("B"));
      await expect.soft(page.getByTestId(`settlement-block-adjustment-${b}`)).toHaveText(`−${rp(15_000)}`);
      await expect.soft(page.getByTestId(`settlement-block-shop-${b}`)).toHaveText(SHOP_NAME);
      await expect.soft(page.getByTestId(`settlement-block-figures-${b}`)).toContainText(rp(100_000));
      await expect.soft(page.getByTestId(`settlement-block-figures-${b}`)).toContainText(rp(85_000));
    });

    await test.step("regression: an order with no recorded sale carries no Penyesuaian on its block", async () => {
      await pickTab(page, "unrecorded");
      const d = ground.order.D;
      await expect(page.getByTestId(`settlement-row-${d}`)).toBeVisible();
      await expect.soft(page.getByTestId(`settlement-row-${d}`).getByTestId("row-no-estimate")).toBeVisible();
      await expect.soft(page.getByTestId(`settlement-block-adjustment-${d}`)).toHaveCount(0);
      // …and still names its order and shop on lines 1 and 2 (#232).
      await expect.soft(page.getByTestId(`settlement-block-ref-${d}`)).toHaveText(ref("D"));
      await expect.soft(page.getByTestId(`settlement-block-shop-${d}`)).toHaveText(SHOP_NAME);
    });

    await test.step("regression: a click on the block's figures line opens the order's page", async () => {
      await pickTab(page, "minus");
      await expect(page.getByTestId(`settlement-row-${b}`)).toBeVisible();
      await settled(page);
      // Not the ref — the WHOLE block is the target (the-settlement-list-is-blocks-on-a-phone).
      await page.getByTestId(`settlement-block-figures-${b}`).click();
      await expect(page).toHaveURL(new RegExp(`/outbound/orders/${b}(?!\\d)`));
    });

    await test.step("regression: an order with no marketplace ref reads the em-dash on line 1, its shop on line 2 (#232)", async () => {
      await settled(page);
      await page.goto(`/settlement?shop=${ground.noRefShop}`);
      await expect(list).toHaveAttribute("data-layout", "phone", { timeout: 10_000 });
      await expect(rows(page)).toHaveCount(1);
      const line1 = page.getByTestId(`settlement-block-ref-${ground.noRef}`);
      await expect.soft(line1.getByTestId("order-ref-none")).toBeVisible();
      await expect.soft(line1).toHaveText("—");
      await expect.soft(page.getByTestId(`settlement-block-shop-${ground.noRef}`)).toHaveText(NO_REF_SHOP_NAME);
    });
  });
});
