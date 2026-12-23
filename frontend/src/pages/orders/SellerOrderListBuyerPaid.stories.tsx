import { create } from "@bufbuild/protobuf";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../.storybook/pageStory";
import { orders, teams } from "../../../.storybook/fixtures";
import { orderClient } from "../../api/clients";
import { formatMarginPct, orderMargin, orderMarginPct } from "../../features/orders/margin";
import { orderBuyerPaid, orderSale } from "../../features/orders/orderSale";
import { OrderIncomeBreakdownSchema } from "../../gen/warehouse/selling/v1/order_pb";
import i18n from "../../i18n/config";
import { formatRupiah } from "../../lib/money";
import { OrdersPage } from "./index";
import { testsAt } from "../../../.storybook/testViewport";

// THE ORDER LIST'S PRICE WHEN AN ORDER CARRIES THE MARKETPLACE'S BREAKDOWN (#498 —
// harga-jual-is-the-subtotal-when-the-order-has-its-deductions). The Total MP · Margin cell reads the order's Harga jual,
// `orderSale` — Shopee's *Subtotal Pesanan* for such an order — and the margin under it is measured against it
// (the-margin-is-mp-minus-total-beli); under the margin, a smaller muted line says what the buyer paid,
// *Dibayar pembeli* (`orderBuyerPaid`). An order without a breakdown draws exactly today's two lines.
//
// One order of each kind on Toko Melati's list, fed through THIS story's own OrderList spy — no shared stub changes:
//   101 → Order C: the buyer paid 105.000; the breakdown's subtotal 100.000 (Voucher & Subsidi +2.000 · Biaya Platform
//         −8.000 · Biaya Layanan −6.000 → 88.000); total beli 60.000 (goods 57.000 + the fee 3.000)
//   102 → Order B: no breakdown, the buyer paid 102.000; total beli 60.000
// Every other row is the fixture's, untouched — today's cell.
//
// ⚠ A phone has no block of its own for an order: the same table scrolls sideways (SellerOrders.tsx), so the phone
// story scrolls the money column into view for the picture.
//
// Indonesian (`globals.locale`), as the owner reads it: every word is read through `i18n.t`, never a literal.

const t = (key: string, options?: Record<string, unknown>) => i18n.t(key, options) as string;
const norm = (s: string) => s.replace(/\s/g, " ");

const TEAM = teams[1]!; // Toko Melati (12)
const DESKTOP = { locale: "id", ...testsAt("desktop1440") };
const PHONE = { locale: "id", viewport: { value: "phone390" } };

const GOODS = 57_000;
const FEE = 3_000;
const TOTAL_BELI = GOODS + FEE;

const BREAKDOWN = create(OrderIncomeBreakdownSchema, {
  subTotal: 100_000,
  deductions: [
    { name: "Voucher & Subsidi", code: "VOUCHER", amount: 2_000 },
    { name: "Biaya Platform", code: "COMMISSION_FEE", amount: -8_000 },
    { name: "Biaya Layanan", code: "SERVICE_FEE", amount: -6_000 },
  ],
  total: 88_000,
});

/** The two orders this story feeds, as their rows will carry them. */
const KINDS = [
  { id: 101n, ref: "251221DEDUC", platformTotal: 105_000, incomeBreakdown: BREAKDOWN },
  { id: 102n, ref: "251221NOBRK", platformTotal: 102_000, incomeBreakdown: undefined },
] as const;
const [ORDER_C, ORDER_B] = KINDS;
const REST = orders.filter((o) => o.teamId === TEAM.id && !KINDS.some((k) => k.id === o.id));

/** OrderList answers 101 as Order C and 102 as Order B; every other row as the stub has it. */
function feedTheList() {
  const real = orderClient.orderList;
  const spy = spyOn(orderClient, "orderList").mockImplementation(async (req, options) => {
    const res = await real(req, options);
    for (const it of res.items) {
      if (it.d.case !== "order") continue;
      const rows = it.d.value.mapData;
      for (const k of KINDS) {
        const row = rows[k.id.toString()];
        if (!row) continue;
        rows[k.id.toString()] = {
          ...row,
          orderExternalRefId: k.ref,
          platformTotal: k.platformTotal,
          incomeBreakdown: k.incomeBreakdown,
          goodsCost: GOODS,
          totalCost: TOTAL_BELI,
          warehouseFee: FEE,
        };
      }
    }

    return res;
  });

  return () => spy.mockRestore();
}

const Routed = routedPage(
  [
    { path: "/orders", element: <OrdersPage /> },
    marker("/orders/:orderId", "at-order-detail"),
  ],
  "/orders",
);

const meta = {
  title: "Pages/Selling/Orders/List/Buyer Paid",
  component: OrdersPage,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen" },
  beforeEach: () => {
    asTeam(TEAM.id)();
    return feedTheList();
  },
  render: () => <Routed />,
} satisfies Meta<typeof OrdersPage>;

export default meta;
type Story = StoryObj<typeof meta>;

type Canvas = ReturnType<typeof within>;

/** One row's Total MP · Margin cell: the Harga jual, the margin under it, and the buyer's line only with a breakdown. */
async function cellReads(canvas: Canvas, k: (typeof KINDS)[number]) {
  const row = within(await canvas.findByTestId(`order-row-${k.id}`, {}, { timeout: 5000 }));
  const sale = orderSale(k);
  const buyerPaid = orderBuyerPaid(k);

  await waitFor(() => expect(row.getByTestId("order-total-mp")).toHaveTextContent(norm(formatRupiah(sale))), {
    timeout: 5000,
  });
  await expect(row.getByTestId("order-spend")).toHaveTextContent(norm(formatRupiah(TOTAL_BELI)));

  // margin = Harga jual − total beli, as a share of the Harga jual — the made-up figures add up through margin.ts.
  const margin = orderMargin(sale, TOTAL_BELI)!;
  await expect(margin).toBe(sale - TOTAL_BELI);
  await expect(row.getByTestId("order-margin")).toHaveTextContent(
    norm(`${formatRupiah(margin)} · ${formatMarginPct(orderMarginPct(sale, TOTAL_BELI))}`),
  );

  if (buyerPaid === undefined) {
    await expect(row.queryByTestId("order-buyer-paid")).toBeNull();
    return;
  }

  const line = row.getByTestId("order-buyer-paid");
  // Two rows, each whole: *Dibayar pembeli*, then the amount under it.
  const [label, amount] = Array.from(line.children) as HTMLElement[];
  await expect(label).toHaveTextContent(t("orders.buyerPaid"));
  await expect(amount).toHaveTextContent(norm(formatRupiah(buyerPaid)));
  await expect(amount!.getBoundingClientRect().top).toBeGreaterThanOrEqual(label!.getBoundingClientRect().bottom);
  // Never clamped to *Dibayar pembeli Rp…* (one row once cut the amount at 1181, a wrapping row cut it on a phone):
  // nothing overflows its box.
  await expect(line.scrollWidth).toBeLessThanOrEqual(line.clientWidth);
  await expect(line.scrollHeight).toBeLessThanOrEqual(line.clientHeight);
  // UNDER the margin line, in the margin line's own quiet style.
  const marginLine = row.getByTestId("order-margin");
  await expect(line.getBoundingClientRect().top).toBeGreaterThanOrEqual(marginLine.getBoundingClientRect().bottom);
  await expect(getComputedStyle(line).fontSize).toBe(getComputedStyle(marginLine).fontSize);
  await expect(getComputedStyle(line).color).toBe(getComputedStyle(marginLine).color);
}

async function everyKindReads(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  // Order C: Harga jual 100.000 (not the 105.000 the buyer paid), margin 40.000 · 40%, Dibayar pembeli Rp 105.000.
  await expect(orderSale(ORDER_C)).toBe(BREAKDOWN.subTotal);
  await expect(BREAKDOWN.subTotal + BREAKDOWN.deductions.reduce((sum, d) => sum + d.amount, 0)).toBe(BREAKDOWN.total);
  await cellReads(canvas, ORDER_C);
  // Order B: Harga jual 102.000 — what the buyer paid — margin 42.000, no second figure.
  await cellReads(canvas, ORDER_B);

  // Every other row: today's cell — its own platform_total, and never a buyer's line.
  for (const o of REST) {
    const row = canvas.queryByTestId(`order-row-${o.id}`);
    if (!row) continue;
    await expect(within(row).queryByTestId("order-buyer-paid")).toBeNull();
    if (o.platformTotal) {
      await expect(within(row).getByTestId("order-total-mp")).toHaveTextContent(norm(formatRupiah(o.platformTotal)));
    }
  }

  return canvas;
}

/** THE SELLER'S LIST — one order with its breakdown (C), one without (B), the rest as they are. */
export const OneOrderOfEachKind: Story = {
  name: "Order C with its breakdown, Order B without",
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    await everyKindReads(canvasElement);
  },
};

/** The same list at 390: the table scrolls sideways, so the play ends with it scrolled to its end — the money in view. */
export const OneOrderOfEachKindOnAPhone: Story = {
  name: "Phone · Order C with its breakdown, Order B without",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await everyKindReads(canvasElement);

    // The table's own sideways scroll area (the page itself never scrolls sideways), scrolled to its end.
    let area: HTMLElement | null = within(canvas.getByTestId(`order-row-${ORDER_C.id}`)).getByTestId("order-buyer-paid");
    while (area && getComputedStyle(area).overflowX !== "auto") {
      area = area.parentElement;
    }
    await expect(area).not.toBeNull();
    area!.scrollLeft = area!.scrollWidth;
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
