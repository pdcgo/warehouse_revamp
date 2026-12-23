import { WarehouseTransferStatus } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import type { WarehouseTransfer } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { TRANSFER_STATUS_TABS } from "./statusTabs";
import { unitsSent } from "./summary";

// THE SELLING TRANSFER LIST'S STATISTICS — the selling restock list's two strips (RestockSummary) over transfers: on
// Semua Status a pile per status, on a status its figures. Counted HERE, from the rows of the page the list shows: there
// is no statistics read for transfers yet, so the figures cover that page, not the whole filter (the ⚠ `sellingStat`
// mark, an-interim-read-is-marked).

/** One status's figures — or every status's, the total. */
export interface TransferPile {
  /** The status tab's value (`created`, …), `all` for the total. */
  key: string;
  /** How many transfers. */
  transfers: number;
  /** The pieces sent, every line of every transfer. */
  units: number;
  /** Different products, counted over the pile at once. */
  skus: number;
  /** The goods' value — the system's, from A's batches. */
  goods: number;
  /** The shipping the team pays — BESIDE the goods, never in them (a-transfer-has-the-restocks-two-costs). */
  shipping: number;
}

export interface TransferSummaryData {
  total: TransferPile;
  /** One per status, in the tabs' order. */
  piles: TransferPile[];
}

function pileOf(key: string, rows: WarehouseTransfer[]): TransferPile {
  return {
    key,
    transfers: rows.length,
    units: rows.reduce((sum, row) => sum + Number(unitsSent(row.items)), 0),
    skus: new Set(rows.flatMap((row) => row.items.map((item) => item.productId.toString()))).size,
    goods: rows.reduce((sum, row) => sum + row.total, 0),
    shipping: rows.reduce((sum, row) => sum + row.shipmentCost, 0),
  };
}

export function transferSummaryOf(rows: WarehouseTransfer[]): TransferSummaryData {
  return {
    total: pileOf("all", rows),
    piles: TRANSFER_STATUS_TABS.filter((tab) => tab.status !== WarehouseTransferStatus.UNSPECIFIED).map((tab) =>
      pileOf(
        tab.value,
        rows.filter((row) => row.status === tab.status),
      ),
    ),
  };
}
