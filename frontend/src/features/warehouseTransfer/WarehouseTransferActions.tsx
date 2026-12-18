import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useCanWrite, useTeam } from "../team/TeamContext";
import { useNavigate } from "react-router-dom";
import { Box, Button, Field, HStack, Icon, IconButton, Input, Menu, Portal, Stack, Text } from "@chakra-ui/react";
import { ClipboardCheck, ClipboardPen, MoreHorizontal, PackageCheck, PackageOpen, Truck } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { rpcError } from "../../api/clients";
import type { WarehouseTransfer } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { WarehouseTransferStatus as S } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import {
  useArriveWarehouseTransfer,
  useCorrectTransferReceivedCount,
  useProcessWarehouseTransfer,
  useShipWarehouseTransfer,
} from "./queries";
import { TRANSFER_PATH, brokenOf, directionFor } from "./summary";
import { TransferActEffect, TransferInfoCard } from "./TransferInfoCard";
import { TransferProductList, TransferProductsButton } from "./TransferProducts";
import { canCorrectReceivedCount } from "../receivedCount/rules";
import { CorrectReceivedCountDialog, type CorrectedLineInput } from "../receivedCount/CorrectReceivedCountDialog";
import { CompactActions } from "../../components/chrome/CompactActions";
import type { RowMenuItem } from "../../components/chrome/RowMenu";
import { RowStepButton } from "../../components/chrome/RowStepButton";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { toaster } from "../../components/feedback/Toaster";
import { ShipmentChannelSelect } from "../../components/pickers/ShipmentChannelSelect";
import { ReceiptUpload, type ReceiptValue, emptyReceipt } from "../../components/orders/ReceiptUpload";
import { useClosingMenuLetsGoOfTheFocus } from "../../components/chrome/RowMenu";

// WHAT A WAREHOUSE MAY DO TO A TRANSFER, BY STATUS AND BY SIDE — the one matrix both the warehouse list's rows and the
// warehouse detail's header read (the-team-opens-the-sender-ships-the-receiver-accepts). A warehouse is A for the
// transfers leaving it and B for those coming to it, so which acts it sees depends on which end it is:
//
//   A (outgoing)  created  → Process        confirm and print the pick list; from here the team cannot cancel
//                 process  → Ship           courier, tracking number, label photo (the-sender-enters-the-courier-at-ship)
//   B (incoming)  shipped  → Sign · Accept  a box opened and counted on arrival is signed and accepted as one act
//                 arrived  → Accept         signed for, waiting to be counted
//                 lost     → Sign           the box turned up after all — signed for as arrived
//                 accepted → Correct Received Count   on the transfer's OWN page only, for B's Owner or Admin and Root /
//                                                     the System Administrator (the-received-count-prototype-is-accepted)
//
// Cancelling, marking lost and editing the cost are the SELLING team's, and never appear here.
export type WarehouseTransferAction = "process" | "ship" | "arrive" | "accept" | "correctCount";

export function warehouseTransferActions(
  status: S,
  side: "outgoing" | "incoming" | "none",
): WarehouseTransferAction[] {
  if (side === "outgoing") {
    if (status === S.CREATED) return ["process"];
    if (status === S.PROCESS) return ["ship"];

    return [];
  }
  if (side === "incoming") {
    if (status === S.SHIPPED) return ["arrive", "accept"];
    if (status === S.ARRIVED) return ["accept"];
    if (status === S.LOST) return ["arrive"];
  }

  return [];
}

const LOOK: Record<WarehouseTransferAction, { icon: LucideIcon; labelKey: string; slug: string; primary?: boolean }> = {
  process: { icon: ClipboardCheck, labelKey: "warehouseTransfer.actions.process", slug: "process", primary: true },
  ship: { icon: Truck, labelKey: "warehouseTransfer.actions.ship", slug: "ship", primary: true },
  arrive: { icon: PackageOpen, labelKey: "warehouseTransfer.actions.arrive", slug: "arrive" },
  accept: { icon: PackageCheck, labelKey: "warehouseTransfer.actions.accept", slug: "accept", primary: true },
  // Koreksi Jumlah Terima (a-wrong-stock-in-is-a-received-count-correction).
  correctCount: { icon: ClipboardPen, labelKey: "receivedCount.action", slug: "correct-count" },
};

// THE LIST ROW'S ONE BUTTON (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click, backlog #208) — this
// side's next step; every act is in the row's right-click menu (a phone block's ⋯), the button's own too:
//
//   A  created  → [Proses]        the menu: Proses
//      process  → [Kirim]         the menu: Kirim
//   B  shipped  → [Tandai Tiba]   the menu: Tandai Tiba · Terima      (the same step as Restok Masuk's)
//      arrived  → [Terima]        the menu: Terima
//      lost     → —               the menu: Tandai Tiba               (a late box is the rare case)
const ROW_STEP: Partial<Record<S, WarehouseTransferAction>> = {
  [S.CREATED]: "process",
  [S.PROCESS]: "ship",
  [S.SHIPPED]: "arrive",
  [S.ARRIVED]: "accept",
};

/** Process, Ship, Sign and Accept, run the same from the list row and the transfer's own page. */
function useTransferDoor(transfer: WarehouseTransfer, teamId: bigint) {
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<"" | "process" | "ship" | "arrive">("");
  const id = transfer.id.toString();
  const close = () => setDialog("");

  function run(action: Exclude<WarehouseTransferAction, "correctCount">) {
    if (action === "accept") {
      // Accepting is COUNTING and PUTTING AWAY, line by line — a form with sections, so a PAGE, not a dialog.
      navigate(`${TRANSFER_PATH}/${id}/accept`);
      return;
    }
    setDialog(action);
  }

  const dialogs = (
    <>
      {dialog === "process" && <ProcessDialog transfer={transfer} teamId={teamId} onClose={close} />}
      {dialog === "ship" && <ShipDialog transfer={transfer} teamId={teamId} onClose={close} />}
      {dialog === "arrive" && <ArriveDialog transfer={transfer} teamId={teamId} onClose={close} />}
    </>
  );

  return { run, dialogs };
}

/**
 * A LIST ROW's acts: its one step button (or null), every act as a menu item — the button's own under its id + `-menu`,
 * so a test opening the menu finds each once — and the act's dialog, which the caller mounts BESIDE the row. A monitor
 * has none (the-admin-team-monitors-read-only).
 */
export function useWarehouseTransferRow(
  transfer: WarehouseTransfer,
  teamId: bigint,
): { title: string; items: RowMenuItem[]; allItems: RowMenuItem[]; step: ReactNode; dialog: ReactNode } {
  const { t } = useTranslation();
  const writable = useCanWrite();
  const door = useTransferDoor(transfer, teamId);
  const id = transfer.id.toString();
  const actions = writable ? warehouseTransferActions(transfer.status, directionFor(transfer, teamId)) : [];
  const wanted = ROW_STEP[transfer.status];
  const step = wanted !== undefined && actions.includes(wanted) ? wanted : undefined;
  const runRow = (action: WarehouseTransferAction) => {
    if (action !== "correctCount") door.run(action);
  };

  const allItems = actions.map((action) => ({
    id: action,
    label: t(LOOK[action].labelKey),
    icon: LOOK[action].icon,
    testId: `transfer-action-${LOOK[action].slug}-${id}${action === step ? "-menu" : ""}`,
    onSelect: () => runRow(action),
  }));

  return {
    title: t("warehouseTransfer.actions.rowMenuTitle", { id }),
    // The ⋯ only when it holds something the button does not: a row whose one act is its button draws none.
    items: step !== undefined && actions.length === 1 ? [] : allItems,
    // Every act — a phone's card has no button, so its sheet (opened by a hold) carries them all.
    allItems,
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
   * under ⋯ (a-phone-header-action-is-an-icon). `menu` — one ⋯. A LIST row is `useWarehouseTransferRow`'s.
   */
  variant: "buttons" | "menu" | "compact";
  /** Appended to every test id — the sticky bar's copy (`-sticky`). */
  idSuffix?: string;
}

export function WarehouseTransferActions({ transfer, teamId, variant, idSuffix = "" }: WarehouseTransferActionsProps) {
  const { t } = useTranslation();
  const door = useTransferDoor(transfer, teamId);
  const [correcting, setCorrecting] = useState(false);
  // Nothing to do here while the admin team monitors the team (the-admin-team-monitors-read-only).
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
  ];
  // Closing, the ⋯ menu lets go of the focus — a dialog an item opens gives it back to the ⋯ (#246).
  const letGo = useClosingMenuLetsGoOfTheFocus();

  if (actions.length === 0 || !writable) return null;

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
      {variant === "compact" ? (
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

// PROCESS — A confirms it will send the box and starts picking. It is the moment the team loses its cancel
// (cancel-before-processed-lost-only-in-transit), so it confirms, in the brand colour: it is not destructive.
function ProcessDialog({
  transfer,
  teamId,
  onClose,
}: {
  transfer: WarehouseTransfer;
  teamId: bigint;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const process = useProcessWarehouseTransfer();

  async function confirm() {
    try {
      await process.mutateAsync({ teamId, transferId: transfer.id });
      toaster.create({ type: "success", title: t("warehouseTransfer.toast.processed") });
    } catch (err) {
      toaster.create({ type: "error", title: t("warehouseTransfer.toast.processFailed"), description: rpcError(err) });
    }
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      destructive={false}
      title={t("warehouseTransfer.process.title", { id: transfer.id.toString() })}
      confirmLabel={t("warehouseTransfer.actions.process")}
      dismissLabel={t("warehouseTransfer.process.dismiss")}
      onConfirm={confirm}
      sheetOnPhone
    >
      {/* What to take and from which racks, what the act changes, then what to know. */}
      <Stack gap="field" data-testid="transfer-process">
        <Stack gap="1.5">
          {/* The pick list scrolls by itself, so a long transfer keeps the buttons on screen. */}
          <Box layerStyle="scrollList" maxH="40dvh" bg="bg.muted" borderRadius="l2" px="4">
            <TransferProductList transfer={transfer} teamId={teamId} testId="transfer-process-products" />
          </Box>
          <Text fontSize="xs" color="fg.muted" data-testid="transfer-process-list-hint">
            {t("warehouseTransfer.process.listHint")}
          </Text>
        </Stack>
        <TransferActEffect
          status={S.PROCESS}
          line={t("warehouseTransfer.process.becomesLine")}
          noteTitle={t("warehouseTransfer.process.noteTitle")}
          note={t("warehouseTransfer.process.note")}
          testId="transfer-process"
        />
      </Stack>
    </ConfirmDialog>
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
        {/* The box checked against its products, when that is wanted — the same list, with the racks it came from. */}
        <TransferProductsButton transfer={transfer} teamId={teamId} testId="transfer-ship-products" />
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
          <Box w="full" data-testid="transfer-ship-label">
            <ReceiptUpload teamId={teamId} value={labelPhoto} onChange={setLabelPhoto} />
          </Box>
          <Field.HelperText>{t("warehouseTransfer.ship.optionalHint")}</Field.HelperText>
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
