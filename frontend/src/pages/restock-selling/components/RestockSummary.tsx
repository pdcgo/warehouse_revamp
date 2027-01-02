import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Button, Flex, HStack, Icon, Text } from "@chakra-ui/react";
import { Boxes, ChevronRight, ClipboardList, HandCoins, List, Package, ReceiptText, Wallet } from "lucide-react";

import { RestockStatusBadge } from "../../../components/badges/RestockStatusBadge";
import { SummaryCard, SummaryStrip } from "../../../features/orders/SummaryCard";
import { RESTOCK_STATUS_TABS, RESTOCK_TAB_ICON } from "../../../features/restock/statusTabs";
import { useIsMobile } from "../../../layouts/shell";
import { formatCountCompact, formatRupiahCompact, formatRupiahNumber, rupiahToCopy } from "../../../lib/money";
import type { LucideIcon } from "lucide-react";
import type { RestockPile, RestockSummaryData } from "../../../features/restock/sellingStat";

// THE RESTOCK LIST'S STATISTICS — two strips, one per kind of tab, as the order list's (owner: *"untuk statistik di semua
// status adalah total dan per status … untuk di tab status ada transaksi, jumlah barang, jumlah sku, nilai barang, ongkir
// cod, nilai transaksi"*, the-restock-statistics-count-transactions-under-the-tabs):
//
//   SEMUA STATUS   a card per pile: the total, then one per status — how many TRANSACTIONS leads (owner: *"jumlah
//                  transaksi yang penting"*), the units and the value compact under it
//   A STATUS       that status's figures as cards, whole: Transaksi · Jumlah barang · Jumlah kode produk · Nilai barang ·
//                  Ongkir COD · Nilai transaksi (Rincian › per paying account)
//
// A STATUS'S FIGURES ARE COPIED by a click, as the bare number — as the order list's are; the piles are not.
//
// ⚠ IT SITS UNDER THE TABS AND CONTROLS NOTHING — no card navigates, filters or selects; the tab above is how a status
// is chosen, and this is what the choice looks like.
//
// ⚠ ONGKIR COD IS THE WAREHOUSE'S, OUTSIDE THE VALUE (owner: *"ongkir cod itu biaya kurir yang dibayar oleh gudang"*) —
// what the courier asked at the door (the-couriers-charge-stays-out-of-total). Nilai transaksi is goods plus shipping, so
// Nilai barang and Ongkir COD never add up to it, and its line says what does.
//
// THE FIGURES ARE THE SERVER'S (RestockSellingStat, useRestockSellingStat) — read through the list's own predicate, so
// they follow every filter the rows follow. *Jumlah barang* is the pieces ORDERED on the lines, on every status, an
// accepted one included (jumlah-barang-counts-the-pieces-ordered); the total's *Jumlah SKU* is counted over every status
// at once, never the largest pile's.
export function RestockSummary({
  data,
  tab,
  onPayments,
}: {
  data: RestockSummaryData;
  /** The status tab — `all` draws the piles, a status draws its figures. */
  tab: string;
  /** Opens the transaction value per paying account — a status tab's Nilai transaksi card. */
  onPayments: (pile: RestockPile) => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const selected = data.piles.find((pile) => pile.key === tab);

  return (
    <Box data-testid="restock-summary" data-pile={selected?.key ?? "all"} minW="0" maxW="full">
      {selected ? (
        <SummaryStrip testId="restock-summary-measures">
          {/* Every card an icon at its top-right and the large figure (a-summary-card-carries-an-icon-and-a-bold-figure). */}
          <SummaryCard
            large
            icon={ClipboardList}
            label={t("restock.selling.summary.transactions")}
            value={selected.transactions.toLocaleString("id-ID")}
            copy={String(selected.transactions)}
            testId="restock-summary-measure-transactions"
          />
          <SummaryCard
            large
            icon={Boxes}
            label={t("restock.selling.summary.units")}
            value={t("restock.selling.summary.pcs", { count: selected.units.toLocaleString("id-ID") })}
            copy={String(selected.units)}
            testId="restock-summary-measure-units"
          />
          <SummaryCard
            large
            icon={Package}
            label={t("restock.selling.summary.skus")}
            value={selected.skus.toLocaleString("id-ID")}
            copy={String(selected.skus)}
            note={t("restock.selling.summary.skusLine")}
            testId="restock-summary-measure-skus"
          />
          <SummaryCard
            large
            icon={Wallet}
            label={t("restock.selling.summary.goods")}
            value={formatRupiahNumber(selected.goods)}
            copy={rupiahToCopy(selected.goods)}
            testId="restock-summary-measure-goods"
          />
          <SummaryCard
            large
            icon={HandCoins}
            label={t("restock.selling.summary.courierCharge")}
            value={formatRupiahNumber(selected.courierCharge)}
            copy={rupiahToCopy(selected.courierCharge)}
            note={t("restock.selling.summary.courierChargeLine")}
            testId="restock-summary-measure-courier-charge"
          />
          <SummaryCard
            large
            icon={ReceiptText}
            label={t("restock.selling.summary.value")}
            value={formatRupiahNumber(selected.value)}
            copy={rupiahToCopy(selected.value)}
            // RINCIAN › UNDER THE FIGURE, after what it adds up (a-breakdown-opens-from-rincian) — the value per paying
            // account, which answers how much went by transfer and how much by e-wallet. Only the word is pressed. A phone's
            // card drops the quiet line, as every card's note there.
            extra={
              <Flex align="center" wrap="wrap" columnGap="1.5" fontSize="xs">
                {!isMobile && (
                  <Text fontSize="xs" color="fg.subtle" data-testid="restock-summary-measure-value-note">
                    {t("restock.selling.summary.valueLine")}
                  </Text>
                )}
                {selected.transactions > 0 && (
                  <Button
                    variant="plain"
                    size="2xs"
                    h="auto"
                    p="0"
                    // Tight, so the two share one line on a laptop's narrow card.
                    borderWidth="0"
                    gap="0.5"
                    color="brand.fg"
                    fontWeight="bold"
                    onClick={() => onPayments(selected)}
                    data-testid="restock-summary-payments"
                  >
                    {t("restock.selling.summary.details")}
                    <Icon as={ChevronRight} boxSize="3" />
                  </Button>
                )}
              </Flex>
            }
            testId="restock-summary-measure-value"
          />
        </SummaryStrip>
      ) : (
        <SummaryStrip testId="restock-summary-piles">
          <PileCard pile={data.total} icon={List} label={t("restock.selling.summary.total")} testId="restock-summary-total" />
          {data.piles.map((pile) => {
            const status = RESTOCK_STATUS_TABS.find((item) => item.value === pile.key)?.status;

            return (
              <PileCard
                key={pile.key}
                pile={pile}
                icon={RESTOCK_TAB_ICON[pile.key] ?? List}
                badge={status !== undefined ? <RestockStatusBadge status={status} /> : undefined}
                testId={`restock-summary-pile-${pile.key}`}
              />
            );
          })}
        </SummaryStrip>
      )}
    </Box>
  );
}

// One pile at a glance: how many restocks — the count leads (owner: *"jumlah transaksi yang penting"*) — then its units
// and its value, compact, so six cards read side by side without counting digits.
function PileCard({
  pile,
  icon,
  label,
  badge,
  testId,
}: {
  pile: RestockPile;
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
      // THE COUNT ALONE, "transaksi" small after it; the pieces and the value two badges under it (owner, 2026-12-21,
      // a-restock-pile-card-reads-count-then-badges).
      value={pile.transactions.toLocaleString("id-ID")}
      unit={t("restock.selling.summary.transactionUnit", { count: pile.transactions })}
      extra={
        <HStack gap="1.5" mt="1.5" wrap="wrap" data-testid={`${testId}-badges`}>
          <Badge variant="subtle" colorPalette="cyan" data-testid={`${testId}-units`}>
            <Icon as={Boxes} boxSize="3" />
            {t("restock.selling.summary.pcs", { count: formatCountCompact(pile.units) })}
          </Badge>
          <Badge variant="subtle" colorPalette="gray" data-testid={`${testId}-amount`}>
            <Icon as={Wallet} boxSize="3" />
            {formatRupiahCompact(BigInt(Math.round(pile.value)))}
          </Badge>
        </HStack>
      }
      muted={pile.transactions === 0}
      testId={testId}
    />
  );
}
