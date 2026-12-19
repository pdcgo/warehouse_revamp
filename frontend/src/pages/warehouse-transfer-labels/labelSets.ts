import { useMemo } from "react";
import { useQueries } from "@tanstack/react-query";

import { warehouseTransferClient } from "../../api/clients";
import { key } from "../../api/queryClient";
import type { LabelSet, RunLabel } from "../../features/labels/labelSet";
import { useRackCodes } from "../../features/racks/queries";
import { directionFor, problemUnits } from "../../features/warehouseTransfer/summary";
import { toPrint } from "../../features/warehouseTransfer/transferPick";
import type { WarehouseTransfer } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { WarehouseTransferStatus } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";

/** One transfer's labels, and the transfer once it is in. */
export interface TransferLabelSet extends LabelSet {
  transfer: WarehouseTransfer | null;
}

// A TRANSFER'S LABELS ARE IN THE TRANSFER, as a restock's are (labels-print-from-arrived):
//   Tiba      its own lines — one per product, as many as were sent, no placement
//   Diterima  one per placement — where this warehouse put the good units; broken and missing ones have none
function labelsOf(transfer: WarehouseTransfer, rackCodes: Record<string, string>): RunLabel[] {
  return transfer.items.flatMap((item) => {
    const label = { productId: item.productId, productCode: item.productCode, name: item.name, batchId: 0n };
    if (transfer.status === WarehouseTransferStatus.ARRIVED) return [{ ...label, quantity: item.count, placementCode: "" }];

    return item.placements.map((place) => ({
      ...label,
      quantity: place.quantity,
      // A rack the warehouse's list does not name reads as its number.
      placementCode: rackCodes[place.placementId.toString()] ?? `#${place.placementId}`,
    }));
  });
}

/**
 * Every transfer's labels, in the order given. ⚠ ONE CALL PER TRANSFER (pending.ts): no read takes several ids yet. Only the
 * ones coming to this warehouse — what leaves it is labelled where it lands.
 */
export function useTransferLabelSets(warehouseId: bigint | undefined, ids: bigint[]): TransferLabelSet[] {
  const racks = useRackCodes({ warehouseId: warehouseId ?? 0n, enabled: warehouseId !== undefined });
  const answers = useQueries({
    queries: ids.map((transferId) => ({
      queryKey: key.warehouseTransfer(warehouseId, { transferId: transferId.toString() }),
      enabled: warehouseId !== undefined,
      queryFn: async () =>
        (await warehouseTransferClient.warehouseTransferDetail({ teamId: warehouseId!, transferId })).transfer ?? null,
    })),
  });
  const answered = answers.map((a) => `${a.status}:${a.dataUpdatedAt}:${a.errorUpdatedAt}`).join("|");

  return useMemo(
    () =>
      ids.map((id, i): TransferLabelSet => {
        const answer = answers[i];
        const base = { id, transfer: null, error: null, arrived: false, labels: [], excludedCount: 0n };
        const transfer = answer?.data;

        if (!transfer) {
          if (answer?.isError) return { ...base, state: "error", error: answer.error };
          return { ...base, state: answer?.isPending ? "loading" : "error" };
        }
        if (directionFor(transfer, warehouseId!) !== "incoming") return { ...base, state: "error" };
        if (!toPrint(transfer.status)) return { ...base, transfer, state: "notPrintable" };
        if (transfer.status === WarehouseTransferStatus.ARRIVED) {
          return { ...base, transfer, state: "ready", arrived: true, labels: labelsOf(transfer, {}) };
        }
        // Counted in: its labels name their racks, so they wait for the warehouse's list.
        if (!racks.data) return { ...base, transfer, state: racks.isError ? "error" : "loading", error: racks.error };

        return { ...base, transfer, state: "ready", labels: labelsOf(transfer, racks.data), excludedCount: problemUnits(transfer) };
      }),
    // The ids and what each read answered are the whole input; the query objects themselves are new on each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ids.join(","), warehouseId, answered, racks.data, racks.status],
  );
}
