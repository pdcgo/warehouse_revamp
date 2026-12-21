import type { ElementType, ReactNode } from "react";
import { Badge, Button, HStack, Icon } from "@chakra-ui/react";

export const description =
  "A filter as a row of rounded chips — All first (or no All, for a set always narrowed to one option), then each option, with its icon (or a brand's logo) when it has one; one is chosen at a time, drawn in the main tone. For a small, fixed set a person narrows by often (a store type), where seeing every option at once beats opening a picker. Wraps on a desktop; one row that scrolls sideways on a phone. Emits the chosen value, and the `all` value for All. A chip may carry a hover title; the row may end with a control of its own (a \"+3 more\"). `FilterChipSet` is the same row choosing SEVERAL — each chip toggles, All is chosen while none is and empties the pick.";

export interface FilterChipOption<V extends string | number> {
  value: V;
  label: string;
  /** What a hover says about it — when the label alone does not explain its numbers. */
  title?: string;
  /** A leading icon — the one the same thing carries elsewhere (a card's badge), so the chip and the badge are matched at a glance. */
  icon?: ElementType;
  /** A leading picture in the icon's place — a marketplace's or a courier's logo (BrandLogo), as its badge carries it. */
  leading?: ReactNode;
  /** How many are behind it, in a circle after the label. */
  count?: number;
}

export interface FilterChipsProps<V extends string | number> {
  value: V;
  onChange: (value: V) => void;
  /**
   * The All chip's value — what "no narrowing" is held as (0, UNSPECIFIED, ""). Omit it, with `allLabel`, for a set that
   * is ALWAYS narrowed to one of its options — no All chip, one option always chosen (Discover's division: owner, *"filter
   * semua tidak perlu, cuma per tipe saja"*).
   */
  all?: V;
  allLabel?: string;
  /** How many there are in all, on the All chip — where the options carry their counts. */
  allCount?: number;
  options: FilterChipOption<V>[];
  /** Spoken name of the group. */
  ariaLabel: string;
  /** One row that scrolls sideways, instead of wrapping — for a phone. */
  scroll?: boolean;
  /** A control at the row's end, after the last chip — a "+3 more" that unfolds the rest. */
  trailing?: ReactNode;
  testId?: string;
}

// FILTER CHIPS (owner, on Discover's store type: *"filter jenis tokonya seperti ini"*, with a reference of rounded
// chips — All · Engineering · Design · Product; `a-store-type-filter-is-chips`). A view's quick narrowing, not a field on
// a form — so no radio mark (that is RadioPills), and every option is on screen, not behind a picker.
//
//   (Semua) (Shopee) (Tokopedia) (Lazada) (TikTok) (Blibli) (Bukalapak) (Other)
//    ↑ the chosen chip: pale rose, a rose border and label (a-chosen-option-is-in-the-main-tone)
//
// Buttons with `aria-pressed`, one pressed at a time — Chakra's Button carries the focus ring and the sizing.
export function FilterChips<V extends string | number>({
  value,
  onChange,
  all,
  allLabel,
  allCount,
  options,
  ariaLabel,
  scroll = false,
  trailing,
  testId = "filter-chips",
}: FilterChipsProps<V>) {
  const chips: FilterChipOption<V>[] =
    all !== undefined && allLabel !== undefined ? [{ value: all, label: allLabel, count: allCount }, ...options] : options;

  return (
    <HStack
      role="group"
      aria-label={ariaLabel}
      gap="2"
      wrap={scroll ? "nowrap" : "wrap"}
      overflowX={scroll ? "auto" : undefined}
      // A sideways row keeps its last chip clear of the edge it scrolls under.
      pb={scroll ? "1" : undefined}
      data-testid={testId}
    >
      {chips.map((chip) => (
        <Chip
          key={String(chip.value)}
          chip={chip}
          chosen={chip.value === value}
          testId={`${testId}-${String(chip.value)}`}
          onClick={() => onChange(chip.value)}
        />
      ))}
      {trailing}
    </HStack>
  );
}

/** One chip — the chosen one pale rose with a rose border and label (a-chosen-option-is-in-the-main-tone). */
function Chip<V extends string | number>({
  chip,
  chosen,
  testId,
  onClick,
}: {
  chip: FilterChipOption<V>;
  chosen: boolean;
  testId: string;
  onClick: () => void;
}) {
  return (
    <Button
      size="xs"
      borderRadius="full"
      flexShrink={0}
      px="3.5"
      variant={chosen ? "subtle" : "outline"}
      colorPalette={chosen ? "brand" : "gray"}
      borderWidth="1px"
      borderColor={chosen ? "brand.solid" : "border"}
      fontWeight="normal"
      // The pick turns in the hover beat, not Chakra's slower default (`a-filter-answers-as-it-changes`).
      transitionDuration="hover"
      aria-pressed={chosen}
      title={chip.title}
      data-testid={testId}
      onClick={onClick}
    >
      {chip.leading ?? (chip.icon && <Icon as={chip.icon} boxSize="3.5" />)}
      {chip.label}
      {chip.count !== undefined && (
        <Badge
          size="xs"
          variant={chosen ? "solid" : "subtle"}
          colorPalette={chosen ? "brand" : "gray"}
          rounded="full"
          minW="5"
          h="5"
          me="-1.5"
          justifyContent="center"
          fontWeight="bold"
        >
          {chip.count}
        </Badge>
      )}
    </Button>
  );
}

export interface FilterChipSetProps<V extends string | number> {
  /** The chosen values; empty is "no narrowing". */
  value: V[];
  onChange: (value: V[]) => void;
  /** The All chip's label — chosen while nothing is, and a click on it empties the pick. Omitted, there is no All chip. */
  allLabel?: string;
  options: FilterChipOption<V>[];
  ariaLabel: string;
  testId?: string;
}

// THE SAME ROW, CHOOSING SEVERAL (owner, on the warehouse order list's Filter panel: *"yang lainnya jadi bukan select,
// tapi tinggal klik"*, `the-warehouse-filters-fold-behind-one-button`) — a list's tags, where an order shows when it
// carries ANY of the picked. Each chip toggles; All is chosen while none is, and a click on it empties the pick.
//
//   (Semua) (Kemasan Ulang) (Bonus Stiker) (VIP)          none picked — All chosen
//   (Semua) (Kemasan Ulang) (Bonus Stiker) (VIP)          two picked — All let go
//            ^^^^^^^^^^^^^   ^^^^^^^^^^^^
//
// The values are compared by their string form, so a bigint id is held as its string by the caller.
export function FilterChipSet<V extends string | number>({
  value,
  onChange,
  allLabel,
  options,
  ariaLabel,
  testId = "filter-chips",
}: FilterChipSetProps<V>) {
  const picked = new Set(value.map(String));

  return (
    <HStack role="group" aria-label={ariaLabel} gap="2" wrap="wrap" data-testid={testId}>
      {allLabel !== undefined && (
        <Chip
          chip={{ value: "all", label: allLabel }}
          chosen={value.length === 0}
          testId={`${testId}-all`}
          onClick={() => onChange([])}
        />
      )}
      {options.map((chip) => (
        <Chip
          key={String(chip.value)}
          chip={chip}
          chosen={picked.has(String(chip.value))}
          testId={`${testId}-${String(chip.value)}`}
          onClick={() =>
            onChange(
              picked.has(String(chip.value))
                ? value.filter((v) => String(v) !== String(chip.value))
                : [...value, chip.value],
            )
          }
        />
      ))}
    </HStack>
  );
}
