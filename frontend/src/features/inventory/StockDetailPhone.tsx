import { type ReactNode, useState } from "react";
import { Box, Flex, Stack } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";

import type { CompactAction } from "../../components/chrome/CompactActions";
import { FootActions } from "../../components/chrome/FootActions";
import { SectionNav } from "../../components/chrome/SectionNav";
import { FILLS_PHONE, useHoldsPhoneFoot } from "../../layouts/shell";

// A STOCK RECORD'S PAGE ON A PHONE — a batch's (the warehouse's and a selling team's) and a rack's, in the shape of the other
// stock pages there: the title, its tabs, one of them shown, and the page's acts at the foot of the first.
//
//   ←  the title
//   (▣ …) (↺ Riwayat) (🗎 Info)
//   the open tab
//   [⋯] [               the main act               ]
//
// The tabs scroll away with the title; only the title's bar sticks. No tab bar on any of the tabs
// (a-phone-detail-page-has-no-tab-bar).
export function StockDetailPhone<K extends string>({
  prefix,
  strip,
  head,
  tabs,
  tabsLabel,
  content,
  actions,
  actionsLabel,
  children,
}: {
  /** The page's test-id prefix. */
  prefix: string;
  /** The title's bar, once the title has scrolled behind it. */
  strip: ReactNode;
  /** The title row, and what stands under it. */
  head: ReactNode;
  /** In order; the first is open, and the acts are at its foot. */
  tabs: { key: K; label: string; icon: LucideIcon }[];
  tabsLabel: string;
  content: Record<K, ReactNode>;
  /** The page's acts — none for somebody who only reads. */
  actions: CompactAction[];
  /** What the ⋯ is called, past two acts. */
  actionsLabel: string;
  /** The page's dialogs. */
  children?: ReactNode;
}) {
  const first = tabs[0]!.key;
  const [tab, setTab] = useState<K>(first);
  const tabTestId = (key: K) => `${prefix}-tab-${key}`;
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
        <SectionNav compact wrap select sections={tabs} ariaLabel={tabsLabel} active={tab} onSelect={setTab} testIdOf={tabTestId} />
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
        {tab === first && (
          <FootActions
            outlined
            menuLabel={actionsLabel}
            menuTestId={`${prefix}-more`}
            testId={`${prefix}-foot`}
            actions={actions}
          />
        )}
      </Stack>
      {children}
    </Flex>
  );
}
