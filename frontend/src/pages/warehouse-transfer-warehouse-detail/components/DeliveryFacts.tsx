import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Box, SimpleGrid, Span, Stack, StackSeparator, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import { CalendarPlus, HandCoins, ImageIcon, NotebookText, PackageOpen, Send, Store, Truck, Warehouse } from "lucide-react";

import type { WarehouseTransfer } from "../../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { WarehouseTransferStatus as S } from "../../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { ShipmentChannelBadge } from "../../../components/badges/ShipmentChannelBadge";
import { Fact } from "../../../components/chrome/DetailSection";
import { InfoFact } from "../../../components/chrome/InfoFact";
import { useShipmentChannelsByIds } from "../../../features/shipment/queries";
import { LabelPhoto } from "../../../features/warehouseTransfer/TransferDetailCards";
import { formatUnixDateTime } from "../../../lib/datetime";
import { formatRupiahNumber } from "../../../lib/money";

interface DeliveryFact {
  key: string;
  label: string;
  icon: LucideIcon;
  /** Absent — a dash. */
  value?: ReactNode;
}

// PENGIRIMAN — the other warehouse (where it goes, or comes from), whose goods, how it travels, when, and the selling team's
// note. The courier's charge at the door is warehouse B's own money, so only the incoming side reads it, once it has
// counted the box in. No other money: the goods and the shipping cost are the selling team's.
export function DeliveryFacts({
  transfer,
  teamId,
  side,
  otherName,
  ownerName,
  narrow,
  asList,
}: {
  transfer: WarehouseTransfer;
  teamId: bigint;
  side: "outgoing" | "incoming" | "none";
  otherName: string;
  ownerName: string;
  /** In a side column — one fact a row. */
  narrow: boolean;
  /** A phone's list — each fact by its icon. */
  asList: boolean;
}) {
  const { t } = useTranslation();
  const couriers = useShipmentChannelsByIds([transfer.shipmentId]);
  const shipped = transfer.shippedAtUnix > 0n;
  const charge = transfer.warehouseAdditionalCost;
  const when = (unix: bigint) => (unix > 0n ? formatUnixDateTime(unix) : undefined);

  const facts: DeliveryFact[] = [
    {
      key: "other",
      label: side === "incoming" ? t("warehouseTransfer.detail.from") : t("warehouseTransfer.detail.to"),
      icon: Warehouse,
      value: otherName,
    },
    { key: "owner", label: t("warehouseTransfer.detail.owner"), icon: Store, value: ownerName },
    {
      key: "courier",
      label: t("warehouseTransfer.detail.courier"),
      icon: Truck,
      value: shipped ? (
        <ShipmentChannelBadge channelId={transfer.shipmentId} channel={couriers.data?.get(transfer.shipmentId.toString())} />
      ) : (
        <Span color="fg.muted" fontWeight="normal">
          {t("warehouseTransfer.detail.notShipped")}
        </Span>
      ),
    },
  ];

  if (side === "incoming" && transfer.status === S.ACCEPTED) {
    facts.push({
      key: "on-site",
      label: t("restock.detail.section.courier"),
      icon: HandCoins,
      value:
        charge > 0 ? (
          <Stack gap="0.5" fontWeight="normal">
            <Text fontSize="md" fontWeight="bold">
              {formatRupiahNumber(charge)}
            </Text>
            {transfer.warehouseAdditionalCostNote && (
              <Text fontSize="sm" wordBreak="break-word">
                {transfer.warehouseAdditionalCostNote}
              </Text>
            )}
            <Text fontSize="xs" color="fg.muted">
              {t("restock.detail.courierChargeBilled")}
            </Text>
          </Stack>
        ) : (
          <Text fontSize="sm" fontWeight="normal" color="fg.muted">
            {t("restock.detail.courierChargeNone")}
          </Text>
        ),
    });
  }

  if (shipped) {
    facts.push({
      key: "label-photo",
      label: t("warehouseTransfer.detail.labelPhoto"),
      icon: ImageIcon,
      value: <LabelPhoto transfer={transfer} teamId={teamId} />,
    });
  }

  facts.push(
    { key: "created", label: t("warehouseTransfer.detail.created"), icon: CalendarPlus, value: when(transfer.createdAtUnix) },
    { key: "shipped", label: t("warehouseTransfer.detail.shippedAt"), icon: Send, value: when(transfer.shippedAtUnix) },
    { key: "arrived", label: t("warehouseTransfer.detail.arrivedAt"), icon: PackageOpen, value: when(transfer.arrivedAtUnix) },
  );

  if (transfer.note) {
    facts.push({
      key: "note",
      label: t("warehouseTransfer.detail.note"),
      icon: NotebookText,
      value: (
        <Text fontWeight="normal" whiteSpace="pre-wrap" wordBreak="break-word">
          {transfer.note}
        </Text>
      ),
    });
  }

  const valueOf = (fact: DeliveryFact) =>
    fact.value === undefined ? undefined : <Box data-testid={`transfer-detail-${fact.key}`}>{fact.value}</Box>;

  if (asList) {
    return (
      <Stack gap="3" separator={<StackSeparator />} data-testid="transfer-detail-facts-list">
        {facts.map((fact) => (
          <InfoFact key={fact.key} label={fact.label} icon={fact.icon}>
            {valueOf(fact)}
          </InfoFact>
        ))}
      </Stack>
    );
  }

  return (
    <SimpleGrid columns={narrow ? 1 : { base: 1, sm: 2 }} gap="card">
      {facts.map((fact) => (
        <Fact key={fact.key} label={fact.label} full={fact.key === "note"}>
          {valueOf(fact)}
        </Fact>
      ))}
    </SimpleGrid>
  );
}
