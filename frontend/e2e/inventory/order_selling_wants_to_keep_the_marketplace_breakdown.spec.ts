import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { API_URL } from "../env";
import { api } from "../shared/restock_helpers";
import { addProducts, login, orderGround, workIn, type OrderGround } from "../shared/order_ground";

// ── regression: the draft and the order keep the marketplace's income breakdown; Harga jual is its sub_total (#495) ──
//
// No acceptance row names the breakdown yet (the hand-off's *Acceptance thens: none*; analytic/order_metric.md rows 1–5
// are orders without one), so every step is a `regression:` the acceptance marker cannot match. The rules come from
// docs/business/settlement/context_decision.md:
//
//   an-order-carries-its-marketplace-deductions — an order carries what the marketplace says it will pay out for it:
//     `sub_total`, its deductions (`name` + the marketplace's `code`, each amount SIGNED, in the marketplace's order) and
//     `total`. Read once, at the draft push: OrderDraftPush takes it OPTIONALLY (unset keeps the stored one, set writes
//     it whole), `sub_total` + Σ amounts = `total` or the WHOLE push is refused (InvalidArgument) and nothing is written;
//     ⚠ a name of spaces only is refused too. Create from a draft keeps the breakdown AS THE DRAFT ROW STOOD when the
//     order's transaction deleted it — a re-push landing while the form is open is the one kept. A draft without one
//     makes an order without one. Order Placed carries it to settlement (#497 posts it; here it is seen through the
//     supplier's Penjualan, which folds Order Placed).
//   harga-jual-is-the-subtotal-when-the-order-has-its-deductions — for an order that carries it, Harga jual is
//     `sub_total` wherever the server sums or sorts: the order list's summary (OrderStat value / mp_value / revenue_30d,
//     the margin over it), the Harga jual sort (ORDER_ROW_SORT_PLATFORM_TOTAL), Analytic's order `mp_total` and — ⚠ the
//     builder's spec — a supplier's Penjualan. `platform_total` stays stored as what the buyer paid; an order without the
//     breakdown counts `platform_total` as before. The screens (*Dibayar pembeli* under the Harga jual) came with #498 —
//     the last test below.
//
// The ground: orderGround "IB" (root its owner — a selling team, a warehouse, a Shopee shop) plus a product of its own
// bought from a supplier's store — 10 × Rp 10.000 on the ground's rack, so every order has a cost and its Penjualan has a
// supplier — and a selling OWNER on the shop who pushes every draft with its own token (a draft is its AUTHOR's).
//
//   draft A — what the buyer paid Rp 105.000; pushed with a breakdown (Subtotal Pesanan Rp 100.000 …); re-pushed with
//             another (the same Rp 100.000, other lines) while its form is open → order A carries the re-pushed one.
//   draft B — what the buyer paid Rp 102.000; no breakdown → order B carries none.
//
// So the figures tell the two rules apart: Σ Harga jual = 100.000 + 102.000 = Rp 202.000 (Σ what the buyers paid would be
// Rp 207.000), and sorted by Harga jual B (102.000) comes before A (100.000) — by what the buyer paid A (105.000) would.
test.describe("regression: an order keeps its marketplace income breakdown, and its Harga jual is the sub_total (#495)", () => {
  test.describe.configure({ mode: "serial", timeout: 120_000 });

  type Deduction = { name: string; code: string; amount: number };
  type Breakdown = { subTotal: number; deductions: Deduction[]; total: number };

  const PASSWORD = "e2e-acceptance-pass-1";
  const SOURCE = "e2e-shopee-extension";
  const DRAFTS = "selling.v1.OrderDraftService";
  const ORDERS = "selling.v1.OrderService";
  const UNIT_COST = 10_000;
  const PAID_A = 105_000;
  const PAID_B = 102_000;
  const SUB_TOTAL = 100_000;
  // Σ Harga jual of the two orders: A's sub_total + B's platform_total — never 105.000 + 102.000.
  const SALES = SUB_TOTAL + PAID_B;

  // As the extension reads it off Shopee: a + line beside the fees, and a fraction (amounts come in 1/100 000 rupiah —
  // the-backend-never-rounds-money). 100.000 + 2.000 − 8.000 − 4.000 − 0,5 = 89.999,5.
  const PUSHED: Breakdown = {
    subTotal: SUB_TOTAL,
    deductions: [
      { name: "Voucher & Subsidi", code: "VOUCHER_SUBSIDY", amount: 2_000 },
      { name: "Biaya Platform", code: "PLATFORM_FEES", amount: -8_000 },
      { name: "Biaya Layanan", code: "SERVICE_FEES", amount: -4_000 },
      { name: "Pajak", code: "TAX", amount: -0.5 },
    ],
    total: 89_999.5,
  };
  // The re-push while A's form is open: the same Subtotal Pesanan, other lines (Shopee's words change with the order's
  // state) — 100.000 − 9.000 − 4.000 = 87.000.
  const REPUSHED: Breakdown = {
    subTotal: SUB_TOTAL,
    deductions: [
      { name: "Estimasi Biaya Platform", code: "PLATFORM_FEES", amount: -9_000 },
      { name: "Biaya Layanan", code: "SERVICE_FEES", amount: -4_000 },
    ],
    total: 87_000,
  };

  let g: OrderGround;
  const ground = {
    username: "",
    courier: "",
    // The marketplace's order time — an hour ago, on the minute; the same on every push of a draft.
    createdAt: String(Math.floor((Date.now() - 60 * 60_000) / 60_000) * 60),
    productId: "",
    productPart: "",
    supplier: "",
    refs: { a: "", b: "", x: "", y: "" },
    drafts: { a: "", b: "" },
    orders: { a: "", b: "" },
  };

  // The push the extension's Kirim sends — everything the form needs to place it but the product; `extra` adds the
  // breakdown (left OUT unless given).
  const pushBody = (externalId: string, paid: number, extra: Record<string, unknown> = {}) => ({
    teamId: g.sellerId,
    source: SOURCE,
    externalId,
    shopId: g.shopId,
    warehouseId: g.warehouseId,
    customerName: `E2E IB Buyer ${externalId}`,
    customerPhone: `0813${g.suffix}5`,
    shipmentChannelId: ground.courier,
    platformCreatedAtUnix: ground.createdAt,
    platformTotal: paid,
    items: [{ externalSku: `MP-IB-${externalId}`, externalName: "Kaos IB Hitam L", quantity: 1, unitPrice: paid }],
    ...extra,
  });
  const push = (page: Page, externalId: string, paid: number, extra: Record<string, unknown> = {}) =>
    api(page, `${DRAFTS}/OrderDraftPush`, pushBody(externalId, paid, extra));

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

  const draftOf = async (page: Page, draftId: string) =>
    (await api(page, `${DRAFTS}/OrderDraftDetail`, { teamId: g.sellerId, draftId })).draft as {
      customerName?: string;
      incomeBreakdown?: Breakdown;
    };

  // The drafts of the shop under these refs (the side panel's mark read) — ref → draft ids.
  async function draftsByRef(page: Page, refs: string[]): Promise<Record<string, string[]>> {
    const res = (await api(page, `${DRAFTS}/OrderDraftByExternalRefs`, {
      teamId: g.sellerId,
      filter: { shopId: g.shopId, refs },
      dataRequest: ["ORDER_DRAFT_BY_EXTERNAL_REFS_DATA_TYPE_DRAFT_REF"],
    })) as { items?: Record<string, { items?: { draftRef?: { mapData?: Record<string, unknown> } }[] }> };
    return Object.fromEntries(
      refs.map((ref) => [ref, (res.items?.[ref]?.items ?? []).flatMap((item) => Object.keys(item.draftRef?.mapData ?? {}))]),
    );
  }

  const orderOf = async (page: Page, orderId: string) =>
    (await api(page, `${ORDERS}/OrderDetail`, { teamId: g.sellerId, orderId })).order as {
      platformTotal?: number;
      incomeBreakdown?: Breakdown;
    };

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    const root = await browser.newPage();
    await login(root, ROOT_USERNAME, ROOT_PASSWORD);
    g = await orderGround(root, "IB");

    ground.username = `e2eibown${g.suffix}`;
    for (const k of Object.keys(ground.refs) as (keyof typeof ground.refs)[]) {
      ground.refs[k] = `E2E-IB-${k.toUpperCase()}-${g.suffix}`;
    }

    // A product of the seat's own, bought from a supplier's store — so its batch keeps the supplier
    // (a-batch-keeps-its-supplier) and an order of it lands on that supplier's Penjualan.
    const category = await api(root, "category.v1.CategoryService/CategoryCreate", { name: `E2E IB Cat ${g.suffix}` });
    ground.productPart = `OQIB${g.suffix}`;
    const product = (
      await api(root, "product.v1.ProductService/ProductCreate", {
        teamId: g.sellerId,
        productCodePart: ground.productPart,
        name: `E2E Income Product ${g.suffix}`,
        categoryId: category.category.id,
      })
    ).product;
    ground.productId = String(product.id);
    ground.supplier = String(
      (await api(root, "supplier.v1.SupplierService/SupplierCreate", { teamId: g.sellerId, name: `E2E IB Supplier ${g.suffix}` }))
        .supplier.id,
    );
    const store = await api(root, "supplier.v1.SupplierChannelService/SupplierChannelCreate", {
      teamId: g.sellerId,
      supplierId: ground.supplier,
      channelType: "MARKETPLACE_SHOPEE",
      name: `E2E IB Store ${g.suffix}`,
    });
    const account = await api(root, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
      teamId: g.sellerId,
      type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
      provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
      name: `E2E IB goods ${g.suffix}`,
      holderName: "E2E",
      accountNumber: `E2E-ORD-IBQ-${g.suffix}`,
      openingBalance: 10 * UNIT_COST,
      openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
    });
    const restock = await api(root, "inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: g.sellerId,
      warehouseId: g.warehouseId,
      financeAccountId: account.account.id,
      items: [
        {
          productId: ground.productId,
          productCode: String(product.productCode),
          name: `E2E Income Product ${g.suffix}`,
          count: 10,
          total: 10 * UNIT_COST,
          supplierId: ground.supplier,
          supplierChannelId: store.channel.id,
        },
      ],
    });
    await api(root, "inventory.v1.RestockRequestService/RestockRequestAccept", {
      teamId: g.warehouseId,
      requestId: restock.request.id,
      lines: [{ itemId: restock.request.items[0].id, receivedCount: 10, placements: [{ placementId: g.rackId, quantity: 10 }] }],
    });

    const created = await api(root, "user.v1.UserService/CreateUser", {
      teamId: g.sellerId,
      username: ground.username,
      password: PASSWORD,
      name: `IB owner ${g.suffix}`,
      role: "ROLE_SELLING_OWNER",
    });
    await api(root, "selling.v1.ShopService/ShopUserAdd", { teamId: g.sellerId, shopId: g.shopId, userId: created.user.id });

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

  // The draft's order form: opened from the draft, the product added, Create — the answer of the OrderCreate it sent.
  async function placeFromForm(page: Page, draftId: string, ref: string, beforeCreate?: () => Promise<void>) {
    await page.goto(`/orders/new?draft=${draftId}`);
    await expect(page.getByTestId("order-create-page")).toBeVisible();
    await expect(page.getByTestId("order-external-ref-id")).toHaveValue(ref, { timeout: 15_000 });
    await addProducts(page, [ground.productPart]);
    await page.getByTestId("order-line-qty-0").fill("1");
    await expect(page.getByTestId("order-create-save")).toBeEnabled();
    if (beforeCreate) await beforeCreate();
    const [res] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/OrderCreate"), { timeout: 30_000 }),
      page.getByTestId("order-create-save").click(),
    ]);
    expect(res.status(), await res.text()).toBe(200);
    await expect(page.getByTestId("order-detail-page")).toBeVisible({ timeout: 20_000 });
    const sent = JSON.parse(res.request().postData() ?? "{}") as { orderDraftId?: string; incomeBreakdown?: unknown };
    const body = (await res.json()) as { order: { id: string; incomeBreakdown?: Breakdown } };
    return { sent, order: body.order };
  }

  test("selling:owner pushes drafts — the breakdown is kept whole, an unset one keeps it, one that does not add up writes nothing", async ({
    page,
  }) => {
    await signIn(page);

    await test.step("regression: a push with the breakdown answers the draft with it, every line in order and signed (#495)", async () => {
      const a = await push(page, ground.refs.a, PAID_A, { incomeBreakdown: PUSHED });
      expect(a.created).toBe(true);
      ground.drafts.a = String(a.draft.id);
      expect(a.draft.incomeBreakdown).toEqual(PUSHED);
      expect(a.draft.platformTotal, "what the buyer paid stays the platform total").toBe(PAID_A);
    });

    await test.step("regression: OrderDraftDetail and OrderDraftList carry it (#495)", async () => {
      expect((await draftOf(page, ground.drafts.a)).incomeBreakdown).toEqual(PUSHED);
      const res = (await api(page, `${DRAFTS}/OrderDraftList`, {
        teamId: g.sellerId,
        dataRequest: ["ORDER_DRAFT_LIST_DATA_TYPE_ORDER_DRAFT"],
        page: { page: 1, limit: 50 },
      })) as { items?: { orderDraft?: { mapData?: Record<string, { incomeBreakdown?: Breakdown }> } }[] };
      const rows = Object.assign({}, ...(res.items ?? []).map((item) => item.orderDraft?.mapData ?? {})) as Record<
        string,
        { incomeBreakdown?: Breakdown }
      >;
      expect(rows[ground.drafts.a]?.incomeBreakdown).toEqual(PUSHED);
    });

    await test.step("regression: a re-push without a breakdown keeps the stored one (#495)", async () => {
      const again = await push(page, ground.refs.a, PAID_A);
      expect(again.created ?? false).toBe(false);
      expect(String(again.draft.id)).toBe(ground.drafts.a);
      expect(again.draft.incomeBreakdown).toEqual(PUSHED);
      expect((await draftOf(page, ground.drafts.a)).incomeBreakdown).toEqual(PUSHED);
    });

    await test.step("regression: a new draft whose breakdown does not add up is refused, and no draft is made (#495)", async () => {
      // 100.000 − 8.000 − 4.000 = 88.000, sent as 90.000.
      const off: Breakdown = { subTotal: SUB_TOTAL, deductions: PUSHED.deductions.slice(1, 3), total: 90_000 };
      const refused = await send(page, `${DRAFTS}/OrderDraftPush`, pushBody(ground.refs.x, PAID_A, { incomeBreakdown: off }));
      expect(refused.status, JSON.stringify(refused.body)).toBe(400);
      expect(refused.body.code).toBe("invalid_argument");
      expect((await draftsByRef(page, [ground.refs.x]))[ground.refs.x]).toEqual([]);
    });

    await test.step("regression: a deduction named with spaces only is refused too, and no draft is made (#495)", async () => {
      const blank: Breakdown = { subTotal: SUB_TOTAL, deductions: [{ name: "   ", code: "PLATFORM_FEES", amount: -8_000 }], total: 92_000 };
      const refused = await send(page, `${DRAFTS}/OrderDraftPush`, pushBody(ground.refs.y, PAID_A, { incomeBreakdown: blank }));
      expect(refused.status, JSON.stringify(refused.body)).toBe(400);
      expect(refused.body.code).toBe("invalid_argument");
      expect((await draftsByRef(page, [ground.refs.y]))[ground.refs.y]).toEqual([]);
    });

    await test.step("regression: a re-push whose breakdown does not add up changes nothing on the draft — not even its other fields (#495)", async () => {
      const off: Breakdown = { ...PUSHED, total: PUSHED.total + 1 };
      const refused = await send(
        page,
        `${DRAFTS}/OrderDraftPush`,
        pushBody(ground.refs.a, PAID_A, { incomeBreakdown: off, customerName: `E2E IB Renamed ${g.suffix}` }),
      );
      expect(refused.status, JSON.stringify(refused.body)).toBe(400);
      expect(refused.body.code).toBe("invalid_argument");
      const kept = await draftOf(page, ground.drafts.a);
      expect(kept.incomeBreakdown).toEqual(PUSHED);
      expect(kept.customerName).toBe(`E2E IB Buyer ${ground.refs.a}`);
    });

    await test.step("regression: a draft pushed without one carries none (#495)", async () => {
      const b = await push(page, ground.refs.b, PAID_B);
      expect(b.created).toBe(true);
      ground.drafts.b = String(b.draft.id);
      expect(b.draft.incomeBreakdown).toBeUndefined();
      expect((await draftOf(page, ground.drafts.b)).incomeBreakdown).toBeUndefined();
    });
  });

  test("selling:owner places draft A from its form while the extension re-pushes it — the order keeps the draft row's breakdown", async ({
    page,
  }) => {
    await signIn(page);

    const placed = await placeFromForm(page, ground.drafts.a, ground.refs.a, async () => {
      // The form is open and filled; the side panel's Perbarui Draf lands now with another breakdown.
      const again = await push(page, ground.refs.a, PAID_A, { incomeBreakdown: REPUSHED });
      expect(again.draft.incomeBreakdown).toEqual(REPUSHED);
    });
    ground.orders.a = String(placed.order.id);

    await test.step("regression: the form places it as the draft's order — the breakdown is not the form's to send (#495)", async () => {
      expect(String(placed.sent.orderDraftId)).toBe(ground.drafts.a);
      expect(placed.sent.incomeBreakdown).toBeUndefined();
    });

    await test.step("regression: the order keeps the breakdown as the draft row stood at Create — the re-pushed one (#495)", async () => {
      expect(placed.order.incomeBreakdown).toEqual(REPUSHED);
      const order = await orderOf(page, ground.orders.a);
      expect(order.incomeBreakdown).toEqual(REPUSHED);
    });

    await test.step("regression: platform_total stays what the buyer paid (#495)", async () => {
      expect((await orderOf(page, ground.orders.a)).platformTotal).toBe(PAID_A);
    });
  });

  test("selling:owner places draft B, pushed without a breakdown — the order carries none", async ({ page }) => {
    await signIn(page);

    const placed = await placeFromForm(page, ground.drafts.b, ground.refs.b);
    ground.orders.b = String(placed.order.id);

    await test.step("regression: no breakdown on the draft, none on the order (#495)", async () => {
      expect(placed.order.incomeBreakdown).toBeUndefined();
      const order = await orderOf(page, ground.orders.b);
      expect(order.incomeBreakdown).toBeUndefined();
      expect(order.platformTotal).toBe(PAID_B);
    });
  });

  test("selling:owner reads the order list — its summary and its Harga jual sort count A's sub_total and B's platform total", async ({
    page,
  }) => {
    await signIn(page);
    // A figure in rupiah — never the start of a bigger one (a further `.ddd`); the margin's percentage follows its amount
    // with no space between them in the card's text ("Rp 179.00088,6%").
    const rp = (n: number) => new RegExp(`Rp\\s?${n.toLocaleString("id-ID").replace(/\./g, "\\.")}(?!\\.\\d{3})`);

    await test.step("regression: OrderStat counts Harga jual — value and mp_value Rp 202.000, the 30-day revenue too (#495)", async () => {
      const stat = (await api(page, `${ORDERS}/OrderStat`, { teamId: g.sellerId, filter: {} })) as {
        preview?: { orders30d?: string; revenue30d?: number };
        byStatus?: { status: string; count: string; value?: number; mpValue?: number; marginUnknown?: string }[];
      };
      const pending = stat.byStatus?.find((row) => row.status === "ORDER_STATUS_PENDING");
      expect(Number(pending?.count ?? 0)).toBe(2);
      expect(pending?.value).toBe(SALES);
      expect(pending?.mpValue).toBe(SALES);
      expect(Number(pending?.marginUnknown ?? 0)).toBe(0);
      expect(Number(stat.preview?.orders30d ?? 0)).toBe(2);
      expect(stat.preview?.revenue30d).toBe(SALES);
    });

    await test.step("regression: the list's summary reads Rp 202.000 for its two orders, and the margin over it (#495)", async () => {
      await page.goto("/orders");
      await expect(page.getByTestId("orders-table")).toBeVisible();
      await page.getByTestId("order-summary-toggle").click();
      await page.getByTestId("orders-tab-pending").click();
      await expect(page.getByTestId("order-summary")).toHaveAttribute("data-pile", "pending");
      await expect(page.getByTestId("order-summary-measure-tx")).toContainText("2");
      await expect(page.getByTestId("order-summary-measure-value")).toContainText(rp(SALES));
      await expect(page.getByTestId("order-summary-measure-atv")).toContainText(rp(SALES / 2));
      // The margin is Harga jual − total beli (the-margin-is-mp-minus-total-beli): read total beli off its own card.
      const spendText = await page.getByTestId("order-summary-measure-spend").innerText();
      const spend = Number(/Rp\s?([\d.]+)/.exec(spendText)?.[1]?.replace(/\./g, "") ?? "NaN");
      expect(spend, spendText).toBeGreaterThanOrEqual(2 * UNIT_COST);
      await expect(page.getByTestId("order-summary-measure-margin")).toContainText(rp(SALES - spend));
    });

    await test.step("regression: sorted by Harga jual, B (Rp 102.000) comes before A (sub_total Rp 100.000) — and back (#495)", async () => {
      const sorted = async (sortType: string) => {
        const res = (await api(page, `${ORDERS}/OrderList`, {
          teamId: g.sellerId,
          filter: { status: "ORDER_STATUS_PENDING" },
          sort: { sortType, order: "ORDER_ROW_SORT_PLATFORM_TOTAL" },
          dataRequest: ["ORDER_LIST_DATA_TYPE_ORDER"],
          page: { page: 1, limit: 20 },
        })) as { ids?: string[]; items?: { order?: { mapData?: Record<string, { incomeBreakdown?: Breakdown }> } }[] };
        return res;
      };
      const desc = await sorted("COMMON_SORT_TYPE_DESC");
      expect((desc.ids ?? []).map(String)).toEqual([ground.orders.b, ground.orders.a]);
      const asc = await sorted("COMMON_SORT_TYPE_ASC");
      expect((asc.ids ?? []).map(String)).toEqual([ground.orders.a, ground.orders.b]);
      // …and the list's row carries the breakdown beside the platform total.
      const rows = Object.assign({}, ...(desc.items ?? []).map((item) => item.order?.mapData ?? {})) as Record<
        string,
        { incomeBreakdown?: Breakdown }
      >;
      expect(rows[ground.orders.a]?.incomeBreakdown).toEqual(REPUSHED);
      expect(rows[ground.orders.b]?.incomeBreakdown).toBeUndefined();
    });
  });

  test("selling:owner reads Analytic and the supplier's Statistik — both sum Harga jual: Rp 202.000", async ({ page }) => {
    await signIn(page);

    await test.step("regression: Analytic's Orders created by shop — mp_total Rp 202.000 over 2 orders (#495)", async () => {
      // The orders' fold is asynchronous: re-read the report until the shop has both.
      await expect(async () => {
        await page.goto(`/analytic?g=shop&m=metrics/orders/created&r=7d&shop=${g.shopId}`);
        await expect(page.getByTestId(`analytic-cell-${g.shopId}-created_count`)).toHaveText("2", { timeout: 3_000 });
      }).toPass({ timeout: 45_000 });
      await expect(page.getByTestId(`analytic-cell-${g.shopId}-mp_total`)).toHaveText(/^Rp\s?202\.000$/);
    });

    await test.step("regression: the supplier's Penjualan — Rp 202.000 for its 2 units (Order Placed carried A's breakdown) (#495)", async () => {
      // Folded from Order Placed by supplier_service — so polled.
      await expect(async () => {
        await page.goto(`/inventories/suppliers/${ground.supplier}`);
        await page.getByTestId("supplier-tab-statistics").click();
        await expect(page.getByTestId("statistics-summary-sales-units")).toHaveText(/^2 units$/, { timeout: 3_000 });
        await expect(page.getByTestId("statistics-summary-sales-value")).toHaveText(/^Rp\s?202\.000$/, { timeout: 3_000 });
      }).toPass({ timeout: 45_000 });
    });
  });

  // ── The screens (#498, live on the owner's accept: order_settlement_decision.md
  //    the-order-deductions-screens-prototype-is-accepted) ──────────────────────────────────────────────────────────
  // No acceptance row names them yet (the hand-off's *Acceptance thens: none*), so these are `regression:` steps too.
  // One rule for the Harga jual (frontend/src/features/orders/orderSale.ts — the server's COALESCE(income_sub_total,
  // platform_total)): an order carrying its breakdown reads the sub_total, with a smaller *Dibayar pembeli* line (en *Paid
  // by buyer*) under it — on the order list's Total MP cell (`order-buyer-paid`, two rows under the margin), the page's
  // tile (`tile-buyer-paid` inside `tile-mp`) and its money line (`money-buyer-paid` under `money-mp`); every margin is
  // taken on the Harga jual. An order without one (B) reads exactly as before, with no such line.
  test("selling:owner reads A and B on the order list and on their pages — A's Harga jual Rp 100.000 with Paid by buyer Rp 105.000 under it, B's as before", async ({
    page,
  }) => {
    await signIn(page);
    // A figure in rupiah — never the start of a bigger one (a further `.ddd`).
    const rp = (n: number) => new RegExp(`Rp\\s?${n.toLocaleString("id-ID").replace(/\./g, "\\.")}(?!\\.\\d{3})`);
    const amountIn = (text: string) => Number(/Rp\s?([\d.]+)/.exec(text)?.[1]?.replace(/\./g, "") ?? "NaN");

    async function listRow(ref: string, orderId: string) {
      await page.goto(`/orders?q=${encodeURIComponent(ref)}`, { timeout: 60_000 });
      const row = page.getByTestId(`order-row-${orderId}`);
      await expect(row).toBeVisible({ timeout: 15_000 });
      return row;
    }
    async function openOrder(orderId: string) {
      await page.goto(`/orders/${orderId}`);
      await expect(page.getByTestId("order-detail-page")).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId("tile-mp")).toBeVisible({ timeout: 15_000 });
    }

    await test.step("regression: the order list's Total MP cell — A reads Rp 100.000, with Paid by buyer / Rp 105.000 under it (#498)", async () => {
      const row = await listRow(ground.refs.a, ground.orders.a);
      await expect(row.getByTestId("order-total-mp")).toHaveText(rp(SUB_TOTAL));
      const paid = row.getByTestId("order-buyer-paid");
      await expect(paid).toContainText("Paid by buyer");
      await expect(paid).toContainText(rp(PAID_A));
    });

    await test.step("regression: the order list's Total MP cell — B reads Rp 102.000 and no Paid by buyer line (#498)", async () => {
      const row = await listRow(ground.refs.b, ground.orders.b);
      await expect(row.getByTestId("order-total-mp")).toHaveText(rp(PAID_B));
      await expect(row.getByTestId("order-buyer-paid")).toHaveCount(0);
    });

    await test.step("regression: A's page — the tile and the money line read Harga jual Rp 100.000, each with Paid by buyer Rp 105.000 (#498)", async () => {
      await openOrder(ground.orders.a);
      await expect(page.getByTestId("tile-mp")).toContainText(rp(SUB_TOTAL));
      await expect(page.getByTestId("tile-buyer-paid")).toHaveText(/^Paid by buyer\s+Rp\s?105\.000$/);
      await expect(page.getByTestId("money-mp")).toContainText(rp(SUB_TOTAL));
      await expect(page.getByTestId("money-buyer-paid")).toContainText("Paid by buyer");
      await expect(page.getByTestId("money-buyer-paid")).toContainText(rp(PAID_A));
    });

    await test.step("regression: A's margin tile is Harga jual − total beli: Rp 100.000 − the system total, never on what the buyer paid (#498)", async () => {
      const spend = amountIn(await page.getByTestId("tile-system").innerText());
      expect(spend, "the order has a cost and a fee").toBeGreaterThanOrEqual(UNIT_COST);
      await expect(page.getByTestId("tile-margin")).toContainText(rp(SUB_TOTAL - spend));
    });

    await test.step("regression: B's page — Harga jual Rp 102.000, what the buyer paid, with no Paid by buyer line (#498)", async () => {
      await openOrder(ground.orders.b);
      await expect(page.getByTestId("tile-mp")).toContainText(rp(PAID_B));
      await expect(page.getByTestId("tile-buyer-paid")).toHaveCount(0);
      await expect(page.getByTestId("money-buyer-paid")).toHaveCount(0);
      const spend = amountIn(await page.getByTestId("tile-system").innerText());
      await expect(page.getByTestId("tile-margin")).toContainText(rp(PAID_B - spend));
    });
  });
});
