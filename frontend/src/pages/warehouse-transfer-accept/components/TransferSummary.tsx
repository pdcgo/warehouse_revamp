import { Box, Grid, SimpleGrid, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { ArrowLeftRight, NotebookText, Package } from "lucide-react";

import type { WarehouseTransfer } from "../../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { ShipmentChannelBadge } from "../../../components/badges/ShipmentChannelBadge";
import { CopyText } from "../../../components/chrome/CopyText";
import { Section } from "../../../components/chrome/DetailSection";
import { TeamItem } from "../../../components/entity/TeamItem";
import { UserItem } from "../../../components/entity/UserItem";
import { InfoField, InfoLabel } from "../../../features/receiving/InfoField";
import { useShipmentChannelsByIds } from "../../../features/shipment/queries";
import { useTeamsByIds } from "../../../features/teams/queries";
import { useTransferActors } from "../../../features/warehouseTransfer/queries";
import { formatUnixDate } from "../../../lib/datetime";

// THE TRANSFER BEING COUNTED, read-only — drawn as the restock's on its accept page (pages/restock-accept AcceptSummary):
// WHO it concerns (whose goods, which warehouse sent them, who opened it) · THE PARCEL it came in · ITS NOTE, only when
// it has one. Everything here is already on the record; the person at the door reads it and types nothing.
export function TransferSummary({
  transfer,
  narrow = false,
}: {
  transfer: WarehouseTransfer;
  /** In the info column beside the lines — the cards one under another. */
  narrow?: boolean;
}) {
  const { t } = useTranslation();

  const teams = useTeamsByIds({ ids: [transfer.teamId, transfer.fromWarehouseId] }).data;
  const owner = teams?.[transfer.teamId.toString()];
  const sender = teams?.[transfer.fromWarehouseId.toString()];
  const creator = useTransferActors([transfer.createdByUserId]).data?.get(transfer.createdByUserId.toString());
  const courier = useShipmentChannelsByIds([transfer.shipmentId]).data?.get(transfer.shipmentId.toString());

  return (
    <SimpleGrid
      columns={narrow ? 1 : { base: 1, lg: 2 }}
      gap={narrow ? "section" : "card"}
      maxW={narrow ? undefined : "5xl"}
      alignItems="stretch"
    >
      <Section
        icon={ArrowLeftRight}
        title={t("warehouseTransfer.detail.title", { id: transfer.id.toString() })}
        testId="accept-transfer"
      >
        <Grid templateColumns="auto minmax(0, 1fr)" columnGap="card" rowGap="2" alignItems="center">
          <InfoLabel>{t("restock.accept.summary.team")}</InfoLabel>
          <Box minW="0" data-testid="accept-team">
            <TeamItem
              size="xs"
              team={{
                teamId: transfer.teamId,
                teamName: owner?.name ?? t("restock.teamRef", { id: transfer.teamId.toString() }),
                teamType: owner?.type,
              }}
            />
          </Box>

          <InfoLabel>{t("warehouseTransfer.table.fromWarehouse")}</InfoLabel>
          <Box minW="0" data-testid="accept-from-warehouse">
            <TeamItem
              size="xs"
              team={{
                teamId: transfer.fromWarehouseId,
                teamName: sender?.name ?? t("warehouseTransfer.warehouseRef", { id: transfer.fromWarehouseId.toString() }),
                teamType: sender?.type,
              }}
            />
          </Box>

          <InfoLabel>{t("restock.accept.summary.raisedBy")}</InfoLabel>
          <Box minW="0" data-testid="accept-created-by">
            {creator ? (
              <UserItem size="xs" user={creator} />
            ) : (
              <Text fontSize="sm" color="fg.muted">
                {transfer.createdByUserId === 0n
                  ? "—"
                  : t("warehouseTransfer.table.userRef", { id: transfer.createdByUserId.toString() })}
              </Text>
            )}
          </Box>
        </Grid>
      </Section>

      <Section icon={Package} title={t("restock.accept.summary.parcel")} testId="accept-parcel">
        <SimpleGrid columns={2} gap="card">
          <InfoField
            label={t("restock.accept.summary.tracking")}
            value={transfer.receipt ? <CopyText value={transfer.receipt} testId="accept-receipt-value" /> : "—"}
            testId="accept-receipt"
          />
          <InfoField
            label={t("restock.accept.summary.courier")}
            value={<ShipmentChannelBadge channelId={transfer.shipmentId} channel={courier} />}
            testId="accept-courier-name"
          />
          <InfoField
            label={t("warehouseTransfer.table.shippedAt")}
            value={formatUnixDate(transfer.shippedAtUnix)}
            testId="accept-shipped-at"
          />
          {transfer.arrivedAtUnix > 0n && (
            <InfoField
              label={t("restock.accept.summary.signedFor")}
              value={formatUnixDate(transfer.arrivedAtUnix)}
              testId="accept-signed-for"
            />
          )}
        </SimpleGrid>
      </Section>

      {transfer.note !== "" && (
        <Box gridColumn={narrow ? undefined : { lg: "1 / -1" }} minW="0">
          <Section icon={NotebookText} title={t("restock.accept.summary.notes")} testId="accept-notes">
            <Text fontSize="sm" whiteSpace="pre-wrap" wordBreak="break-word">
              {transfer.note}
            </Text>
          </Section>
        </Box>
      )}
    </SimpleGrid>
  );
}
