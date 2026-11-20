import {
  Children,
  Fragment,
  createContext,
  isValidElement,
  useContext,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import {
  Badge,
  Box,
  Button,
  CloseButton,
  Drawer,
  Flex,
  Icon,
  Input,
  InputGroup,
  Popover,
  Portal,
  Spacer,
  Stack,
  useBreakpointValue,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Search, SlidersHorizontal } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export const description =
  "The strip above a data list: search, then the narrowing pickers, then Clear — with page actions pushed to the right. One layout for every list screen, so the same control is in the same place on all of them. Controls WRAP rather than squeeze: only the search box flexes, each FilterField keeps its width. The search carries a search icon and, once typed in, an × that empties it. Clear is rendered ONLY while something is actually narrowing the list, and fades in when it arrives. On a phone the search stays in the row and every other control moves into a bottom sheet behind a Filter button, full width, whose count pops when it changes. With `more`, the filters used now and then wait behind a More Filters button, counted, in a column under it — so a desktop keeps one row; on a phone they join the sheet. With `fold`, pickers sit right after the search while the row has room and fold into More Filters — the last first — when it would wrap; Clear's room is kept, so picking a filter never folds one away.";

export interface FilterBarProps {
  // The controls, in reading order: search first, then what narrows the list, then the date range.
  children: ReactNode;
  // True when anything is narrowing the list right now — that is what puts Clear on screen.
  active?: boolean;
  // Reset every filter at once. With no handler there is no Clear button, even when `active`.
  onClear?: () => void;
  // Page-level actions ("New Order"), pushed to the right so they never sit among the filters.
  actions?: ReactNode;
  // How many filters are narrowing the list — the number on the phone's Filter button. Omitted, the
  // button shows a dot while `active` instead of a count.
  count?: number;
  // Below which breakpoint the controls move into the sheet — `md`, a phone, by default. A page whose desktop keeps its
  // filters in a FilterPanel beside the list passes `lg`: between the two there is no room for the panel, and a strip of
  // its many groups would be the ragged rows the sheet exists to avoid.
  sheetBelow?: "md" | "lg";
  // The filters used now and then. On a desktop they wait behind a More Filters button, so the strip keeps one row of
  // the ones used every visit; on a phone they join the rest in the sheet.
  more?: ReactNode;
  // How many of `more` are narrowing the list — the number on the More Filters button.
  moreCount?: number;
  // Pickers that sit right after the search WHILE THE ROW HAS ROOM. When the strip would wrap, they fold into More Filters,
  // the last first, so a desktop stays one row at any width; `active` puts a folded one in the button's count. On a phone
  // they are in the sheet with the rest.
  fold?: FoldedFilter[];
  testId?: string;
}

export interface FoldedFilter {
  node: ReactNode;
  active: boolean;
}

// Whether the controls are being laid out inside the phone's sheet — where a FilterField takes the full
// width instead of its fixed slot.
const InSheet = createContext(false);

// FilterBar is the ONE layout for a list screen's filter strip.
//
// Every list page had hand-rolled the same `<Flex gap="card" wrap="wrap" align="center">` and then
// drifted: some put the search first and some the date, some kept a Clear button permanently on
// screen, some let a picker squash to half its width at a narrow viewport. The strip is the first
// thing somebody touches on a list, so it is exactly the wrong place for each screen to be a little
// different.
//
// Three rules are the component, not the caller's discipline:
//
//   1. ORDER IS READING ORDER — the caller's children, then Clear, then a Spacer, then the actions.
//      A page action can never end up between two filters, whatever the caller writes.
//   2. CONTROLS WRAP, THEY DO NOT SQUEEZE — the row wraps and each FilterField refuses to shrink, so
//      a narrow window gives a second row of full-size controls instead of one row of unusable ones.
//      Only FilterSearch flexes, because a search box is the one control that reads fine at any width.
//   3. CLEAR EXISTS ONLY WHILE FILTERING — a permanent Clear over an unnarrowed list is a control
//      that does nothing, and it makes an unfiltered list look filtered. When it IS there it is RED and
//      BOLD (owner, `clear-filters-is-red-and-bold`): it throws away what somebody set, and it should be
//      found at a glance when a list looks emptier than expected.
//   4. A PHONE GETS A SHEET (owner: *"bentuk filter di order list cukup berantakan pada tampilan
//      mobile"*). Six controls wrapped into six ragged rows — 15rem, 13rem and `auto` wide, the ⚠ badges
//      pushing some narrower — and ~280px of a phone before the tabs. The search stays in the row,
//      because it is the one control used every visit; the rest open from a Filter button into a
//      bottom sheet, each at the full width. A JS breakpoint, never CSS: the controls must mount once.
//   5. MANY FILTERS KEEP ONE ROW (owner, on the restock list: *"deretan filter … terlalu panjang sampai overflow ke
//      bawah"*). Nine controls wrapped to two rows. `more` holds the ones used now and then behind a More Filters button
//      with their count; the strip keeps the ones used every visit. Clear still clears both.
//   6. WHAT DOES NOT FIT FOLDS (owner: *"pada layar yang kondisinya dia wrap kebawah maka masukan ke Filter Lainnya agar
//      tetap 1 baris"*). `fold` pickers stay in the strip while it is one row and move under More Filters, the last first,
//      when it would wrap. Clear's room is KEPT (hidden) while nothing narrows the list: otherwise picking a filter would
//      bring Clear in and fold away the very control just used.
export function FilterBar({
  children,
  active = false,
  onClear,
  actions,
  count,
  sheetBelow = "md",
  more,
  moreCount = 0,
  fold,
  testId = "filter-bar",
}: FilterBarProps) {
  const { t } = useTranslation();
  const phone = useBreakpointValue(sheetBelow === "lg" ? { base: true, lg: false } : { base: true, md: false }) ?? false;
  const [open, setOpen] = useState(false);

  // The search is found by TYPE, so a caller writes one set of children for both layouts — and `fold` goes right after it.
  const all = Children.toArray(children);
  const search = all.filter((child) => isValidElement(child) && child.type === FilterSearch);
  const rest = all.filter((child) => !(isValidElement(child) && child.type === FilterSearch));

  // HOW MANY of `fold` stay in the strip. A width change tries them all again; then each render that finds the row wrapped
  // folds one more away. Layout effects, so a trial that wraps is never painted.
  const foldCount = fold?.length ?? 0;
  const [keep, setKeep] = useState(foldCount);
  const kept = Math.min(keep, foldCount);
  const bar = useRef<HTMLDivElement>(null);
  const seenWidth = useRef(-1);
  const [, remeasure] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const el = bar.current;
    if (!el || foldCount === 0) return;
    const observer = new ResizeObserver(() => remeasure());
    observer.observe(el);
    return () => observer.disconnect();
  }, [foldCount, phone]);
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el || foldCount === 0) return;
    if (el.clientWidth !== seenWidth.current) {
      seenWidth.current = el.clientWidth;
      if (kept !== foldCount) {
        setKeep(foldCount);
        return;
      }
    }
    if (kept > 0 && wraps(el)) setKeep(kept - 1);
  });
  const folded = (fold ?? []).slice(kept);
  const panelCount = moreCount + folded.filter((f) => f.active).length;

  if (phone) {

    return (
      <Flex
        gap="2"
        align="center"
        w="full"
        data-testid={testId}
        data-filtering={active ? "true" : undefined}
      >
        {search}

        {(rest.length > 0 || more || foldCount > 0) && (
          <Button
            variant="outline"
            colorPalette="gray"
            flexShrink="0"
            data-testid={`${testId}-open`}
            onClick={() => setOpen(true)}
          >
            <Icon as={SlidersHorizontal} boxSize="4" />
            {t("common.filters")}
            {/* The count POPS when it changes — keyed on it, so a pick in the sheet is felt on the button under it
                (`a-filter-answers-as-it-changes`). */}
            {active && (
              <Badge
                key={count ?? "dot"}
                colorPalette="brand"
                variant="solid"
                size="xs"
                animationStyle="pop"
                data-testid={`${testId}-count`}
              >
                {count ?? "•"}
              </Badge>
            )}
          </Button>
        )}

        {actions}

        <Drawer.Root open={open} onOpenChange={(e) => setOpen(e.open)} placement="bottom">
          <Portal>
            <Drawer.Backdrop />
            <Drawer.Positioner>
              <Drawer.Content roundedTop="l3" data-testid={`${testId}-sheet`}>
                <Drawer.Header>
                  <Drawer.Title>{t("common.filters")}</Drawer.Title>
                </Drawer.Header>
                <Drawer.CloseTrigger asChild>
                  <CloseButton size="sm" />
                </Drawer.CloseTrigger>

                <Drawer.Body>
                  <InSheet.Provider value={true}>
                    <Stack gap="field">
                      {fold?.map((f, i) => <Fragment key={i}>{f.node}</Fragment>)}
                      {rest}
                      {more}
                    </Stack>
                  </InSheet.Provider>
                </Drawer.Body>

                <Drawer.Footer>
                  {onClear && active && (
                    <Button
                      variant="ghost"
                      colorPalette="error"
                      fontWeight="bold"
                      animationStyle="appear"
                      data-testid={`${testId}-clear`}
                      onClick={onClear}
                    >
                      {t("common.clearFilters")}
                    </Button>
                  )}
                  <Spacer />
                  {/* The filters apply as they change, so this only closes — it is not an Apply. */}
                  <Button colorPalette="brand" data-testid={`${testId}-done`} onClick={() => setOpen(false)}>
                    {t("common.done")}
                  </Button>
                </Drawer.Footer>
              </Drawer.Content>
            </Drawer.Positioner>
          </Portal>
        </Drawer.Root>
      </Flex>
    );
  }

  return (
    <Flex
      ref={bar}
      gap="card"
      align="center"
      wrap="wrap"
      w="full"
      data-testid={testId}
      // The state is on the DOM so a page's e2e can assert "this list is narrowed" without
      // re-deriving the answer from the individual controls.
      data-filtering={active ? "true" : undefined}
    >
      {search}
      {fold?.slice(0, kept).map((f, i) => <Fragment key={i}>{f.node}</Fragment>)}
      {rest}

      {/* The rest of the filters, one column under a button — so a list with many of them keeps one row. The column is the
          sheet's (InSheet), so each control takes the full width there as it does on a phone. */}
      {(more || folded.length > 0) && (
        <Popover.Root positioning={{ placement: "bottom-start" }} lazyMount>
          <Popover.Trigger asChild>
            <Button variant="outline" colorPalette="gray" flexShrink="0" data-testid={`${testId}-more`}>
              <Icon as={SlidersHorizontal} boxSize="4" />
              {t("common.moreFilters")}
              {panelCount > 0 && (
                <Badge
                  key={panelCount}
                  colorPalette="brand"
                  variant="solid"
                  size="xs"
                  animationStyle="pop"
                  data-testid={`${testId}-more-count`}
                >
                  {panelCount}
                </Badge>
              )}
            </Button>
          </Popover.Trigger>
          <Portal>
            <Popover.Positioner>
              <Popover.Content w="sm" data-testid={`${testId}-more-panel`}>
                <Popover.Body>
                  <InSheet.Provider value={true}>
                    <Stack gap="field">
                      {folded.map((f, i) => <Fragment key={kept + i}>{f.node}</Fragment>)}
                      {more}
                    </Stack>
                  </InSheet.Provider>
                </Popover.Body>
              </Popover.Content>
            </Popover.Positioner>
          </Portal>
        </Popover.Root>
      )}

      {/* It fades in when the first filter is set, rather than jumping into the row (`a-filter-answers-as-it-changes`).
          With `fold` its room is kept while nothing narrows the list — hidden, not absent — so a pick never folds one away. */}
      {onClear && (active || foldCount > 0) && (
        <Button
          variant="ghost"
          colorPalette="error"
          fontWeight="bold"
          animationStyle={active ? "appear" : undefined}
          visibility={active ? undefined : "hidden"}
          aria-hidden={active ? undefined : true}
          tabIndex={active ? undefined : -1}
          data-testid={active ? `${testId}-clear` : undefined}
          onClick={onClear}
        >
          {t("common.clearFilters")}
        </Button>
      )}

      {/* Everything after this is right-aligned. It sits here rather than in the caller's JSX so the
          actions cannot be written into the middle of the filters by accident. */}
      <Spacer />
      {actions}
    </Flex>
  );
}

// Whether a strip's controls run onto a second row — the row centres them, so their vertical centres differ.
function wraps(el: HTMLElement): boolean {
  const centres = [...el.children]
    .map((c) => c as HTMLElement)
    .filter((c) => c.offsetWidth > 0)
    .map((c) => c.offsetTop + c.offsetHeight / 2);
  return Math.max(...centres) - Math.min(...centres) > 8;
}

export interface FilterSearchProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  testId?: string;
}

// The free-text box, and the only control in the bar that flexes: it grows into whatever space is
// left up to `sm`, and shrinks to 14rem before the row wraps. Debouncing belongs to the caller — the
// bar lays controls out, it does not decide when a query runs.
//
// IT SAYS IT SEARCHES, AND IT CLEARS (owner: *"search juga ada icon searchnya, ada clearablenya"*,
// `every-filter-clears-from-its-own-x`):
//
//   [⌕ Cari pemasok…      ]      empty
//   [⌕ sumber           × ]      typed in — the × empties it, as a select's × resets the select
//
// The × fades in when the first letter is typed (`a-filter-answers-as-it-changes`), and gives the box its focus back,
// so the next word is typed without reaching for it again.
export function FilterSearch({ value, onChange, placeholder, testId }: FilterSearchProps) {
  const { t } = useTranslation();
  const [input, setInput] = useState<HTMLInputElement | null>(null);

  return (
    <InputGroup
      flex="1 1 14rem"
      // It may shrink below its own content: on a narrow phone the row is the search, Filter and a page's icon actions,
      // and an input that would not give way pushed the last one off the screen.
      minW="0"
      maxW="sm"
      startElement={<Icon as={Search} boxSize="4" color="fg.subtle" />}
      endElement={
        value !== "" ? (
          <CloseButton
            size="2xs"
            variant="ghost"
            aria-label={t("common.clearSearch")}
            animationStyle="appear"
            data-testid={testId ? `${testId}-clear` : undefined}
            onClick={() => {
              onChange("");
              input?.focus();
            }}
          />
        ) : undefined
      }
    >
      <Input
        ref={setInput}
        placeholder={placeholder ?? t("common.searchPlaceholder")}
        value={value}
        data-testid={testId}
        onChange={(e) => onChange(e.target.value)}
      />
    </InputGroup>
  );
}

export interface FilterFieldProps {
  children: ReactNode;
  // Override only for a control that genuinely needs more room (a two-part date/field picker).
  w?: string;
  // What the filter IS, drawn at the start of the control — it still says so once a pick has replaced the placeholder.
  icon?: LucideIcon;
  testId?: string;
}

// Room for the icon: a combobox's input and a select's trigger start after it, and so does TeamSelect's overlay of the
// picked name, which reads --filter-icon-room.
const ICON_ROOM = {
  "--filter-icon-room": "2rem",
  "& [data-scope=combobox][data-part=input], & [data-scope=select][data-part=trigger]": { paddingInlineStart: "2rem" },
};

// A picker's slot. One width for every dropdown so the strip reads as a row of equals, and
// `flexShrink=0` so a narrow viewport wraps the row instead of grinding every picker down to a
// truncated placeholder nobody can read.
export function FilterField({ children, w = "13rem", icon, testId }: FilterFieldProps) {
  // In the phone's sheet every field is a full-width row, whatever slot it asked for on a desktop —
  // and so is the control inside it. A trigger with its own minimum width (the date range's button)
  // would otherwise sit at that minimum in a full-width row.
  const inSheet = useContext(InSheet);

  return (
    <Box
      position={icon ? "relative" : undefined}
      w={inSheet ? "full" : w}
      flexShrink="0"
      css={{ ...(inSheet ? { "& > :not(svg)": { width: "100%" } } : {}), ...(icon ? ICON_ROOM : {}) }}
      data-testid={testId}
    >
      {children}
      {icon && (
        <Icon
          as={icon}
          position="absolute"
          insetStart="2.5"
          top="50%"
          transform="translateY(-50%)"
          boxSize="4"
          color="fg.muted"
          pointerEvents="none"
          zIndex="1"
          data-testid={testId ? `${testId}-icon` : undefined}
        />
      )}
    </Box>
  );
}
