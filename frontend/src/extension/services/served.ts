import type { DescService } from "@bufbuild/protobuf";

import { ShopeeOrderService } from "../../gen/san_warehouse_extension/shopee/v1/shopee_order_pb";
import { ShopeeSettlementService } from "../../gen/san_warehouse_extension/shopee/v1/shopee_settlement_pb";
import { TiktokOrderService } from "../../gen/san_warehouse_extension/tiktok/v1/tiktok_order_pb";
import { TiktokSettlementService } from "../../gen/san_warehouse_extension/tiktok/v1/tiktok_settlement_pb";

// THE SERVICES THE EXTENSION'S SERVICE WORKER SERVES — the ONE list. Two readers:
//   services/routes.ts   `servedRoutes()`: the worker serves exactly these (entries/background/main.ts, and the dev
//                        copy's San Remote link, which announces them to the hub)
//   serviceClients/      the DEV copy's page clients: one `window.<service>Client` per service, named from its
//                        descriptor (ShopeeOrderService → `window.shopeeOrderServiceClient`, ShopeeSettlementService →
//                        `window.shopeeSettlementServiceClient`), its RPCs by proto name
//                        (the-dev-copy-puts-serviceclient-in-the-page, docs/technical/frontend/san_warehouse_extension_decision.md)
// So a service added here is served AND callable from a Seller Centre / localhost page's console as its own global, with
// nothing else to list. Two served services must never map to one global name: services/served.test.ts fails, and
// `clientTable` refuses it.
//
// ⚠ DESCRIPTORS ONLY: the dev copy's MAIN-world content script bundles this file into the page, so it must never reach
// the routes, Chrome, or the app's code.
//
// TikTok Shop's two services sit beside Shopee's (the-panel-also-reads-tiktok-shop) — served, so their page globals are
// `window.tiktokOrderServiceClient` and `window.tiktokSettlementServiceClient` — built in steps: ShopIdentity reads the
// open shop (#307), every other call answers `unimplemented` until its reader is built (services/tiktokOrder.ts).
export const SERVED_SERVICES: readonly DescService[] = [
  ShopeeOrderService,
  ShopeeSettlementService,
  TiktokOrderService,
  TiktokSettlementService,
];
