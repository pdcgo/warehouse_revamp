import { useTranslation } from "react-i18next";
import { Badge, Tabs } from "@chakra-ui/react";

import { SHOP_STATUS_FILTERS, type ShopStatusCounts, type ShopStatusFilter } from "../../../features/shops/status";

// THE SHOPS LIST'S STATUS, AS TABS (open-and-closed-shops-are-tabs) — between the header and the filters, the dropdown
// they replace gone from the strip:
//
//   Open 12 · Closed 3 · All 15
//   [⌕ Search] [All marketplaces ▾] [Any primary CS ▾] [⚙ Filter]
//
// Open is the default. Each tab carries how many shops it holds under the search and the filters — ShopList's own
// `status_counts`, read beside the rows (no second call); All is the other two together. The number lands with the
// rows: the label alone until they do. The look is the warehouse order list's counted tabs (OrderTabs): ONE ROW THAT
// SCROLLS SIDEWAYS when it does not fit a phone, a trigger that never shrinks, the count a small badge after the label.
export function ShopStatusTabs({
  value,
  counts,
  onSelect,
}: {
  value: ShopStatusFilter;
  /** Each tab's count; absent while the rows load — the labels stand alone then. */
  counts: ShopStatusCounts | undefined;
  onSelect: (next: ShopStatusFilter) => void;
}) {
  const { t } = useTranslation();
  // Literal keys, so keys.test.ts checks each one.
  const labels: Record<ShopStatusFilter, string> = {
    open: t("shops.status.tab.open"),
    closed: t("shops.status.tab.closed"),
    all: t("shops.status.tab.all"),
  };

  return (
    <Tabs.Root value={value} onValueChange={(e) => onSelect(e.value as ShopStatusFilter)}>
      <Tabs.List flexWrap="nowrap" overflowX="auto" overflowY="hidden" maxW="full" aria-label={t("shops.status.label")}>
        {SHOP_STATUS_FILTERS.map((status) => (
          <Tabs.Trigger
            key={status}
            value={status}
            flexShrink="0"
            whiteSpace="nowrap"
            data-testid={`shops-tab-${status}`}
          >
            {labels[status]}
            {counts && (
              <Badge size="xs" variant="subtle" data-testid={`shops-tab-count-${status}`}>
                {counts[status]}
              </Badge>
            )}
          </Tabs.Trigger>
        ))}

        {/* One underline, sliding to the picked tab (motion-is-small-quick-and-shared). */}
        <Tabs.Indicator />
      </Tabs.List>
    </Tabs.Root>
  );
}
