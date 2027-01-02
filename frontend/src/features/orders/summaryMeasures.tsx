import type { ElementType, ReactNode } from "react";
import { Flex, Icon, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Calculator, Info, Layers, Package, ReceiptText, ShoppingCart, TrendingUp, Wallet } from "lucide-react";

import { formatRupiah, rupiahToCopy } from "../../lib/money";
import type { OrderSummaryRow } from "./stat";
import { summaryAtv, summaryMargin, summarySpend, summaryUpt } from "./stat";

// THE SEVEN FIGURES OF A PILE OF ORDERS, in one place: the summary's cards and the dialog a card opens read the same.

// One measure: its number, and what kind of number it is — shown and copied the same way wherever it lands.
export interface Measure {
  key: string;
  icon: ElementType;
  kind: "rupiah" | "count";
  /** `null` is UNKNOWN, never 0 — see the null contract on `OrderSummaryRow`. */
  figure: (row: OrderSummaryRow) => number | null;
}

/** The figure as the screen writes it — "Rp 763.000", "1,4"; an em-dash where nobody has told us yet, never a 0. */
export function measureText(measure: Measure, row: OrderSummaryRow): ReactNode {
  const figure = measure.figure(row);

  if (figure === null) {
    return (
      <Text as="span" color="fg.subtle">
        —
      </Text>
    );
  }

  return measure.kind === "rupiah" ? formatRupiah(figure) : figure.toLocaleString("id-ID", { maximumFractionDigits: 1 });
}

/** The same figure as a bare number, for a sheet — "763000", "1.4"; to the places the screen shows. Null when unknown. */
export function measureRaw(measure: Measure, row: OrderSummaryRow): string | null {
  const figure = measure.figure(row);

  if (figure === null) return null;

  return measure.kind === "rupiah" ? rupiahToCopy(figure) : String(Math.round(figure * 10) / 10);
}

function wholeOrNull(value: number | null): number | null {
  return value === null ? null : Math.round(value);
}

export function pctText(pct: number | null): string | null {
  return pct === null ? null : `${pct.toLocaleString("id-ID", { maximumFractionDigits: 1 })}%`;
}

// The same seven every time, in the same order, so the eye learns where each sits.
export const MEASURES: Measure[] = [
  // ⚠ `onTheWire` GATES THE COUNT AND THE VALUE TOO. A pile the contract has no status for sums to
  // zero, and printing that zero claims "no orders are completed" — which is not something a
  // contract with no `completed` in it can say. Same rule as a goods_cost of 0, one level up.
  { key: "tx", icon: ShoppingCart, kind: "count", figure: (row) => (row.onTheWire ? row.count : null) },
  { key: "items", icon: Package, kind: "count", figure: (row) => (row.onTheWire ? row.itemCount : null) },
  // Units per transaction — the fraction IS the measure, so this one keeps a decimal.
  { key: "upt", icon: Layers, kind: "count", figure: summaryUpt },
  { key: "value", icon: ReceiptText, kind: "rupiah", figure: (row) => (row.onTheWire ? row.value : null) },
  // An average, in whole rupiah: its fraction reads as another thousand (Rp 254.333,333).
  { key: "atv", icon: Calculator, kind: "rupiah", figure: (row) => wholeOrNull(summaryAtv(row)) },
  // ⚠ Same refusal as the margin: with nothing priced, the 0 is an absence, not an amount.
  // ⚠ `summarySpend`, NOT `row.goodsCost` — nilai belanja is total beli: the goods' cost PLUS the
  // fulfilment fees. It is the same figure the table's `Beli` cell shows per order, so the strip and
  // the rows mean the same thing by the same word. Same refusal as the margin: with nothing priced,
  // the 0 is an absence and not an amount.
  { key: "spend", icon: Wallet, kind: "rupiah", figure: summarySpend },
  { key: "margin", icon: TrendingUp, kind: "rupiah", figure: summaryMargin },
];

// WHAT THE MARGIN IS ACTUALLY OVER, said plainly whenever it is not over everything.
//
// ⚠ A COGS OF 0 MEANS UNKNOWN, NOT FREE (`order.proto`) — an order whose goods were never restocked
// through this system has no recorded cost. Summing those rows as zero makes the margin read HIGH
// and nothing else on the screen would say so. This line is the marker that used to be `cost_known`,
// deleted along with revenue_service and needed again the moment a margin came back.
export function CostUnknownNote({ row, testId = "order-summary-cost-unknown" }: { row: OrderSummaryRow; testId?: string }) {
  const { t } = useTranslation();

  if (row.marginUnknown === null || row.marginUnknown === 0) {
    return null;
  }

  return (
    <Flex gap="2" align="center" mt="2" data-testid={testId}>
      <Icon as={Info} boxSize="4" color="fg.muted" flexShrink="0" />
      <Text fontSize="xs" color="fg.muted">
        {/* ⚠ TWO SENTENCES, because "the margin is taken over the rest" is nonsense when there is no
            rest. A pile where nothing is priced says so outright rather than pointing at a figure
            that is an em-dash a line above it. */}
        {row.marginUnknown >= row.count
          ? t("orders.summary.costNone", { count: row.count, total: row.count })
          : t("orders.summary.marginUnknown", { count: row.marginUnknown, total: row.count })}
      </Text>
    </Flex>
  );
}
