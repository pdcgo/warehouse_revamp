import { Box, Flex, Grid, SimpleGrid, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { NotebookText, Package, Undo2 } from "lucide-react";

import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { TeamType } from "../../../gen/warehouse/team/v1/team_pb";
import { MarketplaceBadge } from "../../../components/badges/MarketplaceBadge";
import { CopyText } from "../../../components/chrome/CopyText";
import { Section } from "../../../components/chrome/DetailSection";
import { TeamItem } from "../../../components/entity/TeamItem";
import { OrderCourierBadge } from "../../../features/orders/OrderCourierBadge";
import { waitingSince } from "../../../features/orders/returnDates";
import { OrderNotes } from "../../../features/orders/OrderNotes";
import { InfoField, InfoLabel } from "../../../features/receiving/InfoField";
import { useShopsByIds } from "../../../features/shops/queries";
// In the app's language and Jakarta time (a-date-speaks-the-apps-language) — "—" for a date that never happened.
import { formatUnixDate } from "../../../lib/datetime";

// THE RETURN BEING COUNTED IN, read-only, as Accept Delivery's info is (the-return-accept-is-accept-deliverys): three
// cards, each titled as the detail pages' sections are — WHOSE it is · THE PARCEL it came back in · WHAT WAS NOTED.
// Everything here is already on the order; the crew at the door reads it and types nothing.
//
//   ↩ Retur #101                         ▣ Paket
//   Order ID   240901ABCD ⧉              Nomor resi       Kurir
//   Tim        ◯ Toko Melati             JX123… ⧉         [J&T]
//   Toko       [Shopee] Melati Official  Menunggu sejak
//                                        2 Des 2026
//   ▤ Catatan — the order's own, newest first
//
// "Who do I ask about this?" is the first question a short parcel produces, and the receipt is what finds the box.
export function ReturnAcceptInfo({
  order,
  warehouseId,
  seller,
  narrow = false,
}: {
  order: Order;
  /** The warehouse counting it in — the team the notes are read as. */
  warehouseId: bigint;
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
      <Section
        icon={Undo2}
        title={
          <>
            {t("picking.returnAccept.info.return")}{" "}
            <Text as="span" data-testid="return-accept-info-id">
              #{order.id.toString()}
            </Text>
          </>
        }
        testId="return-accept-info-return"
      >
        <Grid templateColumns="auto minmax(0, 1fr)" columnGap="card" rowGap="2" alignItems="center">
          <InfoLabel>{t("picking.returnAccept.info.orderId")}</InfoLabel>
          <Box minW="0" fontSize="sm" data-testid="return-accept-info-ref">
            {order.orderExternalRefId ? <CopyText value={order.orderExternalRefId} /> : "—"}
          </Box>

          <InfoLabel>{t("picking.returnAccept.info.team")}</InfoLabel>
          <Box minW="0" data-testid="return-accept-info-team">
            <TeamItem
              size="xs"
              team={{ teamId: order.teamId, teamName: seller.name, teamType: TeamType.SELLING, imageUrl: seller.imageUrl }}
            />
          </Box>

          <InfoLabel>{t("picking.returnAccept.info.shop")}</InfoLabel>
          <Flex align="center" gap="2" minW="0" wrap="wrap" fontSize="sm" data-testid="return-accept-info-shop">
            {shop && <MarketplaceBadge marketplace={shop.marketplace} />}
            <Text truncate minW="0">
              {shop?.name || `#${order.shopId}`}
            </Text>
          </Flex>
        </Grid>
      </Section>

      {/* The courier and the receipt that find the box, and since when it has been waiting — the date Retur's Menunggu tab
          reads (retur-dates-follow-the-tabs). */}
      <Section icon={Package} title={t("picking.returnAccept.info.parcel")} testId="return-accept-info-parcel">
        <SimpleGrid columns={2} gap="card" fontSize="sm">
          <InfoField
            label={t("picking.returnAccept.info.tracking")}
            value={order.receiptCode ? <CopyText value={order.receiptCode} /> : "—"}
            testId="return-accept-info-receipt"
          />
          <InfoField
            label={t("picking.returnAccept.info.courier")}
            value={order.shipmentChannelId > 0n ? <OrderCourierBadge channelId={order.shipmentChannelId} /> : "—"}
            testId="return-accept-info-courier"
          />
          <InfoField
            label={t("picking.returnAccept.info.waiting")}
            value={since > 0n ? formatUnixDate(since) : "—"}
            testId="return-accept-info-waiting"
          />
        </SimpleGrid>
      </Section>

      {/* The order's notes, read here and added to on the return's own page. */}
      <Box gridColumn={narrow ? undefined : { lg: "1 / -1" }} minW="0">
        <Section icon={NotebookText} title={t("restock.accept.summary.notes")} testId="return-accept-info-notes">
          <OrderNotes
            order={order}
            warehouseId={warehouseId}
            dateOrder="newest"
            phone={false}
            hint={t("returnDetail.notesHint")}
            placeholder={t("returnDetail.notePlaceholder")}
            readOnly
          />
        </Section>
      </Box>
    </SimpleGrid>
  );
}
