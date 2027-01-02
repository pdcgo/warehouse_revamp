import {
  type RestockRequest,
  type RestockRequestItem,
  RestockRequestStatus,
} from "../../gen/warehouse/inventory/v1/restock_request_pb";
import type { PickedProduct } from "../../components/products/ProductSelect";
import { toRupiah } from "../../features/restock/counting";
import type { RefCheck } from "../../features/restock/queries";

// The restock form's rules, in one place — the page reads them and so do its stories, and a second copy of "what may
// change while the box is at the door" is how the screen and the server start disagreeing.

/**
 * What the form may change — a fact of the restock's STATUS, never of who is looking:
 *
 *   create   → a new restock: everything.
 *   ongoing  → everything (a-restock-is-edited-only-while-ongoing).
 *   arrived  → the LINES only — each line's count, total and note, and a new line may be added (with a note) but
 *              none removed (the-lines-stay-editable-until-accepted, lines-can-be-added-not-removed-while-arrived).
 *              The paying account, the invoice, the parcel and a STORED line's supplier are closed; a line added now
 *              may name its own (a-line-added-after-arrival-names-its-supplier).
 *   closed   → nothing: accepted, lost or cancelled — or not this team's restock to edit.
 */
export type FormMode = "create" | "ongoing" | "arrived" | "closed";

export function modeFor(request: RestockRequest, teamId: bigint): FormMode {
  // Only the RAISING team edits (the-warehouse-signs-and-accepts-the-team-does-the-rest). The warehouse can read the
  // restock, so its detail call succeeds — the form must not offer it fields the server will refuse.
  if (request.requestingTeamId !== teamId) return "closed";

  switch (request.status) {
    case RestockRequestStatus.ONGOING:
      return "ongoing";
    case RestockRequestStatus.ARRIVED:
      return "arrived";
    default:
      return "closed";
  }
}

/**
 * WHAT A LINE'S PRICE BOX HOLDS — a restock's line is typed as its TOTAL, as the invoice prints it
 * (a-line-is-typed-as-its-total); a created batch's as the price of ONE unit (the-selling-owner-creates-a-batch, point 5
 * part 2: *Harga satuan*, not a total — there is no invoice behind it, and the unit price is the batch's `price_unit`).
 */
export type Priced = "total" | "unit";

/**
 * One editable line. The numbers are STRINGS while typed (an empty box is not 0); the identity is the product — a
 * restock lists each product once (a-product-appears-once-per-restock), and the picker cannot tick one twice.
 */
export interface LineDraft {
  /** The stored line's id; 0n for a line added in this edit. */
  itemId: bigint;
  productId: bigint;
  productCode: string;
  name: string;
  /** How many were ordered (a-line-is-typed-as-its-total). */
  count: string;
  /** The line's TOTAL as the invoice prints it; the per-piece price is derived for display only. */
  total: string;
  /** A created batch's line: the price of ONE unit, typed (`Priced` "unit"); the restock form leaves it empty. */
  unitPrice: string;
  /** Any team's supplier; 0n = not connected (a-line-connects-to-any-teams-supplier-from-a-popup). */
  supplierId: bigint;
  /** One of that supplier's stores; 0n = none (a-line-may-name-a-supplier-without-a-channel). */
  supplierChannelId: bigint;
  /**
   * The line takes the form's SUPPLIER FOR ALL PRODUCTS (one-supplier-for-all-in-two-steps) — a screen convenience,
   * never sent: the line still saves its own supplier and store. False once the line picks its own.
   */
  followsAll: boolean;
  /** The selling team's note on the line — "extra stock" (three-notes-one-writer-each). */
  note: string;
  /** Display only — the restock line stores no picture. */
  imageUrl: string;
  thumbnailUrl: string;
  /**
   * Was on the restock when it was loaded. While ARRIVED a stored line cannot be removed and its supplier cannot
   * change; a line added in this edit can be dropped again (it was never saved), must carry a note, and may name its
   * supplier (a-line-added-after-arrival-names-its-supplier).
   */
  stored: boolean;
}

export function lineFromPicked(p: PickedProduct): LineDraft {
  return {
    itemId: 0n,
    productId: p.id,
    productCode: p.productCode,
    name: p.name,
    count: "1",
    total: "",
    unitPrice: "",
    supplierId: 0n,
    supplierChannelId: 0n,
    followsAll: false,
    note: "",
    imageUrl: p.defaultImageUrl ?? "",
    thumbnailUrl: p.defaultImageThumbnailUrl ?? "",
    stored: false,
  };
}

/**
 * A stored line, as the form edits it. `priced` "unit" (a created batch) seeds the UNIT price box from the line's stored
 * `price_unit` — kept as typed since #560; a restock's line is edited as its total, and its box stays empty.
 */
export function lineFromItem(item: RestockRequestItem, priced: Priced = "total"): LineDraft {
  return {
    itemId: item.id,
    productId: item.productId,
    productCode: item.productCode,
    name: item.name,
    count: String(item.count),
    total: String(item.total),
    unitPrice: priced === "unit" ? String(item.priceUnit) : "",
    supplierId: item.supplierId,
    supplierChannelId: item.supplierChannelId,
    followsAll: false,
    note: item.note,
    imageUrl: "",
    thumbnailUrl: "",
    stored: true,
  };
}

/** Whether the line's supplier may change — closed on a STORED line while the box is at the door. */
export function supplierOpen(mode: FormMode, line: LineDraft): boolean {
  return !(mode === "arrived" && line.stored);
}

/**
 * The supplier every open line already shares — what an edit opens with as its supplier for all products
 * (one-supplier-for-all-in-two-steps). ONE line counts: its supplier is all of them (owner, seeing a one-product restock
 * open with the supplier part empty: *"maksudku untuk supplier paling atas sendiri"*, an-edit-opens-with-its-one-supplier).
 * Null with no open line, or when any of them differs or names none.
 */
export function sharedSupplier(
  mode: FormMode,
  lines: LineDraft[],
): { supplierId: bigint; supplierChannelId: bigint } | null {
  const open = lines.filter((l) => supplierOpen(mode, l));
  const first = open[0];
  if (!first || first.supplierId === 0n) return null;

  const same = open.every((l) => l.supplierId === first.supplierId && l.supplierChannelId === first.supplierChannelId);

  return same ? { supplierId: first.supplierId, supplierChannelId: first.supplierChannelId } : null;
}

/** A count is a whole number of at least 1; anything else reads as 0, which no line may carry. */
export function toQty(raw: string): number {
  const n = Number(raw);
  if (raw.trim() === "" || !Number.isInteger(n) || n < 1) return 0;

  return n;
}

/**
 * The line's money — the typed total; blank reads as 0, which the form no longer saves (the-count-and-total-are-required).
 * A created batch's line (`priced` "unit") is its unit price × its count.
 */
export function lineMoney(line: LineDraft, priced: Priced = "total"): number {
  if (priced === "unit") return toRupiah(line.unitPrice) * toQty(line.count);

  return toRupiah(line.total);
}

/**
 * What one piece cost — derived on a restock's line, total ÷ count, rounded only where it is shown; 0 while the count is
 * not valid. On a created batch's line it is what was typed.
 */
export function perPiece(line: LineDraft, priced: Priced = "total"): number {
  if (priced === "unit") return toRupiah(line.unitPrice);

  const qty = toQty(line.count);

  return qty > 0 ? lineMoney(line) / qty : 0;
}

/** A line added while the box is at the door must say why (lines-can-be-added-not-removed-while-arrived). */
export function needsNote(mode: FormMode, line: LineDraft): boolean {
  return mode === "arrived" && !line.stored && line.note.trim() === "";
}

/**
 * The restock's money as the selling team agreed to it: the goods plus the shipping it paid — and NEVER the courier's
 * charge at the door, which the warehouse paid later and is owed back as its own debt
 * (the-couriers-charge-stays-out-of-total). The form has no such field, and this is why. A created batch has no shipping:
 * its total is the goods.
 */
export function totals(lines: LineDraft[], shippingCost: string, priced: Priced = "total") {
  const goods = lines.reduce((sum, l) => sum + lineMoney(l, priced), 0);
  const shipping = priced === "unit" ? 0 : toRupiah(shippingCost);

  return { goods, shipping, total: goods + shipping };
}

/** What still stands between the form and Save — each an i18n key under `restock.form.missing`. */
export type MissingId =
  | "lines"
  | "count"
  | "total"
  | "unitPrice"
  | "newLineNote"
  | "warehouse"
  | "account"
  | "invoiceRefTaken"
  | "invoiceRefChecking"
  | "courier"
  | "receipt"
  | "receiptTaken"
  | "receiptChecking";

/**
 * IN THE ORDER THE FORM IS CHECKED (owner: *"untuk urutan validasi restocknya mulai dari produk, gudang, rekening, resi"*,
 * *"di produk perlu cek semuanya punya supplier dulu"*, the-checks-run-products-warehouse-account-resi): the products —
 * there are some, every count is real, an added one says why (a supplier is OPTIONAL — owner 2026-11-27,
 * the-supplier-popup-points-to-create-supplier-when-none-exists, restock.md given 15) — then the warehouse, then
 * the payment card top to bottom: the paying account, the Order ID not on another restock, the courier, the resi — given,
 * and not on another restock (the-courier-is-required-on-the-form, a-reference-in-use-stops-the-restock-form). The first
 * entry is the one the line by Buat Restok names.
 *
 * A reference still being CHECKED holds Buat back too: a check that a quick click could outrun is not a check.
 *
 * ⚠ Stricter than the server: it takes a restock with no courier or no resi, and a resi or
 * Order ID another restock holds. A supplier closed by the box's arrival, and the payment and parcel closed with it,
 * are never asked for — they cannot be given.
 *
 * A CREATED BATCH (`priced` "unit", the-selling-owner-creates-a-batch) asks the products — each with a count and a UNIT
 * price — and the warehouse, and stops there: it names no paying account and has no parcel (point 1, point 5 part 2).
 */
export function missingParts(args: {
  mode: FormMode;
  warehouseId: bigint;
  financeAccountId: bigint;
  shipmentId: bigint;
  receipt: string;
  invoiceRefCheck: RefCheck["state"];
  receiptCheck: RefCheck["state"];
  lines: LineDraft[];
  priced?: Priced;
}): MissingId[] {
  const { mode, warehouseId, financeAccountId, shipmentId, receipt, invoiceRefCheck, receiptCheck, lines } = args;
  const priced = args.priced ?? "total";
  const out: MissingId[] = [];
  const parcelOpen = mode !== "arrived";

  // A created batch's warehouse stands over its products, so it is asked for first there.
  if (priced === "unit" && warehouseId === 0n) out.push("warehouse");
  if (lines.length === 0) out.push("lines");
  if (lines.some((l) => toQty(l.count) < 1)) out.push("count");
  // A TOTAL ABOVE ZERO on every line (owner: *"jumlah dan total produk juga wajib"*, the-count-and-total-are-required) —
  // a blank total no longer passes as a free sample. A created batch's line: a unit price above zero.
  if (priced === "unit" ? lines.some((l) => toRupiah(l.unitPrice) <= 0) : lines.some((l) => lineMoney(l) <= 0)) {
    out.push(priced === "unit" ? "unitPrice" : "total");
  }
  if (lines.some((l) => needsNote(mode, l))) out.push("newLineNote");
  if (priced !== "unit" && warehouseId === 0n) out.push("warehouse");
  // REQUIRED (a-restock-names-its-paying-account). While arrived it is closed, and was set when the restock was
  // raised, so it is not asked for again — nor is anything closed with it. A created batch has neither.
  if (!parcelOpen || priced === "unit") return out;

  if (financeAccountId === 0n) out.push("account");
  // The Order ID is optional — but one another restock holds is not given.
  if (invoiceRefCheck === "taken") out.push("invoiceRefTaken");
  if (invoiceRefCheck === "checking") out.push("invoiceRefChecking");
  if (shipmentId === 0n) out.push("courier");
  if (receipt.trim() === "") out.push("receipt");
  if (receiptCheck === "taken") out.push("receiptTaken");
  if (receiptCheck === "checking") out.push("receiptChecking");

  return out;
}
