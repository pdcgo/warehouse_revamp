import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Alert, Badge, Box, Button, CloseButton, Dialog, Field, Flex, Icon, Input, Portal, Spinner, Stack, Text, chakra } from "@chakra-ui/react";
import { ArrowRight, Check, CircleCheck, PackageCheck, PackageX, SearchX, StickyNote, Zap } from "lucide-react";

import { rpcError } from "../../../api/clients";
import { useAuth } from "../../../features/auth/AuthContext";
import { OrderCourierBadge } from "../../../features/orders/OrderCourierBadge";
import { useOrderStatusChange } from "../../../features/orders/queries";
import { tagsOfOrder } from "../../../features/orders/tags/orderTags";
import { orderNotes, timelineFromKey } from "../../../features/orders/timelineLogs";
import { groupByOrder } from "../../../features/picking/bulkPick";
import type { OrderPickLine } from "../../../features/picking/bulkPick";
import { ItemScan } from "../../../features/picking/ItemScan";
import { lookupLabel } from "../../../features/picking/labelLookup";
import { usePickOrder } from "../../../features/picking/queries";
import { RackLine } from "../../../features/picking/RackLine";
import { ScanInput } from "../../../features/picking/ScanInput";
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
import { WarehouseStatusBadge } from "../../../features/picking/WarehouseStatusBadge";

// KEMAS PESANAN — THE PICK STATION (backlog #182: the-pick-station-design-is-accepted, the-pick-station-prototype-is-
// accepted). The warehouse list's header opens it for a writer (a monitoring team keeps Scan Label); a row's status popup
// opens it with that order already inside (*Kemas dengan scan*, a-row-status-popup-offers-picked-two-ways).
//
//   label field (focused) ──scan──▶ lookupLabel (the same server lookup as Scan Label)
//      ├ one live order, Dikonfirmasi   → the order INSIDE: ref · shop · customer, courier, status, tags, notes; ONE table
//      │                                  *Produk · Jml · Rak · Dipindai* (the item scan with its racks slot), the item
//      │                                  field focused; the label field locked
//      │      ├ every line exact        → ONE OrderStatusChange to packed (Dikemas), BY ITSELF — the green line, count +1,
//      │      │                           the label field focused again, the order on top of *Baru saja dikemas*
//      │      ├ Tandai Dikemas          → the same move by hand (the footer; off until every line is exact)
//      │      ├ Paksa Dikemas           → one confirm naming the order and who → the move with `forced`, which the
//      │      │                           order's history keeps (*dipaksa, tanpa scan*)
//      │      └ Lewati                  → nothing moves; the label field is ready
//      ├ one live order, any other step → shown with its status and *Buka*; nothing to scan
//      ├ several                        → listed, none opened (two-orders-on-one-label-are-shown-not-chosen)
//      └ none / only cancelled          → the wrong sound and a sentence
//
// The session's count and list are this browser TAB's (pickSession.ts).

/** The order's name on the crew's screens: its marketplace ref, or `#id` when it has none. */
export function refOf(order: { id: bigint; orderExternalRefId?: string }): string {
  return order.orderExternalRefId ? order.orderExternalRefId : `#${order.id}`;
}

function nowUnix(): bigint {
  return BigInt(Math.floor(Date.now() / 1000));
}

/** The station's opening: `order` when a row's *Kemas dengan scan* opened it with that order inside. */
export interface StationOpening {
  token: number;
  order: Order | null;
}

type Step =
  | { at: "ready" }
  | { at: "searching"; code: string }
  | { at: "none"; code: string }
  | { at: "cancelled"; code: string; orders: Order[] }
  | { at: "several"; code: string; orders: Order[] }
  | { at: "elsewhere"; code: string; order: Order }
  | { at: "failed"; code: string; error: string }
  | { at: "order"; code: string; order: Order };

interface Done {
  ref: string;
  units: number;
  forced: boolean;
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
  const [step, setStep] = useState<Step>(preload ? { at: "order", code: refOf(preload), order: preload } : { at: "ready" });
  const [done, setDone] = useState<Done | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // The newest scan wins: an answer to an earlier one that lands late is dropped (as Scan Label).
  const latest = useRef(0);

  // THE LABEL FIELD IS FOCUSED AGAIN after a move — it mounts with autoFocus, but a confirm closing over it hands focus
  // back to the button that opened it (now gone), so the field takes it again once that has settled.
  useEffect(() => {
    if (!done) return;

    const focus = () => {
      const field = box.current?.querySelector<HTMLInputElement>('[data-testid="pick-station-label"]');
      if (field && document.activeElement !== field && !box.current?.contains(document.activeElement)) field.focus();
    };
    const timers = [0, 250, 600].map((ms) => window.setTimeout(focus, ms));

    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [done]);

  // BUKA — the order's pick page (where a missing good goes back to pending); the station closes.
  function open(orderId: bigint) {
    onClose();
    navigate(`/warehouse-orders/${orderId}`);
  }

  async function scan(code: string) {
    const ask = ++latest.current;
    setDone(null);
    setStep({ at: "searching", code });

    try {
      const found = await lookupLabel(warehouseId, code);
      if (ask !== latest.current) return;

      if (found.live.length === 1) {
        const order = found.live[0]!;
        if (order.status === OrderStatus.PROCESSED) {
          beep("fulfilled");
          setStep({ at: "order", code, order });
          return;
        }

        beep("wrong");
        setStep({ at: "elsewhere", code, order });
        return;
      }

      beep("wrong");
      if (found.live.length > 1) setStep({ at: "several", code, orders: found.live });
      else if (found.cancelled.length > 0) setStep({ at: "cancelled", code, orders: found.cancelled });
      else setStep({ at: "none", code });
    } catch (err) {
      if (ask !== latest.current) return;

      beep("wrong");
      setStep({ at: "failed", code, error: rpcError(err) });
    }
  }

  function packed(order: Order, units: number, forced: boolean) {
    onPacked({
      id: order.id,
      ref: refOf(order),
      shopId: order.shopId,
      channelId: order.shipmentChannelId,
      atUnix: nowUnix(),
      forced,
    });
    setDone({ ref: refOf(order), units, forced });
    setStep({ at: "ready" });
  }

  const labelField = (
    <Field.Root>
      <Field.Label>{t("warehouseOrders.pickStation.labelField")}</Field.Label>
      {step.at === "order" ? (
        // While an order is being packed the label stays on screen, read-only — Lewati (or the move) frees the field.
        <Input value={step.code} readOnly bg="bg.muted" fontFamily="mono" data-testid="pick-station-label-locked" />
      ) : (
        <ScanInput onScan={(code) => void scan(code)} testId="pick-station-label" label={t("warehouseOrders.pickStation.labelField")} />
      )}
    </Field.Root>
  );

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

  if (step.at === "order") {
    return (
      <StationOrder
        key={step.order.id.toString()}
        boxRef={box}
        row={step.order}
        warehouseId={warehouseId}
        top={labelField}
        onPacked={(order, units, forced) => packed(order, units, forced)}
        onOpen={() => open(step.order.id)}
        onSkip={() => setStep({ at: "ready" })}
      />
    );
  }

  return (
    <Dialog.Body ref={box}>
      <Stack gap="section" pt="card">
        {doneLine}
        <Stack gap="2">
          {labelField}
          <Text fontSize="sm" color="fg.muted">
            {t("warehouseOrders.pickStation.labelHelp")}
          </Text>
        </Stack>

        {step.at !== "ready" && <StationResult step={step} onOpen={(order) => open(order.id)} />}

        <RecentList session={session} onOpen={open} />
      </Stack>
    </Dialog.Body>
  );
}

/** What a label that opened no order answered — searching, nothing, cancelled only, several, another step, an error. */
function StationResult({ step, onOpen }: { step: Exclude<Step, { at: "ready" } | { at: "order" }>; onOpen: (order: Order) => void }) {
  const { t } = useTranslation();
  const listed = step.at === "several" ? step.orders : step.at === "elsewhere" ? [step.order] : [];
  const shops = useShopsByIds({ shopIds: listed.map((order) => order.shopId) }).data;
  const shopOf = (order: Order) => shops?.get(order.shopId.toString())?.name ?? "—";

  return (
    <Box data-testid="pick-station-result" data-state={step.at}>
      {step.at === "searching" && (
        <Flex align="center" gap="2" color="fg.muted">
          <Spinner size="sm" />
          <Text fontSize="sm">{t("warehouseOrders.scanLabel.searching", { code: step.code })}</Text>
        </Flex>
      )}

      {step.at === "none" && (
        <Flex align="flex-start" gap="3">
          <Icon as={SearchX} boxSize="5" color="error.fg" flexShrink={0} />
          <Text fontWeight="bold" color="error.fg">
            {t("warehouseOrders.scanLabel.none", { code: step.code })}
          </Text>
        </Flex>
      )}

      {step.at === "cancelled" && (
        <Flex align="flex-start" gap="3">
          <Icon as={PackageX} boxSize="5" color="error.fg" flexShrink={0} />
          <Text fontWeight="bold" color="error.fg">
            {t("warehouseOrders.scanLabel.cancelledOnly", {
              code: step.code,
              orders: step.orders.map((order) => `#${order.id}`).join(", "),
            })}
          </Text>
        </Flex>
      )}

      {step.at === "failed" && (
        <Text color="error.fg" fontSize="sm">
          {t("warehouseOrders.scanLabel.failed")} {step.error}
        </Text>
      )}

      {step.at === "several" && (
        <Stack gap="card">
          <Alert.Root status="warning" size="sm" data-testid="pick-station-several">
            <Alert.Indicator />
            <Alert.Title>{t("warehouseOrders.scanLabel.several", { code: step.code })}</Alert.Title>
          </Alert.Root>
          {step.orders.map((order) => (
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

      {step.at === "elsewhere" && (
        <Flex
          align="center"
          gap="3"
          borderWidth="1px"
          borderColor="border.muted"
          rounded="md"
          px="3"
          py="2"
          data-testid="pick-station-elsewhere"
          data-status={step.order.status}
        >
          <Stack gap="1" flex="1" minW="0">
            <Flex align="center" gap="2" wrap="wrap">
              <Text fontWeight="bold">{refOf(step.order)}</Text>
              <Text fontSize="sm" color="fg.muted">
                {shopOf(step.order)}
              </Text>
              <WarehouseStatusBadge status={step.order.status} />
            </Flex>
            <Text fontSize="sm" color="fg.muted">
              {t("warehouseOrders.pickStation.notConfirmed")}
            </Text>
          </Stack>
          <Button size="xs" variant="outline" data-testid="pick-station-elsewhere-open" onClick={() => onOpen(step.order)}>
            {t("warehouseOrders.scanLabel.open")}
            <Icon as={ArrowRight} boxSize="4" />
          </Button>
        </Flex>
      )}
    </Box>
  );
}

/** BARU SAJA DIKEMAS — this session's orders, newest first: ref, shop · courier, the time, the forced mark, *Buka*. */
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

/** ONE ORDER INSIDE THE STATION — its facts, ONE table of its lines with racks and scans, and the footer. */
function StationOrder({
  row,
  warehouseId,
  top,
  boxRef,
  onPacked,
  onSkip,
  onOpen,
}: {
  row: Order;
  warehouseId: bigint;
  top: ReactNode;
  boxRef: RefObject<HTMLDivElement>;
  onPacked: (order: Order, units: number, forced: boolean) => void;
  onSkip: () => void;
  /** The order's pick page — where a missing good goes back to pending (the decision's ⚠ reading). */
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const { identity } = useAuth();
  // The pick page's own read: the order, the racks its take drew from (StockPickLocations), the codes its scan takes.
  const query = usePickOrder({ warehouseId, orderId: row.id });
  const order = query.data?.order ?? null;
  const shops = useShopsByIds({ shopIds: [row.shopId] }).data;
  const move = useOrderStatusChange();
  const [problem, setProblem] = useState("");
  const [forcing, setForcing] = useState(false);
  // Every line exact — the footer's Tandai Dikemas turns on (a refused move by itself is tried again from there).
  const [exact, setExact] = useState(false);
  const moving = useRef(false);

  const units = order ? order.items.reduce((n, item) => n + item.quantity, 0) : 0;

  // Each product's racks, as the bulk pick list reads one order's take (groupByOrder): every rack once with its units,
  // the unplaced pile in words, and the units no take recorded a rack for.
  const lines = useMemo(() => {
    const byProduct = new Map<string, OrderPickLine>();
    if (!order) return byProduct;

    const take = order.transactionId;
    const grouped = groupByOrder({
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
      locations: (query.data?.locations ?? []).map((loc) => ({ ...loc, transactionId: take })),
    })[0]!.lines;

    for (const line of grouped) byProduct.set(line.productId.toString(), line);
    return byProduct;
  }, [order, query.data?.locations]);

  // A product on two lines walks once: its racks sit on its FIRST line (groupByOrder summed both).
  const firstLineOf = useMemo(() => {
    const first = new Map<string, bigint>();
    for (const item of order?.items ?? []) {
      if (!first.has(item.productId.toString())) first.set(item.productId.toString(), item.id);
    }
    return first;
  }, [order]);

  async function pack(forced: boolean) {
    if (moving.current || !order) return;
    moving.current = true;
    setProblem("");

    try {
      const [result] = await move.mutateAsync({ teamId: warehouseId, orderIds: [order.id], to: OrderStatus.PACKED, forced });

      if (!result?.moved) {
        moving.current = false;
        beep("wrong");
        setProblem(t("warehouseOrders.pickStation.refused", { reason: result?.refusedReason ?? "" }));
        return;
      }

      onPacked(order, units, forced);
    } catch (err) {
      moving.current = false;
      beep("wrong");
      setProblem(`${t("warehouseOrders.pickStation.moveFailed")} ${rpcError(err)}`);
    }
  }

  const notes = order ? orderNotes(order.timelineLogs) : [];
  const tags = order ? tagsOfOrder(order) : [];
  const ref = refOf(row);

  return (
    <>
      <Dialog.Body ref={boxRef}>
        <Stack gap="card" pt="card" data-testid="pick-station-order" data-order-id={row.id.toString()}>
          {top}

          {!order && (
            <Flex align="center" gap="2" color="fg.muted" py="card">
              <Spinner size="sm" />
              <Text fontSize="sm">{query.isError ? rpcError(query.error) : t("warehouseOrders.scanLabel.searching", { code: ref })}</Text>
            </Flex>
          )}

          {order && (
            <>
              {/* THE ORDER: ref · shop · customer, its courier and status, its tags, its notes. */}
              <Stack gap="2" borderWidth="1px" borderColor="border.muted" rounded="l2" p="card" data-testid="pick-station-order-card">
                <Flex align="center" gap="2" wrap="wrap">
                  <Text fontSize="lg" fontWeight="bold" data-testid="pick-station-order-ref">
                    {ref}
                  </Text>
                  <Text
                    fontSize="sm"
                    color="fg.muted"
                    flex="1"
                    minW="0"
                    flexBasis={isMobile ? "100%" : undefined}
                    order={isMobile ? 1 : undefined}
                    data-testid="pick-station-order-who"
                  >
                    {[shops?.get(order.shopId.toString())?.name ?? "—", order.customerName || "—"].join(" · ")}
                  </Text>
                  <OrderCourierBadge channelId={order.shipmentChannelId} />
                  <WarehouseStatusBadge status={order.status} />
                  {/* A MISSING GOOD goes back to pending from the pick page (the decision's ⚠ reading): Buka. */}
                  <Button size="xs" variant="outline" data-testid="pick-station-order-open" onClick={onOpen}>
                    {t("warehouseOrders.scanLabel.open")}
                    <Icon as={ArrowRight} boxSize="4" />
                  </Button>
                </Flex>
                {tags.length > 0 && <RestockTagChips tags={tags} max={6} wrap testId="pick-station-order-tags" />}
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
                      data-testid="pick-station-order-note"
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
              </Stack>

              {/* ONE TABLE — Produk · Jml · Rak · Dipindai (the-pick-station-prototype-is-accepted, point 1): the pick
                  page's item scan with the station's racks slot; a wrong item or one too many refused with the sound. */}
              <Box data-testid="pick-station-racks">
                <ItemScan
                  key={order.id.toString()}
                  items={order.items}
                  codes={query.data?.codes}
                  setting={move.isPending}
                  step="packed"
                  ownButton={false}
                  onSetPicked={() => void pack(false)}
                  // EVERY LINE EXACT → THE MOVE, BY ITSELF; a refused move stays, and the footer's button tries again.
                  onComplete={() => {
                    setExact(true);
                    void pack(false);
                  }}
                  racks={(item) => {
                    const line = lines.get(item.productId.toString());
                    if (!line || firstLineOf.get(item.productId.toString()) !== item.id) return null;

                    return (
                      <Box data-testid={`pick-station-line-${item.productId}`}>
                        <RackLine racks={line.racks} unrecorded={line.unrecorded} testId={`pick-station-racks-${item.productId}`} />
                      </Box>
                    );
                  }}
                />
              </Box>

              <Text fontSize="sm" color="fg.muted" data-testid="pick-station-auto-note">
                {t("warehouseOrders.pickStation.autoNote")}
              </Text>
            </>
          )}

          {problem && (
            <Text color="error.fg" fontSize="sm" fontWeight="bold" data-testid="pick-station-problem">
              {problem}
            </Text>
          )}
        </Stack>
      </Dialog.Body>

      {/* THE FOOTER — Paksa Dikemas on the left; Lewati and Tandai Dikemas on the right (the accepted one table's footer). */}
      <Dialog.Footer borderTopWidth="1px" borderColor="border.muted" pt="card" justifyContent="space-between">
        <Button variant="outline" colorPalette="warning" disabled={!order || move.isPending} data-testid="pick-station-force" onClick={() => setForcing(true)}>
          <Icon as={Zap} boxSize="4" />
          {t("warehouseOrders.pickStation.force")}
        </Button>
        <Flex gap="2">
          <Button variant="outline" disabled={move.isPending} data-testid="pick-station-skip" onClick={onSkip}>
            {t("warehouseOrders.pickStation.skip")}
          </Button>
          <Button colorPalette="brand" disabled={!exact} loading={move.isPending} data-testid="pick-station-set" onClick={() => void pack(false)}>
            <Icon as={PackageCheck} boxSize="4" />
            {t("picking.scan.setPacked")}
          </Button>
        </Flex>
      </Dialog.Footer>

      <ForceConfirm
        open={forcing}
        orderRef={ref}
        who={identity?.username ?? "—"}
        onClose={() => setForcing(false)}
        onConfirm={async () => {
          setForcing(false);
          await pack(true);
        }}
      />
    </>
  );
}
