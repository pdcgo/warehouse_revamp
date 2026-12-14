import { create } from "@bufbuild/protobuf";
import { describe, expect, it } from "vitest";

import { TiktokOrderSchema } from "../../gen/san_warehouse_extension/tiktok/v1/tiktok_order_pb";
import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import { EXTENSION_SOURCE } from "../platform";
import { draftPushOf } from "../shopee/draftPush";
import type { ShopeeOrderRead } from "../shopee/types";
import { tiktokBuyerHidden, tiktokOrderOf, tiktokOrderReadOf } from "./orders";
import { TIKTOK_ORDERED_AT, TIKTOK_SHIP_BY, tiktokMainOrder, tiktokShippedOrder } from "./sampleOrders";
import type { TiktokMainOrder } from "./orderReader";

// KIRIM ON A TIKTOK SHOP ORDER (the-panel-also-reads-tiktok-shop, step 3 — #309): the order Seller Center gave, through
// the REAL mapping and the wire (OrderInfo's TiktokOrder), drawn as the panel's order view, pushed as Shopee's push is
// (shopee/draftPush.ts) — TikTok's order number, its resi, the region levels it shows plain, and nothing of the buyer
// TikTok hides (TikTok refused to unmask it: step 3's probe — the owner's A, falling back to B). Made-up values only.

const ID = "500000000000000001";
// The panel on a TikTok Shop tab: its pushes say so (an-extension-draft-carries-its-marketplace).
const TARGET = { teamId: 12n, shopId: 25n, warehouseId: 11n, shipmentChannelId: 92n, marketplace: Marketplace.TIKTOK } as const;

/** A main_order as the panel draws it: mapped (tiktok/orders.ts), sent over the wire, read back as the view. */
function viewOf(order: TiktokMainOrder): ShopeeOrderRead {
  const mapped = tiktokOrderOf(order);
  if (mapped === undefined) {
    throw new Error("the sample order has no id");
  }

  return tiktokOrderReadOf(create(TiktokOrderSchema, mapped));
}

describe("Kirim on a TikTok order — the push", () => {
  it("sends a shipped order: its number, lines, total, dates, channel, resi and the two plain region levels — no buyer", () => {
    expect(draftPushOf(viewOf(tiktokShippedOrder(ID)), TARGET)).toEqual({
      teamId: 12n,
      source: EXTENSION_SOURCE,
      externalId: ID,
      shopId: 25n,
      warehouseId: 11n,
      // Masked on every TikTok order, and never unmasked: sent empty, for CS to fill in.
      customerName: "",
      customerPhone: "",
      buyerUsername: "",
      // The provinsi and the kabupaten as TikTok writes them; the street, the kecamatan and the desa masked → empty; no
      // postcode (TikTok's address carries none). The form's region match reads these names as any draft's.
      address: { addressLine: "", desaName: "", kecamatanName: "", kabupatenName: "Kab. Contoh", provinsiName: "Jawa Timur", kodePos: "" },
      items: [
        { externalSku: "", externalName: "Kaos Polos Katun Combed 30s — Hitam, L", quantity: 2, unitPrice: 45000 },
        { externalSku: "", externalName: "Topi Kanvas", quantity: 1, unitPrice: 44000 },
      ],
      platformCreatedAtUnix: BigInt(TIKTOK_ORDERED_AT),
      platformShipmentDeadlineUnix: BigInt(TIKTOK_SHIP_BY),
      platformTotal: 134000,
      shipmentChannelId: 92n,
      // The tab it was read on — the order form opened from the draft starts with TikTok Shop picked.
      marketplace: Marketplace.TIKTOK,
      receiptCode: "JX0000000001",
    });
  });

  it("leaves the resi OUT for an order TikTok has not shipped — the draft keeps the one it holds", () => {
    const push = draftPushOf(viewOf(tiktokMainOrder(ID, 101)), TARGET);

    expect(push.externalId).toBe(ID);
    expect("receiptCode" in push).toBe(false);
    expect(push.platformShipmentDeadlineUnix).toBe(0n);
  });

  it("sends what TikTok shows plain — a recipient, a phone, a street and all four levels, when it gives them", () => {
    const plain = tiktokMainOrder(ID, 101, {
      buyer_info_module: {
        buyer_nickname: "pembeli.contoh",
        shipping_address: {
          items: [
            { key: "name", value: "Budi Contoh" },
            { key: "plain_phone", value: "081200000001" },
            { key: "address", value: "Jl. Contoh No. 1" },
            { key: "address_detail", value: "RT 01 RW 02" },
          ],
          districts: [{ name: "Jawa Timur" }, { name: "Kab. Contoh" }, { name: "Contoh Kidul" }, { name: "Desa Contoh" }],
        },
      },
    });
    const push = draftPushOf(viewOf(plain), TARGET);

    expect(push.customerName).toBe("Budi Contoh");
    expect(push.customerPhone).toBe("081200000001");
    expect(push.buyerUsername).toBe("pembeli.contoh");
    expect(push.address).toEqual({
      addressLine: "Jl. Contoh No. 1, RT 01 RW 02",
      desaName: "Desa Contoh",
      kecamatanName: "Contoh Kidul",
      kabupatenName: "Kab. Contoh",
      provinsiName: "Jawa Timur",
      kodePos: "",
    });
  });
});

describe("tiktokBuyerHidden — the send area's one line", () => {
  const full: ShopeeOrderRead = {
    orderSn: ID,
    customerName: "Budi Contoh",
    customerPhone: "081200000001",
    address: { line: "Jl. Contoh No. 1", desa: "Desa Contoh", kecamatan: "Contoh Kidul", kabupaten: "Kab. Contoh", provinsi: "Jawa Timur" },
    lines: [],
  };

  it("is said for TikTok's masked order — the buyer, the phone, the street, the kecamatan and the desa all hidden", () => {
    expect(tiktokBuyerHidden(viewOf(tiktokShippedOrder(ID)))).toBe(true);
  });

  it("is not said when every part is shown — the nickname is not counted", () => {
    expect(tiktokBuyerHidden(full)).toBe(false);
    expect(tiktokBuyerHidden({ ...full, buyerUsername: undefined })).toBe(false);
  });

  it("is said when any ONE of the five parts is missing or blank", () => {
    expect(tiktokBuyerHidden({ ...full, customerName: undefined })).toBe(true);
    expect(tiktokBuyerHidden({ ...full, customerPhone: " " })).toBe(true);
    expect(tiktokBuyerHidden({ ...full, address: { ...full.address, line: undefined } })).toBe(true);
    expect(tiktokBuyerHidden({ ...full, address: { ...full.address, kecamatan: "" } })).toBe(true);
    expect(tiktokBuyerHidden({ ...full, address: { ...full.address, desa: undefined } })).toBe(true);
    expect(tiktokBuyerHidden({ ...full, address: undefined })).toBe(true);
  });
});
