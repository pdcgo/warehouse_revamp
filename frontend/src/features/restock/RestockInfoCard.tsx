import { Box, Flex, Grid, HStack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { BrandLogo } from "../../components/badges/BrandLogo";
import { ShipmentChannelBadge } from "../../components/badges/ShipmentChannelBadge";
import { CopyText } from "../../components/chrome/CopyText";
import type { RestockRequest } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { useShipmentChannelsByIds } from "../shipment/queries";
import { useTeamsByIds } from "../teams/queries";

// WHICH RESTOCK THIS IS, AT A GLANCE — a grey card of what the box is, for a dialog that acts on the box from a list
// row: Tandai Tiba (the-tandai-tiba-dialog-shows-the-restock). Ubah Tag edits something ON the restock and draws the
// shorter RestockIdentityCard instead (the-ubah-tag-popup-shows-the-restock).
//
//   ╭───────────────────────────────────────────╮
//   │ Dari                          Toko Melati │   ← the warehouse reads who sent it; the selling team, where to
//   │ Kurir                        [JNE] JNE    │   ← the courier's logo, then its name
//   │ Resi                     JNE0123456789 ⧉  │   ← copyable; *Tanpa resi* when there is none
//   │ Produk                 3 produk · 64 pcs  │
//   ╰───────────────────────────────────────────╯
//
// DRAWN AS THE OWNER'S PICTURE (2026-12-16: *"infonya restok di tandai tiba buat seperti di gambar"*,
// the-tandai-tiba-restock-info-is-drawn-as-the-picture): a grey ground and no border, each fact's label at the left and
// its value at the right, bold — the team by name alone, no picture. The courier and the resi are each their own row
// (owner: *"bedakan kurir dan resinya"*). The team and the courier are name lookups (`referenceQuery`) — the lists' own
// reads have cached them already.

export function RestockInfoCard({
  request,
  side,
  testId,
}: {
  request: RestockRequest;
  /** Whose list it is: the warehouse reads the team it is FROM, the selling team the warehouse it goes TO. */
  side: "warehouse" | "selling";
  /** The prefix of the card's test ids — `<testId>`, `-team`, `-courier`, `-receipt`, `-receipt-value`, `-products`. None: no ids (a copy drawn only for its height). */
  testId?: string;
}) {
  const { t } = useTranslation();
  const teamId = side === "warehouse" ? request.requestingTeamId : request.warehouseId;
  const team = useTeamsByIds({ ids: [teamId] }).data?.[teamId.toString()];
  const courier = useShipmentChannelsByIds([request.shipmentId]).data?.get(request.shipmentId.toString());
  const units = request.items.reduce((sum, item) => sum + item.count, 0n);
  const id = (part: string) => (testId ? `${testId}${part}` : undefined);

  return (
    <Box bg="bg.muted" borderRadius="l2" px="4" py="3" fontSize="sm" data-testid={id("")}>
      <Grid templateColumns="auto minmax(0, 1fr)" columnGap="4" rowGap="3" alignItems="center">
        <Text color="fg.muted">{side === "warehouse" ? t("restock.table.from") : t("restock.table.warehouse")}</Text>
        <Text fontWeight="bold" textAlign="end" truncate data-testid={id("-team")}>
          {team?.name ?? t("restock.teamRef", { id: teamId.toString() })}
        </Text>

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
            <ShipmentChannelBadge channelId={request.shipmentId} channel={courier} />
          )}
        </Flex>

        <Text color="fg.muted">{t("restock.actions.sign.factReceipt")}</Text>
        <Flex justify="flex-end" minW="0" fontWeight="bold" data-testid={id("-receipt")}>
          {request.receipt ? (
            <CopyText value={request.receipt} testId={id("-receipt-value")} />
          ) : (
            <Text color="fg.muted" fontWeight="normal">
              {t("restock.actions.sign.noReceipt")}
            </Text>
          )}
        </Flex>

        <Text color="fg.muted">{t("restock.actions.sign.factProducts")}</Text>
        <Text fontWeight="bold" textAlign="end" data-testid={id("-products")}>
          {t("restock.actions.sign.productsLine", { count: request.items.length, units: units.toString() })}
        </Text>
      </Grid>
    </Box>
  );
}
