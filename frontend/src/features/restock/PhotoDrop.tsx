import { Box } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { MAX_BYTES } from "../../components/orders/ReceiptUpload";
import { FileDropField } from "../../components/inputs/FileDropField";
import type { DoorPhoto } from "./doorPhoto";
import { useDoorPhoto } from "./useDoorPhoto";

// A PHOTO TAKEN AT THE DOOR, AS A DROP BOX — the COD charge's slip (an-upload-the-owner-names-is-a-drop-box):
//
//   ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐        ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐
//               ☁ upload                         [img]  nota.jpg                   ✕
//             Upload nota                               1,2 MB · Buka ↗
//       Unggah foto nota dari kurir
//   └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘        └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘
//
// The photo is in the box the moment it is picked, a spinner over it while it uploads; another one dropped or picked
// replaces it. On a phone a tap opens the CAMERA — the person is standing over the box. A photo the restock ALREADY keeps
// (the slip noted at Tiba, as Terima opens with it) is shown from its signed link, named as kept.
export function PhotoDrop({
  value,
  onChange,
  uploadTo,
  title,
  description,
  testId,
}: {
  value: DoorPhoto | null;
  onChange: (photo: DoorPhoto | null) => void;
  /** The team the photo is kept under — given, a pick is uploaded at once; absent, it is only shown. */
  uploadTo?: bigint;
  /** What to put here — *Upload nota*. */
  title: string;
  description: string;
  /** FileDropField's own ids, and `<testId>-shown` around it while it holds a photo (`data-state`: `kept`, `uploading`, `shown`). */
  testId: string;
}) {
  const { t } = useTranslation();
  const { file, shown, busy, failures, pick, state } = useDoorPhoto({ value, onChange, uploadTo });

  return (
    <Box w="full" data-state={state || undefined} data-testid={value ? `${testId}-shown` : undefined}>
      <FileDropField
        title={title}
        description={description}
        accept="image/*"
        capture="environment"
        maxBytes={MAX_BYTES}
        tooLargeText={t("orders.receiptTooLarge", { max: MAX_BYTES / (1024 * 1024) })}
        wrongTypeText={t("restock.photo.wrongType")}
        attached={
          value
            ? {
                name: file ? file.name : t("restock.photo.kept"),
                mimeType: file?.type || "image/*",
                url: shown,
                sizeBytes: file?.size,
              }
            : undefined
        }
        onFile={pick}
        onRemove={() => onChange(null)}
        busy={busy}
        pickerKey={failures}
        removeLabel={t("restock.photo.remove")}
        openText={t("common.open")}
        openLabel={t("orders.receiptOpen")}
        dropText={t("orders.receiptDropRelease")}
        testId={testId}
      />
    </Box>
  );
}
