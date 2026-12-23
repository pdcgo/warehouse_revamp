import type { ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Flex, HStack, Heading, Icon, IconButton, Stack } from "@chakra-ui/react";
import { ArrowLeft } from "lucide-react";

import type { CustomShipment } from "./customShipments";

// A PARCEL PAGE'S TITLE ROW — the transfer page's shape, led by the parcel's number:
//
//   ←  Paket #801   [Diminta] [Sampel]                                  [Ambil] [Barang Tidak Ketemu]
//
// Both parcel pages' — the warehouse's and the selling team's, each passing its own acts. Drawn twice: as the page's title, and as the sticky bar once that title has scrolled behind it.
export function ParcelTitleRow({
  stuck,
  shipment,
  title,
  prefix = "custom-shipment",
  onBack,
  titleRef,
  badges,
  actions,
  badgesUnder = false,
}: {
  stuck: boolean;
  shipment: Pick<CustomShipment, "id">;
  /** What the page calls the record — *Paket #801* when left out. */
  title?: string;
  /** The test ids' prefix. */
  prefix?: string;
  onBack: () => void;
  titleRef?: RefObject<HTMLDivElement>;
  badges: ReactNode;
  actions: ReactNode;
  /** The badges on a line of their own — a phone's. */
  badgesUnder?: boolean;
}) {
  const { t } = useTranslation();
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
        data-testid={stuck ? `${prefix}-sticky-back` : `${prefix}-back`}
        onClick={onBack}
      >
        <Icon as={ArrowLeft} boxSize="4" />
      </IconButton>

      <Stack gap={stuck ? "0" : "1"} minW="0" flex="1">
        <HStack gap="2" minW="0" wrap={stuck ? "nowrap" : "wrap"}>
          <Heading size={stuck ? "md" : "lg"} minW="0" truncate data-testid={id(`${prefix}-title`)}>
            {title ?? t("customShipment.detail.title", { id: shipment.id.toString() })}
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
