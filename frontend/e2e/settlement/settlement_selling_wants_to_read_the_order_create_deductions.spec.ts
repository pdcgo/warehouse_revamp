import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { API_URL } from "../env";
import { api } from "../shared/restock_helpers";
import { login, orderGround, workIn, type OrderGround } from "../shared/order_ground";
import { rp, settled } from "../shared/settlement_import_helpers";
import { today } from "../shared/settlement_statements";

// ── regression: settlement opens an order carrying its marketplace breakdown on the sub_total, and posts each
//    deduction as a row of its own (#497) ──────────────────────────────────────────────────────────────────────────
//
// No acceptance row names the deductions yet (the hand-off's *Acceptance thens: none* — the screens' rows come with
// #498), so every step is a `regression:` the acceptance marker cannot match. The rules come from
// docs/business/settlement/context_decision.md:
//
//   an-order-carries-its-marketplace-deductions — Estimasi = `sub_total`; the deductions recorded; *still to come* =
//     `total`; Dana cair 88.000 → the gap is 0, what is left a real adjustment; a cancel reverses Estimasi and every
//     deduction (a-cancel-is-an-opposite-row); no breakdown → today's behaviour.
//   harga-jual-is-the-subtotal-when-the-order-has-its-deductions — the order's Harga jual (the panel's, the list's,
//     Analytic's sales) is `sub_total`.
//   the-create-deductions-are-sourced-order-create-deduction — one row per deduction, the marketplace's words on it, ONE
//     type (*Potongan*, SETTLEMENT_TYPE_DEDUCTION), source SOURCE_TYPE_ORDER_CREATE_DEDUCTION; a zero line not posted; a
//     cancel reverses each with its opposite row, same source. ⚠ the builder's spec, read from the decisions: the sign
//     is flipped as the Estimasi's is (Biaya Platform −8.000 posts +8.000), the SHOP balance does not move on a
//     deduction or its reversal, a deduction is not in `received`, and the type and the source go only together.
//
// The ground: orderGround "CD" (root its owner — a selling team, a warehouse, Shopee shop 1, 50 units at Rp 0) plus a
// second Shopee shop of the same team (shop 2, holding order C alone — so its Analytic row and its list card are C's
// alone), and a selling OWNER on both shops who pushes every draft and places every order with its own token (a draft
// is its AUTHOR's, OrderCreate.order_draft_id must be the caller's).
//
//   C (shop 2) — the buyer paid 105.000; breakdown 100.000 · Voucher & Subsidi +2.000 · Biaya Platform −8.000 ·
//                Biaya Gratis Ongkir XTRA 0 · Biaya Layanan −6.000 → total 88.000; then Dana cair 88.000 by hand.
//   B (shop 1) — the buyer paid 102.000; no breakdown; then Dana cair 95.000 by hand.
//   D (shop 1) — the buyer paid 105.000; breakdown 100.000 · Biaya Platform −8.000 · Biaya Layanan −4.000 · Pajak −0,5
//                → total 87.999,5; then cancelled.
test.describe("regression: settlement opens an order on its sub_total and posts each marketplace deduction (#497)", () => {
  test.describe.configure({ mode: "serial", timeout: 120_000 });

  type Deduction = { name: string; code: string; amount: number };
  type Breakdown = { subTotal: number; deductions: Deduction[]; total: number };
  type Entry = {
    id: string;
    settlementType: string;
    sourceType: string;
    change?: number;
    orderBalance?: number;
    shopBalance?: number;
    reversesId?: string;
    note?: string;
    uniqueId?: string;
  };
  type Detail = {
    settlement?: { initialTotal?: number; lastBalance?: number; deductionTotal?: number; shopId?: string };
    entries?: Entry[];
  };

  const PASSWORD = "e2e-acceptance-pass-1";
  const SOURCE = "e2e-shopee-extension";
  const DRAFTS = "selling.v1.OrderDraftService";
  const ORDERS = "selling.v1.OrderService";
  const SETTLEMENT = "settlement.v1.SettlementService";
  const WRITE = "settlement.v1.SettlementWriteService";

  const INITIAL = "SETTLEMENT_TYPE_INITIAL_TOTAL";
  const CANCEL = "SETTLEMENT_TYPE_INITIAL_TOTAL_CANCEL";
  const DEDUCTION = "SETTLEMENT_TYPE_DEDUCTION";
  const FUND = "SETTLEMENT_TYPE_FUND";
  const FROM_ORDER = "SOURCE_TYPE_ORDER";
  const FROM_CREATE = "SOURCE_TYPE_ORDER_CREATE_DEDUCTION";

  const PAID = { c: 105_000, b: 102_000, d: 105_000 };
  const SUB_TOTAL = 100_000;
  const BREAKDOWN_C: Breakdown = {
    subTotal: SUB_TOTAL,
    deductions: [
      { name: "Voucher & Subsidi", code: "VOUCHER_SUBSIDY", amount: 2_000 },
      { name: "Biaya Platform", code: "PLATFORM_FEES", amount: -8_000 },
      // Shopee shows every line, most at 0 — a zero line is not posted.
      { name: "Biaya Gratis Ongkir XTRA", code: "FSS_FEES", amount: 0 },
      { name: "Biaya Layanan", code: "SERVICE_FEES", amount: -6_000 },
    ],
    total: 88_000,
  };
  // A fraction (amounts come in 1/100 000 rupiah — the-backend-never-rounds-money): reversed exactly.
  const BREAKDOWN_D: Breakdown = {
    subTotal: SUB_TOTAL,
    deductions: [
      { name: "Biaya Platform", code: "PLATFORM_FEES", amount: -8_000 },
      { name: "Biaya Layanan", code: "SERVICE_FEES", amount: -4_000 },
      { name: "Pajak", code: "TAX", amount: -0.5 },
    ],
    total: 87_999.5,
  };
  const PAYOUT = { c: 88_000, b: 95_000 };

  let g: OrderGround;
  const ground = {
    username: "",
    courier: "",
    shop2: "",
    createdAt: String(Math.floor((Date.now() - 60 * 60_000) / 60_000) * 60),
    orders: { c: "", b: "", d: "" },
  };
  const ref = (k: string) => `E2E-CD-${k.toUpperCase()}-${g.suffix}`;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    const root = await browser.newPage();
    await login(root, ROOT_USERNAME, ROOT_PASSWORD);
    g = await orderGround(root, "CD");
    ground.username = `e2ecdown${g.suffix}`;

    ground.shop2 = String(
      (
        await api(root, "selling.v1.ShopService/ShopCreate", {
          teamId: g.sellerId,
          name: `E2E Order Shop CD two ${g.suffix}`,
          shopCode: `OCDJ${g.suffix}`,
          marketplace: "MARKETPLACE_SHOPEE",
        })
      ).shop.id,
    );

    const created = await api(root, "user.v1.UserService/CreateUser", {
      teamId: g.sellerId,
      username: ground.username,
      password: PASSWORD,
      name: `CD owner ${g.suffix}`,
      role: "ROLE_SELLING_OWNER",
    });
    for (const shopId of [g.shopId, ground.shop2]) {
      await api(root, "selling.v1.ShopService/ShopUserAdd", { teamId: g.sellerId, shopId, userId: created.user.id });
    }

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
  });

  async function signIn(page: Page) {
    await login(page, ground.username, PASSWORD);
    await workIn(page, g.sellerId);
  }

  // A call that may be REFUSED: the status and the body, never a throw.
  async function send(page: Page, method: string, body: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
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

  // What the extension's Kirim pushes, then the order placed FROM that draft by its author — the order takes the
  // breakdown from the draft row (#495); Order Placed carries it to settlement.
  async function placeFromDraft(page: Page, key: "c" | "b" | "d", shopId: string, paid: number, breakdown?: Breakdown) {
    const externalId = ref(key);
    const pushed = await api(page, `${DRAFTS}/OrderDraftPush`, {
      teamId: g.sellerId,
      source: SOURCE,
      externalId,
      shopId,
      warehouseId: g.warehouseId,
      customerName: `E2E CD Buyer ${externalId}`,
      customerPhone: `0813${g.suffix}7`,
      shipmentChannelId: ground.courier,
      platformCreatedAtUnix: ground.createdAt,
      platformTotal: paid,
      items: [{ externalSku: `MP-CD-${externalId}`, externalName: "Kaos CD Putih M", quantity: 1, unitPrice: paid }],
      ...(breakdown ? { incomeBreakdown: breakdown } : {}),
    });
    expect(pushed.created).toBe(true);
    const placed = await api(page, `${ORDERS}/OrderCreate`, {
      idempotencyKey: `e2e-cd-${externalId}`,
      shipmentChannelId: ground.courier,
      teamId: g.sellerId,
      shopId,
      warehouseId: g.warehouseId,
      customerName: `E2E CD Buyer ${externalId}`,
      platformTotal: paid,
      platformCreatedAtUnix: ground.createdAt,
      orderExternalRefId: externalId,
      items: [{ productId: g.productId, productCode: g.code, name: g.productName, quantity: 1 }],
      orderDraftId: String(pushed.draft.id),
    });
    // proto3 JSON leaves a 0 out — the zero line comes back with no `amount`.
    const answered = placed.order.incomeBreakdown as Breakdown | undefined;
    if (breakdown) {
      expect({ ...answered, deductions: (answered?.deductions ?? []).map((d) => ({ ...d, amount: num(d.amount) })) }).toEqual(
        breakdown,
      );
    } else expect(answered).toBeUndefined();
    return String(placed.order.id);
  }

  // The order's settlement account; undefined while it has not opened (a 404 until Order Placed posts the Estimasi) —
  // expect.poll does not retry a callback that throws.
  async function detailOf(page: Page, orderId: string): Promise<Detail | undefined> {
    try {
      return (await api(page, `${SETTLEMENT}/OrderSettlementDetail`, { teamId: g.sellerId, orderId })) as Detail;
    } catch {
      return undefined;
    }
  }
  async function entriesOnceThere(page: Page, orderId: string, count: number): Promise<Detail> {
    await expect
      .poll(async () => (await detailOf(page, orderId))?.entries?.length ?? -1, { timeout: 45_000 })
      .toBe(count);
    return (await detailOf(page, orderId))!;
  }

  const num = (n: number | undefined) => Number(n ?? 0);
  // The deduction rows as (words, change, source), by words — what each says, not where the server put it.
  const deductionRows = (entries: Entry[]) =>
    entries
      .filter((e) => e.settlementType === DEDUCTION)
      .map((e) => ({ note: e.note ?? "", change: num(e.change), source: e.sourceType }))
      .sort((a, b) => a.note.localeCompare(b.note));
  // What each NON-ZERO line of a breakdown posts: its words, its amount with the sign flipped, the create source.
  const postedFor = (b: Breakdown) =>
    b.deductions
      .filter((d) => d.amount !== 0)
      .map((d) => ({ note: d.name, change: -d.amount, source: FROM_CREATE }))
      .sort((a, b2) => a.note.localeCompare(b2.note));

  async function payout(page: Page, orderId: string, shopId: string, amount: number, key: string) {
    return api(page, `${WRITE}/SettlementPost`, {
      teamId: g.sellerId,
      orderId,
      shopId,
      uniqueId: `e2e-cd-payout-${key}-${g.suffix}`,
      settlementType: FUND,
      sourceType: "SOURCE_TYPE_MANUAL",
      change: amount,
      occurredOn: today(),
      note: "Dana cair",
    });
  }

  async function listIds(page: Page, filter: Record<string, unknown>, sort?: Record<string, unknown>) {
    const res = (await api(page, `${SETTLEMENT}/OrderSettlementList`, {
      teamId: g.sellerId,
      filter,
      dataRequest: ["ORDER_SETTLEMENT_LIST_DATA_TYPE_SETTLEMENT"],
      page: { page: 1, limit: 50 },
      ...(sort ? { sort } : {}),
    })) as { ids?: string[] };
    return (res.ids ?? []).map(String);
  }

  async function openPanel(page: Page, orderId: string) {
    await page.goto(`/orders/${orderId}`);
    const panel = page.getByTestId("order-ledger-panel");
    await expect(panel).toBeVisible({ timeout: 15_000 });
    await expect(panel.getByTestId("sold-value")).toBeVisible({ timeout: 15_000 });
    await settled(page);
    return panel;
  }

  test("selling:owner places C from a draft carrying its breakdown — the account opens on the sub_total, one row per non-zero deduction", async ({
    page,
  }) => {
    await signIn(page);
    ground.orders.c = await placeFromDraft(page, "c", ground.shop2, PAID.c, BREAKDOWN_C);
    // Estimasi + the three non-zero lines.
    const c = await entriesOnceThere(page, ground.orders.c, 4);
    const entries = c.entries ?? [];

    await test.step("regression: the account opens on the sub_total Rp 100.000, never on what the buyer paid (#497)", async () => {
      expect(num(c.settlement?.initialTotal)).toBe(SUB_TOTAL);
      const estimates = entries.filter((e) => e.settlementType === INITIAL);
      expect(estimates).toHaveLength(1);
      expect(num(estimates[0].change)).toBe(-SUB_TOTAL);
      expect(estimates[0].sourceType, "the Estimasi row keeps source order").toBe(FROM_ORDER);
      // The Estimasi comes first: every deduction follows it.
      expect(entries[0].settlementType).toBe(INITIAL);
    });

    await test.step("regression: one Potongan row per NON-ZERO line, the marketplace's words on it, its amount sign-flipped, source order_create_deduction — the zero line posts nothing (#497)", async () => {
      expect(deductionRows(entries)).toEqual(postedFor(BREAKDOWN_C));
      expect(entries.some((e) => e.note === "Biaya Gratis Ongkir XTRA"), "a zero line is not posted").toBe(false);
      // Nothing else was posted on the placement.
      expect(entries.filter((e) => e.settlementType !== INITIAL && e.settlementType !== DEDUCTION)).toEqual([]);
    });

    await test.step("regression: the order's position reads what is still to come — −Rp 88.000, the breakdown's total (#497)", async () => {
      expect(num(c.settlement?.lastBalance)).toBe(-BREAKDOWN_C.total);
      expect(num(entries[entries.length - 1].orderBalance)).toBe(-BREAKDOWN_C.total);
    });

    await test.step("regression: the SHOP balance does not move on a deduction — every row carries the shop's value before it (#497)", async () => {
      // Shop 2 is new: nothing has moved its money yet (proto3 JSON leaves a 0 out).
      expect(entries.map((e) => num(e.shopBalance))).toEqual(entries.map(() => 0));
    });

    // #497's rework: the account keeps its deductions' live sum (settlement 00016, OrderSettlement.deduction_total),
    // so what reached us = last_balance + initial_total + deduction_total leaves the deductions out.
    await test.step("regression: the account keeps the deductions' sum on the wire — deductionTotal −Rp 12.000 = the breakdown's total − the sub_total (#497)", async () => {
      expect(num(c.settlement?.deductionTotal)).toBe(BREAKDOWN_C.total - SUB_TOTAL);
      // …the same as the rows posted: 0 − Σ change of the Potongan rows.
      const posted = entries.filter((e) => e.settlementType === DEDUCTION).reduce((sum, e) => sum + num(e.change), 0);
      expect(num(c.settlement?.deductionTotal)).toBe(-posted);
    });
  });

  test("selling:owner places B from a draft with no breakdown — the account opens as before, on what the buyer paid", async ({ page }) => {
    await signIn(page);
    ground.orders.b = await placeFromDraft(page, "b", g.shopId, PAID.b);
    const b = await entriesOnceThere(page, ground.orders.b, 1);

    await test.step("regression: no breakdown → the Estimasi on the platform total Rp 102.000, and no Potongan row (#497)", async () => {
      expect(num(b.settlement?.initialTotal)).toBe(PAID.b);
      expect(b.entries?.[0].settlementType).toBe(INITIAL);
      expect(num(b.entries?.[0].change)).toBe(-PAID.b);
      expect((b.entries ?? []).filter((e) => e.settlementType === DEDUCTION)).toEqual([]);
      expect(num(b.settlement?.deductionTotal), "no breakdown → no deductions kept").toBe(0);
    });
  });

  test("selling:owner records each payout — C matched to the breakdown's total reads 0 and is no adjustment, B short stays in Penyesuaian minus", async ({
    page,
  }) => {
    await signIn(page);
    await payout(page, ground.orders.c, ground.shop2, PAYOUT.c, "c");
    await payout(page, ground.orders.b, g.shopId, PAYOUT.b, "b");
    const c = await entriesOnceThere(page, ground.orders.c, 5);
    const b = await entriesOnceThere(page, ground.orders.b, 2);

    await test.step("regression: Dana cair Rp 88.000 = the total → C's position is 0 (the gap the deductions explained is gone) (#497)", async () => {
      expect(num(c.settlement?.lastBalance)).toBe(0);
      expect(num(c.settlement?.initialTotal), "the deductions never move the sale").toBe(SUB_TOTAL);
      expect(num(c.settlement?.deductionTotal), "a payout never moves the deductions' sum").toBe(BREAKDOWN_C.total - SUB_TOTAL);
      expect(num(b.settlement?.lastBalance)).toBe(PAYOUT.b - PAID.b);
    });

    await test.step("regression: the payout moves the shop's money and the deductions never did — shop 2 holds Rp 88.000 (#497)", async () => {
      const last = (c.entries ?? [])[(c.entries ?? []).length - 1];
      expect(last.settlementType).toBe(FUND);
      expect(num(last.shopBalance)).toBe(PAYOUT.c);
    });

    await test.step("regression: C sits in Semua only — not in Penyesuaian minus or plus; B (−Rp 7.000) is in minus (#497)", async () => {
      const minus = await listIds(page, { tab: "ORDER_SETTLEMENT_LIST_TAB_MINUS" });
      const plus = await listIds(page, { tab: "ORDER_SETTLEMENT_LIST_TAB_PLUS" });
      const all = await listIds(page, {});
      expect(minus).toContain(ground.orders.b);
      expect(minus).not.toContain(ground.orders.c);
      expect(plus).not.toContain(ground.orders.c);
      expect(all).toContain(ground.orders.c);
    });

    await test.step("regression: C's panel — Harga jual Rp 100.000 (the sub_total), Penyesuaian Rp 0 (#497)", async () => {
      const panel = await openPanel(page, ground.orders.c);
      await expect(panel.getByTestId("sold-value")).toHaveText(rp(SUB_TOTAL));
      await expect(panel.getByTestId("loss-value")).toHaveText(rp(0));
    });

    await test.step("regression: Analytic › Settlement by shop 2 — sales Rp 100.000, received Rp 88.000, gap Rp 12.000: the marketplace's whole take (#497)", async () => {
      await expect(async () => {
        await page.goto(`/analytic?g=shop&m=metrics/settlement&r=7d&shop=${ground.shop2}`);
        await settled(page);
        await expect(page.getByTestId(`analytic-cell-${ground.shop2}-received`)).toHaveText(rp(PAYOUT.c), { timeout: 3_000 });
        await expect(page.getByTestId(`analytic-cell-${ground.shop2}-sales`)).toHaveText(rp(SUB_TOTAL), { timeout: 3_000 });
        await expect(page.getByTestId(`analytic-cell-${ground.shop2}-gap`)).toHaveText(rp(SUB_TOTAL - PAYOUT.c), { timeout: 3_000 });
      }).toPass({ timeout: 45_000 });
    });
  });

  test("selling:owner cancels D — the Estimasi and every deduction are reversed by an opposite row, the deductions' under the same source", async ({
    page,
  }) => {
    await signIn(page);
    ground.orders.d = await placeFromDraft(page, "d", g.shopId, PAID.d, BREAKDOWN_D);
    const placed = await entriesOnceThere(page, ground.orders.d, 4);
    const shopBefore = num((placed.entries ?? [])[0].shopBalance);
    const deductions = (placed.entries ?? []).filter((e) => e.settlementType === DEDUCTION);

    await test.step("regression: D opens on the sub_total with its three lines, the fraction posted exactly (+Rp 0,5) (#497)", async () => {
      expect(num(placed.settlement?.initialTotal)).toBe(SUB_TOTAL);
      expect(deductionRows(placed.entries ?? [])).toEqual(postedFor(BREAKDOWN_D));
      expect(num(placed.settlement?.lastBalance)).toBe(-BREAKDOWN_D.total);
    });

    await api(page, `${ORDERS}/OrderCancel`, { teamId: g.sellerId, orderId: ground.orders.d });
    // + the Estimasi's cancel and the three deductions' opposites.
    const d = await entriesOnceThere(page, ground.orders.d, 8);
    const after = (d.entries ?? []).slice(4);

    await test.step("regression: the Estimasi's cancel (source order) and one opposite row per deduction, same type and source, naming the row it reverses (#497)", async () => {
      const cancels = after.filter((e) => e.settlementType === CANCEL);
      expect(cancels).toHaveLength(1);
      expect(num(cancels[0].change)).toBe(SUB_TOTAL);
      expect(cancels[0].sourceType).toBe(FROM_ORDER);

      const reversals = after.filter((e) => e.settlementType === DEDUCTION);
      expect(reversals).toHaveLength(deductions.length);
      for (const original of deductions) {
        const opposite = reversals.filter((r) => String(r.reversesId ?? "") === String(original.id));
        expect(opposite, `the reversal of ${original.note}`).toHaveLength(1);
        expect(num(opposite[0].change)).toBe(-num(original.change));
        expect(opposite[0].sourceType).toBe(FROM_CREATE);
      }
    });

    await test.step("regression: the cancelled order's account is square — position 0, live sale 0 (#497)", async () => {
      expect(num(d.settlement?.lastBalance)).toBe(0);
      expect(num(d.settlement?.initialTotal)).toBe(0);
      expect(num(d.settlement?.deductionTotal), "the cancel's opposite rows bring the deductions' sum back to 0").toBe(0);
    });

    await test.step("regression: no row of the placement or of its cancel moved the shop's money (#497)", async () => {
      expect((d.entries ?? []).map((e) => num(e.shopBalance))).toEqual((d.entries ?? []).map(() => shopBefore));
      // …which is B's payout, the one thing that moved shop 1 so far.
      expect(shopBefore).toBe(PAYOUT.b);
    });
  });

  test("selling:owner cannot post a deduction by hand, nor hide another type under the placement's source — and Entri Toko refuses the type", async ({
    page,
    browser,
  }) => {
    await signIn(page);
    const before = (await detailOf(page, ground.orders.c))?.entries?.length ?? -1;
    const cBefore = await detailOf(page, ground.orders.c);
    const aDeduction = (cBefore?.entries ?? []).find((e) => e.settlementType === DEDUCTION);
    if (!aDeduction) throw new Error("C has no Potongan row to try reversing");
    const post = (settlementType: string, sourceType: string, key: string, on: Page = page, reversesId?: string) =>
      send(on, `${WRITE}/SettlementPost`, {
        teamId: g.sellerId,
        orderId: ground.orders.c,
        shopId: ground.shop2,
        uniqueId: `e2e-cd-refused-${key}-${g.suffix}`,
        settlementType,
        sourceType,
        change: 1_000,
        occurredOn: today(),
        note: "should not post",
        ...(reversesId ? { reversesId } : {}),
      });
    // #497's rework: the wire refuses the source itself, whatever the type and whoever calls.
    const WIRE_REFUSAL = "order_create_deduction is posted only by the order's placement and its cancel, never through SettlementPost";

    await test.step("regression: a Potongan row from source manual is refused — permission_denied (#497)", async () => {
      const refused = await post(DEDUCTION, "SOURCE_TYPE_MANUAL", "manual");
      expect(refused.status, JSON.stringify(refused.body)).toBe(403);
      expect(refused.body.code).toBe("permission_denied");
    });

    await test.step("regression: a payout under source order_create_deduction is refused — permission_denied (#497)", async () => {
      const refused = await post(FUND, FROM_CREATE, "fund");
      expect(refused.status, JSON.stringify(refused.body)).toBe(403);
      expect(refused.body.code).toBe("permission_denied");
    });

    await test.step("regression: the placement's own pair — a Potongan under order_create_deduction — is refused by hand, the wire naming the source (#497)", async () => {
      const refused = await post(DEDUCTION, FROM_CREATE, "pair");
      expect(refused.status, JSON.stringify(refused.body)).toBe(403);
      expect(refused.body.code).toBe("permission_denied");
      expect(refused.body.message).toBe(WIRE_REFUSAL);
    });

    await test.step("regression: a hand reversal of one of C's create deductions is refused too — what the marketplace named is read once (#497)", async () => {
      const refused = await post(DEDUCTION, FROM_CREATE, "reversal", page, String(aDeduction.id));
      expect(refused.status, JSON.stringify(refused.body)).toBe(403);
      expect(refused.body.code).toBe("permission_denied");
      expect(refused.body.message).toBe(WIRE_REFUSAL);
    });

    await test.step("regression: the root team is refused the same pair — no caller posts under order_create_deduction (#497)", async () => {
      const root = await browser.newPage();
      await login(root, ROOT_USERNAME, ROOT_PASSWORD);
      const refused = await post(DEDUCTION, FROM_CREATE, "root", root);
      await root.close();
      expect(refused.status, JSON.stringify(refused.body)).toBe(403);
      expect(refused.body.code).toBe("permission_denied");
      expect(refused.body.message).toBe(WIRE_REFUSAL);
    });

    await test.step("regression: nothing was written on C (#497)", async () => {
      expect((await detailOf(page, ground.orders.c))?.entries?.length ?? -1).toBe(before);
    });

    await test.step("regression: Entri Toko's kind filter refuses Potongan — an order's own row, never a shop entry (#497)", async () => {
      const refused = await send(page, `${SETTLEMENT}/ShopSettlementEntryList`, {
        teamId: g.sellerId,
        filter: { shopId: ground.shop2, settlementTypes: [DEDUCTION] },
        page: { page: 1, limit: 20 },
      });
      expect(refused.status, JSON.stringify(refused.body)).toBe(400);
      expect(refused.body.code).toBe("invalid_argument");
    });
  });

  // ── What reached us is the PAYOUT (#497's red, fixed in its rework) ────────────────────────────────────────────────
  // Dana cair 88.000 (an-order-carries-its-marketplace-deductions' table), and Margin riil = diterima − total beli
  // (the-ledger-margins-need-the-hosts-total-beli). Analytic's `received` reads it (the payouts test above). #497 first
  // shipped every other read as last_balance + initial_total — for C 0 + 100.000 = Rp 100.000, the deductions counted
  // as received (report 20261221-203000-497-order-create-deductions-posted.md, parked here as a test.fail). The rework
  // keeps the deductions' sum on the account (deduction_total) and reads last_balance + initial_total + deduction_total
  // in all of them:
  //   - the order page's Diterima card (and Margin riil from it): `netReceived` — frontend/src/pages/order-settlement/model.ts
  //   - the settlement list's Received card (Σ + total_deduction_total) and each row's Received cell — index.tsx
  //   - the list's RECEIVED sort — backend/services/settlement_service/settlement_v1/settlement_list.go
  test("selling:owner reads what reached us on C — Diterima Rp 88.000 on its panel and its list card, and the Received sort ranks it under B", async ({
    page,
  }) => {
    await signIn(page);

    await test.step("regression: C's panel — Diterima Rp 88.000, the payout (#497)", async () => {
      const panel = await openPanel(page, ground.orders.c);
      await expect.soft(panel.getByTestId("received-value")).toHaveText(rp(PAYOUT.c), { timeout: 5_000 });
    });
    // Margin riil (= diterima − total beli) is not drawn here: the ground's goods cost Rp 0, which the order page reads
    // as a cost not known (SellerOrderDetail's anyCostMissing), so no margin card shows. The rework's story pins it:
    // Pages/Selling/Settlement/Ledger Panel/Deductions › Order C · Diterima is the payout — Margin riil 28.000.

    await test.step("regression: the settlement list on shop 2 — Received Rp 88.000 (#497)", async () => {
      await page.goto(`/settlement?shop=${ground.shop2}`);
      await expect(page.getByTestId("settlement-list-table")).toBeVisible({ timeout: 10_000 });
      await settled(page);
      await expect(page.getByTestId(`settlement-row-${ground.orders.c}`)).toBeVisible();
      await expect.soft(page.getByTestId("settlement-stat-received-value")).toHaveText(rp(PAYOUT.c), { timeout: 5_000 });
    });

    await test.step("regression: C's row on the list — its Received cell Rp 88.000 (#497)", async () => {
      await expect(page.getByTestId(`settlement-cell-received-${ground.orders.c}`)).toHaveText(rp(PAYOUT.c), { timeout: 5_000 });
    });

    await test.step("regression: the list's totals carry the deductions' sum — Σ initial + Σ last balance + Σ deductions = Rp 88.000 for shop 2 (#497)", async () => {
      const res = (await api(page, `${SETTLEMENT}/OrderSettlementList`, {
        teamId: g.sellerId,
        filter: { shopId: ground.shop2 },
        dataRequest: ["ORDER_SETTLEMENT_LIST_DATA_TYPE_SETTLEMENT"],
        page: { page: 1, limit: 50 },
      })) as { totalInitialTotal?: number; totalLastBalance?: number; totalDeductionTotal?: number };
      expect(num(res.totalDeductionTotal)).toBe(BREAKDOWN_C.total - SUB_TOTAL);
      expect(num(res.totalInitialTotal) + num(res.totalLastBalance) + num(res.totalDeductionTotal)).toBe(PAYOUT.c);
    });

    await test.step("regression: sorted by Received, most first — B (Rp 95.000) before C (Rp 88.000) (#497)", async () => {
      const ids = await listIds(page, {}, { sort: "ORDER_SETTLEMENT_SORT_RECEIVED", sortType: "COMMON_SORT_TYPE_DESC" });
      const mine = ids.filter((id) => id === ground.orders.b || id === ground.orders.c);
      expect(mine).toEqual([ground.orders.b, ground.orders.c]);
      const up = await listIds(page, {}, { sort: "ORDER_SETTLEMENT_SORT_RECEIVED", sortType: "COMMON_SORT_TYPE_ASC" });
      expect(up.filter((id) => id === ground.orders.b || id === ground.orders.c), "least first — C before B").toEqual([
        ground.orders.c,
        ground.orders.b,
      ]);
    });
  });

  // ── The screens (#498, live on the owner's accept: order_settlement_decision.md
  //    the-order-deductions-screens-prototype-is-accepted) ──────────────────────────────────────────────────────────
  // No acceptance row names them yet (the hand-off's *Acceptance thens: none*), so these are `regression:` steps too.
  //   - each create deduction is its own ledger row: the badge *Rincian order* (en *Order breakdown*,
  //     `source-badge-order_create_deduction`) then the marketplace's words — and NO Balikkan on it (settlement refuses
  //     the source from every caller, the refusals above); the payout, typed by hand, still offers one (the control).
  //   - the Harga jual card (`sold`) reads the subtotal, its quiet line *Dibayar pembeli Rp 105.000* (`sold-buyer-paid`)
  //     instead of *dari marketplace* — ONLY while the account holds a live create-deduction row: B (no breakdown) and
  //     D (cancelled, its deductions reversed) keep today's card.
  test("selling:owner reads C's create deductions on its order page — rows badged Order breakdown with no Reverse, Harga jual Rp 100.000 with Paid by buyer Rp 105.000", async ({
    page,
  }) => {
    await signIn(page);
    const c = (await detailOf(page, ground.orders.c))!;
    const deductions = (c.entries ?? []).filter((e) => e.settlementType === DEDUCTION);
    const payoutRow = (c.entries ?? []).find((e) => e.settlementType === FUND);
    expect(deductions, "C's three non-zero lines").toHaveLength(3);
    if (!payoutRow) throw new Error("C has no payout row (the payouts test runs before this one)");
    const panel = await openPanel(page, ground.orders.c);

    await test.step("regression: each create deduction is a row of its own, badged Order breakdown, the marketplace's words beside it (#498)", async () => {
      for (const d of deductions) {
        const row = panel.getByTestId(`entry-${d.id}`);
        await expect(row, d.note).toBeVisible();
        await expect(row.getByTestId("source-badge-order_create_deduction")).toContainText("Order breakdown");
        await expect(row.getByTestId(`ledger-detail-${d.id}`)).toContainText(d.note ?? "");
      }
      // Only those three carry the badge on C's ledger — the Estimasi and the payout keep their own.
      await expect(panel.getByTestId("source-badge-order_create_deduction")).toHaveCount(deductions.length);
    });

    await test.step("regression: no Reverse on a create deduction — the hand-typed payout beside them still offers one (#498)", async () => {
      await expect(panel.getByTestId(`ledger-reverse-${payoutRow.id}`)).toBeVisible();
      for (const d of deductions) {
        await expect(panel.getByTestId(`ledger-reverse-${d.id}`), d.note).toHaveCount(0);
      }
    });

    await test.step("regression: the Harga jual card reads the subtotal Rp 100.000, its quiet line Paid by buyer Rp 105.000 (#498)", async () => {
      await expect(panel.getByTestId("sold-value")).toHaveText(rp(SUB_TOTAL));
      await expect(panel.getByTestId("sold-buyer-paid")).toHaveText(/^Paid by buyer\s+Rp\s?105\.000$/);
    });

    await test.step("regression: B (no breakdown) keeps today's card — no Paid by buyer line (#498)", async () => {
      const b = await openPanel(page, ground.orders.b);
      await expect(b.getByTestId("sold-value")).toHaveText(rp(PAID.b));
      await expect(b.getByTestId("sold-buyer-paid")).toHaveCount(0);
    });

    await test.step("regression: D (cancelled — every deduction reversed) has no live create deduction, so no Paid by buyer line (#498)", async () => {
      const d = (await detailOf(page, ground.orders.d))!;
      const first = (d.entries ?? [])[0];
      await page.goto(`/orders/${ground.orders.d}`);
      const dPanel = page.getByTestId("order-ledger-panel");
      await expect(dPanel.getByTestId(`entry-${first.id}`)).toBeVisible({ timeout: 15_000 });
      await settled(page);
      // Its rows still carry the badge — reversed, not gone.
      await expect(dPanel.getByTestId("source-badge-order_create_deduction")).toHaveCount(6);
      await expect(dPanel.getByTestId("sold-buyer-paid")).toHaveCount(0);
    });
  });

  // ── #513 (owner A, 2026-12-22 — order_settlement_decision.md the-order-deductions-screens-prototype-is-accepted, its
  //    🔄): a CANCELLED order's panel says it was cancelled. Its Estimasi WAS recorded and the cancel took it back, so
  //    `initialTotal` reads 0 exactly as a phone order's does; the live *Estimasi dibatalkan* row tells the two apart.
  //    No acceptance row names it (the hand-off's *Acceptance thens: none*) → `regression:` steps. The control — an
  //    order with no sale keeps `no-estimate-notice` — is settlement_selling_wants_to_add_settlement_entry.spec.ts's g9.
  test("selling:owner opens cancelled D — its panel says the order was cancelled, never that no marketplace price was recorded", async ({
    page,
  }) => {
    await signIn(page);
    const d = (await detailOf(page, ground.orders.d))!;
    expect(num(d.settlement?.initialTotal), "the cancel took the sale back — the figure reads 0, as a phone order's").toBe(0);
    const first = (d.entries ?? [])[0];
    await page.goto(`/orders/${ground.orders.d}`);
    const panel = page.getByTestId("order-ledger-panel");
    await expect(panel.getByTestId(`entry-${first.id}`)).toBeVisible({ timeout: 15_000 });
    await settled(page);

    await test.step("regression: D's notice says the order was cancelled and its sale estimate reversed (#513)", async () => {
      const notice = panel.getByTestId("cancelled-estimate-notice");
      await expect(notice).toBeVisible();
      await expect(notice).toContainText("Order cancelled — the sale estimate was reversed");
      await expect(notice).toContainText("The rows below show the sale estimate and its reversal.");
    });

    await test.step("regression: never the not-recorded notice, and the cards stay hidden behind it (#513)", async () => {
      await expect(panel.getByTestId("no-estimate-notice")).toHaveCount(0);
      await expect(panel.getByTestId("sold-value")).toHaveCount(0);
    });
  });
});
