import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Span } from "@chakra-ui/react";
import { Hourglass, Layers, Wallet } from "lucide-react";

import { useIsMobile } from "../../layouts/shell";
import { SummaryCard, SummaryStrip } from "../orders/SummaryCard";

/**
 * THE FIGURES OVER A BATCH LIST — the warehouse's and a selling team's alike, over the whole filtered set: how many batches,
 * what their ready units are worth, how many expire within 30 days.
 *
 *   a desktop, and a wide phone      [Batch 6] [Nilai siap Rp 1.630.008] [Kedaluwarsa ≤ 30 hari 3]
 *
 *   a phone under 600px              ┌ Batch       ┐ ┌ Kedaluwarsa ┐    the expiry two rows high at the right, its words
 *                                    │ 6           │ │ ≤ 30 hari   │    larger: its name is the longest, and wraps there
 *                                    ├ Nilai siap  ┤ │ 3           │    without leaving a card beside it short
 *                                    └ Rp 1.630.008┘ └─────────────┘
 */
export function BatchSummary({
  list,
  count,
  readyValue,
  expiring,
  expiringTone,
  expiringMark,
}: {
  /** The list's test-id prefix. */
  list: string;
  count: ReactNode;
  readyValue: ReactNode;
  expiring: ReactNode;
  /** `warning` while something is about to expire. */
  expiringTone?: "warning";
  /** A ⚠ beside its name, while the figure is a stand-in. */
  expiringMark?: ReactNode;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  return (
    <SummaryStrip testId={`${list}-summary`}>
      <SummaryCard
        emphasis
        large
        small={isMobile}
        icon={Layers}
        label={t("batches.statBatches")}
        value={<Span data-testid={`${list}-stat-count`}>{count}</Span>}
        note={t("batches.statBatchesNote")}
        testId={`${list}-stat-batches`}
      />
      <SummaryCard
        large
        small={isMobile}
        icon={Wallet}
        label={t("batches.statReadyValue")}
        value={<Span data-testid={`${list}-stat-value`}>{readyValue}</Span>}
        note={t("batches.statReadyValueNote")}
        testId={`${list}-stat-ready-value`}
      />
      <SummaryCard
        large
        small={isMobile}
        tall={isMobile ? "right" : undefined}
        icon={Hourglass}
        tone={expiringTone}
        label={t("batches.statExpiring")}
        mark={expiringMark}
        value={<Span data-testid={`${list}-stat-expiring`}>{expiring}</Span>}
        note={t("batches.statExpiringNote")}
        testId={`${list}-stat-expiring-card`}
      />
    </SummaryStrip>
  );
}
