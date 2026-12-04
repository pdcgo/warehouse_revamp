import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { beep } from "../../lib/beep";
import type { ScanCodes } from "./scanCodes";
import { scanCodesOf } from "./useItemScan";

/** One product of one order — what a count is kept for. */
export interface PickPair {
  orderId: bigint;
  productId: bigint;
  productCode: string;
  name: string;
  /** How many of it the order wants. */
  need: number;
}

const keyOf = (orderId: bigint, productId: bigint) => `${orderId}:${productId}`;

// THE PICK'S COUNT — kept per ORDER × PRODUCT (a-product-is-fulfilled-by-scan-or-by-hand), the one truth both views read:
// a product card sums its product over the orders, an AWB card is one order's product, an order is fulfilled when every
// product of it is. Kept on the page only (the-item-scans-live-on-the-page): nothing is saved, a reload starts again.
// Shared by the pick page and Pindai untuk Kemas's table of orders (the-pick-station-packs-a-table-of-orders).
//
//   scan(code)          the first order, in the list's order, still short of a product the code names gets one more —
//                       and that order × product is returned, so a screen can say which box it goes into;
//                       a code of nothing here, or one past every order's need, is refused with the wrong sound
//   forget(order)       an order leaves the count — packed, or taken off the table — so it starts at nothing if it comes back
//   step(product, ±1)   by hand — one more to the first order still short of it, one less from the last that has one;
//                       with an order, that order's own
//   fill(product)       by hand, the whole of it — every order's need of the product (or the one order's)
//
// A code names a product by its code now or any it carried (scanCodesOf, backlog #152).
export function usePickCounts(pairs: readonly PickPair[], codes?: ScanCodes) {
  const { t } = useTranslation();
  const [counts, setCounts] = useState<ReadonlyMap<string, number>>(new Map());
  const [problem, setProblem] = useState("");

  const accepted = useMemo(() => {
    const out = new Map<string, string[]>();
    for (const pair of pairs) {
      const key = pair.productId.toString();
      if (!out.has(key)) out.set(key, scanCodesOf(pair.productCode, pair.productId, codes));
    }
    return out;
  }, [pairs, codes]);

  const have = (orderId: bigint, productId: bigint) => counts.get(keyOf(orderId, productId)) ?? 0;

  /** Units of a product counted over every order on the page. */
  const productHave = (productId: bigint) =>
    pairs.filter((pair) => pair.productId === productId).reduce((n, pair) => n + have(pair.orderId, pair.productId), 0);

  /** Units of an order counted, each product up to its need. */
  const orderHave = (orderId: bigint) =>
    pairs
      .filter((pair) => pair.orderId === orderId)
      .reduce((n, pair) => n + Math.min(have(pair.orderId, pair.productId), pair.need), 0);

  /** Every product of the order counted to its need. */
  const orderDone = (orderId: bigint) => {
    const own = pairs.filter((pair) => pair.orderId === orderId);
    return own.length > 0 && own.every((pair) => have(pair.orderId, pair.productId) === pair.need);
  };

  const picked = pairs.reduce((n, pair) => n + Math.min(have(pair.orderId, pair.productId), pair.need), 0);
  const total = pairs.reduce((n, pair) => n + pair.need, 0);

  function bump(pair: PickPair, delta: number) {
    setCounts((prev) => {
      const key = keyOf(pair.orderId, pair.productId);
      const next = Math.min(pair.need, Math.max(0, (prev.get(key) ?? 0) + delta));
      return new Map(prev).set(key, next);
    });
  }

  /** Whether a code names a product here — what a screen that takes labels too asks before it looks the code up. */
  function names(code: string) {
    const wanted = code.trim().toLowerCase();
    return pairs.some((pair) => accepted.get(pair.productId.toString())?.includes(wanted));
  }

  function scan(code: string): PickPair | undefined {
    const wanted = code.trim().toLowerCase();
    const named = pairs.filter((pair) => accepted.get(pair.productId.toString())?.includes(wanted));

    if (named.length === 0) {
      beep("wrong");
      setProblem(t("picking.scan.unknown", { code }));
      return undefined;
    }

    const short = named.find((pair) => have(pair.orderId, pair.productId) < pair.need);
    if (!short) {
      beep("wrong");
      setProblem(t("picking.scan.over", { name: named[0]!.name }));
      return undefined;
    }

    beep("fulfilled");
    setProblem("");
    bump(short, 1);
    return short;
  }

  function forget(orderId: bigint) {
    const prefix = `${orderId}:`;
    setCounts((prev) => new Map([...prev].filter(([key]) => !key.startsWith(prefix))));
  }

  function step(productId: bigint, delta: 1 | -1, orderId?: bigint) {
    const own = pairs.filter((pair) => pair.productId === productId && (orderId === undefined || pair.orderId === orderId));
    const target =
      delta > 0
        ? own.find((pair) => have(pair.orderId, pair.productId) < pair.need)
        : [...own].reverse().find((pair) => have(pair.orderId, pair.productId) > 0);
    if (!target) return;
    setProblem("");
    bump(target, delta);
  }

  function fill(productId: bigint, orderId?: bigint) {
    setProblem("");
    setCounts((prev) => {
      const next = new Map(prev);
      for (const pair of pairs) {
        if (pair.productId === productId && (orderId === undefined || pair.orderId === orderId)) {
          next.set(keyOf(pair.orderId, pair.productId), pair.need);
        }
      }
      return next;
    });
  }

  return {
    have,
    productHave,
    orderHave,
    orderDone,
    accepted,
    picked,
    total,
    complete: total > 0 && picked === total,
    problem,
    names,
    scan,
    forget,
    step,
    fill,
  };
}
