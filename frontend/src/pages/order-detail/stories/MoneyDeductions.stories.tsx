import { create } from "@bufbuild/protobuf";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { orderClient, settlementClient } from "../../../api/clients";
import { wireSettlementType } from "../../../features/settlement/adapt";
import { orderBuyerPaid, orderSale } from "../../../features/orders/orderSale";
import { OrderIncomeBreakdownSchema } from "../../../gen/warehouse/selling/v1/order_pb";
import {
  OrderSettlementDetailResponseSchema,
  SourceType as WireSourceType,
} from "../../../gen/warehouse/settlement/v1/settlement_pb";
import i18n from "../../../i18n/config";
import { formatRupiah } from "../../../lib/money";
import { ORDER_C_BUYER_PAID, shortNoBreakdown, withDeductions } from "../../order-settlement/fixtures";
import { netReceived, type OrderSettlement, type SourceType } from "../../order-settlement/model";
import { FULL, ORDER_DETAIL_META, SELLER, WAREHOUSE } from "./kit";
import { testsAt } from "../../../../.storybook/testViewport";

// THE ORDER PAGE'S MONEY WHEN THE ORDER CARRIES THE MARKETPLACE'S BREAKDOWN (#498 —
// harga-jual-is-the-subtotal-when-the-order-has-its-deductions). Harga jual is Shopee's *Subtotal Pesanan*
// (`orderSale`) on the tile, the money panel and its MarginBar; what the buyer paid (`orderBuyerPaid`) is a smaller
// muted *Dibayar pembeli* line under the tile and under the money line; the Settlement section hands it to the ledger,
// whose Harga jual card says it too. An order without a breakdown reads exactly as before. The warehouse's page — no
// seller money at all — draws none of it.
//
// The worked example, Order C: the buyer paid 105.000; the breakdown's subtotal 100.000, its lines Voucher & Subsidi
// +2.000 · Biaya Platform −8.000 · Biaya Layanan −6.000 → total 88.000; total beli 60.000 (two lines, 40.000 + 17.000,
// and the warehouse's fee 3.000); the payout 88.000 — its ledger is the settlement fixtures' `withDeductions`. Order B
// (`shortNoBreakdown`): no breakdown, sold for what the buyer paid, 102.000. Both are order 101 (`FULL`) as this story's
// OWN spies answer it — no shared stub changes, so no other story dir needs a re-run.
//
// Indonesian (`globals.locale`), as the owner reads it: every word is read through `i18n.t`, never a literal.

const t = (key: string, options?: Record<string, unknown>) => i18n.t(key, options) as string;
const norm = (s: string) => s.replace(/\s/g, " ");

const DESKTOP = { locale: "id", ...testsAt("desktop1440") };
const PHONE = { locale: "id", viewport: { value: "phone390" } };

/** Order C's two lines and fee — total beli 60.000, the worked example's. */
const LINES = [
  { quantity: 2, unitCost: 20_000, total: 40_000 },
  { quantity: 1, unitCost: 17_000, total: 17_000 },
];
const FEE = 3_000;
const GOODS = LINES.reduce((sum, l) => sum + l.total, 0);
const TOTAL_BELI = GOODS + FEE;

/** Order C's breakdown, in Shopee's order and sign — 100.000 + 2.000 − 8.000 − 6.000 = 88.000. */
const BREAKDOWN = create(OrderIncomeBreakdownSchema, {
  subTotal: withDeductions.initialTotal,
  deductions: [
    { name: "Voucher & Subsidi", code: "VOUCHER", amount: 2_000 },
    { name: "Biaya Platform", code: "COMMISSION_FEE", amount: -8_000 },
    { name: "Biaya Layanan", code: "SERVICE_FEE", amount: -6_000 },
  ],
  total: 88_000,
});

type Kind = "C" | "B";

/** What the buyer paid per kind: C 105.000 (its Harga jual the subtotal 100.000), B 102.000 (its Harga jual). */
const PAID: Record<Kind, number> = { C: ORDER_C_BUYER_PAID, B: shortNoBreakdown.initialTotal };
const LEDGER: Record<Kind, OrderSettlement> = { C: withDeductions, B: shortNoBreakdown };

const WIRE_SOURCE: Record<SourceType, WireSourceType> = {
  importer: WireSourceType.IMPORTER,
  extension: WireSourceType.EXTENSION,
  manual: WireSourceType.MANUAL,
  order: WireSourceType.ORDER,
  order_create_deduction: WireSourceType.ORDER_CREATE_DEDUCTION,
};

/** A settlement fixture as OrderSettlementDetail answers it for `orderId` — the stub's own mapping, with every source. */
function ledgerOnTheWire(s: OrderSettlement, orderId: bigint) {
  const wireId = new Map(s.entries.map((e, i) => [e.id, BigInt(i + 1)]));

  return create(OrderSettlementDetailResponseSchema, {
    settlement: {
      orderId,
      initialTotal: s.initialTotal,
      deductionTotal: s.deductionTotal,
      lastBalance: s.lastBalance,
      teamId: SELLER.id,
      shopId: FULL.shopId,
    },
    entries: s.entries.map((e, i) => ({
      id: BigInt(i + 1),
      uniqueId: e.uniqueId,
      orderId,
      shopId: FULL.shopId,
      teamId: SELLER.id,
      actorId: 1n,
      sourceType: WIRE_SOURCE[e.sourceType],
      settlementType: wireSettlementType[e.settlementType],
      change: e.change,
      orderBalance: e.balance,
      occurredOn: e.occurredOn,
      postedOn: e.postedOn,
      reversesId: e.reversesId === undefined ? 0n : (wireId.get(e.reversesId) ?? 0n),
      note: e.note ?? "",
      actorName: e.actorName,
    })),
  });
}

/**
 * Order 101 as Order C (with its breakdown) or Order B (without): OrderDetail answers its lines, fee, what the buyer
 * paid and — for C only — the breakdown; OrderSettlementDetail answers its ledger. Every other order is the stub's.
 */
function feedOrder(kind: Kind) {
  return () => {
    const realDetail = orderClient.orderDetail;
    const detail = spyOn(orderClient, "orderDetail").mockImplementation(async (req, options) => {
      const res = await realDetail(req, options);
      if (req.orderId !== FULL.id || !res.order) return res;

      res.order = {
        ...res.order,
        orderExternalRefId: LEDGER[kind].orderRef,
        platformTotal: PAID[kind],
        incomeBreakdown: kind === "C" ? BREAKDOWN : undefined,
        goodsCost: GOODS,
        totalCost: TOTAL_BELI,
        warehouseFee: FEE,
        items: res.order.items.slice(0, LINES.length).map((item, i) => ({
          ...item,
          quantity: LINES[i]!.quantity,
          unitCost: LINES[i]!.unitCost,
          unitCostWithMarkup: LINES[i]!.unitCost,
          total: LINES[i]!.total,
        })),
      };

      return res;
    });

    const realLedger = settlementClient.orderSettlementDetail;
    const ledger = spyOn(settlementClient, "orderSettlementDetail").mockImplementation(async (req, options) =>
      req.orderId === FULL.id ? ledgerOnTheWire(LEDGER[kind], FULL.id) : realLedger(req, options),
    );

    return () => {
      detail.mockRestore();
      ledger.mockRestore();
    };
  };
}

const meta = {
  title: "Pages/Selling/Orders/Detail/Money Deductions",
  ...ORDER_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

type Canvas = ReturnType<typeof within>;

/** The tile, the money panel and the bar all read the Harga jual; the margin is it less total beli. */
async function moneyReadsTheSale(canvas: Canvas, sale: number) {
  const margin = sale - TOTAL_BELI;

  await waitFor(() => expect(canvas.getByTestId("tile-mp")).toHaveTextContent(norm(formatRupiah(sale))), {
    timeout: 5000,
  });
  await expect(canvas.getByTestId("tile-system")).toHaveTextContent(norm(formatRupiah(TOTAL_BELI)));
  await expect(canvas.getByTestId("tile-margin")).toHaveTextContent(norm(formatRupiah(margin)));

  await expect(canvas.getByTestId("money-system")).toHaveTextContent(norm(formatRupiah(TOTAL_BELI)));
  await expect(canvas.getByTestId("money-mp")).toHaveTextContent(t("orderDetail.money.platformTotal"));
  await expect(canvas.getByTestId("money-mp")).toHaveTextContent(norm(formatRupiah(sale)));
  await expect(canvas.getByTestId("money-margin")).toHaveTextContent(norm(formatRupiah(margin)));
  // The bar is as wide as the sale: its margin share is margin ÷ sale.
  const share = `${(Math.trunc((margin * 1000) / sale) / 10).toLocaleString("id-ID", { maximumFractionDigits: 1 })}%`;
  await expect(canvas.getByTestId("margin-bar")).toHaveTextContent(`${t("orderDetail.money.margin")} ${share}`);
}

/** No *Dibayar pembeli* anywhere — tile, money panel, ledger card. */
async function noBuyerPaidLine(canvas: Canvas) {
  await expect(canvas.queryByTestId("tile-buyer-paid")).toBeNull();
  await expect(canvas.queryByTestId("money-buyer-paid")).toBeNull();
  await expect(canvas.queryByTestId("sold-buyer-paid")).toBeNull();
}

// ── Order C — the breakdown ─────────────────────────────────────────────────────────────────────────────────────────

/**
 * ORDER C ON ITS PAGE — Harga jual 100.000 on the tile and the money line, *Dibayar pembeli Rp 105.000* under each;
 * total sistem 60.000, margin 40.000 · 40%; the Settlement section's ledger with its three Potongan rows and the Harga
 * jual card's *Dibayar pembeli* line — the host's `buyerPaid` reaching the panel.
 */
export const OrderCOnItsPage: Story = {
  name: "Order C · Harga jual is the subtotal, Dibayar pembeli under it",
  globals: DESKTOP,
  beforeEach: feedOrder("C"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const sale = withDeductions.initialTotal;

    // The two pure functions agree with the made-up order: sale 100.000, the buyer 105.000.
    await expect(orderSale({ platformTotal: ORDER_C_BUYER_PAID, incomeBreakdown: BREAKDOWN })).toBe(sale);
    await expect(orderBuyerPaid({ platformTotal: ORDER_C_BUYER_PAID, incomeBreakdown: BREAKDOWN })).toBe(ORDER_C_BUYER_PAID);
    // …and the breakdown adds up to Shopee's total, which is what the payout brought.
    await expect(BREAKDOWN.subTotal + BREAKDOWN.deductions.reduce((sum, d) => sum + d.amount, 0)).toBe(BREAKDOWN.total);

    await moneyReadsTheSale(canvas, sale);

    const line = t("orders.buyerPaidLine", { amount: formatRupiah(ORDER_C_BUYER_PAID) });
    await expect(canvas.getByTestId("tile-buyer-paid")).toHaveTextContent(norm(line));
    await expect(within(canvas.getByTestId("tile-mp")).getByTestId("tile-buyer-paid")).toBeInTheDocument();

    const moneyLine = canvas.getByTestId("money-buyer-paid");
    await expect(moneyLine).toHaveTextContent(t("orders.buyerPaid"));
    await expect(moneyLine).toHaveTextContent(norm(formatRupiah(ORDER_C_BUYER_PAID)));
    // Right UNDER the money-mp line, and smaller than it.
    const mp = canvas.getByTestId("money-mp");
    await expect(moneyLine.getBoundingClientRect().top).toBeGreaterThanOrEqual(mp.getBoundingClientRect().bottom);
    await expect(parseFloat(getComputedStyle(moneyLine).fontSize)).toBeLessThan(parseFloat(getComputedStyle(mp).fontSize));

    // The ledger in its seat: Harga jual 100.000 with the buyer's line, Diterima 88.000 — the host handed it in.
    const section = canvas.getByTestId("section-settlement");
    await waitFor(() => expect(within(section).getByTestId("sold-buyer-paid")).toBeInTheDocument(), { timeout: 5000 });
    await expect(within(section).getByTestId("sold-value")).toHaveTextContent(norm(formatRupiah(sale)));
    await expect(within(section).getByTestId("sold-buyer-paid")).toHaveTextContent(
      norm(t("orderSettlement.stat.buyerPaidLine", { amount: formatRupiah(ORDER_C_BUYER_PAID) })),
    );
    // WHOLE in the section's narrow card — the 1440 picture once cut it to *Dibayar pembeli…*: no box around it is
    // shorter than the line, and it stays inside its card.
    const soldLine = within(section).getByTestId("sold-buyer-paid");
    await expect(soldLine.parentElement!.getBoundingClientRect().height).toBeGreaterThanOrEqual(
      soldLine.getBoundingClientRect().height,
    );
    await expect(soldLine.getBoundingClientRect().right).toBeLessThanOrEqual(
      within(section).getByTestId("sold").getBoundingClientRect().right,
    );
    await expect(within(section).getByTestId("received-value")).toHaveTextContent(
      norm(formatRupiah(netReceived(withDeductions))),
    );
    await expect(within(section).getAllByTestId("source-badge-order_create_deduction")).toHaveLength(3);
  },
};

/** The same page at 390: the tiles first, then the money panel, then the ledger as blocks — every line still there. */
export const OrderCOnAPhone: Story = {
  name: "Phone · Order C — the page's money",
  globals: PHONE,
  beforeEach: feedOrder("C"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await moneyReadsTheSale(canvas, withDeductions.initialTotal);
    await expect(canvas.getByTestId("tile-buyer-paid")).toHaveTextContent(
      norm(t("orders.buyerPaidLine", { amount: formatRupiah(ORDER_C_BUYER_PAID) })),
    );
    await expect(canvas.getByTestId("money-buyer-paid")).toHaveTextContent(norm(formatRupiah(ORDER_C_BUYER_PAID)));

    // The tile's line stays inside its tile at 390.
    const tile = canvas.getByTestId("tile-mp");
    await expect(canvas.getByTestId("tile-buyer-paid").getBoundingClientRect().right).toBeLessThanOrEqual(
      tile.getBoundingClientRect().right,
    );

    const section = canvas.getByTestId("section-settlement");
    await waitFor(() => expect(within(section).getByTestId("sold-buyer-paid")).toBeInTheDocument(), { timeout: 5000 });
  },
};

// ── Order B — no breakdown: today's page ────────────────────────────────────────────────────────────────────────────

/**
 * ORDER B — NO BREAKDOWN, TODAY'S LOOK: Harga jual is what the buyer paid, 102.000, on the tile, the money line and the
 * ledger's card (*dari marketplace*); margin 42.000; no *Dibayar pembeli* line anywhere.
 */
export const OrderBWithoutBreakdown: Story = {
  name: "Order B · no breakdown — today's page",
  globals: DESKTOP,
  beforeEach: feedOrder("B"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const sale = shortNoBreakdown.initialTotal;

    await expect(orderSale({ platformTotal: sale })).toBe(sale);
    await expect(orderBuyerPaid({ platformTotal: sale })).toBeUndefined();

    await moneyReadsTheSale(canvas, sale);

    const section = canvas.getByTestId("section-settlement");
    await waitFor(() => expect(within(section).getByTestId("sold-value")).toHaveTextContent(norm(formatRupiah(sale))), {
      timeout: 5000,
    });
    await expect(within(section).getByTestId("sold")).toHaveTextContent(t("orderSettlement.stat.soldDetailLine"));
    await noBuyerPaidLine(canvas);
  },
};

// ── The warehouse — no seller money ─────────────────────────────────────────────────────────────────────────────────

/**
 * THE WAREHOUSE'S PAGE DRAWS NO *DIBAYAR PEMBELI* (a-warehouse-sees-no-seller-money). The server leaves the breakdown
 * and `platform_total` unset for a warehouse reader (order_seller_money.go, pinned by order_seller_money_test.go); this
 * story's spy answers the warehouse Order C WITH them — the worst case — and still nothing of it is drawn: no tile, no
 * money panel, no Settlement section, no buyer's figure.
 */
export const WarehouseDrawsNoBuyerPaid: Story = {
  name: "Warehouse · Order C — no Dibayar pembeli, no seller money",
  globals: DESKTOP,
  beforeEach: () => {
    asTeam(WAREHOUSE.id)();
    return feedOrder("C")();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("order-detail-fee")).toBeInTheDocument(), { timeout: 5000 });
    await expect(canvas.getByTestId("order-detail-fee")).toHaveTextContent(norm(formatRupiah(FEE)));

    await noBuyerPaidLine(canvas);
    await expect(canvas.queryByTestId("summary-tiles")).toBeNull();
    await expect(canvas.queryByTestId("order-money-breakdown")).toBeNull();
    await expect(canvas.queryByTestId("section-settlement")).toBeNull();
    await expect(canvas.queryByTestId("order-detail-marketplace-total")).toBeNull();
    await expect(canvasElement).not.toHaveTextContent(t("orders.buyerPaid"));
    await expect(norm(canvasElement.textContent ?? "")).not.toContain(norm(formatRupiah(ORDER_C_BUYER_PAID)));
    await expect(norm(canvasElement.textContent ?? "")).not.toContain(norm(formatRupiah(withDeductions.initialTotal)));
  },
};
