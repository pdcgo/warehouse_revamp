import type { MessageInitShape } from "@bufbuild/protobuf";
import type { OrderDraftPushRequestSchema } from "@gen/warehouse/selling/v1/order_draft_pb";

// A FAKE BUT REALISTIC DRAFT — what the third-party app would push after scraping one marketplace order
// (the-developer-extension-pushes-test-drafts). Pure: the clock, the dice and the region come in, so a test pins them.

export type DraftPush = MessageInitShape<typeof OrderDraftPushRequestSchema>;

/** Every test draft says where it came from: the app name the drafts list and the database show. */
export const SOURCE = "pdc-dev-extension";

/** One real region, by NAME — the four names RegionMatch reads to pre-fill the order form's address picker. */
export interface RegionNames {
  provinsi: string;
  kabupaten: string;
  kecamatan: string;
  desa: string;
  kodePos: string;
}

/** Used when the server's region list cannot be read: a real place (region_service's seed spells it so), so the draft
 *  still reads like an address and still matches. */
export const FALLBACK_REGION: RegionNames = {
  provinsi: "Jawa Timur",
  kabupaten: "Kota Blitar",
  kecamatan: "Sananwetan",
  desa: "Sananwetan",
  kodePos: "66137",
};

export interface FakeDraftInput {
  teamId: bigint;
  shopId: bigint;
  /** 0 = none: the person picks the warehouse in the order form. */
  warehouseId: bigint;
  /** How many product lines; the minimal draft has none. */
  lineCount: number;
  /** Only what a push requires — the external id (and the team and shop it lands in). Tests a nearly empty draft. */
  minimal: boolean;
  /** Courier ids to pick from; empty = none (the person picks it in the form). */
  channelIds: bigint[];
  region: RegionNames;
  /** Keep this marketplace order id — *Push again* re-sends the same draft, the push's update path. */
  externalId?: string;
  now: Date;
  /** A number in [0, 1), as Math.random. */
  rand: () => number;
}

const FIRST_NAMES = [
  "Andi", "Budi", "Citra", "Dewi", "Eko", "Fajar", "Gita", "Hendra", "Indah", "Joko",
  "Kartika", "Lestari", "Made", "Nur", "Putri", "Rizky", "Sari", "Teguh", "Wahyu", "Yuni",
];
const LAST_NAMES = [
  "Santoso", "Wijaya", "Pratama", "Saputra", "Lestari", "Hidayat", "Kurniawan", "Setiawan", "Nugroho", "Rahmawati",
  "Susanto", "Halim", "Gunawan", "Permata", "Utami",
];
const STREETS = [
  "Merdeka", "Sudirman", "Diponegoro", "Ahmad Yani", "Gatot Subroto", "Kenanga", "Melati", "Mawar", "Anggrek",
  "Pahlawan", "Veteran", "Cempaka",
];
const PHONE_PREFIXES = ["0812", "0813", "0821", "0822", "0852", "0853", "0857", "0858", "0877", "0878", "0881", "0895"];
const PRODUCTS = [
  "Kaos Polos Cotton Combed 30s Hitam XL",
  "Kemeja Flanel Pria Lengan Panjang Kotak Merah L",
  "Celana Chino Slim Fit Krem 32",
  "Hijab Segi Empat Voal Motif Bunga",
  "Sandal Jepit Karet Anti Slip Size 42",
  "Tas Selempang Kanvas Unisex Abu",
  "Botol Minum Stainless 750ml Tahan Panas",
  "Kabel Data USB Type C Fast Charging 1m",
  "Casing HP Silikon Bening Anti Crack",
  "Powerbank 10000mAh Dual Output",
  "Sabun Cuci Muka Brightening 100g",
  "Serum Wajah Niacinamide 20ml",
  "Kopi Bubuk Robusta Dampit 250g",
  "Keripik Tempe Pedas Manis 200g",
  "Sambal Bawang Botol 150ml",
  "Mukena Katun Rayon Dewasa Jumbo",
  "Sepatu Sneakers Kanvas Putih 40",
  "Jam Tangan Digital Sport Waterproof",
  "Lampu LED Bohlam 12 Watt Putih",
  "Sprei Katun Motif Minimalis 160x200",
];

function pick<T>(list: readonly T[], rand: () => number): T {
  return list[Math.floor(rand() * list.length)];
}

function int(min: number, max: number, rand: () => number): number {
  return min + Math.floor(rand() * (max - min + 1));
}

function digits(n: number, rand: () => number): string {
  let s = "";
  for (let i = 0; i < n; i++) s += String(int(0, 9, rand));
  return s;
}

const ALNUM = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function yymmdd(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getFullYear() % 100)}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

/** `DEV-<yymmdd>-<6 characters>` — unmistakably a test, unique enough that two pushes never collide. */
export function newExternalId(now: Date, rand: () => number): string {
  let tail = "";
  for (let i = 0; i < 6; i++) tail += ALNUM[Math.floor(rand() * ALNUM.length)];
  return `DEV-${yymmdd(now)}-${tail}`;
}

function unix(d: Date): bigint {
  return BigInt(Math.floor(d.getTime() / 1000));
}

export function buildFakeDraft(input: FakeDraftInput): DraftPush {
  const { rand, now } = input;
  const externalId = input.externalId ?? newExternalId(now, rand);

  const base: DraftPush = {
    teamId: input.teamId,
    source: SOURCE,
    externalId,
    shopId: input.shopId,
  };

  if (input.minimal) return base;

  const first = pick(FIRST_NAMES, rand);
  const last = pick(LAST_NAMES, rand);

  // Lines: a marketplace price is a whole rupiah amount, usually a round one.
  const titles = [...PRODUCTS];
  const items = Array.from({ length: Math.max(0, Math.min(input.lineCount, titles.length)) }, () => {
    const name = titles.splice(Math.floor(rand() * titles.length), 1)[0];
    return {
      externalSku: `DEV-SKU-${digits(5, rand)}`,
      externalName: name,
      quantity: int(1, 3, rand),
      unitPrice: int(30, 500, rand) * 500,
    };
  });

  // What the buyer paid = the lines (an order records no shipping cost: an-order-records-no-shipping-cost).
  const platformTotal = items.reduce((sum, it) => sum + it.quantity * it.unitPrice, 0);

  // Ordered a few minutes to three hours ago; the marketplace wants it shipped within two days.
  const orderedAt = new Date(now.getTime() - int(5, 180, rand) * 60_000);
  const shipBy = new Date(orderedAt.getTime() + 2 * 24 * 3600_000);

  return {
    ...base,
    warehouseId: input.warehouseId,
    customerName: `${first} ${last}`,
    customerPhone: `${pick(PHONE_PREFIXES, rand)}${digits(int(7, 8, rand), rand)}`,
    // Names only — the four `_code` fields stay empty, the server discards any (an-address-is-plain-names).
    address: {
      provinsiName: input.region.provinsi,
      kabupatenName: input.region.kabupaten,
      kecamatanName: input.region.kecamatan,
      desaName: input.region.desa,
      kodePos: input.region.kodePos,
      addressLine: `Jl. ${pick(STREETS, rand)} No. ${int(1, 199, rand)}, RT ${String(int(1, 12, rand)).padStart(2, "0")}/RW ${String(int(1, 8, rand)).padStart(2, "0")}`,
    },
    items,
    platformCreatedAtUnix: unix(orderedAt),
    platformShipmentDeadlineUnix: unix(shipBy),
    buyerUsername: `${first.toLowerCase()}${last.toLowerCase().slice(0, 4)}${digits(3, rand)}`,
    platformTotal,
    shipmentChannelId: input.channelIds.length > 0 ? pick(input.channelIds, rand) : 0n,
  };
}

/** The payload as readable JSON — uint64 fields are bigints, which JSON.stringify refuses. */
export function payloadJson(p: DraftPush): string {
  return JSON.stringify(p, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2);
}
