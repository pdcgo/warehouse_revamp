import type { DoorPhoto } from "../../features/restock/doorPhoto";
import type { PickedRack } from "../../features/stock/StockRackSelect";

// WHAT IS TYPED AT THE RACKS for one line of an arrived restock (restock_flow.md, "Penempatan Rak"): its units split into
// rows — good onto a rack (SlotPlacement), broken onto a rack (BrokenSlotPlacement), lost with no rack
// (LostSlotPlacement). The rows must add up to exactly the line's count; the server refuses anything else.

export type RowKind = "good" | "broken" | "lost";

export interface PlaceRow {
  key: number;
  kind: RowKind;
  /** Digits as typed. */
  count: string;
  rack?: PickedRack;
  notes: string;
  /** Picked, NOT sent — this page does not upload it yet (PLACEMENT_PENDING `photo`). */
  photo: DoorPhoto | null;
}

export interface LineDraft {
  rows: PlaceRow[];
  /** The first row holds whatever the other rows leave, until somebody types into it. */
  firstFollows: boolean;
}

let keys = 1;
export const nextKey = () => keys++;

// An untouched line: one good row holding every unit. Its row key comes from the ITEM, so the line read on every render
// keeps one key — a fresh key per render remounted the row (and closed an open rack picker) on any re-render.
export const emptyLine = (itemId: bigint): LineDraft => ({
  rows: [{ key: -Number(itemId), kind: "good", count: "", notes: "", photo: null }],
  firstFollows: true,
});

export const newRow = (kind: RowKind): PlaceRow => ({ key: nextKey(), kind, count: "", notes: "", photo: null });

const big = (digits: string) => (/^\d+$/.test(digits) ? BigInt(digits) : 0n);

export interface LineState {
  /** Each row's count as it will be sent — the first row's remainder while it follows. */
  effective: bigint[];
  placed: bigint;
  /** count − placed: > 0 still to place, < 0 too many. */
  toPlace: bigint;
  good: bigint;
  broken: bigint;
  lost: bigint;
  /** A good or broken row counting something with no rack. */
  needsRack: boolean;
  /** A row counting nothing — it would be refused (count > 0). */
  emptyRow: boolean;
  ready: boolean;
}

export function lineState(count: bigint, d: LineDraft): LineState {
  const others = d.rows.slice(1).reduce((sum, r) => sum + big(r.count), 0n);
  const effective = d.rows.map((r, i) => {
    if (i !== 0 || !d.firstFollows) return big(r.count);
    return count > others ? count - others : 0n;
  });
  const sumOf = (kind: RowKind) => d.rows.reduce((sum, r, i) => (r.kind === kind ? sum + effective[i]! : sum), 0n);
  const placed = effective.reduce((a, b) => a + b, 0n);
  const needsRack = d.rows.some((r, i) => r.kind !== "lost" && effective[i]! > 0n && !r.rack);
  const emptyRow = effective.some((n) => n === 0n);

  return {
    effective,
    placed,
    toPlace: count - placed,
    good: sumOf("good"),
    broken: sumOf("broken"),
    lost: sumOf("lost"),
    needsRack,
    emptyRow,
    ready: placed === count && !needsRack && !emptyRow,
  };
}

/** What still holds a line up — the FIRST of it; its i18n key under `stock.placement.missing`. */
export function lineBlocker(st: LineState): "count" | "rack" | "emptyRow" {
  if (st.toPlace !== 0n) return "count";
  if (st.needsRack) return "rack";
  return "emptyRow";
}
