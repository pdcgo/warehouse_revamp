import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { beep } from "../../lib/beep";
import type { ScanCodes } from "./scanCodes";

/** One thing to scan up to a quantity — an order's line, or one product summed over a pick's orders. */
export interface ScanItem {
  id: bigint;
  productId: bigint;
  productCode: string;
  name: string;
  quantity: number;
}

// THE ITEM SCANS' COUNT (the-item-scans-live-on-the-page) — what both pick pages count with: the order's (one product
// summed over every order on it, the-pick-page-takes-any-number-of-orders) and the custom shipment's (its lines,
// through ItemScan). Kept on the page only; nothing is saved per scan, and a reload starts again (the goods are in the
// basket).
//
//   a scan     counts its item up to its quantity — a code of no item here is refused with the wrong sound, one
//              too many with the fulfilled one, and the sentence says which
//   complete   every item exact — what turns Set Picked on
//
// A PRODUCT'S FORMER CODES STILL FIND IT (backlog #152 — a-team-code-change-recomposes-its-product-codes): a scan
// (trimmed, case-insensitive, whole) matches an item by its own code, its product's code NOW, or any code that product
// carried before (`codes`, read once by the page). A code two items' products both answer fills the first of them still
// short, then the next — the rule for one product on two lines.
/**
 * Every code a product's scan takes, lower-cased — its line's own code, then the product's code now and every code it
 * carried before (backlog #152). One rule for every pick page.
 */
export function scanCodesOf(productCode: string, productId: bigint, codes?: ScanCodes): string[] {
  return [...new Set([productCode, ...(codes?.get(productId) ?? [])].map((code) => code.toLowerCase()))];
}

export function useItemScan(items: readonly ScanItem[], codes?: ScanCodes) {
  const { t } = useTranslation();
  const [counts, setCounts] = useState<Map<string, number>>(new Map());
  const [problem, setProblem] = useState("");

  /** Units of an item scanned so far. */
  const have = (item: { id: bigint }) => counts.get(String(item.id)) ?? 0;

  const complete = useMemo(
    () => items.length > 0 && items.every((item) => (counts.get(String(item.id)) ?? 0) === item.quantity),
    [items, counts],
  );

  // Every code each item takes, folded once: its own, then its product's code now and former codes.
  const accepted = useMemo(
    () =>
      new Map(
        items.map((item) => [String(item.id), scanCodesOf(item.productCode, item.productId, codes)]),
      ),
    [items, codes],
  );

  /** Units scanned so far, each item counted up to its quantity — the progress's numerator. */
  const scannedUnits = items.reduce((n, item) => n + Math.min(counts.get(String(item.id)) ?? 0, item.quantity), 0);
  /** Every unit to scan — the progress's denominator. */
  const totalUnits = items.reduce((n, item) => n + item.quantity, 0);

  function scan(code: string) {
    const wanted = code.trim().toLowerCase();
    const matches = items.filter((item) => accepted.get(String(item.id))?.includes(wanted));

    if (matches.length === 0) {
      beep("wrong");
      setProblem(t("picking.scan.unknown", { code }));
      return;
    }

    const item = matches.find((candidate) => (counts.get(String(candidate.id)) ?? 0) < candidate.quantity);

    if (!item) {
      beep("fulfilled");
      setProblem(t("picking.scan.over", { name: matches[0]!.name }));
      return;
    }

    beep("correct");
    setProblem("");
    setCounts((prev) => new Map(prev).set(String(item.id), (prev.get(String(item.id)) ?? 0) + 1));
  }

  return { have, complete, accepted, problem, scan, scannedUnits, totalUnits };
}
