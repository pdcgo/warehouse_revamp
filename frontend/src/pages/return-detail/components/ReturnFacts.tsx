import type { ReactNode } from "react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, Button, Collapsible, Flex, Icon, SimpleGrid, Span, Stack, StackSeparator, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import {
  AtSign,
  CalendarCheck,
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  MapPin,
  ShoppingBag,
  Store,
  Truck,
  UserRound,
  UserRoundPen,
  Users,
  Warehouse,
} from "lucide-react";

import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { MarketplaceBadge } from "../../../components/badges/MarketplaceBadge";
import { CopyText } from "../../../components/chrome/CopyText";
import { Fact } from "../../../components/chrome/DetailSection";
import { InfoFact } from "../../../components/chrome/InfoFact";
import { ActorName } from "../../../components/entity/ActorName";
import { UserItem } from "../../../components/entity/UserItem";
import { addressLines } from "../../../features/orders/addressLines";
import { OrderCourierBadge } from "../../../features/orders/OrderCourierBadge";
import { ReceiptFile } from "../../../features/orders/ReceiptCard";
import { RETURN_LATE_AFTER_SECONDS } from "../../../features/orders/ReturnBadges";
import { acceptedLog, waitingSince } from "../../../features/orders/returnDates";
import { useTypists } from "../../../features/orders/typists";
import { useShopsByIds } from "../../../features/shops/queries";
import { useActors } from "../../../features/users/queries";
import { formatUnixDateTime, formatUnixRelative } from "../../../lib/datetime";
import { personName } from "../../../lib/users";

interface ReturnFact {
  key: string;
  label: string;
  icon: LucideIcon;
  /** Absent — a dash. */
  value?: ReactNode;
  /** The grid's whole width, never clamped. */
  full?: boolean;
}

// A RETURN'S FACTS, IN TWO SECTIONS — as a parcel's (features/customShipment/ParcelFacts):
//
//   parcel   KIRIMAN — how long it has waited, or when and by whom it was accepted; the courier it went out with, its
//            label file · folded: who is sending it back, the address it comes back from
//   info     INFO    — when the order was recorded and placed · folded: the selling team, the shop, who typed it in, the
//            buyer's username
//
// WHAT THE DOOR LOOKS AT LEADS, THE REST IS FOLDED until asked for, as the order page's Info folds — a grid of facts in the
// section's card on a desktop. On a phone the two are ONE tab, Kiriman (`all`) — a list by icons with nothing folded: the
// tab holds nothing else, so there is no room to save. The order id and the resi are pills under the page's title, not
// facts here.
export function ReturnFacts({
  order,
  warehouseId,
  teamName,
  part,
  narrow,
  asList,
}: {
  order: Order;
  /** The team reading — the label file opens through the order as it. */
  warehouseId: bigint;
  /** A team's name, by id — the seller, and the warehouse that accepted it. */
  teamName: (id: bigint) => string;
  /** `all` — both, the parcel's first: a phone's one tab. */
  part: "parcel" | "info" | "all";
  /** In a side column — one fact a row. */
  narrow: boolean;
  /** A phone's list — each fact by its icon, none folded. */
  asList: boolean;
}) {
  const { t } = useTranslation();
  const accepted = order.status === OrderStatus.RETURN_COMPLETED;
  const log = accepted ? acceptedLog(order) : undefined;
  const since = waitingSince(order);
  // The moment is taken once, on opening.
  const [lateBefore] = useState(() => BigInt(Math.floor(Date.now() / 1000)) - RETURN_LATE_AFTER_SECONDS);
  const late = since > 0n && since < lateBefore;

  const actors = useActors([order.createdByUserId, log?.actorId ?? 0n]);
  const typist = useTypists([order])(order.createdByUserId);
  const shop = useShopsByIds({ shopIds: [order.shopId] }).data?.get(order.shopId.toString());
  const acceptedBy = log ? personName(actors.data?.get(log.actorId.toString())) : undefined;
  const acceptedIn = log?.acceptingWarehouseId ?? 0n;
  const address = addressLines(order.address);

  const parcel: ReturnFact[] = [
    accepted
      ? {
          key: "accepted-at",
          label: t("warehouseOrderDetail.return.acceptedAt"),
          icon: CalendarCheck,
          value:
            log && log.createdAtUnix > 0n ? (
              <Stack gap="0">
                <Span>{formatUnixDateTime(log.createdAtUnix)}</Span>
                {acceptedBy && (
                  <Box fontWeight="normal" data-testid="warehouse-order-return-accepted-by">
                    <ActorName name={acceptedBy} isOverride={log.isOverride} size="xs" />
                  </Box>
                )}
              </Stack>
            ) : undefined,
        }
      : {
          key: "waiting",
          label: t("warehouseOrderDetail.return.waitingSince"),
          icon: Clock,
          value:
            since > 0n ? (
              <Stack gap="0">
                <Span>{formatUnixDateTime(since)}</Span>
                <Span fontSize="xs" fontWeight="normal" color={late ? "error.fg" : "fg.muted"} data-late={late || undefined}>
                  {formatUnixRelative(since)}
                </Span>
              </Stack>
            ) : undefined,
        },
    // Only when it was taken in somewhere else: here, the page already says so.
    ...(acceptedIn > 0n && acceptedIn !== warehouseId
      ? [{ key: "accepted-in", label: t("returnDetail.acceptedIn"), icon: Warehouse, value: teamName(acceptedIn) || undefined }]
      : []),
    {
      key: "courier",
      label: t("warehouseOrderDetail.courier"),
      icon: Truck,
      value: order.shipmentChannelId > 0n ? <OrderCourierBadge channelId={order.shipmentChannelId} /> : undefined,
    },
    {
      key: "label",
      label: t("warehouseOrderDetail.labelFile"),
      icon: FileText,
      value: order.receipt?.documentId ? <ReceiptFile order={order} teamId={warehouseId} /> : undefined,
    },
  ];
  const parcelRest: ReturnFact[] = [
    {
      key: "buyer",
      label: t("returnDetail.buyer"),
      icon: UserRound,
      value:
        order.customerName || order.customerPhone ? (
          <Stack gap="0">
            {order.customerName && <Span>{order.customerName}</Span>}
            {order.customerPhone && (
              <Box fontWeight="normal">
                <CopyText value={order.customerPhone} />
              </Box>
            )}
          </Stack>
        ) : undefined,
    },
    {
      key: "address",
      label: t("orders.address"),
      icon: MapPin,
      full: true,
      value:
        address.length > 0 ? (
          <Stack gap="0" fontWeight="normal">
            {address.map((line) => (
              <Text key={line} wordBreak="break-word">
                {line}
              </Text>
            ))}
          </Stack>
        ) : undefined,
    },
  ];

  const info: ReturnFact[] = [
    { key: "created", label: t("orderDetail.info.createdAt"), icon: CalendarPlus, value: formatUnixDateTime(order.createdAtUnix) },
    {
      key: "ordered-at",
      label: t("orderDetail.info.platformCreatedAt"),
      icon: ShoppingBag,
      value: order.platformCreatedAtUnix > 0n ? formatUnixDateTime(order.platformCreatedAtUnix) : undefined,
    },
  ];
  const infoRest: ReturnFact[] = [
    { key: "seller", label: t("returnList.col.seller"), icon: Users, value: teamName(order.teamId) || undefined },
    {
      key: "shop",
      label: t("orders.shop"),
      icon: Store,
      value: (
        <Flex align="center" gap="2" minW="0" wrap="wrap">
          {shop && <MarketplaceBadge marketplace={shop.marketplace} />}
          <Text truncate minW="0">
            {shop?.name || t("warehouseOrderDetail.shopRef", { id: order.shopId.toString() })}
          </Text>
        </Flex>
      ),
    },
    {
      key: "typist",
      label: t("warehouseOrders.col.createdBy"),
      icon: UserRoundPen,
      value: typist ? (
        <UserItem size="xs" user={actors.data?.get(order.createdByUserId.toString()) ?? { name: typist, username: "", avatarUrl: "" }} />
      ) : undefined,
    },
    { key: "username", label: t("orders.buyerUsername"), icon: AtSign, value: order.buyerUsername || undefined },
  ];

  const testId = part === "info" ? "warehouse-order-info" : "warehouse-order-shipping";
  const [open, setOpen] = useState(false);
  const valueOf = (fact: ReturnFact) =>
    fact.value === undefined ? undefined : <Box data-testid={`warehouse-order-return-${fact.key}`}>{fact.value}</Box>;

  if (asList) {
    const facts = [
      ...(part === "info" ? [] : [...parcel, ...parcelRest]),
      ...(part === "parcel" ? [] : [...info, ...infoRest]),
    ];

    return (
      <Stack gap="3" separator={<StackSeparator />} data-testid={testId}>
        {facts.map((fact) => (
          <InfoFact key={fact.key} label={fact.label} icon={fact.icon}>
            {valueOf(fact)}
          </InfoFact>
        ))}
      </Stack>
    );
  }

  const lead = part === "parcel" ? parcel : part === "info" ? info : [...parcel, ...info];
  const rest = part === "parcel" ? parcelRest : part === "info" ? infoRest : [...parcelRest, ...infoRest];
  const grid = (facts: ReturnFact[]) => (
    <SimpleGrid columns={narrow ? 1 : { base: 1, sm: 2 }} gap="card">
      {facts.map((fact) => (
        <Fact key={fact.key} label={fact.label} full={fact.full}>
          {valueOf(fact)}
        </Fact>
      ))}
    </SimpleGrid>
  );

  return (
    <Stack gap="0" align="stretch" data-testid={testId}>
      {grid(lead)}

      <Collapsible.Root open={open} onOpenChange={(details) => setOpen(details.open)}>
        <Collapsible.Content>
          <Box pt="card" data-testid={`${testId}-more`}>
            {grid(rest)}
          </Box>
        </Collapsible.Content>
        <Collapsible.Trigger asChild>
          <Button variant="plain" size="xs" mt="3" px="0" h="auto" color="fg.muted" data-testid={`${testId}-toggle`}>
            <Icon as={open ? ChevronUp : ChevronDown} boxSize="4" />
            {t(open ? "warehouseOrderDetail.infoLess" : "warehouseOrderDetail.infoMore")}
          </Button>
        </Collapsible.Trigger>
      </Collapsible.Root>
    </Stack>
  );
}
