// Query-boundary adapters for the inventory.proto core list / by-ids RPCs (guideline migration).
//
// Each list RPC now returns `items` (a oneof slice carrying map<id, entity>) plus a sorted `ids`
// array; each by-ids RPC returns `items` as map<outer_id, ResponseList>. The helpers here rebuild
// the ordered row arrays the screens already expect, so pages and components stay unchanged — the
// shape change lives entirely at this boundary.

import {
  WarehouseStockListDataType,
  StockHistoryDataType,
  BatchListDataType,
  BatchPlacementListDataType,
  CostLayerListDataType,
  PlacementListDataType,
  StockCostDataType,
  ProductPlacesDataType,
} from "../../gen/warehouse/inventory/v1/inventory_pb";
import type {
  WarehouseProductSearchItem,
  WarehouseHeldFigures,
  WarehouseStockListResponse,
  StockLevel,
  StockHistoryResponse,
  StockMovement,
  BatchListResponse,
  StockBatch,
  BatchPlacementListResponse,
  BatchShelf,
  CostLayerListResponse,
  CostLayer,
  PlacementListResponse,
  ProductPlacement,
  StockCostResponse,
  StockCostLine,
  ProductPlacesResponse,
  ProductPlace,
} from "../../gen/warehouse/inventory/v1/inventory_pb";

// ── List RPCs: rebuild the ordered rows from (items, ids) ────────────────────────────────────────

/**
 * One row of the warehouse's product list (a-warehouses-product-list-is-its-links): a product linked to this
 * warehouse — any team's, archived ones flagged, its picture on it — its units on hand here, and the selling shape's
 * two figures (the-warehouse-product-pages-take-the-selling-shape): what those units are worth at their batches' cost,
 * and its newest count here. A product the stock slice does not name reads 0: it has nothing on a shelf here — emptied,
 * or not received yet; one the figures slice does not name reads Rp 0 and never counted.
 */
export interface WarehouseStockRow {
  product: WarehouseProductSearchItem;
  onHand: bigint;
  /** Its batches' stock valuation here, rupiah — every batch carries its price, so 0 only at 0 units. */
  stockValue: number;
  /** Its newest count here (a recount or a finished stock count), unix seconds — 0n when never counted here. */
  lastCountedUnix: bigint;
}

/** The row's slices: the product (with its picture), its units here, and its value + last count. */
export const warehouseStockListRowData = () => [
  WarehouseStockListDataType.PRODUCT,
  WarehouseStockListDataType.STOCK,
  WarehouseStockListDataType.FIGURES,
];
export function warehouseStockFromList(res: WarehouseStockListResponse): WarehouseStockRow[] {
  let products: { [k: string]: WarehouseProductSearchItem } = {};
  let stock: { [k: string]: StockLevel } = {};
  let figures: { [k: string]: WarehouseHeldFigures } = {};
  for (const it of res.items) {
    if (it.d.case === "product") products = it.d.value.mapData;
    if (it.d.case === "stock") stock = it.d.value.mapData;
    if (it.d.case === "figures") figures = it.d.value.mapData;
  }

  return res.ids.flatMap((id) => {
    const key = id.toString();
    const product = products[key];
    return product
      ? [
          {
            product,
            onHand: stock[key]?.onHand ?? 0n,
            stockValue: figures[key]?.stockValue ?? 0,
            lastCountedUnix: figures[key]?.lastCountedUnix ?? 0n,
          },
        ]
      : [];
  });
}

export const stockHistoryRowData = () => [StockHistoryDataType.MOVEMENT];
export function movementsFromList(res: StockHistoryResponse): StockMovement[] {
  let m: { [k: string]: StockMovement } = {};
  for (const it of res.items) if (it.d.case === "movement") m = it.d.value.mapData;
  return res.ids.map((id) => m[id.toString()]).filter(Boolean);
}

export const batchListRowData = () => [BatchListDataType.BATCH];
export function batchesFromList(res: BatchListResponse): StockBatch[] {
  let m: { [k: string]: StockBatch } = {};
  for (const it of res.items) if (it.d.case === "batch") m = it.d.value.mapData;
  return res.ids.map((id) => m[id.toString()]).filter(Boolean);
}

export const batchPlacementRowData = () => [BatchPlacementListDataType.SHELF];
export function shelvesFromList(res: BatchPlacementListResponse): BatchShelf[] {
  let m: { [k: string]: BatchShelf } = {};
  for (const it of res.items) if (it.d.case === "shelf") m = it.d.value.mapData;
  return res.ids.map((id) => m[id.toString()]).filter(Boolean);
}

export const costLayerRowData = () => [CostLayerListDataType.LAYER];
export function layersFromList(res: CostLayerListResponse): CostLayer[] {
  let m: { [k: string]: CostLayer } = {};
  for (const it of res.items) if (it.d.case === "layer") m = it.d.value.mapData;
  return res.ids.map((id) => m[id.toString()]).filter(Boolean);
}

export const placementListRowData = () => [PlacementListDataType.PLACEMENT];
export function placementsFromList(res: PlacementListResponse): ProductPlacement[] {
  let m: { [k: string]: ProductPlacement } = {};
  for (const it of res.items) if (it.d.case === "placement") m = it.d.value.mapData;
  return res.ids.map((id) => m[id.toString()]).filter(Boolean);
}

// ── By-ids RPCs: flatten map<outer_id, ResponseList> to a flat array ─────────────────────────────

export const stockCostRowData = () => [StockCostDataType.COST];
export function stockCostLines(res: StockCostResponse): StockCostLine[] {
  const out: StockCostLine[] = [];
  for (const [id, list] of Object.entries(res.items)) {
    for (const it of list.items) {
      if (it.d.case === "cost") {
        const line = it.d.value.mapData[id];
        if (line) out.push(line);
      }
    }
  }
  return out;
}

export const productPlacesRowData = () => [ProductPlacesDataType.PLACE];
export function productPlacesFlat(res: ProductPlacesResponse): ProductPlace[] {
  const out: ProductPlace[] = [];
  for (const list of Object.values(res.items)) {
    for (const it of list.items) {
      if (it.d.case === "place") {
        for (const p of Object.values(it.d.value.mapData)) out.push(p);
      }
    }
  }
  // The unplaced pile first, then shelves by label (#151 pick-walk order) — derived from rack_code,
  // since the by-ids map carries no order of its own.
  out.sort((a, b) => {
    const au = a.rackId === 0n;
    const bu = b.rackId === 0n;
    if (au !== bu) return au ? -1 : 1;
    return a.rackCode < b.rackCode ? -1 : a.rackCode > b.rackCode ? 1 : 0;
  });
  return out;
}
