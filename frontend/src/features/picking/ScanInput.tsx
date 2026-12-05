import { useState } from "react";
import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Input } from "@chakra-ui/react";

// THE SCANNER'S FIELD. A handheld scanner (owner: *"scanner"*) types the code and presses Enter, so the
// field takes the text, hands it over on Enter, and empties itself for the next parcel — focus stays,
// because the crew is looking at the parcels, not the screen.
//
// Shared by the warehouse's order list (Scan Label, the handover, Find Parcel) and the pick page's item scan
// (the-item-scans-live-on-the-page), so a scan behaves the same wherever the gun is pointed.
//
// ⚠ IN A DIALOG THE DIALOG HANDS IT THE FOCUS (#246): the field's own `autoFocus` takes the focus as it mounts — before
// the dialog, a frame later, records where it was opened from — so the dialog then gave the focus back to the field
// (gone by then) and it fell to the page. A dialog passes `inputRef` and `initialFocusEl={() => ref.current}`; a field
// on a page (the pick page's) still focuses itself.
export function ScanInput({
  onScan,
  testId,
  label,
  placeholder,
  inputRef,
}: {
  onScan: (code: string) => void;
  testId: string;
  /** What the field takes, said aloud — the placeholder's words when absent. */
  label?: string;
  /** The words in the empty field — *Scan, atau ketik lalu tekan Enter* when absent; a manual field under a scanner
   *  that is heard without it says it is for typing. */
  placeholder?: string;
  /** Held by a DIALOG: the field takes no focus of its own — the dialog's `initialFocusEl` gives it the focus. */
  inputRef?: RefObject<HTMLInputElement>;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState("");
  const shown = placeholder ?? t("warehouseOrders.scan.placeholder");

  return (
    <Input
      ref={inputRef}
      autoFocus={inputRef === undefined}
      value={value}
      placeholder={shown}
      aria-label={label ?? shown}
      fontFamily="mono"
      data-testid={testId}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();

        const code = value.trim();
        setValue("");
        if (code !== "") onScan(code);
      }}
    />
  );
}
