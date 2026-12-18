// stock_service's seed for Storybook — Thoni's design (docs/business/stock_thoni/), NOT inventory_service's.
//
// One selling team restocks into one warehouse:
//   Toko Anggrek (15) — the team; its 44 products (700…) and suppliers (36, 37) are already in fixtures.ts
//   Gudang Pusat (11) — the warehouse; Gudang Cabang (14) receives one restock, so a warehouse list is visibly narrowed
//
// One restock per status, so every screen state is one click away. The approved one (603) has placed its units on racks,
// which is what gives the rack list its counts.

import { PlacedKind, RestockStatus } from "../src/gen/warehouse/stock/v1/restock_pb";

export const STOCK_TEAM = 15n; // Toko Anggrek
export const STOCK_WAREHOUSE = 11n; // Gudang Pusat
export const STOCK_OTHER_WAREHOUSE = 14n; // Gudang Cabang
export const ANI = 61n; // CS of the team
export const BUDI = 62n; // staff of the warehouse

export function daysAgo(n: number, hour = 9): Date {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hour, 0, 0, 0);
  return d;
}

export interface RackRecord {
  id: bigint;
  warehouseId: bigint;
  name: string;
  imageUrl?: string;
  createdAt: Date;
}

/** A drawn shelf, standing in for a photo of one. */
export const RACK_PHOTO = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="#cbd5e1"/><g fill="#b45309"><rect x="110" y="70" width="120" height="90"/><rect x="260" y="90" width="90" height="70"/><rect x="140" y="230" width="90" height="70"/><rect x="380" y="210" width="130" height="90"/><rect x="250" y="350" width="150" height="90"/></g><g fill="#1d4ed8"><rect x="70" y="40" width="16" height="420"/><rect x="554" y="40" width="16" height="420"/><rect x="70" y="160" width="500" height="14"/><rect x="70" y="300" width="500" height="14"/><rect x="70" y="440" width="500" height="14"/></g></svg>',
)}`;

export const stockRackSeed: RackRecord[] = [
  { id: 501n, warehouseId: STOCK_WAREHOUSE, name: "A-01", createdAt: daysAgo(60) },
  { id: 502n, warehouseId: STOCK_WAREHOUSE, name: "A-02", createdAt: daysAgo(60) },
  { id: 503n, warehouseId: STOCK_WAREHOUSE, name: "A-03", createdAt: daysAgo(45) },
  { id: 504n, warehouseId: STOCK_WAREHOUSE, name: "B-01", imageUrl: RACK_PHOTO, createdAt: daysAgo(30) },
  // Empty — the "only empty racks" filter has something to find.
  { id: 505n, warehouseId: STOCK_WAREHOUSE, name: "B-02", createdAt: daysAgo(10) },
  // A dash tells two racks apart (tanda-pisah-membedakan-nama-rak).
  { id: 506n, warehouseId: STOCK_WAREHOUSE, name: "A-1", createdAt: daysAgo(5) },
  // The same name in ANOTHER warehouse is allowed (nama-rak-unik-per-gudang) — and never on Gudang Pusat's list.
  { id: 511n, warehouseId: STOCK_OTHER_WAREHOUSE, name: "A-01", createdAt: daysAgo(20) },
];

export interface ItemRecord {
  id: bigint;
  skuId: bigint;
  supplierId: bigint;
  /** The supplier's store it was bought from; unset = offline. */
  supplierChannelId?: bigint;
  count: bigint;
  total: bigint;
  unitPrice?: bigint;
  unitShippingCost?: bigint;
  unitAdditionalShippingCost?: bigint;
}

export interface LogRecord {
  status: RestockStatus;
  createdBy: bigint;
  createdAt: Date;
}

export interface PlacedRecord {
  itemId: bigint;
  kind: PlacedKind;
  count: bigint;
  rackId?: bigint;
  notes?: string;
  imageOfProofUrl?: string;
}

export interface RestockRecord {
  id: bigint;
  teamId: bigint;
  warehouseId: bigint;
  shippingId: bigint;
  receipt: string;
  /** The private document id of the receipt photo, shared with the warehouse. */
  receiptImageUrl?: string;
  paymentId: bigint;
  shippingFee: bigint;
  additionalShippingFee: bigint;
  additionalShippingProofUrl?: string;
  orderId?: string;
  notes?: string;
  createdBy: bigint;
  createdAt: Date;
  items: ItemRecord[];
  logs: LogRecord[];
  placements: PlacedRecord[];
}

const S = RestockStatus;

export const stockRestockSeed: RestockRecord[] = [
  {
    // ONGOING — on the road. The team may still cancel it; the warehouse marks it arrived.
    id: 601n, teamId: STOCK_TEAM, warehouseId: STOCK_WAREHOUSE, shippingId: 91n, receipt: "JNE0012345678",
    paymentId: 1501n, shippingFee: 60_000n, additionalShippingFee: 0n, orderId: "INV/2026/11/0042",
    notes: "Minta dikirim sebelum Jumat", createdBy: ANI, createdAt: daysAgo(1, 10),
    items: [
      { id: 6011n, skuId: 700n, supplierId: 36n, count: 100n, total: 1_500_000n },
      { id: 6012n, skuId: 702n, supplierId: 37n, count: 50n, total: 900_000n },
    ],
    logs: [{ status: S.ONGOING, createdBy: ANI, createdAt: daysAgo(1, 10) }],
    placements: [],
  },
  {
    // ARRIVED — at the warehouse with an extra courier fee, waiting to be placed on racks.
    id: 602n, teamId: STOCK_TEAM, warehouseId: STOCK_WAREHOUSE, shippingId: 92n, receipt: "JT7781000222",
    // A photo of the receipt, and the first line bought from the supplier's Shopee store.
    receiptImageUrl: "stock-receipt-602",
    // The courier's note for the extra fee, photographed by the warehouse at Tandai Tiba.
    additionalShippingProofUrl: "stock-note-602",
    paymentId: 1501n, shippingFee: 20_000n, additionalShippingFee: 5_000n, createdBy: ANI, createdAt: daysAgo(3, 14),
    items: [
      { id: 6021n, skuId: 704n, supplierId: 36n, supplierChannelId: 373n, count: 40n, total: 800_000n },
      { id: 6022n, skuId: 706n, supplierId: 36n, count: 24n, total: 480_000n },
    ],
    logs: [
      { status: S.ONGOING, createdBy: ANI, createdAt: daysAgo(3, 14) },
      { status: S.ARRIVED, createdBy: BUDI, createdAt: daysAgo(0, 8) },
    ],
    placements: [],
  },
  {
    // APPROVED — placed: one product split over two racks with 2 broken, the other on one rack with 1 lost.
    id: 603n, teamId: STOCK_TEAM, warehouseId: STOCK_WAREHOUSE, shippingId: 93n, receipt: "SCP000555111",
    paymentId: 1502n, shippingFee: 30_000n, additionalShippingFee: 0n, createdBy: ANI, createdAt: daysAgo(9, 9),
    items: [
      // unit_price ⌊1.000.000 ÷ 100⌋ = 10.000 · unit_shipping_cost ⌊30.000 ÷ 130⌋ = 230
      { id: 6031n, skuId: 700n, supplierId: 36n, count: 100n, total: 1_000_000n, unitPrice: 10_000n, unitShippingCost: 230n, unitAdditionalShippingCost: 0n },
      { id: 6032n, skuId: 708n, supplierId: 37n, count: 30n, total: 450_000n, unitPrice: 15_000n, unitShippingCost: 230n, unitAdditionalShippingCost: 0n },
    ],
    logs: [
      { status: S.ONGOING, createdBy: ANI, createdAt: daysAgo(9, 9) },
      { status: S.ARRIVED, createdBy: BUDI, createdAt: daysAgo(7, 8) },
      { status: S.APPROVED, createdBy: BUDI, createdAt: daysAgo(7, 11) },
    ],
    placements: [
      { itemId: 6031n, kind: PlacedKind.GOOD, count: 60n, rackId: 501n },
      { itemId: 6031n, kind: PlacedKind.GOOD, count: 38n, rackId: 502n },
      { itemId: 6031n, kind: PlacedKind.BROKEN, count: 2n, rackId: 502n, notes: "Botol penyok di kardus" },
      { itemId: 6032n, kind: PlacedKind.GOOD, count: 29n, rackId: 504n },
      { itemId: 6032n, kind: PlacedKind.LOST, count: 1n, notes: "Kurang 1 dari surat jalan" },
    ],
  },
  {
    // CANCELLED — the receipt is free again (kunci resi), so a new restock may reuse it.
    id: 604n, teamId: STOCK_TEAM, warehouseId: STOCK_WAREHOUSE, shippingId: 91n, receipt: "JNE0099990000",
    paymentId: 1501n, shippingFee: 15_000n, additionalShippingFee: 0n, createdBy: ANI, createdAt: daysAgo(12, 13),
    items: [{ id: 6041n, skuId: 710n, supplierId: 37n, count: 10n, total: 200_000n }],
    logs: [
      { status: S.ONGOING, createdBy: ANI, createdAt: daysAgo(12, 13) },
      { status: S.CANCELLED, createdBy: ANI, createdAt: daysAgo(11, 9) },
    ],
    placements: [],
  },
  {
    // ONGOING to ANOTHER warehouse — on the team's list, never on Gudang Pusat's.
    id: 605n, teamId: STOCK_TEAM, warehouseId: STOCK_OTHER_WAREHOUSE, shippingId: 92n, receipt: "JT7781000999",
    paymentId: 1501n, shippingFee: 25_000n, additionalShippingFee: 0n, createdBy: ANI, createdAt: daysAgo(2, 16),
    items: [{ id: 6051n, skuId: 712n, supplierId: 36n, count: 12n, total: 360_000n }],
    logs: [{ status: S.ONGOING, createdBy: ANI, createdAt: daysAgo(2, 16) }],
    placements: [],
  },
  {
    // ANOTHER TEAM's restock to Gudang Pusat — Toko Melati (12). On the warehouse's list (its From filter narrows to
    // it), never on Toko Anggrek's.
    id: 606n, teamId: 12n, warehouseId: STOCK_WAREHOUSE, shippingId: 91n, receipt: "JNE0077770000",
    paymentId: 1201n, shippingFee: 10_000n, additionalShippingFee: 0n, createdBy: ANI, createdAt: daysAgo(4, 11),
    items: [{ id: 6061n, skuId: 74n, supplierId: 31n, count: 20n, total: 1_200_000n }],
    logs: [{ status: S.ONGOING, createdBy: ANI, createdAt: daysAgo(4, 11) }],
    placements: [],
  },
];
