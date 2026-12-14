import { useShopsByIds } from "../../features/shops/queries";
import { useTeamsByIds } from "../../features/teams/queries";

/**
 * THE TWO PARTIES OF AN ORDER, NAMED — the shop it was sold in (across teams, the warehouse list's own ShopByIds read) and
 * the selling team. Each one batched read, a label; the page asks it once, and Info and the sticky bar read the answer.
 */
export function useOrderParties(order: { shopId: bigint; teamId: bigint } | null | undefined) {
  const shops = useShopsByIds({ shopIds: order ? [order.shopId] : [] });
  const sellers = useTeamsByIds({ ids: order ? [order.teamId] : [] });

  return {
    shop: order ? shops.data?.get(order.shopId.toString()) : undefined,
    seller: order ? sellers.data?.[order.teamId.toString()] : undefined,
  };
}
