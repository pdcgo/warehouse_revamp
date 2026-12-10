import type { ReactNode } from "react";
import { Box, Card, Flex, Grid, SimpleGrid, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { TeamType } from "../../../gen/warehouse/team/v1/team_pb";
import { MarketplaceBadge } from "../../../components/badges/MarketplaceBadge";
import { CopyText } from "../../../components/chrome/CopyText";
import { TeamItem } from "../../../components/entity/TeamItem";
import { OrderCourierBadge } from "../../../features/orders/OrderCourierBadge";
import { useShopsByIds } from "../../../features/shops/queries";
// In the app's language and Jakarta time (a-date-speaks-the-apps-language) — "—" for a date that never happened.
import { formatUnixDate } from "../../../lib/datetime";

// THE RETURN BEING ACCEPTED, read-only, as Accept Delivery's info is (the-return-accept-is-accept-deliverys): two cards,
// WHOSE it is · THE PARCEL it came back in. Everything here is already on the order; the crew at the door reads it and
// types nothing.
//
//   Retur      #101                       Paket
//   Order ID   240901ABCD ⧉               Kurir           Nomor resi
//   Tim        ◯ Toko Melati              [J&T]           JX123… ⧉
//   Toko       [Shopee] Melati Official   Menunggu sejak
//                                        2 Des 2026
//
// "Who do I ask about this?" is the first question a short parcel produces, and the receipt is what finds the box.

/**
 * Since when the return has waited — the FIRST timeline row into `return`, as Retur's Menunggu dates a row (an order
 * claimed back twice keeps its first day); 0 when no row records it.
 */
export function waitingSince(order: Pick<Order, "timelineLogs">): bigint {
  let first = 0n;
  for (const log of order.timelineLogs) {
    if (log.status !== OrderStatus.RETURN || log.createdAtUnix <= 0n) continue;
    if (first === 0n || log.createdAtUnix < first) first = log.createdAtUnix;
  }

  return first;
}

export function ReturnAcceptInfo({
  order,
  seller,
  narrow = false,
}: {
  order: Order;
  /** The selling team, named — the page reads it once for the refusal and the borne-by sentence too. */
  seller: { name: string; imageUrl?: string };
  /** In the info column beside the lines — the cards one under another. */
  narrow?: boolean;
}) {
  const { t } = useTranslation();
  const shop = useShopsByIds({ shopIds: [order.shopId] }).data?.get(order.shopId.toString());
  const since = waitingSince(order);

  return (
    <SimpleGrid
      columns={narrow ? 1 : { base: 1, lg: 2 }}
      gap={narrow ? "section" : "card"}
      maxW={narrow ? undefined : "5xl"}
      alignItems="stretch"
      data-testid="return-accept-info"
    >
      {/* 1 — WHOSE, SIMPLY: the return's number, the marketplace's Order ID (copies), the team and the shop it was sold in. */}
      <Card.Root>
        <Card.Body>
          <Grid templateColumns="auto minmax(0, 1fr)" columnGap="card" rowGap="2" alignItems="center">
            <FactLabel>{t("picking.returnAccept.info.return")}</FactLabel>
            <Text fontSize="sm" fontWeight="bold" data-testid="return-accept-info-id">
              #{order.id.toString()}
            </Text>

            <FactLabel>{t("picking.returnAccept.info.orderId")}</FactLabel>
            <Box minW="0" fontSize="sm" data-testid="return-accept-info-ref">
              {order.orderExternalRefId ? <CopyText value={order.orderExternalRefId} /> : <Text color="fg.subtle">—</Text>}
            </Box>

            <FactLabel>{t("picking.returnAccept.info.team")}</FactLabel>
            <Box minW="0" data-testid="return-accept-info-team">
              <TeamItem
                size="xs"
                shape="full"
                team={{ teamId: order.teamId, teamName: seller.name, teamType: TeamType.SELLING, imageUrl: seller.imageUrl }}
              />
            </Box>

            <FactLabel>{t("picking.returnAccept.info.shop")}</FactLabel>
            <Flex align="center" gap="2" minW="0" wrap="wrap" fontSize="sm" data-testid="return-accept-info-shop">
              {shop && <MarketplaceBadge marketplace={shop.marketplace} />}
              <Text truncate minW="0">
                {shop?.name || `#${order.shopId}`}
              </Text>
            </Flex>
          </Grid>
        </Card.Body>
      </Card.Root>

      {/* 2 — THE PARCEL: the courier and the receipt that find the box, and since when it has been waiting — the date
          Retur's Menunggu tab reads (retur-dates-follow-the-tabs). */}
      <Card.Root>
        <Card.Body>
          <Stack gap="card">
            <Text fontSize="xs" fontWeight="bold" color="fg.muted">
              {t("picking.returnAccept.info.parcel")}
            </Text>

            <SimpleGrid columns={2} gap="card">
              <InfoField label={t("picking.returnAccept.info.courier")} testId="return-accept-info-courier">
                {order.shipmentChannelId > 0n ? <OrderCourierBadge channelId={order.shipmentChannelId} /> : "—"}
              </InfoField>
              <InfoField label={t("picking.returnAccept.info.tracking")} testId="return-accept-info-receipt">
                {order.receiptCode ? <CopyText value={order.receiptCode} /> : "—"}
              </InfoField>
              <InfoField label={t("picking.returnAccept.info.waiting")} testId="return-accept-info-waiting">
                {since > 0n ? formatUnixDate(since) : "—"}
              </InfoField>
            </SimpleGrid>
          </Stack>
        </Card.Body>
      </Card.Root>
    </SimpleGrid>
  );
}

function FactLabel({ children }: { children: ReactNode }) {
  return (
    <Text fontSize="xs" color="fg.muted">
      {children}
    </Text>
  );
}

function InfoField({ label, testId, children }: { label: string; testId: string; children: ReactNode }) {
  return (
    <Stack gap="0.5" minW="0">
      <Text fontSize="xs" color="fg.muted">
        {label}
      </Text>
      <Box fontSize="sm" data-testid={testId} wordBreak="break-word">
        {children}
      </Box>
    </Stack>
  );
}
