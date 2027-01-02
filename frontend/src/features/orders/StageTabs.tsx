import type { ReactNode } from "react";
import { Flex, Tabs } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { FilterChips } from "../../components/chrome/FilterChips";
import { ALL_STAGE, SELLER_TABS, sellerTabOf, WAREHOUSE_GROUP, WAREHOUSE_STAGES } from "./stages";

// THE STATUS FILTER: All, then a tab per status in the status diagram's order — the warehouse's five in ONE tab, Proses
// Gudang, with its own row of sub tabs under it while it is picked, named as the warehouse's own list names them:
//
//   Semua · PROSES GUDANG · Dikirim · Selesai · …                                  [Statistik ⌄]
//                  ─────────────
//   (Semua) (Perlu konfirmasi) (Pengambilan) (Pengemasan) (Selesai dikemas) (Sudah diserahkan)
//
// ⚠ NO COUNTS ON THE TABS (owner: *"tabs gaada angkanya"*, `the-status-tabs-carry-no-counts`). A count is a census read
// on every visit and every filter change, for twelve badges somebody glances past on the way to a tab. How many orders
// sit in each status is what the statistics answer — shut until asked (`the-statistics-are-shut-and-read-when-opened`).
//
// The seller's order list draws it. Drafts is not on it — the drafts are a list of their own, reached from the menu
// (`the-drafts-are-a-list-of-their-own`). The warehouse's list draws its own steps.
export function StageTabs({
  value,
  onSelect,
  end,
}: {
  /** What is picked: a stage id, `WAREHOUSE_GROUP`, or `ALL_STAGE`. */
  value: string;
  onSelect: (value: string) => void;
  /**
   * What closes the row on its right — the Statistik button (a-statistics-button-ends-the-tab-row). It stays put while the
   * tabs scroll in the width left to them, and the row's rule runs on under it.
   */
  end?: ReactNode;
}) {
  const { t } = useTranslation();

  return (
    <Flex align="stretch" w="full" minW="0">
      <Tabs.Root
        value={sellerTabOf(value)}
        onValueChange={(e) => onSelect(e.value)}
        flex="1"
        minW="0"
      >
        {/* ⚠ ONE ROW (owner), AND IT SCROLLS SIDEWAYS when it does not fit (one-tab-per-status) — nine
            tabs do not fit a small window, let alone a phone. Scrolling was refused once, while four of the
            tabs could hold no order and would have hidden off the edge with nothing saying they exist;
            every tab is a real status now, so that reason is gone and wrapping to three rows is not.

            ⚠ A TRIGGER MUST REFUSE TO SHRINK. A flex child shrinks before it scrolls, so without
            `flexShrink="0"` the labels squash into each other instead. */}
        <Tabs.List flexWrap="nowrap" overflowX="auto" overflowY="hidden" maxW="full">
          <Tabs.Trigger
            value={ALL_STAGE}
            flexShrink="0"
            whiteSpace="nowrap"
            data-testid={`orders-tab-${ALL_STAGE}`}
          >
            {t("orders.tab.allStatus")}
          </Tabs.Trigger>

          {SELLER_TABS.map((id) => (
            <Tabs.Trigger
              key={id}
              value={id}
              flexShrink="0"
              whiteSpace="nowrap"
              data-testid={`orders-tab-${id}`}
            >
              {t(id === WAREHOUSE_GROUP ? "orders.tab.warehouse" : `orders.stage.${id}`)}
            </Tabs.Trigger>
          ))}

          {/* One underline, sliding to the picked tab (motion-is-small-quick-and-shared). The rows under it do not fade:
              a tab is a filter (a-filter-answers-as-it-changes). */}
          <Tabs.Indicator />
        </Tabs.List>
      </Tabs.Root>

      {end && (
        <Flex align="center" flexShrink={0} ps="2" borderBottomWidth="1px" borderColor="border">
          {end}
        </Flex>
      )}
    </Flex>
  );
}

// The All chip's own value: the tab above is already `orders-tab-warehouse`.
export const WHOLE_GROUP = "warehouse-all";

// PROSES GUDANG'S SUB TABS — every order the warehouse is working on, or one step of it. Drawn only while that tab (or a
// status under it) is picked. A desktop's row: on a phone they are the statuses' own pills (SellerOrders).
export function WarehouseStageTabs({ value, onSelect }: { value: string; onSelect: (value: string) => void }) {
  const { t } = useTranslation();

  if (sellerTabOf(value) !== WAREHOUSE_GROUP) {
    return null;
  }

  return (
    <FilterChips<string>
      value={value === WAREHOUSE_GROUP ? WHOLE_GROUP : value}
      all={WHOLE_GROUP}
      allLabel={t("common.all")}
      options={WAREHOUSE_STAGES.map((stage) => ({ value: stage.id, label: t(`orders.stage.${stage.id}`) }))}
      onChange={(next) => onSelect(next === WHOLE_GROUP ? WAREHOUSE_GROUP : next)}
      ariaLabel={t("orders.tab.warehouse")}
      testId="orders-tab"
    />
  );
}
