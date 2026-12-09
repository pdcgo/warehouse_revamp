import type { ConnectRouter } from "@connectrpc/connect";

import { TiktokSettlementService } from "../../gen/san_warehouse_extension/tiktok/v1/tiktok_settlement_pb";
import { extensionTabs } from "../platform";
import type { BackgroundTabs } from "../platform";
import { tiktokNotSupported } from "./tiktokOrder";

// TIKTOK SHOP'S SETTLEMENT SERVICE, AS THE SERVICE WORKER SERVES IT — the skeleton, as services/tiktokOrder.ts says:
// served beside ShopeeSettlementService (its dev-copy page global `window.tiktokSettlementServiceClient`), every call
// answering `unimplemented` ("TikTok Shop belum didukung") until the finance reader of step 5 is built.

/** The routes — `tabs` unused until a reader exists. */
export function tiktokSettlementRoutes(_tabs: BackgroundTabs = extensionTabs): (router: ConnectRouter) => ConnectRouter {
  return (router) =>
    router.service(TiktokSettlementService, {
      async extractSettlementList() {
        throw tiktokNotSupported("ExtractSettlementList");
      },
    });
}
