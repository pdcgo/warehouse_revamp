import { Code, ConnectError, createClient, createRouterTransport } from "@connectrpc/connect";
import { describe, expect, it } from "vitest";

import { TiktokOrderService } from "../../gen/san_warehouse_extension/tiktok/v1/tiktok_order_pb";
import { TiktokSettlementService } from "../../gen/san_warehouse_extension/tiktok/v1/tiktok_settlement_pb";
import type { BackgroundTabs } from "../platform";
import { servedRoutes } from "./routes";
import { TIKTOK_NOT_SUPPORTED } from "./tiktokOrder";

// TIKTOK SHOP'S SKELETON (the-panel-also-reads-tiktok-shop, its 🔄 *The skeleton first — no TikTok account yet*): the
// service worker serves TiktokOrderService and TiktokSettlementService through the SAME routes the worker serves.
// ShopIdentity is built (step 1, #307 — tiktokShopIdentity.test.ts), and so are OrderInfo and ExtractOrderList (step 2,
// #308 — tiktokOrders.test.ts) and TiktokSettlementService's two reads (step 5, #311 — tiktokSettlement.test.ts):
// served by the same routes, each refuses what is not its ask before any tab.

/** Tabs that fail any use — and count it: a TikTok call must not touch one. */
function untouchedTabs(): { tabs: BackgroundTabs; used: string[] } {
  const used: string[] = [];
  const refuse = (what: string) => () => {
    used.push(what);

    return Promise.reject(new Error(`no tab in this test (${what})`));
  };
  const tabs: BackgroundTabs = {
    open: refuse("open"),
    find: refuse("find"),
    loaded: refuse("loaded"),
    run: refuse("run"),
    close: () => {
      used.push("close");

      return Promise.resolve();
    },
  };

  return { tabs, used };
}

/** The call's error, or a failure when it answered. */
async function refusal(call: () => Promise<unknown>): Promise<ConnectError> {
  try {
    await call();
  } catch (err) {
    return ConnectError.from(err);
  }

  throw new Error("the call answered — it must refuse");
}

describe("TikTok Shop's services (the skeleton's calls not built yet)", () => {
  it("serve TiktokOrderService's OrderInfo and ExtractOrderList — built (#308): what is not their page is refused before any tab", async () => {
    const { tabs, used } = untouchedTabs();
    const client = createClient(TiktokOrderService, createRouterTransport(servedRoutes(tabs)));
    const shopee = "https://seller.shopee.co.id/portal/sale/order/123456789";

    for (const call of [() => client.orderInfo({ url: shopee }), () => client.extractOrderList({ url: shopee })]) {
      const err = await refusal(call);

      expect(err.code).toBe(Code.InvalidArgument);
    }
    expect(TIKTOK_NOT_SUPPORTED).toBe("TikTok Shop belum didukung");
    expect(used).toEqual([]);
  });

  it("serve TiktokSettlementService's ExtractSettlementList and ExtractSettlementDetail — built (#311): a malformed ask is refused before any tab", async () => {
    const { tabs, used } = untouchedTabs();
    const client = createClient(TiktokSettlementService, createRouterTransport(servedRoutes(tabs)));

    for (const call of [
      () => client.extractSettlementList({ startDate: "2026-12-08", endDate: "2026-12-01" }),
      () => client.extractSettlementDetail({ ids: [] }),
    ]) {
      const err = await refusal(call);

      expect(err.code).toBe(Code.InvalidArgument);
    }
    expect(used).toEqual([]);
  });
});
