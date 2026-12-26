import { useMemo } from "react";
import type { ElementType } from "react";
import { Icon, Select, Text, createListCollection } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { useRacks } from "../../features/racks/queries";
import type { Rack } from "../../gen/warehouse/inventory/v1/rack_pb";
import { useIsMobile } from "../../layouts/shell";
import { SelectSheet } from "./SelectSheet";

/**
 * The value meaning "the not-yet-shelved pile" — stock that arrived before anyone put it away.
 * A REAL place, not an absence: it can be counted and miscounted like any shelf, and today it is
 * where everything sits. Distinct from `""`, which means the question has not been answered.
 */
export const UNPLACED = "unplaced";

export interface RackSelectProps {
  /** The warehouse whose racks to list — a rack stands in exactly one warehouse, so this is required. */
  warehouseId: bigint;
  /** `""` = not answered yet · `UNPLACED` = the not-yet-shelved pile · otherwise a rack id as a string. */
  value: string;
  onChange: (value: string) => void;
  /** Label for the not-answered-yet option; defaults to the translated "select a place". */
  placeholder?: string;
  disabled?: boolean;
  /**
   * Offer the unplaced pile? Default true. A restock accept passes false: the good units of a box always go onto a
   * placement (there-is-no-unplaced-pile), so "Unplaced" is not an answer there.
   */
  allowUnplaced?: boolean;
  /**
   * A rack that is not an answer here — the Move dialog's SOURCE, which can never be a destination
   * (a-move-is-one-rack-to-one-or-more-racks). Left out of the options rather than shown disabled: there is nothing to
   * learn from an option that can never be picked.
   */
  excludeRackId?: bigint;
  /**
   * Racks already chosen in a SIBLING picker — a restock line's other placement rows. Shown, but DISABLED — no words
   * beside it (owner: *"1 produk penempatan tidak boleh rak sama, disabled yang sudah dipilih"*, then *"tidak perlu
   * keterangan sudah di pilih, disabled saja"*, one-rack-once-per-line): unlike `excludeRackId` it is a real answer, just
   * taken — freeing the other row frees it.
   */
  takenRackIds?: string[];
  /**
   * The ONLY racks that are an answer — a batch's own racks, when Sesuaikan Stok is opened from the batch (owner: *"racknya
   * jangan tampil semua, sesuai dengan rack batchnya"*, the-adjust-dialog-leads-with-what-it-adjusts). The rest of the
   * warehouse is left out, as `excludeRackId` leaves one out. Omit it for every rack.
   */
  onlyRackIds?: bigint[];
  /** The trigger's testid. Defaults to "rack-select"; a dialog with one picker per line gives each its own. */
  testId?: string;
  /**
   * The warehouse's racks, when the SCREEN already reads them (`useRacks`, the same cache entry) — the picker then reads
   * none of its own. For a picker that mounts only after the screen's first answer (the count page's rack filter, under
   * its session): left to itself it would wait for that answer to ask at all, and a second reader mounting after the
   * first had answered asks again at `staleTime: 0` (#134).
   */
  racks?: { data: Rack[] | undefined; isError: boolean };
  /**
   * The trigger's size — the theme's `sm` when left out. Terima's put-away row asks for `md` (owner, 2026-12-16: *"input dan
   * button di penempatan … ukurannya md saja"*, the-terima-put-away-row-is-md), so the picker stands as tall as the
   * quantity and the buttons beside it.
   */
  size?: "sm" | "md";
  /** ON A PHONE, A DRAWER with this title in place of the list (a-phones-pickers-are-drawers) — the field's own name. */
  sheetTitle?: string;
  /** AS A LIST'S FILTER: a small icon at the field's start (a-strip-filter-carries-its-icon). */
  icon?: ElementType;
  /** …and an × on a pick, back to `""` — every rack (every-filter-clears-from-its-own-x). A form's place is never cleared. */
  clearable?: boolean;
}

// RackSelect is the shared place picker for a warehouse (#139) — the racks plus the unplaced pile.
// Like SupplierSelect over a team's suppliers, a warehouse has a handful of racks, so it loads them
// all once rather than paging or searching. It emits a plain string, so a caller converts to whatever
// its own contract wants (StockAdjust wants a oneof) without this component knowing about any one RPC.
//
// Chakra's composable Select, not NativeSelect (owner) — the last shared picker to make the move,
// after PaymentTypeSelect (#165). The reasoning there applies here unchanged: Select is already in
// the bundle for every other picker, so there is no weight to earn, and a native dropdown does not
// look or behave like the rest of the form around it. Beside a Chakra Input in the accept screen's
// put-away panel, the native chrome was the odd one out.
//
// The option semantics are the whole point, and the two "empty-looking" states are NOT the same:
//   - "Unplaced" is a SELECTABLE ITEM — it is a legal answer (cf. PaymentTypeSelect's "none").
//   - "not answered yet" is the PLACEHOLDER — not a value, and submitting it is the precise bug this
//     picker exists to prevent.
// Under NativeSelect that second rule needed a `<option value="" disabled>` and eight lines defending
// it. Select models it directly: an empty value array IS "nothing selected", so the hack is gone
// while the semantics are identical.
export const description =
  "Place picker for a warehouse (Chakra Select over RackList): the racks plus a selectable \"Unplaced\" pile (allowUnplaced={false} leaves it out — a restock accept; excludeRackId leaves one rack out — a move's source; onlyRackIds offers only those racks — a batch's own; takenRackIds shows racks a sibling picker already holds, disabled). Emits \"\" (unanswered) | \"unplaced\" | a rack id string; unanswered is the placeholder, never a pickable option. `sheetTitle`: on a phone the field opens a drawer with a search instead (SelectSheet). As a list's filter it takes an `icon` and `clearable`, an × back to \"\".";

export function RackSelect({
  warehouseId,
  value,
  onChange,
  placeholder,
  disabled,
  allowUnplaced = true,
  excludeRackId,
  takenRackIds,
  onlyRackIds,
  testId = "rack-select",
  racks: given,
  size,
  sheetTitle,
  icon,
  clearable = false,
}: RackSelectProps) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const resolvedPlaceholder = placeholder ?? t("racks.select.placeholder");

  // Read through the cache rather than fetching in an effect — see useRacks for why that mattered.
  const own = useRacks({ warehouseId, enabled: given === undefined });
  const query = given ?? own;
  const racks = query.data ?? [];
  const error = query.isError;
  // A stable key for the memo: a new array of the same ids every render must not rebuild the collection.
  const takenKey = (takenRackIds ?? []).join(",");
  // …and the same for the racks it is narrowed to; undefined (every rack) is not "" (none).
  const onlyKey = onlyRackIds === undefined ? undefined : onlyRackIds.join(",");

  const collection = useMemo(() => {
    const taken = new Set(takenKey === "" ? [] : takenKey.split(","));
    const only = onlyKey === undefined ? null : new Set(onlyKey === "" ? [] : onlyKey.split(","));

    return createListCollection({
      items: [
        // Rendered even when the rack list failed to load: "unplaced" is answerable without it.
        ...(allowUnplaced ? [{ label: t("racks.select.unplaced"), value: UNPLACED, disabled: false }] : []),
        ...racks
          .filter((rack) => rack.id !== excludeRackId && (only === null || only.has(rack.id.toString())))
          .map((rack) => ({
            label: rack.name ? `${rack.code} — ${rack.name}` : rack.code,
            value: rack.id.toString(),
            // Held by a sibling picker — shown, not pickable. This picker's OWN value is never taken from itself.
            disabled: taken.has(rack.id.toString()) && rack.id.toString() !== value,
          })),
      ],
    });
  }, [racks, t, allowUnplaced, excludeRackId, takenKey, onlyKey, value]);

  if (phone && sheetTitle !== undefined) {
    return (
      <SelectSheet<(typeof collection.items)[number]>
        title={sheetTitle}
        items={query.data === undefined && !error ? undefined : collection.items}
        valueOf={(item) => item.value}
        matches={(item, needle) => item.label.toLowerCase().includes(needle)}
        disabledOf={(item) => item.disabled}
        renderOption={(item) => <Text lineClamp={1}>{item.label}</Text>}
        value={value === "" ? null : value}
        onPick={(item) => onChange(item.value)}
        onClear={clearable ? () => onChange("") : undefined}
        icon={icon}
        placeholder={error ? t("racks.select.unavailable") : resolvedPlaceholder}
        searchPlaceholder={t("racks.select.search")}
        emptyText={t("racks.select.none")}
        noMatchText={t("racks.select.noMatch")}
        disabled={disabled}
        testId={testId}
        optionTestId={(item) => `rack-select-option-${item.value}`}
      />
    );
  }

  return (
    <Select.Root
      collection={collection}
      size={size}
      disabled={disabled}
      value={value === "" ? [] : [value]}
      onValueChange={(e) => {
        const picked = e.value[0];
        // Guard the undefined case rather than emitting "": a Select that clears itself would put the
        // field back to "unanswered", which is not something a person can mean by picking a shelf — but
        // is what the × of a FILTER means (`clearable`).
        if (picked === undefined && !clearable) return;
        onChange(picked ?? "");
      }}
    >
      <Select.HiddenSelect />

      <Select.Control>
        <Select.Trigger data-testid={testId} {...(icon && { justifyContent: "flex-start", gap: "2" })}>
          {icon && <Icon as={icon} boxSize="4" color="fg.muted" flexShrink="0" />}
          <Select.ValueText
            {...(icon && { flex: "1", minW: "0", textAlign: "start" })}
            placeholder={error ? t("racks.select.unavailable") : resolvedPlaceholder}
          />
        </Select.Trigger>
        <Select.IndicatorGroup>
          {clearable && <Select.ClearTrigger data-testid={`${testId}-clear`} />}
          <Select.Indicator />
        </Select.IndicatorGroup>
      </Select.Control>

      {/* No Portal on purpose: this picker is used inside modal Dialogs (AdjustStockDialog,
          MoveStockDialog), and a portalled listbox renders OUTSIDE the dialog where the modal makes
          it inert/aria-hidden — invisible to the a11y tree and unclickable. Rendering inline keeps it
          inside the dialog. (Same reasoning as ShopSelect and MarketplaceSelect.) */}
      <Select.Positioner>
        <Select.Content>
          {collection.items.map((item) => (
            <Select.Item item={item} key={item.value} data-testid={`rack-select-option-${item.value}`}>
              <Select.ItemText>{item.label}</Select.ItemText>
              <Select.ItemIndicator />
            </Select.Item>
          ))}
        </Select.Content>
      </Select.Positioner>
    </Select.Root>
  );
}
