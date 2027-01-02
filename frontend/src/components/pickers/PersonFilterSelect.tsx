import { useEffect, useState } from "react";
import type { ElementType } from "react";
import { Avatar, Badge, Box, Combobox, Flex, Icon, Portal, Stack, Text, useListCollection } from "@chakra-ui/react";
import { TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { PublicUser } from "../../gen/warehouse/user/v1/user_pb";
import { searchOnlyWhatIsTyped } from "../../lib/comboboxSearch";
import { formerUserId, personName } from "../../lib/users";
import { IconHint } from "../feedback/IconHint";
import { ComboboxTextOnFill } from "./ComboboxTextOnFill";

export interface PersonFilterSelectProps {
  /**
   * The people this list's own service says are on its rows (a-who-filter-lists-the-people-on-its-rows), in its
   * order — the latest to have done the thing first. `undefined` while they load.
   */
  people: PublicUser[] | undefined;
  /** The people could not be read. The field says so rather than reading as an empty list. */
  error?: boolean;
  value?: bigint;
  /** Emits `undefined` when the field is CLEARED — "anybody", the filter removed, never left stuck. */
  onChange?: (userId: bigint | undefined) => void;
  placeholder?: string;
  disabled?: boolean;
  /** Drop the picker's own border, to sit fused inside a bordered group (as UserSelect's `flush`). */
  flush?: boolean;
  /**
   * The list as wide as the GROUP the picker is fused into (the nearest `data-filter-group`), not the picker alone — on a
   * phone the role takes a third of the row and the names were cut.
   */
  panelFillsGroup?: boolean;
  /** A small icon at the field's start, for a FILTER on a strip (a-strip-filter-carries-its-icon). Nothing by default. */
  icon?: ElementType;
}

// PersonFilterSelect is a "who" filter's picker: created by, accepted by. It offers the people who appear on the
// list's rows — the list's own service answers that — never a team's members and never every user in the system.
//
// It looks BACK, so it keeps a person who has left the team and a suspended account, with a mark
// (a-filter-keeps-former-and-suspended-people): last year's restocks are still theirs. The pickers that GIVE
// something (add a member, grant a shop) are the ones that never offer a suspended person.
//
// The set grows only with staff turnover, so it is loaded whole and FILTERED IN THE FIELD (ShopSelect's pattern),
// on the name and the username.
export const description =
  "A who filter's picker (Chakra Combobox) over the people a list's own service says are on its rows — loaded whole by the caller and filtered as you type, on name or username. Each option is the person's picture, the name, and the username as a badge under it. Keeps former and suspended people, a suspended one marked with an icon. Emits a user id, and undefined when cleared.";

// One empty list for every render — a fresh `[]` is a new identity, and the fill effect would loop on it.
const NOBODY: PublicUser[] = [];

export function PersonFilterSelect({
  people,
  error,
  value,
  onChange,
  placeholder,
  disabled,
  flush,
  panelFillsGroup = false,
  icon,
}: PersonFilterSelectProps) {
  const { t } = useTranslation();

  const all = people ?? NOBODY;
  const loaded = people !== undefined;

  // What the closed field shows, and what typing is matched against first (`itemToString`): a former user is
  // "Former user #57", never the synthetic username.
  const { collection, filter, set } = useListCollection<PublicUser>({
    initialItems: [],
    itemToString: (person) => personName(person),
    itemToValue: (person) => person.id.toString(),
    filter: (itemText, filterText, person) => {
      const needle = filterText.trim().toLowerCase();

      if (!needle) {
        return true;
      }

      return itemText.toLowerCase().includes(needle) || person.username.toLowerCase().includes(needle);
    },
  });

  // ⚠ `filled` tracks the COLLECTION — once it has the people, a prefilled field reads its name (ComboboxTextOnFill).
  const [filled, setFilled] = useState(false);

  useEffect(() => {
    if (!loaded) {
      return;
    }

    set(all);
    setFilled(true);
  }, [all, loaded, set]);

  return (
    <Combobox.Root
      // NEVER REMOUNTED when the people land (#394, as ShopSelect and TeamSelect since #388): Zag derives the input's
      // text at init and only again when `value` changes, so a filter restored with a person already picked would show
      // blank. A `key` (loading → ready) remounted the field to re-derive it — and threw the focused field away with it:
      // a dialog whose focus started here lost it to the page. The field now reads its text again in place
      // (ComboboxTextOnFill, below).
      collection={collection}
      disabled={disabled}
      // SEARCH ONLY WHAT IS TYPED (a-search-select-reopens-whole) — the picked name the machine writes into the field is
      // not a search, so the list opened again shows everyone, not the one picked.
      {...searchOnlyWhatIsTyped(filter)}
      positioning={
        panelFillsGroup
          ? {
              getAnchorRect: (el) =>
                (el instanceof HTMLElement ? (el.closest("[data-filter-group]") ?? el) : el)?.getBoundingClientRect() ?? null,
            }
          : undefined
      }
      selectionBehavior="replace"
      openOnClick
      value={value !== undefined && value > 0n ? [value.toString()] : []}
      onValueChange={(e) => {
        // ⚠ CLEARING EMITS `undefined` — #131: a field gone blank while the parent still filters on someone.
        const picked = e.value[0];
        onChange?.(picked !== undefined ? BigInt(picked) : undefined);
      }}
      data-testid="person-filter"
    >
      <ComboboxTextOnFill filled={filled ? "ready" : null} />
      <Combobox.Control position="relative">
        {icon && (
          <Icon
            as={icon}
            boxSize="4"
            color="fg.muted"
            position="absolute"
            insetStart="3"
            top="50%"
            translate="0 -50%"
            pointerEvents="none"
            zIndex="1"
            data-testid="person-filter-icon"
          />
        )}
        <Combobox.Input
          ps={icon ? "9" : undefined}
          placeholder={error ? t("personFilter.unavailable") : placeholder}
          borderWidth={flush ? "0" : undefined}
          borderRadius={flush ? "0" : undefined}
        />
        <Combobox.IndicatorGroup>
          <Combobox.ClearTrigger />
          <Combobox.Trigger />
        </Combobox.IndicatorGroup>
      </Combobox.Control>

      {/* Portalled, as UserSelect and TeamSelect are beside it in the same filter bars: the warehouse restock list
          fuses it into a group that clips (overflow hidden), and a portal is what escapes that. */}
      <Portal>
        <Combobox.Positioner>
          <Combobox.Content>
            <Combobox.Empty>{all.length === 0 ? t("personFilter.empty") : t("personFilter.noMatch")}</Combobox.Empty>
            {collection.items.map((person) => (
              <Combobox.Item item={person} key={person.id.toString()} data-testid={`person-filter-option-${person.id}`}>
                <PersonOption person={person} />
                <Combobox.ItemIndicator />
              </Combobox.Item>
            ))}
          </Combobox.Content>
        </Combobox.Positioner>
      </Portal>
    </Combobox.Root>
  );
}

/**
 * A PERSON, AS AN OPTION — the shape of the warehouse and the shop beside it on the strip
 * (a-picker-option-leads-with-its-kind): the picture, the name, and the username as a badge under it.
 *
 * SUSPENDED IS AN ICON ALONE, its word in the tooltip: as a badge it took the room the name needs in a list as wide as
 * its field, and *Citra Dewi* read *C…*.
 */
function PersonOption({ person }: { person: PublicUser }) {
  const { t } = useTranslation();
  const name = personName(person);

  return (
    <Flex align="center" gap="2.5" minW="0" flex="1">
      <Avatar.Root size="xs" boxSize="8" colorPalette="brand" flexShrink={0}>
        <Avatar.Fallback name={name} />
        <Avatar.Image src={person.avatarUrl || undefined} alt="" />
      </Avatar.Root>
      <Stack gap="0.5" minW="0" flex="1" align="start">
        <Text lineClamp={1}>{name}</Text>
        {/* An erased account's username is synthetic, so it is not shown (erase-keeps-the-row). */}
        {!formerUserId(person) && (
          <Badge size="sm" variant="subtle" colorPalette="gray" maxW="full">
            <Text as="span" truncate>
              @{person.username}
            </Text>
          </Badge>
        )}
      </Stack>
      {person.isSuspended && (
        <IconHint hint={t("users.status.suspended")}>
          <Box
            as="span"
            display="inline-flex"
            flexShrink={0}
            color="warning.fg"
            role="img"
            aria-label={t("users.status.suspended")}
            data-testid={`person-filter-suspended-${person.id}`}
          >
            <Icon as={TriangleAlert} boxSize="4" />
          </Box>
        </IconHint>
      )}
    </Flex>
  );
}
