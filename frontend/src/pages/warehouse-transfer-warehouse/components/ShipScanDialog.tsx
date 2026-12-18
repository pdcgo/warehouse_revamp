import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Button, CloseButton, Dialog, Field, Flex, Icon, IconButton, Portal, Span, Stack, Text } from "@chakra-ui/react";
import { PackageOpen, Truck, X } from "lucide-react";

import { EmptyHint } from "../../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../../components/feedback/ListSkeleton";
import { toaster } from "../../../components/feedback/Toaster";
import { ShipmentChannelSelect } from "../../../components/pickers/ShipmentChannelSelect";
import { NotImplemented } from "../../../features/pending/NotImplemented";
import { ScanHint } from "../../../features/picking/ScanHint";
import { ScanInput } from "../../../features/picking/ScanInput";
import { useScannerEvents } from "../../../features/picking/useScannerEvents";
import { useTeamsByIds } from "../../../features/teams/queries";
import { useShipWarehouseTransfers, useWarehouseTransfers } from "../../../features/warehouseTransfer/queries";
import { unitsSent } from "../../../features/warehouseTransfer/summary";
import type { WarehouseTransfer } from "../../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import {
  WarehouseTransferDirection,
  WarehouseTransferStatus,
} from "../../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { beep } from "../../../lib/beep";
import { WAREHOUSE_TRANSFER_LIST_PENDING } from "../pending";

/** How many waiting transfers one scan session lists. */
const WAITING_MAX = 50;

const without = (map: Record<string, string>, id: string) =>
  Object.fromEntries(Object.entries(map).filter(([key]) => key !== id));

// PINDAI UNTUK DIKIRIM — the order list's Pindai untuk Diserahkan, for transfers: the manual field on top, the scanner
// heard without it, and one button that ships everything scanned.
//
// ⚠ A TRANSFER HAS NO TRACKING NUMBER BEFORE IT SHIPS — the label is made as the box leaves — so a scan cannot find the
// box the way an order's does. Here the boxes waiting to ship are listed, and each scan FILLS the number of the one that
// is up, then moves on to the next:
//
//   [ Ketik nomor resi …                                    ]
//   Kurir   [ Pilih kurir                                  ⌄ ]     one for all, optional as in Kirim
//   │ #602 · Gudang Cabang                  JNE0123456789 × │
//   ┃ #610 · Gudang Cabang              [Scan resi paket ini] ┃    up next — a tap puts another one up
//   │ #611 · Gudang Utara                    Belum ada resi │
//                                        [ Kirim 1 Transfer ]
//
// A waiting transfer's own number (602, #602) scanned or typed puts that one up. A code already used is not taken twice —
// a gun firing twice never fills the next box with the same label.
export function ShipScanDialog({
  open,
  warehouseId,
  onClose,
}: {
  open: boolean;
  warehouseId: bigint | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const manualRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [shipmentId, setShipmentId] = useState(0n);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [chosen, setChosen] = useState("");
  const [sent, setSent] = useState<WarehouseTransfer[]>([]);
  const [failed, setFailed] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState("");
  const ship = useShipWarehouseTransfers();

  const query = useWarehouseTransfers({
    teamId: open ? warehouseId : undefined,
    status: WarehouseTransferStatus.PROCESS,
    direction: WarehouseTransferDirection.OUTGOING,
    page: 1,
    pageSize: WAITING_MAX,
  });
  const waiting = (query.data?.transfers ?? []).filter((row) => !sent.some((done) => done.id === row.id));
  const none = !query.isPending && waiting.length === 0 && sent.length === 0;
  // The read found nothing waiting, so the field it was typed in left with the focus: the × takes it, and the dialog still
  // hears Esc.
  useEffect(() => {
    if (open && none && document.activeElement === document.body) closeRef.current?.focus();
  }, [open, none]);
  const teams = useTeamsByIds({ ids: [...waiting, ...sent].flatMap((row) => [row.teamId, row.toWarehouseId]) }).data;

  const keyOf = (row: WarehouseTransfer) => row.id.toString();
  const ready = waiting.filter((row) => codes[keyOf(row)]);
  // The one the next scan fills: the one put up by hand, else the first with no number.
  const firstEmpty = waiting.find((row) => !codes[keyOf(row)]);
  const up = waiting.some((row) => keyOf(row) === chosen) ? chosen : firstEmpty ? keyOf(firstEmpty) : "";

  function close() {
    setShipmentId(0n);
    setCodes({});
    setChosen("");
    setSent([]);
    setFailed({});
    setProblem("");
    onClose();
  }

  useScannerEvents(scan, open && !ship.isPending);

  function scan(raw: string) {
    const code = raw.trim();
    if (code === "" || ship.isPending || query.isPending) return;
    setProblem("");

    const named = waiting.find((row) => keyOf(row) === code.replace(/^#/, ""));
    if (named) {
      beep("fulfilled");
      setChosen(keyOf(named));
      return;
    }
    if (Object.values(codes).includes(code)) {
      beep("fulfilled");
      return;
    }
    if (up === "") {
      beep("wrong");
      setProblem(t("warehouseTransfer.shipScan.allFilled"));
      return;
    }

    beep("fulfilled");
    setCodes((prev) => ({ ...prev, [up]: code }));
    setFailed((prev) => without(prev, up));
    setChosen("");
  }

  async function shipAll() {
    const boxes = ready.map((row) => ({ transferId: row.id, receipt: codes[keyOf(row)]! }));
    const results = await ship.mutateAsync({ teamId: warehouseId!, shipmentId, boxes });
    const gone = results.filter((result) => result.reason === "").map((result) => result.id);

    setSent((prev) => [...ready.filter((row) => gone.includes(row.id)), ...prev]);
    setFailed(Object.fromEntries(results.filter((r) => r.reason !== "").map((r) => [r.id.toString(), r.reason])));
    beep(gone.length === results.length ? "fulfilled" : "wrong");
    if (gone.length > 0) {
      toaster.create({ type: "success", title: t("warehouseTransfer.shipScan.done", { count: gone.length }) });
    }
    if (gone.length < results.length) toaster.create({ type: "error", title: t("warehouseTransfer.toast.shipFailed") });
  }

  function rowOf(row: WarehouseTransfer, done: boolean) {
    const id = keyOf(row);
    const code = codes[id] ?? "";
    const isUp = !done && id === up;
    const tone = done ? "success" : failed[id] ? "error" : isUp ? "info" : code ? "primary" : undefined;

    return (
      <Stack
        key={id}
        gap="1"
        px="3"
        py="2.5"
        borderRadius="l2"
        borderWidth="1px"
        colorPalette={tone}
        borderColor={isUp ? "colorPalette.solid" : tone ? "colorPalette.muted" : "border"}
        bg={tone ? "colorPalette.subtle" : undefined}
        cursor={done || isUp ? undefined : "pointer"}
        onClick={done ? undefined : () => setChosen(id)}
        data-testid={`ship-scan-row-${id}`}
        data-up={isUp || undefined}
        data-state={done ? "sent" : code ? "ready" : "waiting"}
      >
        <Flex align="center" justify="space-between" gap="3" minH="8">
          <Stack gap="0" minW="0">
            <Text fontSize="sm" fontWeight="bold" truncate>
              #{id}
              <Span fontWeight="normal" color="fg.muted">
                {" · "}
                {teams?.[row.toWarehouseId.toString()]?.name ??
                  t("warehouseTransfer.warehouseRef", { id: row.toWarehouseId.toString() })}
              </Span>
            </Text>
            <Text fontSize="xs" color="fg.muted" truncate>
              {teams?.[row.teamId.toString()]?.name ?? `#${row.teamId}`}
              {" · "}
              {t("warehouseTransfer.table.itemsSummary", {
                count: row.items.length,
                pieces: unitsSent(row.items).toString(),
              })}
            </Text>
          </Stack>
          {code === "" ? (
            <Badge flexShrink={0} variant={isUp ? "solid" : "subtle"} colorPalette={isUp ? "info" : "gray"}>
              {t(isUp ? "warehouseTransfer.shipScan.up" : "warehouseTransfer.shipScan.noNumber")}
            </Badge>
          ) : (
            <Flex align="center" gap="1" minW="0">
              <Text fontFamily="mono" fontSize="sm" truncate data-testid={`ship-scan-code-${id}`}>
                {code}
              </Text>
              {done ? (
                <Badge flexShrink={0} colorPalette="success">
                  {t("warehouseTransfer.status.shipped")}
                </Badge>
              ) : (
                <IconButton
                  size="xs"
                  variant="ghost"
                  colorPalette="gray"
                  flexShrink={0}
                  disabled={ship.isPending}
                  aria-label={t("warehouseTransfer.shipScan.clear", { id })}
                  data-testid={`ship-scan-clear-${id}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setCodes((prev) => without(prev, id));
                    setChosen(id);
                  }}
                >
                  <Icon as={X} boxSize="4" />
                </IconButton>
              )}
            </Flex>
          )}
        </Flex>
        {failed[id] && (
          <Text fontSize="xs" color="error.fg" data-testid={`ship-scan-failed-${id}`}>
            {failed[id]}
          </Text>
        )}
      </Stack>
    );
  }

  const started = Object.keys(codes).length > 0 || sent.length > 0;

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(e) => !e.open && close()}
      size="lg"
      scrollBehavior="inside"
      // The field is there from the first frame, the list still loading — or the × when nothing waits. With none of them the
      // dialog would open with the focus left on the page under it.
      initialFocusEl={() => manualRef.current ?? closeRef.current}
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid="ship-scan-dialog">
            <Dialog.Header>
              <Stack gap="0">
                <Dialog.Title>{t("warehouseTransfer.shipScan.title")}</Dialog.Title>
                <Text fontSize="sm" color="fg.muted">
                  {t("warehouseTransfer.shipScan.subtitle")}
                </Text>
              </Stack>
            </Dialog.Header>
            <Dialog.CloseTrigger asChild>
              <CloseButton ref={closeRef} size="sm" />
            </Dialog.CloseTrigger>

            <Dialog.Body>
              {none ? (
                <EmptyHint
                  icon={PackageOpen}
                  title={t("warehouseTransfer.shipScan.emptyTitle")}
                  description={t("warehouseTransfer.shipScan.emptyHint")}
                  testId="ship-scan-empty"
                />
              ) : (
                <Stack gap="field">
                  <Field.Root>
                    <Field.Label>{t("warehouseOrders.scan.manual")}</Field.Label>
                    <ScanInput
                      onScan={scan}
                      testId="ship-scan-input"
                      label={t("warehouseOrders.scan.manual")}
                      placeholder={t("warehouseOrders.scan.manualPlaceholder")}
                      inputRef={manualRef}
                    />
                  </Field.Root>
                  {/* Only until the first scan — then the list is the screen (the-scan-icon-shows-only-before-a-list). */}
                  {!started && <ScanHint size="stage" text={t("warehouseTransfer.shipScan.hint")} testId="ship-scan-hint" />}
                  {problem && (
                    <Text fontSize="sm" fontWeight="bold" color="error.fg" data-testid="ship-scan-problem">
                      {problem}
                    </Text>
                  )}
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
                  {query.isPending ? (
                    <ListSkeleton rows={3} testId="ship-scan-loading" />
                  ) : (
                    <Stack gap="1.5">
                      <Text fontSize="sm" fontWeight="bold">
                        {t("warehouseTransfer.shipScan.waiting", { count: waiting.length })}
                      </Text>
                      <Stack gap="1.5" data-testid="ship-scan-rows">
                        {waiting.map((row) => rowOf(row, false))}
                        {sent.map((row) => rowOf(row, true))}
                      </Stack>
                    </Stack>
                  )}
                </Stack>
              )}
            </Dialog.Body>

            {!none && (
              <Dialog.Footer>
                <NotImplemented list={WAREHOUSE_TRANSFER_LIST_PENDING} id="shipEach" />
                <Button
                  colorPalette="brand"
                  loading={ship.isPending}
                  disabled={ready.length === 0}
                  data-testid="ship-scan-submit"
                  onClick={() => void shipAll()}
                >
                  <Icon as={Truck} boxSize="4" />
                  {ready.length > 0
                    ? t("warehouseTransfer.shipScan.submit", { count: ready.length })
                    : t("warehouseTransfer.actions.ship")}
                </Button>
              </Dialog.Footer>
            )}
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
