import { useRef, useState, type ElementType, type ReactNode } from "react";
import { Box, Button, CloseButton, Drawer, Flex, Icon, Input, InputGroup, Portal, Spinner, Stack, Text } from "@chakra-ui/react";
import { Check, ChevronDown, Search } from "lucide-react";

export const description =
  "A search select on a PHONE — the field is a button showing the pick (or its placeholder), and a tap opens a drawer from the bottom: its title, a search, and every option as a row a thumb can hit, the picked one ticked. A tap on a row picks it and closes the drawer; an × on the field (when it can be cleared) empties it. The drawer keeps one height while a search narrows it, and opens with the focus on its × — never on the search, which would throw the keyboard over the list. A select mounts it in place of its combobox on a phone (`sheetOnPhone`, `sheetTitle`). Given `onSearch`, the search runs where the caller reads its options — a set too large to load whole.";

export interface SelectSheetProps<T> {
  /** The drawer's title — the field's own name. */
  title: string;
  /** Every option — `undefined` while they are still being read. */
  items: T[] | undefined;
  valueOf: (item: T) => string;
  /** Whether an option matches what is typed — lower-cased and trimmed, never empty. Not read beside `onSearch`. */
  matches?: (item: T, needle: string) => boolean;
  /** THE SERVER SEARCHES: told what is typed, and `""` as the drawer opens — `items` is then the answer, never narrowed here. */
  onSearch?: (typed: string) => void;
  /** Shown but not pickable — an answer a sibling picker already holds. */
  disabledOf?: (item: T) => boolean;
  /** An option's row in the drawer. */
  renderOption: (item: T) => ReactNode;
  /** The field's face for the pick — its option row unless given. */
  renderValue?: (item: T) => ReactNode;
  /** The picked option's value, or null for none. */
  value: string | null;
  onPick: (item: T) => void;
  /** Given: an × on a picked field, emptying it. */
  onClear?: () => void;
  clearLabel?: string;
  placeholder: string;
  searchPlaceholder: string;
  /** Said in the drawer when there is nothing to pick at all. */
  emptyText: string;
  /** Said when a search finds nothing. */
  noMatchText: string;
  /** Said when the options could not be read. */
  errorText?: string;
  disabled?: boolean;
  /** A small icon at the field's start. */
  icon?: ElementType;
  /** Told each time the drawer opens. */
  onOpen?: () => void;
  /** The field — `-sheet` the drawer, `-search`, `-close`, `-clear`, `-none`. */
  testId: string;
  optionTestId: (item: T) => string;
}

// A PHONE'S SELECT IS A DRAWER (owner, 2026-12-22, on the restock form — a-phones-dialog-is-a-drawer):
//
//   [ 🏦 BCA Operasional           × ⌄ ]     the field — a tap opens:
//
//   ───────────────────────────────────
//   Akun keuangan                     ×
//   [⌕ Cari akun                      ]
//   🏦 BCA Operasional                ✓      each option a row, 44px at least
//      BCA •••7890
//   👛 Dompet kas
//   …
//
// A tap on an option picks it and closes the drawer. The search and the open state are its own, so a phone never carries
// the desktop's combobox.
export function SelectSheet<T>({
  title,
  items,
  valueOf,
  matches,
  onSearch,
  disabledOf,
  renderOption,
  renderValue,
  value,
  onPick,
  onClear,
  clearLabel,
  placeholder,
  searchPlaceholder,
  emptyText,
  noMatchText,
  errorText,
  disabled = false,
  icon,
  onOpen,
  testId,
  optionTestId,
}: SelectSheetProps<T>) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const closeRef = useRef<HTMLButtonElement>(null);

  const picked = value === null ? undefined : items?.find((item) => valueOf(item) === value);
  const needle = search.trim().toLowerCase();
  const shown = items && needle && matches && !onSearch ? items.filter((item) => matches(item, needle)) : items;

  function type(typed: string) {
    setSearch(typed);
    onSearch?.(typed);
  }

  function list() {
    if (errorText) {
      return (
        <Text color="error.fg" fontSize="sm" py="3" data-testid={`${testId}-error`}>
          {errorText}
        </Text>
      );
    }
    if (!shown) return <Spinner size="sm" colorPalette="brand" m="3" />;
    if (shown.length === 0) {
      return (
        <Text color="fg.muted" fontSize="sm" py="3" data-testid={`${testId}-none`}>
          {needle ? noMatchText : emptyText}
        </Text>
      );
    }

    return (
      <Stack gap="0.5">
        {shown.map((item) => {
          const on = value !== null && valueOf(item) === value;

          return (
            <Button
              key={valueOf(item)}
              variant="ghost"
              w="full"
              h="auto"
              minH="11"
              py="2"
              px="2"
              justifyContent="space-between"
              textAlign="start"
              whiteSpace="normal"
              fontWeight="normal"
              disabled={disabledOf?.(item)}
              aria-pressed={on}
              data-testid={optionTestId(item)}
              onClick={() => {
                onPick(item);
                setOpen(false);
              }}
            >
              <Box flex="1" minW="0">
                {renderOption(item)}
              </Box>
              {on && <Icon as={Check} boxSize="5" color="brand.fg" flexShrink={0} />}
            </Button>
          );
        })}
      </Stack>
    );
  }

  return (
    <>
      <Box position="relative" w="full">
        <Button
          type="button"
          variant="outline"
          w="full"
          px="3"
          gap="2"
          justifyContent="start"
          fontWeight="normal"
          disabled={disabled}
          aria-label={title}
          data-testid={testId}
          onClick={() => {
            type("");
            setOpen(true);
            onOpen?.();
          }}
        >
          {icon && <Icon as={icon} boxSize="4" color="fg.muted" />}
          <Flex flex="1" minW="0" align="center" overflow="hidden">
            {picked ? (
              (renderValue ?? renderOption)(picked)
            ) : (
              <Text as="span" color="fg.muted" lineClamp={1}>
                {placeholder}
              </Text>
            )}
          </Flex>
          {/* Room for the × beside the chevron. */}
          {picked && onClear && !disabled && <Box w="6" flexShrink={0} />}
          <Icon as={ChevronDown} boxSize="4" color="fg.muted" flexShrink={0} />
        </Button>
        {picked && onClear && !disabled && (
          <CloseButton
            size="2xs"
            variant="ghost"
            color="fg.muted"
            position="absolute"
            top="50%"
            translate="0 -50%"
            right="8"
            aria-label={clearLabel ?? placeholder}
            data-testid={`${testId}-clear`}
            onClick={onClear}
          />
        )}
      </Box>

      <Drawer.Root
        open={open}
        onOpenChange={(e) => setOpen(e.open)}
        placement="bottom"
        initialFocusEl={() => closeRef.current}
      >
        <Portal>
          <Drawer.Backdrop />
          <Drawer.Positioner>
            {/* ONE HEIGHT, whatever a search leaves in it (the-phone-workspace-keeps-its-size) — the list fills it and
                scrolls inside it, so the search never moves under the thumb. */}
            <Drawer.Content roundedTop="l3" h="75dvh" data-testid={`${testId}-sheet`}>
              <Drawer.Header>
                <Drawer.Title>{title}</Drawer.Title>
              </Drawer.Header>
              <Drawer.CloseTrigger asChild>
                <CloseButton ref={closeRef} size="sm" data-testid={`${testId}-close`} />
              </Drawer.CloseTrigger>
              <Drawer.Body display="flex" flexDirection="column" minH="0" overflow="hidden" pb="calc(env(safe-area-inset-bottom) + var(--chakra-spacing-4))">
                <Stack gap="card" flex="1" minH="0">
                  <InputGroup startElement={<Icon as={Search} boxSize="4" />}>
                    <Input
                      value={search}
                      onChange={(e) => type(e.target.value)}
                      placeholder={searchPlaceholder}
                      aria-label={searchPlaceholder}
                      data-testid={`${testId}-search`}
                    />
                  </InputGroup>
                  <Box flex="1" minH="0" layerStyle="scrollList" me="-6" pe="6">
                    {list()}
                  </Box>
                </Stack>
              </Drawer.Body>
            </Drawer.Content>
          </Drawer.Positioner>
        </Portal>
      </Drawer.Root>
    </>
  );
}
