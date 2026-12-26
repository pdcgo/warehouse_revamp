import { useEffect, useMemo, useState } from "react";
import type { ElementType, ReactNode } from "react";
import { Button, Field, Flex, HStack, Icon, Spacer, Stack, Text, Textarea } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Pencil, Plus, StickyNote } from "lucide-react";

import { PcsMark } from "../../components/badges/PcsMark";
import { PhotoPick } from "../restock/PhotoPick";
import { PhotoView } from "../restock/PhotoView";
import type { DoorPhoto } from "../restock/doorPhoto";
import { photoUploading } from "../restock/doorPhoto";
import { INFO_ACTION } from "./infoAction";
import { InfoFormDialog } from "./InfoFormDialog";

/** The longest a problem row's note may be — the contract's `max_len` (`broken_note`, `missing_note`). */
const MAX_PROBLEM_NOTE = 200;

// THE BROKEN OR THE MISSING UNITS' NOTE, AS INFO WITH ONE BUTTON (owner, 2026-12-16,
// the-problem-notes-are-info-that-opens-a-dialog) — drawn as the COD charge is (ChargeSection): the problem's icon, its
// name and its pcs, the button at the far edge as a link in the primary tone; under them, on a grey ground with the
// problem's edge, what was written and the photo — or that nothing was.
//
//   ▌ ⊠ Rusak [2 pcs]                                     ✎ Ubah
//   ▌ 🗒 Karung sobek, isi tumpah
//   ▌ [▣]                                        the broken units' photo, opens whole
//
//   ▌ ⊟ Kurang [1 pc]                                    + Tambah
//   ▌ Belum ada catatan.
//
// The button opens a DIALOG (a drawer on a phone — InfoFormDialog) with the form alone: the note (a textarea with its count) and, for the broken units, the
// photo. It edits a copy — Simpan writes it to the line, Batal leaves the line's as it was, Hapus Catatan (once there is
// one) takes the note and the photo off. Both stay optional (a-broken-reason-is-optional): an empty note is saved as
// none. A photo still uploading holds Simpan.
export function ProblemNoteInfo({
  tone,
  icon,
  title,
  pcs,
  note,
  photo,
  onSave,
  dialogTitle,
  noteLabel,
  notePlaceholder,
  noteHint,
  photoAlt,
  photoUploadTo,
  photoMark,
  testId,
  noteTestId,
  photoTestId,
}: {
  tone: "error" | "warning";
  icon: ElementType;
  title: string;
  pcs: string;
  note: string;
  /** The broken units' photo — `undefined` for a problem that takes none (the missing units). */
  photo?: DoorPhoto | null;
  onSave: (note: string, photo: DoorPhoto | null) => void;
  dialogTitle: string;
  noteLabel: string;
  notePlaceholder: string;
  /** What becomes of the note, under its field. */
  noteHint?: string;
  photoAlt?: string;
  /** The team a photo is kept under — the warehouse counting the box in. Absent, it is only shown. */
  photoUploadTo?: bigint;
  /** A pending mark beside the photo, where nothing keeps it yet. */
  photoMark?: ReactNode;
  /** The block; `-edit`, `-note`, `-empty`, `-photo`, `-dialog`, `-save`, `-cancel`, `-remove` hang off it. */
  testId: string;
  /** The dialog's textarea (its count is `<noteTestId>-count`). */
  noteTestId: string;
  /** The dialog's photo picker. */
  photoTestId?: string;
}) {
  const { t } = useTranslation();
  const takesPhoto = photo !== undefined;
  const written = note.trim() !== "";
  const has = written || Boolean(photo);

  const [open, setOpen] = useState(false);
  const [draftNote, setDraftNote] = useState("");
  const [draftPhoto, setDraftPhoto] = useState<DoorPhoto | null>(null);

  const start = () => {
    setDraftNote(note);
    setDraftPhoto(photo ?? null);
    setOpen(true);
  };
  const save = () => {
    onSave(draftNote.trim(), takesPhoto ? draftPhoto : null);
    setOpen(false);
  };
  // HAPUS CATATAN, as the COD's Hapus Ongkir (owner, 2026-12-16, a-problem-note-is-removed-from-its-dialog) — the note
  // and the photo go, the count stays: the units are still broken or short, only what was said about them is gone.
  // Nothing is sent until Terima, so it asks no confirm.
  const remove = () => {
    onSave("", null);
    setOpen(false);
  };

  // The photo as it is shown here — the picked file from the device, or a kept one's link.
  const file = photo?.file ?? null;
  const url = useMemo(() => (file ? URL.createObjectURL(file) : ""), [file]);
  useEffect(() => () => (url ? URL.revokeObjectURL(url) : undefined), [url]);
  const shown = url || (photo?.link ?? "");

  return (
    <Stack
      gap="1.5"
      bg="bg.muted"
      rounded="l2"
      p="3"
      borderLeftWidth="3px"
      borderLeftColor={`${tone}.solid`}
      data-tone={tone}
      data-testid={testId}
    >
      <Flex align="center" gap="1.5">
        <HStack gap="1.5" color={`${tone}.fg`} minW="0">
          <Icon as={icon} boxSize="4" flexShrink={0} />
          <Text fontSize="sm" fontWeight="bold">
            {title}
          </Text>
          <PcsMark tone={tone}>{pcs}</PcsMark>
        </HStack>
        <Spacer />
        {/* An action carries its icon (an-action-button-carries-its-icon) — the COD's link, in the primary tone. */}
        <Button {...INFO_ACTION} data-testid={`${testId}-edit`} onClick={start}>
          <Icon as={has ? Pencil : Plus} boxSize="3.5" />
          {has ? t("restock.accept.problemNote.edit") : t("restock.accept.problemNote.add")}
        </Button>
      </Flex>

      {written && (
        <HStack gap="1.5" align="start" color="fg.muted" data-testid={`${testId}-note`}>
          <Icon as={StickyNote} boxSize="3.5" mt="0.5" flexShrink={0} />
          <Text fontSize="xs" minW="0" whiteSpace="pre-wrap" wordBreak="break-word">
            {note.trim()}
          </Text>
        </HStack>
      )}
      {photo && shown !== "" && (
        <PhotoView url={shown} title={dialogTitle} alt={photoAlt ?? title} subject={title} testId={`${testId}-photo`} />
      )}
      {!has && (
        <Text fontSize="xs" color="fg.muted" data-testid={`${testId}-empty`}>
          {t("restock.accept.problemNote.none")}
        </Text>
      )}

      <InfoFormDialog
        open={open}
        onClose={() => setOpen(false)}
        title={dialogTitle}
        saveLabel={t("restock.accept.problemNote.save")}
        // A photo still uploading holds Simpan: once the dialog closes nothing hears its upload finish.
        saveDisabled={photoUploadTo !== undefined && photoUploading(draftPhoto)}
        onSave={save}
        removeLabel={t("restock.accept.problemNote.remove")}
        onRemove={has ? remove : undefined}
        focus="textarea"
        testId={testId}
      >
        {/* A LABEL over it and an EXAMPLE in it (every-form-field-shows-an-example); how much of the limit is used under
            it (a-limited-field-shows-its-count). */}
        <Field.Root>
          <Field.Label>
            {noteLabel}{" "}
            <Text as="span" color="fg.subtle" fontWeight="normal">
              {t("restock.accept.courier.optional")}
            </Text>
          </Field.Label>
          <Textarea
            value={draftNote}
            maxLength={MAX_PROBLEM_NOTE}
            rows={2}
            autoresize
            placeholder={notePlaceholder}
            data-testid={noteTestId}
            onChange={(e) => setDraftNote(e.target.value)}
          />
          <Flex w="full" gap="3" justify="space-between" align="flex-start">
            <Field.HelperText>{noteHint}</Field.HelperText>
            <Field.HelperText flexShrink={0} data-testid={`${noteTestId}-count`}>
              {draftNote.length}/{MAX_PROBLEM_NOTE}
            </Field.HelperText>
          </Flex>
        </Field.Root>
        {takesPhoto && (
          // What the broken units look like (a-broken-product-carries-a-photo) — kept under this warehouse as it is
          // picked, sent with the count on the line's broken row.
          <Field.Root>
            <Field.Label>
              {t("restock.accept.problemNote.photo")}{" "}
              <Text as="span" color="fg.subtle" fontWeight="normal">
                {t("restock.accept.courier.optional")}
              </Text>
              {photoMark}
            </Field.Label>
            <PhotoPick
              value={draftPhoto}
              onChange={setDraftPhoto}
              uploadTo={photoUploadTo}
              alt={photoAlt ?? title}
              box
              testId={photoTestId ?? `${testId}-photo-pick`}
            />
          </Field.Root>
        )}
      </InfoFormDialog>
    </Stack>
  );
}
