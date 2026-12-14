import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { BatchOrigin } from "../../../gen/warehouse/inventory/v1/inventory_pb";
import { AdjustStockDialog, type AdjustReason } from "../../../features/inventory/AdjustStockDialog";
import { useBatchDetail, useBatchPlacements } from "../../../features/inventory/queries";

// SESUAIKAN STOK FROM A ROW OF THE BATCH LIST (owner: *"kasih action, 4 alasan penyesuaian jadi actionnya … semua
// ellipsis"*, a-batchs-row-adjusts-by-its-four-reasons) — the batch page's own dialog, on the row's batch and opened on the
// reason its menu item named. The list's row carries neither the product's record nor where it sits nor the racks the batch
// was put on, so this reads them for the ONE batch picked — the batch page's own two reads — and opens the dialog once the
// product has answered. Mounted by the list only while a row's item is picked, beside the table, never inside the row.
export function BatchAdjust({
  warehouseId,
  batchId,
  reason,
  onClose,
}: {
  warehouseId: bigint;
  batchId: bigint;
  reason: AdjustReason;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const query = useBatchDetail({ warehouseId, batchId });
  const data = query.data;
  const batch = data?.batch;
  const product = data?.product;
  // The racks it was put on — the dialog offers those alone (the-adjust-dialog-leads-with-what-it-adjusts).
  const racks = useBatchPlacements({ warehouseId, batchId, page: 1, pageSize: 200 });
  const rackIds = useMemo(() => [...new Set((racks.data?.shelves ?? []).map((s) => s.rackId))], [racks.data]);

  if (!batch || !product) return null;

  return (
    <AdjustStockDialog
      warehouseId={warehouseId}
      product={product}
      // *Tersedia* is the PRODUCT's units — the sum of where it sits now, as on the batch's page.
      currentOnHand={(data.places ?? []).reduce((sum, p) => sum + p.onHand, 0n)}
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      places={data.places}
      fixedBatch={{
        id: batch.id,
        ready: batch.ready,
        source:
          batch.origin === BatchOrigin.RETURN
            ? t("batches.fromReturn")
            : batch.deliveryId > 0n
              ? t("batches.fromRestock", { id: batch.deliveryId.toString() })
              : "",
        rackIds,
      }}
      initialReason={reason}
    />
  );
}
