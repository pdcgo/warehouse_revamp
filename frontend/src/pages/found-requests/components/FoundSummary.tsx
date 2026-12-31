import { useTranslation } from "react-i18next";
import { ClipboardCheck, Clock, type LucideIcon, PackageSearch, ShoppingBag } from "lucide-react";

import { NotImplemented } from "../../../features/pending/NotImplemented";
import type { FoundWaitingSources } from "../../../features/inventory/foundRequests";
import { SummaryCard, SummaryStrip } from "../../../features/orders/SummaryCard";
import { useIsMobile } from "../../../layouts/shell";
import { FOUND_PENDING } from "../pending";

const CARDS: { key: keyof FoundWaitingSources; icon: LucideIcon }[] = [
  { key: "waiting", icon: Clock },
  { key: "report", icon: PackageSearch },
  { key: "count", icon: ClipboardCheck },
  { key: "order", icon: ShoppingBag },
];

/**
 * WHAT WAITS, AND WHERE IT CAME FROM — the sum first, then its three parts, which add up to it. The parts are what stands
 * under a row's status: a lost order's number, a stock count holding the product, else a plain report. Four cards, so a
 * phone pairs them two by two.
 */
export function FoundSummary({ sources }: { sources: FoundWaitingSources | undefined }) {
  const { t } = useTranslation();
  const phone = useIsMobile();

  return (
    <SummaryStrip testId="found-summary">
      {CARDS.map(({ key, icon }) => (
        <SummaryCard
          key={key}
          large
          small={phone}
          emphasis={key === "waiting"}
          icon={icon}
          label={t(`foundRequest.stat.${key}`)}
          mark={key === "waiting" ? <NotImplemented list={FOUND_PENDING} id="stats" /> : undefined}
          value={sources ? sources[key].toString() : "—"}
          unit={t("foundRequest.stat.unit")}
          note={t(`foundRequest.stat.${key}Note`)}
          testId={`found-stat-${key}`}
        />
      ))}
    </SummaryStrip>
  );
}
