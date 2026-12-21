import { type ElementType, type ReactNode, useEffect, useState } from "react";
import { Combobox, Flex, Icon, Tag, useComboboxContext, useListCollection } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { ComboboxTextOnFill } from "../../../components/pickers/ComboboxTextOnFill";
import { searchOnlyWhatIsTyped } from "../../../lib/comboboxSearch";
import { RestockTagChip } from "../../restock/RestockTagChips";
import type { CustomShipmentTag } from "./customShipmentTags";

// THE TAG FILTER on both custom-shipment lists — the selling team's and the warehouse's queue (backlog #193, on the
// accepted order-tag design: the-order-tags-prototype-is-accepted; custom-shipments-have-their-own-tag-list). A COPY of
// the order lists' OrderTagFilter (several tags, a parcel shown when it carries ANY of them), with the parcels' test ids
// and words — the order file is left untouched. It searches the PARCELS' one list — every team's custom shipment tags,
// system and custom (an order, restock or product tag is never offered here). Each option is drawn as the chip it is on
// the rows, ✓ when picked; up to three picks' chips and "+N" in the box, × takes them all, nothing picked reads "Semua
// tag". Inline, not portalled — it lives in the phone's filter sheet too. Its pick goes to the server as `tag_ids`,
// inside the list's one scope.

export function CustomShipmentTagFilter({
  tags,
  value,
  onChange,
  placeholder,
  icon,
}: {
  /** The parcels' one list — the system's first, then by name. */
  tags: CustomShipmentTag[];
  /** The picked tags' ids; empty is "any tag". */
  value: bigint[];
  onChange: (tagIds: bigint[]) => void;
  placeholder?: string;
  /** A small icon at the field's start, as the restock lists' tag filter. */
  icon?: ElementType;
}) {
  const { t } = useTranslation();

  const { collection, filter, set } = useListCollection<CustomShipmentTag>({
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
      data-testid="custom-shipment-tag-filter-select"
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
          <Icon as={icon} boxSize="4" color="fg.muted" flexShrink="0" ms="1" data-testid="custom-shipment-tag-filter-icon" />
        )}
        <Picks tags={tags} value={value}>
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
            placeholder={value.length === 0 ? (placeholder ?? t("customShipment.tags.filterAll")) : undefined}
            aria-label={t("customShipment.tags.filterSearch")}
            data-testid="custom-shipment-tag-filter-input"
          />
        </Picks>
        <Combobox.IndicatorGroup position="static" flexShrink="0">
          {value.length > 0 && <Combobox.ClearTrigger data-testid="custom-shipment-tag-filter-clear" />}
          <Combobox.Trigger />
        </Combobox.IndicatorGroup>
      </Combobox.Control>

      <Combobox.Positioner>
        <Combobox.Content>
          <Combobox.Empty>{tags.length === 0 ? t("customShipment.tags.filterEmpty") : t("customShipment.tags.noMatch")}</Combobox.Empty>
          {collection.items.map((tag) => (
            <Combobox.Item item={tag} key={tag.id.toString()} data-testid={`custom-shipment-tag-filter-option-${tag.id}`}>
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
function Picks({ tags, value, children }: { tags: CustomShipmentTag[]; value: bigint[]; children: ReactNode }) {
  const combobox = useComboboxContext();

  // A pick the list does not hold (yet) is not drawn — its id is still sent; the list fills it in when it lands.
  const picked = value.map((id) => tags.find((tag) => tag.id === id)).filter((tag): tag is CustomShipmentTag => tag !== undefined);
  const shown = picked.slice(0, SHOWN);
  const rest = picked.slice(SHOWN);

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
      data-testid="custom-shipment-tag-filter-picks"
    >
      {shown.map((tag) => (
        <RestockTagChip key={tag.id.toString()} tag={tag} maxW="8rem" testId={`custom-shipment-tag-filter-pick-${tag.id}`} />
      ))}
      {rest.length > 0 && (
        <Tag.Root
          size="md"
          variant="subtle"
          colorPalette="gray"
          flexShrink={0}
          title={rest.map((tag) => tag.name).join(", ")}
          data-testid="custom-shipment-tag-filter-more"
        >
          <Tag.Label>+{rest.length}</Tag.Label>
        </Tag.Root>
      )}
      {children}
    </Flex>
  );
}
