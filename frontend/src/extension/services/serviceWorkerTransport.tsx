import { createContext, useContext, useMemo } from "react";
import type { ReactNode } from "react";
import { createClient } from "@connectrpc/connect";
import type { Transport } from "@connectrpc/connect";

import { ShopeeOrderService } from "../../gen/san_warehouse_extension/shopee/v1/shopee_order_pb";
import { ShopeeSettlementService } from "../../gen/san_warehouse_extension/shopee/v1/shopee_settlement_pb";
import { TiktokOrderService } from "../../gen/san_warehouse_extension/tiktok/v1/tiktok_order_pb";
import { TiktokSettlementService } from "../../gen/san_warehouse_extension/tiktok/v1/tiktok_settlement_pb";

// THE ONE SEAM BETWEEN THE EXTENSION'S PAGES AND ITS SERVICE WORKER — the Connect transport the side panel calls the
// worker's services through. The live entry provides `createServiceWorkerTransport()` (entries/sidepanel/main.tsx — the
// only page code importing @wargasipil/connectrpc-service-worker); a story or a test provides `createRouterTransport`
// over the SAME routes (services/shopeeOrder.ts — the package README's *Testing your services*), so no story needs
// Chrome. The warehouse API (sign-in, lists, OrderDraftPush) does not come through here: it stays the app's own HTTP
// transport.

const ServiceWorkerTransportContext = createContext<Transport | null>(null);

export function ServiceWorkerTransportProvider({ transport, children }: { transport: Transport; children: ReactNode }) {
  return <ServiceWorkerTransportContext.Provider value={transport}>{children}</ServiceWorkerTransportContext.Provider>;
}

/** The ShopeeOrderService client over the provided transport. */
export function useShopeeOrderClient() {
  const transport = useContext(ServiceWorkerTransportContext);

  if (transport === null) {
    throw new Error("useShopeeOrderClient: no ServiceWorkerTransportProvider above (the side panel's entry mounts it)");
  }

  return useMemo(() => createClient(ShopeeOrderService, transport), [transport]);
}

/** The ShopeeSettlementService client over the provided transport — the Penyelesaian tab's income. */
export function useShopeeSettlementClient() {
  const transport = useContext(ServiceWorkerTransportContext);

  if (transport === null) {
    throw new Error("useShopeeSettlementClient: no ServiceWorkerTransportProvider above (the side panel's entry mounts it)");
  }

  return useMemo(() => createClient(ShopeeSettlementService, transport), [transport]);
}

/** The TiktokOrderService client over the provided transport — the header's TikTok shop (the-panel-also-reads-tiktok-shop). */
export function useTiktokOrderClient() {
  const transport = useContext(ServiceWorkerTransportContext);

  if (transport === null) {
    throw new Error("useTiktokOrderClient: no ServiceWorkerTransportProvider above (the side panel's entry mounts it)");
  }

  return useMemo(() => createClient(TiktokOrderService, transport), [transport]);
}

/** The TiktokSettlementService client over the provided transport — Penyelesaian on a TikTok tab (step 5 of
 *  the-panel-also-reads-tiktok-shop: Seller Center's Transaksi page). */
export function useTiktokSettlementClient() {
  const transport = useContext(ServiceWorkerTransportContext);

  if (transport === null) {
    throw new Error("useTiktokSettlementClient: no ServiceWorkerTransportProvider above (the side panel's entry mounts it)");
  }

  return useMemo(() => createClient(TiktokSettlementService, transport), [transport]);
}
