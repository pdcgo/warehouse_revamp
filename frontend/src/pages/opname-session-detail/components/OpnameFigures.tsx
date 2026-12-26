import { useTranslation } from "react-i18next";
import { Box, Progress } from "@chakra-ui/react";
import { ClipboardCheck, Grid3x3, Package, Scale } from "lucide-react";

import { countedPercent } from "../../../features/opname/OpnameProgress";
import { SummaryCard, SummaryStrip } from "../../../features/orders/SummaryCard";
import type { OpnameSession } from "../../../gen/warehouse/inventory/v1/opname_pb";
import { useIsMobile } from "../../../layouts/shell";

/** HOW FAR THE COUNT HAS GOT, AND WHAT IT FOUND — the rows counted lead, with their bar; then the ones that differ. */
export function OpnameFigures({ session }: { session: OpnameSession }) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const share = countedPercent(session.countedRowCount, session.rowCount);
  const base = { large: true, small: phone } as const;

  return (
    <SummaryStrip testId="opname-detail-summary">
      <SummaryCard
        {...base}
        emphasis
        icon={ClipboardCheck}
        label={t("opnameSession.detail.summary.counted")}
        value={`${session.countedRowCount} / ${session.rowCount}`}
        extra={
          <Box pt="1.5">
            <Progress.Root size="xs" shape="full" colorPalette={share === 100 ? "success" : "brand"} value={share}>
              <Progress.Track>
                <Progress.Range />
              </Progress.Track>
            </Progress.Root>
          </Box>
        }
        testId="opname-summary-counted"
      />
      <SummaryCard
        {...base}
        icon={Scale}
        label={t("opnameSession.detail.summary.differences")}
        value={session.differenceRowCount.toString()}
        valueTone={session.differenceRowCount > 0n ? "warning" : undefined}
        note={t("opnameSession.detail.summary.differencesLine")}
        testId="opname-summary-differences"
      />
      <SummaryCard
        {...base}
        icon={Grid3x3}
        label={t("opnameSession.detail.summary.racks")}
        value={session.rackCount.toString()}
        note={t("opnameSession.detail.summary.racksLine")}
        testId="opname-summary-racks"
      />
      <SummaryCard
        {...base}
        icon={Package}
        label={t("opnameSession.detail.summary.products")}
        value={session.productCount.toString()}
        note={t("opnameSession.detail.summary.productsLine")}
        testId="opname-summary-products"
      />
    </SummaryStrip>
  );
}
