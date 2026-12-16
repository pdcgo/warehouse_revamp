import type { ReactNode } from "react";
import { Box, Flex, Grid, Separator, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { ShipmentChannelBadge } from "../../components/badges/ShipmentChannelBadge";
import { CopyText } from "../../components/chrome/CopyText";
import { TeamItem } from "../../components/entity/TeamItem";
import type { RestockRequest } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { useShipmentChannelsByIds } from "../shipment/queries";
import { useTeamsByIds } from "../teams/queries";

// WHICH RESTOCK THIS IS, AT A GLANCE — a muted card of what the box is, for a dialog that acts on the box from a list
// row: Tandai Tiba (the-tandai-tiba-dialog-shows-the-restock). Ubah Tag edits something ON the restock and draws the
// shorter RestockIdentityCard instead (the-ubah-tag-popup-shows-the-restock).
//
//   ╭───────────────────────────────────────────╮
//   │ Dari        [TM] Toko Melati              │   ← the warehouse reads who sent it; the selling team, where to
//   │ Kurir       [JNE]                         │
//   │ Resi        JNE0123456789 ⧉               │   ← copyable; *Tanpa resi* when there is none
//   │ Produk      3 produk · 64 pcs             │
//   │ ───────────────────────────────────────── │
//   │ the dialog's own foot (children)          │
//   ╰───────────────────────────────────────────╯
//
// The courier and the resi are each their own row (owner: *"bedakan kurir dan resinya"*). The team and the courier are
// name lookups (`referenceQuery`) — the lists' own reads have cached them already.

export function RestockInfoCard({
  request,
  side,
  children,
  testId,
}: {
  request: RestockRequest;
  /** Whose list it is: the warehouse reads the team it is FROM, the selling team the warehouse it goes TO. */
  side: "warehouse" | "selling";
  /** The dialog's own foot, under a line. */
  children?: ReactNode;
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
    <Box bg="bg.muted" borderWidth="1px" borderColor="border" borderRadius="l2" px="4" py="3" fontSize="sm" data-testid={id("")}>
      <Grid templateColumns="auto 1fr" columnGap="4" rowGap="2" alignItems="center">
        <Text color="fg.muted">{side === "warehouse" ? t("restock.table.from") : t("restock.table.warehouse")}</Text>
        <Box minW="0" data-testid={id("-team")}>
          <TeamItem
            size="xs"
            team={{
              teamName: team?.name ?? t("restock.teamRef", { id: teamId.toString() }),
              teamType: team?.type,
              teamId,
              imageUrl: team?.imageUrl,
            }}
          />
        </Box>

        <Text color="fg.muted">{t("restock.actions.sign.factCourier")}</Text>
        <Flex align="center" minW="0" data-testid={id("-courier")}>
          <ShipmentChannelBadge channelId={request.shipmentId} channel={courier} />
        </Flex>

        <Text color="fg.muted">{t("restock.actions.sign.factReceipt")}</Text>
        <Flex align="center" minW="0" data-testid={id("-receipt")}>
          {request.receipt ? (
            <CopyText value={request.receipt} mono testId={id("-receipt-value")} />
          ) : (
            <Text color="fg.muted">{t("restock.actions.sign.noReceipt")}</Text>
          )}
        </Flex>

        <Text color="fg.muted">{t("restock.actions.sign.factProducts")}</Text>
        <Text fontWeight="bold" data-testid={id("-products")}>
          {t("restock.actions.sign.productsLine", { count: request.items.length, units: units.toString() })}
        </Text>

      </Grid>

      {children && (
        <>
          <Separator my="3" />
          {children}
        </>
      )}
    </Box>
  );
}
