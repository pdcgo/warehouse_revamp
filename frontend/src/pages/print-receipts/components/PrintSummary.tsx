import { Span } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { SummaryCard, SummaryStrip, tallWhenOdd } from "../../../features/orders/SummaryCard";
import { useIsMobile } from "../../../layouts/shell";
import { PRINTED_HOURS } from "../printedStore";

// THE PRINT AT A GLANCE, AT THE TOP (owner: *"summary di atas saja"*, *"akan dicetak di atas tidak perlu"*,
// the-print-page-is-nav-preview-settings) — the pick page's strip of cards, across the page under its title:
//
//   ┌ Total ┐ ┌ Belum dicetak ┐ ┌ Sudah dicetak ┐ ┌ Cetak ulang ┐ ┌ Tidak valid ┐
//   │ 4     │ │ 3             │ │ 0             │ │ 2 (yellow)  │ │ 1           │
//
// Belum dicetak, Sudah dicetak and Tidak valid are the AWB list's three groups, and add up to the total. CETAK ULANG is
// not a fourth: it counts the orders whose label changed after it was printed (owner: *"di summary atas setelah atau
// sebelum tidak valid kasih cetak ulang yang angkanya kuning"*) — the ones whose resi the AWB list highlights yellow.
// What is ticked is said on Print.
export function PrintSummary({
  total,
  notPrinted,
  printed,
  reprint,
  invalid,
}: {
  total: number;
  notPrinted: number;
  printed: number;
  /** The orders whose label prints AGAIN — changed after the last print. */
  reprint: number;
  invalid: number;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const k = (key: string) => t(`printReceipts.summary.${key}`);

  return (
    <SummaryStrip testId="print-receipts-summary">
      <SummaryCard
        emphasis
        tall={tallWhenOdd(5, phone)}
        label={k("total")}
        value={<Span data-testid="print-receipts-summary-total">{total}</Span>}
        note={k("totalNote")}
        testId="print-receipts-summary-total-card"
      />
      <SummaryCard
        label={k("notPrinted")}
        value={<Span data-testid="print-receipts-summary-not-printed">{notPrinted}</Span>}
        note={k("notPrintedNote")}
        testId="print-receipts-summary-not-printed-card"
      />
      <SummaryCard
        label={k("printed")}
        value={
          <Span color={printed > 0 ? "success.fg" : undefined} data-testid="print-receipts-summary-printed">
            {printed}
          </Span>
        }
        note={t("printReceipts.summary.printedNote", { hours: PRINTED_HOURS })}
        testId="print-receipts-summary-printed-card"
      />
      <SummaryCard
        label={k("reprint")}
        value={
          <Span color={reprint > 0 ? "warning.fg" : undefined} data-testid="print-receipts-summary-reprint">
            {reprint}
          </Span>
        }
        note={k("reprintNote")}
        testId="print-receipts-summary-reprint-card"
      />
      <SummaryCard
        label={k("invalid")}
        value={
          <Span color={invalid > 0 ? "error.fg" : undefined} data-testid="print-receipts-summary-invalid">
            {invalid}
          </Span>
        }
        note={k("invalidNote")}
        testId="print-receipts-summary-invalid-card"
      />
    </SummaryStrip>
  );
}
