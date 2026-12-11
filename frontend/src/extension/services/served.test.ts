import { createConnectRouter } from "@connectrpc/connect";
import { describe, expect, it } from "vitest";

import { AppService } from "../../gen/warehouse/app/v1/app_pb";
import { ShopeeOrderService } from "../../gen/san_warehouse_extension/shopee/v1/shopee_order_pb";
import { ShopeeSettlementService } from "../../gen/san_warehouse_extension/shopee/v1/shopee_settlement_pb";
import { TiktokOrderService } from "../../gen/san_warehouse_extension/tiktok/v1/tiktok_order_pb";
import { TiktokSettlementService } from "../../gen/san_warehouse_extension/tiktok/v1/tiktok_settlement_pb";
import type { BackgroundTabs } from "../platform";
import { clientGlobalName, clientTable } from "../serviceClients/protocol";
import { servedRoutes } from "./routes";
import { SERVED_SERVICES } from "./served";

// THE ONE LIST (services/served.ts): the service worker serves exactly SERVED_SERVICES, and the dev copy gives each its
// own page global, `window.<service>Client`, with its RPCs by proto name — so two served services must never map to
// one global name (the-dev-copy-puts-serviceclient-in-the-page; the owner's name: window.shopeeOrderServiceClient).

/** Tabs that are never opened: these tests register the routes and call nothing. */
const noTabs: BackgroundTabs = {
  open: () => Promise.reject(new Error("no tab in this test")),
  find: () => Promise.reject(new Error("no tab in this test")),
  loaded: () => Promise.reject(new Error("no tab in this test")),
  run: () => Promise.reject(new Error("no tab in this test")),
  close: () => Promise.resolve(),
};

describe("the served services", () => {
  it("are Shopee's two services, then TikTok Shop's two (the skeleton, #312) today", () => {
    expect(SERVED_SERVICES.map((s) => s.typeName)).toEqual([
      "san_warehouse_extension.shopee.v1.ShopeeOrderService",
      "san_warehouse_extension.shopee.v1.ShopeeSettlementService",
      "san_warehouse_extension.tiktok.v1.TiktokOrderService",
      "san_warehouse_extension.tiktok.v1.TiktokSettlementService",
    ]);
  });

  it("each get a page global named from the descriptor — ShopeeOrderService → shopeeOrderServiceClient, its RPCs on it", () => {
    const table = clientTable(SERVED_SERVICES);
    const client = table.get("shopeeOrderServiceClient");

    expect(clientGlobalName(ShopeeOrderService)).toBe("shopeeOrderServiceClient");
    expect([...table.keys()]).toEqual([
      "shopeeOrderServiceClient",
      "shopeeSettlementServiceClient",
      "tiktokOrderServiceClient",
      "tiktokSettlementServiceClient",
    ]);
    expect(client?.service).toBe(ShopeeOrderService);
    expect([...(client?.methods.keys() ?? [])]).toEqual(["OrderInfo", "ExtractOrderList", "ShopUsername"]);
    expect(client?.methods.get("OrderInfo")?.method.localName).toBe("orderInfo");
    expect(client?.methods.get("OrderInfo")?.defaultsToPageUrl).toBe(true);
    // ExtractOrderList (#259) is there by itself — served, so on the page: called bare on the list page, it reads that page.
    expect(client?.methods.get("ExtractOrderList")?.method.localName).toBe("extractOrderList");
    expect(client?.methods.get("ExtractOrderList")?.defaultsToPageUrl).toBe(true);
    // ShopUsername (#261) is there by itself too — its request has no url: called bare, it sends {}.
    expect(client?.methods.get("ShopUsername")?.method.localName).toBe("shopUsername");
    expect(client?.methods.get("ShopUsername")?.defaultsToPageUrl).toBe(false);
  });

  it("give ShopeeSettlementService (#276) its own global by itself — shopeeSettlementServiceClient.ExtractSettlementList", () => {
    const settlement = clientTable(SERVED_SERVICES).get("shopeeSettlementServiceClient");

    expect(clientGlobalName(ShopeeSettlementService)).toBe("shopeeSettlementServiceClient");
    expect(settlement?.service).toBe(ShopeeSettlementService);
    expect([...(settlement?.methods.keys() ?? [])]).toEqual(["ExtractSettlementList"]);
    expect(settlement?.methods.get("ExtractSettlementList")?.method.localName).toBe("extractSettlementList");
    // Its request has no url: called bare, it sends {} — this month of the wallet, both ways.
    expect(settlement?.methods.get("ExtractSettlementList")?.defaultsToPageUrl).toBe(false);
  });

  it("give TikTok Shop's services (#312) their own globals by themselves — tiktokOrderServiceClient, tiktokSettlementServiceClient", () => {
    const table = clientTable(SERVED_SERVICES);
    const order = table.get("tiktokOrderServiceClient");
    const settlement = table.get("tiktokSettlementServiceClient");

    expect(clientGlobalName(TiktokOrderService)).toBe("tiktokOrderServiceClient");
    expect(clientGlobalName(TiktokSettlementService)).toBe("tiktokSettlementServiceClient");
    expect(order?.service).toBe(TiktokOrderService);
    expect([...(order?.methods.keys() ?? [])]).toEqual(["ShopIdentity", "OrderInfo", "ExtractOrderList"]);
    // The requests take what Shopee's take: an address for the order and the list, nothing for the shop.
    expect(order?.methods.get("ShopIdentity")?.defaultsToPageUrl).toBe(false);
    expect(order?.methods.get("OrderInfo")?.defaultsToPageUrl).toBe(true);
    expect(order?.methods.get("ExtractOrderList")?.defaultsToPageUrl).toBe(true);
    expect(settlement?.service).toBe(TiktokSettlementService);
    expect([...(settlement?.methods.keys() ?? [])]).toEqual(["ExtractSettlementList", "ExtractSettlementDetail"]);
    expect(settlement?.methods.get("ExtractSettlementList")?.defaultsToPageUrl).toBe(false);
    expect(settlement?.methods.get("ExtractSettlementDetail")?.defaultsToPageUrl).toBe(false);
  });

  it("never map two services to the same global name", () => {
    const names = SERVED_SERVICES.map(clientGlobalName);

    expect(new Set(names).size).toBe(names.length);
    expect(() => clientTable(SERVED_SERVICES)).not.toThrow();
    expect(() => clientTable([ShopeeOrderService, ShopeeOrderService])).toThrow(
      /ShopeeOrderService and san_warehouse_extension\.shopee\.v1\.ShopeeOrderService would both be window\.shopeeOrderServiceClient/,
    );
  });

  it("are exactly what the service worker's routes serve — every RPC of each", () => {
    const router = servedRoutes(noTabs)(createConnectRouter());
    const served = router.handlers.map((h) => `${h.service.typeName}/${h.method.name}`);
    const listed = SERVED_SERVICES.flatMap((s) => s.methods.map((m) => `${s.typeName}/${m.name}`));

    expect(served).toEqual(listed);
  });

  it("a listed service with no implementation stops the routes, naming it", () => {
    expect(() => servedRoutes(noTabs, [ShopeeOrderService, AppService])(createConnectRouter())).toThrow(
      /warehouse\.app\.v1\.AppService is in SERVED_SERVICES but has no implementation/,
    );
  });
});
