import type { ReactNode } from "react";
import { Field, Text, Textarea } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { CurrencyInput } from "../../components/inputs/CurrencyInput";
import { PhotoDrop } from "./PhotoDrop";
import type { DoorPhoto } from "./doorPhoto";

/** The longest the charge's note may be — the contract's `max_len` (`warehouse_additional_cost_note`). */
const MAX_CHARGE_NOTE = 200;

// THE COURIER'S CHARGE AT THE DOOR — one amount and one note per restock (the-courier-is-paid-once-per-restock).
//
// The warehouse pays it on the spot and the selling team owes it back
// (the-warehouse-cost-is-the-couriers-charge-at-the-door). It is entered at EITHER of the warehouse's two acts
// (the-cod-can-be-noted-when-the-box-arrives): noted at Tandai Tiba, when the courier asks for it, and final at Terima —
// so its fields live here, in the domain, and both acts' dialogs draw them. Both KEEP it: Tiba's on the restock, which
// Terima opens with and replaces (the-courier-charge-is-noted-at-tiba-and-final-at-terima).
//
// It is NOT part of the restock's total (the-couriers-charge-stays-out-of-total): the summary shows it on its own line,
// owed by the selling team. It IS in the unit price, so every HPP on the accept page moves as it is typed.
//
// A PHOTO OF THE COURIER'S SLIP, optional (the-courier-slip-has-an-optional-photo) — under the amount and the note, at
// both acts, and kept at both: uploaded as it is picked (`photoUploadTo`, PhotoDrop), under the warehouse.

/**
 * THE CHARGE'S FIELDS — the amount (required), what it was for and the slip's photo (both optional). Tandai Tiba's dialog
 * draws them under its own choice at the top (the-tandai-tiba-dialog-asks-the-cod-first), and Terima's dialog alone
 * (the-accept-cod-is-its-info-and-a-button). Test ids: `<testId>-charge`, `-note`, `-note-optional`, `-note-count`,
 * `-photo`.
 *
 * One field a row, full width (the-cod-form-is-drawn-after-the-mock): the amount (its figure left, after the *Rp*); the
 * note with its count under it; the slip in a drop box across the form (an-upload-the-owner-names-is-a-drop-box).
 */
export function CourierChargeFields({
  amount,
  note,
  onAmount,
  onNote,
  photo = null,
  onPhoto,
  photoUploadTo,
  photoMark,
  testId,
}: {
  amount: string;
  note: string;
  onAmount: (value: string) => void;
  onNote: (value: string) => void;
  photo?: DoorPhoto | null;
  onPhoto?: (photo: DoorPhoto | null) => void;
  photoUploadTo?: bigint;
  /** A pending mark beside the slip, where nothing keeps it yet. */
  photoMark?: ReactNode;
  testId: string;
}) {
  const { t } = useTranslation();

  return (
    <>
      <Field.Root required>
        <Field.Label>
          {t("restock.accept.courier.amount")}
          <Field.RequiredIndicator />
        </Field.Label>
        <CurrencyInput value={amount} onChange={onAmount} data-testid={`${testId}-charge`} />
      </Field.Root>

      {/* OPTIONAL (the-couriers-charge-note-is-optional) — said as the photo says it, never a red mark. */}
      <Field.Root>
        <Field.Label>
          {t("restock.accept.courier.note")}{" "}
          <Text as="span" color="fg.subtle" fontWeight="normal" data-testid={`${testId}-note-optional`}>
            {t("restock.accept.courier.optional")}
          </Text>
        </Field.Label>
        <Textarea
          value={note}
          maxLength={MAX_CHARGE_NOTE}
          rows={2}
          autoresize
          placeholder={t("restock.accept.courier.notePlaceholder")}
          data-testid={`${testId}-note`}
          onChange={(e) => onNote(e.target.value)}
        />
        {/* How much of the limit is used (a-limited-field-shows-its-count). */}
        <Field.HelperText alignSelf="end" data-testid={`${testId}-note-count`}>
          {note.length}/{MAX_CHARGE_NOTE}
        </Field.HelperText>
      </Field.Root>

      {onPhoto && (
        <Field.Root>
          <Field.Label>
            {t("restock.accept.courier.photo")}{" "}
            <Text as="span" color="fg.subtle" fontWeight="normal">
              {t("restock.accept.courier.optional")}
            </Text>
            {photoMark}
          </Field.Label>
          <PhotoDrop
            value={photo}
            onChange={onPhoto}
            uploadTo={photoUploadTo}
            title={t("restock.accept.courier.photoDropTitle")}
            description={t("restock.accept.courier.photoDropHint")}
            testId={`${testId}-photo`}
          />
        </Field.Root>
      )}
    </>
  );
}
