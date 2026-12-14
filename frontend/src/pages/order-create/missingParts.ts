import type { BundleDraft } from "../../features/orders/form/bundles";
import { toQty } from "../../features/orders/lines";
import type { LineDraft } from "../../features/orders/lines";
import type { OrderContents } from "./formState";

// WHAT THE READY LINE OVER CREATE CAN NAME (a-save-button-says-what-it-waits-for — its 🔄 of 2026-12-11 puts the order
// form in, backlog #384): every part `canSave` waits for that has NO voice of its own, in the order the form asks for it
// — the warehouse band, the receipt card's order ID and courier, the order information's shop, sell price and order
// date, the goods, the customer's name. The ready line shows the first; `+N more` the rest.
//
// ⚠ NOT HERE, ON PURPOSE: what Create waits for that already says so where it stands — a line the warehouse cannot
// fill (the alert at the top), a closed shop (its alert), the warehouse's fee refusal (its sentence under the band), a
// borrowed product's return map and a bundle slot not filled to its rule (their lines under the button). Naming them
// twice would make two places to read one reason.
export const MISSING_PARTS = [
  "warehouse",
  "ref",
  "courier",
  "shop",
  "sellPrice",
  "orderDate",
  "products",
  "bundles",
  "quantity",
  "customerName",
] as const;

export type MissingPart = (typeof MISSING_PARTS)[number];

export function missingParts(args: {
  warehouseId: bigint;
  orderRef: string;
  shipmentChannelId: bigint;
  shopId: bigint;
  sellPrice: number;
  orderDate: string;
  contents: OrderContents;
  /** The hand-picked lines (items). */
  lines: LineDraft[];
  bundles: BundleDraft[];
  /** Every line the order would carry — the hand-picked ones and the bundles' fills, as `canSubmit` reads them. */
  allLines: LineDraft[];
  /** Bundle slots not filled to their rule — they have their own line under the button. */
  slotsUnfilled: number;
  customerName: string;
}): MissingPart[] {
  const missing: MissingPart[] = [];

  if (args.warehouseId <= 0n) missing.push("warehouse");
  if (args.orderRef.trim() === "") missing.push("ref");
  if (args.shipmentChannelId <= 0n) missing.push("courier");
  if (args.shopId <= 0n) missing.push("shop");
  if (!(args.sellPrice > 0)) missing.push("sellPrice");
  if (args.orderDate === "") missing.push("orderDate");

  // THE GOODS — the same test `canSubmit` makes (at least one line, each with a product and a quantity), named by what
  // the person has to do about it.
  const goodsReady = args.allLines.length >= 1 && args.allLines.every((l) => l.productId > 0n && toQty(l.quantity) >= 1);
  if (!goodsReady) {
    if (args.contents === "items") {
      missing.push(args.lines.length === 0 ? "products" : "quantity");
    } else if (args.bundles.length === 0) {
      missing.push("bundles");
    } else if (args.slotsUnfilled === 0) {
      // A bundle with nothing it could hold (a quantity of 0): no slot line speaks for it, so this one does.
      missing.push("quantity");
    }
  }

  if (args.customerName.trim() === "") missing.push("customerName");

  return missing;
}

// WHERE A NAME TAKES YOU (the-ready-line-jumps-to-what-it-names): the `data-jump` of the part's field — the three about
// the goods share the goods' card.
export function jumpTargetOf(part: string): string {
  return part === "products" || part === "bundles" || part === "quantity" ? "lines" : part;
}
