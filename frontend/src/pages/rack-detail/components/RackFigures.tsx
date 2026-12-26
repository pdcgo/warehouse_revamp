import { useTranslation } from "react-i18next";
import { Span, Text } from "@chakra-ui/react";
import { Boxes, ClipboardCheck, Package } from "lucide-react";

import { SummaryCard, SummaryStrip } from "../../../features/orders/SummaryCard";
import { lastCountState } from "../../../features/inventory/LastCountBadge";
import type { RackSummary } from "../../../gen/warehouse/inventory/v1/rack_pb";
import { useIsMobile } from "../../../layouts/shell";
import { formatUnixDate } from "../../../lib/datetime";
import { formatRupiah } from "../../../lib/money";

/**
 * THE WHOLE RACK'S FIGURES — its units and what they are worth, how many products they are, and when it was last counted. On
 * a phone the units stand at the left over the other two.
 */
export function RackFigures({ summary, products }: { summary: RackSummary | null; products: number | undefined }) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const counted = summary?.lastCountedAt ? Date.parse(summary.lastCountedAt) : NaN;
  const countedUnix = Number.isNaN(counted) ? 0n : BigInt(Math.floor(counted / 1000));
  const unpriced = summary?.unknownCostProducts ?? 0;
  // Given to every reader, a warehouse included.
  const worth = summary?.totalValue;

  return (
    <SummaryStrip testId="rack-summary">
      <SummaryCard
        emphasis
        large
        small={phone}
        tall="left"
        icon={Boxes}
        label={t("racks.detail.countAndValue")}
        value={<Span data-testid="rack-summary-count">{(summary?.totalOnHand ?? 0n).toString()}</Span>}
        unit={t("racks.detail.pcs")}
        line={worth === undefined ? undefined : <Span data-testid="rack-summary-value">{formatRupiah(worth)}</Span>}
        // ⚠ THE VALUE IS A FLOOR, AND THE SCREEN SAYS SO: a product with no recorded cost adds nothing to it, so a shelf of
        // never-restocked goods would otherwise read as a confident small number.
        extra={
          worth !== undefined &&
          unpriced > 0 && (
            <Text fontSize="xs" color="warning.fg" title={t("racks.detail.unknownCostWhy")} data-testid="rack-summary-unknown-cost">
              {t("racks.detail.unknownCost", { count: unpriced })}
            </Text>
          )
        }
        testId="rack-summary-stock"
      />
      <SummaryCard
        large
        small={phone}
        icon={Package}
        label={t("racks.detail.productsHere")}
        value={<Span data-testid="rack-summary-products">{products ?? "—"}</Span>}
        note={t("racks.detail.productsHereNote")}
        testId="rack-summary-kinds"
      />
      {/* "Never counted" is a real answer for a new shelf, and it must not read as a date. Amber once the count is more than
          two weeks old, as every shelf's badge (LastCountBadge). */}
      <SummaryCard
        large
        small={phone}
        icon={ClipboardCheck}
        label={t("racks.detail.lastCounted")}
        value={
          <Span data-testid="rack-summary-last-counted">
            {countedUnix === 0n ? t("racks.detail.neverCounted") : formatUnixDate(countedUnix)}
          </Span>
        }
        muted={countedUnix === 0n}
        valueTone={lastCountState(countedUnix) === "overdue" ? "warning" : undefined}
        note={t("racks.detail.lastCountedNote")}
        testId="rack-summary-counted"
      />
    </SummaryStrip>
  );
}
