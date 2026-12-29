import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, CloseButton, Dialog, Icon, Portal, Stack } from "@chakra-ui/react";
import { Download } from "lucide-react";

import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { rpcError } from "../../../api/clients";
import { toaster } from "../../../components/feedback/Toaster";
import { ScanHint } from "../../../features/picking/ScanHint";
import { useScannerEvents } from "../../../features/picking/useScannerEvents";
import { type BeepKind, beep } from "../../../lib/beep";
import { csvBlob } from "../../../lib/csvFile";
import { xlsxFile } from "../../../lib/xlsxFile";
import { handoverFilename, handoverTable, readHandoverLines } from "../handoverExport";
import { useStepMove } from "../useStepMove";
import { ManualLabelsButton, ManualLabelsDialog } from "./ManualLabelsDialog";
import { SCAN_LISTING, ScanSummary, ScanTable, useScanRows } from "./scanRows";

// HANDING PARCELS TO THE COURIER, ONE SCAN AT A TIME (scanning-is-the-crews-hands) — PINDAI UNTUK DISERAHKAN: the scanner
// listening, heard with no field (useScannerEvents), and Input Manual for the labels it cannot read. The dialog of Pindai
// untuk Kemas, with one more button: the list as a file (handoverExport).
//
// ALWAYS A MASS (the-handover-scan-is-always-a-mass): scans collect into the list, and one button hands them over together —
// Selesai dikemas (packed) → Sudah diserahkan (shipping).
//
//   • a parcel at another step is not valid, with the sound of where it is (soundOfInvalid)
//   • a parcel still marked Cetak ulang label is not valid — the check-error sound
//     (a-parcel-marked-for-reprint-is-not-handed-over); the server refuses its move from every door too
//   • the same label scanned twice is one row — only the fulfilled sound
//   • the button is off while the list holds no parcel that can be handed over
//   • no proof or manifest is printed; the parcels of the chosen tab are counted per courier (CourierCounts)
//
// THE LABEL IS LOOKED UP ON THE SERVER among this warehouse's orders (lookupLabel). SEVERAL live orders on one code hand
// NONE over (two-orders-on-one-label-are-shown-not-chosen); a cancelled one is skipped, so a live order beside its cancelled
// twin is handed over as the only one.
//
// EVERY CODE IS A ROW (scanRows) — scanned or typed, none turned away. Valid: one live order, Selesai dikemas, its label not
// waiting for a reprint.
const handsOver = (order: Order) => order.status === OrderStatus.PACKED && !order.reprintLabel;

/** What a parcel that cannot be handed over sounds like — by where its order is. */
function soundOfInvalid(order: Order | undefined): BeepKind {
  switch (order?.status) {
    // Brought to the courier before it was packed — the spoken "belum selesai packing".
    case OrderStatus.PENDING:
    case OrderStatus.PROCESSED:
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

export function HandoverScanDialog({
  open,
  warehouseId,
  onClose,
}: {
  open: boolean;
  warehouseId: bigint | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { move } = useStepMove(warehouseId);
  const { rows, shown, tab, setTab, validOf, scan, addMany, reload, recheck, clear, markDone } = useScanRows(
    warehouseId,
    handsOver,
    soundOfInvalid,
  );
  const [submitting, setSubmitting] = useState(false);
  const [exporting, setExporting] = useState(false);
  // Input Manual — opened by its button, never there from the start.
  const [typing, setTyping] = useState(false);

  const good = rows.filter((row) => !row.asking && validOf(row) === "valid");
  const ready = good.filter((row) => !row.done);
  const listing = rows.length > 0;

  function close() {
    clear();
    onClose();
  }

  // THE SCANNER IS HEARD WITHOUT A FIELD while the dialog is open.
  useScannerEvents((code) => void scan(code), open);

  // EKSPOR — every row of the list as a file, whatever tab is open.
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

  async function handOverAll() {
    setSubmitting(true);
    // ONE CALL FOR THE BATCH (one-status-change-for-every-plain-move), each parcel with its own result.
    const batch = ready;
    const results = await move(
      batch.map((row) => row.orders[0]!),
      "handover",
      { quiet: true },
    );
    const movedIds = new Set(results.filter((result) => result.moved).map((result) => String(result.orderId)));
    const done = movedIds.size;

    markDone(batch.filter((row) => movedIds.has(String(row.orders[0]!.id))).map((row) => row.code));
    // Each as it is now — the handed-over ones at their new status, a refused one at whatever kept it back.
    await Promise.all(batch.map((row) => reload(row.code)));

    setSubmitting(false);
    beep(done === batch.length ? "correct" : "checkError");
    toaster.create({ type: done > 0 ? "success" : "error", title: t("warehouseOrders.handover.done", { count: done }) });
  }

  const manualButton = <ManualLabelsButton testId="handover-manual" onClick={() => setTyping(true)} />;

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(e) => !e.open && close()}
      // Only its own buttons close it — a stray click or Esc would lose what was scanned.
      closeOnInteractOutside={false}
      closeOnEscape={false}
      size={listing ? "xl" : "lg"}
      scrollBehavior="inside"
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid="handover-dialog" {...(listing ? SCAN_LISTING : undefined)}>
            <Dialog.Header>
              <Dialog.Title>{t("warehouseOrders.handover.title")}</Dialog.Title>
            </Dialog.Header>
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>

            {listing && (
              <ScanSummary
                rows={rows}
                shown={shown}
                tab={tab}
                onTab={setTab}
                validOf={validOf}
                validStatus={OrderStatus.PACKED}
                action={manualButton}
                testId="handover"
              />
            )}

            <Dialog.Body>
              <Stack gap="field">
                {/* Only while nothing is listed — once the list has a row, the list is the screen
                    (the-scan-icon-shows-only-before-a-list). */}
                {!listing && (
                  <ScanHint size="stage" text={t("warehouseOrders.handover.scanHint")} action={manualButton} testId="handover-scan-hint" />
                )}

                {listing && (
                  <Stack gap="1" data-testid="handover-entries">
                    <ScanTable rows={shown} validOf={validOf} onReload={(code) => void recheck(code)} testId="handover" />
                  </Stack>
                )}
              </Stack>
            </Dialog.Body>

            <Dialog.Footer>
              <Button
                variant="outline"
                loading={exporting}
                // A row still being asked has no status to write yet.
                disabled={!listing || rows.some((row) => row.asking)}
                data-testid="handover-export"
                onClick={() => void exportAll()}
              >
                <Icon as={Download} boxSize="4" />
                {t("orders.export.action")}
              </Button>
              <Button
                colorPalette="brand"
                loading={submitting}
                disabled={ready.length === 0}
                data-testid="handover-submit"
                onClick={() => void handOverAll()}
              >
                {t("warehouseOrders.handover.submit", { count: ready.length })}
              </Button>
            </Dialog.Footer>
            {/* Not waited for: the lines are on the list at once, each loading until it answers. */}
            {typing && (
              <ManualLabelsDialog testId="handover-manual-dialog" onSubmit={(codes) => void addMany(codes)} onClose={() => setTyping(false)} />
            )}
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
