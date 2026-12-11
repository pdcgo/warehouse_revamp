import { create } from "@bufbuild/protobuf";
import { describe, expect, it, vi } from "vitest";

import { TiktokOrderSchema } from "../../../gen/san_warehouse_extension/tiktok/v1/tiktok_order_pb";
import { Marketplace } from "../../../gen/warehouse/marketplace/v1/marketplace_pb";
import { OrderDraftSchema } from "../../../gen/warehouse/selling/v1/order_draft_pb";
import { fakeLocalStore } from "../../localStoreFake";
import { draftPushOf } from "../../shopee/draftPush";
import type { ShopeeOrderRead } from "../../shopee/types";
import { tiktokOrderOf, tiktokOrderReadOf } from "../../tiktok/orders";
import { tiktokShippedOrder } from "../../tiktok/sampleOrders";
import {
  NO_ADDRESS,
  addressLineOf,
  buyerIsSet,
  buyerKey,
  buyerOfDraft,
  buyerOfRead,
  changedFields,
  draftUpdateOf,
  hasTyped,
  parseTypedBuyer,
  pushReadOf,
  readAddressLineOf,
  readTypedBuyer,
  sameAddress,
  shownBuyerOf,
  shownDraftBuyerOf,
  shownValue,
  tiktokHiddenLineDue,
  withTyped,
  writeTypedBuyer,
} from "./buyerEntry";
import type { Buyer, TypedBuyer } from "./buyerEntry";

// THE BUYER, FILLED IN BY HAND (the-panel-fills-in-the-buyer-by-hand) — the rules behind the order card's *Isi data
// pembeli*, in Node, over the fake chrome storage (localStoreFake.ts stands in for chrome.storage.session) and the REAL
// push mapping (shopee/draftPush.ts) and TikTok mapping (tiktok/orders.ts). Made-up values only.

const SN = "261202SWXA0001";

/** A Shopee order as the panel reads it — Shopee shows no desa. */
const shopeeRead: ShopeeOrderRead = {
  orderSn: SN,
  buyerUsername: "pembeli.contoh",
  customerName: "Budi Contoh",
  customerPhone: "0812 0000 0001",
  address: { line: "Jl. Contoh Raya No. 12", kecamatan: "Sukajadi", kabupaten: "Kota Bandung", provinsi: "Jawa Barat", kodePos: "40162" },
  lines: [{ name: "Kaos Polos", variation: "Hitam, L", quantity: 2, unitPrice: 45000 }],
};

/** A TikTok order as the panel draws it — mapped, sent over the wire, read back (kirim.test.ts's path): masked buyer. */
function tiktokRead(): ShopeeOrderRead {
  const mapped = tiktokOrderOf(tiktokShippedOrder("500000000000000001"));
  if (mapped === undefined) throw new Error("no id");

  return tiktokOrderReadOf(create(TiktokOrderSchema, mapped));
}

/** RegionMatch's one place for Kota Bandung › Sukajadi (no desa asked → the kecamatan, desa and kode pos empty). */
const SUKAJADI = {
  provinsiCode: "32",
  provinsiName: "Jawa Barat",
  kabupatenCode: "3273",
  kabupatenName: "Kota Bandung",
  kecamatanCode: "327301",
  kecamatanName: "Sukajadi",
  desaCode: "",
  desaName: "",
  kodePos: "",
};

/** What the picker gives once a desa is picked — the region list's own names and codes. */
const PICKED = {
  ...NO_ADDRESS,
  provinsiCode: "35",
  provinsiName: "Jawa Timur",
  kabupatenCode: "3578",
  kabupatenName: "Kota Surabaya",
  kecamatanCode: "357801",
  kecamatanName: "Karang Pilang",
  desaCode: "3578011001",
  desaName: "Waru Gunung",
  kodePos: "60221",
  addressLine: "Jl. Mawar No. 3",
};

describe("buyerKey — one order's typed buyer, per marketplace and order number", () => {
  it("keys by marketplace and the trimmed number", () => {
    expect(buyerKey("shopee", ` ${SN} `)).toBe(`swx.buyer.shopee.${SN}`);
    expect(buyerKey("tiktok", "500000000000000001")).toBe("swx.buyer.tiktok.500000000000000001");
    expect(buyerKey("shopee", "1")).not.toBe(buyerKey("tiktok", "1"));
  });
});

describe("the store — chrome.storage.session through the fake", () => {
  it("keeps what was typed, reads it back, and forgets it once nothing is typed", async () => {
    const store = fakeLocalStore();
    const key = buyerKey("tiktok", "500000000000000001");
    const typed: TypedBuyer = { name: "Siti Contoh", phone: "0813 0000 0002", address: PICKED };

    await writeTypedBuyer(store, key, typed);
    await expect(readTypedBuyer(store, key)).resolves.toEqual(typed);

    await writeTypedBuyer(store, key, {});
    expect(store.values.has(key)).toBe(false);
    expect(store.writes.map((w) => ("set" in w ? `set ${w.set}` : `remove ${w.remove}`))).toEqual([`set ${key}`, `remove ${key}`]);
    await expect(readTypedBuyer(store, key)).resolves.toEqual({});
  });

  it("a failing store reads as nothing typed and a failing write is not thrown", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const broken = { get: async () => Promise.reject(new Error("no")), set: async () => Promise.reject(new Error("no")), remove: async () => Promise.reject(new Error("no")) };

    await expect(readTypedBuyer(broken, "k")).resolves.toEqual({});
    await expect(writeTypedBuyer(broken, "k", { name: "A" })).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it("drops what does not have the right shape — never reaching a push", () => {
    expect(parseTypedBuyer(undefined)).toEqual({});
    expect(parseTypedBuyer("not json")).toEqual({});
    expect(parseTypedBuyer("[]")).toEqual({});
    expect(parseTypedBuyer('"text"')).toEqual({});
    expect(parseTypedBuyer(JSON.stringify({ name: 7, phone: "0812", username: null }))).toEqual({ phone: "0812" });
    // An address missing one part is no address.
    const { kodePos: _k, ...partial } = PICKED;
    expect(parseTypedBuyer(JSON.stringify({ address: partial }))).toEqual({});
    // Extra keys inside the address are not carried.
    expect(parseTypedBuyer(JSON.stringify({ address: { ...PICKED, extra: "x" } }))).toEqual({ address: PICKED });
  });
});

describe("where the dialog starts — the read, or one's own draft", () => {
  it("a masked value (any *) is empty; the rest trimmed", () => {
    expect(shownValue(" Budi ")).toBe("Budi");
    expect(shownValue("B***i")).toBe("");
    expect(shownValue(undefined)).toBe("");
  });

  it("the read, its address on the place its names match — the read kode pos and street kept", () => {
    const start = buyerOfRead(shopeeRead, SUKAJADI);

    expect(start.name).toBe("Budi Contoh");
    expect(start.phone).toBe("0812 0000 0001");
    expect(start.username).toBe("pembeli.contoh");
    expect(start.address).toEqual({ ...SUKAJADI, kodePos: "40162", addressLine: "Jl. Contoh Raya No. 12" });
  });

  it("no match → the levels empty, the read kode pos and street kept (the hint says the read address)", () => {
    const start = buyerOfRead(shopeeRead, null);

    expect(start.address).toEqual({ ...NO_ADDRESS, kodePos: "40162", addressLine: "Jl. Contoh Raya No. 12" });
    expect(readAddressLineOf(shopeeRead)).toBe("Jl. Contoh Raya No. 12, Sukajadi, Kota Bandung, Jawa Barat, 40162");
  });

  it("a TikTok order starts with the buyer EMPTY — every masked part — and its two plain levels in the hint only", () => {
    const read = tiktokRead();
    const start = buyerOfRead(read, null);

    expect([start.name, start.phone, start.username, start.address.addressLine]).toEqual(["", "", "", ""]);
    expect(readAddressLineOf(read)).toBe("Kab. Contoh, Jawa Timur");
  });

  it("one's own draft: as it stands, its address as the order form opens it", () => {
    const draft = create(OrderDraftSchema, {
      customerName: "Siti",
      customerPhone: "0813",
      buyerUsername: "siti.contoh",
      address: { kecamatanName: "Sukajadi", kabupatenName: "KOTA BANDUNG", provinsiName: "Jawa Barat", kodePos: "40162", addressLine: "Jl. A" },
      regionMatch: { ...SUKAJADI, addressLine: "" },
    });

    expect(buyerOfDraft(draft)).toEqual({
      name: "Siti",
      phone: "0813",
      username: "siti.contoh",
      address: { ...SUKAJADI, kodePos: "40162", addressLine: "Jl. A" },
    });
    // The send area says the draft's own names.
    expect(addressLineOf(shownDraftBuyerOf(draft, {}).address)).toBe("Jl. A, Sukajadi, KOTA BANDUNG, Jawa Barat, 40162");
  });

  it("what was typed before goes in place of where it starts", () => {
    const start = buyerOfRead(shopeeRead, null);

    expect(withTyped(start, { phone: "0899" })).toEqual({ ...start, phone: "0899" });
    expect(withTyped(start, {})).toEqual(start);
  });
});

describe("changedFields — only what the person changed counts as typed", () => {
  const start: Buyer = buyerOfRead(shopeeRead, SUKAJADI);

  it("nothing changed → nothing typed; spaces and case alone are no change", () => {
    expect(changedFields(start, start)).toEqual({});
    expect(changedFields(start, { ...start, name: " Budi Contoh  " })).toEqual({});
    expect(changedFields(start, { ...start, address: { ...start.address, kabupatenName: "KOTA BANDUNG" } })).toEqual({});
  });

  it("a code alone is no change — the draft keeps names", () => {
    expect(sameAddress(start.address, { ...start.address, kecamatanCode: "999" })).toBe(true);
  });

  it("a changed name, phone or username is typed — trimmed", () => {
    expect(changedFields(start, { ...start, name: " Budi C. ", username: "" })).toEqual({ name: "Budi C.", username: "" });
  });

  it("any part of the address changed → the WHOLE address is typed (one field)", () => {
    const desa = { ...start.address, desaCode: "3273011001", desaName: "Sukawarna" };

    expect(changedFields(start, { ...start, address: desa })).toEqual({ address: desa });
    expect(changedFields(start, { ...start, address: { ...start.address, addressLine: " Jl. Baru " } })).toEqual({
      address: { ...start.address, addressLine: "Jl. Baru" },
    });
  });
});

describe("Kirim — the typed buyer in place of the read one, then written as a person's", () => {
  const TARGET = { teamId: 12n, shopId: 25n, warehouseId: 11n, shipmentChannelId: 92n, marketplace: Marketplace.TIKTOK } as const;

  it("a TikTok order: the push carries what was typed — the picker's names — instead of the masked read", () => {
    const typed: TypedBuyer = { name: "Siti Contoh", phone: "0813 0000 0002", username: "siti.tt", address: PICKED };
    const push = draftPushOf(pushReadOf(tiktokRead(), typed), TARGET);

    expect(push.customerName).toBe("Siti Contoh");
    expect(push.customerPhone).toBe("0813 0000 0002");
    expect(push.buyerUsername).toBe("siti.tt");
    // The region list's own names — what the order form's region match takes exactly.
    expect(push.address).toEqual({
      addressLine: "Jl. Mawar No. 3",
      desaName: "Waru Gunung",
      kecamatanName: "Karang Pilang",
      kabupatenName: "Kota Surabaya",
      provinsiName: "Jawa Timur",
      kodePos: "60221",
    });
    // Everything else as before: the number, the resi.
    expect(push.externalId).toBe("500000000000000001");
    expect(push.receiptCode).toBe("JX0000000001");
  });

  it("only the typed fields are replaced — the rest as read", () => {
    const push = draftPushOf(pushReadOf(shopeeRead, { phone: "0899" }), { ...TARGET, marketplace: Marketplace.SHOPEE });

    expect(push.customerName).toBe("Budi Contoh");
    expect(push.customerPhone).toBe("0899");
    expect(push.address?.kecamatanName).toBe("Sukajadi");
    expect(pushReadOf(shopeeRead, {})).toEqual(shopeeRead);
  });

  it("the write after it sets ONLY the typed fields — so only they are marked a person's", () => {
    expect(draftUpdateOf({})).toEqual({});
    expect(draftUpdateOf({ name: " Siti ", phone: "0813" })).toEqual({ customerName: "Siti", customerPhone: "0813" });
    expect(draftUpdateOf({ username: "" })).toEqual({ buyerUsername: "" });
    expect(draftUpdateOf({ address: { ...PICKED, addressLine: " Jl. Mawar No. 3 " } })).toEqual({ address: PICKED });
    expect(hasTyped({})).toBe(false);
    expect(hasTyped({ username: "" })).toBe(true);
  });
});

describe("the send area — what is set, and TikTok's hidden-buyer line", () => {
  it("set once any of the four holds something", () => {
    expect(buyerIsSet({ name: "", phone: "", username: "", address: NO_ADDRESS })).toBe(false);
    expect(buyerIsSet({ name: "", phone: "", username: "", address: { ...NO_ADDRESS, kodePos: "60221" } })).toBe(true);
    expect(buyerIsSet({ name: "", phone: "", username: "x", address: NO_ADDRESS })).toBe(true);
  });

  it("the address on one line — the parts that are set", () => {
    expect(addressLineOf(PICKED)).toBe("Jl. Mawar No. 3, Waru Gunung, Karang Pilang, Kota Surabaya, Jawa Timur, 60221");
    expect(addressLineOf(NO_ADDRESS)).toBe("");
  });

  it("TikTok's line is due while the buyer is hidden, and goes once the name, the phone and the street are set", () => {
    const read = tiktokRead();

    expect(tiktokHiddenLineDue(read, shownBuyerOf(read, {}))).toBe(true);
    expect(tiktokHiddenLineDue(read, shownBuyerOf(read, { name: "Siti", phone: "0813" }))).toBe(true);
    expect(tiktokHiddenLineDue(read, shownBuyerOf(read, { name: "Siti", phone: "0813", address: { ...NO_ADDRESS, addressLine: "Jl. Mawar" } }))).toBe(false);
    // The desa and the kecamatan are not needed for it to go; the username never counts.
    expect(tiktokHiddenLineDue(read, shownBuyerOf(read, { name: "Siti", phone: "0813", address: PICKED }))).toBe(false);
    // A read showing the whole buyer never had the line.
    expect(tiktokHiddenLineDue({ ...shopeeRead, address: { ...shopeeRead.address, desa: "Sukawarna" } }, shownBuyerOf(shopeeRead, {}))).toBe(false);
  });

  it("with no draft of one's own, the block shows the read with what was typed in its place", () => {
    const shown = shownBuyerOf(shopeeRead, { phone: "0899" });

    expect(shown.name).toBe("Budi Contoh");
    expect(shown.phone).toBe("0899");
    expect(addressLineOf(shown.address)).toBe("Jl. Contoh Raya No. 12, Sukajadi, Kota Bandung, Jawa Barat, 40162");
  });
});
