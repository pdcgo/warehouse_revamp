import { createRouterTransport } from "@connectrpc/connect";
import type { Decorator } from "@storybook/react-vite";
import { within } from "storybook/test";

import i18n from "../../../../i18n/config";
import { ServiceWorkerTransportProvider } from "../../../services/serviceWorkerTransport";
import type { PanelPage, ShopeeOrderListTab, ShopeeOrderSummaryRead } from "../../../shopee/types";
import { extensionSession, inPanelFrame, withAuth } from "../../storyKit";

// WHAT THE SINKRONKAN STATUS STORIES SHARE (the-panel-sets-dikirim-when-shopee-has-shipped and its 🔄 *One Sinkronkan
// status for Dikirim AND Selesai*) — ShipMove.stories.tsx (the list, Dikirim), SyncMixed.stories.tsx (the list, Dikirim
// and Selesai together) and ShipCard.stories.tsx (the order card). A kit, not a story file: Storybook's glob skips it.
// "Our system" and the move are ./systemMarks.ts. MADE-UP orders, numbers and buyers only.

// The rows never open an order here; if one did, its OrderInfo would go to a service worker that serves nothing.
const withServiceWorker: Decorator = (Story) => (
  <ServiceWorkerTransportProvider transport={createRouterTransport(() => {})}>
    <Story />
  </ServiceWorkerTransportProvider>
);

/** Every Sinkronkan status story: the panel's 400 px frame, signed in, no service worker reads. */
export const shipDecorators: Decorator[] = [inPanelFrame, withAuth, withServiceWorker];

/** Signed in to the warehouse, as each story starts. */
export const signedIn = () => {
  extensionSession(true);
};

export type Canvas = ReturnType<typeof within>;

/** The catalogue's words in one language, so a story asserts what the screen says without calling the code. */
export const tr = (lng: "en" | "id") => (key: string, options?: Record<string, unknown>) => i18n.t(key, { lng, ...options });

/** A Shopee list row: its number, Shopee's words for it, a made-up buyer, total and item. */
export const listRow = (orderSn: string, words: string, n: number): ShopeeOrderSummaryRead => ({
  orderId: `9000003${n.toString().padStart(2, "0")}`,
  orderSn,
  buyerUsername: `pembeli.${n}`,
  status: words,
  total: 45_000 + n * 10_000,
  courier: "J&T Express",
  lines: [{ name: "Kaos Polos Katun Combed 30s", quantity: 1 }],
});

/** The panel on Seller Centre's order list, on `tab`, listing these rows. */
export const listPageOf = (tab: ShopeeOrderListTab, rows: ShopeeOrderSummaryRead[]): PanelPage => ({
  kind: "order-list",
  url: `https://seller.shopee.co.id/portal/sale/order?type=${tab}`,
  tab,
  refreshing: false,
  list: { kind: "listed", list: { tab, total: rows.length, orders: rows } },
});
