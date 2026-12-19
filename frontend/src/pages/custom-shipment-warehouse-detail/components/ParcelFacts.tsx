import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Box, Flex, SimpleGrid, Span, Stack, StackSeparator, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import { CalendarPlus, HandCoins, MapPin, ReceiptText, Shapes, Store, Truck, UserRound } from "lucide-react";

import { ShipmentChannelBadge } from "../../../components/badges/ShipmentChannelBadge";
import { CopyText } from "../../../components/chrome/CopyText";
import { Fact } from "../../../components/chrome/DetailSection";
import { InfoFact } from "../../../components/chrome/InfoFact";
import { CustomShipmentKindBadge } from "../../../features/customShipment/CustomShipmentBadges";
import type { CustomShipment } from "../../../features/customShipment/customShipments";
import { useShipmentChannelsByIds } from "../../../features/shipment/queries";
import { useTeamsByIds } from "../../../features/teams/queries";
import { formatUnixDateTime } from "../../../lib/datetime";
import { formatRupiahNumber } from "../../../lib/money";

interface ParcelFact {
  key: string;
  label: string;
  icon: LucideIcon;
  /** Absent — a dash. */
  value?: ReactNode;
  /** The grid's whole width, never clamped. */
  full?: boolean;
}

// A PARCEL'S FACTS, IN TWO SECTIONS — the restock page's Kiriman (DeliveryFacts) on a parcel:
//
//   parcel   PAKET — who receives it and where, the courier, the resi, the courier's money
//   info     INFO  — whose parcel it is, what kind, when it was asked for
//
// A grid of facts in the section's card on a desktop. On a phone the two are ONE tab, Paket — a list by icons, the
// parcel's facts then its info (`all`). Its tags and the team's note are
// sections of their own, the page's. The only money is the courier's: what the warehouse
// paid, or that it must not pay (a-warehouse-sees-no-seller-money).
export function ParcelFacts({
  shipment,
  part,
  narrow,
  asList,
}: {
  shipment: CustomShipment;
  /** `all` — both, the parcel's first: a phone's one tab. */
  part: "parcel" | "info" | "all";
  /** In a side column — one fact a row. */
  narrow: boolean;
  /** A phone's list — each fact by its icon. */
  asList: boolean;
}) {
  const { t } = useTranslation();
  const teams = useTeamsByIds({ ids: [shipment.teamId] });
  const couriers = useShipmentChannelsByIds([shipment.shipmentChannelId]);
  const owner = teams.data?.[shipment.teamId.toString()]?.name ?? "";
  const cost = shipment.shippingCost ?? 0;
  const teamPays = shipment.payer === "TEAM";
  const handedOver = shipment.status === "HANDED_OVER";

  const info: ParcelFact[] = [
    { key: "other-team", label: t("customShipment.detail.owner"), icon: Store, value: owner || undefined },
    {
      key: "kind",
      label: t("customShipment.detail.kind"),
      icon: Shapes,
      value: (
        <Flex align="center" gap="2" wrap="wrap">
          <CustomShipmentKindBadge kind={shipment.kind} />
          {shipment.restockId > 0n && (
            <Span fontSize="sm" fontWeight="normal" color="fg.muted" data-testid="custom-shipment-restock">
              {t("customShipment.detail.fromRestock", { id: shipment.restockId.toString() })}
            </Span>
          )}
        </Flex>
      ),
    },
    {
      key: "created",
      label: t("customShipment.detail.created"),
      icon: CalendarPlus,
      value: formatUnixDateTime(shipment.createdAtUnix),
    },
  ];
  const parcel: ParcelFact[] = [
    {
      key: "recipient",
      label: t("customShipment.detail.recipient"),
      icon: UserRound,
      value: (
        <Stack gap="0">
          <Span>{shipment.recipient.name}</Span>
          <Span fontWeight="normal">{shipment.recipient.phone}</Span>
        </Stack>
      ),
    },
    {
      key: "address",
      label: t("customShipment.detail.address"),
      icon: MapPin,
      value: (
        <Text fontWeight="normal" whiteSpace="pre-wrap" wordBreak="break-word">
          {shipment.recipient.address}
        </Text>
      ),
      full: true,
    },
    {
      key: "courier",
      label: t("customShipment.detail.courier"),
      icon: Truck,
      value: (
        <ShipmentChannelBadge
          channelId={shipment.shipmentChannelId}
          channel={couriers.data?.get(shipment.shipmentChannelId.toString())}
        />
      ),
    },
    {
      key: "resi",
      label: t("customShipment.detail.resi"),
      icon: ReceiptText,
      value: shipment.resi ? (
        <CopyText value={shipment.resi} />
      ) : (
        <Span color="fg.muted" fontWeight="normal">
          {t(handedOver || shipment.status === "CANCELLED" ? "customShipment.identity.noResiFinal" : "customShipment.identity.noResi")}
        </Span>
      ),
    },
    {
      key: "ongkir",
      label: t("customShipment.detail.ongkir"),
      icon: HandCoins,
      // The amount over who pays, as the list's cell: what the warehouse paid, a dash while it has paid nothing.
      value: (
        <Stack gap="0.5">
          <Text fontSize="md" fontWeight="bold">
            {!teamPays && cost > 0 ? formatRupiahNumber(cost) : "Rp -"}
          </Text>
          <Text fontSize="xs" fontWeight="normal" color="fg.muted" data-testid="custom-shipment-detail-payer">
            {teamPays
              ? t("customShipment.detail.doNotPay")
              : handedOver
                ? t("customShipment.detail.owedByTeam", { amount: formatRupiahNumber(cost), team: owner })
                : t("customShipment.detail.costAtHandover")}
          </Text>
        </Stack>
      ),
    },
  ];
  const facts = part === "parcel" ? parcel : part === "info" ? info : [...parcel, ...info];
  const testId = part === "info" ? "custom-shipment-info-card" : "custom-shipment-parcel-card";

  const valueOf = (fact: ParcelFact) =>
    fact.value === undefined ? undefined : <Box data-testid={`custom-shipment-detail-${fact.key}`}>{fact.value}</Box>;

  if (asList) {
    return (
      <Stack gap="3" separator={<StackSeparator />} data-testid={testId}>
        {facts.map((fact) => (
          <InfoFact key={fact.key} label={fact.label} icon={fact.icon}>
            {valueOf(fact)}
          </InfoFact>
        ))}
      </Stack>
    );
  }

  return (
    <SimpleGrid columns={narrow ? 1 : { base: 1, sm: 2 }} gap="card" data-testid={testId}>
      {facts.map((fact) => (
        <Fact key={fact.key} label={fact.label} full={fact.full}>
          {valueOf(fact)}
        </Fact>
      ))}
    </SimpleGrid>
  );
}
