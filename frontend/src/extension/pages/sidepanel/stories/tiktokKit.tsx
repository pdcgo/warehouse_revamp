import { createRouterTransport } from "@connectrpc/connect";
import type { Transport } from "@connectrpc/connect";
import type { Decorator } from "@storybook/react-vite";

import { TIKTOK_SELLER_HOST } from "../../../marketplace";
import type { BackgroundTabs } from "../../../platform";
import { servedRoutes } from "../../../services/routes";
import { ServiceWorkerTransportProvider } from "../../../services/serviceWorkerTransport";
import { TIKTOK_SELLER_TABS } from "../../../services/tiktokOrder";
import { readTiktokOrdersPage } from "../../../tiktok/orderReader";
import type { TiktokMainOrder, TiktokOrdersPageAnswer, TiktokOrdersRun } from "../../../tiktok/orderReader";
import { readTiktokShopPage } from "../../../tiktok/shopReader";
import { answeringShopUsername } from "../../storyKit";

// THE STORIES' TIKTOK SHOP SERVICE WORKER — shared by the TikTok Orders stories (step 2, #308) and the TikTok Kirim
// stories (step 3, #309); not a `.stories` file, so Storybook's glob skips it. The live entry's panel
// (`SidePanelForTab`) reads through the SAME routes the service worker serves; the readers' answers are the story's fake
// Seller Center tab (tab 7, already open on the confirmed host): the shop reader names one made-up TikTok shop, the
// orders reader answers from `scene.orders` (tiktok/sampleOrders.ts shapes — the buyer masked as on every real order)
// and logs what it was asked in `scene.runs`. MADE-UP orders, numbers and shops only.

export const HOST = `https://${TIKTOK_SELLER_HOST}`;
/** A made-up 18-digit TikTok order number, by its story number. */
export const id = (n: number) => `50000000000000010${n}`;
/** The Seller Center order page of order `n`. */
export const orderUrl = (n: number) => `${HOST}/order/detail?order_no=${id(n)}&shop_region=ID`;

/** The made-up TikTok shop Seller Center has open — what ShopIdentity answers, and what the TikTok pickers remember. */
export const TIKTOK_SHOP = { sellerId: "7000000000000000001", name: "Toko Contoh TikTok", code: "IDLCABC1DEF23" };

/** The story's service worker: its transport, the reader's runs (what it was asked), and how it answers. */
export const scene = {
  transport: undefined as Transport | undefined,
  runs: [] as TiktokOrdersRun["ask"][],
  orders: [] as TiktokMainOrder[],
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

/** A fresh service worker over `orders` — a story's `beforeEach`. */
export function serviceWorker(orders: TiktokMainOrder[]): void {
  scene.runs = [];
  scene.orders = orders;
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
        ? {
            signedIn: true,
            openSellerId: TIKTOK_SHOP.sellerId,
            shops: [{ seller_id: TIKTOK_SHOP.sellerId, shop_name: TIKTOK_SHOP.name, shop_code: TIKTOK_SHOP.code }],
          }
        : reader === (readTiktokOrdersPage as unknown)
          ? ordersAnswer(arg as TiktokOrdersRun)
          : undefined) as T,
    close: async () => {},
  };

  scene.transport = answeringShopUsername(createRouterTransport(servedRoutes(tabs)));
}

export const withServiceWorker: Decorator = (Story) => (
  <ServiceWorkerTransportProvider transport={scene.transport!}>
    <Story />
  </ServiceWorkerTransportProvider>
);
