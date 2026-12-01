import { useTranslation } from "react-i18next";
import { Box, Card, Flex, Stack, Text } from "@chakra-ui/react";

import { TeamType } from "../../../gen/warehouse/team/v1/team_pb";
import type { Marketplace } from "../../../gen/warehouse/marketplace/v1/marketplace_pb";
import { MarketplaceBadge } from "../../../components/badges/MarketplaceBadge";
import { CopyText } from "../../../components/chrome/CopyText";
import { TeamItem } from "../../../components/entity/TeamItem";
import { useShopsByIds } from "../../../features/shops/queries";
import { useTeamsByIds } from "../../../features/teams/queries";

/**
 * THE TWO PARTIES OF AN ORDER, NAMED — the shop it was sold in (across teams, the warehouse list's own ShopByIds read) and
 * the selling team. Each one batched read, a label; the page asks it once and the card and the sticky bar read the answer.
 */
export function useOrderParties(order: { shopId: bigint; teamId: bigint } | null | undefined) {
  const shops = useShopsByIds({ shopIds: order ? [order.shopId] : [] });
  const sellers = useTeamsByIds({ ids: order ? [order.teamId] : [] });

  return {
    shop: order ? shops.data?.get(order.shopId.toString()) : undefined,
    seller: order ? sellers.data?.[order.teamId.toString()] : undefined,
  };
}

// WHOSE PARCEL IT IS, AS ONE CARD (a-detail-leads-with-its-subject-card) — the shop it was sold in with its marketplace
// and the marketplace's Order ID, which copies; the selling team beside it at the same size, as *Penjual*, no type badge
// (a-team-of-a-known-type-shows-no-badge); on a phone under it. The warehouse's order page leads with it.
//
// Test ids, from `prefix`: `<prefix>-subject`, `<prefix>-shop`, `<prefix>-seller`.
export function WarehouseOrderSubject({
  prefix,
  order,
  shop,
  seller,
  isMobile,
}: {
  prefix: string;
  order: { shopId: bigint; teamId: bigint; orderExternalRefId: string };
  shop?: { name: string; marketplace: Marketplace };
  seller?: { name: string; imageUrl: string };
  isMobile: boolean;
}) {
  const { t } = useTranslation();

  return (
    <Card.Root data-testid={`${prefix}-subject`}>
      <Card.Body>
        <Flex direction={isMobile ? "column" : "row"} align={isMobile ? "stretch" : "center"} gap="card">
          <Stack gap="1" flex="1" minW="0" data-testid={`${prefix}-shop`}>
            <Flex align="center" gap="2" minW="0" wrap="wrap">
              {shop && <MarketplaceBadge marketplace={shop.marketplace} />}
              <Text fontSize="lg" fontWeight="bold" truncate minW="0">
                {shop?.name || t("warehouseOrderDetail.shopRef", { id: order.shopId.toString() })}
              </Text>
            </Flex>
            <Flex align="center" gap="1.5" fontSize="sm" color="fg.muted" minW="0">
              <Text>{t("warehouseOrderDetail.orderRef")}</Text>
              {order.orderExternalRefId ? (
                <CopyText value={order.orderExternalRefId} />
              ) : (
                <Text color="fg.subtle">—</Text>
              )}
            </Flex>
          </Stack>
          <Box
            data-testid={`${prefix}-seller`}
            minW="0"
            flexShrink={0}
            {...(isMobile
              ? { borderTopWidth: "1px", pt: "card" }
              : { borderStartWidth: "1px", ps: "section", minW: "16rem" })}
          >
            <TeamItem
              size={isMobile ? "md" : "lg"}
              caption={t("warehouseOrderDetail.seller")}
              team={{
                teamId: order.teamId,
                teamName: seller?.name,
                teamType: TeamType.SELLING,
                imageUrl: seller?.imageUrl,
              }}
            />
          </Box>
        </Flex>
      </Card.Body>
    </Card.Root>
  );
}
