import { describe, expect, it } from "vitest";

import { addressOf, courierOf, readOfGetOneOrder, rupiah, shown, textOf, unixSeconds } from "./getOneOrder";
import type { GetOneOrder } from "./getOneOrder";

// Seller Centre's `get_one_order` → the panel's order. MADE-UP values only, in the shape a real answer has (key paths and
// value patterns read once from a real order, no value of it) — this repo is public.

/** A paid order: every field shown, the region's four UPPERCASE parts, the courier it ships with. */
const PAID: GetOneOrder = {
  order_sn: "251204ABCDEFGH",
  total_price: "125000",
  create_time: 1796000000,
  ship_by_date: 1796172800,
  fulfillment_carrier_name: "J&T Express",
  checkout_carrier_name: "Hemat Kargo",
  actual_carrier: "Kurir Lain",
  buyer_user: { user_name: "pembeli.contoh" },
  buyer_address_name: "Budi Contoh",
  buyer_address_phone: "081200000000",
  shipping_address:
    "Jl. Contoh Raya No. 12, RT.03/RW.05, Dekat Masjid Contoh, GANDARIA UTARA, KEBAYORAN BARU, KOTA JAKARTA SELATAN, DKI JAKARTA, ID, 12140",
  order_items: [
    { amount: 2, order_price: "45000", product: { name: "Kaos Polos Katun" }, item_model: { name: "Hitam, L" } },
    { amount: 1, order_price: "35000", product: { name: "Topi Kanvas" }, item_model: { name: "" } },
  ],
};

/** An unpaid order as Shopee shows it: recipient, phone and street masked, no ship-by, no fulfilment courier yet. */
const UNPAID_MASKED: GetOneOrder = {
  ...PAID,
  order_sn: "251204ABCDEFGJ",
  ship_by_date: 0,
  fulfillment_carrier_name: "",
  buyer_address_name: "B*********o",
  buyer_address_phone: "******00",
  shipping_address: "*****ng Contoh Raya No. 12, RT.03/RW.05, Pondok Contoh Timur, PD. CONTOH BARU, KOTA CONTOH SELATAN, BANTEN, ID, 15229",
};

describe("readOfGetOneOrder — Seller Centre's order → the panel's order", () => {
  it("maps every field a paid order shows", () => {
    expect(readOfGetOneOrder(PAID)).toEqual({
      orderSn: "251204ABCDEFGH",
      buyerUsername: "pembeli.contoh",
      customerName: "Budi Contoh",
      customerPhone: "081200000000",
      address: {
        line: "Jl. Contoh Raya No. 12, RT.03/RW.05, Dekat Masjid Contoh",
        desa: "GANDARIA UTARA",
        kecamatan: "KEBAYORAN BARU",
        kabupaten: "KOTA JAKARTA SELATAN",
        provinsi: "DKI JAKARTA",
        kodePos: "12140",
      },
      lines: [
        { name: "Kaos Polos Katun", variation: "Hitam, L", quantity: 2, unitPrice: 45000 },
        { name: "Topi Kanvas", variation: undefined, quantity: 1, unitPrice: 35000 },
      ],
      platformTotal: 125000,
      orderedAt: 1796000000,
      shipBy: 1796172800,
      courier: "J&T Express",
    });
  });

  it("leaves what Shopee masked or did not set absent — the region parts and the postcode stay", () => {
    const read = readOfGetOneOrder(UNPAID_MASKED);

    expect(read.customerName).toBeUndefined();
    expect(read.customerPhone).toBeUndefined();
    expect(read.shipBy).toBeUndefined();
    expect(read.address).toEqual({
      line: "RT.03/RW.05, Pondok Contoh Timur",
      kecamatan: "PD. CONTOH BARU",
      kabupaten: "KOTA CONTOH SELATAN",
      provinsi: "BANTEN",
      kodePos: "15229",
    });
    // Not masked: the buyer's username, the order number, the money, the courier picked at checkout.
    expect(read.buyerUsername).toBe("pembeli.contoh");
    expect(read.orderSn).toBe("251204ABCDEFGJ");
    expect(read.platformTotal).toBe(125000);
    expect(read.courier).toBe("Hemat Kargo");
    expect(JSON.stringify(read)).not.toContain("*");
  });

  it("answers no order number as \"\" — the panel then shows the page as not read", () => {
    expect(readOfGetOneOrder({}).orderSn).toBe("");
    expect(readOfGetOneOrder({ order_sn: "   " }).orderSn).toBe("");
    expect(readOfGetOneOrder({ order_sn: 251204 }).orderSn).toBe("");
  });

  it("keeps a `*` in the fields Shopee never masks: a listing's title and variation, the courier, the username", () => {
    const read = readOfGetOneOrder({
      order_sn: "251204ABCDEFGH",
      buyer_user: { user_name: "toko*contoh" },
      checkout_carrier_name: "Kurir *Contoh*",
      order_items: [{ amount: 1, order_price: "50000", product: { name: "Kaos *Promo* Hitam" }, item_model: { name: "L*" } }],
    });
    expect(read.buyerUsername).toBe("toko*contoh");
    expect(read.courier).toBe("Kurir *Contoh*");
    expect(read.lines[0]?.name).toBe("Kaos *Promo* Hitam");
    expect(read.lines[0]?.variation).toBe("L*");
  });

  it("reads lines it cannot make sense of as absent fields, never zeros; no order_items → no line", () => {
    const read = readOfGetOneOrder({
      order_sn: "251204ABCDEFGH",
      order_items: [{ amount: -1, order_price: "abc" }, { amount: 1.5, order_price: "", product: { name: 7 } }],
    });

    expect(read.lines).toEqual([
      { name: undefined, variation: undefined, quantity: undefined, unitPrice: undefined },
      { name: undefined, variation: undefined, quantity: undefined, unitPrice: undefined },
    ]);
    expect(readOfGetOneOrder({ order_sn: "251204ABCDEFGH" }).lines).toEqual([]);
  });
});

describe("shown — masked = not shown", () => {
  it("is the trimmed text", () => {
    expect(shown("  Budi Contoh ")).toBe("Budi Contoh");
    expect(textOf("  Kaos *Promo* ")).toBe("Kaos *Promo*");
    expect(textOf("   ")).toBeUndefined();
    expect(textOf(7)).toBeUndefined();
  });

  it("is absent for any value carrying `*`, wherever it sits", () => {
    expect(shown("B*********o")).toBeUndefined();
    expect(shown("******00")).toBeUndefined();
    expect(shown("Budi Contoh*")).toBeUndefined();
  });

  it("is absent for a blank or a value that is not a string", () => {
    expect(shown("")).toBeUndefined();
    expect(shown("   ")).toBeUndefined();
    expect(shown(0)).toBeUndefined();
    expect(shown(null)).toBeUndefined();
    expect(shown(undefined)).toBeUndefined();
  });
});

describe("rupiah — Shopee's money strings", () => {
  it("reads a string of whole rupiah as its number", () => {
    expect(rupiah("125000")).toBe(125000);
    expect(rupiah("0")).toBe(0);
    expect(rupiah(" 45000 ")).toBe(45000);
    expect(rupiah(98000)).toBe(98000);
  });

  it("reads a blank, a mask or letters as absent — never 0", () => {
    expect(rupiah("")).toBeUndefined();
    expect(rupiah("12*000")).toBeUndefined();
    expect(rupiah("Rp 12.000")).toBeUndefined();
    expect(rupiah("-5")).toBeUndefined();
    expect(rupiah(".5")).toBeUndefined();
    expect(rupiah(undefined)).toBeUndefined();
    expect(rupiah(Number.NaN)).toBeUndefined();
  });
});

describe("unixSeconds — Shopee's dates", () => {
  it("reads unix seconds", () => {
    expect(unixSeconds(1796000000)).toBe(1796000000);
  });

  it("reads 0 — Shopee's \"not set\", an unpaid order's ship-by — as absent", () => {
    expect(unixSeconds(0)).toBeUndefined();
    expect(readOfGetOneOrder({ ...PAID, create_time: 0, ship_by_date: 0 })).toMatchObject({ orderedAt: undefined, shipBy: undefined });
  });

  it("reads a value that is not a positive number as absent", () => {
    expect(unixSeconds("1796000000")).toBeUndefined();
    expect(unixSeconds(-1)).toBeUndefined();
    expect(unixSeconds(undefined)).toBeUndefined();
  });
});

describe("courierOf — the courier the order ships with, else the checkout pick, else the actual carrier", () => {
  it("takes the fulfilment courier first", () => {
    expect(courierOf({ fulfillment_carrier_name: "J&T Express", checkout_carrier_name: "Hemat Kargo", actual_carrier: "Kurir Lain" })).toBe(
      "J&T Express",
    );
  });

  it("falls back to the checkout courier while the fulfilment one is blank (an unpaid order)", () => {
    expect(courierOf({ fulfillment_carrier_name: "", checkout_carrier_name: "Hemat Kargo", actual_carrier: "Kurir Lain" })).toBe("Hemat Kargo");
  });

  it("falls back to the actual carrier last", () => {
    expect(courierOf({ fulfillment_carrier_name: " ", checkout_carrier_name: "", actual_carrier: "Kurir Lain" })).toBe("Kurir Lain");
  });

  it("is absent when none is shown", () => {
    expect(courierOf({ fulfillment_carrier_name: "", checkout_carrier_name: "", actual_carrier: "" })).toBeUndefined();
    expect(courierOf({})).toBeUndefined();
  });
});

describe("addressOf — Shopee's one address string → its parts", () => {
  it("takes four UPPERCASE parts from the end as provinsi, kabupaten, kecamatan, desa", () => {
    expect(addressOf("Jl. Mawar No. 5, SUKAMAJU, CONTOH HILIR, KAB. CONTOH, JAWA BARAT, ID, 40111")).toEqual({
      line: "Jl. Mawar No. 5",
      desa: "SUKAMAJU",
      kecamatan: "CONTOH HILIR",
      kabupaten: "KAB. CONTOH",
      provinsi: "JAWA BARAT",
      kodePos: "40111",
    });
  });

  it("takes three UPPERCASE parts as kecamatan, kabupaten, provinsi — no desa — the mixed-case parts the line", () => {
    expect(addressOf("Jl. Mawar No. 5, RT.1/RW.2, Kelurahan Contoh, CONTOH HILIR, KAB. CONTOH, JAWA BARAT, ID, 40111")).toEqual({
      line: "Jl. Mawar No. 5, RT.1/RW.2, Kelurahan Contoh",
      kecamatan: "CONTOH HILIR",
      kabupaten: "KAB. CONTOH",
      provinsi: "JAWA BARAT",
      kodePos: "40111",
    });
  });

  it("stops the run at four: a fifth UPPERCASE part stays in the line", () => {
    expect(addressOf("Jl. Mawar No. 5, BLOK C, SUKAMAJU, CONTOH HILIR, KAB. CONTOH, JAWA BARAT, ID, 40111")).toMatchObject({
      line: "Jl. Mawar No. 5, BLOK C",
      desa: "SUKAMAJU",
    });
  });

  it("stops the run at the first part with a small letter", () => {
    expect(addressOf("Jl. Mawar, Sukamaju, KAB. CONTOH, JAWA BARAT, ID, 40111")).toEqual({
      line: "Jl. Mawar, Sukamaju",
      kabupaten: "KAB. CONTOH",
      provinsi: "JAWA BARAT",
      kodePos: "40111",
    });
  });

  it("stops the run at a part with no letter at all (a house number on its own)", () => {
    expect(addressOf("Jl. Mawar, 12, JAWA BARAT, ID, 40111")).toEqual({ line: "Jl. Mawar, 12", provinsi: "JAWA BARAT", kodePos: "40111" });
  });

  it("reads an address with no postcode", () => {
    expect(addressOf("Jl. Mawar No. 5, CONTOH HILIR, KAB. CONTOH, JAWA BARAT, ID")).toEqual({
      line: "Jl. Mawar No. 5",
      kecamatan: "CONTOH HILIR",
      kabupaten: "KAB. CONTOH",
      provinsi: "JAWA BARAT",
    });
  });

  it("reads an address with no \"ID\"", () => {
    expect(addressOf("Jl. Mawar No. 5, CONTOH HILIR, KAB. CONTOH, JAWA BARAT, 40111")).toEqual({
      line: "Jl. Mawar No. 5",
      kecamatan: "CONTOH HILIR",
      kabupaten: "KAB. CONTOH",
      provinsi: "JAWA BARAT",
      kodePos: "40111",
    });
  });

  it("drops a masked part alone — the street gone, RT/RW and the region kept", () => {
    expect(addressOf("*****ng Mawar No. 5, RT.01/RW.02, Sukamaju, CONTOH HILIR, KAB. CONTOH, JAWA BARAT, ID, 40111")).toEqual({
      line: "RT.01/RW.02, Sukamaju",
      kecamatan: "CONTOH HILIR",
      kabupaten: "KAB. CONTOH",
      provinsi: "JAWA BARAT",
      kodePos: "40111",
    });
  });

  it("has no line when every typed part is masked", () => {
    expect(addressOf("*****ng Mawar No. 5, RT.**/RW.**, CONTOH HILIR, KAB. CONTOH, JAWA BARAT, ID, 40111")).toEqual({
      kecamatan: "CONTOH HILIR",
      kabupaten: "KAB. CONTOH",
      provinsi: "JAWA BARAT",
      kodePos: "40111",
    });
  });

  it("never takes a masked part as a region part", () => {
    expect(addressOf("Jl. Mawar, ****, KAB. CONTOH, JAWA BARAT, ID, 40111")).toEqual({
      line: "Jl. Mawar",
      kabupaten: "KAB. CONTOH",
      provinsi: "JAWA BARAT",
      kodePos: "40111",
    });
  });

  it("trims each part and skips empty ones", () => {
    expect(addressOf("  Jl. Mawar ,, JAWA BARAT ,ID,  40111 ")).toEqual({ line: "Jl. Mawar", provinsi: "JAWA BARAT", kodePos: "40111" });
  });

  it("is absent for nothing to read", () => {
    expect(addressOf("")).toBeUndefined();
    expect(addressOf(" , ")).toBeUndefined();
    expect(addressOf("*****, ID")).toBeUndefined();
    expect(addressOf(undefined)).toBeUndefined();
    expect(addressOf(12140)).toBeUndefined();
  });
});
