import { Code, ConnectError } from "@connectrpc/connect";
import type { ConnectRouter } from "@connectrpc/connect";

import { TiktokOrderService } from "../../gen/san_warehouse_extension/tiktok/v1/tiktok_order_pb";
import { extensionTabs } from "../platform";
import type { BackgroundTabs } from "../platform";

// TIKTOK SHOP'S ORDER SERVICE, AS THE SERVICE WORKER SERVES IT — the skeleton (the-panel-also-reads-tiktok-shop, its 🔄
// *The skeleton first — no TikTok account yet*). Served beside ShopeeOrderService (services/served.ts, the ONE list —
// which also gives it its dev-copy page global, `window.tiktokOrderServiceClient`), and every call answers
// `unimplemented` with TIKTOK_NOT_SUPPORTED: nothing of TikTok's Seller Center has been read yet, so there is nothing to
// answer from. The readers come with the steps after the probe (#307 the shop, then the orders) and read through `tabs`
// as Shopee's do — the parameter is here so the route keeps the shape every implementation has (services/routes.ts).

/** What every TikTok call answers until its reader is built — the panel's own words for it, in Indonesian, as the
 *  extension's other worker errors are read by the person at the console. */
export const TIKTOK_NOT_SUPPORTED = "TikTok Shop belum didukung";

/** The error every TikTok route answers for now: `unimplemented`, naming the RPC. */
export function tiktokNotSupported(rpc: string): ConnectError {
  return new ConnectError(`${TIKTOK_NOT_SUPPORTED} (${rpc})`, Code.Unimplemented);
}

/** The routes — `tabs` unused until a reader exists. */
export function tiktokOrderRoutes(_tabs: BackgroundTabs = extensionTabs): (router: ConnectRouter) => ConnectRouter {
  return (router) =>
    router.service(TiktokOrderService, {
      async shopIdentity() {
        throw tiktokNotSupported("ShopIdentity");
      },
      async orderInfo() {
        throw tiktokNotSupported("OrderInfo");
      },
      async extractOrderList() {
        throw tiktokNotSupported("ExtractOrderList");
      },
    });
}
