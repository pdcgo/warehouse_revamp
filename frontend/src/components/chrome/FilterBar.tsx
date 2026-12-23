import { Children, createContext, isValidElement, useContext, useState } from "react";
import type { ReactElement, ReactNode } from "react";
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
  Span,
  Stack,
  Tag,
  Text,
  useBreakpointValue,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { RotateCcw, Search, SlidersHorizontal } from "lucide-react";

import { useSettlingWord } from "../../lib/useSettlingWord";

export const description =
  "The strip above a data list: search, then the narrowing pickers, then Clear — with page actions pushed to the right. One layout for every list screen, so the same control is in the same place on all of them. Controls WRAP rather than squeeze: only the search box flexes, each FilterField keeps its width. The search carries a search icon and, once typed in, an × that empties it. Clear is rendered ONLY while something is actually narrowing the list, and fades in when it arrives. On a phone the search stays in the row and every other control moves into a bottom sheet behind a Filter button, full width, whose count pops when it changes. A desktop strip may fold its lesser filters too: wrapped in `FilterMore` they sit behind one Filter button, stacked in a panel — given `onApply`, a draft with Reset and Terapkan on the right of its foot, applied only on Terapkan — and the strip keeps only what is used every visit. Given `applied` — the panel's filters — a small line under the strip names each as a chip with its own ×, and the strip's Clear is Reset: an outlined red button with its icon, there from the start and disabled while nothing narrows the list; on a phone the line scrolls sideways and Reset stays at the sheet's foot. A strip with no panel gets the same Reset from `reset`. A search given `fill` takes all the room the strip leaves, so Reset ends the strip at its right. A list's search is a `SettledSearch`: it holds what is typed and hands the page the word once typing pauses (250 ms), so a key draws the box alone, never the page and its rows.";

/** One filter narrowing the list, as the active-filters line names it (active-filters-are-a-line-of-chips-under-the-strip). */
export interface AppliedFilter {
  /** The test-id part — the chip is `<bar>-applied-<id>`, its × `<bar>-applied-<id>-remove`. */
  id: string;
  /** Which filter, in a word — "Marketplace", "Tag". */
  group: string;
  /** What it is set to — "Shopee", "VIP", "Last 7 days". */
  label: string;
  /** A picture before the value — a marketplace's or a courier's logo (BrandLogo). */
  leading?: ReactNode;
  /** Sets this one filter back to "all" — at once, as its own × in the strip does (every-filter-clears-from-its-own-x). */
  onRemove: () => void;
}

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
  /**
   * The PANEL's filters that narrow the list — given, a small line under the strip names each as a chip with its own ×,
   * and the strip's Clear is Reset — outlined with its icon, there from the start, disabled while nothing narrows the list
   * (active-filters-are-a-line-of-chips-under-the-strip).
   * Empty, no line. Omitted, the strip keeps its red Clear, as on every list not yet reworked.
   */
  applied?: AppliedFilter[];
  /**
   * The strip's Clear as RESET — outlined with its icon, there from the start, disabled while nothing narrows the list —
   * on a strip with no panel to name (owner, on the batch list: *"reset button di kanan sendiri"*,
   * a-list-search-fills-the-strip-and-reset-ends-it). `applied` implies it.
   */
  reset?: boolean;
  /**
   * The phone's sheet open, held by the caller — for a page that opens its filters from elsewhere (an empty list's
   * *Perlebar Tanggal*, the-empty-list-says-to-widen-the-dates). Omitted, the bar holds it itself.
   */
  sheetOpen?: boolean;
  onSheetOpenChange?: (open: boolean) => void;
  testId?: string;
}

// Whether the controls are being laid out inside the phone's sheet — where a FilterField takes the full
// width instead of its fixed slot.
const InSheet = createContext(false);

/**
 * Whether a control is laid out inside the phone's filter sheet — a full-width row. A control that wraps its own button
 * (the date range: a box around the trigger, for its ×) reads this to stretch the BUTTON, which FilterField's width
 * cannot reach (owner, on the warehouse's restock list: *"di mobile yang tanggal tidak penuh, buat penuh"*,
 * the-phone-sheets-date-fills-its-row).
 */
export function useInFilterSheet(): boolean {
  return useContext(InSheet);
}
// The bar's test id, so a FilterMore inside it names its button and its popover as the phone's button and sheet are named.
const BarId = createContext("filter-bar");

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
//      found at a glance when a list looks emptier than expected. Given `applied`, it is Reset instead — outlined, red,
//      with its icon, in the same place, and THERE FROM THE START, disabled while nothing narrows the list (owner: *"reset
//      semua jadi reset saja tapi muncul dari awal dan disable kalau tidak ada filter apapun"*,
//      active-filters-are-a-line-of-chips-under-the-strip).
//   4. A PHONE GETS A SHEET (owner: *"bentuk filter di order list cukup berantakan pada tampilan
//      mobile"*). Six controls wrapped into six ragged rows — 15rem, 13rem and `auto` wide, the ⚠ badges
//      pushing some narrower — and ~280px of a phone before the tabs. The search stays in the row,
//      because it is the one control used every visit; the rest open from a Filter button into a
//      bottom sheet, each at the full width. A JS breakpoint, never CSS: the controls must mount once.
export function FilterBar({
  children,
  active = false,
  onClear,
  actions,
  count,
  sheetBelow = "md",
  applied,
  reset = false,
  sheetOpen,
  onSheetOpenChange,
  testId = "filter-bar",
}: FilterBarProps) {
  const { t } = useTranslation();
  const phone = useBreakpointValue(sheetBelow === "lg" ? { base: true, lg: false } : { base: true, md: false }) ?? false;
  const [openState, setOpenState] = useState(false);
  const open = sheetOpen ?? openState;
  const setOpen = (next: boolean) => {
    if (sheetOpen === undefined) setOpenState(next);
    onSheetOpenChange?.(next);
  };
  // Clear is Reset on a strip with the active-filters line, or one that asks for it.
  const asReset = reset || applied !== undefined;

  if (phone) {
    // The search is found by TYPE — FilterSearch, or a list's SettledSearch — so a caller writes one set of children for
    // both layouts.
    const all = Children.toArray(children);
    const search = all.filter(isSearch);
    const rest = all.filter((child) => !isSearch(child));

    const row = (
      <Flex
        gap="2"
        align="center"
        w="full"
        data-testid={testId}
        data-filtering={active ? "true" : undefined}
      >
        {search}

        {rest.length > 0 && (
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
                  <BarId.Provider value={testId}>
                    <InSheet.Provider value={true}>
                      <Stack gap="field">{rest}</Stack>
                    </InSheet.Provider>
                  </BarId.Provider>
                </Drawer.Body>

                <Drawer.Footer>
                  {onClear && asReset && <ResetButton testId={testId} disabled={!active} onClick={onClear} />}
                  {onClear && !asReset && active && (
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

    if (!applied) return row;

    // The row keeps its place in the tree whether or not the line is there: moved, the first pick drew the open sheet
    // afresh and shut the list it was made in.
    //
    // ON A PHONE the line is one row that scrolls sideways — a phone's height is the list's — and Reset stays at the
    // sheet's foot, where a phone already clears.
    return (
      <Stack gap="2" w="full" minW="0">
        {row}
        {applied.length > 0 && <AppliedLine applied={applied} testId={testId} scroll />}
      </Stack>
    );
  }

  // A search given `fill` takes the room the strip leaves, so nothing else may claim it.
  const fills = Children.toArray(children).some((child) => isSearch(child) && child.props.fill === true);

  return (
    <Flex
      gap="card"
      align="center"
      wrap="wrap"
      w="full"
      data-testid={testId}
      // The state is on the DOM so a page's e2e can assert "this list is narrowed" without
      // re-deriving the answer from the individual controls.
      data-filtering={active ? "true" : undefined}
    >
      <BarId.Provider value={testId}>{children}</BarId.Provider>

      {/* It fades in when the first filter is set, rather than jumping into the row (`a-filter-answers-as-it-changes`).
          With `applied`, it is Reset — outlined, red, with its icon — right after the Filter button, never in the
          active-filters line, and there from the start: disabled while nothing narrows the list, so it never moves the strip
          (active-filters-are-a-line-of-chips-under-the-strip). Given `reset` with no panel, the same Reset ends the strip
          (a-list-search-fills-the-strip-and-reset-ends-it). */}
      {asReset && onClear && <ResetButton testId={testId} disabled={!active} onClick={onClear} />}
      {!asReset && onClear && active && (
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

      {/* Everything after this is right-aligned. It sits here rather than in the caller's JSX so the
          actions cannot be written into the middle of the filters by accident. A filling search is that room already. */}
      {!fills && <Spacer />}
      {actions}

      {/* THE ACTIVE FILTERS, A ROW OF THEIR OWN under the strip — the strip's last child at the full width, so it wraps
          below the actions and stays inside the strip. */}
      {applied && applied.length > 0 && <AppliedLine applied={applied} testId={testId} />}
    </Flex>
  );
}

// WHAT THE PANEL IS NARROWING, NAMED (owner, on the warehouse order list: *"ada petunjuk filter apa saja yang aktif,
// ditaruh mana?"*, then *"filter aktif terlalu besar, filternya cuma yang masuk ke panel filter saja, reset semua jangan
// di filter aktif"*, active-filters-are-a-line-of-chips-under-the-strip):
//
//   [⌕ Cari …                         ] [📅 7 hari terakhir ⌄] [Semua tim ⌄] [⚙ Filter 2] [↺ Reset]
//   Filter aktif  (■ Marketplace: Shopee ×) (Tag: VIP ×)
//
// Folded behind one button, the panel's filters said only a NUMBER; this names each, small, and an × on a chip sets that
// one back to all at once. Only the panel's — the strip's own controls already show what they hold. Reset is not in it:
// it sits in the strip, after the Filter button. The line is there only while the panel narrows something.
function AppliedLine({
  applied,
  testId,
  scroll = false,
}: {
  applied: AppliedFilter[];
  testId: string;
  scroll?: boolean;
}) {
  const { t } = useTranslation();

  return (
    <Flex
      basis="100%"
      minW="0"
      align="center"
      gap="2"
      wrap={scroll ? "nowrap" : "wrap"}
      overflowX={scroll ? "auto" : undefined}
      animationStyle="appear"
      data-testid={`${testId}-applied`}
    >
      <Text textStyle="xs" color="fg.muted" flexShrink="0">
        {t("common.activeFilters")}
      </Text>
      {applied.map((filter) => (
        // The chip a pick was in the panel, outside it — pale rose, a rose border (a-chosen-option-is-in-the-main-tone).
        // Small, but not tight (owner: *"terlalu mepet"*): room inside the round ends, and between the logo, the words
        // and the ×.
        <Tag.Root
          key={filter.id}
          size="md"
          minH="6"
          ps="2.5"
          pe="1.5"
          gap="1.5"
          variant="subtle"
          colorPalette="brand"
          borderRadius="full"
          borderWidth="1px"
          borderColor="brand.solid"
          flexShrink="0"
          data-testid={`${testId}-applied-${filter.id}`}
        >
          {/* A child of the chip itself, not its icon slot — that slot is an icon square and squeezes a wordmark. */}
          {filter.leading}
          <Tag.Label>
            <Span color="fg.muted">{filter.group}:</Span> {filter.label}
          </Tag.Label>
          <Tag.EndElement>
            <Tag.CloseTrigger
              aria-label={t("common.removeFilter", { name: filter.group })}
              data-testid={`${testId}-applied-${filter.id}-remove`}
              onClick={filter.onRemove}
            />
          </Tag.EndElement>
        </Tag.Root>
      ))}
    </Flex>
  );
}

/**
 * Reset — every filter back to all at once: outlined, red, with its icon, never a bare red word. On screen from the start,
 * disabled while there is nothing to reset, so the strip never shifts when the first filter is set.
 */
function ResetButton({ testId, disabled, onClick }: { testId: string; disabled: boolean; onClick: () => void }) {
  const { t } = useTranslation();

  return (
    <Button
      variant="outline"
      colorPalette="error"
      flexShrink="0"
      disabled={disabled}
      data-testid={`${testId}-clear`}
      onClick={onClick}
    >
      <Icon as={RotateCcw} boxSize="4" />
      {t("common.reset")}
    </Button>
  );
}

export interface FilterSearchProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  testId?: string;
  /**
   * The box ALONE, the width of what holds it — not a row's flexing member (owner, on a batch's Penempatan: *"filter rak
   * full width bukan height juga"*). Off, it grows into a row up to `sm`; on, it takes the full width at its own height —
   * the row's `flex` in a column stretched it DOWN, its 14rem basis read as a height.
   */
  full?: boolean;
  /**
   * Takes ALL the room the strip leaves, with no `sm` cap (owner, on the warehouse order list: *"search full"*,
   * the-search-fills-the-strip) — the strip then draws no Spacer, so the page's actions sit at its end anyway.
   */
  fill?: boolean;
}

// The free-text box, and the only control in the bar that flexes: it grows into whatever space is
// left up to `sm`, and shrinks to 14rem before the row wraps. Debouncing belongs to the caller — the
// bar lays controls out, it does not decide when a query runs. A list's search is the SettledSearch
// below, which holds the word while it is typed and hands it on once typing pauses.
//
// IT SAYS IT SEARCHES, AND IT CLEARS (owner: *"search juga ada icon searchnya, ada clearablenya"*,
// `every-filter-clears-from-its-own-x`):
//
//   [⌕ Cari pemasok…      ]      empty
//   [⌕ sumber           × ]      typed in — the × empties it, as a select's × resets the select
//
// The × fades in when the first letter is typed (`a-filter-answers-as-it-changes`), and gives the box its focus back,
// so the next word is typed without reaching for it again.
export function FilterSearch({ value, onChange, placeholder, testId, full = false, fill = false }: FilterSearchProps) {
  const { t } = useTranslation();
  const [input, setInput] = useState<HTMLInputElement | null>(null);

  return (
    <InputGroup
      flex={full ? "none" : "1 1 14rem"}
      w={full ? "full" : undefined}
      // It may shrink below its own content: on a narrow phone the row is the search, Filter and a page's icon actions,
      // and an input that would not give way pushed the last one off the screen.
      minW="0"
      maxW={full || fill ? "none" : "sm"}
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

export interface SettledSearchProps extends Omit<FilterSearchProps, "value" | "onChange"> {
  /** The page's word — its `q`: the last word handed to it, or one the page set itself (Hapus Filter, Back). */
  word: string;
  /** A new word, once typing pauses — the page's new search: the address, back to page one, one read. */
  onSearch: (word: string) => void;
}

// A LIST'S SEARCH, SETTLED IN THE BOX (#500, the-list-searches-settle-in-their-box-warehouse-first) — FilterSearch,
// holding the word while it is typed and handing the page the word once typing pauses (250 ms, lib/useSettlingWord.ts):
//
//   key  key  key  key ─ 250 ms ─▶ onSearch("kopi") ─▶ ?q=kopi, page 1, one read
//   (this box alone)                 (the page)
//
// A list page that held the typed word itself (`useUrlState("q")`) drew the whole page — every row, twice — on every key:
// 0.7–1.8 s a key on a phone at 20 rows (#490). Here a key draws this box and nothing around it, the strip included —
// the page's address, Hapus Filter and chips follow the word when it settles. The strip finds it by type, as it finds
// FilterSearch, so on a phone it stays in the row. A word the page sets is shown at once and not handed back.
export function SettledSearch({ word, onSearch, ...box }: SettledSearchProps) {
  const [typed, setTyped] = useSettlingWord(word, onSearch);

  return <FilterSearch {...box} value={typed} onChange={setTyped} />;
}

/** A strip's search, by TYPE — the plain box, or a list's settled one. */
function isSearch(child: ReactNode): child is ReactElement<{ fill?: boolean }> {
  return isValidElement(child) && (child.type === FilterSearch || child.type === SettledSearch);
}

export interface FilterFieldProps {
  children: ReactNode;
  // Override only for a control that genuinely needs more room (a two-part date/field picker).
  w?: string;
  testId?: string;
}

// A picker's slot. One width for every dropdown so the strip reads as a row of equals, and
// `flexShrink=0` so a narrow viewport wraps the row instead of grinding every picker down to a
// truncated placeholder nobody can read.
export function FilterField({ children, w = "13rem", testId }: FilterFieldProps) {
  // In the phone's sheet every field is a full-width row, whatever slot it asked for on a desktop —
  // and so is the control inside it. A trigger with its own minimum width (the date range's button)
  // would otherwise sit at that minimum in a full-width row.
  const inSheet = useContext(InSheet);

  return (
    <Box
      w={inSheet ? "full" : w}
      flexShrink="0"
      css={inSheet ? { "& > *": { width: "100%" } } : undefined}
      data-testid={testId}
    >
      {children}
    </Box>
  );
}

export interface FilterMoreProps {
  // The lesser filters, in reading order — on a desktop, FilterGroups of chips bound to the page's DRAFT.
  children: ReactNode;
  // How many of them are narrowing the list — the APPLIED ones, the number on the button. Zero or omitted, no number.
  count?: number;
  // The panel is opening — the page copies what is applied into its draft, so the chips start from the list's filters.
  onOpen?: () => void;
  // Terapkan: the page applies its draft; the panel closes. With it, the panel has a foot — Reset, then Terapkan — and
  // nothing applies before it. Without it the controls apply as they change, as in the strip.
  onApply?: () => void;
  // Reset: the page empties its draft — nothing is applied until Terapkan.
  onReset?: () => void;
  // The panel's width on a desktop — 28rem by default; a panel of a few full-width fields asks for less.
  width?: string;
}

// THE LESSER FILTERS, BEHIND ONE BUTTON (owner, on the warehouse order list: *"sekarang kita compact filternya, filter
// penting adalah search dan tanggal, sisanya dijadikan 1 pada 1 trigger"*; then *"tim keluar dari filter, yang lainnya
// jadi bukan select, tapi tinggal klik di filter, lalu tidak otomatis terapkan, ada button di panel filter, ada terapkan
// dan reset"*, `the-warehouse-filters-fold-behind-one-button`):
//
//   [⌕ Cari …      ] [📅 Semua tanggal ⌄] [Semua tim ⌄] [⚙ Filter 1] [↺ Reset]
//   Filter aktif  (Cetak ulang: Perlu cetak ulang ×)
//                                                       ╭──────────────────────────────────╮
//                                                       │ Marketplace                      │
//                                                       │ (Semua) (Shopee) (Tokopedia) …   │
//                                                       │ Jasa kirim                       │
//                                                       │ (Semua) (JNE) (J&T) (SiCepat) …  │
//                                                       │ Tag                              │
//                                                       │ (Semua) (Kemasan Ulang) (VIP) …  │
//                                                       │ Cetak ulang                      │
//                                                       │ (Semua) (Perlu cetak ulang)      │
//                                                       ├──────────────────────────────────┤
//                                                       │                 Reset [Terapkan] │
//                                                       ╰──────────────────────────────────╯
//
// On a desktop the strip keeps the controls used every visit and folds the rest behind one Filter button. With `onApply`
// the panel is a DRAFT: a click on a chip changes nothing on the list; Terapkan applies the panel and closes it, Reset
// empties the panel, and closing it any other way throws the draft away — reopened, it shows what is applied. The button
// counts what is applied. In the phone's sheet, where every control but the search is already folded, it is nothing: its
// children are laid out as the sheet's own. The button and the panel carry the bar's `-open`, `-count` and `-sheet`
// test ids, as the phone's do, so one helper opens the controls on either shell; the foot's are `-reset` and `-apply`.
export function FilterMore({ children, count = 0, onOpen, onApply, onReset, width = "28rem" }: FilterMoreProps) {
  const { t } = useTranslation();
  const inSheet = useContext(InSheet);
  const testId = useContext(BarId);
  const [open, setOpen] = useState(false);

  if (inSheet) return <>{children}</>;

  return (
    <Popover.Root
      open={open}
      onOpenChange={(e) => {
        if (e.open) onOpen?.();
        setOpen(e.open);
      }}
      positioning={{ placement: "bottom-start" }}
    >
      <Popover.Trigger asChild>
        <Button variant="outline" colorPalette="gray" flexShrink="0" data-testid={`${testId}-open`}>
          <Icon as={SlidersHorizontal} boxSize="4" />
          {t("common.filters")}
          {/* The count POPS when it changes (a-filter-answers-as-it-changes), as on the phone's button. */}
          {count > 0 && (
            <Badge
              key={count}
              colorPalette="brand"
              variant="solid"
              size="xs"
              animationStyle="pop"
              data-testid={`${testId}-count`}
            >
              {count}
            </Badge>
          )}
        </Button>
      </Popover.Trigger>
      <Portal>
        <Popover.Positioner>
          <Popover.Content w={width} maxW="calc(100vw - 2rem)" data-testid={`${testId}-sheet`}>
            {/* The groups scroll inside when they outgrow the window; the foot stays (a-scrolling-list-keeps-away). */}
            <Popover.Body maxH="min(60dvh, 32rem)" layerStyle="scrollList">
              <InSheet.Provider value={true}>
                <Stack gap="section">{children}</Stack>
              </InSheet.Provider>
            </Popover.Body>
            {onApply && (
              // BOTH ON THE RIGHT, RESET THEN TERAPKAN AT THE END (owner: *"panel filter terapkan dan reset di kanan"*, then
              // *"terapkan di kanannya reset"*, a-filter-panels-buttons-sit-on-the-right).
              <Popover.Footer borderTopWidth="1px" pt="3" justifyContent="flex-end" gap="2">
                <Button variant="ghost" colorPalette="gray" data-testid={`${testId}-reset`} onClick={() => onReset?.()}>
                  {t("common.reset")}
                </Button>
                <Button
                  colorPalette="brand"
                  data-testid={`${testId}-apply`}
                  onClick={() => {
                    onApply();
                    setOpen(false);
                  }}
                >
                  {t("common.apply")}
                </Button>
              </Popover.Footer>
            )}
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}
