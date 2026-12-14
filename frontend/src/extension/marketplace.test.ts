import { describe, expect, it } from "vitest";

import { isSellerCentreUrl } from "./services/shopeeOrder";
import { SHOPEE_SELLER_HOSTS, TIKTOK_SELLER_HOST, TIKTOK_SELLER_HOSTS, TIKTOK_UNCONFIRMED_HOSTS, marketplaceOfUrl } from "./marketplace";

// WHICH SELLER CENTRE A TAB SHOWS (the-panel-also-reads-tiktok-shop): the panel picks its view by `marketplaceOfUrl` —
// Shopee's tabs as before, TikTok's (one host confirmed by the probe, two not) the TikTok view, anything else neither.

const SHOPEE_PAGES = [
  "https://seller.shopee.co.id/",
  "https://seller.shopee.co.id/portal/sale/order/123456789",
  "https://seller.shopee.co.id/portal/sale/order?type=toship",
  "https://seller.shopee.co.id/portal/finance/wallet/shopeepay",
];

describe("marketplaceOfUrl", () => {
  it("reads Shopee Seller Centre's pages as shopee — the same pages the panel has always read (isSellerCentreUrl)", () => {
    for (const url of SHOPEE_PAGES) {
      expect(marketplaceOfUrl(url)).toBe("shopee");
      expect(isSellerCentreUrl(url)).toBe(true);
    }
    expect(SHOPEE_SELLER_HOSTS).toEqual(["seller.shopee.co.id"]);
  });

  it("reads every TikTok Shop Seller Center host of the ONE list as tiktok — any page of it", () => {
    expect(TIKTOK_SELLER_HOSTS).toEqual(["seller-id.tokopedia.com", "seller-id.tiktok.com", "seller.tiktokshop.com"]);
    for (const host of TIKTOK_SELLER_HOSTS) {
      expect(marketplaceOfUrl(`https://${host}/`)).toBe("tiktok");
      expect(marketplaceOfUrl(`https://${host}/order?tab=all#top`)).toBe("tiktok");
    }
  });

  it("holds the probe's host as the ONE confirmed host, first in the list; the other two stay unconfirmed", () => {
    expect(TIKTOK_SELLER_HOST).toBe("seller-id.tokopedia.com");
    expect(TIKTOK_SELLER_HOSTS[0]).toBe(TIKTOK_SELLER_HOST);
    expect(TIKTOK_UNCONFIRMED_HOSTS).toEqual(["seller-id.tiktok.com", "seller.tiktokshop.com"]);
    expect(TIKTOK_UNCONFIRMED_HOSTS).not.toContain(TIKTOK_SELLER_HOST);
    expect(marketplaceOfUrl(`https://${TIKTOK_SELLER_HOST}/order/detail?order_no=1&shop_region=ID`)).toBe("tiktok");
  });

  it("reads a host in capitals as the host", () => {
    expect(marketplaceOfUrl("https://Seller.Shopee.co.id/portal/sale/order")).toBe("shopee");
    expect(marketplaceOfUrl("https://SELLER-ID.TIKTOK.COM/")).toBe("tiktok");
  });

  it("reads anything else as neither — another site, a lookalike host, plain http, a malformed or missing address", () => {
    for (const url of [
      undefined,
      "",
      "not a url",
      "chrome://extensions/",
      "https://shopee.co.id/",
      "https://www.tiktok.com/@shop",
      "https://seller.shopee.co.id.example.com/",
      "https://evil-seller.shopee.co.id/",
      "https://seller-id.tiktok.com.example.com/",
      "http://seller.shopee.co.id/",
      "http://seller-id.tiktok.com/",
      "http://localhost:5174/",
    ]) {
      expect(marketplaceOfUrl(url)).toBeUndefined();
    }
  });
});
