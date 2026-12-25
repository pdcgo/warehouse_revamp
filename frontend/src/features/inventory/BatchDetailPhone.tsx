import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, Flex, Stack } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import { FileText, History, Package } from "lucide-react";

import type { CompactAction } from "../../components/chrome/CompactActions";
import { FootActions } from "../../components/chrome/FootActions";
import { SectionNav } from "../../components/chrome/SectionNav";
import { FILLS_PHONE, useHoldsPhoneFoot } from "../../layouts/shell";

type TabKey = "stock" | "history" | "info";

const TABS: { key: TabKey; titleKey: string; icon: LucideIcon }[] = [
  { key: "stock", titleKey: "batchDetail.tabStock", icon: Package },
  { key: "history", titleKey: "batchDetail.tabHistory", icon: History },
  { key: "info", titleKey: "batchDetail.tabInfoShort", icon: FileText },
];

// A BATCH'S PAGE ON A PHONE — the warehouse's and a selling team's, in the shape of the other stock pages there (a restock, a
// transfer, a return): the title, its tabs, one of them shown, and the page's act at the foot of the first.
//
//   ←  Batch #5031 [Tersedia] [⧗ 20 hari lagi]
//   (🚚 Restok #503 ›)
//   (▣ Stok) (↺ Riwayat) (🗎 Info)
//   the product, its five cards, its racks
//   [               ✎ Sesuaikan               ]
//
// The tabs scroll away with the title; only the title's bar sticks. No tab bar on any of the tabs
// (a-phone-detail-page-has-no-tab-bar).
export function BatchDetailPhone({
  prefix,
  strip,
  head,
  content,
  actions,
  children,
}: {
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
  const [tab, setTab] = useState<TabKey>("stock");
  const tabTestId = (key: TabKey) => `${prefix}-tab-${key}`;
  useHoldsPhoneFoot(true);

  return (
    <Flex
      {...FILLS_PHONE}
      direction="column"
      flex="1"
      minW="0"
      layerStyle="phoneText"
      animationStyle="enter"
      data-testid={`${prefix}-page`}
    >
      {strip}
      <Stack gap="section" flex="1" minW="0">
        {head}
        <SectionNav
          compact
          wrap
          select
          sections={TABS.map(({ key, titleKey, icon }) => ({ key, label: t(titleKey), icon }))}
          ariaLabel={t("batchDetail.navLabel")}
          active={tab}
          onSelect={setTab}
          testIdOf={tabTestId}
        />
        <Box
          key={tab}
          role="tabpanel"
          aria-labelledby={tabTestId(tab)}
          flex="1"
          minW="0"
          animationStyle="swap"
          data-testid={`${prefix}-panel-${tab}`}
        >
          {content[tab]}
        </Box>
        {tab === "stock" && (
          <FootActions outlined menuLabel={t("batchDetail.actions")} testId={`${prefix}-foot`} actions={actions} />
        )}
      </Stack>
      {children}
    </Flex>
  );
}
