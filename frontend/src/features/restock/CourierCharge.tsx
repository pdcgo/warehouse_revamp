import type { ReactNode } from "react";
import { Field, HStack, Stack, Text, Textarea } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { CurrencyInput } from "../../components/inputs/CurrencyInput";
import { RadioPills } from "../../components/inputs/RadioPills";
import { PhotoPick } from "./PhotoPick";
import type { DoorPhoto } from "./doorPhoto";

/** The longest the charge's note may be — the contract's `max_len` (`warehouse_additional_cost_note`). */
const MAX_CHARGE_NOTE = 200;

// THE COURIER'S CHARGE AT THE DOOR — one amount and one note per restock (the-courier-is-paid-once-per-restock).
//
// The warehouse pays it on the spot and the selling team owes it back
// (the-warehouse-cost-is-the-couriers-charge-at-the-door). It is entered at EITHER of the warehouse's two acts
// (the-cod-can-be-noted-when-the-box-arrives): noted at Tandai Tiba, when the courier asks for it, and final at Terima —
// so it lives here, in the domain, and both the sign dialog and the accept page draw it. Both KEEP it: Tiba's on the
// restock, which Terima opens with and replaces (the-courier-charge-is-noted-at-tiba-and-final-at-terima).
//
// ASKED FIRST, THEN FILLED (owner: *"default formnya ongkir dsb itu disabled, baru enabled saat interaksi tertentu"*,
// the-charge-is-asked-for-before-it-is-filled) — a RADIO PILL, the owner's pick over a tick (*"desain kurir meminta ongkir
// di tandai tiba aku belum suka"*), as every choice in a dialog is (a-dialog-choice-is-a-radio-pill):
//
//   Ongkir COD dari kurir
//   (• Tidak ada) (  Ada  )                ← the default: nothing to fill, nothing checked, nothing sent
//   (  Tidak ada) (• Ada  )
//     Jumlah *  [ Rp 15.000 ]   Untuk apa (opsional)  [ biaya COD … ] 0/200   Foto nota (opsional) [📷]
//
// The fields are HIDDEN until Ada, not disabled: the dialog is narrow, and a disabled field still reads as something to
// fill. On Ada, the amount is REQUIRED — the person has said there was a charge; the note and the photo are optional
// (the-couriers-charge-note-is-optional: *"note "what it was for" is optional too"*), so an amount alone saves.
// The note is a textarea (owner: *"catatannya textarea"*): what the charge was for is a sentence, not a word.
//
// It is NOT part of the restock's total (the-couriers-charge-stays-out-of-total): the summary shows it on its own line,
// owed by the selling team. It IS in the unit price, so every HPP on the accept page moves as it is typed.
//
// A PHOTO OF THE COURIER'S SLIP, optional (owner: *"kurasa masuk akal kalau opsional"*,
// the-courier-slip-has-an-optional-photo) — under the amount and the note, at both acts, and kept at both: uploaded as it
// is picked (`photoUploadTo`, PhotoPick), under the warehouse.
export function CourierCharge({
  asked,
  onAsked,
  amount,
  note,
  onAmount,
  onNote,
  photo = null,
  onPhoto,
  photoUploadTo,
  hint,
  mark,
  testId = "accept-courier",
}: {
  /** The courier asked for a charge — Ada, which reveals the fields. */
  asked: boolean;
  onAsked: (asked: boolean) => void;
  amount: string;
  note: string;
  onAmount: (value: string) => void;
  onNote: (value: string) => void;
  /** The slip's photo — shown only where `onPhoto` is given. */
  photo?: DoorPhoto | null;
  onPhoto?: (photo: DoorPhoto | null) => void;
  /** The team the slip is kept under — given (Tiba, Terima), it is uploaded as it is picked; absent, only shown. */
  photoUploadTo?: bigint;
  /** What this act means for the charge — the accept page's by default. */
  hint?: string;
  /** A pending mark beside the title, where the charge is not kept yet. */
  mark?: ReactNode;
  /**
   * Prefix for the test ids: `<testId>`, `<testId>-asked` (the pills), `<testId>-asked-none`, `<testId>-asked-yes`,
   * `<testId>-charge`, `<testId>-note`, `<testId>-note-optional`, `<testId>-note-count`, `<testId>-photo`.
   */
  testId?: string;
}) {
  const { t } = useTranslation();

  return (
    <Stack gap="field" data-testid={testId}>
      <Stack gap="0.5">
        <HStack gap="1.5" wrap="wrap">
          <Text fontWeight="bold">{t("restock.accept.courier.title")}</Text>
          {mark}
        </HStack>
        <Text fontSize="xs" color="fg.muted">
          {hint ?? t("restock.accept.courier.hint")}
        </Text>
      </Stack>

      {/* A RADIO PILL, as every choice in a dialog is (a-dialog-choice-is-a-radio-pill) — "none" is the default. */}
      <RadioPills<"none" | "asked">
        value={asked ? "asked" : "none"}
        onChange={(value) => onAsked(value === "asked")}
        ariaLabel={t("restock.accept.courier.title")}
        testId={`${testId}-asked`}
        options={[
          { value: "none", label: t("restock.accept.courier.askedNone"), testId: `${testId}-asked-none` },
          { value: "asked", label: t("restock.accept.courier.askedYes"), testId: `${testId}-asked-yes` },
        ]}
      />

      {asked && (
        <CourierChargeFields
          amount={amount}
          note={note}
          onAmount={onAmount}
          onNote={onNote}
          photo={photo}
          onPhoto={onPhoto}
          photoUploadTo={photoUploadTo}
          testId={testId}
        />
      )}
    </Stack>
  );
}

/**
 * THE CHARGE'S FIELDS ALONE — the amount (required), what it was for and the slip's photo (both optional). CourierCharge
 * draws them under its title and pills; the restock's Tandai Tiba dialog draws them under its own choice at the top
 * (the-tandai-tiba-dialog-asks-the-cod-first), and Terima's dialog alone (the-accept-cod-is-its-info-and-a-button). Same
 * test ids as CourierCharge's: `<testId>-charge`, `-note`, …
 *
 * DRAWN AFTER THE OWNER'S MOCK, ITS WORDS KEPT OURS (2026-12-16: *"untuk ongkir cod formnya buat seperti gambar 2, secara
 * desain sesuaikan saja, cuma dimiripkan tidak perlu diganti semua dan teksnya"*, the-cod-form-is-drawn-after-the-mock):
 * one field a row, full width — the amount (its figure left, after the *Rp*: *"jumlah di form tidak rata kanan"*); the note
 * with its count under it; the slip as a box across the form, the whole box the button.
 */
export function CourierChargeFields({
  amount,
  note,
  onAmount,
  onNote,
  photo = null,
  onPhoto,
  photoUploadTo,
  testId,
}: {
  amount: string;
  note: string;
  onAmount: (value: string) => void;
  onNote: (value: string) => void;
  photo?: DoorPhoto | null;
  onPhoto?: (photo: DoorPhoto | null) => void;
  photoUploadTo?: bigint;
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
          </Field.Label>
          <PhotoPick
            value={photo}
            onChange={onPhoto}
            uploadTo={photoUploadTo}
            alt={t("restock.accept.courier.photoAlt")}
            box
            testId={`${testId}-photo`}
          />
        </Field.Root>
      )}
    </>
  );
}
