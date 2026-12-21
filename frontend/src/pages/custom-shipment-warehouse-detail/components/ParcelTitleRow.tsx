import type { ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Box, Flex, HStack, Heading, Icon, IconButton, Span, Stack } from "@chakra-ui/react";
import { ArrowLeft } from "lucide-react";

import { CopyText } from "../../../components/chrome/CopyText";
import type { CustomShipment } from "../../../features/customShipment/customShipments";

// THE PARCEL PAGE'S TITLE ROW — the transfer page's shape, led by the parcel's number; its resi under it, to copy:
//
//   ←  Paket #801   [Diminta] [Sampel]                                  [Ambil] [Barang Tidak Ketemu]
//      Resi JNE7788990011 ⧉
//
// Drawn twice: as the page's title, and as the sticky bar once that title has scrolled behind it.
export function ParcelTitleRow({
  stuck,
  shipment,
  onBack,
  titleRef,
  badges,
  actions,
  badgesUnder = false,
}: {
  stuck: boolean;
  shipment: CustomShipment;
  onBack: () => void;
  titleRef?: RefObject<HTMLDivElement>;
  badges: ReactNode;
  actions: ReactNode;
  /** The badges on a line of their own — a phone's. */
  badgesUnder?: boolean;
}) {
  const { t } = useTranslation();
  const resi = shipment.resi.trim();
  const id = (base: string) => (stuck ? undefined : base);
  const back = t("customShipment.detail.backToQueue");

  return (
    <Flex ref={stuck ? undefined : titleRef} align="center" gap={stuck ? "2" : { base: "2", md: "card" }} minW="0">
      <IconButton
        size="sm"
        variant="ghost"
        flexShrink={0}
        aria-label={back}
        title={back}
        data-testid={stuck ? "custom-shipment-sticky-back" : "custom-shipment-back"}
        onClick={onBack}
      >
        <Icon as={ArrowLeft} boxSize="4" />
      </IconButton>

      <Stack gap={stuck ? "0" : "1"} minW="0" flex="1">
        <HStack gap="2" minW="0" wrap={stuck ? "nowrap" : "wrap"}>
          <Heading size={stuck ? "md" : "lg"} minW="0" truncate data-testid={id("custom-shipment-title")}>
            {t("customShipment.detail.title", { id: shipment.id.toString() })}
          </Heading>
          {!badgesUnder && badges}
        </HStack>

        {resi !== "" && (
          <HStack gap="1.5" fontSize="sm" color="fg.muted" minW="0">
            <Span fontSize="xs" flexShrink={0}>
              {t("restock.table.receiptLabel")}
            </Span>
            <Box minW="0">
              <CopyText value={resi} mono maxW={stuck ? "12rem" : "full"} testId={id("custom-shipment-resi-copy")} />
            </Box>
          </HStack>
        )}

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
