import { Fragment } from "react";
import type { ReactNode } from "react";
import { Box, Flex, Grid, HStack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { BrandLogo } from "../../components/badges/BrandLogo";
import { ShipmentChannelBadge } from "../../components/badges/ShipmentChannelBadge";
import { CopyText } from "../../components/chrome/CopyText";
import { useShipmentChannelsByIds } from "../shipment/queries";

// WHAT A BOX IS, AT A GLANCE — the grey card RestockInfoCard and the reshipping's InboundInfoCard are drawn on: whose it is
// first (each caller's own facts), then the courier, the resi and how much is in it.
export function BoxInfoCard({
  facts,
  channelId,
  receipt,
  products,
  units,
  testId,
}: {
  /** The box's own facts, first — each its label at the left and its value, bold, at the right. */
  facts: { part: string; label: string; value: ReactNode }[];
  channelId: bigint;
  receipt: string;
  products: number;
  units: bigint;
  /** The prefix of the card's test ids. None: no ids (a copy drawn only for its height). */
  testId?: string;
}) {
  const { t } = useTranslation();
  const courier = useShipmentChannelsByIds([channelId]).data?.get(channelId.toString());
  const id = (part: string) => (testId ? `${testId}${part}` : undefined);

  return (
    <Box bg="bg.muted" borderRadius="l2" px="4" py="3" fontSize="sm" data-testid={id("")}>
      <Grid templateColumns="auto minmax(0, 1fr)" columnGap="4" rowGap="3" alignItems="center">
        {facts.map((fact) => (
          <Fragment key={fact.part}>
            <Text color="fg.muted">{fact.label}</Text>
            <Text fontWeight="bold" textAlign="end" truncate data-testid={id(`-${fact.part}`)}>
              {fact.value}
            </Text>
          </Fragment>
        ))}

        <Text color="fg.muted">{t("restock.actions.sign.factCourier")}</Text>
        <Flex justify="flex-end" minW="0" data-testid={id("-courier")}>
          {courier && !courier.isDeleted ? (
            // The logo before the name, as every courier is drawn (a-marketplace-and-a-courier-carry-their-logo) — no
            // badge round it here.
            <HStack gap="1.5" minW="0">
              <BrandLogo courier={courier.code} />
              <Text truncate>{courier.name}</Text>
            </HStack>
          ) : (
            // None, not known yet or deleted — the badge says which.
            <ShipmentChannelBadge channelId={channelId} channel={courier} />
          )}
        </Flex>

        <Text color="fg.muted">{t("restock.actions.sign.factReceipt")}</Text>
        <Flex justify="flex-end" minW="0" fontWeight="bold" data-testid={id("-receipt")}>
          {receipt ? (
            <CopyText value={receipt} testId={id("-receipt-value")} />
          ) : (
            <Text color="fg.muted" fontWeight="normal">
              {t("restock.actions.sign.noReceipt")}
            </Text>
          )}
        </Flex>

        <Text color="fg.muted">{t("restock.actions.sign.factProducts")}</Text>
        <Text fontWeight="bold" textAlign="end" data-testid={id("-products")}>
          {t("restock.actions.sign.productsLine", { count: products, units: units.toString() })}
        </Text>
      </Grid>
    </Box>
  );
}
