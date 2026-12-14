import { withMarkup } from "../../lib/markup";
import type { OwnerStockRow } from "./adapt";

// WHAT THE DISCOVER DETAIL READS FOR THE TEAM'S OWN PRODUCT — its price, from its own cost. Another team's stock, on its
// way and cross price are REAL on the card (2026-11-14) and on the detail (DiscoverStockByIds,
// `useDiscoverStockByWarehouse`); their samples are gone, and so is the division's (2026-12-10, backlog #343: the row's
// `divisions` on Discover, division.ts `divisionsOf` on the detail).

/** A price range, both ends — money is a `number` (exact double) everywhere. */
export interface PriceRange {
  min: number;
  max: number;
}

/**
 * WHAT THE TEAM'S OWN PRODUCT COST, and the cross price over it (`discover-shows-the-cross-price`) — the discover
 * detail's figures for a product the team standing here owns, from its own OwnerStockByIds (the cost no other team may
 * read). Never costed: neither — a dash, never a zero it did not claim. Another team's product reads its cross price from
 * DiscoverStockByIds instead, as its card does.
 */
export function ownPriceOf(markupBps: number, stock?: OwnerStockRow): { cross?: PriceRange; cost?: PriceRange } {
  if (stock?.costKnown !== true) {
    return {};
  }

  return {
    cross: { min: withMarkup(stock.costMin, markupBps), max: withMarkup(stock.costMax, markupBps) },
    cost: { min: stock.costMin, max: stock.costMax },
  };
}
