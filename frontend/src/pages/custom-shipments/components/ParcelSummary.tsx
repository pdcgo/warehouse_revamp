import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, HStack, Icon, Skeleton, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import { Boxes, List, Package, Redo2, Send, Truck, Wallet } from "lucide-react";

import { RefreshOverlay } from "../../../components/feedback/RefreshOverlay";
import { CustomShipmentStatusBadge } from "../../../features/customShipment/CustomShipmentBadges";
import { STATUS_TAB_ICON, statusTab } from "../../../features/customShipment/customShipments";
import { SummaryCard, SummaryStrip } from "../../../features/orders/SummaryCard";
import { formatCountCompact, formatRupiahCompact, formatRupiahNumber } from "../../../lib/money";
import type { ParcelPile, ParcelSummaryData } from "../summary";

// THE LIST'S STATISTICS — the selling transfer list's two strips (TransferSummary), one per kind of tab:
//
//   SEMUA       a card per pile: the total, one per status, then the supplier's parcels coming in — how many parcels
//               leads, the pieces and the goods' value compact under it (the total has no value: what goes out and what
//               comes in are not one sum)
//   A STATUS    that status's figures, whole: Paket · Jumlah barang · Jumlah kode produk · Nilai sampel · Ongkir
//
// It sits under the tabs and controls nothing. The first read draws the strip's shape, never a strip of zeros.
export function ParcelSummary({
  data,
  tab,
  pending,
  refreshing,
  error,
}: {
  data: ParcelSummaryData | undefined;
  tab: string;
  pending: boolean;
  refreshing: boolean;
  error: string;
}) {
  const { t } = useTranslation();

  if (error) {
    return (
      <Text color="error.fg" data-testid="custom-shipment-summary-error">
        {error}
      </Text>
    );
  }

  if (pending || !data) {
    return (
      <HStack gap="card" role="status" aria-label={t("common.loading")} data-testid="custom-shipment-summary-loading">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} h="20" flex="1" borderRadius="l2" />
        ))}
      </HStack>
    );
  }

  const selected = data.piles.find((pile) => pile.key === tab);

  return (
    <RefreshOverlay busy={refreshing}>
      <Box data-testid="custom-shipment-summary" data-pile={selected?.key ?? "all"} minW="0" maxW="full">
        {selected ? (
          <SummaryStrip testId="custom-shipment-summary-measures">
            <SummaryCard
              large
              icon={Send}
              label={t("customShipment.summary.parcels")}
              value={selected.parcels.toLocaleString("id-ID")}
              testId="custom-shipment-summary-measure-parcels"
            />
            <SummaryCard
              large
              icon={Boxes}
              label={t("customShipment.summary.units")}
              value={t("customShipment.summary.pcs", { count: selected.units.toLocaleString("id-ID") })}
              testId="custom-shipment-summary-measure-units"
            />
            <SummaryCard
              large
              icon={Package}
              label={t("customShipment.summary.skus")}
              value={selected.skus.toLocaleString("id-ID")}
              note={t("customShipment.summary.skusLine")}
              testId="custom-shipment-summary-measure-skus"
            />
            <SummaryCard
              large
              icon={Wallet}
              label={t("customShipment.summary.goods")}
              value={formatRupiahNumber(selected.goods)}
              note={t("customShipment.summary.goodsLine")}
              testId="custom-shipment-summary-measure-goods"
            />
            <SummaryCard
              large
              icon={Truck}
              label={t("customShipment.summary.shipping")}
              value={formatRupiahNumber(selected.shipping)}
              note={t("customShipment.summary.shippingLine")}
              testId="custom-shipment-summary-measure-shipping"
            />
          </SummaryStrip>
        ) : (
          <SummaryStrip testId="custom-shipment-summary-piles">
            <PileCard
              pile={data.total}
              icon={List}
              label={t("customShipment.summary.total")}
              withValue={false}
              testId="custom-shipment-summary-total"
            />
            {data.piles.map((pile) => {
              const item = statusTab(pile.key);

              return (
                <PileCard
                  key={pile.key}
                  pile={pile}
                  icon={STATUS_TAB_ICON[item.value]}
                  badge={item.status && <CustomShipmentStatusBadge status={item.status} />}
                  testId={`custom-shipment-summary-pile-${pile.key}`}
                />
              );
            })}
            <PileCard
              pile={data.incoming}
              icon={Redo2}
              label={t("customShipment.summary.incoming")}
              testId="custom-shipment-summary-pile-reshipping"
            />
          </SummaryStrip>
        )}
      </Box>
    </RefreshOverlay>
  );
}

// One pile at a glance: how many parcels leads, "paket" small after it; the pieces and the goods' value under it.
function PileCard({
  pile,
  icon,
  label,
  badge,
  withValue = true,
  testId,
}: {
  pile: ParcelPile;
  icon: LucideIcon;
  label?: string;
  badge?: ReactNode;
  withValue?: boolean;
  testId: string;
}) {
  const { t } = useTranslation();

  return (
    <SummaryCard
      large
      icon={icon}
      label={label}
      badge={badge}
      value={pile.parcels.toLocaleString("id-ID")}
      unit={t("customShipment.summary.parcelUnit")}
      extra={
        <HStack gap="1.5" mt="1.5" wrap="wrap" data-testid={`${testId}-badges`}>
          <Badge variant="subtle" colorPalette="cyan" data-testid={`${testId}-units`}>
            <Icon as={Boxes} boxSize="3" />
            {t("customShipment.summary.pcs", { count: formatCountCompact(pile.units) })}
          </Badge>
          {withValue && (
            <Badge variant="subtle" colorPalette="gray" data-testid={`${testId}-amount`}>
              <Icon as={Wallet} boxSize="3" />
              {formatRupiahCompact(BigInt(Math.round(pile.goods)))}
            </Badge>
          )}
        </HStack>
      }
      muted={pile.parcels === 0}
      testId={testId}
    />
  );
}
