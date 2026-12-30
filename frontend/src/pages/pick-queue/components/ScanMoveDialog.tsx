import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, CloseButton, Portal, Stack } from "@chakra-ui/react";

import { useSheetFrame } from "../../../components/chrome/sheetFrame";
import type { Order, OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { toaster } from "../../../components/feedback/Toaster";
import { ScanHint } from "../../../features/picking/ScanHint";
import { useScannerEvents } from "../../../features/picking/useScannerEvents";
import { type BeepKind, beep } from "../../../lib/beep";
import type { WarehouseStep } from "../../../features/picking/steps";
import { useStepMove } from "../../../features/picking/useStepMove";
import { ManualLabelsButton, ManualLabelsDialog } from "./ManualLabelsDialog";
import { SCAN_LISTING, type ScanRow, ScanSummary, ScanTable, type ScanValid, useScanRows } from "./scanRows";

/** What one of these dialogs does: which orders it takes, where it moves them, and in which words. */
export interface ScanMove {
  /** The one status whose orders are valid — said under the summary. */
  from: OrderStatus;
  /** Whether the move takes this order — at `from`, and nothing else in its way. */
  fits: (order: Order) => boolean;
  to: WarehouseStep;
  /** What a parcel it does not take sounds like — by where its order is. */
  soundOfInvalid: (order: Order | undefined) => BeepKind;
  /** Its words: `warehouseOrders.<words>.title`, `.scanHint`, `.submit`, `.done`. */
  words: "packScan" | "handover";
  testId: string;
}

/** The list as it stands, for the button a dialog adds beside its act. */
export interface ScanMoveList {
  rows: ScanRow[];
  validOf: (row: ScanRow) => ScanValid;
  /** Closes the dialog and empties the list. */
  close: () => void;
}

// SCANNED PARCELS, MOVED TOGETHER (scanning-is-the-crews-hands) — Pindai untuk Kemas and Pindai untuk Diserahkan: the
// scanner listening, heard with no field (useScannerEvents), and Input Manual for the labels it cannot read.
//
// ALWAYS A MASS (the-handover-scan-is-always-a-mass): scans collect into the list, and one button moves them together.
//
//   • a parcel at another step is not valid, with the sound of where it is (`soundOfInvalid`)
//   • the same label scanned twice is one row — only the fulfilled sound
//   • the button is off while the list holds no parcel the move takes
//   • no proof or manifest is printed; the parcels of the chosen tab are counted per courier (CourierCounts)
//
// THE LABEL IS LOOKED UP ON THE SERVER among this warehouse's orders (lookupLabel). SEVERAL live orders on one code move
// NONE of them (two-orders-on-one-label-are-shown-not-chosen); a cancelled one is skipped, so a live order beside its
// cancelled twin moves as the only one.
//
// EVERY CODE IS A ROW (scanRows) — scanned or typed, none turned away.
export function ScanMoveDialog({
  open,
  warehouseId,
  act,
  beside,
  onClose,
}: {
  open: boolean;
  warehouseId: bigint | undefined;
  act: ScanMove;
  /** The button beside the act's own. */
  beside: (list: ScanMoveList) => ReactNode;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { move } = useStepMove(warehouseId);
  const { rows, shown, tab, setTab, validOf, scan, addMany, reload, recheck, clear, markDone } = useScanRows(
    warehouseId,
    act.fits,
    act.soundOfInvalid,
  );
  const [submitting, setSubmitting] = useState(false);
  // Input Manual — opened by its button, never there from the start.
  const [typing, setTyping] = useState(false);

  const { testId } = act;
  const words = `warehouseOrders.${act.words}`;
  const ready = rows.filter((row) => !row.asking && !row.done && validOf(row) === "valid");
  const listing = rows.length > 0;
  // On a phone a drawer over the whole screen.
  const { Frame, sheet, content, footer } = useSheetFrame({ full: true });

  function close() {
    clear();
    onClose();
  }

  // THE SCANNER IS HEARD WITHOUT A FIELD while the dialog is open.
  useScannerEvents((code) => void scan(code), open);

  async function moveAll() {
    setSubmitting(true);
    // ONE CALL FOR THE BATCH (one-status-change-for-every-plain-move), each parcel with its own result.
    const batch = ready;
    const results = await move(
      batch.map((row) => row.orders[0]!),
      act.to,
      { quiet: true },
    );
    const movedIds = new Set(results.filter((result) => result.moved).map((result) => String(result.orderId)));
    const done = movedIds.size;

    markDone(batch.filter((row) => movedIds.has(String(row.orders[0]!.id))).map((row) => row.code));
    // Each as it is now — the moved ones at their new status, a refused one at whatever kept it back.
    await Promise.all(batch.map((row) => reload(row.code)));

    setSubmitting(false);
    beep(done === batch.length ? "correct" : "checkError");
    toaster.create({ type: done > 0 ? "success" : "error", title: t(`${words}.done`, { count: done }) });
  }

  const manualButton = <ManualLabelsButton line={sheet && listing} testId={`${testId}-manual`} onClick={() => setTyping(true)} />;

  return (
    <Frame.Root
      open={open}
      onOpenChange={(e) => !e.open && close()}
      // Only its own buttons close it — a stray click or Esc would lose what was scanned.
      closeOnInteractOutside={false}
      closeOnEscape={false}
      placement={sheet ? "bottom" : "center"}
      size={sheet ? undefined : listing ? "xl" : "lg"}
      scrollBehavior={sheet ? undefined : "inside"}
    >
      <Portal>
        <Frame.Backdrop />
        <Frame.Positioner>
          <Frame.Content data-testid={`${testId}-dialog`} {...(sheet ? content : listing ? SCAN_LISTING : undefined)}>
            <Frame.Header>
              <Frame.Title>{t(`${words}.title`)}</Frame.Title>
            </Frame.Header>
            <Frame.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Frame.CloseTrigger>

            {listing && (
              <ScanSummary
                rows={rows}
                shown={shown}
                tab={tab}
                onTab={setTab}
                validOf={validOf}
                validStatuses={[act.from]}
                action={sheet ? undefined : manualButton}
                testId={testId}
              />
            )}

            <Frame.Body {...(sheet && !listing ? { display: "flex", flexDirection: "column", justifyContent: "center" } : undefined)}>
              <Stack gap="field">
                {/* Only while nothing is listed — once the list has a row, the list is the screen
                    (the-scan-icon-shows-only-before-a-list). */}
                {!listing && (
                  <ScanHint size="stage" text={t(`${words}.scanHint`)} action={manualButton} testId={`${testId}-scan-hint`} />
                )}

                {listing && (
                  <Stack gap="3" data-testid={`${testId}-entries`}>
                    <ScanTable rows={shown} validOf={validOf} onReload={(code) => void recheck(code)} testId={testId} />
                    {/* A phone types a label after the list's last row. */}
                    {sheet && manualButton}
                  </Stack>
                )}
              </Stack>
            </Frame.Body>

            <Frame.Footer {...footer}>
              {beside({ rows, validOf, close })}
              <Button
                colorPalette="brand"
                loading={submitting}
                disabled={ready.length === 0}
                data-testid={`${testId}-submit`}
                onClick={() => void moveAll()}
              >
                {t(`${words}.submit`, { count: ready.length })}
              </Button>
            </Frame.Footer>
            {/* Not waited for: the lines are on the list at once, each loading until it answers. */}
            {typing && (
              <ManualLabelsDialog
                testId={`${testId}-manual-dialog`}
                onSubmit={(codes) => void addMany(codes)}
                onClose={() => setTyping(false)}
              />
            )}
          </Frame.Content>
        </Frame.Positioner>
      </Portal>
    </Frame.Root>
  );
}
