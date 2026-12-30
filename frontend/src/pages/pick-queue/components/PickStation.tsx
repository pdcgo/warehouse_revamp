import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, CloseButton, Dialog, Icon, Portal, Stack } from "@chakra-ui/react";
import { ClipboardList } from "lucide-react";

import { PICK_STATUSES, isPickable } from "../../../features/picking/pickable";
import { ScanHint } from "../../../features/picking/ScanHint";
import { useScannerEvents } from "../../../features/picking/useScannerEvents";
import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { useIsMobile } from "../../../layouts/shell";
import { ManualLabelsButton, ManualLabelsDialog } from "./ManualLabelsDialog";
import { SCAN_LISTING, ScanSummary, ScanTable, useScanRows } from "./scanRows";

// PINDAI UNTUK AMBIL — A LIST OF ORDERS FOR THE PICK (the-pick-scan-lists-orders-for-the-pick-page). The warehouse list's
// header opens it for a writer; a monitoring team keeps Scan Label. Packing what was picked is Pindai untuk Kemas's
// (PackScanDialog).
//
//   nothing scanned                      a list
//        (((▣)))                         [Total 4] [Valid 3] [Tidak valid 1] [Tidak ditemukan 0]
//     Scan resi paket …                  ✓ Valid jika statusnya [Perlu konfirmasi] [Pengambilan] [Pengemasan]
//      [⌨ Input Manual]                  (Semua) (Valid) …                        [⌨ Input Manual]
//                                        #id · resi · Order ID · status · valid · ↻ ✕     ← newest on top
//                                                            [Batal] [▤ Ambil Pesanan 3]  → the pick, over the list
//
// EVERY CODE IS A ROW (scanRows) — scanned with no field, or typed in Input Manual; none is turned away. Valid: one live
// order still to pick (isPickable). Ambil Pesanan takes the valid ones. Nothing here moves an order — it only gathers them.

/** The order's name on the crew's screens: its marketplace ref, or `#id` when it has none. */
export function refOf(order: { id: bigint; orderExternalRefId?: string }): string {
  return order.orderExternalRefId ? order.orderExternalRefId : `#${order.id}`;
}

/** The station's opening — a new token each time, so it starts with an empty list. */
export interface StationOpening {
  token: number;
}

/** The station's dialog — full screen on a phone, wider once it lists something. Closed while `opened` is null. */
export function PickStation({
  warehouseId,
  opened,
  onClose,
  onPick,
}: {
  warehouseId: bigint;
  opened: StationOpening | null;
  onClose: () => void;
  /** Opens the pick for these orders. */
  onPick: (ids: bigint[]) => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  // Whether it lists anything — the dialog grows for its table.
  const [listing, setListing] = useState(false);

  return (
    <Dialog.Root
      open={opened !== null}
      onOpenChange={(e) => !e.open && onClose()}
      // Only its own buttons close it — a stray click or Esc would lose what was scanned.
      closeOnInteractOutside={false}
      closeOnEscape={false}
      size={isMobile ? "full" : listing ? "xl" : "lg"}
      placement={isMobile ? undefined : "center"}
      scrollBehavior="inside"
      lazyMount
      unmountOnExit
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid="pick-station" {...(listing && !isMobile ? SCAN_LISTING : undefined)}>
            <Dialog.Header>
              <Dialog.Title>{t("warehouseOrders.pickStation.title")}</Dialog.Title>
            </Dialog.Header>
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>

            {opened && (
              <StationBody key={opened.token} warehouseId={warehouseId} onClose={onClose} onPick={onPick} onListing={setListing} />
            )}
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

/** Scan to Pick takes an order still to pick. */
const picks = (order: Order) => isPickable(order.status);

function StationBody({
  warehouseId,
  onClose,
  onPick,
  onListing,
}: {
  warehouseId: bigint;
  onClose: () => void;
  onPick: (ids: bigint[]) => void;
  onListing: (listing: boolean) => void;
}) {
  const { t } = useTranslation();
  const { rows, shown, tab, setTab, validOf, scan, addMany, recheck, remove } = useScanRows(warehouseId, picks, () => "wrong");
  // Input Manual — opened by its button, never there from the start.
  const [typing, setTyping] = useState(false);
  const valid = rows.filter((row) => !row.asking && validOf(row) === "valid");
  const listing = rows.length > 0;

  useEffect(() => {
    onListing(listing);
    return () => onListing(false);
  }, [listing, onListing]);

  // THE SCANNER IS HEARD WITHOUT A FIELD — what is typed into Input Manual's box is the box's alone.
  useScannerEvents((code) => void scan(code), true);

  // AMBIL PESANAN — the pick with the valid orders, in the order they were scanned.
  function pickThem() {
    const ids = [...valid].reverse().map((row) => row.orders[0]!.id);
    onClose();
    onPick(ids);
  }

  const manualButton = <ManualLabelsButton testId="pick-station-manual" onClick={() => setTyping(true)} />;

  return (
    <>
      {listing && (
        <ScanSummary
          rows={rows}
          shown={shown}
          tab={tab}
          onTab={setTab}
          validOf={validOf}
          validStatuses={PICK_STATUSES}
          action={manualButton}
          testId="pick-station"
        />
      )}

      <Dialog.Body>
        <Stack gap="field">
          {/* THE SCANNER LISTENING — big, only while the list is empty (the-scan-icon-shows-only-before-a-list). */}
          {!listing && (
            <ScanHint size="stage" text={t("warehouseOrders.pickStation.scanHint")} action={manualButton} testId="pick-station-scan-hint" />
          )}

          {listing && (
            <Stack gap="2" data-testid="pick-station-list">
              <ScanTable rows={shown} validOf={validOf} onReload={(code) => void recheck(code)} onRemove={remove} testId="pick-station" />
            </Stack>
          )}
        </Stack>
      </Dialog.Body>

      <Dialog.Footer>
        <Button variant="outline" data-testid="pick-station-cancel" onClick={onClose}>
          {t("common.cancel")}
        </Button>
        <Button colorPalette="brand" disabled={valid.length === 0} data-testid="pick-station-pick" onClick={pickThem}>
          <Icon as={ClipboardList} boxSize="4" />
          {t("warehouseOrders.pickStation.pick", { count: valid.length })}
        </Button>
      </Dialog.Footer>

      {/* Not waited for: the lines are on the list at once, each loading until it answers. */}
      {typing && (
        <ManualLabelsDialog testId="pick-station-manual-dialog" onSubmit={(codes) => void addMany(codes)} onClose={() => setTyping(false)} />
      )}
    </>
  );
}
