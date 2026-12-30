import { Fragment, useState } from "react";
import type { Dispatch, MouseEvent, ReactNode, SetStateAction } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";
import { Badge, Box, Button, Checkbox, Flex, Icon, Span, Stack, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ClipboardList,
  ExternalLink,
  Keyboard,
  ListChecks,
  PackageCheck,
  PackageOpen,
  Printer,
  Truck,
  Users,
  Warehouse,
  X,
} from "lucide-react";

import { rpcError } from "../../../api/clients";
import { BrandLogo, courierLogo } from "../../../components/badges/BrandLogo";
import { WarehouseTransferStatusBadge } from "../../../components/badges/WarehouseTransferStatusBadge";
import { CopyText } from "../../../components/chrome/CopyText";
import { FilterChips } from "../../../components/chrome/FilterChips";
import { ConfirmDialog } from "../../../components/feedback/ConfirmDialog";
import { toaster } from "../../../components/feedback/Toaster";
import { SummaryCard, SummaryStrip, tallWhenOdd } from "../../../features/orders/SummaryCard";
import { NotImplemented } from "../../../features/pending/NotImplemented";
import { BULK_PICK_MAX } from "../../../features/picking/bulkPick";
import { ScanHint } from "../../../features/picking/ScanHint";
import { useScannerEvents } from "../../../features/picking/useScannerEvents";
import { useShipmentChannelsByIds } from "../../../features/shipment/queries";
import { useTeamsByIds } from "../../../features/teams/queries";
import { lookupTransfers, useScannedTransfers } from "../../../features/warehouseTransfer/queries";
import { TRANSFER_STATUS_TABS } from "../../../features/warehouseTransfer/statusTabs";
import { TRANSFER_PATH, directionFor, unitsSent } from "../../../features/warehouseTransfer/summary";
import { transferLabelsPath, transferPickPath } from "../../../features/warehouseTransfer/transferPick";
import { type WarehouseTransferAction, warehouseTransferActions } from "../../../features/warehouseTransfer/WarehouseTransferActions";
import type { WarehouseTransfer } from "../../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { WarehouseTransferStatus } from "../../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import type { ShipmentChannel } from "../../../gen/warehouse/shipment/v1/shipment_pb";
import { useIsMobile } from "../../../layouts/shell";
import { beep } from "../../../lib/beep";
import { PRESSABLE } from "../../../lib/motion";
import { WAREHOUSE_TRANSFER_LIST_PENDING } from "../pending";
import { CountCircle, ManualAddDialog } from "./ManualAddDialog";
import { AcceptScannedDialog, ArriveScannedDialog, ShipScannedDialog } from "./ScannedActDialogs";

/** One scanned transfer, and whether its status's act takes it. Scanning it ticks it. */
export interface ScannedTransfer {
  transfer: WarehouseTransfer;
  ticked: boolean;
}

type Side = "outgoing" | "incoming";
type Act = Exclude<WarehouseTransferAction, "correctCount">;

const SIDES: { side: Side; icon: LucideIcon }[] = [
  { side: "outgoing", icon: ArrowUpFromLine },
  { side: "incoming", icon: ArrowDownToLine },
];

const ACT_ICON: Record<Act, LucideIcon> = { pick: ClipboardList, ship: Truck, arrive: PackageOpen, accept: PackageCheck, print: Printer };

/** The statuses, in the order of the list's own tabs. */
const STATUSES = TRANSFER_STATUS_TABS.filter((tab) => tab.status !== WarehouseTransferStatus.UNSPECIFIED);

interface Group {
  key: string;
  side: Side;
  status: WarehouseTransferStatus;
  label: string;
  rows: WarehouseTransfer[];
  /** The status's next step, then Cetak where it has labels. */
  acts: Act[];
}

/** The Semua chip — a desktop's. */
const ALL = "all";
/** The last chip on a phone: every status with nothing to do. */
const NO_ACT = "none";

const stop = (e: MouseEvent) => e.stopPropagation();
const iconOf = (side: Side) => (side === "outgoing" ? ArrowUpFromLine : ArrowDownToLine);
const idOf = (transfer: WarehouseTransfer) => transfer.id.toString();

// PINDAI PAKET — scan the boxes in front of you, then act on them together. Each label finds its transfer among this
// warehouse's, whichever way it runs; the list sorts itself, so nobody first picks a tab or a status:
//
//   [Total 5] [Keluar 3] [Masuk 2]
//   (((▣))) Tambah dengan scan resi                  [⌨ Input Manual] [✕ Kosongkan Daftar]
//   (Semua ⑤) (↑ Keluar - Dibuat ②) (↓ Masuk - Dikirim ①) (↓ Masuk - Tiba ①)
//   ↑ Keluar ③
//   ┌ ☑ [Dibuat] 2 transfer                                             [Ambil (2) ↗] ┐
//   │ ☑ [⌂]  #601 - Pengiriman dari Gudang Pusat                        (2 produk) (16 pcs) │
//   │        Belum ada resi                                                                  │
//   │        (Toko Melati) (Ke Gudang Cabang)                                                │
//   ┌ [Dikirim] 1 transfer                                 Tidak ada aksi untuk status ini. ┐
//   ↓ Masuk ②
//   ┌ ☑ [Dikirim] 1 transfer                                       [Tandai Tiba (1)] ┐
//   ┌ ☑ [Tiba] 1 transfer                 [Cetak Label (1) ↗] [Terima (1) ↗] ┐
//
// Nothing scanned yet: the hint alone, big, and Input Manual under it — a label the scanner cannot read is typed there, many at
// once. A scan that adds is heard and seen in the list; only one that does not is said, in a toast.
//
// EVERY STATUS IS A CARD, OPEN. The chips narrow to one, and only a status with an act has a chip — the rest show under Semua. A
// scanned transfer is ticked; a status with nothing to do has no box. Its act opens a dialog — Ambil and Cetak Label, pages, open in a new tab so the scanned list stays.
//
// ON A PHONE ONE STATUS IS SHOWN AT A TIME, the first one to begin with: no Semua, and last a chip for the statuses with nothing
// to do, each under its own name. A card per transfer, and the status's acts stay at the foot of the screen:
//
//   (↑ Keluar - Dibuat ②) (↓ Masuk - Dikirim ①)
//   (↓ Masuk - Tiba ①) (Tanpa aksi ①)
//   ☑ Pilih semua                    [Dibuat] 2 transfer
//   ┌ ☑ [⌂] #601 - Pengiriman dari Gudang Pusat ┐
//   ┌ ☑ [⌂] #609 - Pengiriman dari Gudang Pusat ┐
//   ──────────────────────────────────────────────────
//   [                  Ambil (2) ↗                  ]
export function ScanTab({
  warehouseId,
  scanned,
  setScanned,
}: {
  warehouseId: bigint;
  /** Held by the page, so a look at Keluar or Masuk loses nothing. */
  scanned: ScannedTransfer[];
  setScanned: Dispatch<SetStateAction<ScannedTransfer[]>>;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  /** Scans being looked up. */
  const [asking, setAsking] = useState(0);
  const [typing, setTyping] = useState(false);
  // The chip picked: one group, or every one; on a phone, or those with nothing to do.
  const [chosen, setChosen] = useState(ALL);
  const [dialog, setDialog] = useState<{ act: "ship" | "arrive" | "accept"; ids: string[] } | null>(null);
  const [emptying, setEmptying] = useState(false);
  // A pick list or an accept page is open in another tab, so what it changes is read when the person comes back.
  const [away, setAway] = useState(false);

  const rows = useScannedTransfers({ warehouseId, scanned: scanned.map((row) => row.transfer), rereadOnReturn: away }).filter(
    (row) => directionFor(row, warehouseId) !== "none",
  );
  const ticked = new Set(scanned.filter((row) => row.ticked).map((row) => idOf(row.transfer)));
  const teams = useTeamsByIds({ ids: rows.flatMap((row) => [row.teamId, row.fromWarehouseId, row.toWarehouseId]) }).data;
  const couriers = useShipmentChannelsByIds(rows.map((row) => row.shipmentId)).data;
  const nameOf = (id: bigint) => teams?.[id.toString()]?.name ?? t("warehouseTransfer.warehouseRef", { id: id.toString() });

  const labelOf = (side: string, status: WarehouseTransferStatus) =>
    `${t(`warehouseTransfer.direction.${side}`)} - ${t(STATUSES.find((tab) => tab.status === status)?.labelKey ?? "warehouseTransfer.status.unspecified")}`;

  const groups: Group[] = SIDES.flatMap(({ side }) =>
    STATUSES.map(({ value, status }) => ({
      key: `${side}-${value}`,
      side,
      status,
      label: labelOf(side, status),
      rows: rows.filter((row) => row.status === status && directionFor(row, warehouseId) === side),
      acts: (warehouseTransferActions(status, side) as Act[]).filter((act, i) => i === 0 || act === "print"),
    })),
  ).filter((group) => group.rows.length > 0);
  const chips = groups.filter((group) => group.acts.length > 0);
  const idle = groups.filter((group) => group.acts.length === 0);
  const idleCount = idle.reduce((sum, group) => sum + group.rows.length, 0);
  // A picked status whose transfers have all moved on lets go: Semua again, a phone's first chip.
  const first = phone ? (chips[0]?.key ?? NO_ACT) : ALL;
  const only = chips.some((group) => group.key === chosen) || (phone && chosen === NO_ACT && idle.length > 0) ? chosen : first;
  const shown = groups.filter((group) => only === ALL || group.key === only || (only === NO_ACT && group.acts.length === 0));
  /** The one status a phone shows, with what it can do; undefined under Tanpa aksi. */
  const current = phone ? chips.find((group) => group.key === only) : undefined;

  /** The chip a transfer is under. */
  const chipOf = (row: WarehouseTransfer) => {
    const side = directionFor(row, warehouseId);
    const value = STATUSES.find((tab) => tab.status === row.status)?.value;
    return side !== "none" && warehouseTransferActions(row.status, side).length > 0 ? `${side}-${value}` : NO_ACT;
  };

  useScannerEvents((code) => void scan(code), dialog === null && !emptying && !typing);

  const has = (row: WarehouseTransfer) => rows.some((old) => old.id === row.id);
  const add = (found: WarehouseTransfer[]) => {
    setScanned((prev) => [
      ...found.filter((row) => !prev.some((old) => old.transfer.id === row.id)).map((transfer) => ({ transfer, ticked: true })),
      ...prev,
    ]);
    // What was just scanned is seen: one that is not of the picked status brings every status back — on a phone, its own status;
    // several of several statuses, the first.
    const under = [...new Set(found.map(chipOf))];
    if (only !== ALL && under.some((chip) => chip !== only)) setChosen(phone && under.length === 1 ? under[0] : ALL);
  };

  async function scan(code: string) {
    const refuse = (title: string, description?: string) => {
      beep("wrong");
      toaster.create({ type: "error", title, description });
    };
    setAsking((n) => n + 1);
    try {
      const found = await lookupTransfers(warehouseId, code);
      const fresh = found.filter((row) => !has(row));
      if (found.length === 0) refuse(t("warehouseTransfer.scanTab.none", { code }));
      else if (rows.length + fresh.length > BULK_PICK_MAX) refuse(t("warehouseTransfer.scanTab.full", { max: BULK_PICK_MAX }));
      else {
        beep(fresh.length > 0 ? "correct" : "fulfilled");
        add(fresh);
        if (fresh.length === 0) {
          toaster.create({ type: "info", title: t("warehouseTransfer.scanTab.already", { ids: found.map((row) => `#${row.id}`).join(", ") }) });
        }
      }
    } catch (err) {
      refuse(t("warehouseTransfer.scanTab.failed"), rpcError(err));
    } finally {
      setAsking((n) => n - 1);
    }
  }

  const tick = (ids: string[], on: boolean) =>
    setScanned((prev) => prev.map((row) => (ids.includes(idOf(row.transfer)) ? { ...row, ticked: on } : row)));

  /** The page an act opens, for these; "" when it is a dialog. */
  function pageOf(act: Act, ids: string[]): string {
    if (act === "pick") return transferPickPath(ids);
    if (act === "print") return transferLabelsPath(ids);
    return act === "accept" && ids.length === 1 ? `${TRANSFER_PATH}/${ids[0]}/accept` : "";
  }

  // ONE OF THE STATUS'S ACTS, on what is ticked in it. Ambil, Cetak Label, and a single Terima, are pages: a new tab.
  function actButton(group: Group, act: Act) {
    const ids = group.rows.map(idOf).filter((id) => ticked.has(id));
    const href = pageOf(act, ids);
    const next = act === group.acts[0];
    const testId = `transfer-scan-${next ? "act" : act}-${group.key}`;
    const words = (
      <>
        <Icon as={ACT_ICON[act]} boxSize="4" />
        {t(act === "print" ? "restock.labels.title" : `warehouseTransfer.actions.${act}`)}{" "}
        {ids.length > 0 && <CountCircle small count={ids.length} onSolid={next} testId={`${testId}-count`} />}
      </>
    );
    const look = {
      size: "sm" as const,
      colorPalette: next ? "brand" : "gray",
      variant: next ? ("solid" as const) : ("outline" as const),
      bg: next ? undefined : "bg",
      flexShrink: 0,
      // Two of them are halves of a phone, and on the narrowest each is as wide as its words need.
      ...(phone ? { flex: "1", minW: "max-content", px: "2", gap: "1.5" } : {}),
    };

    if (href !== "" && ids.length > 0) {
      return (
        <Button asChild {...look} data-testid={testId}>
          <RouterLink to={href} target="_blank" rel="noopener" onClick={() => act !== "print" && setAway(true)}>
            {words}
            <Icon as={ExternalLink} boxSize="3" aria-label={t("common.opensInNewTab")} />
          </RouterLink>
        </Button>
      );
    }

    return (
      <Button
        {...look}
        disabled={ids.length === 0}
        data-testid={testId}
        onClick={() => {
          if (act === "pick" || act === "print") return;
          setDialog({ act, ids });
        }}
      >
        {words}
      </Button>
    );
  }

  const inDialog = (act: "ship" | "arrive" | "accept") =>
    dialog?.act === act ? rows.filter((row) => dialog.ids.includes(idOf(row))) : undefined;
  const boxes = inDialog("ship");
  const arriving = inDialog("arrive");
  const accepting = inDialog("accept");
  const close = () => setDialog(null);

  const manualButton = (
    <Button size={phone ? "xs" : "md"} variant="outline" data-testid="transfer-scan-manual" onClick={() => setTyping(true)}>
      <Icon as={Keyboard} boxSize="4" />
      {t("warehouseTransfer.scanTab.manual")}
    </Button>
  );

  const scannedRow = (group: Group, row: WarehouseTransfer) => (
    <ScannedRow
      key={idOf(row)}
      transfer={row}
      side={group.side}
      phone={phone}
      ticked={ticked.has(idOf(row))}
      onTick={group.acts.length > 0 ? (on) => tick([idOf(row)], on) : undefined}
      nameOf={nameOf}
      courier={couriers?.get(row.shipmentId.toString())}
    />
  );

  return (
    // On a phone it fills the screen, so a short list's acts are at the foot too.
    <Stack gap="section" flex={phone ? "1" : undefined} data-testid="transfer-scan">
      <SummaryStrip testId="transfer-scan-summary">
        <SummaryCard
          emphasis
          large
          small={phone}
          tall={tallWhenOdd(1 + SIDES.length, phone)}
          icon={ListChecks}
          label={t("warehouseTransfer.scanTab.total")}
          value={rows.length}
          unit={t("warehouseTransfer.stat.unit")}
          note={t("warehouseTransfer.scanTab.totalNote")}
          testId="transfer-scan-total"
        />
        {SIDES.map(({ side, icon }) => (
          <SummaryCard
            key={side}
            large
            small={phone}
            icon={icon}
            label={t(`warehouseTransfer.direction.${side}`)}
            value={rows.filter((row) => directionFor(row, warehouseId) === side).length}
            unit={t("warehouseTransfer.stat.unit")}
            note={t(`warehouseTransfer.scanTab.${side}Note`)}
            testId={`transfer-scan-${side}`}
          />
        ))}
      </SummaryStrip>

      {rows.length === 0 ? (
        <ScanHint
          size="stage"
          busy={asking > 0}
          text={t("warehouseTransfer.scanTab.hintEmpty")}
          action={manualButton}
          testId="transfer-scan-hint"
        />
      ) : (
        <Flex direction={phone ? "column" : "row"} align={phone ? "stretch" : "center"} justify="space-between" gap="3">
          <Flex align="center" gap="3" minW="0">
            <ScanHint size="small" busy={asking > 0} text={t("warehouseTransfer.scanTab.hint")} testId="transfer-scan-hint" />
            <NotImplemented list={WAREHOUSE_TRANSFER_LIST_PENDING} id="scanEach" />
          </Flex>
          <Flex gap="2">
            {manualButton}
            <Button
              size={phone ? "xs" : "md"}
              variant="outline"
              colorPalette="error"
              data-testid="transfer-scan-clear"
              onClick={() => setEmptying(true)}
            >
              <Icon as={X} boxSize="4" />
              {t("warehouseTransfer.scanTab.clear")}
            </Button>
          </Flex>
        </Flex>
      )}

      {(phone ? rows.length > 0 : chips.length > 0 && groups.length > 1) && (
        <FilterChips
          value={only}
          onChange={setChosen}
          all={phone ? undefined : ALL}
          allLabel={phone ? undefined : t("common.all")}
          allCount={rows.length}
          options={[
            ...chips.map((group) => ({
              value: group.key,
              label: group.label,
              icon: iconOf(group.side),
              count: group.rows.length,
            })),
            ...(phone && idleCount > 0 ? [{ value: NO_ACT, label: t("warehouseTransfer.scanTab.noActionChip"), count: idleCount }] : []),
          ]}
          ariaLabel={t("warehouseTransfer.scanTab.filter")}
          testId="transfer-scan-filter"
        />
      )}

      {phone &&
        shown.map((group) => (
          <Stack key={group.key} gap="3" data-testid={`transfer-scan-group-${group.key}`}>
            {group === current ? (
              <Flex align="center" justify="space-between" gap="3">
                <TickAll group={group} ticked={ticked} onTick={tick} label={t("warehouseTransfer.scanTab.pickAllShort")} />
                <Flex align="center" gap="2" minW="0">
                  <WarehouseTransferStatusBadge status={group.status} size="lg" />
                  <Text fontSize="sm" color="fg.muted" whiteSpace="nowrap">
                    {t("warehouseTransfer.scanTab.count", { count: group.rows.length })}
                  </Text>
                </Flex>
              </Flex>
            ) : (
              <Flex align="center" gap="2">
                <Icon as={iconOf(group.side)} boxSize="4" color="fg.muted" />
                <Text fontWeight="bold">{group.label}</Text>
                <Badge colorPalette="gray" rounded="full">
                  {group.rows.length}
                </Badge>
              </Flex>
            )}
            {group.rows.map((row) => scannedRow(group, row))}
          </Stack>
        ))}

      {/* THE PICKED STATUS'S ACTS, AT THE FOOT — over the tab bar wherever the list is scrolled to. Its ground runs to the screen's
          edges and over the page's own bottom gutter, and the room under the buttons is the workspace bubble's, which rises out
          of the tab bar there. */}
      {current && (
        <Flex
          position="sticky"
          bottom="0"
          zIndex="docked"
          mt="auto"
          mb="-12"
          mx="calc(var(--chakra-spacing-card) * -1)"
          px="card"
          pt="3"
          pb="10"
          gap="2"
          bg="bg"
          borderTopWidth="1px"
          borderColor="border"
          direction="row-reverse"
          data-testid="transfer-scan-foot"
        >
          {current.acts.map((act) => (
            <Fragment key={act}>{actButton(current, act)}</Fragment>
          ))}
        </Flex>
      )}

      {!phone && SIDES.map(({ side, icon }) => {
        const own = shown.filter((group) => group.side === side);
        if (own.length === 0) return null;

        return (
          <Stack key={side} gap="2" data-testid={`transfer-scan-side-${side}`}>
            <Flex align="center" gap="2">
              <Icon as={icon} boxSize="4" color="fg.muted" />
              <Text fontWeight="bold">{t(`warehouseTransfer.direction.${side}`)}</Text>
              <Badge colorPalette="gray" rounded="full">
                {own.reduce((sum, group) => sum + group.rows.length, 0)}
              </Badge>
            </Flex>
            <Stack gap="3">
              {own.map((group) => (
                <StatusGroup
                  key={group.key}
                  group={group}
                  ticked={ticked}
                  onTick={tick}
                  action={
                    group.acts.length > 0 && (
                      // The next step ends the line.
                      <Flex direction="row-reverse" gap="2">
                        {group.acts.map((act) => (
                          <Fragment key={act}>{actButton(group, act)}</Fragment>
                        ))}
                      </Flex>
                    )
                  }
                >
                  {group.rows.map((row) => scannedRow(group, row))}
                </StatusGroup>
              ))}
            </Stack>
          </Stack>
        );
      })}

      {typing && (
        <ManualAddDialog
          warehouseId={warehouseId}
          room={BULK_PICK_MAX - rows.length}
          has={has}
          onAdd={add}
          onClose={() => setTyping(false)}
        />
      )}
      {boxes && <ShipScannedDialog transfers={boxes} warehouseId={warehouseId} nameOf={nameOf} onClose={close} />}
      {arriving && <ArriveScannedDialog transfers={arriving} warehouseId={warehouseId} nameOf={nameOf} onClose={close} />}
      {accepting && <AcceptScannedDialog transfers={accepting} nameOf={nameOf} onOpenPage={() => setAway(true)} onClose={close} />}
      <ConfirmDialog
        open={emptying}
        onOpenChange={setEmptying}
        title={t("warehouseTransfer.scanTab.clear")}
        message={t("warehouseTransfer.scanTab.clearMessage")}
        confirmLabel={t("warehouseTransfer.scanTab.clear")}
        onConfirm={async () => {
          setScanned([]);
          setChosen(ALL);
        }}
      />
    </Stack>
  );
}

/** Ticks a whole status, or lets it go. */
function TickAll({
  group,
  ticked,
  onTick,
  label,
}: {
  group: Group;
  ticked: ReadonlySet<string>;
  onTick: (ids: string[], on: boolean) => void;
  /** Said beside the box — a phone's line. */
  label?: string;
}) {
  const { t } = useTranslation();
  const ids = group.rows.map(idOf);
  const all = ids.every((id) => ticked.has(id));
  const some = ids.some((id) => ticked.has(id));

  return (
    <Checkbox.Root
      size="sm"
      checked={all ? true : some ? "indeterminate" : false}
      onCheckedChange={() => onTick(ids, !all)}
      aria-label={t("warehouseTransfer.scanTab.pickAll", { group: group.label })}
      data-testid={`transfer-scan-all-${group.key}`}
    >
      <Checkbox.HiddenInput />
      <Checkbox.Control bg={some ? undefined : "bg"} />
      {label && <Checkbox.Label>{label}</Checkbox.Label>}
    </Checkbox.Root>
  );
}

/** A desktop's status, a card of its own: its line — its box, its badge, how many, its act — then its transfers. */
function StatusGroup({
  group,
  ticked,
  onTick,
  action,
  children,
}: {
  group: Group;
  ticked: ReadonlySet<string>;
  onTick: (ids: string[], on: boolean) => void;
  action: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const act = action || (
    <Text fontSize="xs" color="fg.muted" data-testid={`transfer-scan-no-act-${group.key}`}>
      {t("warehouseTransfer.scanTab.noAction")}
    </Text>
  );

  return (
    <Box borderWidth="1px" borderColor="border" borderRadius="l3" overflow="hidden" data-testid={`transfer-scan-group-${group.key}`}>
      <Flex align="center" justify="space-between" gap="3" px="4" py="2" minH="12" bg="bg.muted">
        <Flex align="center" gap="3">
          {group.acts.length > 0 && <TickAll group={group} ticked={ticked} onTick={onTick} />}
          <WarehouseTransferStatusBadge status={group.status} size="lg" />
          <Text fontSize="sm" color="fg.muted" whiteSpace="nowrap">
            {t("warehouseTransfer.scanTab.count", { count: group.rows.length })}
          </Text>
        </Flex>
        {act}
      </Flex>
      {children}
    </Box>
  );
}

/** One transfer, named by the courier it travels with; with none, by the warehouse it leaves. */
function ScannedRow({
  transfer,
  side,
  phone,
  ticked,
  onTick,
  nameOf,
  courier,
}: {
  transfer: WarehouseTransfer;
  side: Side;
  phone: boolean;
  ticked: boolean;
  /** Left out where the status has no act. */
  onTick?: (on: boolean) => void;
  nameOf: (id: bigint) => string;
  courier: ShipmentChannel | undefined;
}) {
  const { t } = useTranslation();
  const id = idOf(transfer);
  const receipt = transfer.receipt.trim();
  const named =
    transfer.shipmentId > 0n
      ? (courier?.name ?? `#${transfer.shipmentId}`)
      : t("warehouseTransfer.scanTab.shipmentFrom", { name: nameOf(transfer.fromWarehouseId) });
  const other = nameOf(side === "outgoing" ? transfer.toWarehouseId : transfer.fromWarehouseId);

  const badges = (
    <Flex gap="1.5" wrap="wrap" minW="0">
      <PartyPill icon={Users} label={nameOf(transfer.teamId)} testId={`transfer-scan-owner-${id}`} />
      <PartyPill
        icon={Warehouse}
        label={`${t(`warehouseTransfer.table.${side === "outgoing" ? "to" : "from"}`)} ${other}`}
        testId={`transfer-scan-other-${id}`}
      />
    </Flex>
  );
  const count = (
    <Flex direction={phone ? "column" : "row"} align={phone ? "flex-end" : "center"} gap={phone ? "1.5" : "2"} flexShrink={0}>
      <Badge colorPalette="gray" size="md" fontSize="xs" rounded="full" data-testid={`transfer-scan-products-${id}`}>
        {t("restock.inbound.productsBadge", { count: transfer.items.length })}
      </Badge>
      <Badge colorPalette="primary" variant="solid" size="md" fontSize="xs" rounded="full" fontWeight="bold" data-testid={`transfer-scan-units-${id}`}>
        {t("restock.inbound.unitsBadge", { units: unitsSent(transfer.items).toString() })}
      </Badge>
    </Flex>
  );

  return (
    <Stack
      gap="2.5"
      px={phone ? "3" : "4"}
      py="3"
      // A line of its status's card; on a phone a card of its own.
      {...(phone ? { borderWidth: "1px", borderRadius: "l3" } : { borderTopWidth: "1px" })}
      borderColor="border"
      // Every row lights up; only one that can be ticked takes the hand.
      {...PRESSABLE}
      cursor={onTick ? "pointer" : "default"}
      onClick={onTick && (() => onTick(!ticked))}
      data-testid={`transfer-scan-row-${id}`}
      data-ticked={ticked || undefined}
    >
      <Flex align="center" gap="3" minW="0">
        {onTick && (
          <Box onClick={stop} lineHeight="0">
            <Checkbox.Root
              size="sm"
              checked={ticked}
              onCheckedChange={(e) => onTick(e.checked === true)}
              aria-label={t("warehouseTransfer.scanTab.pickOne", { id })}
              data-testid={`transfer-scan-tick-${id}`}
            >
              <Checkbox.HiddenInput />
              <Checkbox.Control />
            </Checkbox.Root>
          </Box>
        )}
        <Flex boxSize="11" flexShrink={0} align="center" justify="center" borderRadius="l2" bg="bg.muted" borderWidth="1px" borderColor="border">
          {transfer.shipmentId === 0n ? (
            <Icon as={Warehouse} boxSize="5" color="fg.muted" />
          ) : courier && courierLogo(courier.code) ? (
            <BrandLogo courier={courier.code} />
          ) : (
            <Icon as={Truck} boxSize="5" color="fg.muted" />
          )}
        </Flex>
        <Box flex="1" minW="0">
          <Text fontWeight="bold" lineClamp={phone ? 2 : 1} data-testid={`transfer-scan-name-${id}`}>
            #{id} - {named}
          </Text>
          {receipt !== "" ? (
            <CopyText value={receipt} mono maxW="full" testId={`transfer-scan-receipt-${id}`} />
          ) : (
            <Text fontSize="xs" color="fg.muted">
              {t(transfer.shippedAtUnix > 0n ? "restock.actions.sign.noReceipt" : "warehouseTransfer.shipScan.noNumber")}
            </Text>
          )}
          {!phone && <Box mt="1.5">{badges}</Box>}
        </Box>
        {count}
      </Flex>
      {phone && badges}
    </Stack>
  );
}

/** A team or a warehouse, quiet beside the pcs. */
function PartyPill({ icon, label, testId }: { icon: LucideIcon; label: string; testId: string }) {
  return (
    <Badge colorPalette="gray" size="sm" borderRadius="full" maxW="full" gap="1" data-testid={testId}>
      <Icon as={icon} boxSize="3" flexShrink={0} />
      <Span truncate>{label}</Span>
    </Badge>
  );
}
