import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Flex, Icon, Span, Stack, Text } from "@chakra-ui/react";
import { Phone, ReceiptText, Store, Truck, UserRound, Users } from "lucide-react";

import { BrandLogo, courierLogo } from "../../../components/badges/BrandLogo";
import { marketplaceLabel } from "../../../components/badges/MarketplaceBadge";
import { CopyText } from "../../../components/chrome/CopyText";
import { SearchMark } from "../../../components/chrome/SearchMark";
import { RootTeamBadge } from "../../../components/entity/ActorName";
import { DeadlineCell, Nothing } from "../../../features/orders/OrderRowCells";
import { deadlineUrgency, hoursFromNow, orderDeadline, orderPlatformDate } from "../../../features/orders/deadline";
import { ReprintLabelBadge } from "../../../features/orders/ReprintLabel";
import { tagsOfOrder } from "../../../features/orders/tags/orderTags";
import { WarehouseStatusBadge } from "../../../features/picking/WarehouseStatusBadge";
import { RestockTagChips } from "../../../features/restock/RestockTagChips";
import type { ShopNames } from "../../../features/shops/queries";
import { useShippingCatalogue } from "../../../features/shipping/catalogue";
import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../../lib/datetime";
import { PRESSABLE } from "../../../lib/motion";
import { isFoundIn, isRecordNumber } from "../../../lib/searchHit";
import { useHold } from "../../../lib/useHold";

/**
 * THE ACTIVE LINE — the row whose ⋯ was opened last, in a rounded blue outline: it stays once the menu, or the dialog it
 * opened, is closed, so the eye finds the row again, and goes with a click outside the row (useActiveRow). Drawn inside
 * the row's edge, and the row cut to its corners, so a late row's pale red does not show past them.
 */
export const ACTIVE_ROW = {
  "data-active": "true",
  position: "relative",
  clipPath: "inset(0 round var(--chakra-radii-l2))",
  // A layer over the cells, not the row's own outline: the Status cell is positioned, and would paint over that one.
  _after: {
    content: '""',
    position: "absolute",
    inset: "0",
    zIndex: "1",
    borderWidth: "2px",
    borderColor: "blue.500",
    borderRadius: "l2",
    pointerEvents: "none",
  },
} as const;

/**
 * A ROW OF THE RANGE BEING TAKEN (useShiftRange) — its part of ONE outline in the main tone round the whole range: the first
 * row its top, the last its foot, every row its two sides. Drawn as ACTIVE_ROW is, and in its place.
 */
export function rangeRow({ first, last }: { first: boolean; last: boolean }) {
  const [top, foot] = [first, last].map((on) => (on ? "var(--chakra-radii-l2)" : "0"));

  return {
    "data-range": "true",
    position: "relative",
    clipPath: `inset(0 round ${top} ${top} ${foot} ${foot})`,
    _after: {
      content: '""',
      position: "absolute",
      inset: "0",
      zIndex: "1",
      borderColor: "brand.solid",
      borderInlineWidth: "2px",
      borderTopWidth: first ? "2px" : "0",
      borderBottomWidth: last ? "2px" : "0",
      borderTopRadius: first ? "l2" : "0",
      borderBottomRadius: last ? "l2" : "0",
      pointerEvents: "none",
    },
  } as const;
}

// THE PARTS OF ONE ORDER ON THE WAREHOUSE'S LIST — the table's own cells and the phone's card. Used by `pages/pick-queue`
// alone; the cells both order lists draw are features/orders/OrderRowCells.

/** The row's facts in one place — every one of them the order's own. */
export function rowFacts(order: Order, shops: ShopNames) {
  // The marketplace's ship-by time while the parcel is still here; nothing once it has left.
  const deadline = orderDeadline(order);

  return {
    // ShopByIds, one read per page (the-warehouse-row-fills-from-shop-and-user-by-ids).
    shop: shops.get(order.shopId.toString()),
    // The tracking number typed at create (`receipt_code`); "" when nobody recorded one.
    resi: order.receiptCode.trim(),
    // Summed by the list query — the lines themselves never travel with a list.
    quantity: Number(order.itemQuantity),
    // When the buyer ordered on the storefront.
    mpCreated: orderPlatformDate(order),
    deadline,
    overdue: deadline !== undefined && deadlineUrgency(hoursFromNow(deadline)) === "overdue",
  };
}

/** Its number — marked only when the search is that number, whole. */
export function OrderNumber({ id, term }: { id: bigint; term?: string }) {
  return <SearchMark text={`#${id}`} term={isRecordNumber(id, term) ? `#${id}` : undefined} />;
}

/**
 * WHAT THE SEARCH FOUND IT BY THAT THE ROW DOES NOT DRAW — its buyer's name or phone (a-search-marks-what-it-found).
 * Nothing when the row is there for something it shows.
 */
export function FoundBuyer({ order, term }: { order: Order; term?: string }) {
  const found = [
    { icon: UserRound, text: order.customerName },
    { icon: Phone, text: order.customerPhone },
  ].filter((fact) => isFoundIn(fact.text, term));

  if (found.length === 0) return null;

  return (
    <Stack gap="0.5" fontSize="xs" minW="0" data-testid={`pick-queue-found-buyer-${order.id}`}>
      {found.map((fact) => (
        <Flex key={fact.text} align="center" gap="1.5" minW="0">
          <Icon as={fact.icon} boxSize="3.5" color="fg.muted" flexShrink={0} />
          <Span truncate title={fact.text}>
            <SearchMark text={fact.text} term={term} />
          </Span>
        </Flex>
      ))}
    </Stack>
  );
}

/** WHOSE ORDER — the selling team's name over its code (a-lists-team-is-its-name-over-its-code). */
export function SellerCell({ orderId, name, code }: { orderId: bigint; name: string; code?: string }) {
  return (
    <Stack gap="1" align="start" minW="0" data-testid={`pick-queue-seller-${orderId}`}>
      <Span lineClamp={1}>{name || "—"}</Span>
      {code && (
        <Badge colorPalette="gray" variant="subtle" data-testid={`pick-queue-seller-code-${orderId}`}>
          {code}
        </Badge>
      )}
    </Stack>
  );
}

/** WHEN IT WAS PLACED, AND WHO TYPED IT IN — "by Root team" after the name when Root did it from outside the team. */
export function PlacedCell({ order, typist }: { order: Order; typist: string }) {
  const { t } = useTranslation();

  if (order.createdAtUnix <= 0n) return <Nothing />;

  return (
    <Stack gap="0" fontSize="xs" whiteSpace="nowrap">
      <Span title={formatUnixDateTimeShortHover(order.createdAtUnix)} data-testid={`pick-queue-created-${order.id}`}>
        {formatUnixDateTimeShort(order.createdAtUnix)}
      </Span>
      {typist && (
        <Span color="fg.muted" data-testid={`pick-queue-created-by-${order.id}`}>
          {t("restock.table.by", { name: typist })}
          {order.isOverride && <RootTeamBadge size="xs" ms="1.5" />}
        </Span>
      )}
    </Stack>
  );
}

// ONE ORDER ON A PHONE — the restock list's card (BoxPhoneBlock), for a parcel going out:
//
//   ╭──────────────────────────────────────────╮
//   │ #110 [Perlu konfirmasi]   [⏱ Telat 10 jam] │   which, where it has got to, and when it must be out
//   │ ⚇ Toko Kenanga                ☺ Ani Rahayu │   whose it is, and who typed it in
//   │ [S] Kenanga Official    ▤ SP-2410-1002 ⧉   │   the storefront, and its name for the order
//   │ [JNE] JNE                          [1 pcs] │   how it travels, and how much is in it
//   │       AJ0954283990 ⧉                       │
//   │ [Cetak ulang resi]                         │
//   │ (Bonus Stiker)                             │
//   │ Dibuat 27 Des 14:55     MP 27 Des 13:35    │
//   ╰──────────────────────────────────────────╯
//
// A TAP PICKS IT for the bar at the foot — where its status is changed, its goods picked and its label printed — and another
// lets it go. HOLDING it opens the order. Where nothing is done to several at once (no `onPick`) a tap opens it. An overdue
// one is pale red with a red edge; picked, it is rose as every picked card.
export function OrderPhoneBlock({
  order,
  team,
  shops,
  typist,
  term,
  picked,
  onPick,
  onOpen,
}: {
  order: Order;
  team: string;
  /** The page's shops by id, from ShopByIds. */
  shops: ShopNames;
  /** Who typed it in; "" when that was never recorded. */
  typist: string;
  /** The list's search term — what it matched is marked yellow. */
  term?: string;
  picked: boolean;
  onPick?: () => void;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const facts = rowFacts(order, shops);
  const { couriers } = useShippingCatalogue();
  const courier = couriers.find((c) => c.id === order.shipmentChannelId);
  const hold = useHold(onPick && onOpen);
  const id = order.id.toString();
  const ref = order.orderExternalRefId.trim();
  const tags = tagsOfOrder(order);

  // Over PRESSABLE's grey: a phone keeps the hover of the last touch, which would hide the colour just put on.
  const ground = (bg: string, borderColor: string) => ({ bg, borderColor, _hover: { bg }, _active: { bg, scale: "0.99" } });

  return (
    <Stack
      gap="2.5"
      p="4"
      minW="0"
      borderWidth="1px"
      borderRadius="md"
      data-testid={`pick-queue-block-${id}`}
      data-picked={picked || undefined}
      data-overdue={facts.overdue ? "true" : undefined}
      {...PRESSABLE}
      {...(picked ? ground("brand.subtle", "brand.solid") : facts.overdue ? ground("error.subtle", "error.emphasized") : {})}
      {...hold}
      onClick={onPick ?? onOpen}
    >
      <Flex align="center" gap="2" wrap="wrap">
        <Text fontWeight="bold" data-testid={`pick-queue-id-${id}`}>
          <OrderNumber id={order.id} term={term} />
        </Text>
        <WarehouseStatusBadge status={order.status} />
        {facts.deadline !== undefined && (
          <Box ms="auto">
            <DeadlineCell unix={facts.deadline} />
          </Box>
        )}
      </Flex>

      <Stack gap="1.5" fontSize="xs">
        <Flex align="center" justify="space-between" gap="3">
          <Flex align="center" gap="1.5" minW="0" data-testid={`pick-queue-seller-${id}`}>
            <Icon as={Users} boxSize="3.5" color="fg.muted" flexShrink={0} />
            <Span truncate>{team || "—"}</Span>
          </Flex>
          {typist && (
            <Flex align="center" gap="1.5" minW="0" maxW="50%" color="fg.muted" data-testid={`pick-queue-created-by-${id}`}>
              <Icon as={UserRound} boxSize="3.5" flexShrink={0} />
              <Span truncate>{typist}</Span>
              {order.isOverride && <RootTeamBadge size="xs" />}
            </Flex>
          )}
        </Flex>

        <Flex align="center" justify="space-between" gap="3">
          <Flex align="center" gap="1.5" minW="0" data-testid={`pick-queue-shop-${id}`}>
            {facts.shop ? (
              <Box as="span" display="inline-flex" flexShrink={0} title={marketplaceLabel(facts.shop.marketplace)}>
                <BrandLogo marketplace={facts.shop.marketplace} />
              </Box>
            ) : (
              <Icon as={Store} boxSize="3.5" color="fg.muted" flexShrink={0} />
            )}
            <Span truncate>{facts.shop?.name ?? "—"}</Span>
          </Flex>
          {ref !== "" && (
            <Flex align="center" gap="1.5" minW="0" maxW="60%">
              <Icon as={ReceiptText} boxSize="3.5" color="fg.muted" flexShrink={0} />
              <CopyText value={ref} fontSize="xs" maxW="full" highlight={term} testId={`pick-queue-ref-${id}`} />
            </Flex>
          )}
        </Flex>
      </Stack>

      <Flex align="center" gap="3">
        <Flex boxSize="11" flexShrink={0} align="center" justify="center" borderRadius="l2" bg="bg.muted">
          {courier && courierLogo(courier.code) ? <BrandLogo courier={courier.code} /> : <Icon as={Truck} boxSize="5" color="fg.muted" />}
        </Flex>
        <Box flex="1" minW="0">
          <Text fontWeight="bold" truncate textDecoration={courier?.isDeleted ? "line-through" : undefined}>
            {courier?.name ?? (order.shipmentChannelId > 0n ? `#${order.shipmentChannelId}` : "—")}
          </Text>
          {facts.resi !== "" && (
            <CopyText value={facts.resi} mono maxW="full" highlight={term} testId={`pick-queue-receipt-${id}`} />
          )}
        </Box>
        <Badge colorPalette="gray" flexShrink={0} data-testid={`pick-queue-qty-${id}`}>
          {t("restock.inbound.unitsBadge", { units: facts.quantity })}
        </Badge>
      </Flex>

      <FoundBuyer order={order} term={term} />

      {order.reprintLabel && (
        <Flex>
          <ReprintLabelBadge on orderId={order.id} />
        </Flex>
      )}

      {tags.length > 0 && <RestockTagChips tags={tags} line testId={`order-tags-${id}`} />}

      <Flex align="center" justify="space-between" gap="3" fontSize="xs" color="fg.muted">
        <Span title={formatUnixDateTimeShortHover(order.createdAtUnix)} data-testid={`pick-queue-created-${id}`}>
          {t("restock.table.created")} {formatUnixDateTimeShort(order.createdAtUnix)}
        </Span>
        {facts.mpCreated !== undefined && (
          <Span title={formatUnixDateTimeShortHover(facts.mpCreated)} data-testid={`pick-queue-mp-${id}`}>
            {t("warehouseOrders.col.mpShort")} {formatUnixDateTimeShort(facts.mpCreated)}
          </Span>
        )}
      </Flex>
    </Stack>
  );
}

/** The order's status and, under it, that its label must be printed again — two lines, as a restock's *kurang* under its status. */
export function StatusCell({ order, status }: { order: Order; status: ReactNode }) {
  return (
    <Stack gap="1" align="start">
      {status}
      <ReprintLabelBadge on={order.reprintLabel} orderId={order.id} />
    </Stack>
  );
}
