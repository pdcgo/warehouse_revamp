import type { PickedProduct } from "../../../components/products/ProductSelect";
import type { Product } from "../../../gen/warehouse/product/v1/product_pb";
import { type BundleRecord, lineState, unavailable } from "../../bundles/adapt";
import type { LineDraft } from "../lines";
import { lineFor, toQty } from "../lines";

// A BUNDLE ON AN ORDER, as the screen holds it while it is being edited.
//
// ⚠ THE ORDER STILL HOLDS PRODUCTS. A bundle is a RECIPE — it puts product lines on the order and
// says how many of each — not a thing the warehouse stocks (the-order-keeps-only-product-lines).
// Everything downstream already works in products: stock is drawn per product, HPP is recorded per
// product, the cross-team fee is charged per owning team's products, and a return comes back as
// products.
//
// What follows from that: a substituted slot re-totals BY ITSELF, because the money side is the sum
// of what actually went in. A bundle needs no price of its own.

/**
 * A bundle as it is picked — from BundleList, each line with the product it names (ProductByIds). One
 * slot per line, named by its default product: a bundle has no slot labels of its own.
 */
export interface PickedBundle {
  id: bigint;
  name: string;
  slots: {
    productId: bigint;
    productCode: string;
    name: string;
    ruleQty: number;
    /** Locked by its owner, or archived — the slot starts EMPTY, for the CS to fill with something else. */
    unavailable?: "locked" | "archived";
  }[];
}

/** A bundle and its resolved products, as a pick. A product not resolved is named by its id. */
export function pickedBundle(bundle: BundleRecord, products: Map<string, Product> | undefined): PickedBundle {
  return {
    id: bundle.id,
    name: bundle.name,
    slots: bundle.lines.map((line) => {
      const product = products?.get(line.productId.toString());
      const state = lineState(product, bundle.teamId);

      return {
        productId: line.productId,
        productCode: product?.productCode ?? "",
        name: product?.name ?? `#${line.productId}`,
        ruleQty: line.quantity,
        unavailable: unavailable(state) ? (state as "locked" | "archived") : undefined,
      };
    }),
  };
}

/** One slot of an added bundle: the rule it carries, and the products currently filling it. */
export interface SlotDraft {
  id: string;
  /** The default product's name — what the slot is for, even once it is filled with something else. */
  label: string;
  /** Why the default product cannot be used: the slot starts empty (a-borrowed-product-never-blocks-its-owner). */
  unavailable?: "locked" | "archived";
  /** Units per ONE bundle. The cap is this × the bundle's quantity. */
  ruleQty: number;
  /**
   * What is in the slot. A LIST rather than one product, because the owner's rule is that a slot can
   * be split — "one product empty → substitute another, several products allowed" — and the cap is
   * on the slot's TOTAL, not on any one product in it.
   */
  fills: LineDraft[];
}

export interface BundleDraft {
  /** Unique per ADDED bundle: the same bundle can go on one order twice. */
  key: string;
  bundleId: bigint;
  name: string;
  /** Kept as a string while editing — an empty input is not 0. */
  quantity: string;
  /**
   * How many bundles the slots were last filled for — the quantity, except while the box is empty or 0 mid-typing, when
   * the slots wait at the last number (`bundleAt`).
   */
  slotsAt: number;
  slots: SlotDraft[];
}

export function bundleFor(picked: PickedBundle, key: string): BundleDraft {
  return {
    key,
    bundleId: picked.id,
    name: picked.name,
    quantity: "1",
    slotsAt: 1,
    slots: picked.slots.map((slot) => ({
      id: slot.productId.toString(),
      label: slot.name,
      unavailable: slot.unavailable,
      ruleQty: slot.ruleQty,
      // The default product, at the rule's quantity for one bundle. Substituting is untick/tick in
      // the same picker the order's own lines use, so a slot is filled the way a line is picked.
      // An UNAVAILABLE one starts empty — an order cannot take it, so the CS fills the slot instead.
      fills: slot.unavailable
        ? []
        : [
            {
              ...lineFor({ id: slot.productId, productCode: slot.productCode, name: slot.name }),
              quantity: String(slot.ruleQty),
            },
          ],
    })),
  };
}

/**
 * A newly ticked product, as a slot fill.
 *
 * It starts at the slot's rule for ONE bundle rather than at 1: a substitute is standing in for what
 * the bundle says should be there, so the quantity somebody means is the one the slot was already
 * carrying. They can still type over it.
 */
export function fillFor(product: PickedProduct, ruleQty: number): LineDraft {
  return { ...lineFor(product), quantity: String(Math.max(ruleQty, 1)) };
}

/** How many units this slot may hold: the bundle's rule × how many bundles were ordered. */
export function slotCap(slot: SlotDraft, bundleQuantity: string): number {
  return slot.ruleQty * toQty(bundleQuantity);
}

/** How many units are actually in it, across every product filling it. */
export function slotFilled(slot: SlotDraft): number {
  return slot.fills.reduce((sum, f) => sum + toQty(f.quantity), 0);
}

/**
 * The bundle at a new quantity — its slots go with it (`a-bundle-line-carries-its-quantity`: *Paket Hemat x 3 on an
 * order*, Kopi 6, Teh 3; #268). A slot holds its rule × the bundles ordered, so every slot that was FULL at the quantity
 * it was filled for stays full: each product in it × new ÷ old — one product simply goes to its rule × the new quantity.
 * ⚠ My reading where the decision is silent: a slot the person left short or over, or a split that would not come out in
 * whole units, keeps what was typed; Create waits until it is full (`unfilledSlots`). An empty box or a 0 is a number
 * still being typed: the slots wait at the last one.
 */
export function bundleAt(bundle: BundleDraft, quantity: string): BundleDraft {
  const to = toQty(quantity);
  if (to === 0 || to === bundle.slotsAt) return { ...bundle, quantity };

  const from = bundle.slotsAt;

  return { ...bundle, quantity, slotsAt: to, slots: bundle.slots.map((slot) => slotAt(slot, from, to)) };
}

function slotAt(slot: SlotDraft, from: number, to: number): SlotDraft {
  if (slotFilled(slot) !== slot.ruleQty * from) return slot;

  const scaled = slot.fills.map((f) => (toQty(f.quantity) * to) / from);
  if (!scaled.every(Number.isInteger)) return slot;

  return { ...slot, fills: slot.fills.map((f, i) => (toQty(f.quantity) === 0 ? f : { ...f, quantity: String(scaled[i]) })) };
}

/**
 * How many slots are not exactly full — short of their rule × the bundles ordered (an incomplete bundle: the customer
 * paid for a full one), or over it (more goods than the bundle says, past the slot's limit). Create waits for none (#268).
 */
export function unfilledSlots(bundles: BundleDraft[]): number {
  return bundles.reduce((n, b) => n + b.slots.filter((s) => slotFilled(s) !== slotCap(s, b.quantity)).length, 0);
}

/**
 * Every product line a bundle puts on the order, flattened.
 *
 * This is what the rest of the screen sees: stock and HPP are read for these ids alongside the
 * manually picked ones, and they are counted into the totals and the invoice the same way. Nothing
 * downstream of this function knows a bundle was involved.
 */
export function bundleLines(bundles: BundleDraft[]): LineDraft[] {
  return bundles.flatMap((b) => b.slots.flatMap((s) => s.fills));
}
