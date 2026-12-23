import type { CustomShipment } from "../../features/customShipment/customShipments";
import { STATUS_TABS, unitsOf } from "../../features/customShipment/customShipments";
import type { InboundParcel } from "../../features/restockResolution/resolutions";
import { unitsOf as inboundUnitsOf, valueOf } from "../../features/restockResolution/resolutions";

// THE LIST'S STATISTICS — the selling transfer list's two strips over parcels: on Semua a pile per status, on a status its
// figures. Counted HERE, from the rows of the page shown (the ⚠ `sellingStat` mark, ./pending.ts).

/** One status's figures — or every parcel's, the total. */
export interface ParcelPile {
  /** The status tab's value (`requested`, …); `all` the total; `reshipping` the supplier's parcels coming in. */
  key: string;
  parcels: number;
  /** The pieces in them. */
  units: number;
  /** Different products, counted over the pile at once. */
  skus: number;
  /**
   * The samples' value at the batches they took — a reship took nothing from a rack and has none; the incoming parcels',
   * at the team's own prices.
   */
  goods: number;
  /** The ongkir recorded so far — ours, and the one the warehouse paid and bills back. */
  shipping: number;
}

export interface ParcelSummaryData {
  total: ParcelPile;
  /** One per status, in the tabs' order. */
  piles: ParcelPile[];
  /** The parcels coming IN — their steps are a restock box's, so they are no status tab's. */
  incoming: ParcelPile;
}

function outboundPile(key: string, rows: CustomShipment[]): ParcelPile {
  return {
    key,
    parcels: rows.length,
    units: rows.reduce((sum, row) => sum + Number(unitsOf(row)), 0),
    skus: new Set(rows.flatMap((row) => row.items.map((item) => item.productId.toString()))).size,
    goods: rows.reduce((sum, row) => sum + (row.total ?? 0), 0),
    shipping: rows.reduce((sum, row) => sum + (row.shippingCost ?? 0), 0),
  };
}

export function parcelSummaryOf(rows: CustomShipment[], inbound: InboundParcel[]): ParcelSummaryData {
  const all = outboundPile("all", rows);
  const incoming: ParcelPile = {
    key: "reshipping",
    parcels: inbound.length,
    units: inbound.reduce((sum, row) => sum + Number(inboundUnitsOf(row)), 0),
    skus: new Set(inbound.flatMap((row) => row.lines.map((line) => line.productId.toString()))).size,
    goods: inbound.reduce((sum, row) => sum + valueOf(row), 0),
    shipping: inbound.reduce((sum, row) => sum + row.doorCharge, 0),
  };

  return {
    total: { ...all, parcels: all.parcels + incoming.parcels, units: all.units + incoming.units },
    piles: STATUS_TABS.filter((tab) => tab.status !== undefined).map((tab) =>
      outboundPile(
        tab.value,
        rows.filter((row) => row.status === tab.status),
      ),
    ),
    incoming,
  };
}
