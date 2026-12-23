import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useCanWrite, useTeam } from "../team/TeamContext";
import { useLocation, useNavigate } from "react-router-dom";
import { Box, Button, Field, HStack, Icon, IconButton, Input, Menu, Portal, Stack, Text } from "@chakra-ui/react";
import { ClipboardList, ClipboardPen, MoreHorizontal, PackageCheck, PackageOpen, Printer, Truck } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { rpcError } from "../../api/clients";
import type { WarehouseTransfer } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { WarehouseTransferStatus as S } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import {
  useArriveWarehouseTransfer,
  useCorrectTransferReceivedCount,
  useShipWarehouseTransfer,
} from "./queries";
import { TRANSFER_PATH, brokenOf, directionFor } from "./summary";
import { transferLabelsPath, transferPickPath } from "./transferPick";
import { TransferActEffect, TransferInfoCard } from "./TransferInfoCard";
import { canCorrectReceivedCount } from "../receivedCount/rules";
import { CorrectReceivedCountDialog, type CorrectedLineInput } from "../receivedCount/CorrectReceivedCountDialog";
import { CompactActions } from "../../components/chrome/CompactActions";
import { FootActions } from "../../components/chrome/FootActions";
import type { RowMenuItem } from "../../components/chrome/RowMenu";
import { RowStepButton } from "../../components/chrome/RowStepButton";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { toaster } from "../../components/feedback/Toaster";
import { ShipmentChannelSelect } from "../../components/pickers/ShipmentChannelSelect";
import { ReceiptDropField, type ReceiptValue, emptyReceipt } from "../../components/orders/ReceiptUpload";
import { useClosingMenuLetsGoOfTheFocus } from "../../components/chrome/RowMenu";
import { fromHere } from "../../lib/cameFrom";

// WHAT A WAREHOUSE MAY DO TO A TRANSFER, BY STATUS AND BY SIDE — the one matrix both the warehouse list's rows and the
// warehouse detail's header read (the-team-opens-the-sender-ships-the-receiver-accepts). A warehouse is A for the
// transfers leaving it and B for those coming to it, so which acts it sees depends on which end it is:
//
//   A (outgoing)  created  → Pick           its Daftar Ambil (pages/warehouse-transfer-pick), where it is picked and marked
//                                           processed; from then on the team cannot cancel
//                 process  → Ship           courier, tracking number, label photo (the-sender-enters-the-courier-at-ship)
//   B (incoming)  shipped  → Sign · Accept  a box opened and counted on arrival is signed and accepted as one act
//                 arrived  → Accept · Print signed for, waiting to be counted; its labels print already, without placements
//                 lost     → Sign           the box turned up after all — signed for as arrived
//                 accepted → Print          its labels, one per placement — not a status change, so a monitor has it too
//                            Correct Received Count   on the transfer's OWN page only, for B's Owner or Admin and Root /
//                                                     the System Administrator (the-received-count-prototype-is-accepted)
//
// Cancelling, marking lost and editing the cost are the SELLING team's, and never appear here.
export type WarehouseTransferAction = "pick" | "ship" | "arrive" | "accept" | "print" | "correctCount";

export function warehouseTransferActions(
  status: S,
  side: "outgoing" | "incoming" | "none",
): WarehouseTransferAction[] {
  if (side === "outgoing") {
    if (status === S.CREATED) return ["pick"];
    if (status === S.PROCESS) return ["ship"];

    return [];
  }
  if (side === "incoming") {
    if (status === S.SHIPPED) return ["arrive", "accept"];
    if (status === S.ARRIVED) return ["accept", "print"];
    if (status === S.ACCEPTED) return ["print"];
    if (status === S.LOST) return ["arrive"];
  }

  return [];
}

const LOOK: Record<WarehouseTransferAction, { icon: LucideIcon; labelKey: string; slug: string; primary?: boolean }> = {
  pick: { icon: ClipboardList, labelKey: "warehouseTransfer.actions.pick", slug: "pick", primary: true },
  ship: { icon: Truck, labelKey: "warehouseTransfer.actions.ship", slug: "ship", primary: true },
  arrive: { icon: PackageOpen, labelKey: "warehouseTransfer.actions.arrive", slug: "arrive" },
  accept: { icon: PackageCheck, labelKey: "warehouseTransfer.actions.accept", slug: "accept", primary: true },
  print: { icon: Printer, labelKey: "warehouseTransfer.actions.print", slug: "print" },
  // Koreksi Jumlah Terima (a-wrong-stock-in-is-a-received-count-correction).
  correctCount: { icon: ClipboardPen, labelKey: "receivedCount.action", slug: "correct-count" },
};

// THE LIST ROW'S ONE BUTTON (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click, backlog #208) — this
// side's next step. The ⋯ beside it opens the OTHER acts, never the button's own again — and is not drawn when there is no
// other. A phone's card has no button: held, its sheet carries them all.
//
//   A  created  → [Ambil]         no ⋯
//      process  → [Kirim]         no ⋯
//   B  shipped  → [Tandai Tiba]   the ⋯: Terima                (the same step as Restok Masuk's)
//      arrived  → [Terima]        the ⋯: Cetak
//      accepted → —               the ⋯: Cetak
//      lost     → —               the ⋯: Tandai Tiba           (a late box is the rare case)
const ROW_STEP: Partial<Record<S, WarehouseTransferAction>> = {
  [S.CREATED]: "pick",
  [S.PROCESS]: "ship",
  [S.SHIPPED]: "arrive",
  [S.ARRIVED]: "accept",
};

/** Pick, Ship, Sign, Accept and Print, run the same from the list row and the transfer's own page. */
function useTransferDoor(transfer: WarehouseTransfer, teamId: bigint) {
  const navigate = useNavigate();
  const location = useLocation();
  const [dialog, setDialog] = useState<"" | "ship" | "arrive">("");
  const id = transfer.id.toString();
  const close = () => setDialog("");

  function run(action: Exclude<WarehouseTransferAction, "correctCount">) {
    if (action === "pick") {
      // Its pick list, which brings the crew back here once done.
      navigate(transferPickPath([id]), { state: fromHere(location) });
      return;
    }
    if (action === "print") {
      // Its labels, a page that goes back where it was opened.
      navigate(transferLabelsPath([id]), { state: fromHere(location) });
      return;
    }
    if (action === "accept") {
      // Accepting is COUNTING and PUTTING AWAY, line by line — a form with sections, so a PAGE, not a dialog.
      navigate(`${TRANSFER_PATH}/${id}/accept`, { state: fromHere(location) });
      return;
    }
    setDialog(action);
  }

  const dialogs = (
    <>
      {dialog === "ship" && <ShipDialog transfer={transfer} teamId={teamId} onClose={close} />}
      {dialog === "arrive" && <ArriveDialog transfer={transfer} teamId={teamId} onClose={close} />}
    </>
  );

  return { run, dialogs };
}

/**
 * A LIST ROW's acts: its one step button (or null), the others for its ⋯ (`items`), and the act's dialog, which the caller
 * mounts BESIDE the row. A monitor has Cetak alone, which changes nothing (the-admin-team-monitors-read-only).
 */
export function useWarehouseTransferRow(
  transfer: WarehouseTransfer,
  teamId: bigint,
): { title: string; items: RowMenuItem[]; step: ReactNode; dialog: ReactNode } {
  const { t } = useTranslation();
  const writable = useCanWrite();
  const door = useTransferDoor(transfer, teamId);
  const id = transfer.id.toString();
  const actions = warehouseTransferActions(transfer.status, directionFor(transfer, teamId)).filter(
    (action) => writable || action === "print",
  );
  const wanted = ROW_STEP[transfer.status];
  const step = wanted !== undefined && actions.includes(wanted) ? wanted : undefined;
  const runRow = (action: WarehouseTransferAction) => {
    if (action !== "correctCount") door.run(action);
  };

  // What the button does not already do; none, and the row draws no ⋯.
  const items: RowMenuItem[] = actions.filter((action) => action !== step).map((action) => ({
    id: action,
    label: t(LOOK[action].labelKey),
    icon: LOOK[action].icon,
    testId: `transfer-action-${LOOK[action].slug}-${id}`,
    onSelect: () => runRow(action),
  }));

  return {
    title: t("warehouseTransfer.actions.rowMenuTitle", { id }),
    items,
    step:
      step === undefined ? null : (
        <RowStepButton
          prominent
          icon={LOOK[step].icon}
          label={t(LOOK[step].labelKey)}
          fullLabel={t(LOOK[step].labelKey)}
          testId={`transfer-action-${LOOK[step].slug}-${id}`}
          onClick={() => runRow(step)}
        />
      ),
    dialog: door.dialogs,
  };
}

export interface WarehouseTransferActionsProps {
  transfer: WarehouseTransfer;
  /** The warehouse reading it — A or B, which decides the acts. */
  teamId: bigint;
  /**
   * `buttons` — a desktop header. `compact` — a phone header's, and a sticky bar's: each act its icon, past two all of them
   * under ⋯ (a-phone-header-action-is-an-icon). `menu` — one ⋯. A LIST row is `useWarehouseTransferRow`'s. `foot` — a phone page's: the main act a big
   * button at the foot of the screen, the rest small beside it (FootActions).
   */
  variant: "buttons" | "menu" | "compact" | "foot";
  /** Appended to every test id — the sticky bar's copy (`-sticky`). */
  idSuffix?: string;
}

export function WarehouseTransferActions({ transfer, teamId, variant, idSuffix = "" }: WarehouseTransferActionsProps) {
  const { t } = useTranslation();
  const door = useTransferDoor(transfer, teamId);
  const [correcting, setCorrecting] = useState(false);
  // Nothing to change here while the admin team monitors the team (the-admin-team-monitors-read-only); Cetak changes nothing.
  const writable = useCanWrite();
  const { current } = useTeam();
  const correct = useCorrectTransferReceivedCount();
  // KOREKSI JUMLAH TERIMA on the transfer's own page (never a list row), for B — the warehouse that counted the box —
  // once accepted, its Owner or Admin and Root (the-warehouse-corrects-a-wrong-stock-in-alone,
  // the-received-count-prototype-is-accepted). The form's facts come with the detail for B only; without them there is no
  // form to open. ⚠ UX only — the server's policy is the boundary.
  const correctable =
    transfer.status === S.ACCEPTED &&
    transfer.items.length > 0 &&
    transfer.items.every((item) => item.correctionFacts !== undefined) &&
    canCorrectReceivedCount(current, transfer.toWarehouseId);

  const actions = [
    ...warehouseTransferActions(transfer.status, directionFor(transfer, teamId)),
    ...(correctable ? (["correctCount"] as const) : []),
  ].filter((action) => writable || action === "print");
  // Closing, the ⋯ menu lets go of the focus — a dialog an item opens gives it back to the ⋯ (#246).
  const letGo = useClosingMenuLetsGoOfTheFocus();

  if (actions.length === 0) return null;

  const id = transfer.id.toString();

  function run(action: WarehouseTransferAction) {
    if (action === "correctCount") {
      setCorrecting(true);
      return;
    }
    door.run(action);
  }

  return (
    <>
      {variant === "foot" ? (
        <FootActions
          menuLabel={t("warehouseTransfer.actions.menu")}
          menuTestId={`transfer-actions-${id}${idSuffix}`}
          testId="transfer-detail-foot"
          actions={actions.map((action) => ({
            id: action,
            label: t(LOOK[action].labelKey),
            icon: LOOK[action].icon,
            primary: LOOK[action].primary,
            testId: `transfer-action-${LOOK[action].slug}-${id}${idSuffix}`,
            onClick: () => run(action),
          }))}
        />
      ) : variant === "compact" ? (
        <CompactActions
          menuLabel={t("warehouseTransfer.actions.menu")}
          menuTestId={`transfer-actions-${id}${idSuffix}`}
          actions={actions.map((action) => ({
            id: action,
            label: t(LOOK[action].labelKey),
            icon: LOOK[action].icon,
            testId: `transfer-action-${LOOK[action].slug}-${id}${idSuffix}`,
            onClick: () => run(action),
          }))}
        />
      ) : variant === "menu" ? (
        <Menu.Root onOpenChange={letGo.onOpenChange}>
          <Menu.Trigger asChild>
            <IconButton
              size="xs"
              variant="ghost"
              aria-label={t("warehouseTransfer.actions.menu")}
              data-testid={`transfer-actions-${id}`}
            >
              <Icon as={MoreHorizontal} boxSize="4" />
            </IconButton>
          </Menu.Trigger>
          <Portal>
            <Menu.Positioner>
              <Menu.Content ref={letGo.contentRef}>
                {actions.map((action) => (
                  <Menu.Item
                    key={action}
                    value={action}
                    data-testid={`transfer-action-${LOOK[action].slug}-${id}`}
                    onSelect={() => run(action)}
                  >
                    <Icon as={LOOK[action].icon} boxSize="4" />
                    {t(LOOK[action].labelKey)}
                  </Menu.Item>
                ))}
              </Menu.Content>
            </Menu.Positioner>
          </Portal>
        </Menu.Root>
      ) : (
        <HStack gap="2" justify="end" wrap="wrap">
          {actions.map((action) => (
            <Button
              key={action}
              variant={LOOK[action].primary ? "solid" : "outline"}
              colorPalette={LOOK[action].primary ? "brand" : undefined}
              data-testid={`transfer-action-${LOOK[action].slug}-${id}`}
              onClick={() => run(action)}
            >
              <Icon as={LOOK[action].icon} boxSize="4" />
              {t(LOOK[action].labelKey)}
            </Button>
          ))}
        </HStack>
      )}

      {door.dialogs}
      {correctable && (
        <CorrectReceivedCountDialog
          subject="transfer"
          warehouseId={transfer.toWarehouseId}
          subtitle={t("receivedCount.subtitleTransfer", { id })}
          lines={transfer.items.map((item) => ({
            lineId: item.id,
            productId: item.productId,
            name: item.name,
            productCode: item.productCode,
            ceiling: item.count,
            received: item.arrivedCount,
            broken: brokenOf(item),
            batchId: item.correctionFacts?.batchId ?? 0n,
            batchHolds: item.correctionFacts?.batchHolds ?? 0n,
            shelves: (item.correctionFacts?.shelves ?? []).map((s) => ({ rackId: s.placementId, units: s.units })),
          }))}
          open={correcting}
          onOpenChange={setCorrecting}
          onSubmit={(lines: CorrectedLineInput[], reason: string) =>
            correct.mutateAsync({ teamId: transfer.toWarehouseId, transferId: transfer.id, reason, lines })
          }
        />
      )}
    </>
  );
}

// SHIP — A hands the box over and records what is on the label: the courier, the tracking number, a photo of it
// (the-sender-enters-the-courier-at-ship). All optional: a warehouse's own vehicle has none
// (a-transfer-may-travel-without-a-courier).
function ShipDialog({
  transfer,
  teamId,
  onClose,
}: {
  transfer: WarehouseTransfer;
  teamId: bigint;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const ship = useShipWarehouseTransfer();
  const [shipmentId, setShipmentId] = useState(0n);
  const [receipt, setReceipt] = useState("");
  const [labelPhoto, setLabelPhoto] = useState<ReceiptValue>(emptyReceipt);

  async function confirm() {
    try {
      await ship.mutateAsync({
        teamId,
        transferId: transfer.id,
        shipmentId,
        receipt: receipt.trim(),
        receiptFile: labelPhoto.documentId,
      });
      toaster.create({ type: "success", title: t("warehouseTransfer.toast.shipped") });
    } catch (err) {
      toaster.create({ type: "error", title: t("warehouseTransfer.toast.shipFailed"), description: rpcError(err) });
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      destructive={false}
      title={t("warehouseTransfer.ship.title", { id: transfer.id.toString() })}
      message={t("warehouseTransfer.ship.message")}
      confirmLabel={t("warehouseTransfer.actions.ship")}
      dismissLabel={t("warehouseTransfer.ship.dismiss")}
      onConfirm={confirm}
    >
      <Stack gap="field">
        <Field.Root>
          <Field.Label>{t("warehouseTransfer.ship.courier")}</Field.Label>
          <Box w="full" data-testid="transfer-ship-courier">
            <ShipmentChannelSelect
              value={shipmentId > 0n ? shipmentId : undefined}
              onChange={setShipmentId}
              placeholder={t("warehouseTransfer.ship.courierPlaceholder")}
            />
          </Box>
        </Field.Root>
        <Field.Root>
          <Field.Label>{t("warehouseTransfer.ship.tracking")}</Field.Label>
          <Input
            value={receipt}
            maxLength={100}
            placeholder={t("warehouseTransfer.ship.trackingPlaceholder")}
            data-testid="transfer-ship-tracking"
            onChange={(e) => setReceipt(e.target.value)}
          />
        </Field.Root>
        <Field.Root>
          <Field.Label>{t("warehouseTransfer.ship.labelPhoto")}</Field.Label>
          {/* The resi as a field, as on the restock form. */}
          <ReceiptDropField teamId={teamId} value={labelPhoto} onChange={setLabelPhoto} testId="transfer-ship-label" />
          <Field.HelperText>{t("warehouseTransfer.ship.labelPhotoHelp")}</Field.HelperText>
        </Field.Root>
      </Stack>
    </ConfirmDialog>
  );
}

// SIGN FOR THE BOX — B received it: shipped (or lost) → arrived. After this the team can no longer set it lost.
function ArriveDialog({
  transfer,
  teamId,
  onClose,
}: {
  transfer: WarehouseTransfer;
  teamId: bigint;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const arrive = useArriveWarehouseTransfer();
  const late = transfer.status === S.LOST;

  async function confirm() {
    try {
      await arrive.mutateAsync({ teamId, transferId: transfer.id });
      toaster.create({ type: "success", title: t("warehouseTransfer.toast.arrived") });
    } catch (err) {
      toaster.create({ type: "error", title: t("warehouseTransfer.toast.arriveFailed"), description: rpcError(err) });
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      destructive={false}
      title={t("warehouseTransfer.arrive.title", { id: transfer.id.toString() })}
      confirmLabel={t("warehouseTransfer.actions.arrive")}
      dismissLabel={t("warehouseTransfer.arrive.dismiss")}
      onConfirm={confirm}
      sheetOnPhone
    >
      {/* The restock's Tandai Tiba, without its COD choice: a transfer's courier charge is entered at Terima
          (the-on-site-charge-is-paid-by-b-at-accept). */}
      <Stack gap="field" data-testid="transfer-arrive">
        {late && (
          <Text fontSize="sm" color="fg.muted" data-testid="transfer-arrive-late">
            {t("warehouseTransfer.arrive.messageLost")}
          </Text>
        )}
        <TransferInfoCard transfer={transfer} side="incoming" testId="transfer-arrive-info" />
        <TransferActEffect
          status={S.ARRIVED}
          line={t("warehouseTransfer.arrive.becomesLine")}
          noteTitle={t("warehouseTransfer.arrive.noteTitle")}
          note={t("warehouseTransfer.arrive.note")}
          testId="transfer-arrive"
        />
      </Stack>
    </ConfirmDialog>
  );
}
