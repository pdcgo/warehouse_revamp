import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useReceiptUpload } from "../../components/orders/ReceiptUpload";
import type { DoorPhoto } from "./doorPhoto";

// A PHOTO TAKEN AT THE DOOR, KEPT AS IT IS PICKED — without markup, so the small control (PhotoPick) and the drop box
// (PhotoDrop) keep it the same way.
//
// KEPT, the way the restock's label photo is (`uploadTo` — the warehouse's team): the moment a photo is picked it goes up
// through document_service's two-phase upload, an order receipt as the label photo's ReceiptUpload stores it
// (useReceiptUpload: the same 15 MB ceiling), and the act — Terima, or Tandai Tiba for the slip
// (the-courier-charge-is-noted-at-tiba-and-final-at-terima) — sends its document id. A failed upload is said in a toast
// and the photo goes back to what it was. WITHOUT `uploadTo` the file is only shown, never uploaded: an upload nothing
// points at is a file nobody can find again.
export function useDoorPhoto({
  value,
  onChange,
  uploadTo,
}: {
  value: DoorPhoto | null;
  onChange: (photo: DoorPhoto | null) => void;
  /** The team the photo is kept under — given, a pick is uploaded at once; absent, it is only shown. */
  uploadTo?: bigint;
}) {
  const { t } = useTranslation();
  const file = value?.file ?? null;
  // A local preview of the picked file, released when it is replaced or the control goes.
  const url = useMemo(() => (file ? URL.createObjectURL(file) : ""), [file]);
  useEffect(() => () => (url ? URL.revokeObjectURL(url) : undefined), [url]);

  // What was there before the pick — put back if its upload fails — and the file being sent.
  const before = useRef<DoorPhoto | null>(null);
  const sending = useRef<File | null>(null);
  const [failures, setFailures] = useState(0);

  const { upload, busy, pickerKey } = useReceiptUpload({
    teamId: uploadTo ?? 0n,
    failedTitle: t("restock.photo.uploadFailed"),
    // The upload has started (past the size check): show the photo at once, still uploading.
    onFile: (started) => {
      if (started) {
        sending.current = started;
        onChange({ file: started, documentId: "" });
        return;
      }
      // It failed — said in the hook's toast — so the photo goes back to what it was.
      setFailures((n) => n + 1);
      onChange(before.current);
    },
    onChange: (receipt) => {
      if (sending.current) onChange({ file: sending.current, documentId: receipt.documentId });
    },
  });

  function pick(picked: File) {
    if (uploadTo === undefined) {
      onChange({ file: picked, documentId: "" });
      return;
    }

    before.current = value;
    void upload(picked);
  }

  /** `kept` on the server, `uploading`, or only `shown` from this device; "" with no photo. */
  const state = !value ? "" : uploadTo === undefined ? "shown" : value.documentId ? "kept" : "uploading";

  return {
    file,
    // What is shown: the picked file, or — for a photo the restock already keeps — its signed link ("" until read).
    shown: url || (value?.link ?? ""),
    busy,
    /** Changed after every upload. */
    pickerKey,
    /** Changed only when an upload FAILED — a picker that shows the photo inside itself is not drawn afresh by a good one. */
    failures,
    pick,
    state,
  };
}
