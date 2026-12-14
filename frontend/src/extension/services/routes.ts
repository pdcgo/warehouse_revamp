import type { DescService } from "@bufbuild/protobuf";
import type { ConnectRouter } from "@connectrpc/connect";

import { ShopeeOrderService } from "../../gen/san_warehouse_extension/shopee/v1/shopee_order_pb";
import { ShopeeSettlementService } from "../../gen/san_warehouse_extension/shopee/v1/shopee_settlement_pb";
import { TiktokOrderService } from "../../gen/san_warehouse_extension/tiktok/v1/tiktok_order_pb";
import { TiktokSettlementService } from "../../gen/san_warehouse_extension/tiktok/v1/tiktok_settlement_pb";
import { extensionTabs } from "../platform";
import type { BackgroundTabs } from "../platform";
import { SERVED_SERVICES } from "./served";
import { shopeeOrderRoutes } from "./shopeeOrder";
import { shopeeSettlementRoutes } from "./shopeeSettlement";
import { tiktokOrderRoutes } from "./tiktokOrder";
import { tiktokSettlementRoutes } from "./tiktokSettlement";

// THE SERVICE WORKER'S ROUTES — every service of SERVED_SERVICES (services/served.ts, the ONE list) with its
// implementation: `serveServiceWorker` (entries/background/main.ts) and the dev copy's San Remote link
// (entries/background/dev.ts) serve these, unit tests run them under `createRouterTransport`. A service is served only
// when it is in SERVED_SERVICES — which is also what gives it its page global in the dev copy
// (`window.shopeeOrderServiceClient`, serviceClients/).

type Implementation = (tabs: BackgroundTabs) => (router: ConnectRouter) => ConnectRouter;

/** Each service's implementation, by its descriptor. */
const IMPLEMENTATIONS: ReadonlyMap<DescService, Implementation> = new Map<DescService, Implementation>([
  [ShopeeOrderService, shopeeOrderRoutes],
  [ShopeeSettlementService, shopeeSettlementRoutes],
  // TikTok Shop's: ShopIdentity is read (#307); its other calls answer `unimplemented` until built (services/tiktokOrder.ts).
  [TiktokOrderService, tiktokOrderRoutes],
  [TiktokSettlementService, tiktokSettlementRoutes],
]);

/** The routes of `services` (SERVED_SERVICES), reading tabs through `tabs` — Chrome's in the worker, a fake in a story.
 *  A listed service with no implementation stops the worker at once, naming it. */
export function servedRoutes(
  tabs: BackgroundTabs = extensionTabs,
  services: readonly DescService[] = SERVED_SERVICES,
): (router: ConnectRouter) => ConnectRouter {
  return (router) => {
    for (const service of services) {
      const implementation = IMPLEMENTATIONS.get(service);

      if (implementation === undefined) {
        throw new Error(`services/routes.ts: ${service.typeName} is in SERVED_SERVICES but has no implementation`);
      }

      implementation(tabs)(router);
    }

    return router;
  };
}
