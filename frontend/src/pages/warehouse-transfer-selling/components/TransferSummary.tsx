import { useTranslation } from "react-i18next";
import { Badge, Box, HStack, Icon } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import { ArrowLeftRight, Boxes, List, Package, Truck, Wallet } from "lucide-react";
import type { ReactNode } from "react";

import { WarehouseTransferStatusBadge } from "../../../components/badges/WarehouseTransferStatusBadge";
import { SummaryCard, SummaryStrip } from "../../../features/orders/SummaryCard";
import { TRANSFER_STATUS_TABS, TRANSFER_TAB_ICON } from "../../../features/warehouseTransfer/statusTabs";
import type { TransferPile, TransferSummaryData } from "../../../features/warehouseTransfer/sellingStat";
import { formatCountCompact, formatRupiahCompact, formatRupiahNumber, rupiahToCopy } from "../../../lib/money";

// THE TRANSFER LIST'S STATISTICS — the selling restock list's two strips (RestockSummary), one per kind of tab:
//
//   SEMUA STATUS   a card per pile: the total, then one per status — how many transfers leads, the pieces and the goods'
//                  value compact under it
//   A STATUS       that status's figures, whole: Transfer · Jumlah barang · Jumlah kode produk · Nilai barang · Ongkir
//
// A status's figures are copied by a click, as the bare number; the piles are not.
//
// It sits under the tabs and controls nothing — the tab above is how a status is chosen, and this is what the choice
// looks like. Ongkir is its own card: the shipping is beside the goods' value, never in it
// (a-transfer-has-the-restocks-two-costs).
export function TransferSummary({ data, tab }: { data: TransferSummaryData; tab: string }) {
  const { t } = useTranslation();
  const selected = data.piles.find((pile) => pile.key === tab);

  return (
    <Box data-testid="transfer-summary" data-pile={selected?.key ?? "all"} minW="0" maxW="full">
      {selected ? (
        <SummaryStrip testId="transfer-summary-measures">
          <SummaryCard
            large
            icon={ArrowLeftRight}
            label={t("warehouseTransfer.summary.transfers")}
            value={selected.transfers.toLocaleString("id-ID")}
            copy={String(selected.transfers)}
            testId="transfer-summary-measure-transfers"
          />
          <SummaryCard
            large
            icon={Boxes}
            label={t("warehouseTransfer.summary.units")}
            value={t("warehouseTransfer.summary.pcs", { count: selected.units.toLocaleString("id-ID") })}
            copy={String(selected.units)}
            testId="transfer-summary-measure-units"
          />
          <SummaryCard
            large
            icon={Package}
            label={t("warehouseTransfer.summary.skus")}
            value={selected.skus.toLocaleString("id-ID")}
            copy={String(selected.skus)}
            note={t("warehouseTransfer.summary.skusLine")}
            testId="transfer-summary-measure-skus"
          />
          <SummaryCard
            large
            icon={Wallet}
            label={t("warehouseTransfer.summary.goods")}
            value={formatRupiahNumber(selected.goods)}
            copy={rupiahToCopy(selected.goods)}
            testId="transfer-summary-measure-goods"
          />
          <SummaryCard
            large
            icon={Truck}
            label={t("warehouseTransfer.summary.shipping")}
            value={formatRupiahNumber(selected.shipping)}
            copy={rupiahToCopy(selected.shipping)}
            note={t("warehouseTransfer.summary.shippingLine")}
            testId="transfer-summary-measure-shipping"
          />
        </SummaryStrip>
      ) : (
        <SummaryStrip testId="transfer-summary-piles">
          <PileCard pile={data.total} icon={List} label={t("warehouseTransfer.summary.total")} testId="transfer-summary-total" />
          {data.piles.map((pile) => {
            const status = TRANSFER_STATUS_TABS.find((item) => item.value === pile.key)?.status;

            return (
              <PileCard
                key={pile.key}
                pile={pile}
                icon={TRANSFER_TAB_ICON[pile.key] ?? List}
                badge={status !== undefined ? <WarehouseTransferStatusBadge status={status} /> : undefined}
                testId={`transfer-summary-pile-${pile.key}`}
              />
            );
          })}
        </SummaryStrip>
      )}
    </Box>
  );
}

// One pile at a glance, as the restock's: how many transfers leads, "transfer" small after it; the pieces and the goods'
// value two badges under it, compact, so the cards read side by side without counting digits.
function PileCard({
  pile,
  icon,
  label,
  badge,
  testId,
}: {
  pile: TransferPile;
  icon: LucideIcon;
  label?: string;
  badge?: ReactNode;
  testId: string;
}) {
  const { t } = useTranslation();

  return (
    <SummaryCard
      large
      icon={icon}
      label={label}
      badge={badge}
      value={pile.transfers.toLocaleString("id-ID")}
      unit={t("warehouseTransfer.summary.transferUnit")}
      extra={
        <HStack gap="1.5" mt="1.5" wrap="wrap" data-testid={`${testId}-badges`}>
          <Badge variant="subtle" colorPalette="cyan" data-testid={`${testId}-units`}>
            <Icon as={Boxes} boxSize="3" />
            {t("warehouseTransfer.summary.pcs", { count: formatCountCompact(pile.units) })}
          </Badge>
          <Badge variant="subtle" colorPalette="gray" data-testid={`${testId}-amount`}>
            <Icon as={Wallet} boxSize="3" />
            {formatRupiahCompact(BigInt(Math.round(pile.goods)))}
          </Badge>
        </HStack>
      }
      muted={pile.transfers === 0}
      testId={testId}
    />
  );
}
