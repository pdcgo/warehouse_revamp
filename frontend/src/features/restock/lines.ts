import type { TFunction } from "i18next";
import type { RestockRequestItem } from "../../gen/warehouse/inventory/v1/restock_request_pb";

// How a restock LINE reads, shared by the two detail pages.
//
// The tables themselves are not shared — a buyer's table and a receiving warehouse's table show different columns —
// but what a single line MEANS is one answer, and two copies of it is how one page starts rounding a unit price
// differently from the other.

// A line's money is STORED as the total, as the invoice prints it (a-line-is-typed-as-its-total).
export function lineTotal(item: RestockRequestItem): number {
  return item.total;
}

// What one piece cost, DERIVED: 10.000 over 3 pieces is 3.333,33… while the line still totals 10.000. The server stores
// and sends the same figure as `price_unit`; worked out here too so a line being typed shows it before it is saved.
export function unitPrice(item: RestockRequestItem): number {
  if (item.count <= 0n) return 0;

  return item.total / Number(item.count);
}

/** One place a line's good units went: the rack's code and how many went there. */
export interface LinePlace {
  key: string;
  code: string;
  quantity: bigint;
}

// Where a line's good units went — each rack drawn as a pill, its units in a coloured circle (owner, 2026-12-17,
// the-warehouse-detail-reads-a-problem-in-badges-and-a-place-as-a-pill). Every unit in stock is on a placement
// (there-is-no-unplaced-pile), so there are two cases:
//
//   nothing arrived good → [] (rendered "—").
//   a placement id       → its CODE, because "A-01-3" is painted on the aisle and "7" is not. An id that cannot be
//                          resolved says so, rather than showing a number nobody can walk to.
export function linePlaces(t: TFunction, item: RestockRequestItem, codes: Record<string, string>): LinePlace[] {
  return item.placements.map((p) => ({
    key: p.placementId.toString(),
    code: codes[p.placementId.toString()] ?? t("restock.detail.rackUnknown"),
    quantity: p.quantity,
  }));
}
