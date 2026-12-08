import { Box, HStack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { StorefrontMark } from "../../../components/StorefrontMark";
import type { PanelShop } from "../shopUsername";

/**
 * THE PANEL'S TITLE (*The side panel's title is the shop's Shopee username*,
 * docs/technical/frontend/san_warehouse_extension_decision.md): the storefront mark, then the shop signed in to Seller
 * Centre by its Shopee username — the shop's name on hover, else the username again. While it is not known — the
 * read running, not signed in to Seller Centre, the worker failing — the extension's name, as before, with no error
 * (`data-shop` says which). A long username is cut with …: the mark keeps its 20px, and the header's language switch
 * and Settings keep their places. Settings' own title is the header's other branch, not this.
 */
export function ShopTitle({ shop }: { shop: PanelShop | undefined }) {
  const { t } = useTranslation();

  return (
    <HStack gap="2" color="brand.solid" minW="0">
      {/* The mark never gives way, only the title does: in a box of its own it keeps its 20px (straight in the row, the
          svg shrank to 14px beside a long username). */}
      <Box display="flex">
        <StorefrontMark size={20} />
      </Box>
      <Text
        fontSize="sm"
        fontWeight="bold"
        truncate
        title={shop === undefined ? undefined : (shop.shopName ?? shop.username)}
        data-testid="swx-panel-title"
        data-shop={shop === undefined ? "unknown" : "known"}
      >
        {shop === undefined ? t("swx:name") : shop.username}
      </Text>
    </HStack>
  );
}
