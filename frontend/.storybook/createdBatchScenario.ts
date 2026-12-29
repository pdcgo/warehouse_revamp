// A BATCH READ AS ONE THE SELLING OWNER CREATED (the-selling-owner-creates-a-batch, point 5 part 3) — set for ONE story by
// batchStub's `batchAsCreatedForStory`, emptied by resetBatchStub in preview's beforeEach. A leaf module, as
// batchPriceScenario.ts is: BOTH batch reads answer it — batchStub.ts (the warehouse's BatchList and BatchDetail) and
// productStub.ts (the owner's OwnerBatchList, which feeds Produk ▸ Batch and a selling team's batch page) — and productStub
// cannot import batchStub, which imports it. No fixture row changes, so no other story's rows or counts move.

import { BatchOrigin } from "../src/gen/warehouse/inventory/v1/inventory_pb";

/** The created batches, by batch id — the restock that is each one's record (*Buat Batch #N*). */
const created = new Map<string, bigint>();

/** batchStub's `batchAsCreatedForStory` — batch `batchId` reads as created, its record `restockId`. */
export function markCreatedBatch(batchId: bigint, restockId: bigint) {
  created.set(batchId.toString(), restockId);
}

export function resetCreatedBatchScenario() {
  created.clear();
}

/**
 * A batch's wire as the server sends a created one (#560: batch_detail.go `batchOriginOf`, read by BatchList, BatchDetail
 * and OwnerBatchList) — origin BATCH_ORIGIN_CREATE_BATCH, `deliveryId` the restock, no resi (a created batch has no
 * parcel) — or the row unchanged when no story marked it.
 */
export function asCreatedWhenMarked<T extends { id: bigint; origin: BatchOrigin; deliveryId: bigint; receiptNo: string }>(row: T): T {
  const restockId = created.get(row.id.toString());
  if (restockId === undefined) return row;

  return { ...row, origin: BatchOrigin.CREATE_BATCH, deliveryId: restockId, receiptNo: "" };
}
