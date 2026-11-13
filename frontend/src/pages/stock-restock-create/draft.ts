import type { PickedProduct } from "../../components/products/ProductSelect";

// THE DRAFT of a new stock_thoni restock — what RestockCreateRequest carries (restock_flow.md, "Transaksi restock dibuat").
// Amounts stay STRINGS of digits as typed, so a cleared box is empty rather than 0.

/** One line: a product of THIS team, where it was bought, how many, and what they cost (exclude shipping). */
export interface LineDraft {
  productId: bigint;
  productCode: string;
  name: string;
  imageUrl?: string;
  thumbnailUrl?: string;
  supplierId: bigint;
  /** The supplier's store it was bought from; 0n = offline (restock_flow.md: `supplier_channel_id`, optional). */
  supplierChannelId: bigint;
  /** Follows the supplier for all products until the line picks its own. */
  followsAll: boolean;
  count: string;
  total: string;
}

export function lineFromPicked(p: PickedProduct): LineDraft {
  return {
    productId: p.id,
    productCode: p.productCode,
    name: p.name,
    imageUrl: p.defaultImageUrl,
    thumbnailUrl: p.defaultImageThumbnailUrl,
    supplierId: 0n,
    supplierChannelId: 0n,
    followsAll: true,
    count: "",
    total: "",
  };
}

/** Digits as typed → bigint; empty is 0. */
export const big = (digits: string) => (/^\d+$/.test(digits) ? BigInt(digits) : 0n);

/** The price of one piece, for the eye only — what is stored is the TOTAL (floor, as the placement freezes it). */
export function perPiece(line: LineDraft): bigint {
  const count = big(line.count);
  return count > 0n ? big(line.total) / count : 0n;
}

/** Goods + shipping = what the paying account is charged. */
export function totals(lines: LineDraft[], shippingFee: string) {
  const goods = lines.reduce((sum, l) => sum + big(l.total), 0n);
  const shipping = big(shippingFee);
  return { goods, shipping, total: goods + shipping, units: lines.reduce((sum, l) => sum + big(l.count), 0n) };
}

/** What Create waits for, in the page's order — its i18n key is `stock.restockCreate.missing.<id>`. */
export type MissingId = "products" | "count" | "total" | "supplier" | "warehouse" | "payment" | "courier" | "receipt";

export function missingParts(args: {
  lines: LineDraft[];
  warehouseId: bigint;
  paymentId: bigint;
  shippingId: bigint;
  receipt: string;
}): MissingId[] {
  const { lines } = args;
  const out: MissingId[] = [];

  if (lines.length === 0) out.push("products");
  if (lines.some((l) => big(l.count) < 1n)) out.push("count");
  // A total of 0 is a real answer (the contract takes gte 0) — only an EMPTY box is missing.
  if (lines.some((l) => l.total === "")) out.push("total");
  if (lines.some((l) => l.supplierId <= 0n)) out.push("supplier");
  if (args.warehouseId <= 0n) out.push("warehouse");
  if (args.paymentId <= 0n) out.push("payment");
  if (args.shippingId <= 0n) out.push("courier");
  if (args.receipt.trim() === "") out.push("receipt");

  return out;
}
