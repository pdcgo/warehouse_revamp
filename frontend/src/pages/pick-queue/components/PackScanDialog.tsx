import { useTranslation } from "react-i18next";
import { Button } from "@chakra-ui/react";

import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import type { BeepKind } from "../../../lib/beep";
import { type ScanMove, ScanMoveDialog } from "./ScanMoveDialog";

/** What a parcel that cannot be packed sounds like — by where its order is; a resi scanned on the page alike. */
export function soundOfInvalid(order: Order | undefined): BeepKind {
  switch (order?.status) {
    case OrderStatus.PACKED:
      return "fulfilled";
    case OrderStatus.SHIPPING:
    case OrderStatus.SHIPPED:
    case OrderStatus.COMPLETED:
      return "onTheWay";
    case OrderStatus.RETURN:
    case OrderStatus.RETURN_COMPLETED:
      return "returned";
    case OrderStatus.CANCEL:
      return "wrong";
    // Its goods not picked yet, several orders on one label, a problem.
    default:
      return "checkError";
  }
}

const PACK: ScanMove = {
  from: OrderStatus.PICKED,
  fits: (order) => order.status === OrderStatus.PICKED,
  to: "packed",
  soundOfInvalid,
  words: "packScan",
  testId: "pack-scan",
};

// PINDAI UNTUK KEMAS — the packing table's scan (picked-stands-between-confirmed-and-packed): Pengemasan → Selesai
// dikemas, by the label alone. The goods were scanned at the racks, in the pick, and are not scanned again.
export function PackScanDialog({
  open,
  warehouseId,
  onClose,
}: {
  open: boolean;
  warehouseId: bigint | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation();

  return (
    <ScanMoveDialog
      open={open}
      warehouseId={warehouseId}
      act={PACK}
      beside={({ close }) => (
        <Button variant="outline" data-testid="pack-scan-close" onClick={close}>
          {t("common.close")}
        </Button>
      )}
      onClose={onClose}
    />
  );
}
