import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Select, createListCollection } from "@chakra-ui/react";

import type { SortState } from "../../../components/chrome/SortableHeader";
import type { RackSortKey } from "../../../features/stock/queries";

const DEFAULT = "default";
const OPTIONS: [RackSortKey, "asc" | "desc"][] = [
  ["skuCount", "desc"],
  ["skuSum", "desc"],
  ["createdAt", "desc"],
  ["name", "asc"],
  ["name", "desc"],
];

// The headings' sort, for a PHONE — no headings to tap there, so the filter sheet carries it
// (a-table-sorts-from-its-headings). Inline, not portalled: it lives in the sheet, a portal of its own.
export function RackSortSelect({
  value,
  onChange,
}: {
  value: SortState<RackSortKey> | null;
  onChange: (next: SortState<RackSortKey> | null) => void;
}) {
  const { t } = useTranslation();

  const collection = useMemo(
    () =>
      createListCollection({
        items: [
          { label: t("stock.racks.sort.default"), value: DEFAULT },
          ...OPTIONS.map(([by, dir]) => ({ label: t(`stock.racks.sort.${by}.${dir}`), value: `${by}:${dir}` })),
        ],
      }),
    [t],
  );

  return (
    <Select.Root
      collection={collection}
      width="full"
      value={[value ? `${value.by}:${value.dir}` : DEFAULT]}
      onValueChange={(e) => {
        const picked = e.value[0];
        if (!picked || picked === DEFAULT) {
          onChange(null);
          return;
        }
        const [by, dir] = picked.split(":") as [RackSortKey, "asc" | "desc"];
        onChange({ by, dir });
      }}
    >
      <Select.HiddenSelect />
      <Select.Label>{t("stock.racks.sort.label")}</Select.Label>
      <Select.Control>
        <Select.Trigger data-testid="rack-sort-select">
          <Select.ValueText />
        </Select.Trigger>
        <Select.IndicatorGroup>
          <Select.Indicator />
        </Select.IndicatorGroup>
      </Select.Control>
      <Select.Positioner>
        <Select.Content>
          {collection.items.map((item) => (
            <Select.Item item={item} key={item.value}>
              {item.label}
              <Select.ItemIndicator />
            </Select.Item>
          ))}
        </Select.Content>
      </Select.Positioner>
    </Select.Root>
  );
}
