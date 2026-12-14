import { useEffect } from "react";
import { useComboboxContext } from "@chakra-ui/react";

// THE FIELD READS ITS VALUE AGAIN ONCE THE LIST HAS FILLED — without remounting the combobox (#388).
//
// Zag derives a combobox input's text when its machine starts (it looks `value` up in `collection`) and afterwards only
// when `value` CHANGES (combobox.machine.js — `inputValue`'s default, then the `value` watch). A picker whose list is
// read from the server mounts before the list lands, so a field PREFILLED with a value (an edit form, a draft) read
// blank for good (#131). The pickers fixed that by REMOUNTING the whole combobox once the list landed (`key` loading →
// ready) — which threw the field away, and with it the focus a dialog's trap had put on it: the focus fell to the page
// (`<body>`), behind the open dialog (the order page's Ubah Toko on its first opening).
//
// Zag has a call for exactly this: `syncSelectedItems()` reads the selection again from the collection and, under
// `selectionBehavior="replace"` (every single picker's), writes its label into the field. The field, and the focus on
// it, stay where they are. (A multi picker — AccountsFilter, the four tag filters, under `clear` — holds no picked text
// in its field; the call then refreshes the selected items it reports and leaves the field empty, as `clear` does.) The
// shared search pickers carry it since #388 and #394, the tag filters since #398.

/**
 * Rendered INSIDE a `Combobox.Root`. `filled` names the fill: `null` while the list is loading, then a string that
 * changes whenever the field's text must be read again — the list landing, or (ShopSelect's `keepClosed`) a kept closed
 * shop entering it a beat after the value did. Only a field WITH a value is synced: an empty one has nothing to derive,
 * and syncing it would clear what somebody had started typing while the list loaded.
 */
export function ComboboxTextOnFill({ filled }: { filled: string | null }) {
  const combobox = useComboboxContext();

  useEffect(() => {
    if (filled === null || combobox.value.length === 0) return;

    combobox.syncSelectedItems();
    // Once per fill: `combobox` is a fresh object on every render, and a value changing later is Zag's own to re-read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filled]);

  return null;
}
