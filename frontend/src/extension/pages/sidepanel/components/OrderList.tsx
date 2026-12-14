import { useState } from "react";
import { Badge, Box, Button, chakra, Checkbox, Flex, HStack, Icon, Spinner, Stack, Text } from "@chakra-ui/react";
import { ArrowRight, CloudOff, Inbox, LogIn, Package, RefreshCw, RotateCw, Truck } from "lucide-react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { orderStatusLabelKey, orderStatusMeta } from "../../../../components/badges/OrderStatusBadge";
import { MarketplaceBadge } from "../../../../components/badges/MarketplaceBadge";
import { EmptyHint } from "../../../../components/feedback/EmptyHint";
import { RefreshOverlay } from "../../../../components/feedback/RefreshOverlay";
import { Marketplace } from "../../../../gen/warehouse/marketplace/v1/marketplace_pb";
import { formatRupiah } from "../../../../lib/money";
import type { OrderListState, ShopeeOrderListTab, ShopeeOrderSummaryRead } from "../../../shopee/types";
import type { SystemMark as Mark } from "../marks";
import { useSystemMarks } from "../queries";
import { shipPickOf, targetOf } from "../shipMove";
import type { ShipPick } from "../shipMove";
import { ShipConfirm } from "./ShipConfirm";
import { ShipResult, useShipMove } from "./ShipMove";
import { SystemMark } from "./SystemMark";
import { usePushTeam } from "./TeamField";

// THE SHOPEE ORDER LIST IN THE SIDE PANEL — when the active tab is Seller Centre's order LIST page, what
// `ShopeeOrderService.ExtractOrderList` answers for it (the-panel-lists-the-shopee-order-list,
// docs/technical/frontend/san_warehouse_extension_decision.md):
//   a header   Shopee's mark, the tab's name (Semua / Belum Bayar / Perlu Dikirim / Dikirim / Selesai) and the count —
//              "40 dari 120" when the tab holds more than its first page, else "12 di tab ini"
//   a row per order, in Shopee's order — a BUTTON that opens the order (pages/sidepanel/index.tsx): its number, Shopee's
//              status as a badge, the buyer, the first item + "+N lainnya", the total (Rp) and the courier; what Shopee
//              did not show is SAID ("Not on the page"), never a blank
//   the states loading · empty ("Tidak ada pesanan di tab ini") · not signed in to Seller Centre · failed (Coba Lagi)
// A re-read under rows already drawn (a `?type=` switch) keeps them, dimmed, behind `RefreshOverlay` — rule 10.
// Each row also carries the order's MARK in our system (the-panel-marks-what-is-already-in-our-system): its status in
// the team's orders, else Draf, else nothing — under Shopee's own status, on the buyer's line, read for the rows shown
// at once (`useSystemMarks`).
// SINKRONKAN STATUS (the-panel-sets-dikirim-when-shopee-has-shipped, its 🔄 *One Sinkronkan status for Dikirim AND
// Selesai*, owner A): a row the rule offers a move on (shipMove.ts `syncMovesOf` — Shopee shipped + ours Sudah
// diserahkan → Dikirim; Shopee "Selesai" + ours Dikirim → Selesai, or + ours Sudah diserahkan → Dikirim then Selesai)
// carries a CHECKBOX before its number — above the row's stretched button, as the mark is, so ticking it never opens the
// order — and its TARGET after our mark ("→ Dikirim" / "→ Selesai", so the line reads ours → where it goes); no other
// row has either. While any row qualifies, a bar stays at the list's top (sticky): "Pilih semua (k)" and the primary
// Sinkronkan status (n), held at 0. Its press asks first (ShipConfirm, each order from → to), then OrderStatusChange for
// the panel's team — one call per target, Dikirim first; the answer is said under the bar (ShipResult), the ticks clear
// and the marks re-read, so a moved row shows its new status and loses its checkbox. Test ids (#274's kept on the same
// elements): `swx-ship-pick-<order_sn>`, `swx-ship-bar`, `swx-ship-all`, `swx-ship`; new: `swx-sync-target-<order_sn>`
// (`data-target="shipped|completed"`, `data-steps`).
// A TIKTOK SHOP LIST is the same list (the-panel-also-reads-tiktok-shop, step 2 — #308): `marketplace` TikTok names it
// (its badge, its loading and not-signed-in words), `tabName` is the TikTok tab's own name; the marks are the same, and
// so is Sinkronkan status (step 4 — #310): the same rule on TikTok's own words for each row (shipMove.ts — TikTok's
// "Dikirim" is shipped, its "Selesai" completed), the confirm naming TikTok's order number.

/** What the list draws: the count and the rows — Shopee's tab read, or a TikTok one. */
type ListRead = { total: number; orders: ShopeeOrderSummaryRead[] };

export function OrderList({
  tab,
  tabName: tabLabel,
  marketplace = Marketplace.SHOPEE,
  state,
  refreshing,
  onOpen,
  onRetry,
}: {
  /** The tab the rows are of — the page's, known from its address before any answer (`data-tab`). */
  tab: string;
  /** The tab's name as the marketplace's list says it — Shopee's tab words when not given. */
  tabName?: string;
  /** Whose list it is — Shopee's (the default) or TikTok Shop's: its words Sinkronkan status reads. */
  marketplace?: Marketplace.SHOPEE | Marketplace.TIKTOK;
  state: OrderListState<ListRead>;
  /** A re-read runs under rows already drawn. */
  refreshing: boolean;
  onOpen: (order: ShopeeOrderSummaryRead) => void;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const tiktok = marketplace === Marketplace.TIKTOK;
  const orders = state.kind === "listed" ? state.list.orders : [];
  const marks = useSystemMarks(orders.map((order) => order.orderSn));

  // The rows Sinkronkan status is offered on, each with OUR order's id and status (the mark's) and its moves, and the
  // ones ticked — by the marketplace's number. Another team is another set of marks: the ticks start over.
  const offered = orders.flatMap((order): ShipPick[] => {
    const pick = shipPickOf(order.orderSn, order.status, order.orderSn !== "" ? marks.data?.[order.orderSn] : undefined, marketplace);

    return pick !== undefined ? [pick] : [];
  });
  const teamId = usePushTeam();
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [pickedFor, setPickedFor] = useState(teamId);
  if (pickedFor !== teamId) {
    setPickedFor(teamId);
    setPicked(new Set());
  }
  const chosen = offered.filter((pick) => picked.has(pick.orderSn));
  const ship = useShipMove();

  const tick = (orderSn: string, on: boolean) => {
    const next = new Set(picked);
    if (on) {
      next.add(orderSn);
    } else {
      next.delete(orderSn);
    }
    setPicked(next);
  };

  return (
    <Stack gap="card" data-testid="swx-order-list" data-tab={tab} data-marketplace={tiktok ? "tiktok" : "shopee"}>
      <ListHeader
        marketplace={marketplace}
        name={tabLabel ?? tabName(tab as ShopeeOrderListTab, t)}
        list={state.kind === "listed" ? state.list : undefined}
      />

      {state.kind === "loading" && (
        <Flex justify="center" align="center" gap="2" py="section" color="fg.muted" data-testid="swx-order-list-loading">
          <Spinner size="sm" />
          <Text fontSize="sm">{tiktok ? t("swx:panel.tiktok.list.loading") : t("swx:panel.list.loading")}</Text>
        </Flex>
      )}

      {state.kind === "not-signed-in" && (
        <EmptyHint
          icon={LogIn}
          title={tiktok ? t("swx:panel.tiktok.list.notSignedIn.title") : t("swx:panel.list.notSignedIn.title")}
          description={tiktok ? t("swx:panel.tiktok.list.notSignedIn.description") : t("swx:panel.list.notSignedIn.description")}
          testId="swx-order-list-not-signed-in"
        />
      )}

      {state.kind === "failed" && (
        <EmptyHint
          icon={CloudOff}
          title={t("swx:panel.list.failed.title")}
          description={t("swx:panel.list.failed.description")}
          action={
            <Button variant="outline" onClick={onRetry} data-testid="swx-order-list-retry">
              <Icon as={RotateCw} boxSize="4" />
              {t("swx:panel.list.failed.retry")}
            </Button>
          }
          testId="swx-order-list-failed"
        />
      )}

      {state.kind === "listed" && state.list.orders.length === 0 && (
        <EmptyHint
          icon={Inbox}
          title={t("swx:panel.list.empty.title")}
          description={t("swx:panel.list.empty.description")}
          testId="swx-order-list-empty"
        />
      )}

      {state.kind === "listed" && offered.length > 0 && (
        <ShipBar
          offered={offered.length}
          chosen={chosen.length}
          busy={ship.busy}
          onAll={(on) => setPicked(on ? new Set(offered.map((pick) => pick.orderSn)) : new Set())}
          onShip={() => ship.ask(chosen)}
        />
      )}

      {ship.answer !== null && <ShipResult answer={ship.answer} />}

      {state.kind === "listed" && state.list.orders.length > 0 && (
        <RefreshOverlay busy={refreshing}>
          <Stack gap="2" data-testid="swx-order-list-rows">
            {state.list.orders.map((order) => {
              const offer = offered.find((pick) => pick.orderSn === order.orderSn);

              return (
                <OrderRow
                  key={order.orderId}
                  order={order}
                  mark={order.orderSn !== "" ? marks.data?.[order.orderSn] : undefined}
                  pick={
                    offer
                      ? { checked: picked.has(offer.orderSn), target: offer, onChange: (on) => tick(offer.orderSn, on) }
                      : undefined
                  }
                  onOpen={() => onOpen(order)}
                />
              );
            })}
          </Stack>
        </RefreshOverlay>
      )}

      <ShipConfirm
        picks={ship.asking}
        marketplace={marketplace}
        title={t("swx:panel.ship.sync")}
        confirmLabel={t("swx:panel.ship.syncCount", { n: ship.asking?.length ?? 0 })}
        onClose={ship.close}
        onConfirm={async () => {
          if (await ship.confirm()) {
            setPicked(new Set());
          }
        }}
      />
    </Stack>
  );
}

/** The bar over the rows while any row qualifies: tick them all (or none), and Sinkronkan status for the ticked ones —
 *  held at 0. It stays at the top of the panel while the rows scroll under it. */
function ShipBar({
  offered,
  chosen,
  busy,
  onAll,
  onShip,
}: {
  offered: number;
  chosen: number;
  busy: boolean;
  onAll: (on: boolean) => void;
  onShip: () => void;
}) {
  const { t } = useTranslation();

  return (
    <HStack
      position="sticky"
      top="0"
      zIndex="2"
      justify="space-between"
      gap="2"
      px="3"
      py="2"
      bg="bg.panel"
      borderWidth="1px"
      borderColor="border"
      rounded="l2"
      data-testid="swx-ship-bar"
    >
      <Checkbox.Root
        checked={chosen === 0 ? false : chosen === offered ? true : "indeterminate"}
        onCheckedChange={(e) => onAll(e.checked === true)}
        minW="0"
        data-testid="swx-ship-all"
      >
        <Checkbox.HiddenInput />
        <Checkbox.Control />
        <Checkbox.Label fontSize="sm" truncate>
          {t("swx:panel.ship.all", { n: offered })}
        </Checkbox.Label>
      </Checkbox.Root>
      <Button colorPalette="brand" flexShrink={0} disabled={chosen === 0} loading={busy} onClick={onShip} data-testid="swx-ship">
        <Icon as={RefreshCw} boxSize="4" />
        {t("swx:panel.ship.syncCount", { n: chosen })}
      </Button>
    </HStack>
  );
}

/** The tab's name as Seller Centre's list says it — each key written out, so the extension's keys test sees it. */
function tabName(tab: ShopeeOrderListTab, t: TFunction): string {
  switch (tab) {
    case "unpaid":
      return t("swx:panel.list.tab.unpaid");
    case "toship":
      return t("swx:panel.list.tab.toship");
    case "shipping":
      return t("swx:panel.list.tab.shipping");
    case "completed":
      return t("swx:panel.list.tab.completed");
    default:
      return t("swx:panel.list.tab.all");
  }
}

/** The tab's name and the marketplace's mark; the count once the answer is in. */
function ListHeader({
  marketplace,
  name,
  list,
}: {
  marketplace: Marketplace.SHOPEE | Marketplace.TIKTOK;
  name: string;
  list: ListRead | undefined;
}) {
  const { t } = useTranslation();
  const shown = list?.orders.length ?? 0;

  return (
    <HStack justify="space-between" gap="2" data-testid="swx-order-list-header">
      <HStack gap="2" minW="0">
        <MarketplaceBadge marketplace={marketplace} />
        <Text fontSize="md" fontWeight="bold" truncate data-testid="swx-order-list-tab">
          {name}
        </Text>
      </HStack>
      {list !== undefined && list.orders.length > 0 && (
        <Text fontSize="sm" color="fg.muted" flexShrink={0} data-testid="swx-order-list-count">
          {list.total > shown ? t("swx:panel.list.countOf", { shown, total: list.total }) : t("swx:panel.list.count", { n: shown })}
        </Text>
      )}
    </HStack>
  );
}

/**
 * One order — a card that opens the order. The card's BUTTON is its number, stretched over the whole card (its
 * `::before`), so a click anywhere on the card opens the order as before; the mark is a LINK into the web app, so it
 * sits beside the button (never inside it) and above the stretch — and so does the Sinkronkan status checkbox, when the
 * row has one (`pick`); its target then follows our mark.
 */
function OrderRow({
  order,
  mark,
  pick,
  onOpen,
}: {
  order: ShopeeOrderSummaryRead;
  mark: Mark | undefined;
  /** Sinkronkan status's checkbox and the row's move — only on a row the rule offers one on. */
  pick?: { checked: boolean; target: ShipPick; onChange: (on: boolean) => void };
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const id = order.orderId;
  const [first, ...rest] = order.lines;
  const missing = t("swx:panel.order.missing");
  const target = pick ? targetOf(pick.target) : undefined;
  const targetName = target !== undefined ? t(orderStatusLabelKey(target)) : "";

  return (
    <Box
      position="relative"
      w="full"
      borderWidth="1px"
      borderColor="border"
      rounded="l2"
      px="3"
      py="2.5"
      bg="bg.panel"
      transitionProperty="background, border-color"
      transitionDuration="fast"
      _hover={{ bg: "bg.subtle", borderColor: "border.emphasized" }}
    >
      <Stack gap="1.5">
        <HStack justify="space-between" gap="2" align="start">
          <HStack gap="2" minW="0">
            {pick && (
              <Checkbox.Root
                checked={pick.checked}
                onCheckedChange={(e) => pick.onChange(e.checked === true)}
                // Above the row's stretched button, as the mark is: a tick never opens the order.
                position="relative"
                zIndex="1"
                flexShrink={0}
                data-testid={`swx-ship-pick-${order.orderSn}`}
              >
                <Checkbox.HiddenInput aria-label={t("swx:panel.ship.pick", { number: order.orderSn, status: targetName })} />
                <Checkbox.Control />
              </Checkbox.Root>
            )}
            <chakra.button
              type="button"
              onClick={onOpen}
              textAlign="start"
              minW="0"
              cursor="pointer"
              _before={{ content: '""', position: "absolute", inset: "0", rounded: "l2" }}
              _focusVisible={{
                outline: "none",
                _before: { outlineWidth: "2px", outlineStyle: "solid", outlineOffset: "2px", outlineColor: "colorPalette.focusRing" },
              }}
              data-testid={`swx-order-list-row-${id}`}
            >
              <Text as="span" display="block" fontSize="sm" fontWeight="bold" fontFamily="mono" truncate data-testid={`swx-order-list-number-${id}`}>
                {order.orderSn !== "" ? order.orderSn : t("swx:panel.list.noNumber")}
              </Text>
            </chakra.button>
          </HStack>
          {order.status !== undefined && (
            <Badge size="sm" variant="subtle" colorPalette="gray" flexShrink={0} data-testid={`swx-order-list-status-${id}`}>
              {order.status}
            </Badge>
          )}
        </HStack>

        <HStack justify="space-between" gap="2">
          <Text fontSize="sm" color={order.buyerUsername !== undefined ? "fg" : "fg.muted"} truncate data-testid={`swx-order-list-buyer-${id}`}>
            {order.buyerUsername ?? missing}
          </Text>
          <HStack gap="1.5" flexShrink={0}>
            <SystemMark orderSn={order.orderSn} mark={mark} />
            {pick && target !== undefined && (
              // Where Sinkronkan status takes this order — after our mark, so the line reads ours → its target. Above the
              // row's stretched button, so its words (both steps of a two-move order) show on hover.
              <HStack
                gap="0.5"
                position="relative"
                zIndex="1"
                color="brand.fg"
                title={
                  pick.target.moves.length > 1
                    ? t("swx:panel.ship.targetTwo", { first: t(orderStatusLabelKey(pick.target.moves[0]!)), status: targetName })
                    : t("swx:panel.ship.target", { status: targetName })
                }
                data-testid={`swx-sync-target-${order.orderSn}`}
                data-target={orderStatusMeta(target)?.id ?? "unknown"}
                data-steps={pick.target.moves.length}
              >
                <Icon as={ArrowRight} boxSize="3.5" />
                <Text fontSize="xs" fontWeight="bold" whiteSpace="nowrap">
                  {targetName}
                </Text>
              </HStack>
            )}
          </HStack>
        </HStack>

        <HStack gap="1.5" minW="0" fontSize="sm" color="fg.muted">
          <Icon as={Package} boxSize="3.5" flexShrink={0} />
          <Text truncate data-testid={`swx-order-list-item-${id}`}>
            {first === undefined
              ? t("swx:panel.list.noItem")
              : `${first.name ?? missing}${first.quantity !== undefined ? ` ×${first.quantity}` : ""}`}
          </Text>
          {rest.length > 0 && (
            <Text flexShrink={0} color="fg" data-testid={`swx-order-list-more-${id}`}>
              {t("swx:panel.list.more", { n: rest.length })}
            </Text>
          )}
        </HStack>

        <HStack justify="space-between" gap="2">
          <Text fontSize="sm" fontWeight="bold" data-testid={`swx-order-list-total-${id}`}>
            {order.total !== undefined ? formatRupiah(order.total) : missing}
          </Text>
          <HStack gap="1" minW="0" fontSize="sm" color="fg.muted">
            <Icon as={Truck} boxSize="3.5" flexShrink={0} />
            <Text truncate data-testid={`swx-order-list-courier-${id}`}>
              {order.courier ?? missing}
            </Text>
          </HStack>
        </HStack>
      </Stack>
    </Box>
  );
}
