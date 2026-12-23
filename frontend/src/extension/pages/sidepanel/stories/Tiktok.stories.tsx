import { useState } from "react";
import { createRouterTransport } from "@connectrpc/connect";
import type { Transport } from "@connectrpc/connect";
import { Box } from "@chakra-ui/react";
import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import i18n from "../../../../i18n/config";
import { userEvent } from "../../../../lib/userEventStory";
import { TIKTOK_SELLER_HOST } from "../../../marketplace";
import type { BackgroundTabs } from "../../../platform";
import { servedRoutes } from "../../../services/routes";
import { ServiceWorkerTransportProvider } from "../../../services/serviceWorkerTransport";
import { TIKTOK_SELLER_TABS } from "../../../services/tiktokOrder";
import { readShopeeWalletPage } from "../../../shopee/settlementReader";
import { readTiktokOrdersPage } from "../../../tiktok/orderReader";
import type { TiktokOrdersPageAnswer, TiktokOrdersRun } from "../../../tiktok/orderReader";
import { tiktokMainOrder, tiktokShippedOrder } from "../../../tiktok/sampleOrders";
import { readTiktokStatementPage } from "../../../tiktok/settlementReader";
import type { TiktokStatementPageAnswer } from "../../../tiktok/settlementReader";
import { readTiktokShopPage } from "../../../tiktok/shopReader";
import type { TiktokShopPageAnswer } from "../../../tiktok/shopReader";
import { SHOP_USERNAME, answeringShopUsername, extensionSession, inPanelFrame, sellerCentreOrder, withAuth } from "../../storyKit";
import { SidePanelForTab } from "../index";
import { statementRecord } from "./tiktokKit";

// THE PANEL ON A TIKTOK SHOP TAB (the-panel-also-reads-tiktok-shop): the marketplace read from the active tab picks the
// view. On a TikTok Shop Seller Center tab (marketplace.ts — the probe's confirmed host) the header NAMES THE TIKTOK SHOP
// Seller Center has open (step 1, #307 — TiktokOrderService.ShopIdentity, read in that tab: its name, its code on
// hover; *TikTok Shop* while unknown), Pesanan shows TikTok's orders (step 2, #308 — the order list here; its rows, card
// and marks: TiktokOrders.stories.tsx) and Penyelesaian lists Seller Center's Transaksi page (step 5, #311 — its own
// stories: TiktokSettlement*.stories.tsx). So the calls a TikTok tab makes are ShopIdentity, the orders' reads and —
// once Penyelesaian is picked — the Transaksi list; the service worker's log holds no Shopee call. Signed out, Pesanan
// is the login, as on a Shopee tab, while Penyelesaian still lists (it reads Seller Center only). A Shopee tab is the
// panel as before, and moving between the two keeps each marketplace's Penyelesaian list and its own shop. The live
// entry's panel (`SidePanelForTab`) over the SAME routes the service worker serves — the readers' answers are the
// story's fake page (made-up shops, orders and rows only: this repo is public); every story at 400px (one at 360),
// English and Indonesian.

const TIKTOK_URL = `https://${TIKTOK_SELLER_HOST}/order?tab=all`;
const TIKTOK_ORDER_ID = "500000000000000001";
const TIKTOK_ORDER_URL = `https://${TIKTOK_SELLER_HOST}/order/detail?order_no=${TIKTOK_ORDER_ID}&shop_region=ID`;
const ORDER_URL = "https://seller.shopee.co.id/portal/sale/order/123456789";

/** The made-up TikTok shop Seller Center has open — and a second one of the same seller. */
const TIKTOK_SHOP = { id: "7000000000000000001", name: "Toko Contoh TikTok", code: "IDLCABC1DEF23" };
const TIKTOK_OTHER = { id: "7000000000000000002", name: "Toko Contoh Kedua", code: "IDLCXYZ9QRS45" };

/** The made-up orders Seller Center lists: one to ship, one shipped. */
const TIKTOK_ORDERS = [tiktokShippedOrder(TIKTOK_ORDER_ID), tiktokMainOrder("500000000000000002", 101)];

/** What the shop reader hands back from a signed-in Seller Center whose open shop is `open`. */
function sellerCenterOpenOn(open: { id: string; name: string; code: string }): TiktokShopPageAnswer {
  return {
    signedIn: true,
    openSellerId: open.id,
    shops: [TIKTOK_SHOP, TIKTOK_OTHER].map((shop) => ({ seller_id: shop.id, shop_name: shop.name, shop_code: shop.code })),
  };
}

/** What the orders reader hands back: the order asked, or the list — or, when not signed in, why. */
function ordersAnswer(run: TiktokOrdersRun): TiktokOrdersPageAnswer {
  if (!scene.tiktok.signedIn) {
    return { signedIn: false, reason: scene.tiktok.reason };
  }

  return "order" in run.ask
    ? { signedIn: true, found: true, orders: TIKTOK_ORDERS.filter((order) => order.main_order_id === (run.ask as { order: string }).order), total: undefined }
    : { signedIn: true, found: true, orders: TIKTOK_ORDERS, total: TIKTOK_ORDERS.length };
}

/** The made-up row the Transaksi page lists (TikTok Settlement stories: tiktokKit.tsx's rows). */
const TIKTOK_ROW = statementRecord(1);

/** What the Transaksi reader hands back: one settled order — or, when not signed in, why (the shop reader's sign-in). */
function statementAnswer(): TiktokStatementPageAnswer {
  if (!scene.tiktok.signedIn) {
    return { signedIn: false, reason: scene.tiktok.reason };
  }

  return { signedIn: true, given: true, records: [TIKTOK_ROW], total: 1, hasMore: false };
}

/** The story's service worker: its transport, every call it was asked (`<Service>.<Rpc>`), and what TikTok's shop
 *  reader answers in the Seller Center tab (a story may change it, before or during its play — the orders reader
 *  follows its sign-in). */
const scene = {
  transport: undefined as Transport | undefined,
  asked: [] as string[],
  tiktok: sellerCenterOpenOn(TIKTOK_SHOP) as TiktokShopPageAnswer,
};

function serviceWorker(): void {
  scene.asked = [];
  scene.tiktok = sellerCenterOpenOn(TIKTOK_SHOP);
  let opened = "";

  const tabs: BackgroundTabs = {
    open: async (url) => {
      opened = url;

      return 41;
    },
    // The TikTok Seller Center tab the panel follows is open (tab 7): ShopIdentity and the orders' reads read there,
    // opening nothing.
    find: async (url) => (url === TIKTOK_SELLER_TABS ? 7 : undefined),
    loaded: async () => opened,
    run: async <A, T>(_tabId: number, reader: (arg: A) => T | Promise<T>, arg: A) =>
      (reader === (readTiktokShopPage as unknown)
        ? scene.tiktok
        : reader === (readTiktokOrdersPage as unknown)
          ? ordersAnswer(arg as TiktokOrdersRun)
          : reader === (readTiktokStatementPage as unknown)
            ? statementAnswer()
            : reader === (readShopeeWalletPage as unknown)
              ? { signedIn: true, given: true, transactions: [], nextCursor: "", hasMore: false }
              : { signedIn: true, found: true, order: sellerCentreOrder }) as T,
    close: async () => {},
  };
  // The header's ShopUsername answered for the story kit's made-up shop; the log is OUTSIDE it, so it is counted too.
  const routes = answeringShopUsername(createRouterTransport(servedRoutes(tabs)));

  scene.transport = {
    unary: (method, signal, timeoutMs, header, input, contextValues) => {
      scene.asked.push(`${method.parent.name}.${method.name}`);

      return routes.unary(method, signal, timeoutMs, header, input, contextValues);
    },
    stream: (method, signal, timeoutMs, header, input, contextValues) =>
      routes.stream(method, signal, timeoutMs, header, input, contextValues),
  };
}

const withServiceWorker: Decorator = (Story) => (
  <ServiceWorkerTransportProvider transport={scene.transport!}>
    <Story />
  </ServiceWorkerTransportProvider>
);

/** Every console.warn of the story — the panel logs a failed read there, never on screen. */
let warned: unknown[][] = [];

const meta = {
  title: "Extension/Side Panel/TikTok",
  component: SidePanelForTab,
  decorators: [inPanelFrame, withAuth, withServiceWorker],
  args: { url: TIKTOK_URL },
  beforeEach: () => {
    extensionSession(true);
    serviceWorker();
    warned = [];
    const warn = spyOn(console, "warn").mockImplementation((...args: unknown[]) => {
      warned.push(args);
    });

    return () => warn.mockRestore();
  },
} satisfies Meta<typeof SidePanelForTab>;

export default meta;
type Story = StoryObj<typeof meta>;

type Lng = "en" | "id";

/** The calls a TikTok tab makes: its shop, and its orders (the list page's, or an order page's) — and, once Penyelesaian
 *  is picked, the Transaksi page's list. */
const SHOP_IDENTITY = "TiktokOrderService.ShopIdentity";
const EXTRACT_ORDER_LIST = "TiktokOrderService.ExtractOrderList";
const ORDER_INFO = "TiktokOrderService.OrderInfo";
const SETTLEMENT_LIST = "TiktokSettlementService.ExtractSettlementList";

/** The calls asked, sorted — the shop and the orders are read at once, in no set order. */
const askedSorted = (from = 0) => [...scene.asked.slice(from)].sort();

/** Long enough for a read the panel would start on mounting to have reached the worker's log. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

/** The TikTok view: the header naming the TikTok shop (its code on hover), and Pesanan's TikTok order list. */
async function onTiktok(canvasElement: HTMLElement, lng: Lng, shop = TIKTOK_SHOP) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(canvas.getByTestId("swx-order-list")).toHaveAttribute("data-marketplace", "tiktok"), { timeout: 5000 });
  await waitFor(() => expect(canvas.getByTestId("swx-panel-title")).toHaveTextContent(shop.name), { timeout: 5000 });
  const title = canvas.getByTestId("swx-panel-title");
  await expect(title).toHaveAttribute("data-shop", "known");
  await expect(title).toHaveAttribute("data-marketplace", "tiktok");
  await expect(title).toHaveAttribute("title", shop.code);
  await expect(canvas.getByTestId("swx-panel")).toHaveAttribute("data-marketplace", "tiktok");
  await expect(canvas.getByTestId("swx-panel-tiktok-orders")).toHaveAttribute("data-page", "order-list");
  await expect(canvas.getByTestId("swx-order-list-tab")).toHaveTextContent(i18n.t("swx:panel.tiktok.list.tab.all", { lng }));
  await waitFor(() => expect(within(canvas.getByTestId("swx-order-list-rows")).getAllByRole("button")).toHaveLength(2), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-tab-order")).toHaveAttribute("aria-selected", "true");
  await expect(canvas.getByTestId("swx-tab-order")).toHaveTextContent(i18n.t("nav.orders", { lng }));
  await expect(canvas.getByTestId("swx-tab-settlement")).toHaveTextContent(i18n.t("nav.settlement", { lng }));
  // The header keeps its language switch and Settings.
  await expect(within(canvas.getByTestId("swx-panel-header")).getByTestId("swx-panel-settings")).toBeVisible();

  return canvas;
}

/** Penyelesaian picked on the TikTok tab: Seller Center's Transaksi list there (no more "being prepared"), and no
 *  Shopee list mounted. Signed in to Seller Center, its one made-up row; not signed in, the list says so. */
async function penyelesaianOnTiktok(canvas: ReturnType<typeof within>, lng: Lng) {
  await userEvent.click(canvas.getByTestId("swx-tab-settlement"));

  await waitFor(() => expect(canvas.getByTestId("swx-tiktok-settlement")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-tab-settlement")).toHaveAttribute("aria-selected", "true");
  await expect(canvas.getByTestId("swx-tiktok-settlement-status-settled")).toHaveTextContent(i18n.t("swx:panel.tiktokSettlement.status.settled", { lng }));
  if (scene.tiktok.signedIn) {
    await waitFor(() => expect(canvas.getByTestId(`swx-tiktok-settlement-row-${String(TIKTOK_ROW.statement_detail_id)}`)).toBeVisible(), { timeout: 5000 });
  } else {
    await waitFor(() => expect(canvas.getByTestId("swx-tiktok-settlement-not-signed-in")).toBeVisible(), { timeout: 5000 });
  }
  await expect(canvas.queryByTestId("swx-settlement-tiktok")).toBeNull();
  await expect(canvas.queryByTestId("swx-settlement-shopee")).toBeNull();
  await expect(canvas.queryByTestId("swx-settlement-flow")).toBeNull();
}

async function opensOnTiktok(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await onTiktok(canvasElement, lng);

  // TWO reads on opening: the TikTok shop and the TikTok list — no Shopee call (not its shop, not an order, not the
  // wallet), no TikTok order. Picking Penyelesaian adds ONE: the Transaksi page's list.
  await settle();
  await expect(askedSorted()).toEqual([EXTRACT_ORDER_LIST, SHOP_IDENTITY]);
  await penyelesaianOnTiktok(canvas, lng);
  await settle();
  await expect(askedSorted()).toEqual([EXTRACT_ORDER_LIST, SHOP_IDENTITY, SETTLEMENT_LIST]);
}

export const OpensOnTiktok: Story = {
  name: "A TikTok tab — its shop named, its orders listed, Penyelesaian its Transaksi page",
  play: async ({ canvasElement }) => {
    await opensOnTiktok(canvasElement, "en");
  },
};

export const OpensOnTiktokId: Story = {
  name: "A TikTok tab (id)",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await opensOnTiktok(canvasElement, "id");

    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("swx-tiktok-settlement-status")).toHaveTextContent("Selesai");
    await expect(canvas.getByTestId("swx-tiktok-settlement-status")).toHaveTextContent("Untuk Dibayar");
    await expect(canvas.getByTestId("swx-tab-order")).toHaveTextContent("Pesanan");
    await expect(canvas.getByTestId("swx-tab-settlement")).toHaveTextContent("Penyelesaian");
    await userEvent.click(canvas.getByTestId("swx-tab-order"));
    await expect(canvas.getByTestId("swx-order-list-tab")).toHaveTextContent("Semua");
  },
};

// ── Signed out of the warehouse ────────────────────────────────────────────────────────────────────────────────────

async function signedOutOnTiktok(canvasElement: HTMLElement, lng: Lng) {
  const canvas = within(canvasElement);

  // Signed out, a TikTok tab's Pesanan is the login, as a Shopee tab's (its orders carry our marks, which need the
  // warehouse) — and no order is read. The shop is Seller Center's, so the header names it all the same; Penyelesaian
  // reads Seller Center only, so it lists too.
  await waitFor(() => expect(canvas.getByTestId("swx-panel-signed-out")).toBeVisible(), { timeout: 5000 });
  await waitFor(() => expect(canvas.getByTestId("swx-panel-title")).toHaveTextContent(TIKTOK_SHOP.name), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-panel")).toHaveAttribute("data-marketplace", "tiktok");
  await expect(canvas.queryByTestId("swx-order-list")).toBeNull();
  await penyelesaianOnTiktok(canvas, lng);
  await settle();
  await expect(askedSorted()).toEqual([SHOP_IDENTITY, SETTLEMENT_LIST]);
}

export const SignedOutOnTiktok: Story = {
  name: "A TikTok tab, signed out — the login",
  beforeEach: () => {
    extensionSession(false);
  },
  play: async ({ canvasElement }) => {
    await signedOutOnTiktok(canvasElement, "en");
  },
};

export const SignedOutOnTiktokId: Story = {
  name: "A TikTok tab, signed out (id)",
  globals: { locale: "id" },
  beforeEach: () => {
    extensionSession(false);
  },
  play: async ({ canvasElement }) => {
    await signedOutOnTiktok(canvasElement, "id");
  },
};

// ── Not signed in to Seller Center ─────────────────────────────────────────────────────────────────────────────────

async function notSignedInToSellerCenter(canvasElement: HTMLElement, lng: Lng) {
  const canvas = within(canvasElement);

  // ShopIdentity fails (not signed in): the header reads TikTok Shop — no error on screen, the failure logged once —
  // and the list says Seller Center is not signed in, in TikTok's words.
  await waitFor(() => expect(canvas.getByTestId("swx-order-list-not-signed-in")).toBeVisible(), { timeout: 5000 });
  await waitFor(() => expect(askedSorted()).toEqual([EXTRACT_ORDER_LIST, SHOP_IDENTITY]), { timeout: 5000 });
  await waitFor(() => expect(warned.some((args) => String(args[0]).includes("TikTok ShopIdentity failed"))).toBe(true), { timeout: 5000 });
  const title = canvas.getByTestId("swx-panel-title");
  await expect(title).toHaveTextContent(i18n.t("swx:panel.tiktok.title", { lng }));
  await expect(title).toHaveTextContent("TikTok Shop");
  await expect(title).toHaveAttribute("data-shop", "unknown");
  await expect(title).not.toHaveAttribute("title");
  await expect(canvas.getByTestId("swx-order-list-not-signed-in")).toHaveTextContent(i18n.t("swx:panel.tiktok.list.notSignedIn.title", { lng }));
  await settle();
  await expect(askedSorted()).toEqual([EXTRACT_ORDER_LIST, SHOP_IDENTITY]);
}

export const NotSignedInToSellerCenter: Story = {
  name: "A TikTok tab, not signed in to Seller Center — TikTok Shop",
  beforeEach: () => {
    scene.tiktok = { signedIn: false, reason: "Seller Center does not name its shops (10000 login expired)" };
  },
  play: async ({ canvasElement }) => {
    await notSignedInToSellerCenter(canvasElement, "en");
  },
};

export const NotSignedInToSellerCenterId: Story = {
  name: "A TikTok tab, not signed in to Seller Center (id)",
  globals: { locale: "id" },
  beforeEach: () => {
    scene.tiktok = { signedIn: false, reason: "Seller Center does not name its shops (10000 login expired)" };
  },
  play: async ({ canvasElement }) => {
    await notSignedInToSellerCenter(canvasElement, "id");
  },
};

// ── Moving between a Shopee tab and a TikTok tab ───────────────────────────────────────────────────────────────────

/** The active tab's address as the panel's entry follows it — story-only switches between Shopee and TikTok pages. */
function FollowingTheTab({ first = ORDER_URL }: { first?: string }) {
  const [url, setUrl] = useState(first);

  return (
    <Box>
      <button type="button" hidden onClick={() => setUrl(TIKTOK_URL)} data-testid="story-switch-to-tiktok" />
      <button type="button" hidden onClick={() => setUrl(TIKTOK_ORDER_URL)} data-testid="story-switch-to-tiktok-order" />
      <button type="button" hidden onClick={() => setUrl(ORDER_URL)} data-testid="story-switch-to-shopee" />
      <SidePanelForTab url={url} />
    </Box>
  );
}

async function betweenShopeeAndTiktok(canvasElement: HTMLElement, lng: Lng) {
  const canvas = within(canvasElement);

  // A Shopee order page: the panel as before — the shop's username, the order, then Penyelesaian's wallet.
  await waitFor(() => expect(canvas.getByTestId("swx-order-card")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-order-card")).toHaveAttribute("data-marketplace", "shopee");
  await waitFor(() => expect(canvas.getByTestId("swx-panel-title")).toHaveTextContent(SHOP_USERNAME), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-panel-title")).toHaveAttribute("data-marketplace", "shopee");
  await expect(canvas.getByTestId("swx-panel")).toHaveAttribute("data-marketplace", "shopee");
  await userEvent.click(canvas.getByTestId("swx-tab-settlement"));
  await waitFor(() => expect(canvas.getByTestId("swx-settlement-empty")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.queryByTestId("swx-tiktok-settlement")).toBeNull();
  // On a Shopee tab no TikTok read is made.
  await settle();
  await expect(scene.asked.filter((call) => call.startsWith("Tiktok"))).toEqual([]);

  // The active tab becomes TikTok's: the TikTok view under the tab still picked — Penyelesaian its Transaksi list —, its
  // own shop in the header, the wallet kept but hidden — and the TikTok shop, list and Transaksi list the only reads.
  const before = scene.asked.length;
  (canvas.getByTestId("story-switch-to-tiktok") as HTMLButtonElement).click();

  await waitFor(() => expect(canvas.getByTestId("swx-tiktok-settlement")).toBeVisible(), { timeout: 5000 });
  await waitFor(() => expect(canvas.getByTestId("swx-panel-title")).toHaveTextContent(TIKTOK_SHOP.name), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-panel-title")).toHaveAttribute("data-marketplace", "tiktok");
  await expect(canvas.getByTestId("swx-panel-title")).not.toHaveTextContent(SHOP_USERNAME);
  await expect(canvas.getByTestId("swx-tab-settlement")).toHaveAttribute("aria-selected", "true");
  await expect(canvas.getByTestId("swx-settlement-shopee")).toBeInTheDocument();
  await expect(canvas.getByTestId("swx-settlement-shopee")).not.toBeVisible();
  await userEvent.click(canvas.getByTestId("swx-tab-order"));
  await waitFor(() => expect(canvas.getByTestId("swx-order-list")).toHaveAttribute("data-marketplace", "tiktok"), { timeout: 5000 });
  await expect(canvas.queryByTestId("swx-order-card")).toBeNull();
  await settle();
  await expect(askedSorted(before)).toEqual([EXTRACT_ORDER_LIST, SHOP_IDENTITY, SETTLEMENT_LIST]);

  // Back on the Shopee order: the Shopee shop's username (never TikTok's), the order again, and Penyelesaian's wallet
  // where it was — TikTok's list kept, hidden and still.
  (canvas.getByTestId("story-switch-to-shopee") as HTMLButtonElement).click();

  await waitFor(() => expect(canvas.getByTestId("swx-order-card")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-order-card")).toHaveAttribute("data-marketplace", "shopee");
  await waitFor(() => expect(canvas.getByTestId("swx-panel-title")).toHaveTextContent(SHOP_USERNAME), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-panel-title")).toHaveAttribute("data-marketplace", "shopee");
  await expect(canvas.queryByTestId("swx-panel-tiktok-orders")).toBeNull();
  await userEvent.click(canvas.getByTestId("swx-tab-settlement"));
  await waitFor(() => expect(canvas.getByTestId("swx-settlement-empty")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-tiktok-settlement-panel")).toBeInTheDocument();
  await expect(canvas.getByTestId("swx-tiktok-settlement")).not.toBeVisible();
  await expect(canvas.getByTestId("swx-settlement-empty")).toHaveTextContent(i18n.t("swx:panel.settlement.empty.title", { lng }));
}

export const BetweenShopeeAndTiktok: Story = {
  name: "Shopee, then TikTok, then Shopee again",
  render: () => <FollowingTheTab />,
  play: async ({ canvasElement }) => {
    await betweenShopeeAndTiktok(canvasElement, "en");
  },
};

export const BetweenShopeeAndTiktokId: Story = {
  name: "Shopee, then TikTok, then Shopee again (id)",
  globals: { locale: "id" },
  render: () => <FollowingTheTab />,
  play: async ({ canvasElement }) => {
    await betweenShopeeAndTiktok(canvasElement, "id");
  },
};

/** How many times the story's service worker was asked for Shopee's wallet — and for TikTok's Transaksi list. */
const walletReads = () => scene.asked.filter((call) => call === "ShopeeSettlementService.ExtractSettlementList").length;
const tiktokSettlementReads = () => scene.asked.filter((call) => call === SETTLEMENT_LIST).length;

async function penyelesaianStaysPicked(canvasElement: HTMLElement, lng: Lng) {
  const canvas = within(canvasElement);

  // Penyelesaian picked on a Shopee order page: the wallet read once.
  await waitFor(() => expect(canvas.getByTestId("swx-order-card")).toBeVisible(), { timeout: 5000 });
  await userEvent.click(canvas.getByTestId("swx-tab-settlement"));
  await waitFor(() => expect(canvas.getByTestId("swx-settlement-empty")).toBeVisible(), { timeout: 5000 });
  await settle();
  await expect(walletReads()).toBe(1);

  // The active tab becomes TikTok's with Penyelesaian still picked: the TikTok view — its Transaksi list read once —,
  // Shopee's list kept but still.
  (canvas.getByTestId("story-switch-to-tiktok") as HTMLButtonElement).click();
  await waitFor(() => expect(canvas.getByTestId("swx-tiktok-settlement")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-tab-settlement")).toHaveAttribute("aria-selected", "true");
  await settle();
  await expect(walletReads()).toBe(1);
  await expect(tiktokSettlementReads()).toBe(1);

  // Back on the Shopee tab, Penyelesaian never left: Shopee's list shows again and reads the wallet again (rule 10 —
  // coming back to it is asking it again), TikTok's list hidden and still.
  (canvas.getByTestId("story-switch-to-shopee") as HTMLButtonElement).click();
  await waitFor(() => expect(canvas.getByTestId("swx-settlement-empty")).toBeVisible(), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-tiktok-settlement")).not.toBeVisible();
  await expect(canvas.getByTestId("swx-tab-settlement")).toHaveAttribute("aria-selected", "true");
  await expect(canvas.getByTestId("swx-settlement-empty")).toHaveTextContent(i18n.t("swx:panel.settlement.empty.title", { lng }));
  await waitFor(() => expect(walletReads()).toBe(2), { timeout: 5000 });
  await expect(tiktokSettlementReads()).toBe(1);

  // Picking Penyelesaian again on the Shopee tab reads Shopee's wallet only — TikTok's hidden list never reads there.
  await userEvent.click(canvas.getByTestId("swx-tab-order"));
  await userEvent.click(canvas.getByTestId("swx-tab-settlement"));
  await waitFor(() => expect(walletReads()).toBe(3), { timeout: 5000 });
  await settle();
  await expect(tiktokSettlementReads()).toBe(1);
}

export const PenyelesaianStaysPicked: Story = {
  name: "Penyelesaian picked from Shopee to TikTok and back",
  render: () => <FollowingTheTab />,
  play: async ({ canvasElement }) => {
    await penyelesaianStaysPicked(canvasElement, "en");
  },
};

export const PenyelesaianStaysPickedId: Story = {
  name: "Penyelesaian picked from Shopee to TikTok and back (id)",
  globals: { locale: "id" },
  render: () => <FollowingTheTab />,
  play: async ({ canvasElement }) => {
    await penyelesaianStaysPicked(canvasElement, "id");
  },
};

// ── Another shop opened in Seller Center ───────────────────────────────────────────────────────────────────────────

async function anotherShopOpened(canvasElement: HTMLElement, lng: Lng) {
  const canvas = await onTiktok(canvasElement, lng);

  await waitFor(() => expect(askedSorted()).toEqual([EXTRACT_ORDER_LIST, SHOP_IDENTITY]));

  // The person switches Seller Center to the seller's other shop, then opens an order there: moving to another Seller
  // Center page reads the shop again, and the header follows; Pesanan shows that order.
  scene.tiktok = sellerCenterOpenOn(TIKTOK_OTHER);
  (canvas.getByTestId("story-switch-to-tiktok-order") as HTMLButtonElement).click();

  await waitFor(() => expect(canvas.getByTestId("swx-panel-title")).toHaveTextContent(TIKTOK_OTHER.name), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-panel-title")).toHaveAttribute("title", TIKTOK_OTHER.code);
  await waitFor(() => expect(canvas.getByTestId("swx-order-card")).toHaveAttribute("data-marketplace", "tiktok"), { timeout: 5000 });
  await expect(canvas.getByTestId("swx-order-number")).toHaveTextContent(TIKTOK_ORDER_ID);
  await expect(canvas.getByTestId("swx-order-card")).toHaveTextContent(i18n.t("swx:panel.tiktok.order.title", { lng }));
  await expect(askedSorted()).toEqual([EXTRACT_ORDER_LIST, ORDER_INFO, SHOP_IDENTITY, SHOP_IDENTITY]);
}

export const AnotherShopOpened: Story = {
  name: "Another TikTok shop opened in Seller Center — the header follows",
  render: () => <FollowingTheTab first={TIKTOK_URL} />,
  play: async ({ canvasElement }) => {
    await anotherShopOpened(canvasElement, "en");
  },
};

export const AnotherShopOpenedId: Story = {
  name: "Another TikTok shop opened in Seller Center (id)",
  globals: { locale: "id" },
  render: () => <FollowingTheTab first={TIKTOK_URL} />,
  play: async ({ canvasElement }) => {
    await anotherShopOpened(canvasElement, "id");
  },
};

// ── The narrow column ──────────────────────────────────────────────────────────────────────────────────────────────

/** A made-up shop name long enough to need cutting at 360. */
const LONG_SHOP = { id: "7000000000000000003", name: "Toko Contoh Perlengkapan Rumah Tangga Official Store Indonesia", code: "IDLCLONG1NAM99" };

export const TiktokAt360: Story = {
  name: "A TikTok tab at 360 — a long shop name cut",
  parameters: { panelWidth: 360 },
  beforeEach: () => {
    scene.tiktok = {
      signedIn: true,
      openSellerId: LONG_SHOP.id,
      shops: [{ seller_id: LONG_SHOP.id, shop_name: LONG_SHOP.name, shop_code: LONG_SHOP.code }],
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = await onTiktok(canvasElement, "en", LONG_SHOP);

    // The name is cut with … — the title's own box overflows, the header does not: Settings stays in view.
    const title = canvas.getByTestId("swx-panel-title");
    await expect(title.scrollWidth).toBeGreaterThan(title.clientWidth);
    await expect(within(canvas.getByTestId("swx-panel-header")).getByTestId("swx-panel-settings")).toBeVisible();

    for (const id of ["swx-panel", "swx-panel-header", "swx-tabs-list", "swx-order-list", "swx-order-list-rows"]) {
      const el = canvas.getByTestId(id);
      await expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
    }

    await penyelesaianOnTiktok(canvas, "en");
    for (const id of ["swx-panel", "swx-panel-settlement", "swx-tiktok-settlement", "swx-tiktok-settlement-rows"]) {
      const el = canvas.getByTestId(id);
      await expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
    }
  },
};
