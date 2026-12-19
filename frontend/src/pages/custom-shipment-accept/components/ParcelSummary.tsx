import { Box, Grid, Link, SimpleGrid, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Package, PackageOpen } from "lucide-react";

import { ShipmentChannelBadge } from "../../../components/badges/ShipmentChannelBadge";
import { CopyText } from "../../../components/chrome/CopyText";
import { Section } from "../../../components/chrome/DetailSection";
import { TeamItem } from "../../../components/entity/TeamItem";
import { InfoField, InfoLabel } from "../../../features/receiving/InfoField";
import type { InboundParcel } from "../../../features/restockResolution/resolutions";
import { useShipmentChannelsByIds } from "../../../features/shipment/queries";
import { useTeamDetail } from "../../../features/teams/queries";
import { formatUnixDate } from "../../../lib/datetime";

// THE PARCEL BEING COUNTED, read-only — drawn as the restock's and the transfer's on their accept pages: WHO it concerns
// (whose goods, which supplier sent them, the restock it settles) · THE PARCEL it came in.
export function ParcelSummary({ parcel, narrow = false }: { parcel: InboundParcel; narrow?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const owner = useTeamDetail({ teamId: parcel.teamId, enabled: parcel.teamId > 0n });
  const courier = useShipmentChannelsByIds([parcel.shipmentChannelId]).data?.get(parcel.shipmentChannelId.toString());

  return (
    <SimpleGrid
      columns={narrow ? 1 : { base: 1, lg: 2 }}
      gap={narrow ? "section" : "card"}
      maxW={narrow ? undefined : "5xl"}
      alignItems="stretch"
    >
      <Section
        icon={PackageOpen}
        title={t("restockResolution.inbound.title", { id: parcel.id.toString() })}
        testId="accept-inbound"
      >
        <Grid templateColumns="auto minmax(0, 1fr)" columnGap="card" rowGap="2" alignItems="center">
          <InfoLabel>{t("restock.accept.summary.team")}</InfoLabel>
          <Box minW="0" data-testid="accept-team">
            <TeamItem
              size="xs"
              team={{
                teamId: parcel.teamId,
                teamName: owner.data?.name ?? t("restock.teamRef", { id: parcel.teamId.toString() }),
                teamType: owner.data?.type,
              }}
            />
          </Box>

          <InfoLabel>{t("restockResolution.inbound.from")}</InfoLabel>
          <Text fontSize="sm" data-testid="accept-supplier">
            {parcel.supplierName || t("restockResolution.inbound.supplierUnknown")}
          </Text>

          <InfoLabel>{t("restockResolution.inbound.forLabel")}</InfoLabel>
          <Box minW="0">
            <Link
              fontSize="sm"
              colorPalette="brand"
              data-testid="accept-restock"
              onClick={() => navigate(`/inventories/restock/${parcel.restockId}`)}
            >
              {t("restockResolution.inbound.restockRef", { id: parcel.restockId.toString() })}
            </Link>
          </Box>
        </Grid>
      </Section>

      <Section icon={Package} title={t("restock.accept.summary.parcel")} testId="accept-parcel">
        <SimpleGrid columns={2} gap="card">
          <InfoField
            label={t("restock.accept.summary.tracking")}
            value={parcel.resi ? <CopyText value={parcel.resi} testId="accept-receipt-value" /> : "—"}
            testId="accept-receipt"
          />
          <InfoField
            label={t("restock.accept.summary.courier")}
            value={<ShipmentChannelBadge channelId={parcel.shipmentChannelId} channel={courier} />}
            testId="accept-courier-name"
          />
          <InfoField label={t("restock.accept.summary.raised")} value={formatUnixDate(parcel.createdAtUnix)} />
          {parcel.arrivedAtUnix > 0n && (
            <InfoField
              label={t("restock.accept.summary.signedFor")}
              value={formatUnixDate(parcel.arrivedAtUnix)}
              testId="accept-signed-for"
            />
          )}
        </SimpleGrid>
      </Section>
    </SimpleGrid>
  );
}
