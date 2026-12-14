// HOW A COUNTED LINE'S THREE PARTS SIT — WHAT IT IS · WHAT ARRIVED · WHERE IT GOES (a-counted-line-is-three-columns) —
// from the width of the COLUMN the cards are in, not the window's: beside an info column a card is ~600px wide on a 1280px
// screen (the-accept-page-puts-the-box-left-and-the-info-right). Accept Delivery's line first, then Accept Return's
// (the-return-accept-is-accept-deliverys), so the two pages fold at the same widths.

export type LineLayout = "three" | "two" | "stack";

export function lineLayout(columnWidth: number): LineLayout {
  // 52rem — what the three columns had at `xl` on a full-width page, the smallest they were ever drawn in.
  if (columnWidth >= 832) return "three";
  // 34rem — a count and a placement picker side by side, each still typeable.
  if (columnWidth >= 544) return "two";
  return "stack";
}

/** The grid each layout draws — areas `product`, `count`, `place`. */
export const LINE_GRID: Record<LineLayout, { columns: string; areas: string }> = {
  three: { columns: "minmax(0, 3fr) minmax(0, 4fr) minmax(0, 4fr)", areas: `"product count place"` },
  two: { columns: "minmax(0, 1fr) minmax(0, 1fr)", areas: `"product product" "count place"` },
  stack: { columns: "minmax(0, 1fr)", areas: `"product" "count" "place"` },
};
