import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Box,
  Button,
  CloseButton,
  Drawer,
  Field,
  Flex,
  HStack,
  Icon,
  Portal,
  Stack,
  Text,
  Textarea,
  Timeline,
} from "@chakra-ui/react";
import { MessageSquareText, Plus } from "lucide-react";

import { rpcError } from "../../api/clients";
import type { RestockNote } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { RestockNoteSide } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import type { PublicUser } from "../../gen/warehouse/user/v1/user_pb";
import { TeamTypeBadge } from "../../components/badges/TeamTypeBadge";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { ActorName } from "../../components/entity/ActorName";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { toaster } from "../../components/feedback/Toaster";
import { CharCount } from "../../components/inputs/CharCount";
import { useIsMobile } from "../../layouts/shell";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../lib/datetime";
import { useCanWrite } from "../team/TeamContext";
import { RESTOCK_NOTES_PAGE, useAddRestockNote, useNoteWriters, useRestockNotes } from "./queries";
import { CENTRED, LAST_GAP, StepLines } from "./RestockTimeline";

/** The longest a restock note may be — RestockRequestNoteAddRequest.note's `max_len`. */
export const MAX_NOTE = 1000;

export const description =
  "A restock's notes as ONE timeline — both teams' notes, the last added on top, each under its team's badge (Penjual / Gudang) with its writer (the 'by Root team' badge on an override; 'writer not recorded' for a note kept before writers were) and its time in WIB — with a box over it to ADD a note: an example in it, n/1000 under it, Tambah Catatan off while it is blank or saving. A note is added once and never edited. On a phone the restock page's add opens a bottom sheet; the list's popup adds in place. Read-only where the reader may not write (a monitoring team) and on Terima.";

// A RESTOCK'S NOTES ARE A TIMELINE, ADDED TO AND NEVER EDITED (owner: *"note can be multiple, like history, the popup show
// like timeline, and no edit, just append note and sorted by last inserted"*,
// a-restocks-notes-are-a-timeline-added-to-never-edited). ONE component for the list's ⋯ Catatan popup, both restock
// pages' Catatan section and Terima's summary (read-only there):
//
//   ┌──────────────────────────────────────────┐
//   │ Contoh: Kardus penyok di sudut, isi aman │      the box — whoever may write here (today's Ubah gate, moved)
//   └──────────────────────────────────────────┘
//                                         0/1000
//                              [+ Tambah Catatan]      off while blank or saving
//   ● [Gudang]  Budi Santoso · 30 Nov 09:12            the last added on top
//   │ Kardus penyok di sudut
//   ● [Penjual] Ani Rahayu · 29 Nov 13:05
//     Untuk promo 10.10
//
// Each side's words under its own badge, so what one-writer-each protected — neither team's words replacing the other's —
// holds by itself: nothing is overwritten any more. The SIDE is the server's (the team the add is scoped to), never
// picked here. Saved → a toast, the box empties, the notes are read again (an invalidation, never a hand-patched cache) and
// the new one is on top; refused → the server's words, the typed text kept.
//
// ON A PHONE (a-phone-edits-the-note-in-a-sheet, 🔄 for adding): the restock page's Tambah Catatan opens a bottom sheet —
// the textarea focused, its count, Batal | Simpan as two halves; the popup is already its own surface and adds in place.
export function RestockNoteTimeline({
  teamId,
  requestId,
  readOnly = false,
  inPlace = false,
  onDraftChange,
}: {
  /** The reader's team — the restock's raising selling team or its receiving warehouse. */
  teamId: bigint | undefined;
  requestId: bigint;
  /** The timeline alone, no box — Terima's summary. */
  readOnly?: boolean;
  /** Add where it is, on a phone too — the popup, which a sheet would be stacked on. */
  inPlace?: boolean;
  /** Told whether something is typed in the box — the popup keeps itself open over typed text. */
  onDraftChange?: (typed: boolean) => void;
}) {
  // A NEW RESTOCK (or team) IS A NEW SUBJECT: the page, the box and the kept answer all start over — never the previous
  // restock's notes shown under the next one's title while its own load.
  return (
    <NoteTimeline
      key={`${teamId ?? "none"}-${requestId}`}
      teamId={teamId}
      requestId={requestId}
      readOnly={readOnly}
      inPlace={inPlace}
      onDraftChange={onDraftChange}
    />
  );
}

function NoteTimeline({
  teamId,
  requestId,
  readOnly,
  inPlace,
  onDraftChange,
}: {
  teamId: bigint | undefined;
  requestId: bigint;
  readOnly: boolean;
  inPlace: boolean;
  onDraftChange?: (typed: boolean) => void;
}) {
  const { t } = useTranslation();
  // WHO ADDS — exactly the gate today's Ubah had on both notes (NoteEditor's, moved here): a monitoring team reads, with no
  // box (the-admin-team-monitors-read-only, monitoring-keeps-what-only-reads); everyone else who reads the restock here
  // writes on their own team's side, which the server works out.
  const writable = useCanWrite();
  const canAdd = !readOnly && writable && teamId !== undefined;
  const [page, setPage] = useState(1);
  const notes = useRestockNotes({ teamId, requestId, page });
  const rows = notes.data?.notes ?? [];
  const total = notes.data?.totalItems ?? 0;
  const actors = useNoteWriters(rows.map((n) => n.createdByUserId));

  // ON PAGE 1, A TIMELINE THAT FITS HAS NO PAGER (a-short-section-hides-its-pager); from page 2 on it always shows.
  const fits = page === 1 && total <= RESTOCK_NOTES_PAGE;

  return (
    <Stack gap="card" minW="0" data-testid="restock-note-timeline">
      {canAdd && (
        <NoteAddBox
          teamId={teamId}
          requestId={requestId}
          inPlace={inPlace}
          onDraftChange={onDraftChange}
          // The added note is the newest: back to the first page, where it sits on top.
          onAdded={() => setPage(1)}
        />
      )}

      {notes.isPending && teamId !== undefined ? (
        <ListSkeleton rows={2} testId="restock-note-loading" />
      ) : notes.isError ? (
        <Text fontSize="sm" color="error.fg" data-testid="restock-note-error">
          {rpcError(notes.error)}
        </Text>
      ) : rows.length === 0 ? (
        <Text fontSize="sm" color="fg.muted" data-testid="restock-note-empty">
          {t("restock.notes.empty")}
        </Text>
      ) : (
        <RefreshOverlay busy={notes.isFetching && !notes.isPending}>
          {/* The Riwayat's look (RestockTimeline): a quiet marker per step, centred on it, the line running icon to
              icon (the-timeline-is-centred-and-lines-up). */}
          <Timeline.Root size="lg" variant="subtle" css={LAST_GAP} data-testid="restock-note-list">
            {rows.map((note, i) => (
              <NoteStep
                key={note.id.toString()}
                note={note}
                actor={actors.data?.get(note.createdByUserId.toString())}
                first={i === 0}
                last={i === rows.length - 1}
              />
            ))}
          </Timeline.Root>
        </RefreshOverlay>
      )}

      {!fits && (
        <Flex justify="flex-end">
          <GrowingPager
            page={page}
            onPageChange={setPage}
            hasNext={notes.isPlaceholderData ? undefined : page * RESTOCK_NOTES_PAGE < total}
            resetKey={requestId.toString()}
            pageSize={RESTOCK_NOTES_PAGE}
            // A popup's list is a quick pass over a small window (a-dialog-pager-is-one-number).
            compact={inPlace}
            testId="restock-note-pager"
          />
        </Flex>
      )}
    </Stack>
  );
}

// ONE NOTE: its team's badge, who added it and when, then the words as typed.
function NoteStep({ note, actor, first, last }: { note: RestockNote; actor?: PublicUser; first: boolean; last: boolean }) {
  const { t } = useTranslation();
  const testId = `restock-note-item-${note.id}`;
  const warehouse = note.side === RestockNoteSide.WAREHOUSE;
  // WHO: the person by id, read at read time — a name, else the id's number rather than claiming nobody wrote it; writer 0
  // is a note kept before its writer was (00050), said as that and never invented.
  const unknown = note.createdByUserId === 0n;
  const by = unknown
    ? t("restock.notes.writerUnknown")
    : actor
      ? actor.name || actor.username
      : t("restock.table.userRef", { id: note.createdByUserId.toString() });

  return (
    <Timeline.Item data-testid={testId} data-side={warehouse ? "warehouse" : "selling"}>
      <Timeline.Connector {...CENTRED}>
        <StepLines first={first} last={last} />
        <Timeline.Indicator color="fg.muted">
          <Icon as={MessageSquareText} boxSize="4" />
        </Timeline.Indicator>
      </Timeline.Connector>
      {/* minW="0" down the chain, so a phone wraps a long note instead of pushing it past the screen's edge. */}
      <Timeline.Content flex="1" minW="0">
        <Stack gap="1" minW="0">
          <HStack gap="2" wrap="wrap" fontSize="xs" color="fg.muted">
            <Box data-testid={`${testId}-side`}>
              <TeamTypeBadge type={warehouse ? TeamType.WAREHOUSE : TeamType.SELLING} />
            </Box>
            {/* Root or the System Administrator added it from outside the team (an-override-shows-a-platform-badge). */}
            <ActorName name={by} isOverride={note.isOverride} size="xs" testId={`${testId}-by`} />
            {/* The dot travels with the time, so a narrow column wraps them together (Terima's info column). */}
            <Box as="span" whiteSpace="nowrap">
              <Text as="span" aria-hidden>
                ·{" "}
              </Text>
              {/* WIB, short (a-table-date-is-short-and-every-time-is-wib). */}
              <Text as="span" data-testid={`${testId}-at`} title={formatUnixDateTimeShortHover(note.createdAtUnix)}>
                {formatUnixDateTimeShort(note.createdAtUnix)}
              </Text>
            </Box>
          </HStack>
          <Text fontSize="sm" whiteSpace="pre-wrap" wordBreak="break-word" data-testid={`${testId}-text`}>
            {note.note}
          </Text>
        </Stack>
      </Timeline.Content>
    </Timeline.Item>
  );
}

// THE BOX THAT ADDS A NOTE. In place (a desktop, and the popup on a phone too): the textarea, its count, Tambah Catatan.
// On a restock page on a phone: a Tambah Catatan button opening the bottom sheet — NoteEditor's sheet, moved here when the
// note stopped being edited.
function NoteAddBox({
  teamId,
  requestId,
  inPlace,
  onDraftChange,
  onAdded,
}: {
  teamId: bigint;
  requestId: bigint;
  inPlace: boolean;
  onDraftChange?: (typed: boolean) => void;
  onAdded: () => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const inSheet = isMobile && !inPlace;
  const add = useAddRestockNote();
  const [draft, setDraftState] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);

  const setDraft = (next: string) => {
    setDraftState(next);
    onDraftChange?.(next !== "");
  };

  // Blank is no note — the server refuses it too; saving, the button waits for its answer.
  const blank = draft.trim() === "";

  async function submit() {
    if (blank || add.isPending) return;
    try {
      await add.mutateAsync({ teamId, requestId, note: draft.trim() });
      toaster.create({ type: "success", title: t("restock.notes.added") });
      setDraft("");
      setSheetOpen(false);
      onAdded();
    } catch (err) {
      // Refused: the server's words, and what was typed stays where it was.
      toaster.create({ type: "error", title: t("restock.notes.addFailed"), description: rpcError(err) });
    }
  }

  const field = (
    <Field.Root>
      <Textarea
        ref={input}
        value={draft}
        maxLength={MAX_NOTE}
        rows={isMobile ? 5 : 3}
        autoresize
        // An example, not a label (every-form-field-shows-an-example).
        placeholder={t("restock.notes.addPlaceholder")}
        aria-label={t("restock.notes.addLabel")}
        data-testid="restock-note-add-input"
        onChange={(e) => setDraft(e.target.value)}
      />
      {/* How much of the limit is used (a-limited-field-shows-its-count). */}
      <CharCount value={draft} max={MAX_NOTE} testId="restock-note-add-count" />
    </Field.Root>
  );

  if (!inSheet) {
    return (
      <Stack gap="2" data-testid="restock-note-add">
        {field}
        <Flex justify="flex-end">
          <Button
            colorPalette="brand"
            w={isMobile ? "full" : undefined}
            disabled={blank}
            loading={add.isPending}
            data-testid="restock-note-add-submit"
            onClick={() => void submit()}
          >
            <Icon as={Plus} boxSize="4" />
            {t("restock.notes.add")}
          </Button>
        </Flex>
      </Stack>
    );
  }

  return (
    <>
      <Button variant="outline" w="full" data-testid="restock-note-add-open" onClick={() => setSheetOpen(true)}>
        <Icon as={Plus} boxSize="4" />
        {t("restock.notes.add")}
      </Button>

      {/* A tap outside does not throw a typed note away — Batal or × do. */}
      <Drawer.Root
        open={sheetOpen}
        onOpenChange={(e) => {
          if (e.open) return;
          setSheetOpen(false);
          setDraft("");
        }}
        placement="bottom"
        closeOnInteractOutside={false}
        initialFocusEl={() => input.current}
      >
        <Portal>
          <Drawer.Backdrop />
          <Drawer.Positioner>
            <Drawer.Content roundedTop="l3" data-testid="restock-note-add-sheet">
              <Drawer.Header>
                <Drawer.Title>{t("restock.notes.add")}</Drawer.Title>
              </Drawer.Header>
              <Drawer.CloseTrigger asChild>
                <CloseButton size="sm" />
              </Drawer.CloseTrigger>
              <Drawer.Body>{field}</Drawer.Body>
              <Drawer.Footer>
                {/* Two equal halves of the width, under the thumb. */}
                <HStack gap="2" w="full">
                  <Button
                    variant="outline"
                    flex="1"
                    data-testid="restock-note-add-cancel"
                    onClick={() => {
                      setSheetOpen(false);
                      setDraft("");
                    }}
                  >
                    {t("common.cancel")}
                  </Button>
                  <Button
                    colorPalette="brand"
                    flex="1"
                    disabled={blank}
                    loading={add.isPending}
                    data-testid="restock-note-add-submit"
                    onClick={() => void submit()}
                  >
                    {t("restock.notes.sheetSave")}
                  </Button>
                </HStack>
              </Drawer.Footer>
            </Drawer.Content>
          </Drawer.Positioner>
        </Portal>
      </Drawer.Root>
    </>
  );
}
