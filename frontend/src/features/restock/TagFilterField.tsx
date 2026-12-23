import { type ElementType, type ReactNode, useEffect, useState } from "react";
import { Combobox, Flex, Icon, Tag, useComboboxContext, useListCollection } from "@chakra-ui/react";

import { useInFilterSheet } from "../../components/chrome/FilterBar";
import { ComboboxTextOnFill } from "../../components/pickers/ComboboxTextOnFill";
import { searchOnlyWhatIsTyped } from "../../lib/comboboxSearch";
import { RestockTagChip } from "./RestockTagChips";
import type { RestockTag } from "./restockTags";

// THE TAG FILTER OF EVERY TAGGED LIST — the restocks', the orders', the products' and the custom shipments' (each its own
// RestockTagFilter / OrderTagFilter / ProductTagFilter / CustomShipmentTagFilter, which gives its words and test ids). A
// search select over one whole list, filtered in the field: several tags, a row shown when it carries ANY of them; each
// option drawn as the chip it is on the rows, ✓ when picked; × takes them all. Inline, not portalled — it lives in the
// phone's filter sheet too.
//
// IN A STRIP THE FIELD STAYS ONE LINE HIGH however many tags are picked — the strip's other filters keep their line:
//
//   shut   [🏷 🔒 Cek Gudang  +3        × ⌄]   the first pick and how many more, as a row's Tag cell; hover names them
//   open   [🏷 Cari tag                 × ⌄]   the whole field is the search; the picks are the list's ✓
//
// In a filter panel or a phone's sheet the field has a line of its own, so every pick is a chip there and they wrap.

export interface TagFilterProps {
  /** The domain's one tag list — the system's first, then by name. */
  tags: RestockTag[];
  /** The picked tags' ids; empty is "any tag". */
  value: bigint[];
  onChange: (tagIds: bigint[]) => void;
  placeholder?: string;
  /** A small icon at the field's start, so the filter is known by its look (a-restock-filter-carries-its-icon). */
  icon?: ElementType;
}

/** What the field says, in the domain's own words. */
export interface TagFilterWords {
  all: string;
  search: string;
  /** The list holds no tag at all. */
  empty: string;
  noMatch: string;
}

export function TagFilterField({
  tags,
  value,
  onChange,
  placeholder,
  icon,
  words,
  testId,
}: TagFilterProps & {
  words: TagFilterWords;
  /** The test ids' stem — `restock-tag-filter`. */
  testId: string;
}) {
  const wraps = useInFilterSheet();

  const { collection, filter, set } = useListCollection<RestockTag>({
    initialItems: tags,
    itemToString: (tag) => tag.name,
    itemToValue: (tag) => tag.id.toString(),
    filter: (itemText, filterText) => {
      const needle = filterText.trim().toLowerCase();
      return needle === "" || itemText.toLowerCase().includes(needle);
    },
  });

  // Flips once the list is in the collection; the picks' selection is then read again from it IN PLACE (ComboboxTextOnFill,
  // below). NEVER a remount (#398, as the search pickers since #388 and #394): a `key` (seeding → ready) drew the field
  // afresh right after EVERY mount and threw away a focus already on it. The chips of picks restored from the URL are
  // drawn from `tags` (Picks), so they show once the list lands.
  const [seeded, setSeeded] = useState(false);

  useEffect(() => {
    set(tags);
    setSeeded(true);
  }, [set, tags]);

  return (
    <Combobox.Root
      multiple
      selectionBehavior="clear"
      closeOnSelect={false}
      openOnClick
      collection={collection}
      value={value.map(String)}
      onValueChange={(e) => onChange(e.value.map((v) => BigInt(v)))}
      {...searchOnlyWhatIsTyped(filter)}
      data-testid={`${testId}-select`}
    >
      <ComboboxTextOnFill filled={seeded ? "ready" : null} />
      <Combobox.Control
        display="flex"
        alignItems="center"
        gap="1"
        minH="9"
        ps="2"
        pe="1"
        borderWidth="1px"
        borderColor="border"
        borderRadius="l2"
        bg="bg"
        _hover={{ borderColor: "border.fieldHover" }}
        _focusWithin={{ borderColor: "brand.focusRing" }}
      >
        {icon && <Icon as={icon} boxSize="4" color="fg.muted" flexShrink="0" ms="1" data-testid={`${testId}-icon`} />}
        <Picks tags={tags} value={value} wraps={wraps} testId={testId}>
          <TypedInput none={placeholder ?? words.all} search={words.search} picked={value.length > 0} wraps={wraps} testId={testId} />
        </Picks>
        <Combobox.IndicatorGroup position="static" flexShrink="0">
          {value.length > 0 && <Combobox.ClearTrigger data-testid={`${testId}-clear`} />}
          <Combobox.Trigger />
        </Combobox.IndicatorGroup>
      </Combobox.Control>

      <Combobox.Positioner>
        <Combobox.Content>
          <Combobox.Empty>{tags.length === 0 ? words.empty : words.noMatch}</Combobox.Empty>
          {collection.items.map((tag) => (
            <Combobox.Item item={tag} key={tag.id.toString()} data-testid={`${testId}-option-${tag.id}`}>
              <RestockTagChip tag={tag} maxW="14rem" />
              <Combobox.ItemIndicator />
            </Combobox.Item>
          ))}
        </Combobox.Content>
      </Combobox.Positioner>
    </Combobox.Root>
  );
}

/** The picks inside the field: the first chip and "+N" on one line (hover names the rest), gone while the list is open. */
function Picks({
  tags,
  value,
  wraps,
  testId,
  children,
}: {
  tags: RestockTag[];
  value: bigint[];
  wraps: boolean;
  testId: string;
  children: ReactNode;
}) {
  const combobox = useComboboxContext();

  // A pick the list does not hold (yet) is not drawn — its id is still sent; the list fills it in when it lands.
  const picked = value.map((id) => tags.find((tag) => tag.id === id)).filter((tag): tag is RestockTag => tag !== undefined);
  const drawn = wraps || !combobox.open ? picked : [];
  const shown = wraps ? drawn : drawn.slice(0, 1);
  const rest = wraps ? [] : drawn.slice(1);

  return (
    <Flex
      flex="1"
      minW="0"
      wrap={wraps ? "wrap" : "nowrap"}
      align="center"
      gap="1"
      py="0.5"
      cursor="pointer"
      onClick={() => combobox.setOpen(true)}
      data-testid={`${testId}-picks`}
    >
      {shown.map((tag) => (
        <RestockTagChip key={tag.id.toString()} tag={tag} maxW="8rem" shrink={!wraps} testId={`${testId}-pick-${tag.id}`} />
      ))}
      {rest.length > 0 && (
        <Tag.Root
          size="md"
          variant="subtle"
          colorPalette="gray"
          flexShrink={0}
          title={rest.map((tag) => tag.name).join(", ")}
          data-testid={`${testId}-more`}
        >
          <Tag.Label>+{rest.length}</Tag.Label>
        </Tag.Root>
      )}
      {children}
    </Flex>
  );
}

/** Where the search is typed. Nothing picked reads *Semua tag*; over the hidden picks of an open list, *Cari tag*. */
function TypedInput({
  none,
  search,
  picked,
  wraps,
  testId,
}: {
  none: string;
  search: string;
  picked: boolean;
  wraps: boolean;
  testId: string;
}) {
  const { open } = useComboboxContext();
  // Beside the shut field's chip it takes no room of its own: the room is the tag's name.
  const idle = picked && !open && !wraps;

  return (
    <Combobox.Input
      flex="1"
      minW={wraps ? "2.5rem" : "1px"}
      minH="0"
      h="7"
      px={idle ? "0" : "1"}
      border="none"
      bg="transparent"
      focusVisibleRing="none"
      _focusVisible={{ borderColor: "transparent" }}
      _hover={{ borderColor: "transparent" }}
      placeholder={!picked ? none : open && !wraps ? search : undefined}
      aria-label={search}
      data-testid={`${testId}-input`}
    />
  );
}
