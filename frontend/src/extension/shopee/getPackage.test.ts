import { describe, expect, it } from "vitest";

import { trackingOfGetPackage } from "./getPackage";
import type { GetPackage } from "./getPackage";

// Seller Centre's `get_package` → the order's tracking. MADE-UP values only, in the shape a real answer has (key paths
// and value patterns read once from a real shipped order, no value of it) — this repo is public.

/** 4 Dec 2026, 08:00 / 13:30 / 17:45 WIB. */
const PICKED_UP = Date.UTC(2026, 11, 4, 1, 0) / 1000;
const AT_HUB = Date.UTC(2026, 11, 4, 6, 30) / 1000;
const OUT_FOR_DELIVERY = Date.UTC(2026, 11, 4, 10, 45) / 1000;

/** A shipped package as `get_package` lists it: the courier's resi AND Shopee's own number, its history newest first. */
const SHIPPED: GetPackage = {
  third_party_tn: "SWX00000000001T",
  consignment_no: "SWXC0000000000001",
  tracking_info: [
    { ctime: OUT_FOR_DELIVERY, description: "Paket sedang diantar ke alamat penerima." },
    { ctime: AT_HUB, description: "Paket tiba di gudang sortir Kota Contoh." },
    { ctime: PICKED_UP, description: "Paket telah diserahkan ke kurir." },
  ],
};

describe("trackingOfGetPackage — Seller Centre's packages → the order's tracking", () => {
  it("reads a shipped package: the courier's resi (third_party_tn, not consignment_no) and its newest line", () => {
    expect(trackingOfGetPackage([SHIPPED])).toEqual([
      { number: "SWX00000000001T", latest: "Paket sedang diantar ke alamat penerima.", latestAt: OUT_FOR_DELIVERY },
    ]);
  });

  it("falls back to consignment_no when third_party_tn is blank — or missing, or not text", () => {
    expect(trackingOfGetPackage([{ ...SHIPPED, third_party_tn: "" }])[0]?.number).toBe("SWXC0000000000001");
    expect(trackingOfGetPackage([{ ...SHIPPED, third_party_tn: "   " }])[0]?.number).toBe("SWXC0000000000001");
    expect(trackingOfGetPackage([{ ...SHIPPED, third_party_tn: undefined }])[0]?.number).toBe("SWXC0000000000001");
    expect(trackingOfGetPackage([{ ...SHIPPED, third_party_tn: 12345 }])[0]?.number).toBe("SWXC0000000000001");
  });

  it("trims the resi and the line", () => {
    expect(trackingOfGetPackage([{ third_party_tn: "  SWX00000000001T ", tracking_info: [{ ctime: AT_HUB, description: "  Paket tiba.  " }] }])).toEqual([
      { number: "SWX00000000001T", latest: "Paket tiba.", latestAt: AT_HUB },
    ]);
  });

  it("leaves out a package with no resi at all — an order not shipped yet has no tracking", () => {
    const unshipped: GetPackage = { third_party_tn: "", consignment_no: "", tracking_info: [] };

    expect(trackingOfGetPackage([unshipped])).toEqual([]);
    expect(trackingOfGetPackage([{ ...unshipped, consignment_no: "  " }, { ...SHIPPED, third_party_tn: "SWX00000000002T" }])).toEqual([
      { number: "SWX00000000002T", latest: "Paket sedang diantar ke alamat penerima.", latestAt: OUT_FOR_DELIVERY },
    ]);
  });

  it("answers no tracking for no packages, a missing list, or entries that are not objects", () => {
    expect(trackingOfGetPackage([])).toEqual([]);
    expect(trackingOfGetPackage(undefined)).toEqual([]);
    expect(trackingOfGetPackage([null, undefined] as unknown as GetPackage[])).toEqual([]);
  });

  it("reads two packages as two entries, in Shopee's order", () => {
    const second: GetPackage = {
      third_party_tn: "SWX00000000002T",
      consignment_no: "SWXC0000000000002",
      tracking_info: [{ ctime: PICKED_UP, description: "Paket telah diserahkan ke kurir." }],
    };

    expect(trackingOfGetPackage([SHIPPED, second])).toEqual([
      { number: "SWX00000000001T", latest: "Paket sedang diantar ke alamat penerima.", latestAt: OUT_FOR_DELIVERY },
      { number: "SWX00000000002T", latest: "Paket telah diserahkan ke kurir.", latestAt: PICKED_UP },
    ]);
    expect(trackingOfGetPackage([second, SHIPPED]).map((t) => t.number)).toEqual(["SWX00000000002T", "SWX00000000001T"]);
  });

  it("takes the newest line by ctime even when the history is not sorted (oldest first, or shuffled)", () => {
    const oldestFirst = [...(SHIPPED.tracking_info ?? [])].reverse();
    const shuffled = [SHIPPED.tracking_info![1]!, SHIPPED.tracking_info![0]!, SHIPPED.tracking_info![2]!];

    for (const lines of [oldestFirst, shuffled]) {
      expect(trackingOfGetPackage([{ ...SHIPPED, tracking_info: lines }])).toEqual([
        { number: "SWX00000000001T", latest: "Paket sedang diantar ke alamat penerima.", latestAt: OUT_FOR_DELIVERY },
      ]);
    }
  });

  it("keeps the first of two lines logged in the same second", () => {
    const tied = [
      { ctime: AT_HUB, description: "Paket tiba di gudang sortir." },
      { ctime: AT_HUB, description: "Paket diproses di gudang sortir." },
    ];

    expect(trackingOfGetPackage([{ ...SHIPPED, tracking_info: tied }])[0]?.latest).toBe("Paket tiba di gudang sortir.");
  });

  it("skips a line with no usable time (missing, 0, not a number) when picking the newest", () => {
    const lines = [
      { ctime: 0, description: "Tanpa waktu." },
      { ctime: "1796500000", description: "Waktu sebagai teks." },
      { description: "Tanpa ctime." },
      { ctime: PICKED_UP, description: "Paket telah diserahkan ke kurir." },
    ];

    expect(trackingOfGetPackage([{ ...SHIPPED, tracking_info: lines }])).toEqual([
      { number: "SWX00000000001T", latest: "Paket telah diserahkan ke kurir.", latestAt: PICKED_UP },
    ]);
  });

  it("leaves the line unset when the newest one is blank — its time kept — and both unset with no history", () => {
    expect(trackingOfGetPackage([{ ...SHIPPED, tracking_info: [{ ctime: OUT_FOR_DELIVERY, description: "  " }, ...SHIPPED.tracking_info!.slice(1)] }])).toEqual([
      { number: "SWX00000000001T", latestAt: OUT_FOR_DELIVERY },
    ]);
    expect(trackingOfGetPackage([{ ...SHIPPED, tracking_info: [] }])).toEqual([{ number: "SWX00000000001T" }]);
    expect(trackingOfGetPackage([{ ...SHIPPED, tracking_info: undefined }])).toEqual([{ number: "SWX00000000001T" }]);
  });

  it("keeps a `*` in a resi or a line as text — it is not a buyer's masked detail", () => {
    const starred = { third_party_tn: "SWX*0001T", tracking_info: [{ ctime: AT_HUB, description: "Diterima oleh B***i." }] };

    expect(trackingOfGetPackage([starred])).toEqual([{ number: "SWX*0001T", latest: "Diterima oleh B***i.", latestAt: AT_HUB }]);
  });
});
