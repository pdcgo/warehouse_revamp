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
import { readTiktokStatementPage } from "../../../tiktok/settlementReader";
import type { TiktokStatementPageAnswer, TiktokStatementRecord, TiktokStatementRun } from "../../../tiktok/settlementReader";
import { readTiktokShopPage } from "../../../tiktok/shopReader";
import { answeringShopUsername } from "../../storyKit";

// THE STORIES' TIKTOK SHOP SERVICE WORKER — shared by the TikTok Orders stories (step 2, #308), the TikTok Kirim
// stories (step 3, #309) and the TikTok Settlement stories (step 5, #311); not a `.stories` file, so Storybook's glob
// skips it. The live entry's panel (`SidePanelForTab`) reads through the SAME routes the service worker serves; the
// readers' answers are the story's fake Seller Center tab (tab 7, already open on the confirmed host): the shop reader
// names one made-up TikTok shop, the orders reader answers from `scene.orders` (tiktok/sampleOrders.ts shapes — the
// buyer masked as on every real order) and logs what it was asked in `scene.runs`, the Transaksi reader answers
// `scene.statement` (no rows by default) and logs its asks in `scene.statementRuns`. MADE-UP orders, numbers, rows and
// shops only.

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
  /** Every ask of the Transaksi reader (a list page or details), in order. */
  statementRuns: [] as TiktokStatementRun["ask"][],
  /** Answers the Transaksi reader — `n` counts its asks so far (by default: a signed-in page of no rows). */
  statement: undefined as ((run: TiktokStatementRun, n: number) => TiktokStatementPageAnswer | undefined) | undefined,
};

/** One made-up Transaksi row, as the reader hands it back: a settled order of 85.000 (earning 100.000, fees −15.000),
 *  placed 1 Dec 2026 09:00 WIB and settled 3 Dec 2026 10:00 WIB — milliseconds as text, as Seller Center sends them. */
export function statementRecord(n: number, over: Partial<TiktokStatementRecord> = {}): TiktokStatementRecord {
  return {
    statement_detail_id: `74000000000000${String(n).padStart(5, "0")}`,
    reference_id: id(n),
    trade_order_id: id(n),
    trade_type: 1,
    settlement_status: 2,
    placed_time: String(Date.UTC(2026, 11, 1, 2, 0)),
    settlement_time: String(Date.UTC(2026, 11, 3, 3, 0)),
    estimate_settle_time: String(Date.UTC(2026, 11, 3, 3, 0)),
    to_settle_reason: undefined,
    settlement_amount: { amount: "85000" },
    earning_amount: { amount: "100000" },
    fees: { amount: "-15000" },
    other_fee: undefined,
    ...over,
  };
}

function statementAnswer(run: TiktokStatementRun): TiktokStatementPageAnswer | undefined {
  scene.statementRuns.push(run.ask);

  return scene.statement?.(run, scene.statementRuns.length) ?? { signedIn: true, given: true, records: [], total: 0, hasMore: false };
}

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
  scene.statementRuns = [];
  scene.statement = undefined;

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
          : reader === (readTiktokStatementPage as unknown)
            ? statementAnswer(arg as TiktokStatementRun)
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
