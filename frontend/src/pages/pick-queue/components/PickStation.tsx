import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQueries } from "@tanstack/react-query";
import { Alert, Badge, Box, Button, CloseButton, Dialog, Field, Flex, Icon, Portal, Spinner, Stack, Table, Text, chakra } from "@chakra-ui/react";
import { ArrowRight, Check, CircleCheck, PackageCheck, PackageX, SearchX, StickyNote, X, Zap } from "lucide-react";

import { rpcError } from "../../../api/clients";
import { RowMenu, RowMenuButton, RowMenuDots } from "../../../components/chrome/RowMenu";
import type { RowMenuItem } from "../../../components/chrome/RowMenu";
import { useAuth } from "../../../features/auth/AuthContext";
import { OrderCourierBadge } from "../../../features/orders/OrderCourierBadge";
import { useOrderStatusChange } from "../../../features/orders/queries";
import { tagsOfOrder } from "../../../features/orders/tags/orderTags";
import { orderNotes, timelineFromKey } from "../../../features/orders/timelineLogs";
import { groupByOrder } from "../../../features/picking/bulkPick";
import type { OrderPickLine } from "../../../features/picking/bulkPick";
import { lookupLabel } from "../../../features/picking/labelLookup";
import { pickOrderQuery } from "../../../features/picking/queries";
import { RackLine } from "../../../features/picking/RackLine";
import { ScanHint } from "../../../features/picking/ScanHint";
import { ScanInput } from "../../../features/picking/ScanInput";
import type { ScanCodes } from "../../../features/picking/scanCodes";
import { usePickCounts } from "../../../features/picking/usePickCounts";
import type { PickPair } from "../../../features/picking/usePickCounts";
import { useScannerEvents } from "../../../features/picking/useScannerEvents";
import { WarehouseStatusBadge } from "../../../features/picking/WarehouseStatusBadge";
import { RestockTagChips } from "../../../features/restock/RestockTagChips";
import { useShippingCatalogue } from "../../../features/shipping/catalogue";
import { useShopsByIds } from "../../../features/shops/queries";
import { Marketplace } from "../../../gen/warehouse/marketplace/v1/marketplace_pb";
import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { useIsMobile } from "../../../layouts/shell";
import { beep } from "../../../lib/beep";
import { formatUnixDateTimeShort, formatUnixTime } from "../../../lib/datetime";
import { usePickSession } from "../pickSession";
import type { StationPick } from "../pickSession";
import { ForceConfirm } from "./ForceConfirm";

// PINDAI UNTUK KEMAS — THE PICK STATION, A TABLE OF ORDERS (backlog #182: the-pick-station-design-is-accepted, the-pick-
// station-prototype-is-accepted; *Kemas Pesanan* until both-scans-listen-with-a-pulse-under-the-manual-field; owner: *"bulk"*
// → *"Resi dulu, lalu barang semua"*, the-pick-station-packs-a-table-of-orders). The warehouse list's header opens it for a
// writer (a monitoring team keeps Scan Label); a row's status popup opens it with that order already on the table (*Kemas
// dengan scan*, a-row-status-popup-offers-picked-two-ways).
//
//   Input manual  [ resi atau kode barang… ]   ← on top (owner: *"input manual masih ada di atas"*)
//                 (((▣)))                      ← the scanner, heard WITHOUT the field (useScannerEvents)
//
//   a code ─▶ a product of an order on the table?   ─yes▶ the FIRST order still short of it gets one (usePickCounts) —
//      │                                                  *Kaos Polos Hitam M → SP-2409-8841*: which box it goes into
//      └ no ─▶ lookupLabel (the same server lookup as Scan Label)
//               ├ one live order, Dikemas          → ON THE TABLE, after the ones already there (once — again is a beep)
//               ├ one live order, any other step   → shown with its status and *Buka*
//               ├ several                          → listed, none put on (two-orders-on-one-label-are-shown-not-chosen)
//               └ none / only cancelled            → the wrong sound and a sentence
//
//   ONE TABLE — *Produk · Jml · Rak · Dipindai*, each order a group: its ref, shop · customer, courier, status, how many
//   scanned of how many, its tags and notes, its ⋯ (Buka, Paksa Selesai Dikemas, Lepas dari Meja); then its products.
//   An order whose every product is exact → ONE OrderStatusChange to packed, BY ITSELF — the green line, count +1, the
//   order off the table and on top of *Baru saja selesai dikemas*. A refused move stays on the table with its reason and
//   *Tandai Selesai Dikemas* to try again.
//
// The session's count and list are this browser TAB's (pickSession.ts).

/** The order's name on the crew's screens: its marketplace ref, or `#id` when it has none. */
export function refOf(order: { id: bigint; orderExternalRefId?: string }): string {
  return order.orderExternalRefId ? order.orderExternalRefId : `#${order.id}`;
}

function nowUnix(): bigint {
  return BigInt(Math.floor(Date.now() / 1000));
}

/** The station's opening: `order` when a row's *Kemas dengan scan* opened it with that order on the table. */
export interface StationOpening {
  token: number;
  order: Order | null;
}

/** What the last LABEL answered, when it put nothing on the table. */
type Answer =
  | { at: "ready" }
  | { at: "searching"; code: string }
  | { at: "none"; code: string }
  | { at: "cancelled"; code: string; orders: Order[] }
  | { at: "several"; code: string; orders: Order[] }
  | { at: "elsewhere"; code: string; order: Order }
  | { at: "failed"; code: string; error: string };

interface Done {
  ref: string;
  units: number;
  forced: boolean;
}

/** One order on the table, as its pick read answered it. */
interface TableOrder {
  /** The order as the label found it — its name and shop before its read lands. */
  row: Order;
  /** The pick read's order — null while it is on its way. */
  order: Order | null;
  /** Its products, each once with the racks its take drew from (groupByOrder). */
  lines: OrderPickLine[];
  /** Still Dikemas — only then are its products counted. */
  packable: boolean;
  error?: string;
}

/** The station's dialog — full screen on a phone. Closed while `opened` is null. */
export function PickStation({
  warehouseId,
  opened,
  onClose,
}: {
  warehouseId: bigint;
  opened: StationOpening | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const { session, add } = usePickSession(warehouseId);

  return (
    <Dialog.Root
      open={opened !== null}
      onOpenChange={(e) => !e.open && onClose()}
      size={isMobile ? "full" : "xl"}
      placement={isMobile ? undefined : "center"}
      scrollBehavior="inside"
      lazyMount
      unmountOnExit
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid="pick-station" maxW={isMobile ? undefined : "4xl"}>
            <Dialog.Header borderBottomWidth="1px" borderColor="border.muted" pb="card">
              <Flex align="center" gap="card" flex="1" me="8">
                <Dialog.Title>{t("warehouseOrders.pickStation.title")}</Dialog.Title>
                <Box flex="1" />
                <Badge colorPalette="success" variant="subtle" size="lg" rounded="full" data-testid="pick-station-count" data-count={session.length}>
                  <Icon as={Check} boxSize="4" />
                  {t("warehouseOrders.pickStation.count", { count: session.length })}
                </Badge>
              </Flex>
            </Dialog.Header>
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>

            {opened && (
              <StationBody
                key={opened.token}
                warehouseId={warehouseId}
                preload={opened.order}
                session={session}
                onPacked={add}
                onClose={onClose}
              />
            )}
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

/** An order's products, each once, with the racks its take drew from — the pick page's own grouping (groupByOrder). */
function pickLinesOf(order: Order, locations: Parameters<typeof groupByOrder>[0]["locations"]): OrderPickLine[] {
  const take = order.transactionId;

  return groupByOrder({
    orders: [
      {
        id: order.id,
        transactionId: take,
        shopName: "",
        marketplace: Marketplace.UNSPECIFIED,
        orderExternalRefId: order.orderExternalRefId,
        shipmentChannelId: order.shipmentChannelId,
        receiptCode: order.receiptCode,
        reprintLabel: order.reprintLabel,
        status: order.status,
        lines: order.items.map((item) => ({
          productId: item.productId,
          name: item.name,
          productCode: item.productCode,
          quantity: item.quantity,
        })),
      },
    ],
    locations: locations.map((loc) => ({ ...loc, transactionId: take })),
  })[0]!.lines;
}

function StationBody({
  warehouseId,
  preload,
  session,
  onPacked,
  onClose,
}: {
  warehouseId: bigint;
  preload: Order | null;
  session: StationPick[];
  onPacked: (pick: StationPick) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { identity } = useAuth();
  const move = useOrderStatusChange();
  // THE TABLE — the orders put on it, in the order their labels were scanned (a scan fills the first still short).
  const [rows, setRows] = useState<Order[]>(preload ? [preload] : []);
  const [answer, setAnswer] = useState<Answer>({ at: "ready" });
  const [done, setDone] = useState<Done | null>(null);
  // The last product scan: which order it went into — the box the crew puts it in.
  const [placed, setPlaced] = useState<PickPair | null>(null);
  // What the last scan was — a product's problem is said only while a product was the last thing scanned.
  const [lastScan, setLastScan] = useState<"label" | "item">("label");
  const [problems, setProblems] = useState<ReadonlyMap<string, string>>(new Map());
  const [forcing, setForcing] = useState<Order | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // The newest label wins: an answer to an earlier one that lands late is dropped (as Scan Label).
  const latest = useRef(0);
  // The orders whose move is on its way — a move is sent once.
  const moving = useRef(new Set<string>());

  // EACH ORDER'S PICK READ — cached on its own, so a label scanned onto the table reads that order alone.
  const reads = useQueries({ queries: rows.map((row) => pickOrderQuery({ warehouseId, orderId: row.id })) });
  const answers = reads.map((read) => read.data);
  const failures = reads.map((read) => (read.isError ? rpcError(read.error) : undefined));

  const table: TableOrder[] = useMemo(
    () =>
      rows.map((row, i) => {
        const order = answers[i]?.order ?? null;
        if (!order) return { row, order: null, lines: [], packable: false, error: failures[i] };

        return {
          row,
          order,
          lines: pickLinesOf(order, answers[i]?.locations ?? []),
          packable: order.status === OrderStatus.PROCESSED,
        };
      }),
    // `reads` is a new array each render; its answers are what change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, ...answers, ...failures],
  );

  // ONE COUNT FOR THE TABLE — each order × product to its need, a scan to the first order still short.
  const pairs: PickPair[] = useMemo(
    () =>
      table.flatMap((entry) =>
        entry.packable
          ? entry.lines.map((line) => ({
              orderId: entry.row.id,
              productId: line.productId,
              productCode: line.productCode,
              name: line.name,
              need: line.quantity,
            }))
          : [],
      ),
    [table],
  );
  const codes: ScanCodes = useMemo(() => {
    const all = new Map<bigint, readonly string[]>();
    for (const answer of answers) answer?.codes.forEach((list, productId) => all.set(productId, list));
    return all;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, answers);
  const counts = usePickCounts(pairs, codes);

  // THE FIELD TAKES THE FOCUS when the station opens and after a move — a row's popup closing behind it (*Kemas dengan
  // scan*) or a confirm closing over it hands focus back to the button that opened it, and the dialog's trap then picks
  // its first button; the field takes it once that has settled. The scanner is heard without it either way.
  useEffect(() => {
    const focus = () => {
      const field = box.current?.querySelector<HTMLInputElement>('[data-testid="pick-station-label"]');
      if (field && document.activeElement !== field && !box.current?.contains(document.activeElement)) field.focus();
    };
    const timers = [0, 250, 600].map((ms) => window.setTimeout(focus, ms));

    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [done]);

  // EVERY PRODUCT EXACT → THE MOVE, BY ITSELF — once per order; a refused one waits for its Tandai Selesai Dikemas.
  useEffect(() => {
    for (const entry of table) {
      const id = entry.row.id.toString();
      if (entry.packable && counts.orderDone(entry.row.id) && !moving.current.has(id) && !problems.has(id)) {
        void pack(entry, false);
      }
    }
  });

  // THE SCANNER IS HEARD WITHOUT THE FIELD (both-scans-listen-with-a-pulse-under-the-manual-field) — labels and products
  // alike, whatever is focused.
  useScannerEvents((code) => void scan(code), true);

  // BUKA — the order's pick page (where a missing good goes back to pending); the station closes.
  function open(orderId: bigint) {
    onClose();
    navigate(`/warehouse-orders/${orderId}`);
  }

  function takeOff(orderId: bigint) {
    setRows((prev) => prev.filter((row) => row.id !== orderId));
    counts.forget(orderId);
    setProblems((prev) => {
      const next = new Map(prev);
      next.delete(orderId.toString());
      return next;
    });
    setPlaced((prev) => (prev?.orderId === orderId ? null : prev));
  }

  async function scan(code: string) {
    // A PRODUCT OF AN ORDER ON THE TABLE — counted to the first order still short of it, and said which.
    if (counts.names(code)) {
      setLastScan("item");
      setDone(null);
      setPlaced(counts.scan(code) ?? null);
      return;
    }

    // A LABEL — looked up on the server.
    const ask = ++latest.current;
    setLastScan("label");
    setDone(null);
    setPlaced(null);
    setAnswer({ at: "searching", code });

    try {
      const found = await lookupLabel(warehouseId, code);
      if (ask !== latest.current) return;

      if (found.live.length === 1) {
        const order = found.live[0]!;
        if (order.status === OrderStatus.PROCESSED) {
          beep("fulfilled");
          setAnswer({ at: "ready" });
          // Once on the table — its label again (or its other barcode) is the same order.
          setRows((prev) => (prev.some((row) => row.id === order.id) ? prev : [...prev, order]));
          return;
        }

        beep("wrong");
        setAnswer({ at: "elsewhere", code, order });
        return;
      }

      beep("wrong");
      if (found.live.length > 1) setAnswer({ at: "several", code, orders: found.live });
      else if (found.cancelled.length > 0) setAnswer({ at: "cancelled", code, orders: found.cancelled });
      else setAnswer({ at: "none", code });
    } catch (err) {
      if (ask !== latest.current) return;

      beep("wrong");
      setAnswer({ at: "failed", code, error: rpcError(err) });
    }
  }

  async function pack(entry: TableOrder, forced: boolean) {
    const id = entry.row.id.toString();
    if (moving.current.has(id)) return;
    moving.current.add(id);
    setProblems((prev) => {
      const next = new Map(prev);
      next.delete(id);
      return next;
    });

    try {
      const [result] = await move.mutateAsync({ teamId: warehouseId, orderIds: [entry.row.id], to: OrderStatus.PACKED, forced });

      if (!result?.moved) {
        beep("wrong");
        setProblems((prev) => new Map(prev).set(id, t("warehouseOrders.pickStation.refused", { reason: result?.refusedReason ?? "" })));
        return;
      }

      const ref = refOf(entry.row);
      onPacked({
        id: entry.row.id,
        ref,
        shopId: entry.row.shopId,
        channelId: entry.row.shipmentChannelId,
        atUnix: nowUnix(),
        forced,
      });
      setDone({ ref, units: entry.lines.reduce((n, line) => n + line.quantity, 0), forced });
      takeOff(entry.row.id);
    } catch (err) {
      beep("wrong");
      setProblems((prev) => new Map(prev).set(id, `${t("warehouseOrders.pickStation.moveFailed")} ${rpcError(err)}`));
    } finally {
      moving.current.delete(id);
    }
  }

  const doneLine = done && (
    <Alert.Root status={done.forced ? "warning" : "success"} variant="solid" data-testid="pick-station-done" data-forced={done.forced ? "true" : undefined}>
      <Alert.Indicator>
        <Icon as={CircleCheck} boxSize="5" />
      </Alert.Indicator>
      <Alert.Title fontWeight="bold">
        {done.forced
          ? t("warehouseOrders.pickStation.doneForced", { ref: done.ref })
          : t("warehouseOrders.pickStation.done", { ref: done.ref, units: done.units })}
      </Alert.Title>
    </Alert.Root>
  );

  const placedRow = placed ? table.find((entry) => entry.row.id === placed.orderId)?.row : undefined;

  return (
    <>
      <Dialog.Body ref={box}>
        <Stack gap="section" pt="card">
          {doneLine}

          {/* INPUT MANUAL, ON TOP (owner: *"input manual masih ada di atas"*) — a label or a product the scanner cannot read. */}
          <Stack gap="2">
            <Field.Root>
              <Field.Label>{t("warehouseOrders.scan.manual")}</Field.Label>
              <ScanInput
                onScan={(code) => void scan(code)}
                testId="pick-station-label"
                label={t("warehouseOrders.scan.manual")}
                placeholder={t("warehouseOrders.pickStation.manualPlaceholder")}
              />
            </Field.Root>
            <Text fontSize="sm" color="fg.muted">
              {t("warehouseOrders.pickStation.labelHelp")}
            </Text>
          </Stack>

          {/* THE SCANNER LISTENING — big enough to see from the shelf, its words under it (owner: *"jangan alert kecil"*). */}
          <ScanHint size="stage" text={t("warehouseOrders.pickStation.scanHint")} testId="pick-station-scan-hint" />

          {lastScan === "label" && answer.at !== "ready" && (
            <StationResult answer={answer} onTable={rows.length > 0} onOpen={(order) => open(order.id)} />
          )}

          {/* WHERE THE LAST PRODUCT GOES — the order it was counted to, or why it was not. */}
          {lastScan === "item" && placed && placedRow && (
            <Flex align="center" gap="2" color="info.fg" fontWeight="bold" data-testid="pick-station-placed" data-order-id={placed.orderId.toString()}>
              <Icon as={ArrowRight} boxSize="4" />
              <Text>{t("warehouseOrders.pickStation.placed", { name: placed.name, ref: refOf(placedRow) })}</Text>
            </Flex>
          )}
          {lastScan === "item" && counts.problem && (
            <Text color="error.fg" fontSize="sm" fontWeight="bold" data-testid="pick-scan-problem">
              {counts.problem}
            </Text>
          )}

          {table.length > 0 && (
            <StationTable
              table={table}
              counts={counts}
              placed={placed}
              problems={problems}
              moving={move.isPending}
              onOpen={open}
              onForce={(row) => setForcing(row)}
              onTakeOff={takeOff}
              onRetry={(entry) => void pack(entry, false)}
            />
          )}

          <RecentList session={session} onOpen={open} />
        </Stack>
      </Dialog.Body>

      <ForceConfirm
        open={forcing !== null}
        orderRef={forcing ? refOf(forcing) : ""}
        who={identity?.username ?? "—"}
        onClose={() => setForcing(null)}
        onConfirm={async () => {
          const entry = table.find((item) => item.row.id === forcing?.id);
          setForcing(null);
          if (entry) await pack(entry, true);
        }}
      />
    </>
  );
}

/** What a label that put nothing on the table answered — searching, nothing, cancelled only, several, another step, an error. */
function StationResult({ answer, onTable, onOpen }: { answer: Exclude<Answer, { at: "ready" }>; onTable: boolean; onOpen: (order: Order) => void }) {
  const { t } = useTranslation();
  const listed = answer.at === "several" ? answer.orders : answer.at === "elsewhere" ? [answer.order] : [];
  const shops = useShopsByIds({ shopIds: listed.map((order) => order.shopId) }).data;
  const shopOf = (order: Order) => shops?.get(order.shopId.toString())?.name ?? "—";

  return (
    <Box data-testid="pick-station-result" data-state={answer.at}>
      {answer.at === "searching" && (
        <Flex align="center" gap="2" color="fg.muted">
          <Spinner size="sm" />
          <Text fontSize="sm">{t("warehouseOrders.scanLabel.searching", { code: answer.code })}</Text>
        </Flex>
      )}

      {/* With orders on the table, a code that is no label may be a product none of them wants — say both. */}
      {answer.at === "none" && (
        <Flex align="flex-start" gap="3">
          <Icon as={SearchX} boxSize="5" color="error.fg" flexShrink={0} />
          <Text fontWeight="bold" color="error.fg">
            {onTable
              ? t("warehouseOrders.pickStation.unknown", { code: answer.code })
              : t("warehouseOrders.scanLabel.none", { code: answer.code })}
          </Text>
        </Flex>
      )}

      {answer.at === "cancelled" && (
        <Flex align="flex-start" gap="3">
          <Icon as={PackageX} boxSize="5" color="error.fg" flexShrink={0} />
          <Text fontWeight="bold" color="error.fg">
            {t("warehouseOrders.scanLabel.cancelledOnly", {
              code: answer.code,
              orders: answer.orders.map((order) => `#${order.id}`).join(", "),
            })}
          </Text>
        </Flex>
      )}

      {answer.at === "failed" && (
        <Text color="error.fg" fontSize="sm">
          {t("warehouseOrders.scanLabel.failed")} {answer.error}
        </Text>
      )}

      {answer.at === "several" && (
        <Stack gap="card">
          <Alert.Root status="warning" size="sm" data-testid="pick-station-several">
            <Alert.Indicator />
            <Alert.Title>{t("warehouseOrders.scanLabel.several", { code: answer.code })}</Alert.Title>
          </Alert.Root>
          {answer.orders.map((order) => (
            <Flex
              key={order.id.toString()}
              align="center"
              gap="3"
              borderWidth="1px"
              borderColor="border.muted"
              rounded="md"
              px="3"
              py="2"
              data-testid={`pick-station-match-${order.id}`}
            >
              <Stack gap="0.5" flex="1" minW="0">
                <Flex align="center" gap="2" wrap="wrap">
                  <Text fontWeight="bold">{refOf(order)}</Text>
                  <WarehouseStatusBadge status={order.status} />
                </Flex>
                <Text fontSize="sm" color="fg.muted" lineClamp={1}>
                  {[
                    shopOf(order),
                    formatUnixDateTimeShort(order.createdAtUnix),
                    t("warehouseOrders.scanLabel.units", { count: Number(order.itemQuantity) }),
                  ].join(" · ")}
                </Text>
              </Stack>
              <Button size="xs" variant="outline" data-testid={`pick-station-match-open-${order.id}`} onClick={() => onOpen(order)}>
                {t("warehouseOrders.scanLabel.open")}
                <Icon as={ArrowRight} boxSize="4" />
              </Button>
            </Flex>
          ))}
        </Stack>
      )}

      {answer.at === "elsewhere" && (
        <Flex
          align="center"
          gap="3"
          borderWidth="1px"
          borderColor="border.muted"
          rounded="md"
          px="3"
          py="2"
          data-testid="pick-station-elsewhere"
          data-status={answer.order.status}
        >
          <Stack gap="1" flex="1" minW="0">
            <Flex align="center" gap="2" wrap="wrap">
              <Text fontWeight="bold">{refOf(answer.order)}</Text>
              <Text fontSize="sm" color="fg.muted">
                {shopOf(answer.order)}
              </Text>
              <WarehouseStatusBadge status={answer.order.status} />
            </Flex>
            <Text fontSize="sm" color="fg.muted">
              {t("warehouseOrders.pickStation.notConfirmed")}
            </Text>
          </Stack>
          <Button size="xs" variant="outline" data-testid="pick-station-elsewhere-open" onClick={() => onOpen(answer.order)}>
            {t("warehouseOrders.scanLabel.open")}
            <Icon as={ArrowRight} boxSize="4" />
          </Button>
        </Flex>
      )}
    </Box>
  );
}

type Counts = ReturnType<typeof usePickCounts>;

/**
 * THE TABLE — ONE table *Produk · Jml · Rak · Dipindai* (the-pick-station-prototype-is-accepted, point 1), each order on it a
 * group: its line (ref, shop · customer, courier, status, scanned of all, tags, its ⋯), its notes, then its products. A
 * phone stacks each order as a block. The product the last scan counted is lit in the info tone.
 */
function StationTable({
  table,
  counts,
  placed,
  problems,
  moving,
  onOpen,
  onForce,
  onTakeOff,
  onRetry,
}: {
  table: TableOrder[];
  counts: Counts;
  placed: PickPair | null;
  problems: ReadonlyMap<string, string>;
  moving: boolean;
  onOpen: (orderId: bigint) => void;
  onForce: (row: Order) => void;
  onTakeOff: (orderId: bigint) => void;
  onRetry: (entry: TableOrder) => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const shops = useShopsByIds({ shopIds: table.map((entry) => entry.row.shopId) }).data;

  const itemsOf = (entry: TableOrder): RowMenuItem[] => [
    {
      id: "open",
      label: t("warehouseOrders.scanLabel.open"),
      icon: ArrowRight,
      testId: `pick-station-order-open-${entry.row.id}`,
      onSelect: () => onOpen(entry.row.id),
    },
    {
      id: "force",
      label: t("warehouseOrders.pickStation.force"),
      icon: Zap,
      testId: `pick-station-force-${entry.row.id}`,
      disabled: !entry.packable || moving,
      onSelect: () => onForce(entry.row),
    },
    {
      id: "off",
      label: t("warehouseOrders.pickStation.takeOff"),
      icon: X,
      testId: `pick-station-take-off-${entry.row.id}`,
      onSelect: () => onTakeOff(entry.row.id),
    },
  ];

  /** The order's own line — what it is, how far, and what may be done to it. */
  const head = (entry: TableOrder) => {
    const id = entry.row.id;
    const need = entry.lines.reduce((n, line) => n + line.quantity, 0);
    const have = counts.orderHave(id);
    const problem = problems.get(id.toString());
    const tags = entry.order ? tagsOfOrder(entry.order) : [];

    return (
      <Stack gap="1.5" minW="0" flex="1">
        <Flex align="center" gap="2" wrap="wrap">
          <Text fontWeight="bold" data-testid={`pick-station-order-ref-${id}`}>
            {refOf(entry.row)}
          </Text>
          <Text fontSize="sm" color="fg.muted" flex="1" minW="0" lineClamp={1} data-testid={`pick-station-order-who-${id}`}>
            {[shops?.get(entry.row.shopId.toString())?.name ?? "—", entry.order?.customerName || "—"].join(" · ")}
          </Text>
          <OrderCourierBadge channelId={entry.row.shipmentChannelId} />
          <WarehouseStatusBadge status={(entry.order ?? entry.row).status} />
          {entry.order && entry.packable && (
            <Badge
              colorPalette={need > 0 && have === need ? "success" : "gray"}
              variant="subtle"
              data-testid={`pick-station-progress-${id}`}
            >
              {have} / {need}
            </Badge>
          )}
        </Flex>
        {tags.length > 0 && <RestockTagChips tags={tags} max={6} wrap testId={`pick-station-order-tags-${id}`} />}
        {!entry.order && (
          <Flex align="center" gap="2" color="fg.muted">
            <Spinner size="xs" />
            <Text fontSize="sm">{entry.error ?? t("warehouseOrders.scanLabel.searching", { code: refOf(entry.row) })}</Text>
          </Flex>
        )}
        {entry.order && !entry.packable && (
          <Text fontSize="sm" color="fg.muted">
            {t("warehouseOrders.pickStation.notConfirmed")}
          </Text>
        )}
        {problem && (
          <Flex align="center" gap="2" wrap="wrap">
            <Text color="error.fg" fontSize="sm" fontWeight="bold" data-testid={`pick-station-problem-${id}`}>
              {problem}
            </Text>
            {counts.orderDone(id) && (
              <Button size="xs" colorPalette="brand" loading={moving} data-testid={`pick-station-set-${id}`} onClick={() => onRetry(entry)}>
                <Icon as={PackageCheck} boxSize="4" />
                {t("picking.scan.setPacked")}
              </Button>
            )}
          </Flex>
        )}
        {entry.order && <Notes order={entry.order} testId={`pick-station-order-note-${id}`} />}
      </Stack>
    );
  };

  const isPlaced = (orderId: bigint, productId: bigint) => placed?.orderId === orderId && placed.productId === productId;
  const scanned = (entry: TableOrder, line: OrderPickLine) => {
    const have = counts.have(entry.row.id, line.productId);

    return { have, exact: have === line.quantity };
  };
  const lineData = (entry: TableOrder, line: OrderPickLine, exact: boolean) => ({
    "data-testid": `pick-station-line-${entry.row.id}-${line.productId}`,
    "data-code": line.productCode,
    "data-quantity": line.quantity,
    "data-exact": exact ? "true" : undefined,
    "data-placed": isPlaced(entry.row.id, line.productId) ? "true" : undefined,
  });
  const lineBg = (entry: TableOrder, line: OrderPickLine, exact: boolean) =>
    isPlaced(entry.row.id, line.productId) ? "info.subtle" : exact ? "success.subtle" : undefined;
  const scannedBadge = (have: number, line: OrderPickLine, exact: boolean) => (
    <Badge colorPalette={exact ? "success" : "gray"} variant="subtle" size="lg">
      {have} / {line.quantity}
    </Badge>
  );
  const racks = (entry: TableOrder, line: OrderPickLine) => (
    <RackLine racks={line.racks} unrecorded={line.unrecorded} testId={`pick-station-racks-${entry.row.id}-${line.productId}`} />
  );

  return (
    <Stack gap="2" data-testid="pick-station-table">
      <Text fontSize="sm" fontWeight="bold" color="fg.label">
        {t("warehouseOrders.pickStation.table", { count: table.length })}
      </Text>

      {isMobile ? (
        <Stack gap="card">
          {table.map((entry) => (
            <Stack
              key={entry.row.id.toString()}
              gap="2"
              borderWidth="1px"
              borderColor="border.muted"
              rounded="l2"
              p="3"
              data-testid={`pick-station-order-${entry.row.id}`}
              data-order-id={entry.row.id.toString()}
            >
              <Flex align="flex-start" gap="2">
                {head(entry)}
                <RowMenuButton
                  title={refOf(entry.row)}
                  items={itemsOf(entry)}
                  label={t("warehouseOrders.row.actions")}
                  testId={`pick-station-actions-${entry.row.id}`}
                  menuTestId={`pick-station-menu-${entry.row.id}`}
                />
              </Flex>
              {entry.packable &&
                entry.lines.map((line) => {
                  const { have, exact } = scanned(entry, line);

                  return (
                    <Flex key={line.productId.toString()} align="flex-start" gap="2" px="2" py="2" borderRadius="l2" bg={lineBg(entry, line, exact)} {...lineData(entry, line, exact)}>
                      <Stack gap="1" flex="1" minW="0">
                        <Text fontSize="sm">
                          {line.name}{" "}
                          <chakra.span fontSize="xs" color="fg.muted" fontFamily="mono">
                            {line.productCode} · ×{line.quantity}
                          </chakra.span>
                        </Text>
                        {racks(entry, line)}
                      </Stack>
                      {scannedBadge(have, line, exact)}
                    </Flex>
                  );
                })}
            </Stack>
          ))}
        </Stack>
      ) : (
        <Table.Root size="sm" data-testid="pick-station-lines">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>{t("picking.table.product")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("picking.table.qty")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("picking.table.shelf")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("picking.table.scanned")}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          {table.map((entry) => (
            <Table.Body key={entry.row.id.toString()} data-testid={`pick-station-order-${entry.row.id}`} data-order-id={entry.row.id.toString()}>
              <RowMenu title={refOf(entry.row)} items={itemsOf(entry)} testId={`pick-station-menu-${entry.row.id}`}>
                <Table.Row bg="bg.muted">
                  <Table.Cell colSpan={4}>
                    <Flex align="flex-start" gap="2">
                      {head(entry)}
                      <RowMenuDots label={t("warehouseOrders.row.actions")} testId={`pick-station-actions-${entry.row.id}`} />
                    </Flex>
                  </Table.Cell>
                </Table.Row>
              </RowMenu>
              {entry.packable &&
                entry.lines.map((line) => {
                  const { have, exact } = scanned(entry, line);

                  return (
                    <Table.Row key={line.productId.toString()} bg={lineBg(entry, line, exact)} {...lineData(entry, line, exact)}>
                      <Table.Cell>
                        <Text fontSize="sm">{line.name}</Text>
                        <Text fontSize="xs" color="fg.muted" fontFamily="mono">
                          {line.productCode}
                        </Text>
                      </Table.Cell>
                      <Table.Cell textAlign="end">{line.quantity}</Table.Cell>
                      <Table.Cell>{racks(entry, line)}</Table.Cell>
                      <Table.Cell textAlign="end">{scannedBadge(have, line, exact)}</Table.Cell>
                    </Table.Row>
                  );
                })}
            </Table.Body>
          ))}
        </Table.Root>
      )}
    </Stack>
  );
}

/** An order's notes, from either side — what the packer must read before closing the box. */
function Notes({ order, testId }: { order: Order; testId: string }) {
  const { t } = useTranslation();
  const notes = orderNotes(order.timelineLogs);
  if (notes.length === 0) return null;

  return (
    <>
      {notes.map((log, i) => {
        const side = timelineFromKey(log.from);

        return (
          <Flex
            key={log.id > 0n ? log.id.toString() : `n${i}`}
            align="flex-start"
            gap="2"
            bg="warning.subtle"
            borderWidth="1px"
            borderColor="warning.muted"
            rounded="md"
            px="3"
            py="1.5"
            data-testid={testId}
          >
            <Icon as={StickyNote} boxSize="4" color="warning.fg" mt="0.5" flexShrink={0} />
            <Text fontSize="sm" whiteSpace="pre-wrap">
              {log.note}
              {side && (
                <chakra.span color="fg.muted">
                  {" — "}
                  {t(side)}
                </chakra.span>
              )}
            </Text>
          </Flex>
        );
      })}
    </>
  );
}

/** BARU SAJA SELESAI DIKEMAS — this session's orders, newest first: ref, shop · courier, the time, the forced mark, *Buka*. */
function RecentList({ session, onOpen }: { session: StationPick[]; onOpen: (id: bigint) => void }) {
  const { t } = useTranslation();
  const shops = useShopsByIds({ shopIds: session.map((pick) => pick.shopId) }).data;
  const { couriers } = useShippingCatalogue();

  return (
    <Stack gap="2" data-testid="pick-station-recent">
      <Text fontSize="sm" fontWeight="bold" color="fg.label">
        {t("warehouseOrders.pickStation.recent")}
      </Text>
      {session.length === 0 && (
        <Text fontSize="sm" color="fg.muted" data-testid="pick-station-recent-empty">
          {t("warehouseOrders.pickStation.recentEmpty")}
        </Text>
      )}
      {session.map((pick, i) => (
        <Flex
          key={pick.id.toString()}
          align="center"
          gap="2"
          wrap="wrap"
          borderWidth="1px"
          borderColor={i === 0 ? "success.emphasized" : "border.muted"}
          bg={i === 0 ? "success.subtle" : undefined}
          rounded="md"
          px="3"
          py="2"
          data-testid={`pick-station-recent-${pick.id}`}
          data-forced={pick.forced ? "true" : undefined}
        >
          <Text fontSize="sm" flex="1" minW="0" lineClamp={1}>
            <chakra.span fontWeight="bold">{pick.ref}</chakra.span>
            {" · "}
            {[shops?.get(pick.shopId.toString())?.name ?? "—", couriers.find((c) => c.id === pick.channelId)?.name ?? "—"].join(" · ")}
          </Text>
          <Flex align="center" gap="1.5" fontSize="sm" color="fg.muted">
            <Text>{formatUnixTime(pick.atUnix)}</Text>
            {pick.forced && (
              <>
                <Text>·</Text>
                <Text color="warning.fg" data-testid={`pick-station-recent-forced-${pick.id}`}>
                  {t("warehouseOrders.pickStation.forcedMark")}
                </Text>
              </>
            )}
            <Text>·</Text>
            <Button
              size="xs"
              variant="plain"
              textDecoration="underline"
              px="0"
              h="auto"
              minW="0"
              data-testid={`pick-station-recent-open-${pick.id}`}
              onClick={() => onOpen(pick.id)}
            >
              {t("warehouseOrders.scanLabel.open")}
            </Button>
          </Flex>
        </Flex>
      ))}
    </Stack>
  );
}
