import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Icon } from "@chakra-ui/react";
import { Download } from "lucide-react";

import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { rpcError } from "../../../api/clients";
import { toaster } from "../../../components/feedback/Toaster";
import type { BeepKind } from "../../../lib/beep";
import { csvBlob } from "../../../lib/csvFile";
import { xlsxFile } from "../../../lib/xlsxFile";
import { handoverFilename, handoverTable, readHandoverLines } from "../handoverExport";
import { type ScanMove, ScanMoveDialog, type ScanMoveList } from "./ScanMoveDialog";

/** What a parcel that cannot be handed over sounds like — by where its order is. */
function soundOfInvalid(order: Order | undefined): BeepKind {
  switch (order?.status) {
    // Brought to the courier before it was packed — the spoken "belum selesai packing".
    case OrderStatus.PENDING:
    case OrderStatus.PROCESSED:
    case OrderStatus.PICKED:
      return "notPacked";
    case OrderStatus.SHIPPING:
    case OrderStatus.SHIPPED:
    case OrderStatus.COMPLETED:
      return "onTheWay";
    case OrderStatus.RETURN:
    case OrderStatus.RETURN_COMPLETED:
      return "returned";
    case OrderStatus.CANCEL:
      return "wrong";
    // Several orders on one label, a label to reprint, a problem.
    default:
      return "checkError";
  }
}

const HAND_OVER: ScanMove = {
  from: OrderStatus.PACKED,
  // A parcel still marked Cetak ulang label is not valid (a-parcel-marked-for-reprint-is-not-handed-over); the server refuses
  // its move from every door too.
  fits: (order) => order.status === OrderStatus.PACKED && !order.reprintLabel,
  to: "handover",
  soundOfInvalid,
  words: "handover",
  testId: "handover",
};

// HANDING PARCELS TO THE COURIER — PINDAI UNTUK DISERAHKAN: Selesai dikemas (packed) → Sudah diserahkan (shipping), with one
// more button: the list as a file (handoverExport).
export function HandoverScanDialog({
  open,
  warehouseId,
  onClose,
}: {
  open: boolean;
  warehouseId: bigint | undefined;
  onClose: () => void;
}) {
  return (
    <ScanMoveDialog
      open={open}
      warehouseId={warehouseId}
      act={HAND_OVER}
      beside={(list) => <ExportButton warehouseId={warehouseId} list={list} />}
      onClose={onClose}
    />
  );
}

/** EKSPOR — every row of the list as a file, whatever tab is open. */
function ExportButton({ warehouseId, list: { rows, validOf } }: { warehouseId: bigint | undefined; list: ScanMoveList }) {
  const { t } = useTranslation();
  const [exporting, setExporting] = useState(false);

  async function exportAll() {
    if (warehouseId === undefined) return;

    setExporting(true);
    try {
      const table = handoverTable(rows, await readHandoverLines(warehouseId, rows), validOf, t);
      // Only the download is xlsxFile's — it loads its writer when an .xlsx is written, never here.
      xlsxFile.save(csvBlob(table.headings, table.rows), handoverFilename(t));
      toaster.create({ type: "success", title: t("common.export.ready") });
    } catch (err) {
      toaster.create({ type: "error", title: t("common.export.failed"), description: rpcError(err) });
    } finally {
      setExporting(false);
    }
  }

  return (
    <Button
      variant="outline"
      loading={exporting}
      // A row still being asked has no status to write yet.
      disabled={rows.length === 0 || rows.some((row) => row.asking)}
      data-testid="handover-export"
      onClick={() => void exportAll()}
    >
      <Icon as={Download} boxSize="4" />
      {t("orders.export.action")}
    </Button>
  );
}
