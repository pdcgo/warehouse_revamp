import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { Box, Link, SimpleGrid, Span, Stack, StackSeparator, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import { CalendarPlus, Factory, HandCoins, PackageOpen, ReceiptText, Truck, Undo2, Warehouse } from "lucide-react";

import { ShipmentChannelBadge } from "../../../components/badges/ShipmentChannelBadge";
import { CopyText } from "../../../components/chrome/CopyText";
import { Fact } from "../../../components/chrome/DetailSection";
import { InfoFact } from "../../../components/chrome/InfoFact";
import type { InboundParcel } from "../../../features/restockResolution/resolutions";
import { useShipmentChannelsByIds } from "../../../features/shipment/queries";
import { useTeamsByIds } from "../../../features/teams/queries";
import { fromHere } from "../../../lib/cameFrom";
import { formatUnixDateTime } from "../../../lib/datetime";
import { formatRupiahNumber } from "../../../lib/money";

interface ReshippingFact {
  key: string;
  label: string;
  icon: LucideIcon;
  /** Absent — a dash. */
  value?: ReactNode;
}

// WHERE IT COMES FROM AND HOW — each side's own section, in its own words and order:
//
//   the warehouse      KIRIMAN, the restock page's (DeliveryFacts): Dari the supplier · Untuk which restok, whose · Kurir ·
//                      Ongkir COD · Dibuat · Tiba
//   the selling team   PAKET, the custom shipment page's (ParcelFacts): Dikirim dari the supplier · Penerima the warehouse ·
//                      Kurir · No. resi · Untuk its restok · Dibuat. Its Ongkir is a section of its own (ReshippingFreight),
//                      and on a phone this list's first fact
//
// A grid of facts on a desktop, a list by icons on a phone (`asList`).
export function ReshippingFacts({
  parcel,
  side,
  narrow,
  asList,
}: {
  parcel: InboundParcel;
  side: "selling" | "warehouse";
  /** In a side column — one fact a row. */
  narrow: boolean;
  asList: boolean;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const other = side === "selling" ? parcel.warehouseId : parcel.teamId;
  const teams = useTeamsByIds({ ids: [other] });
  const couriers = useShipmentChannelsByIds([parcel.shipmentChannelId]);
  const otherName = teams.data?.[other.toString()]?.name || t("customShipment.teamRef", { id: other.toString() });

  const supplier = <Span data-testid="inbound-supplier">{parcel.supplierName || t("restockResolution.inbound.supplierUnknown")}</Span>;
  const restock = (
    <Link
      colorPalette="brand"
      data-testid="inbound-restock"
      onClick={() => navigate(`/inventories/restock/${parcel.restockId}`, { state: fromHere(location) })}
    >
      {t("restockResolution.inbound.restockRef", { id: parcel.restockId.toString() })}
    </Link>
  );
  const courier = {
    key: "courier",
    label: t("restock.detail.courier"),
    icon: Truck,
    value: <ShipmentChannelBadge channelId={parcel.shipmentChannelId} channel={couriers.data?.get(parcel.shipmentChannelId.toString())} />,
  };
  const created = {
    key: "created",
    label: t("restock.detail.created"),
    icon: CalendarPlus,
    value: formatUnixDateTime(parcel.createdAtUnix),
  };
  const forLabel = t("restockResolution.inbound.forLabel");

  const facts: ReshippingFact[] =
    side === "warehouse"
      ? [
          { key: "from", label: t("restock.detail.from"), icon: Factory, value: supplier },
          {
            key: "for",
            label: forLabel,
            icon: Undo2,
            value: (
              <Stack gap="0">
                {restock}
                <Span fontSize="sm" fontWeight="normal" color="fg.muted" data-testid="inbound-other">
                  {otherName}
                </Span>
              </Stack>
            ),
          },
          courier,
          { key: "charge", label: t("restock.detail.section.courier"), icon: HandCoins, value: <DoorCharge parcel={parcel} /> },
          created,
          {
            key: "arrived",
            label: t("restock.detail.arrivedAt"),
            icon: PackageOpen,
            value: parcel.arrivedAtUnix > 0n ? formatUnixDateTime(parcel.arrivedAtUnix) : undefined,
          },
        ]
      : [
          ...(asList ? [{ key: "ongkir", label: t("customShipment.detail.ongkir"), icon: HandCoins, value: <ReshippingFreight parcel={parcel} /> }] : []),
          { key: "from", label: t("customShipment.detail.warehouse"), icon: Factory, value: supplier },
          { key: "to", label: t("customShipment.detail.recipient"), icon: Warehouse, value: <Span data-testid="inbound-other">{otherName}</Span> },
          courier,
          {
            key: "resi",
            label: t("customShipment.detail.resi"),
            icon: ReceiptText,
            value: parcel.resi ? (
              <CopyText value={parcel.resi} />
            ) : (
              <Span color="fg.muted" fontWeight="normal">
                {t("restockResolution.inbound.noResi")}
              </Span>
            ),
          },
          { key: "for", label: forLabel, icon: Undo2, value: restock },
          created,
        ];

  const valueOf = (fact: ReshippingFact) =>
    fact.value === undefined ? undefined : <Box data-testid={`inbound-detail-${fact.key}`}>{fact.value}</Box>;

  return asList ? (
    <Stack gap="3" separator={<StackSeparator />} data-testid="inbound-parcel-card">
      {facts.map((fact) => (
        <InfoFact key={fact.key} label={fact.label} icon={fact.icon}>
          {valueOf(fact)}
        </InfoFact>
      ))}
    </Stack>
  ) : (
    <SimpleGrid columns={narrow ? 1 : { base: 1, sm: 2 }} gap="card" data-testid="inbound-parcel-card">
      {facts.map((fact) => (
        <Fact key={fact.key} label={fact.label}>
          {valueOf(fact)}
        </Fact>
      ))}
    </SimpleGrid>
  );
}

/** ONGKIR COD, as the warehouse's restock page says it: the figure, what it was for, and that it is billed to the team. */
function DoorCharge({ parcel }: { parcel: InboundParcel }) {
  const { t } = useTranslation();
  if (parcel.doorCharge <= 0) {
    return (
      <Text fontSize="sm" fontWeight="normal" color="fg.muted" data-testid="inbound-door-charge">
        {t("restock.detail.courierChargeNone")}
      </Text>
    );
  }

  return <Charge parcel={parcel} says={t("restock.detail.courierChargeBilled")} />;
}

/**
 * ONGKIR, as the selling team's custom shipment page says it. The supplier paid its own courier: what is left is the charge
 * asked for at the door, which the warehouse pays and the team owes back.
 */
export function ReshippingFreight({ parcel }: { parcel: InboundParcel }) {
  const { t } = useTranslation();
  if (parcel.doorCharge <= 0) {
    return (
      <Text fontSize="sm" fontWeight="normal" color="fg.muted" data-testid="inbound-door-charge">
        {t(parcel.status === "ON_THE_WAY" ? "customShipment.freight.notYet" : "customShipment.freight.none")}
      </Text>
    );
  }

  return <Charge parcel={parcel} says={t("customShipment.detail.warehousePaid")} />;
}

function Charge({ parcel, says }: { parcel: InboundParcel; says: string }) {
  return (
    // Only the figure is bold — in a phone's list every value is, and these lines are not the value.
    <Stack gap="1" fontWeight="normal" data-testid="inbound-door-charge">
      <Text fontSize="md" fontWeight="bold">
        {formatRupiahNumber(parcel.doorCharge)}
      </Text>
      {parcel.doorChargeNote && (
        <Text fontSize="sm" wordBreak="break-word">
          {parcel.doorChargeNote}
        </Text>
      )}
      <Text fontSize="xs" color="fg.muted" data-testid="inbound-door-charge-line">
        {says}
      </Text>
    </Stack>
  );
}
