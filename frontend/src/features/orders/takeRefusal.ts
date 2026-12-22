import { ConnectError } from "@connectrpc/connect";

import { InventoryServiceErrorSchema } from "../../gen/warehouse/inventory/v1/inventory_error_pb";
import { OrderTransactionRefusalReason } from "../../gen/warehouse/inventory/v1/order_transaction_pb";

// WHY THE WAREHOUSE REFUSED AN ORDER'S TAKE — read off the error OrderCreate answered with, from the form or a draft's Promote.
//
// Placing an order draws its goods in the same transaction (#149), so a refusal of the take IS a refused order. The
// take answers with ONE reason and every line it names (a-refusal-names-its-reason-and-every-line), as the
// `order_transaction_refused` case of inventory's `InventoryServiceError` — the error's detail
// (each-service-declares-its-refusals-as-one-error-oneof) — and selling passes that error through unchanged, its code
// and its detail; selling's own used key reads as that case too (a-used-key-reads-as-inventorys-refusal). Decoding it
// here is what lets the form say "Kopi: wants 3, the warehouse holds 1" instead of a status code — the form's own
// words (orderForm.refusal.*), not rpcError's one sentence. Shared by the two screens that place orders, so they cannot
// read it two ways.

/**
 * One line the take refused. `available` is what the warehouse holds for not-enough-stock, and what the racks no stock
 * count holds for being-counted; 0 otherwise. `countingSessionId` is the count holding the rest — being-counted only.
 */
export interface RefusedLine {
  productId: bigint;
  wanted: bigint;
  available: bigint;
  countingSessionId?: bigint;
}

export interface TakeRefusal {
  reason: OrderTransactionRefusalReason;
  lines: RefusedLine[];
}

/** The take's refusal carried by `err`, or `undefined` when the error is anything else. */
export function takeRefusalOf(err: unknown): TakeRefusal | undefined {
  const [wrapper] = ConnectError.from(err).findDetails(InventoryServiceErrorSchema);
  const e = wrapper?.err;
  if (e?.case !== "orderTransactionRefused") return undefined;

  const refusal = e.value;

  return {
    reason: refusal.reason,
    lines: refusal.lines.map((line) => ({
      productId: line.productId,
      wanted: line.wanted,
      available: line.available,
      countingSessionId: line.countingSessionId,
    })),
  };
}

/** The reason as the i18n catalogue names it — `orderForm.refusal.<kind>`. */
export type RefusalKind = "notEnoughStock" | "beingCounted" | "notAllowed" | "keyUsed" | "other";

export function refusalKind(reason: OrderTransactionRefusalReason): RefusalKind {
  switch (reason) {
    case OrderTransactionRefusalReason.NOT_ENOUGH_STOCK:
      return "notEnoughStock";
    // A stock count holds some of the units (a-lock-stops-sales-and-cancels-too) — the warehouse has them, but not free.
    case OrderTransactionRefusalReason.BEING_COUNTED:
      return "beingCounted";
    case OrderTransactionRefusalReason.NOT_ALLOWED:
      return "notAllowed";
    case OrderTransactionRefusalReason.KEY_USED:
      return "keyUsed";
    default:
      return "other";
  }
}
