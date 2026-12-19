import type { WarehouseTransfer } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { WarehouseTransferStatus as S } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { type PickSource, sortRacks } from "../picking/bulkPick";
import { TRANSFER_PATH } from "./summary";

// A TRANSFER AS THE PICK PAGE READS IT — its lines, each with the racks the system chose at create (`picks`). The page is
// the orders' (PickListView); a transfer carries its racks itself, so nothing is joined to it.

/** The transfers' pick list — `?ids=601,602`, read back as the orders' is (bulkPickIdsOf). */
export function transferPickPath(ids: readonly (bigint | string)[]): string {
  return `${TRANSFER_PATH}/pick?ids=${ids.join(",")}`;
}

/** Cetak Label for the transfers coming in — `?ids=604,605`, the restock labels' address shape (useLabelSources). */
export function transferLabelsPath(ids: readonly (bigint | string)[]): string {
  return `${TRANSFER_PATH}/labels?ids=${ids.join(",")}`;
}

/** What has labels, as a restock does: at the door, or counted in (labels-print-from-arrived). */
export const toPrint = (status: S) => status === S.ARRIVED || status === S.ACCEPTED;

/** Only one just opened is picked: after *Selesai Diproses* its goods are off the racks and in the box. */
export const toPick = (status: S) => status === S.CREATED;

/** Its lines, as the pick page counts them. A rack the warehouse's list does not name reads as its number. */
export function pickSourceOf(transfer: WarehouseTransfer, rackCodes: ReadonlyMap<string, string>): PickSource {
  const lines = transfer.items.map((item) => {
    const racks = sortRacks(
      item.picks.map((pick) => ({
        rackId: pick.placementId,
        rackCode: rackCodes.get(pick.placementId.toString()) ?? `#${pick.placementId}`,
        quantity: Number(pick.quantity),
      })),
    );
    const quantity = Number(item.count);

    return {
      productId: item.productId,
      name: item.name,
      productCode: item.productCode,
      quantity,
      racks,
      unrecorded: Math.max(0, quantity - racks.reduce((n, rack) => n + rack.quantity, 0)),
    };
  });

  return {
    id: transfer.id,
    pickable: toPick(transfer.status),
    lines,
    units: lines.reduce((n, line) => n + line.quantity, 0),
  };
}
