import { useEffect, useState } from "react";
import { Combobox, Portal, Spinner, useListCollection } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { useStockRackOptions } from "../../../features/stock/queries";
import { searchOnlyWhatIsTyped } from "../../../lib/comboboxSearch";
import { useDebounced } from "../../../lib/useDebounced";

export interface PickedRack {
  id: bigint;
  name: string;
}

// A rack of THIS warehouse, searched on the server — racks grow with the building (a search select). stock_service's
// racks, not the shared RackSelect's, which reads another service.
//
// The picked rack rides in the collection even when the current search does not return it, so the field never
// resolves its value against a list that lacks it (the #131 blank-field trap, from the server-search side).
export function PlacementRackSelect({
  warehouseId,
  value,
  onChange,
  testId,
}: {
  warehouseId: bigint;
  value?: PickedRack;
  onChange: (rack: PickedRack | undefined) => void;
  testId: string;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const term = useDebounced(search.trim());
  const query = useStockRackOptions(warehouseId, term);
  // A latch, not `query.data !== undefined`: every new search starts without data, and flipping the key back would
  // remount the field mid-typing.
  const [filled, setFilled] = useState(false);
  if (!filled && query.data !== undefined) setFilled(true);

  const { collection, set } = useListCollection<PickedRack>({
    initialItems: [],
    itemToString: (r) => r.name,
    itemToValue: (r) => r.id.toString(),
  });

  useEffect(() => {
    const racks: PickedRack[] = (query.data ?? []).map((r) => ({ id: r.id, name: r.name }));
    if (value && !racks.some((r) => r.id === value.id)) racks.push(value);
    set(racks);
  }, [query.data, value, set]);

  return (
    <Combobox.Root
      // Remounted once when the first page of racks lands — Zag derives the field's text at init (#131).
      key={filled ? "ready" : "loading"}
      openOnClick
      collection={collection}
      value={value ? [value.id.toString()] : []}
      onValueChange={(e) => {
        const picked = collection.items.find((r) => r.id.toString() === e.value[0]);
        // Clearing emits undefined — the line has no rack again, never the old one.
        onChange(picked);
      }}
      {...searchOnlyWhatIsTyped(setSearch)}
      data-testid={testId}
      // Says the remount above has happened — a story opens the field only after it, or the remount closes it.
      data-ready={filled || undefined}
    >
      <Combobox.Control>
        <Combobox.Input placeholder={t("stock.placement.rackPlaceholder")} aria-label={t("stock.placement.rack")} />
        <Combobox.IndicatorGroup>
          <Combobox.ClearTrigger />
          <Combobox.Trigger />
        </Combobox.IndicatorGroup>
      </Combobox.Control>

      <Portal>
        <Combobox.Positioner>
          <Combobox.Content>
            {query.data === undefined ? (
              <Combobox.Empty>
                <Spinner size="sm" colorPalette="brand" />
              </Combobox.Empty>
            ) : (
              <>
                <Combobox.Empty>{t("stock.placement.rackEmpty")}</Combobox.Empty>
                {collection.items.map((rack) => (
                  <Combobox.Item item={rack} key={rack.id.toString()} data-testid={`${testId}-option-${rack.name}`}>
                    {rack.name}
                    <Combobox.ItemIndicator />
                  </Combobox.Item>
                ))}
              </>
            )}
          </Combobox.Content>
        </Combobox.Positioner>
      </Portal>
    </Combobox.Root>
  );
}
