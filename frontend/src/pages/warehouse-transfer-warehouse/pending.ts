import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT THE WAREHOUSE'S TRANSFER LIST DOES THE LONG WAY ROUND — its marks by the count cards and in Pindai Paket
// (features/pending).
//
// summaryCount — each card's figure is the LIST's own total for one status: the list is asked once per card, for a single row, and only
// its total is read (useWarehouseTransferCount). True, and always fresh — but a call per card, and it stands on the list
// giving a total at all. The cards need a read of their own, counting per status in one answer
// (an-interim-read-is-marked).
//
// shipEach — Pindai Paket's Kirim ships its boxes by one WarehouseTransferShip each (useShipWarehouseTransfers); no write
// takes several yet.
//
// scanEach — Pindai Paket looks up each line typed in Input Manual by its own WarehouseTransferList (useLookupTransfers), reads
// each transfer again by its own WarehouseTransferDetail (useScannedTransfers) and signs for the boxes by one
// WarehouseTransferArrive each.

/** One part done the long way. The id is also its i18n key (`warehouseTransfer.pending.<id>`). */
export type PendingId = "summaryCount" | "shipEach" | "scanEach";

const PARTS: PendingPart<PendingId>[] = [
  { id: "summaryCount", kind: "interim" },
  { id: "shipEach", kind: "interim" },
  { id: "scanEach", kind: "interim" },
];

/** What the mark and the summary on this screen read. `ns` is where its copy lives. */
export const WAREHOUSE_TRANSFER_LIST_PENDING: PendingList<PendingId> = { ns: "warehouseTransfer", parts: PARTS };
