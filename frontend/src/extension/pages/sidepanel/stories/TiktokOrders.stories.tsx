import { createRouterTransport } from "@connectrpc/connect";
import type { Transport } from "@connectrpc/connect";
import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import i18n from "../../../../i18n/config";
import { OrderStatus } from "../../../../gen/warehouse/selling/v1/order_pb";
import { formatRupiah } from "../../../../lib/money";
import { TIKTOK_SELLER_HOST } from "../../../marketplace";
import type { BackgroundTabs } from "../../../platform";
import { servedRoutes } from "../../../services/routes";
import { ServiceWorkerTransportProvider } from "../../../services/serviceWorkerTransport";
import { TIKTOK_SELLER_TABS } from "../../../services/tiktokOrder";
import { readTiktokOrdersPage } from "../../../tiktok/orderReader";
import type { TiktokMainOrder, TiktokOrdersPageAnswer, TiktokOrdersRun } from "../../../tiktok/orderReader";
import { tiktokMainOrder, tiktokShippedOrder } from "../../../tiktok/sampleOrders";
import { readTiktokShopPage } from "../../../tiktok/shopReader";
import { answeringShopUsername, extensionSession, inPanelFrame, withAuth } from "../../storyKit";
import { SidePanelForTab } from "../index";
import { AT, holding, system } from "./systemMarks";

// TIKTOK SHOP'S ORDERS IN THE PANEL (the-panel-also-reads-tiktok-shop, step 2 — #308): on a TikTok Shop Seller Center
// tab, Pesanan shows the order LIST page's tab of orders and an order page's order on the panel's own screens — each
// with its MARK in our system (the-panel-marks-what-is-already-in-our-system: matched on the order number, TikTok's
// `main_order_id`). The live entry's panel (`SidePanelForTab`) over the SAME routes the service worker serves: the
// orders reader's answer is the story's fake Seller Center page (tiktok/sampleOrders.ts — the probes' shapes, the buyer
// masked as on every real order), read through the real mapping; the marks' two reads are the story-side fake of our
// system (./systemMarks.ts). Step 2 leaves out Kirim (step 3) and Sinkronkan status (step 4): neither shows. MADE-UP
// orders, numbers and shops only. 400px (one at 360), English and Indonesian.

const HOST = `https://${TIKTOK_SELLER_HOST}`;
const LIST_URL = `${HOST}/order?selected_sort=6&tab=all`;
const id = (n: number) => `50000000000000010${n}`;
const orderUrl = (n: number) => `${HOST}/order/detail?order_no=${id(n)}&shop_region=ID`;

/** The tab's orders: 1 to ship, 2 shipped (two lines), 3 completed, 4 unpaid (no courier yet). */
const ORDERS: TiktokMainOrder[] = [
  tiktokMainOrder(id(1), 101, { delivery_module: [{ fulfill_unit_id: "1", tracking_no: undefined, shipment_provider_info: { name: "J&T Express" } }] }),
  tiktokShippedOrder(id(2)),
  tiktokMainOrder(id(3), 103, { delivery_module: [{ fulfill_unit_id: "3", tracking_no: "JX0000000003", shipment_provider_info: { name: "SPX Express" } }] }),
  tiktokMainOrder(id(4), 100),
];

/** Our system: order 1 placed (Diproses), order 2 a draft, order 3 our order Dikirim — which Shopee's Sinkronkan status
 *  rule would offer to move (TikTok says Selesai), and which step 2 must NOT offer. Order 4: nothing. */
const ourSystem = holding(
  [
    { ref: id(1), id: 7101n, status: OrderStatus.PROCESSED, at: AT },
    { ref: id(3), id: 7103n, status: OrderStatus.SHIPPED, at: AT },
  ],
  [{ ref: id(2), id: 8102n, at: AT, shopId: 21n }],
);

/** The story's service worker: its transport, the reader's runs (what it was asked), and how it answers. */
const scene = {
  transport: undefined as Transport | undefined,
  runs: [] as TiktokOrdersRun["ask"][],
  orders: ORDERS,
  /** Answers the list (by default: the orders); a story may refuse it, once or always. */
  list: undefined as ((n: number) => TiktokOrdersPageAnswer | undefined) | undefined,
  /** Answers an order (by default: the one asked, from `orders`). */
  order: undefined as ((orderId: string) => TiktokOrdersPageAnswer) | undefined,
};

function ordersAnswer(run: TiktokOrdersRun): TiktokOrdersPageAnswer {
  scene.runs.push(run.ask);

  if ("order" in run.ask) {
    const orderId = run.ask.order;

    return scene.order?.(orderId) ?? { signedIn: true, found: true, orders: scene.orders.filter((o) => o.main_order_id === orderId), total: undefined };
  }

  const lists = scene.runs.filter((ask) => "list" in ask).length;

  return scene.list?.(lists) ?? { signedIn: true, found: true, orders: scene.orders, total: scene.orders.length };
}

function serviceWorker(): void {
  scene.runs = [];
  scene.orders = ORDERS;
  scene.list = undefined;
  scene.order = undefined;

  const tabs: BackgroundTabs = {
    open: async () => {
      throw new Error("a Seller Center tab is open — nothing is opened");
    },
    // The TikTok Seller Center tab the panel follows is open (tab 7): every TikTok read reads there.
    find: async (url) => (url === TIKTOK_SELLER_TABS ? 7 : undefined),
    loaded: async () => undefined,
    run: async <A, T>(_tabId: number, reader: (arg: A) => T | Promise<T>, arg: A) =>
      (reader === (readTiktokShopPage as unknown)
        ? { signedIn: true, openSellerId: "7000000000000000001", shops: [{ seller_id: "7000000000000000001", shop_name: "Toko Contoh TikTok", shop_code: "IDLCABC1DEF23" }] }
        : reader === (readTiktokOrdersPage as unknown)
          ? ordersAnswer(arg as TiktokOrdersRun)
          : undefined) as T,
    close: async () => {},
  };

  scene.transport = answeringShopUsername(createRouterTransport(servedRoutes(tabs)));
}

const withServiceWorker: Decorator = (Story) => (
  <ServiceWorkerTransportProvider transport={scene.transport!}>
    <Story />
  </ServiceWorkerTransportProvider>
);

let warned: unknown[][] = [];

const meta = {
  title: "Extension/Side Panel/TikTok Orders",
  component: SidePanelForTab,
  decorators: [inPanelFrame, withAuth, withServiceWorker],
  args: { url: LIST_URL },
  beforeEach: () => {
    extensionSession(true);
    serviceWorker();
    const restoreSystem = ourSystem();
    warned = [];
    const warn = spyOn(console, "warn").mockImplementation((...args: unknown[]) => {
      warned.push(args);
    });

    return () => {
      warn.mockRestore();
      restoreSystem();
    };
  },
} satisfies Meta<typeof SidePanelForTab>;

export default meta;
type Story = StoryObj<typeof meta>;

type Lng = "en" | "id";
type Canvas = ReturnType<typeof within>;

const mark = (canvas: Canvas, n: number) => canvas.getByTestId(`swx-mark-${id(n)}`);
const listReads = () => scene.runs.filter((ask) => "list" in ask).length;
const orderReads = () => scene.runs.filter((ask) => "order" in ask).length;

// ── The list ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** The four rows: TikTok's words and numbers, the masked buyer said missing, each with its mark — and nothing of
 *  Sinkronkan status. */
async function listed(canvasElement: HTMLElement, lng: Lng) {
  const canvas = within(canvasElement);
  const tr = (key: string, options?: Record<string, unknown>) => i18n.t(key, { lng, ...options });

  await waitFor(() => expect(mark(canvas, 1)).toBeVisible(), { timeout: 5000 });
  const list = canvas.getByTestId("swx-order-list");
  await expect(list).toHaveAttribute("data-marketplace", "tiktok");
  await expect(list).toHaveAttribute("data-tab", "all");
  await expect(canvas.getByTestId("swx-order-list-tab")).toHaveTextContent(tr("swx:panel.tiktok.list.tab.all"));
  await expect(canvas.getByTestId("swx-order-list-count")).toHaveTextContent(tr("swx:panel.list.count", { n: 4 }));

  // Each row: TikTok's number, its status words, the buyer (masked → missing), the first item, the total, the courier.
  for (const [n, words] of [[1, "Perlu dikirim"], [2, "Dikirim"], [3, "Selesai"], [4, "Belum Dibayar"]] as const) {
    await expect(canvas.getByTestId(`swx-order-list-number-${id(n)}`)).toHaveTextContent(id(n));
    await expect(canvas.getByTestId(`swx-order-list-status-${id(n)}`)).toHaveTextContent(words);
    await expect(canvas.getByTestId(`swx-order-list-buyer-${id(n)}`)).toHaveTextContent(tr("swx:panel.order.missing"));
  }
  await expect(canvas.getByTestId(`swx-order-list-item-${id(1)}`)).toHaveTextContent("Kaos Polos Katun Combed 30s ×2");
  await expect(canvas.getByTestId(`swx-order-list-more-${id(2)}`)).toHaveTextContent(tr("swx:panel.list.more", { n: 1 }));
  await expect(canvas.getByTestId(`swx-order-list-total-${id(2)}`)).toHaveTextContent(formatRupiah(134000));
  await expect(canvas.getByTestId(`swx-order-list-courier-${id(3)}`)).toHaveTextContent("SPX Express");
  await expect(canvas.getByTestId(`swx-order-list-courier-${id(4)}`)).toHaveTextContent(tr("swx:panel.order.missing"));

  // The marks: 1 our order (Diproses), 2 a draft, 3 our order (Dikirim), 4 nothing.
  await expect(mark(canvas, 1)).toHaveAttribute("data-state", "order");
  await expect(mark(canvas, 1)).toHaveAttribute("data-status", "processed");
  await expect(mark(canvas, 2)).toHaveAttribute("data-state", "draft");
  await expect(mark(canvas, 2)).toHaveTextContent(tr("swx:panel.mark.draft"));
  await expect(mark(canvas, 3)).toHaveAttribute("data-status", "shipped");
  await expect(canvas.queryByTestId(`swx-mark-${id(4)}`)).toBeNull();
  await expect(within(mark(canvas, 1)).getByTestId(`swx-mark-icon-${id(1)}`)).toBeVisible();

  // ONE read each, for the panel's team, the rows' numbers SORTED, the draft read with NO shop — as on Shopee.
  const numbers = [1, 2, 3, 4].map(id);
  await expect(system.orderAsks).toEqual([{ teamId: 12n, refs: numbers }]);
  await expect(system.draftAsks).toEqual([{ teamId: 12n, shopId: 0n, refs: numbers }]);

  // No Sinkronkan status on a TikTok list (step 4) — even on row 3, where TikTok's Selesai is ahead of our Dikirim.
  await expect(canvas.queryByTestId("swx-ship-bar")).toBeNull();
  for (const n of [1, 2, 3, 4]) {
    await expect(canvas.queryByTestId(`swx-ship-pick-${id(n)}`)).toBeNull();
    await expect(canvas.queryByTestId(`swx-sync-target-${id(n)}`)).toBeNull();
  }

  // The list read once, as the page asks it: all, no condition, its sort, its 20.
  await expect(scene.runs).toEqual([{ list: { conditions: {}, sort: "6", count: 20 } }]);

  return canvas;
}

export const List: Story = {
  name: "The list — TikTok's orders, each with its mark",
  play: async ({ canvasElement }) => {
    await listed(canvasElement, "en");
  },
};

export const ListId: Story = {
  name: "The list (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, "id");

    await expect(canvas.getByTestId("swx-order-list-tab")).toHaveTextContent("Semua");
    await expect(canvas.getByTestId("swx-order-list-count")).toHaveTextContent("4 di tab ini");
  },
};

// ── An order from the list ───────────────────────────────────────────────────────────────────────────────────────

/** The card of order 2 (shipped, a draft): TikTok's, its mark, its tracking, the masked buyer said missing — no Kirim,
 *  no channel picker. */
async function shippedCard(canvas: Canvas, lng: Lng) {
  const tr = (key: string, options?: Record<string, unknown>) => i18n.t(key, { lng, ...options });

  await waitFor(() => expect(canvas.getByTestId("swx-order-card")).toBeVisible(), { timeout: 5000 });
  const card = canvas.getByTestId("swx-order-card");
  await expect(card).toHaveAttribute("data-marketplace", "tiktok");
  await expect(card).toHaveTextContent(tr("swx:panel.tiktok.order.title"));
  await expect(canvas.getByTestId("swx-order-number")).toHaveTextContent(id(2));
  await waitFor(() => expect(within(card).getByTestId(`swx-mark-${id(2)}`)).toHaveAttribute("data-state", "draft"), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-order-courier")).toHaveTextContent(tr("swx:panel.tiktok.order.courier"));
  await expect(canvas.getByTestId("swx-order-courier")).toHaveTextContent("J&T Express");
  await expect(canvas.getByTestId("swx-tracking-0-number")).toHaveTextContent("JX0000000001");
  await expect(canvas.getByTestId("swx-tracking-0-latest")).toHaveTextContent("Paket sedang diantar ke alamat penerima.");
  await expect(canvas.getByTestId("swx-order-total")).toHaveTextContent(formatRupiah(134000));
  // TikTok masks the buyer on every order: said missing — the plain region levels shown, the street said missing.
  for (const field of ["username", "customer", "phone"]) {
    await expect(canvas.getByTestId(`swx-missing-${field}`)).toHaveTextContent(tr("swx:panel.order.missing"));
  }
  await expect(canvas.getByTestId("swx-missing-address-line")).toHaveTextContent(tr("swx:panel.order.streetMissing"));
  await expect(canvas.getByTestId("swx-order-address")).toHaveTextContent("Kab. Contoh");
  await expect(canvas.getByTestId("swx-order-address")).toHaveTextContent("Jawa Timur");
  // Step 2 sends nothing: no channel picker, no send area.
  await expect(canvas.queryByTestId("swx-order-channel")).toBeNull();
  await expect(canvas.queryByTestId("swx-send-card")).toBeNull();
}

async function rowOpensTheOrder(canvasElement: HTMLElement, lng: Lng) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(mark(canvas, 2)).toBeVisible(), { timeout: 5000 });
  await userEvent.click(canvas.getByTestId(`swx-order-list-row-${id(2)}`));

  await waitFor(() => expect(canvas.getByTestId("swx-order-list-order")).toHaveAttribute("data-order-id", id(2)), { timeout: 5000 });
  await shippedCard(canvas, lng);
  await expect(canvas.getByTestId("swx-order-list")).not.toBeVisible();
  await expect(scene.runs[1]).toEqual({ order: id(2) });

  // Back: the same rows, not read again.
  await userEvent.click(canvas.getByTestId("swx-order-list-back"));
  await waitFor(() => expect(canvas.getByTestId("swx-order-list")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.queryByTestId("swx-order-card")).toBeNull();
  await expect(listReads()).toBe(1);
  await expect(orderReads()).toBe(1);
}

export const RowOpensTheOrder: Story = {
  name: "A row opens its order — TikTok's card with its mark, then back",
  play: async ({ canvasElement }) => {
    await rowOpensTheOrder(canvasElement, "en");
  },
};

export const RowOpensTheOrderId: Story = {
  name: "A row opens its order (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await rowOpensTheOrder(canvasElement, "id");
  },
};

// ── An order page ────────────────────────────────────────────────────────────────────────────────────────────────

export const OrderPage: Story = {
  name: "An order page — the card with its mark, read in the Seller Center tab",
  args: { url: orderUrl(2) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await shippedCard(canvas, "en");
    await expect(canvas.getByTestId("swx-panel-tiktok-orders")).toHaveAttribute("data-page", "order");
    // The lines, as the web app's platform-lines card shows them.
    await expect(canvas.getByText("Topi Kanvas")).toBeVisible();
    await expect(scene.runs).toEqual([{ order: id(2) }]);
    await expect(system.orderAsks).toEqual([{ teamId: 12n, refs: [id(2)] }]);
  },
};

export const OrderPageId: Story = {
  name: "An order page (id)",
  globals: { locale: "id" },
  args: { url: orderUrl(1) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-order-card")).toHaveAttribute("data-marketplace", "tiktok"), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-order-card")).toHaveTextContent("Pesanan TikTok Shop");
    await waitFor(() => expect(mark(canvas, 1)).toHaveAttribute("data-status", "processed"), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-order-courier")).toHaveTextContent("Kurir di TikTok Shop");
    // Not shipped yet: no resi.
    await expect(canvas.queryByTestId("swx-tracking-0")).toBeNull();
  },
};

export const OrderPageUnread: Story = {
  name: "An order page Seller Center refuses — not read, logged",
  args: { url: orderUrl(9) },
  beforeEach: () => {
    scene.order = () => ({ signedIn: true, found: false, code: 98001008, message: "Not found" });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-tiktok-unread")).toHaveAttribute("data-order-id", id(9)), { timeout: 5000 });
    await expect(canvasElement).toHaveTextContent(i18n.t("swx:panel.tiktok.unread.title", { lng: "en" }));
    await expect(canvas.queryByTestId("swx-order-card")).toBeNull();
    await waitFor(() => expect(warned.some((args) => String(args[0]).includes("TikTok OrderInfo failed"))).toBe(true), { timeout: 5000 });
  },
};

// ── Other pages and states ───────────────────────────────────────────────────────────────────────────────────────

export const NotAnOrderPage: Story = {
  name: "Another Seller Center page — asks to open the orders, reads none",
  args: { url: `${HOST}/homepage` },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-tiktok-not-order")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-tiktok-not-order")).toHaveTextContent(i18n.t("swx:panel.tiktok.notOrder.title", { lng: "en" }));
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(scene.runs).toEqual([]);
  },
};

export const ToShipSubTab: Story = {
  name: "Perlu dikirim's sub-tab — read with the page's own conditions",
  globals: { locale: "id" },
  args: { url: `${HOST}/order?order_status[]=1&selected_sort=11&tab=to_ship` },
  beforeEach: () => {
    scene.list = () => ({ signedIn: true, found: true, orders: [ORDERS[0]!], total: 1 });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(mark(canvas, 1)).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-order-list")).toHaveAttribute("data-tab", "to_ship");
    await expect(canvas.getByTestId("swx-order-list-tab")).toHaveTextContent("Perlu dikirim");
    await expect(scene.runs).toEqual([{ list: { conditions: { search_tab: { value: ["101"] }, order_status: { value: ["1"] } }, sort: "11", count: 20 } }]);
  },
};

export const EmptyTab: Story = {
  name: "A tab with no order",
  args: { url: `${HOST}/order?tab=pending` },
  beforeEach: () => {
    scene.list = () => ({ signedIn: true, found: true, orders: [], total: 0 });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-order-list-empty")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("swx-order-list-tab")).toHaveTextContent(i18n.t("swx:panel.tiktok.list.tab.pending", { lng: "en" }));
    await expect(system.orderAsks).toEqual([]);
  },
};

export const ListFailsThenRetried: Story = {
  name: "Seller Center refuses the list — Coba Lagi reads it again",
  beforeEach: () => {
    scene.list = (n) => (n === 1 ? { signedIn: true, found: false, code: 99999999, message: "system error" } : undefined);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("swx-order-list-failed")).toBeVisible(), { timeout: 5000 });
    await waitFor(() => expect(warned.some((args) => String(args[0]).includes("TikTok ExtractOrderList failed"))).toBe(true), { timeout: 5000 });
    await userEvent.click(canvas.getByTestId("swx-order-list-retry"));

    await waitFor(() => expect(mark(canvas, 1)).toBeVisible(), { timeout: 5000 });
    await expect(listReads()).toBe(2);
  },
};

export const ListAt360: Story = {
  name: "The list at 360 — nothing runs past the column",
  parameters: { panelWidth: 360 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(mark(canvas, 3)).toBeVisible(), { timeout: 5000 });
    for (const testId of ["swx-panel", "swx-order-list", "swx-order-list-rows"]) {
      const el = canvas.getByTestId(testId);
      await expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
    }
    // Our mark stays whole on each row's buyer line.
    for (const n of [1, 2, 3]) {
      const row = canvas.getByTestId(`swx-order-list-buyer-${id(n)}`).parentElement!;
      await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
    }
  },
};
