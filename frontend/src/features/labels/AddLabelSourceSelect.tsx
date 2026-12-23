import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Combobox, Flex, Portal, Stack, Text, useListCollection } from "@chakra-ui/react";

import { searchOnlyWhatIsTyped } from "../../lib/comboboxSearch";
import type { LabelKind, SourceId } from "./labelSet";

/** One transaction offered — its number, its status, and a line saying what is in the box and its resi. */
export interface LabelSourceOption {
  id: bigint;
  status: ReactNode;
  line: string;
}

// ONE MORE ONTO CETAK LABEL (labels-print-several-restocks).
//
// A SEARCH SELECT, because a warehouse's deliveries grow without end: it opens on the newest Tiba and Diterima ones with
// nothing typed (every-combobox-reopens-whole) and the screen searches the server as typed. Only those two statuses are
// offered: nothing else has labels. One already on the page is there, disabled, with no word about it (as Terima's taken
// racks).
//
// It is an ACTION, not a field: a pick adds it and the box starts over, empty, for the next one.
export function AddLabelSourceSelect({
  kind,
  options,
  loading,
  onSearch,
  taken,
  onAdd,
  disabled = false,
  words,
}: {
  kind: LabelKind;
  options: LabelSourceOption[] | undefined;
  loading: boolean;
  /** What is typed, as it is typed. */
  onSearch: (term: string) => void;
  /** The ones already on the page. */
  taken: SourceId[];
  onAdd: (id: SourceId) => void;
  /** The print is full (at-most-fifty-restocks-a-print). */
  disabled?: boolean;
  words: { placeholder: string; label: string; none: string };
}) {
  const { t } = useTranslation();
  // Each pick remounts the box, so it is empty again rather than holding the one just added.
  const [round, setRound] = useState(0);

  // Read through a ref: the collection keeps the options it was built with, and one taken off the page must be pickable
  // again without waiting for the next search.
  const takenRef = useRef(taken);
  takenRef.current = taken;

  const { collection, set } = useListCollection<LabelSourceOption>({
    initialItems: [],
    itemToString: (option) => `#${option.id.toString()}`,
    itemToValue: (option) => option.id.toString(),
    isItemDisabled: (option) => takenRef.current.includes(option.id.toString()),
  });

  useEffect(() => {
    set(options ?? []);
  }, [options, set]);

  return (
    <Combobox.Root
      key={round}
      collection={collection}
      disabled={disabled}
      openOnClick
      value={[]}
      onValueChange={(e) => {
        const picked = e.value[0];
        if (picked === undefined) return;
        onAdd(picked);
        onSearch("");
        setRound((n) => n + 1);
      }}
      {...searchOnlyWhatIsTyped(onSearch)}
      data-testid={`labels-add-${kind}`}
    >
      <Combobox.Control>
        <Combobox.Input placeholder={words.placeholder} aria-label={words.label} />
        <Combobox.IndicatorGroup>
          <Combobox.Trigger />
        </Combobox.IndicatorGroup>
      </Combobox.Control>

      <Portal>
        <Combobox.Positioner>
          <Combobox.Content>
            <Combobox.Empty>{loading ? t("restock.labels.restocks.loading") : words.none}</Combobox.Empty>
            {collection.items.map((option) => (
              // Two lines: the number and its status; under it what is in the box and its resi.
              <Combobox.Item item={option} key={option.id.toString()} data-testid={`labels-add-${kind}-option-${option.id.toString()}`}>
                <Stack gap="0.5" minW="0" flex="1">
                  <Flex align="center" gap="2">
                    <Text fontWeight="bold">#{option.id.toString()}</Text>
                    {option.status}
                  </Flex>
                  <Text fontSize="xs" color="fg.muted" truncate>
                    {option.line}
                  </Text>
                </Stack>
              </Combobox.Item>
            ))}
          </Combobox.Content>
        </Combobox.Positioner>
      </Portal>
    </Combobox.Root>
  );
}
