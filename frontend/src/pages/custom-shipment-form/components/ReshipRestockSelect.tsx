import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Combobox, Flex, HStack, Icon, Span, Stack, useListCollection } from "@chakra-ui/react";
import { ClipboardList } from "lucide-react";

import { ComboboxTextOnFill } from "../../../components/pickers/ComboboxTextOnFill";
import { SelectSheet } from "../../../components/pickers/SelectSheet";
import { useTeamsByIds } from "../../../features/teams/queries";
import type { ReshipOption } from "../../../features/customShipment/customShipments";
import { reshipLeft } from "../../../features/customShipment/customShipments";
import { useIsMobile } from "../../../layouts/shell";
import { searchOnlyWhatIsTyped } from "../../../lib/comboboxSearch";
import { formatUnixDate } from "../../../lib/datetime";

interface RestockItem {
  value: string;
  label: string;
  warehouse: string;
  received: string;
  broken: number;
  /** What a typed word is looked for in — the number, the warehouse, the suppliers' names. */
  words: string;
}

const itemMatches = (item: RestockItem, needle: string) => item.words.includes(needle);

// WHICH PROBLEM RESTOCK A RETURN EMPTIES — a search select, because a team's problem restocks grow with its business: by
// its number, its warehouse or a supplier its broken lines name. The list comes whole (CustomShipmentReshipOptions) and is
// narrowed in the field; on a phone it is a drawer from the bottom (a-phones-pickers-are-drawers).
//
//   [▤]  Restok #503  [2 rusak]
//        Gudang Pusat · 12 Des 2026
export function ReshipRestockSelect({
  options,
  value,
  onChange,
  title,
  testId,
}: {
  /** The restocks with broken goods left — `undefined` while they are being read. */
  options: ReshipOption[] | undefined;
  value: bigint;
  onChange: (restockId: bigint) => void;
  /** The field's name — the drawer's title. */
  title: string;
  testId: string;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const teams = useTeamsByIds({ ids: (options ?? []).map((o) => o.warehouseId) });

  const items = useMemo(
    () =>
      (options ?? []).map((o): RestockItem => {
        const id = o.restockId.toString();
        // The team names arrive later than the options — the rows follow them.
        const warehouse = teams.data?.[o.warehouseId.toString()]?.name || t("customShipment.teamRef", { id: o.warehouseId.toString() });
        const label = t("customShipment.detail.restockRef", { id });

        return {
          value: id,
          label,
          warehouse,
          received: formatUnixDate(o.acceptedAtUnix),
          broken: Number(o.lines.reduce((sum, line) => sum + reshipLeft(line), 0n)),
          words: [label, warehouse, ...o.lines.map((line) => line.supplier?.name ?? "")].join(" ").toLowerCase(),
        };
      }),
    [options, teams.data, t],
  );

  const { collection, filter, set } = useListCollection<RestockItem>({
    initialItems: [],
    itemToString: (item) => item.label,
    itemToValue: (item) => item.value,
    filter: (_itemText, filterText, item) => {
      const needle = filterText.trim().toLowerCase();
      return !needle || itemMatches(item, needle);
    },
  });
  const [filled, setFilled] = useState<string | null>(null);

  useEffect(() => {
    set(items);
    if (options) setFilled(String(items.length));
  }, [items, options, set]);

  const emptyText = t("customShipment.form.noRestock");
  const placeholder = t("customShipment.form.restockPlaceholder");
  const optionTestId = (item: RestockItem) => `${testId}-option-${item.value}`;

  if (phone) {
    return (
      <SelectSheet<RestockItem>
        title={title}
        items={options ? items : undefined}
        valueOf={(item) => item.value}
        matches={itemMatches}
        renderOption={(item) => <RestockOption item={item} />}
        renderValue={(item) => <Span lineClamp={1}>{item.label}</Span>}
        value={value > 0n ? value.toString() : null}
        onPick={(item) => onChange(BigInt(item.value))}
        placeholder={placeholder}
        searchPlaceholder={t("customShipment.form.restockSearch")}
        emptyText={emptyText}
        noMatchText={t("customShipment.form.restockNoMatch")}
        icon={ClipboardList}
        testId={testId}
        optionTestId={optionTestId}
      />
    );
  }

  return (
    <Combobox.Root
      collection={collection}
      {...searchOnlyWhatIsTyped(filter)}
      selectionBehavior="replace"
      openOnClick
      value={value > 0n ? [value.toString()] : []}
      onValueChange={(e) => onChange(e.value[0] ? BigInt(e.value[0]) : 0n)}
    >
      <ComboboxTextOnFill filled={filled} />
      <Combobox.Control>
        {/* The icon at the field's start, as the warehouse field beside it. */}
        <Icon as={ClipboardList} boxSize="4" color="fg.muted" position="absolute" insetStart="3" top="50%" translate="0 -50%" zIndex="1" pointerEvents="none" aria-hidden />
        <Combobox.Input ps="9" data-testid={testId} placeholder={placeholder} />
        <Combobox.IndicatorGroup>
          <Combobox.Trigger />
        </Combobox.IndicatorGroup>
      </Combobox.Control>
      <Combobox.Positioner>
        <Combobox.Content>
          <Combobox.Empty>{items.length === 0 ? emptyText : t("customShipment.form.restockNoMatch")}</Combobox.Empty>
          {collection.items.map((item) => (
            <Combobox.Item item={item} key={item.value} data-testid={optionTestId(item)}>
              <RestockOption item={item} />
              <Combobox.ItemIndicator />
            </Combobox.Item>
          ))}
        </Combobox.Content>
      </Combobox.Positioner>
    </Combobox.Root>
  );
}

/** A restock as an option — its icon first (a-picker-option-leads-with-its-kind), its number and what is broken, where and when it came. */
function RestockOption({ item }: { item: RestockItem }) {
  const { t } = useTranslation();

  return (
    <Flex align="center" gap="2.5" minW="0">
      <Flex boxSize="8" flexShrink={0} align="center" justify="center" borderRadius="l2" bg="bg.muted" color="fg.muted">
        <Icon as={ClipboardList} boxSize="4" aria-hidden />
      </Flex>
      <Stack gap="0.5" minW="0">
        <HStack gap="2">
          <Span lineClamp={1}>{item.label}</Span>
          <Badge colorPalette="error" size="sm" flexShrink={0}>
            {t("customShipment.form.brokenUnits", { count: item.broken })}
          </Badge>
        </HStack>
        <Span color="fg.muted" fontSize="xs" lineClamp={1}>
          {item.warehouse} · {item.received}
        </Span>
      </Stack>
    </Flex>
  );
}
