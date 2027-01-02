import type { ReactNode } from "react";
import { Box, Flex, HStack, Icon, Span, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { CopyText } from "../../components/chrome/CopyText";
import { DialogSheet } from "../../components/chrome/DialogSheet";
import { FilterChips } from "../../components/chrome/FilterChips";
import { useIsMobile } from "../../layouts/shell";
import type { OrderSummaryRow } from "./stat";
import { summaryMarginPct } from "./stat";
import { CostUnknownNote, measureRaw, MEASURES, measureText, pctText } from "./summaryMeasures";

/** The pill that narrows nothing: the card's own figures. */
export const WHOLE_CARD = "all";

// WHAT A SUMMARY CARD OPENS — its seven figures, a line each; a drawer from the bottom on a phone:
//
//   Statistik [Proses Gudang]                                    ×
//   (Semua) (Perlu konfirmasi) (Pengambilan) (Pengemasan) …         only where the card is several statuses
//   🛒 Tx                                                      8 ⧉
//      jumlah pesanan
//   ─────────────────────────────────────────────────────────────
//   ▣  Item                                                   11 ⧉
//      pcs terjual
//
// Every figure is copied as the bare number — 1625000, never "Rp 1.625.000" — for a sheet.
export function SummaryDialog({
  row,
  badge,
  options = [],
  pick,
  onPick,
  open,
  onOpenChange,
}: {
  /** The card's own figures. */
  row: OrderSummaryRow;
  /** What names the card, after the title. */
  badge: ReactNode;
  /** The piles inside the card, as pills. */
  options?: { row: OrderSummaryRow; label: string }[];
  /** The picked pile's key, or `WHOLE_CARD`. */
  pick: string;
  onPick: (key: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const shown = options.find((option) => option.row.key === pick)?.row ?? row;
  const pct = pctText(summaryMarginPct(shown));

  return (
    <DialogSheet
      sheet={isMobile}
      open={open}
      onOpenChange={onOpenChange}
      size="md"
      contentTestId="order-summary-dialog"
      title={
        <HStack gap="2" wrap="wrap">
          <Span>{t("orders.summary.toggle")}</Span>
          {badge}
        </HStack>
      }
      bodyProps={{ pb: "6" }}
      body={
        <Stack gap="3">
          {options.length > 0 && (
            <FilterChips<string>
              value={pick}
              all={WHOLE_CARD}
              allLabel={t("common.all")}
              options={options.map((option) => ({ value: option.row.key, label: option.label }))}
              onChange={onPick}
              ariaLabel={t("orders.tab.nav")}
              testId="order-summary-pick"
            />
          )}

          <Stack gap="0">
            {MEASURES.map((measure) => {
              const raw = measureRaw(measure, shown);

              return (
                <Flex
                  key={measure.key}
                  align="center"
                  gap="3"
                  py="2"
                  borderBottomWidth="1px"
                  _last={{ borderBottomWidth: "0" }}
                >
                  <Flex boxSize="8" flexShrink={0} align="center" justify="center" rounded="md" bg="bg.muted">
                    <Icon as={measure.icon} boxSize="4" color="fg.muted" />
                  </Flex>
                  <Box flex="1" minW="0">
                    <Text>{t(`orders.summary.${measure.key}`)}</Text>
                    <Text fontSize="xs" color="fg.muted">
                      {measure.key === "margin" && pct !== null
                        ? t("orders.summary.about.marginPct", { pct })
                        : t(`orders.summary.about.${measure.key}`)}
                    </Text>
                  </Box>
                  <Box fontWeight="bold" whiteSpace="nowrap" data-testid={`order-summary-dialog-${measure.key}`}>
                    {raw === null ? (
                      measureText(measure, shown)
                    ) : (
                      <CopyText
                        value={raw}
                        display={measureText(measure, shown)}
                        testId={`order-summary-dialog-${measure.key}-copy`}
                      />
                    )}
                  </Box>
                </Flex>
              );
            })}
          </Stack>

          <CostUnknownNote row={shown} testId="order-summary-dialog-cost-unknown" />
        </Stack>
      }
    />
  );
}
