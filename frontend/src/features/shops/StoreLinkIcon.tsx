import type { MouseEvent } from "react";
import { Icon, Link } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { ExternalLink } from "lucide-react";
import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import type { Shop } from "../../gen/warehouse/selling/v1/selling_pb";
import { marketplaceLabel } from "../../components/badges/MarketplaceBadge";

/**
 * The ↗ that opens a shop's storefront in a NEW TAB (`noopener noreferrer`: the marketplace's page gets no handle on
 * ours). Draw it only for a shop WITH a link — the list's name cell decides (a-shop-has-an-optional-url). Its words —
 * *Open the store on Shopee* — are its label and its tooltip.
 *
 * ⚠ IT STOPS THE ROW'S OPEN, as CopyText and the tracking link do: a shops row (and a phone's block) opens the shop's page
 * on a click, and the link must open the store alone.
 */
export function StoreLinkIcon({ shop, testId }: { shop: Shop; testId?: string }) {
  const { t } = useTranslation();

  const named = shop.marketplace !== Marketplace.OTHER && shop.marketplace !== Marketplace.UNSPECIFIED;
  const label = named
    ? t("shops.openStore", { marketplace: marketplaceLabel(shop.marketplace) })
    : t("shops.openStoreAny");

  return (
    <Link
      href={shop.url}
      target="_blank"
      rel="noopener noreferrer"
      colorPalette="brand"
      flexShrink={0}
      aria-label={label}
      title={label}
      data-testid={testId}
      onClick={(event: MouseEvent) => event.stopPropagation()}
    >
      <Icon as={ExternalLink} boxSize="3.5" />
    </Link>
  );
}
