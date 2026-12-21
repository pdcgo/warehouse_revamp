import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";
import { Badge, Box, Button, CloseButton, Dialog, Field, Flex, Icon, Input, Portal, Spinner, Stack, Text } from "@chakra-ui/react";
import { ExternalLink, PackageCheck } from "lucide-react";

import { WarehouseTransferStatusBadge } from "../../../components/badges/WarehouseTransferStatusBadge";
import { CopyText } from "../../../components/chrome/CopyText";
import { ConfirmDialog } from "../../../components/feedback/ConfirmDialog";
import { toaster } from "../../../components/feedback/Toaster";
import { ShipmentChannelSelect } from "../../../components/pickers/ShipmentChannelSelect";
import { NotImplemented } from "../../../features/pending/NotImplemented";
import type { OnTransferStep, TransferStep, TransferStepResult } from "../../../features/warehouseTransfer/queries";
import { useArriveWarehouseTransfers, useShipWarehouseTransfers } from "../../../features/warehouseTransfer/queries";
import { TRANSFER_PATH, unitsSent } from "../../../features/warehouseTransfer/summary";
import { TransferActEffect } from "../../../features/warehouseTransfer/TransferInfoCard";
import type { WarehouseTransfer } from "../../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { WarehouseTransferStatus } from "../../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { useIsMobile } from "../../../layouts/shell";
import { WAREHOUSE_TRANSFER_LIST_PENDING } from "../pending";

// WHAT PINDAI PAKET DOES TO THE BOXES TICKED THERE, in one look — a card per box, then what the act changes. Kirim and Tandai
// Tiba are one confirmation for all; Terima is each box's own form, since every line is counted and put on a rack.
//
//   #608 (Menunggu)                          2 produk (8 pcs)
//   Dari Gudang Cabang                       SCP9988776655 ⧉

type NameOf = (id: bigint) => string;

function BoxList({ count, children }: { count: number; children: ReactNode }) {
  const phone = useIsMobile();

  // On a phone the sheet scrolls, never a list inside it.
  return (
    <Stack
      gap="2"
      maxH={phone ? undefined : "20rem"}
      overflowY={phone ? undefined : "auto"}
      layerStyle={!phone && count > 4 ? "scrollList" : undefined}
      data-testid="scanned-boxes"
    >
      {children}
    </Stack>
  );
}

/** One box: its number, where it stands, how much is in it; then its other warehouse and its tracking number. */
function BoxCard({
  transfer,
  side,
  nameOf,
  badge,
  number,
  given = "",
  children,
}: {
  transfer: WarehouseTransfer;
  side: "outgoing" | "incoming";
  nameOf: NameOf;
  badge: ReactNode;
  /** In the tracking number's place — Kirim's field. */
  number?: ReactNode;
  /** The tracking number just given, until the transfer is read again. */
  given?: string;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const id = transfer.id.toString();
  const receipt = transfer.receipt.trim() || given;
  const other = side === "outgoing" ? transfer.toWarehouseId : transfer.fromWarehouseId;
  // A field needs the card's width on a phone; a number is read beside the warehouse.
  const under = phone && number !== undefined;

  return (
    <Stack gap="1.5" px="3" py="2.5" borderWidth="1px" borderColor="border" borderRadius="l2" flexShrink={0} data-testid={`scanned-box-${id}`}>
      <Flex align="center" justify="space-between" gap="3">
        <Flex align="center" gap="2" minW="0">
          <Text fontWeight="bold">#{id}</Text>
          {badge}
        </Flex>
        <Flex align="center" gap="2" flexShrink={0}>
          <Text fontSize="xs" color="fg.muted">
            {t("restock.inbound.productsBadge", { count: transfer.items.length })}
          </Text>
          <Badge colorPalette="primary" variant="solid" rounded="full" fontWeight="bold">
            {t("restock.inbound.unitsBadge", { units: unitsSent(transfer.items).toString() })}
          </Badge>
        </Flex>
      </Flex>
      <Flex direction={under ? "column" : "row"} align={under ? "stretch" : number ? "flex-start" : "center"} justify="space-between" gap={under ? "1.5" : "3"} fontSize="xs" color="fg.muted">
        {/* Beside a field, level with it — its error goes under it, not the name down. */}
        <Text truncate lineHeight={number && !under ? "2.25rem" : undefined}>
          {t(`warehouseTransfer.table.${side === "outgoing" ? "to" : "from"}`)} {nameOf(other)}
        </Text>
        {number ??
          (receipt !== "" ? (
            <CopyText value={receipt} fontSize="xs" testId={`scanned-box-receipt-${id}`} />
          ) : (
            <Text flexShrink={0}>{t("restock.actions.sign.noReceipt")}</Text>
          ))}
      </Flex>
      {children}
    </Stack>
  );
}

const STEP_TONE: Record<TransferStep | "waiting", string> = { waiting: "warning", running: "info", done: "success", failed: "error" };

type BoxSteps = Record<string, { step: TransferStep; reason: string }>;

// ONE BY ONE, AND SEEN SO — each box waits, is worked on, then is done or refused with its reason. With every box done the
// dialog closes; with one refused it stays, and the same button tries only what is left.
function useBoxSteps(onClose: () => void) {
  const [steps, setSteps] = useState<BoxSteps>({});
  // ConfirmDialog closes itself once the act is over — this holds it open when a box was refused.
  const stay = useRef(false);
  const onStep: OnTransferStep = (id, step, reason) => setSteps((prev) => ({ ...prev, [id.toString()]: { step, reason } }));

  return {
    steps,
    onStep,
    left: (transfers: WarehouseTransfer[]) => transfers.filter((row) => steps[row.id.toString()]?.step !== "done"),
    /** Says how it went; `done` and `failed` are the toasts' words. */
    finish: (results: TransferStepResult[], done: (count: number) => string, failed: string) => {
      const gone = results.filter((result) => result.reason === "").length;
      stay.current = gone < results.length;
      if (gone > 0) toaster.create({ type: "success", title: done(gone) });
      if (stay.current) toaster.create({ type: "error", title: failed });
    },
    onOpenChange: (open: boolean) => {
      if (!open && !stay.current) onClose();
      stay.current = false;
    },
  };
}

function StepBadge({ id, steps }: { id: string; steps: BoxSteps }) {
  const { t } = useTranslation();
  const step = steps[id]?.step ?? "waiting";

  return (
    <Badge colorPalette={STEP_TONE[step]} rounded="full" data-testid={`scanned-box-step-${id}`} data-step={step}>
      {step === "running" && <Spinner boxSize="2.5" borderWidth="1.5px" />}
      {t(`warehouseTransfer.scanTab.step.${step}`)}
    </Badge>
  );
}

function StepReason({ id, steps }: { id: string; steps: BoxSteps }) {
  const reason = steps[id]?.step === "failed" ? steps[id].reason : "";
  if (reason === "") return null;

  return (
    <Text fontSize="xs" color="error.fg" data-testid={`scanned-box-failed-${id}`}>
      {reason}
    </Text>
  );
}

// KIRIM — each box's tracking number in its own card, one courier for all. All optional, as Kirim on one transfer is. A
// scanner gun types into the field that has the focus and ends with Enter, which goes on to the next box's.
export function ShipScannedDialog({
  transfers,
  warehouseId,
  nameOf,
  onClose,
}: {
  transfers: WarehouseTransfer[];
  warehouseId: bigint;
  nameOf: NameOf;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const ship = useShipWarehouseTransfers();
  const { steps, onStep, left, finish, onOpenChange } = useBoxSteps(onClose);
  const [shipmentId, setShipmentId] = useState(0n);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const fields = useRef<Record<string, HTMLInputElement | null>>({});

  const codeOf = (row: WarehouseTransfer) => (codes[row.id.toString()] ?? "").trim();
  /** The box above that already has this number — a gun firing twice fills the next box with the same label. */
  const sameAs = (row: WarehouseTransfer, i: number) =>
    codeOf(row) === "" ? undefined : transfers.slice(0, i).find((above) => codeOf(above) === codeOf(row));

  async function confirm() {
    const boxes = left(transfers).map((row) => ({ transferId: row.id, receipt: codeOf(row) }));
    const results = await ship.mutateAsync({ teamId: warehouseId, shipmentId, boxes, onStep });
    finish(results, (count) => t("warehouseTransfer.shipScan.done", { count }), t("warehouseTransfer.toast.shipFailed"));
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={onOpenChange}
      destructive={false}
      title={t("warehouseTransfer.scanTab.ship", { count: transfers.length })}
      confirmLabel={t("warehouseTransfer.actions.ship")}
      dismissLabel={t("warehouseTransfer.ship.dismiss")}
      confirmDisabled={transfers.some((row, i) => sameAs(row, i) !== undefined)}
      initialFocusEl={() => fields.current[transfers[0]?.id.toString() ?? ""] ?? null}
      onConfirm={confirm}
      sheetOnPhone
    >
      <Stack gap="field" data-testid="transfer-scan-ship">
        <Stack gap="2">
          <Flex align="center" gap="2">
            <Text fontSize="sm" fontWeight="bold">
              {t("warehouseTransfer.shipScan.numbers")}
            </Text>
            <NotImplemented list={WAREHOUSE_TRANSFER_LIST_PENDING} id="shipEach" />
          </Flex>
          <BoxList count={transfers.length}>
            {transfers.map((row, i) => {
              const id = row.id.toString();
              const same = sameAs(row, i);
              const gone = steps[id]?.step === "done";

              return (
                <BoxCard
                  key={id}
                  transfer={row}
                  side="outgoing"
                  nameOf={nameOf}
                  badge={<StepBadge id={id} steps={steps} />}
                  given={gone ? codeOf(row) : undefined}
                  number={
                    gone ? undefined : (
                      <Field.Root invalid={same !== undefined} w={phone ? "full" : "15rem"} flexShrink={0}>
                        <Input
                          ref={(el) => {
                            fields.current[id] = el;
                          }}
                          color="fg"
                          value={codes[id] ?? ""}
                          maxLength={100}
                          disabled={ship.isPending}
                          placeholder={t("warehouseTransfer.ship.trackingPlaceholder")}
                          aria-label={`${t("warehouseTransfer.ship.tracking")} #${id}`}
                          data-testid={`ship-scan-number-${id}`}
                          onChange={(e) => setCodes((prev) => ({ ...prev, [id]: e.target.value }))}
                          onKeyDown={(e) => {
                            if (e.key !== "Enter") return;
                            e.preventDefault();
                            const next = transfers.slice(i + 1).find((below) => fields.current[below.id.toString()]);
                            if (next) fields.current[next.id.toString()]?.focus();
                          }}
                        />
                        {same && (
                          <Field.ErrorText data-testid={`ship-scan-same-${id}`}>
                            {t("warehouseTransfer.shipScan.sameAs", { id: same.id.toString() })}
                          </Field.ErrorText>
                        )}
                      </Field.Root>
                    )
                  }
                >
                  <StepReason id={id} steps={steps} />
                </BoxCard>
              );
            })}
          </BoxList>
        </Stack>
        <Field.Root>
          <Field.Label>{t("warehouseTransfer.ship.courier")}</Field.Label>
          <Box w="full" data-testid="ship-scan-courier">
            <ShipmentChannelSelect
              value={shipmentId > 0n ? shipmentId : undefined}
              onChange={setShipmentId}
              placeholder={t("warehouseTransfer.ship.courierPlaceholder")}
            />
          </Box>
          <Field.HelperText>{t("warehouseTransfer.shipScan.courierHint")}</Field.HelperText>
        </Field.Root>
        <TransferActEffect
          status={WarehouseTransferStatus.SHIPPED}
          line={t("warehouseTransfer.shipScan.becomesLine")}
          noteTitle={t("warehouseTransfer.shipScan.noteTitle")}
          note={t("warehouseTransfer.shipScan.note")}
          testId="transfer-scan-ship"
        />
      </Stack>
    </ConfirmDialog>
  );
}

export function ArriveScannedDialog({
  transfers,
  warehouseId,
  nameOf,
  onClose,
}: {
  transfers: WarehouseTransfer[];
  warehouseId: bigint;
  nameOf: NameOf;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const arrive = useArriveWarehouseTransfers();
  const { steps, onStep, left, finish, onOpenChange } = useBoxSteps(onClose);

  async function confirm() {
    const transferIds = left(transfers).map((row) => row.id);
    const results = await arrive.mutateAsync({ teamId: warehouseId, transferIds, onStep });
    finish(results, (count) => t("warehouseTransfer.scanTab.arrived", { count }), t("warehouseTransfer.toast.arriveFailed"));
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={onOpenChange}
      destructive={false}
      title={t("warehouseTransfer.scanTab.arrive", { count: transfers.length })}
      confirmLabel={t("warehouseTransfer.actions.arrive")}
      dismissLabel={t("warehouseTransfer.arrive.dismiss")}
      onConfirm={confirm}
      sheetOnPhone
    >
      <Stack gap="field">
        {transfers.some((row) => row.status === WarehouseTransferStatus.LOST) && (
          <Text fontSize="sm" color="fg.muted">
            {t("warehouseTransfer.arrive.messageLost")}
          </Text>
        )}
        <BoxList count={transfers.length}>
          {transfers.map((row) => {
            const id = row.id.toString();
            return (
              <BoxCard key={id} transfer={row} side="incoming" nameOf={nameOf} badge={<StepBadge id={id} steps={steps} />}>
                <StepReason id={id} steps={steps} />
              </BoxCard>
            );
          })}
        </BoxList>
        <TransferActEffect
          status={WarehouseTransferStatus.ARRIVED}
          line={t("warehouseTransfer.arrive.becomesLine")}
          noteTitle={t("warehouseTransfer.arrive.noteTitle")}
          note={t("warehouseTransfer.arrive.note")}
          testId="transfer-scan-arrive"
        />
      </Stack>
    </ConfirmDialog>
  );
}

export function AcceptScannedDialog({
  transfers,
  nameOf,
  onOpenPage,
  onClose,
}: {
  /** As they are now: one accepted in its own tab says so here once the person is back. */
  transfers: WarehouseTransfer[];
  nameOf: NameOf;
  onOpenPage: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();

  return (
    <Dialog.Root open onOpenChange={(e) => !e.open && onClose()} scrollBehavior="inside">
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid="transfer-scan-accept">
            <Dialog.Header>
              <Stack gap="0">
                <Dialog.Title>{t("warehouseTransfer.scanTab.accept", { count: transfers.length })}</Dialog.Title>
                <Text fontSize="sm" color="fg.muted">
                  {t("warehouseTransfer.scanTab.acceptIntro")}
                </Text>
              </Stack>
            </Dialog.Header>
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>
            <Dialog.Body pb="6">
              <BoxList count={transfers.length}>
                {transfers.map((row) => (
                  <BoxCard
                    key={row.id.toString()}
                    transfer={row}
                    side="incoming"
                    nameOf={nameOf}
                    badge={<WarehouseTransferStatusBadge status={row.status} />}
                  >
                    {row.status === WarehouseTransferStatus.ARRIVED && (
                      <Button asChild size="sm" alignSelf="flex-end" colorPalette="brand" data-testid={`transfer-scan-accept-${row.id}`}>
                        <RouterLink to={`${TRANSFER_PATH}/${row.id}/accept`} target="_blank" rel="noopener" onClick={onOpenPage}>
                          <Icon as={PackageCheck} boxSize="4" />
                          {t("warehouseTransfer.actions.accept")}
                          <Icon as={ExternalLink} boxSize="3" aria-label={t("common.opensInNewTab")} />
                        </RouterLink>
                      </Button>
                    )}
                  </BoxCard>
                ))}
              </BoxList>
            </Dialog.Body>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
