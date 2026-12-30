import { type ElementType, type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Flex, IconButton, Icon, Skeleton, Spinner, Stack, Table, Text } from "@chakra-ui/react";
import { CircleCheck, CircleX, RefreshCw, ScanLine, SearchX, X } from "lucide-react";

import { OrderCourierBadge } from "../../../features/orders/OrderCourierBadge";
import { FilterChips } from "../../../components/chrome/FilterChips";
import { EmptyHint } from "../../../components/feedback/EmptyHint";
import { SummaryCard, SummaryStrip } from "../../../features/orders/SummaryCard";
import { lookupLabel } from "../../../features/picking/labelLookup";
import { WarehouseStatusBadge } from "../../../features/picking/WarehouseStatusBadge";
import type { Order, OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { type BeepKind, beep, beepInTurn } from "../../../lib/beep";
import { useShippingCatalogue } from "../../../features/shipping/catalogue";
import { useIsMobile } from "../../../layouts/shell";
import { CourierCounts } from "./CourierCounts";
import { CourierPicture } from "../../../features/picking/CourierPicture";

// WHAT A SCAN DIALOG GATHERS — Scan to Pick, Scan to Pack and Scan to Hand Over alike. EVERY code scanned or typed becomes a row, none
// is turned away: the row says what the code is and whether the dialog's act takes it.
//
//   valid       one live order of this warehouse, at the step the act starts from
//   invalid     found, but not that: another step, several orders on one label, a cancelled one, a label to reprint
//   notFound    none of this warehouse's — or the lookup failed (the row's reload asks again)
//
// ⚠ ONE LOOKUP PER CODE (lookupLabel), side by side for many typed lines: no read takes several labels yet.
export type ScanValid = "valid" | "invalid" | "notFound";

/** The list's tab — one Valid outcome, or every row. */
export type ScanTab = "all" | ScanValid;

export interface ScanRow {
  code: string;
  /** The live orders the code is. */
  orders: Order[];
  /** The cancelled ones, when it is no live order. */
  cancelled: Order[];
  asking: boolean;
  /** The act ran on it — it stays valid, at its new status. */
  done: boolean;
}

/**
 * How a lookup ended: `listed` — the row has its answer; `failed` — the server could not be asked; `again` — the parcel
 * was on the list already; `gone` — the row, or the whole list, left meanwhile.
 */
type Answer = "listed" | "failed" | "again" | "gone";

/** The one order a row shows — the only live one, or the only cancelled one of a code that is no live order. */
export function orderOfRow(row: ScanRow): Order | undefined {
  if (row.orders.length === 1) return row.orders[0];
  return row.orders.length === 0 && row.cancelled.length === 1 ? row.cancelled[0] : undefined;
}

/**
 * `fits`: whether the dialog's act takes this order. `soundOfInvalid`: the dialog's own sound for a row it does not
 * take — its order, or undefined when the label is several.
 */
export function useScanRows(
  warehouseId: bigint | undefined,
  fits: (order: Order) => boolean,
  soundOfInvalid: (order: Order | undefined) => BeepKind,
) {
  const [rows, setRows] = useState<ScanRow[]>([]);
  // THE FIRST SCAN, OR THE FIRST TYPED BATCH, PICKS THE TAB: Valid when it holds a valid one, else Semua. Null until then —
  // and again once the list is empty; after that only a person moves it.
  const [picked, setTab] = useState<ScanTab | null>(null);
  const tab = picked ?? "valid";
  // The rows as they are NOW — lookups landing side by side each read and write the latest.
  const now = useRef<ScanRow[]>([]);

  const update = (change: (prev: ScanRow[]) => ScanRow[]) => {
    now.current = change(now.current);
    setRows(now.current);
  };

  const validOf = (row: ScanRow): ScanValid => {
    if (row.done) return "valid";
    if (row.orders.length === 1) return fits(row.orders[0]!) ? "valid" : "invalid";
    return row.orders.length > 1 || row.cancelled.length > 0 ? "invalid" : "notFound";
  };

  // Counted up when the list is emptied or its dialog leaves — an answer from before is neither listed nor heard.
  const session = useRef(0);
  useEffect(
    () => () => {
      session.current += 1;
    },
    [],
  );

  const settleTab = () => {
    if (now.current.length === 0) return;
    const opening: ScanTab = now.current.some((row) => !row.asking && validOf(row) === "valid") ? "valid" : "all";
    setTab((prev) => prev ?? opening);
  };

  // THE ROW'S SOUND — correct for a valid one, wrong for none found, the dialog's own for one the act does not take.
  const soundOfRow = (row: ScanRow): BeepKind => {
    const valid = validOf(row);
    if (valid === "valid") return "correct";
    if (valid === "notFound") return "wrong";
    return soundOfInvalid(orderOfRow(row));
  };

  /** Asks for a row already on the list — the row shows its loading until the answer lands. */
  async function ask(code: string): Promise<Answer> {
    if (warehouseId === undefined) return "gone";
    const mine = session.current;

    let found: { live: Order[]; cancelled: Order[] } | null = null;
    try {
      found = await lookupLabel(warehouseId, code);
    } catch {
      // Not found, with its reload to ask again.
    }

    // The list was closed or emptied, or the row taken off it, while this was asked.
    if (session.current !== mine || !now.current.some((row) => row.code === code)) return "gone";

    // The label's other barcode (its ref after its tracking number) is the same parcel, not a second row.
    const only = found?.live.length === 1 ? found.live[0]! : undefined;
    const twin = only && now.current.some((row) => row.code !== code && row.orders.length === 1 && row.orders[0]!.id === only.id);
    if (twin) {
      update((prev) => prev.filter((row) => row.code !== code));
      return "again";
    }

    update((prev) =>
      prev.map((row) => {
        if (row.code !== code) return row;
        // A row the act already ran on keeps its order when it cannot be asked again.
        if (!found && row.done) return { ...row, asking: false };
        return { ...row, orders: found?.live ?? [], cancelled: found?.cancelled ?? [], asking: false };
      }),
    );
    return found ? "listed" : "failed";
  }

  const rowOf = (code: string) => now.current.find((row) => row.code === code);

  /** Puts a code on the list AT ONCE, then asks for it. The same code twice is not a second row. */
  async function list(raw: string): Promise<Answer> {
    const code = raw.trim();
    if (code === "" || warehouseId === undefined) return "gone";
    if (rowOf(code)) return "again";

    update((prev) => [{ code, orders: [], cancelled: [], asking: true, done: false }, ...prev]);
    return ask(code);
  }

  async function scan(raw: string) {
    const answer = await list(raw);
    if (answer === "gone") return;

    const row = rowOf(raw.trim());
    beep(answer === "again" || !row ? "fulfilled" : soundOfRow(row));
    settleTab();
  }

  /** Many typed lines at once — every one a row, then each sound among them once, in turn, when all have answered. */
  async function addMany(codes: string[]) {
    const mine = session.current;
    await Promise.all(codes.map(list));
    if (session.current !== mine) return;
    settleTab();

    const heard = new Set(now.current.filter((row) => codes.includes(row.code) && !row.asking).map(soundOfRow));
    const sounds = MANY_SOUNDS.filter((kind) => heard.has(kind));
    // None left of its own: every line was another code of a parcel already listed.
    beepInTurn(sounds.length > 0 ? sounds : ["fulfilled"]);
  }

  /** Asks a row again — its order as it is now. */
  async function reload(code: string): Promise<Answer> {
    update((prev) => prev.map((row) => (row.code === code ? { ...row, asking: true } : row)));
    return ask(code);
  }

  /** The row's own reload button: heard when it failed, or when the row is not valid now. */
  async function recheck(code: string) {
    const answer = await reload(code);
    const row = rowOf(code);
    if (answer === "failed") beep("wrong");
    else if (answer === "listed" && row && validOf(row) !== "valid") beep(soundOfRow(row));
  }

  const remove = (code: string) => {
    update((prev) => prev.filter((row) => row.code !== code));
    if (now.current.length === 0) setTab(null);
  };
  const clear = () => {
    session.current += 1;
    update(() => []);
    setTab(null);
  };
  const markDone = (codes: string[]) =>
    update((prev) => prev.map((row) => (codes.includes(row.code) ? { ...row, done: true } : row)));

  // The tab's rows. One still being asked has no outcome yet, so it shows on every tab until it is answered.
  const shown = rows.filter((row) => tab === "all" || row.asking || validOf(row) === tab);

  return { rows, shown, tab, setTab, validOf, scan, addMany, reload, recheck, remove, clear, markDone };
}

/** The order a batch of typed lines sounds in — the valid first, the not found last. */
const MANY_SOUNDS: BeepKind[] = ["correct", "notPacked", "onTheWay", "returned", "checkError", "wrong"];

/** A scan dialog once it lists something: wide and nearly the screen's height for its table, whatever its `size`. */
export const SCAN_LISTING = { maxW: "min(80rem, 94vw)", w: "94vw", minH: "96dvh", maxH: "96dvh" } as const;

/** An outcome's colour and name — its summary card and its rows' badge alike, as Cari di Tumpukan's. */
const VALID_LOOK: Record<ScanValid, { palette: "success" | "error" | "warning"; key: string }> = {
  valid: { palette: "success", key: "warehouseOrders.scan.validYes" },
  invalid: { palette: "error", key: "warehouseOrders.scan.validNo" },
  notFound: { palette: "warning", key: "warehouseOrders.scan.validNone" },
};

/** An outcome's name, where it is written without its badge (the export). */
export const scanValidKey = (valid: ScanValid): string => VALID_LOOK[valid].key;

/** Which statuses the dialog takes — said under the summary's cards. */
function ValidStatusNote({ statuses, testId }: { statuses: OrderStatus[]; testId: string }) {
  const { t } = useTranslation();

  return (
    <Flex align="center" gap="2" wrap="wrap" fontSize="sm" data-testid={`${testId}-valid-note`}>
      <Icon as={CircleCheck} boxSize="4" color="success.fg" flexShrink={0} />
      <Text>{t("warehouseOrders.scan.validWhen")}</Text>
      {statuses.map((status) => (
        <WarehouseStatusBadge key={status} status={status} />
      ))}
    </Flex>
  );
}

/** The summary's cards after the total, in this order. */
const SUMMARY_CARDS: { valid: ScanValid; icon: ElementType }[] = [
  { valid: "valid", icon: CircleCheck },
  { valid: "invalid", icon: CircleX },
  { valid: "notFound", icon: SearchX },
];

/**
 * What the list holds, over the table and out of its scroll: the total and how many of each Valid outcome as cards, the
 * tabs that narrow the table to one outcome with `action` (Input Manual, a desktop's) at their right, then the tab's own parcels
 * counted per courier.
 */
export function ScanSummary({
  rows,
  shown,
  tab,
  onTab,
  validOf,
  validStatuses,
  action,
  testId,
}: {
  rows: ScanRow[];
  /** The rows of the tab. */
  shown: ScanRow[];
  tab: ScanTab;
  onTab: (tab: ScanTab) => void;
  validOf: (row: ScanRow) => ScanValid;
  /** The statuses whose orders are valid. */
  validStatuses: OrderStatus[];
  action?: ReactNode;
  testId: string;
}) {
  const { t } = useTranslation();
  const answered = rows.filter((row) => !row.asking);
  const parcels = shown.filter((row) => !row.asking).flatMap((row) => orderOfRow(row) ?? []);

  return (
    <Stack gap="3" px="6" pb="3" flexShrink={0} data-testid={`${testId}-summary`}>
      <SummaryStrip>
        <SummaryCard label={t("warehouseOrders.scan.total")} value={rows.length} icon={ScanLine} large compact testId={`${testId}-summary-total`} />
        {SUMMARY_CARDS.map(({ valid, icon }) => (
          <SummaryCard
            key={valid}
            label={t(VALID_LOOK[valid].key)}
            value={answered.filter((row) => validOf(row) === valid).length}
            icon={icon}
            tone={VALID_LOOK[valid].palette}
            large
            compact
            testId={`${testId}-summary-${valid}`}
          />
        ))}
      </SummaryStrip>
      <ValidStatusNote statuses={validStatuses} testId={testId} />
      <Flex align="center" gap="3" wrap={{ base: "wrap", md: "nowrap" }}>
        <Box flex="1" minW="0">
          <FilterChips<ScanTab>
            value={tab}
            onChange={onTab}
            all="all"
            allLabel={t("warehouseOrders.scan.tabAll")}
            options={SUMMARY_CARDS.map(({ valid }) => ({ value: valid, label: t(VALID_LOOK[valid].key) }))}
            ariaLabel={t("warehouseOrders.scan.colValid")}
            testId={`${testId}-tab`}
          />
        </Box>
        {action}
      </Flex>
      <CourierCounts parcels={parcels} testId={testId} />
    </Stack>
  );
}

/** Asks the row again — its icon turns once, a second, at each press. */
function ReloadButton({ asking, testId, onClick }: { asking: boolean; testId: string; onClick: () => void }) {
  const { t } = useTranslation();
  const [turns, setTurns] = useState(0);

  return (
    <IconButton
      size="xs"
      variant="ghost"
      aria-label={t("warehouseOrders.scan.reload")}
      title={t("warehouseOrders.scan.reload")}
      disabled={asking}
      data-testid={testId}
      onClick={() => {
        setTurns((n) => n + 1);
        onClick();
      }}
    >
      {/* A new key at each press starts the turn again. */}
      <Icon key={turns} as={RefreshCw} boxSize="4" animation={turns > 0 ? "spin 1s ease-in-out 1" : undefined} />
    </IconButton>
  );
}

/** The rows as a table: #id · AWB (its courier above it, when it has one) · Order ID · status · valid · reload. Test ids from
 *  `testId`. A PHONE'S IS A LIST of the parcel alone: its courier's picture, its AWB, its status over whether it is valid,
 *  its reload. */
export function ScanTable({
  rows,
  validOf,
  onReload,
  onRemove,
  testId,
}: {
  rows: ScanRow[];
  validOf: (row: ScanRow) => ScanValid;
  onReload: (code: string) => void;
  /** Takes a row off the list — a list still being gathered, on a desktop. */
  onRemove?: (code: string) => void;
  testId: string;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const { couriers } = useShippingCatalogue();

  if (rows.length === 0) {
    return <EmptyHint size="sm" icon={ScanLine} title={t("warehouseOrders.scan.tabEmpty")} testId={`${testId}-tab-empty`} />;
  }

  if (phone) {
    return (
      <Stack gap="0" borderWidth="1px" rounded="l2" data-testid={`${testId}-table`}>
        {rows.map((row) => {
          const order = orderOfRow(row);
          const valid = validOf(row);
          const look = VALID_LOOK[valid];
          const unknown = row.asking && row.orders.length === 0 && row.cancelled.length === 0;

          return (
            <Flex
              key={row.code}
              align="center"
              gap="2.5"
              ps="3"
              pe="1"
              py="2"
              borderBottomWidth="1px"
              _last={{ borderBottomWidth: "0" }}
              data-testid={`${testId}-row-${row.code}`}
              data-valid={row.asking ? "asking" : valid}
            >
              <CourierPicture size="9" courier={couriers.find((one) => one.id === order?.shipmentChannelId)} />
              <Box flex="1" minW="0">
                <Text fontFamily="mono" fontSize="sm" wordBreak="break-all">
                  {order?.receiptCode || row.code}
                </Text>
                {/* Several orders on one label: which they are, for the crew to ask about. */}
                {row.orders.length > 1 && (
                  <Text fontSize="xs" color="fg.muted">
                    {row.orders.map((item) => `#${item.id}`).join(", ")}
                  </Text>
                )}
              </Box>
              <Stack gap="1" align="end" flexShrink={0}>
                {unknown ? <Skeleton h="5" w="20" /> : order && <WarehouseStatusBadge status={order.status} />}
                {row.asking ? (
                  <Spinner size="sm" colorPalette="brand" color="colorPalette.solid" data-testid={`${testId}-asking-${row.code}`} />
                ) : (
                  <Badge colorPalette={look.palette} variant="subtle" data-testid={`${testId}-valid-${row.code}`}>
                    {t(look.key)}
                  </Badge>
                )}
              </Stack>
              <ReloadButton asking={row.asking} testId={`${testId}-reload-${row.code}`} onClick={() => onReload(row.code)} />
            </Flex>
          );
        })}
      </Stack>
    );
  }

  return (
    <Table.ScrollArea>
      <Table.Root size="sm" data-testid={`${testId}-table`}>
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeader>{t("warehouseOrders.col.id")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("warehouseOrders.col.awb")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("warehouseOrders.scan.colOrderId")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("picking.table.status")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("warehouseOrders.scan.colValid")}</Table.ColumnHeader>
            <Table.ColumnHeader w="1" />
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {rows.map((row) => {
            const order = orderOfRow(row);
            const valid = validOf(row);
            const look = VALID_LOOK[valid];
            // Asked with nothing known of it yet; asked again, a row keeps what it showed beside its spinner.
            const unknown = row.asking && row.orders.length === 0 && row.cancelled.length === 0;

            return (
              <Table.Row key={row.code} data-testid={`${testId}-row-${row.code}`} data-valid={row.asking ? "asking" : valid}>
                <Table.Cell whiteSpace="nowrap" fontVariantNumeric="tabular-nums" fontWeight="bold">
                  {unknown ? <Skeleton h="4" w="16" /> : order ? `#${order.id}` : row.orders.length > 1 ? row.orders.map((item) => `#${item.id}`).join(", ") : "—"}
                </Table.Cell>
                <Table.Cell>
                  <Stack gap="0.5" align="start">
                    {order && order.shipmentChannelId > 0n && <OrderCourierBadge channelId={order.shipmentChannelId} />}
                    <Text fontFamily="mono" fontSize="sm" lineClamp={1}>
                      {order?.receiptCode || row.code}
                    </Text>
                  </Stack>
                </Table.Cell>
                <Table.Cell>
                  {unknown ? (
                    <Skeleton h="4" w="28" />
                  ) : (
                    <Text fontSize="sm" lineClamp={1}>
                      {order?.orderExternalRefId || "—"}
                    </Text>
                  )}
                </Table.Cell>
                <Table.Cell>
                  {unknown ? <Skeleton h="5" w="20" /> : order ? <WarehouseStatusBadge status={order.status} /> : "—"}
                </Table.Cell>
                <Table.Cell>
                  {row.asking ? (
                    <Spinner size="sm" colorPalette="brand" color="colorPalette.solid" data-testid={`${testId}-asking-${row.code}`} />
                  ) : (
                    <Badge colorPalette={look.palette} variant="subtle" data-testid={`${testId}-valid-${row.code}`}>
                      {t(look.key)}
                    </Badge>
                  )}
                </Table.Cell>
                <Table.Cell whiteSpace="nowrap" textAlign="end">
                  <ReloadButton asking={row.asking} testId={`${testId}-reload-${row.code}`} onClick={() => onReload(row.code)} />
                  {onRemove && (
                    <IconButton
                      size="xs"
                      variant="ghost"
                      aria-label={t("warehouseOrders.scan.remove")}
                      title={t("warehouseOrders.scan.remove")}
                      data-testid={`${testId}-remove-${row.code}`}
                      onClick={() => onRemove(row.code)}
                    >
                      <Icon as={X} boxSize="4" />
                    </IconButton>
                  )}
                </Table.Cell>
              </Table.Row>
            );
          })}
        </Table.Body>
      </Table.Root>
    </Table.ScrollArea>
  );
}
