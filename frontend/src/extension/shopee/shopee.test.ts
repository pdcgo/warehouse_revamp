import { describe, expect, it } from "vitest";

import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import { matchChannel } from "./courier";
import { draftPushOf, lineTitle, resiOf } from "./draftPush";
import { isShopeeOrderUrl, panelPageFor, shopeeOrderIdFromUrl } from "./types";

// Made-up values only — this repo is public.
const channels = [
  { id: 91n, code: "jne", name: "JNE" },
  { id: 92n, code: "jnt", name: "J&T" },
  { id: 93n, code: "sicepat", name: "SiCepat" },
];

describe("matchChannel", () => {
  it("maps Shopee's courier text onto our channel by name or code", () => {
    expect(matchChannel("J&T Express", channels)).toBe(92n);
    expect(matchChannel("JNE Reguler", channels)).toBe(91n);
    expect(matchChannel("SiCepat REG", channels)).toBe(93n);
  });

  it("answers 0n — not matched — for a courier we have no channel for, or no text", () => {
    expect(matchChannel("SPX Standard", channels)).toBe(0n);
    expect(matchChannel(undefined, channels)).toBe(0n);
    expect(matchChannel("  ", channels)).toBe(0n);
  });

  it("takes the longest match when two channels are found", () => {
    expect(matchChannel("JNE Trucking", [...channels, { id: 95n, code: "jnetrucking", name: "JNE Trucking" }])).toBe(95n);
  });
});

describe("draftPushOf", () => {
  const target = { teamId: 12n, shopId: 21n, warehouseId: 11n, shipmentChannelId: 92n, marketplace: Marketplace.SHOPEE } as const;

  // The draft carries its marketplace (an-extension-draft-carries-its-marketplace): the panel's tab, on every push.
  it("carries the panel's marketplace — SHOPEE from a Shopee tab, TIKTOK from a TikTok Shop tab", () => {
    expect(draftPushOf({ orderSn: "261202SWX0007", lines: [] }, target).marketplace).toBe(Marketplace.SHOPEE);
    expect(draftPushOf({ orderSn: "261202SWX0007", lines: [] }, { ...target, marketplace: Marketplace.TIKTOK }).marketplace).toBe(
      Marketplace.TIKTOK,
    );
  });

  it("carries the source, the order number and what the page showed", () => {
    const push = draftPushOf(
      {
        orderSn: " 261202SWX0001 ",
        buyerUsername: "pembeli.contoh",
        customerName: "Budi Contoh",
        customerPhone: "0812-0000-0000",
        address: { line: "Jl. Contoh No. 1", kecamatan: "Kebayoran Baru", provinsi: "DKI Jakarta" },
        lines: [{ name: "Kaos Polos", variation: "Hitam, L", quantity: 2, unitPrice: 45000 }],
        platformTotal: 98000,
        orderedAt: 1796000000,
        shipBy: 1796200000,
        courier: "J&T Express",
      },
      target,
    );

    expect(push.source).toBe("san-warehouse-extension");
    expect(push.externalId).toBe("261202SWX0001");
    expect(push.teamId).toBe(12n);
    expect(push.shopId).toBe(21n);
    expect(push.warehouseId).toBe(11n);
    expect(push.shipmentChannelId).toBe(92n);
    expect(push.items).toEqual([{ externalSku: "", externalName: "Kaos Polos — Hitam, L", quantity: 2, unitPrice: 45000 }]);
    expect(push.address?.kecamatanName).toBe("Kebayoran Baru");
    expect(push.platformCreatedAtUnix).toBe(1796000000n);
    expect(push.platformShipmentDeadlineUnix).toBe(1796200000n);
  });

  it("sends what the page did not show as not seen — never blocking", () => {
    const push = draftPushOf({ orderSn: "261202SWX0002", lines: [{}] }, { ...target, shipmentChannelId: 0n });

    expect(push.customerPhone).toBe("");
    expect(push.address).toBeUndefined();
    expect(push.platformTotal).toBe(0);
    expect(push.platformCreatedAtUnix).toBe(0n);
    expect(push.items).toEqual([{ externalSku: "", externalName: "", quantity: 0, unitPrice: 0 }]);
    expect(push.shipmentChannelId).toBe(0n);
  });

  it("writes a line's variation after its title", () => {
    expect(lineTitle({ name: "Tas", variation: "Cokelat" })).toBe("Tas — Cokelat");
    expect(lineTitle({ name: "Tas" })).toBe("Tas");
    expect(lineTitle({ variation: "Cokelat" })).toBe("Cokelat");
  });

  // The draft carries the resi after all (owner A): Kirim and Perbarui Draf — the same push — send it.
  it("carries the resi — the first package with a number, trimmed; a blank number is passed over", () => {
    const push = draftPushOf(
      {
        orderSn: "261202SWX0003",
        lines: [],
        tracking: [
          { number: "   " },
          { number: " SWX00000000009T ", latest: "Paket sedang diantar" },
          { number: "SWX00000000010T" },
        ],
      },
      target,
    );

    expect(push.receiptCode).toBe("SWX00000000009T");
    expect(JSON.stringify(push, (_key, value: unknown) => (typeof value === "bigint" ? value.toString() : value))).not.toContain("Paket");
    expect(resiOf({ orderSn: "261202SWX0004", lines: [], tracking: [{ number: "SWX00000000011T" }, { number: "SWX00000000012T" }] })).toBe(
      "SWX00000000011T",
    );
  });

  it("leaves the resi OUT when Shopee showed none — never \"\", so the draft keeps its own", () => {
    for (const tracking of [undefined, [], [{ number: "" }, { number: "  " }]]) {
      const push = draftPushOf({ orderSn: "261202SWX0005", lines: [], tracking }, target);

      expect(push.receiptCode).toBeUndefined();
      expect("receiptCode" in push).toBe(false);
      expect(resiOf({ orderSn: "261202SWX0005", lines: [], tracking })).toBeUndefined();
    }
  });

  // The draft carries the label file too (the-panel-uploads-the-label-file, owner A): handed → sent as it is.
  it("carries the label file the panel hands — an empty one too (it clears); none handed → left OUT", () => {
    const file = { documentId: "doc-41", filename: "label.pdf", mimeType: "application/pdf" };
    const withFile = draftPushOf({ orderSn: "261202SWX0006", lines: [] }, target, file);
    const cleared = draftPushOf({ orderSn: "261202SWX0006", lines: [] }, target, { documentId: "", filename: "", mimeType: "" });
    const without = draftPushOf({ orderSn: "261202SWX0006", lines: [] }, target);

    expect(withFile.receipt).toEqual(file);
    expect(cleared.receipt).toEqual({ documentId: "", filename: "", mimeType: "" });
    expect("receipt" in without).toBe(false);
  });

  // The order's income breakdown (an-order-carries-its-marketplace-deductions, owner A 2026-12-22): only what OrderInfo
  // answered — it answers one only past the guard (incomeBreakdown.test.ts) — and nothing else.
  it("carries the income breakdown OrderInfo read — the subtotal, each line's words, code and signed amount, the total", () => {
    const income = {
      subTotal: 100_000,
      deductions: [
        { name: "Biaya Platform", code: "PLATFORM_FEES", amount: -8_000 },
        { name: "Voucher & Subsidi", code: "REBATE_AND_VOUCHER", amount: 1_000 },
      ],
      total: 93_000,
    };
    const push = draftPushOf({ orderSn: "261202SWX0008", lines: [], income }, target);

    expect(push.incomeBreakdown).toEqual(income);
    expect(push.incomeBreakdown).not.toBe(income);
  });

  it("leaves the income breakdown OUT when the read carries none — so the draft keeps its own, as before", () => {
    const push = draftPushOf({ orderSn: "261202SWX0009", lines: [] }, target);

    expect("incomeBreakdown" in push).toBe(false);
  });
});

describe("the Shopee order page", () => {
  it("is recognised by its Seller Centre address", () => {
    expect(isShopeeOrderUrl("https://seller.shopee.co.id/portal/sale/order/123456789")).toBe(true);
    expect(isShopeeOrderUrl("https://seller.shopee.co.id/portal/sale/order")).toBe(false);
    expect(isShopeeOrderUrl("https://shopee.co.id/product/1/2")).toBe(false);
    expect(isShopeeOrderUrl(undefined)).toBe(false);
    expect(panelPageFor("https://example.test/")).toEqual({ kind: "other" });
  });

  it("gives its id — the URL's digits, exact — also with a query string, a further path or a hash", () => {
    expect(shopeeOrderIdFromUrl("https://seller.shopee.co.id/portal/sale/order/123456789")).toBe("123456789");
    expect(shopeeOrderIdFromUrl("https://seller.shopee.co.id/portal/sale/order/123456789?type=all&tab=1")).toBe("123456789");
    expect(shopeeOrderIdFromUrl("https://seller.shopee.co.id/portal/sale/order/123456789/detail")).toBe("123456789");
    expect(shopeeOrderIdFromUrl("https://seller.shopee.co.id/portal/sale/order/123456789#top")).toBe("123456789");
    // Never parsed as a number: a leading zero and a 20-digit id come back as they are.
    expect(shopeeOrderIdFromUrl("https://seller.shopee.co.id/portal/sale/order/00012345678901234567")).toBe("00012345678901234567");
  });

  it("gives no id for any other address", () => {
    expect(shopeeOrderIdFromUrl("https://seller.shopee.co.id/portal/product/123456789")).toBeUndefined();
    expect(shopeeOrderIdFromUrl("https://seller.shopee.co.id/portal/sale/order/")).toBeUndefined();
    expect(shopeeOrderIdFromUrl("https://seller.shopee.co.id/portal/sale/order/12345abc")).toBeUndefined();
    expect(shopeeOrderIdFromUrl("http://seller.shopee.co.id/portal/sale/order/123456789")).toBeUndefined();
    expect(shopeeOrderIdFromUrl("https://seller.shopee.co.id.evil.test/portal/sale/order/123456789")).toBeUndefined();
    expect(shopeeOrderIdFromUrl("https://shopee.co.id/portal/sale/order/123456789")).toBeUndefined();
    expect(shopeeOrderIdFromUrl("")).toBeUndefined();
    expect(shopeeOrderIdFromUrl(undefined)).toBeUndefined();
    expect(isShopeeOrderUrl("https://seller.shopee.co.id/portal/sale/order/12345abc")).toBe(false);
  });
});
