import { type ElementType, type ReactNode, useEffect, useState } from "react";
import { Combobox, Flex, Icon, Tag, useComboboxContext, useListCollection } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { ComboboxTextOnFill } from "../../components/pickers/ComboboxTextOnFill";
import { searchOnlyWhatIsTyped } from "../../lib/comboboxSearch";
import { RestockTagChip } from "./RestockTagChips";
import type { RestockTag } from "./restockTags";

// THE TAG FILTER on both restock lists (backlog #87, live — a-restock-tag-is-system-or-custom: the restock list filters by
// tag). SEVERAL tags at once, a restock shown when it carries ANY of them (the owner's accept,
// the-restock-tags-prototype-is-accepted: *Barang kurang* + *Barang rusak* together is the problem list). A search
// select of the APP-WIDE list — every team's tags, system and custom, since a restock's tags are seen and filtered on
// both sides (custom-tags-are-shared-system-tags-are-the-admins-and-the-apps) — each option drawn as the chip it is on the
// rows, ✓ when picked. The field is the statement's several-types field's shape (the-statement-filters-several-types):
// up to three picks' chips and "+N" past them inside the box, × and ⌄ outside it; a click on the picks opens the list,
// where a pick is taken back by its ✓; × takes them all; nothing picked reads "Semua tag". The list is loaded whole
// (one large page — a picker), so it is filtered in the field, as PersonFilterSelect is. Inline, not portalled — it
// lives in the phone's filter sheet too.

export function RestockTagFilter({
  tags,
  value,
  onChange,
  placeholder,
  icon,
  showAll = false,
}: {
  /** The app-wide list — the system's first, then by name. */
  tags: RestockTag[];
  /** The picked tags' ids; empty is "any tag". */
  value: bigint[];
  onChange: (tagIds: bigint[]) => void;
  placeholder?: string;
  /** A small icon at the field's start, so the filter is known by its look (a-restock-filter-carries-its-icon). */
  icon?: ElementType;
  /**
   * EVERY PICK A CHIP, NONE FOLDED INTO "+N" — the field has the width of a filter panel, and the chips wrap (owner,
   * 2026-12-21, on the selling restock list's panel). The strip's narrow field keeps three and "+N".
   */
  showAll?: boolean;
}) {
  const { t } = useTranslation();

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
      data-testid="restock-tag-filter-select"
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
        {icon && (
          <Icon as={icon} boxSize="4" color="fg.muted" flexShrink="0" ms="1" data-testid="restock-tag-filter-icon" />
        )}
        <Picks tags={tags} value={value} showAll={showAll}>
          <Combobox.Input
            flex="1"
            minW="2.5rem"
            minH="0"
            h="7"
            px="1"
            border="none"
            bg="transparent"
            focusVisibleRing="none"
            _focusVisible={{ borderColor: "transparent" }}
            _hover={{ borderColor: "transparent" }}
            placeholder={value.length === 0 ? (placeholder ?? t("restock.tags.filterAll")) : undefined}
            aria-label={t("restock.tags.filterSearch")}
            data-testid="restock-tag-filter-input"
          />
        </Picks>
        <Combobox.IndicatorGroup position="static" flexShrink="0">
          {value.length > 0 && <Combobox.ClearTrigger data-testid="restock-tag-filter-clear" />}
          <Combobox.Trigger />
        </Combobox.IndicatorGroup>
      </Combobox.Control>

      <Combobox.Positioner>
        <Combobox.Content>
          <Combobox.Empty>{tags.length === 0 ? t("restock.tags.filterEmpty") : t("restock.tags.noMatch")}</Combobox.Empty>
          {collection.items.map((tag) => (
            <Combobox.Item item={tag} key={tag.id.toString()} data-testid={`restock-tag-filter-option-${tag.id}`}>
              <RestockTagChip tag={tag} maxW="14rem" />
              <Combobox.ItemIndicator />
            </Combobox.Item>
          ))}
        </Combobox.Content>
      </Combobox.Positioner>
    </Combobox.Root>
  );
}

const SHOWN = 3;

/** The picks inside the field: up to three chips, "+N" past them (hover names the rest), the typing after them. */
function Picks({
  tags,
  value,
  showAll,
  children,
}: {
  tags: RestockTag[];
  value: bigint[];
  showAll: boolean;
  children: ReactNode;
}) {
  const combobox = useComboboxContext();

  // A pick the list does not hold (yet) is not drawn — its id is still sent; the list fills it in when it lands.
  const picked = value.map((id) => tags.find((tag) => tag.id === id)).filter((tag): tag is RestockTag => tag !== undefined);
  const shown = showAll ? picked : picked.slice(0, SHOWN);
  const rest = showAll ? [] : picked.slice(SHOWN);

  return (
    <Flex
      flex="1"
      minW="0"
      wrap="wrap"
      align="center"
      gap="1"
      py="0.5"
      cursor="pointer"
      onClick={() => combobox.setOpen(true)}
      data-testid="restock-tag-filter-picks"
    >
      {shown.map((tag) => (
        <RestockTagChip key={tag.id.toString()} tag={tag} maxW="8rem" testId={`restock-tag-filter-pick-${tag.id}`} />
      ))}
      {rest.length > 0 && (
        <Tag.Root
          size="md"
          variant="subtle"
          colorPalette="gray"
          flexShrink={0}
          title={rest.map((tag) => tag.name).join(", ")}
          data-testid="restock-tag-filter-more"
        >
          <Tag.Label>+{rest.length}</Tag.Label>
        </Tag.Root>
      )}
      {children}
    </Flex>
  );
}
