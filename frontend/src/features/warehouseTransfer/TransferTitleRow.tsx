import type { ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Flex, HStack, Heading, Icon, IconButton, Stack } from "@chakra-ui/react";
import { ArrowLeft } from "lucide-react";

import type { WarehouseTransfer } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";

// A TRANSFER PAGE'S TITLE ROW — the restock page's shape (RestockTitleRow), led by the transfer's NUMBER: it has one from
// the start, while the tracking number exists only once the box is shipped. That one sits under it, to copy:
//
//   ←  Transfer #603   [Dikirim] [Keluar]                                     [⊡ Tandai Tiba] [✓ Terima]
//      Resi JNE7788990011 ⧉
//
// Both transfer pages' — the warehouse's and the selling team's, each passing its own badges and acts. Drawn twice: as the
// page's title, and as the sticky bar once that title has scrolled behind it.
export function TransferTitleRow({
  stuck,
  transfer,
  onBack,
  titleRef,
  badges,
  actions,
  badgesUnder = false,
}: {
  /** The bar's copy — smaller, without the page's test ids. */
  stuck: boolean;
  transfer: WarehouseTransfer;
  onBack: () => void;
  /** The page's own row — what useStickyTitle watches. Ignored on the bar's copy. */
  titleRef?: RefObject<HTMLDivElement>;
  badges: ReactNode;
  actions: ReactNode;
  /** The badges on a line of their own, under the resi — a phone's. */
  badgesUnder?: boolean;
}) {
  const { t } = useTranslation();
  const id = (base: string) => (stuck ? undefined : base);
  const back = t("warehouseTransfer.detail.back");

  return (
    <Flex ref={stuck ? undefined : titleRef} align="center" gap={stuck ? "2" : { base: "2", md: "card" }} minW="0">
      <IconButton
        size="sm"
        variant="ghost"
        flexShrink={0}
        aria-label={back}
        title={back}
        data-testid={stuck ? "transfer-detail-sticky-back" : "transfer-detail-back"}
        onClick={onBack}
      >
        <Icon as={ArrowLeft} boxSize="4" />
      </IconButton>

      <Stack gap={stuck ? "0" : "1"} minW="0" flex="1">
        <HStack gap="2" minW="0" wrap={stuck ? "nowrap" : "wrap"}>
          <Heading size={stuck ? "md" : "lg"} minW="0" truncate data-testid={id("transfer-detail-title")}>
            {t("warehouseTransfer.detail.title", { id: transfer.id.toString() })}
          </Heading>
          {!badgesUnder && badges}
        </HStack>


        {badgesUnder && (
          <HStack gap="2" wrap="wrap">
            {badges}
          </HStack>
        )}
      </Stack>

      {actions}
    </Flex>
  );
}
