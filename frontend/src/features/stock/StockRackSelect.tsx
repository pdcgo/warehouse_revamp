import { useEffect, useState } from "react";
import { Combobox, Portal, Spinner, useListCollection } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { ComboboxTextOnFill } from "../../components/pickers/ComboboxTextOnFill";
import { useStockRackOptions } from "./queries";
import { searchOnlyWhatIsTyped } from "../../lib/comboboxSearch";
import { useDebounced } from "../../lib/useDebounced";

export interface PickedRack {
  id: bigint;
  name: string;
}

// A rack of THIS warehouse, searched on the server — racks grow with the building (a search select). stock_service's
// racks, not the shared RackSelect's, which reads another service.
//
// The picked rack rides in the collection even when the current search does not return it, so the field never
// resolves its value against a list that lacks it (the #131 blank-field trap, from the server-search side).
export function StockRackSelect({
  warehouseId,
  value,
  onChange,
  excludeRackId,
  clearable = true,
  ariaLabel,
  testId,
}: {
  warehouseId: bigint;
  value?: PickedRack;
  onChange: (rack: PickedRack | undefined) => void;
  /** A rack never offered — the one the goods are leaving. */
  excludeRackId?: bigint;
  /** False where the field falls back to a default: cleared, it would read blank over a rack that is still set. */
  clearable?: boolean;
  ariaLabel?: string;
  testId: string;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const term = useDebounced(search.trim());
  const query = useStockRackOptions(warehouseId, term);
  const { collection, set } = useListCollection<PickedRack>({
    initialItems: [],
    itemToString: (r) => r.name,
    itemToValue: (r) => r.id.toString(),
  });

  useEffect(() => {
    const racks: PickedRack[] = (query.data ?? [])
      .filter((r) => r.id !== excludeRackId)
      .map((r) => ({ id: r.id, name: r.name }));
    if (value && !racks.some((r) => r.id === value.id)) racks.push(value);
    set(racks);
  }, [query.data, value, excludeRackId, set]);

  return (
    <Combobox.Root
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
      // The racks have landed — a story opens the field only then.
      data-ready={query.data !== undefined || undefined}
    >
      {/* A prefilled field reads its text again once its rack is in the list, cached racks or not (#131, #388). */}
      <ComboboxTextOnFill
        filled={value && collection.items.some((r) => r.id === value.id) ? `${value.id}:${value.name}` : null}
      />
      <Combobox.Control>
        <Combobox.Input placeholder={t("stock.placement.rackPlaceholder")} aria-label={ariaLabel ?? t("stock.placement.rack")} />
        <Combobox.IndicatorGroup>
          {clearable && <Combobox.ClearTrigger />}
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
