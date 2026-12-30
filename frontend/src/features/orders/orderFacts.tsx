import type { ReactNode } from "react";
import { useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Box, Button, Collapsible, Flex, Icon, SimpleGrid, Span, Stack, StackSeparator, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import {
  AtSign,
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  FileText,
  MapPin,
  ShoppingBag,
  Store,
  Truck,
  UserRound,
  UserRoundPen,
  Users,
} from "lucide-react";

import type { Order } from "../../gen/warehouse/selling/v1/order_pb";
import type { PublicUser } from "../../gen/warehouse/user/v1/user_pb";
import { MarketplaceBadge } from "../../components/badges/MarketplaceBadge";
import { CopyText } from "../../components/chrome/CopyText";
import { Fact } from "../../components/chrome/DetailSection";
import { InfoFact } from "../../components/chrome/InfoFact";
import { UserItem } from "../../components/entity/UserItem";
import { formatUnixDateTime } from "../../lib/datetime";
import type { ShopNames } from "../shops/queries";
import { addressLines } from "./addressLines";
import { OrderCourierBadge } from "./OrderCourierBadge";
import { ReceiptFile } from "./ReceiptCard";

/** One fact of an order, as the warehouse's order page and its return page both draw it. */
export interface OrderFact {
  key: string;
  label: string;
  icon: LucideIcon;
  /** Absent — a dash. */
  value?: ReactNode;
  /** The grid's whole width, never clamped. */
  full?: boolean;
}

/**
 * WHAT AN ORDER SAYS OF ITSELF TO THE BUILDING — its parcel (courier, label file, buyer, address) and its record (when it
 * was written down and ordered, the team, the shop, who typed it in, the buyer's username). A page picks which it shows and
 * which it folds. No money: the building reads no seller's (the-two-ends-are-two-screens). The order id and the resi are
 * pills under the page's title, never facts here.
 */
export function orderFacts(
  t: TFunction,
  {
    order,
    teamId,
    sellerName,
    shop,
    typistName,
    typist,
  }: {
    order: Order;
    /** The team reading — the label file opens through the order as it. */
    teamId: bigint;
    sellerName: string;
    shop: ReturnType<ShopNames["get"]>;
    /** Who typed it in, by name — "" when nobody is recorded. */
    typistName: string;
    /** That person, for their picture, once read. */
    typist?: PublicUser;
  },
) {
  const address = addressLines(order.address);

  return {
    courier: {
      key: "courier",
      label: t("warehouseOrderDetail.courier"),
      icon: Truck,
      value: order.shipmentChannelId > 0n ? <OrderCourierBadge channelId={order.shipmentChannelId} /> : undefined,
    },
    label: {
      key: "label",
      label: t("warehouseOrderDetail.labelFile"),
      icon: FileText,
      value: order.receipt?.documentId ? <ReceiptFile order={order} teamId={teamId} /> : undefined,
    },
    buyer: {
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
    address: {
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
    created: {
      key: "created",
      label: t("orderDetail.info.createdAt"),
      icon: CalendarPlus,
      value: formatUnixDateTime(order.createdAtUnix),
    },
    orderedAt: {
      key: "ordered-at",
      label: t("orderDetail.info.platformCreatedAt"),
      icon: ShoppingBag,
      value: order.platformCreatedAtUnix > 0n ? formatUnixDateTime(order.platformCreatedAtUnix) : undefined,
    },
    seller: { key: "seller", label: t("returnList.col.seller"), icon: Users, value: sellerName || undefined },
    shop: {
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
    typist: {
      key: "typist",
      label: t("warehouseOrders.col.createdBy"),
      icon: UserRoundPen,
      value: typistName ? <UserItem size="xs" user={typist ?? { name: typistName, username: "", avatarUrl: "" }} /> : undefined,
    },
    username: { key: "username", label: t("orders.buyerUsername"), icon: AtSign, value: order.buyerUsername || undefined },
  } satisfies Record<string, OrderFact>;
}

/**
 * A SECTION'S FACTS — a grid in the section's card on a desktop, `rest` folded under *Lihat Selengkapnya*; on a phone a
 * list by icons with nothing folded, for the tab holds nothing else (the-phones-delivery-facts-are-a-list).
 *
 * Test ids: `<testId>`, `<testId>-more` (what is folded), `<testId>-toggle`; each value `<idPrefix>-<key>`.
 */
export function OrderFactSheet({
  lead,
  rest = [],
  narrow,
  asList,
  testId,
  idPrefix,
}: {
  lead: OrderFact[];
  rest?: OrderFact[];
  /** In a side column — one fact a row. */
  narrow: boolean;
  /** A phone's list — each fact by its icon, none folded. */
  asList: boolean;
  testId: string;
  idPrefix: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const valueOf = (fact: OrderFact) =>
    fact.value === undefined ? undefined : <Box data-testid={`${idPrefix}-${fact.key}`}>{fact.value}</Box>;

  if (asList) {
    return (
      <Stack gap="3" separator={<StackSeparator />} data-testid={testId}>
        {[...lead, ...rest].map((fact) => (
          <InfoFact key={fact.key} label={fact.label} icon={fact.icon}>
            {valueOf(fact)}
          </InfoFact>
        ))}
      </Stack>
    );
  }

  const grid = (facts: OrderFact[]) => (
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

      {rest.length > 0 && (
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
      )}
    </Stack>
  );
}
