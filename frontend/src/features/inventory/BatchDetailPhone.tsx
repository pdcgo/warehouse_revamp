import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { LucideIcon } from "lucide-react";
import { FileText, History, Package } from "lucide-react";

import type { CompactAction } from "../../components/chrome/CompactActions";
import { StockDetailPhone } from "./StockDetailPhone";

type TabKey = "stock" | "history" | "info";

const TABS: { key: TabKey; titleKey: string; icon: LucideIcon }[] = [
  { key: "stock", titleKey: "batchDetail.tabStock", icon: Package },
  { key: "history", titleKey: "batchDetail.tabHistory", icon: History },
  { key: "info", titleKey: "batchDetail.tabInfoShort", icon: FileText },
];

// A BATCH'S PAGE ON A PHONE — the warehouse's and a selling team's (StockDetailPhone):
//
//   ←  Batch #5031 [Tersedia] [⧗ 20 hari lagi]
//   (🚚 Restok #503 ›)
//   (▣ Stok) (↺ Riwayat) (🗎 Info)
//   the product, its five cards, its racks
//   [               ✎ Sesuaikan               ]
export function BatchDetailPhone(props: {
  /** The page's test-id prefix. */
  prefix: string;
  /** The title's bar, once the title has scrolled behind it. */
  strip: ReactNode;
  /** The title row, and what stands under it. */
  head: ReactNode;
  content: Record<TabKey, ReactNode>;
  /** The page's acts — none for somebody who only reads. */
  actions: CompactAction[];
  /** The page's dialogs. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();

  return (
    <StockDetailPhone
      {...props}
      tabs={TABS.map(({ key, titleKey, icon }) => ({ key, label: t(titleKey), icon }))}
      tabsLabel={t("batchDetail.navLabel")}
      actionsLabel={t("batchDetail.actions")}
    />
  );
}
