import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Box,
  Button,
  Card,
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
import { TimelineHead, useWideTimeline } from "../../components/chrome/TimelineHead";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { toaster } from "../../components/feedback/Toaster";
import { CharCount } from "../../components/inputs/CharCount";
import { PhoneFoot } from "../../components/chrome/PhoneFoot";
import { useIsMobile } from "../../layouts/shell";
import { useCanWrite } from "../team/TeamContext";
import type { DateOrder } from "../../components/chrome/DateSortToggle";
import { RESTOCK_NOTES_PAGE, useAddRestockNote, useNoteWriters, useRestockNotes } from "./queries";
import { CENTRED, LAST_GAP, StepLines } from "./RestockTimeline";

/** The longest a restock note may be — RestockRequestNoteAddRequest.note's `max_len`. */
export const MAX_NOTE = 1000;

export const description =
  "A restock's notes as ONE timeline — both teams' notes, the last added on top (a restock page turns it over, read like a chat: the box under the notes, each page oldest first, the newest right over the box, the pager over the list), each headed by its time in WIB and its writer (TimelineHead: the date spelled out and the writer right after it on a wide timeline, short with the writer at the far right on a narrow one; the writer's card in a popover; the 'by Root team' badge on an override; 'writer not recorded' for a note kept before writers were), its words in a grey card with its team's badge (Penjual / Gudang) under them, inside the card — with a box over it to ADD a note: an example in it, n/1000 under it, Tambah Catatan off while it is blank or saving. A note is added once and never edited. On a phone the restock page's add opens a bottom sheet; the list's popup adds in place. Read-only where the reader may not write (a monitoring team) and on Terima.";

// A RESTOCK'S NOTES ARE A TIMELINE, ADDED TO AND NEVER EDITED (owner,
// a-restocks-notes-are-a-timeline-added-to-never-edited). ONE component for the list's ⋯ Catatan popup, both restock
// pages' Catatan section and Terima's summary (read-only there):
//
//   ┌──────────────────────────────────────────┐
//   │ Contoh: Kardus penyok di sudut, isi aman │      the box — whoever may write here (today's Ubah gate, moved)
//   └──────────────────────────────────────────┘
//                                         0/1000
//                              [+ Tambah Catatan]      off while blank or saving
//   ● 30 Nov 09:12                    👤 Budi Santoso    the last added on top — a popup is narrow: the short date,
//   │ ┌────────────────────────────────────┐            the writer at the far right
//   │ │ Kardus penyok di sudut             │            the words in a grey card,
//   │ │ [Gudang]                           │            the team's badge under them, inside it
//   │ └────────────────────────────────────┘
//   ● 29 Nov 13:05                    👤 Ani Rahayu
//     ┌────────────────────────────────────┐
//     │ Untuk promo 10.10                  │
//     │ [Penjual]                          │
//     └────────────────────────────────────┘
//
// EACH NOTE (owner, 2026-12-16, with a picture, a-note-is-a-grey-card-under-its-date-and-writer):
// its date and writer first (TimelineHead — wide: *16 Desember 2026 11:11 👤 Budi Santoso*), then a grey card holding the
// words and, under them, the team's badge as before (Penjual / Gudang).
//
// That is the list's popup (and, without the box, Terima). A restock PAGE's Catatan section (RestockNotes, `addBelow`)
// turns it over, read like a chat: the pager, then the page's notes OLDEST FIRST, the newest at the foot, then the box (or,
// on a phone, its Tambah Catatan button) right under it (the-restock-pages-notes-sit-above-the-add-box,
// the-restock-pages-notes-read-like-a-chat):
//
//                                       ‹ 1 2 ›        older pages — page 1 is still the newest five
//   ● 29 November 2026 13:05  👤 Ani Rahayu
//   │ [ Untuk promo 10.10 · Penjual ]                  the card: the words, the badge under them
//   ● 30 November 2026 09:12  👤 Budi Santoso         the last added at the foot
//     [ Kardus penyok di sudut · Gudang ]
//   ┌──────────────────────────────────────────┐
//   │ Contoh: Kardus penyok di sudut, isi aman │
//   └──────────────────────────────────────────┘
//
// Each side's words say whose they are, so what one-writer-each protected — neither team's words replacing the other's —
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
  addBelow = false,
  fill = false,
  atFoot = false,
  order,
  onDraftChange,
}: {
  /** The reader's team — the restock's raising selling team or its receiving warehouse. */
  teamId: bigint | undefined;
  requestId: bigint;
  /** The timeline alone, no box — Terima's summary. */
  readOnly?: boolean;
  /** Add where it is, on a phone too — the popup, which a sheet would be stacked on. */
  inPlace?: boolean;
  /**
   * The notes FIRST, the box to add one under them — the restock pages' Catatan section (owner, 2026-12-16,
   * the-restock-pages-notes-sit-above-the-add-box) — read like a chat: the pager
   * over the list, each page's notes oldest first, the newest right over the box 
   * (the-restock-pages-notes-read-like-a-chat). The list's popup keeps its box on top and the last added on top.
   */
  addBelow?: boolean;
  /**
   * A PHONE'S CATATAN TAB, with `addBelow`: the notes in a card (a-phone-detail-pages-sections-are-not-cards — this tab
   * keeps one) and Tambah Catatan a filled full-width button at the foot of the screen
   * (a-phones-tab-button-sits-at-the-foot) — over the tab bar while the notes are few, after them once they fill it.
   */
  fill?: boolean;
  /** With `fill`, on a page with no tab bar: Tambah Catatan a size up and held at the foot of the screen (PhoneFoot). */
  atFoot?: boolean;
  /**
   * The notes' date order, from a restock page's section toggle (owner, 2026-12-21) — the newest first, or the oldest. The
   * pages are the server's, newest first: the order is each page's, and the pager sits where the older notes are — under
   * the list when the newest are first, over it when the oldest are. Left out: the popup's and Terima's newest first, and
   * `addBelow`'s oldest first.
   */
  order?: DateOrder;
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
      addBelow={addBelow}
      fill={fill}
      atFoot={atFoot}
      order={order ?? (addBelow ? "oldest" : "newest")}
      onDraftChange={onDraftChange}
    />
  );
}

function NoteTimeline({
  teamId,
  requestId,
  readOnly,
  inPlace,
  addBelow,
  fill,
  atFoot,
  order,
  onDraftChange,
}: {
  teamId: bigint | undefined;
  requestId: bigint;
  readOnly: boolean;
  inPlace: boolean;
  addBelow: boolean;
  fill: boolean;
  atFoot: boolean;
  order: DateOrder;
  onDraftChange?: (typed: boolean) => void;
}) {
  const { t } = useTranslation();
  // WHO ADDS — exactly the gate today's Ubah had on both notes (NoteEditor's, moved here): a monitoring team reads, with no
  // box (the-admin-team-monitors-read-only, monitoring-keeps-what-only-reads); everyone else who reads the restock here
  // writes on their own team's side, which the server works out.
  const writable = useCanWrite();
  // The timeline's own width picks each note's date and where its writer sits (a-timeline-step-is-headed-by-its-date-and-person).
  const [measure, wide] = useWideTimeline<HTMLDivElement>();
  const canAdd = !readOnly && writable && teamId !== undefined;
  const [page, setPage] = useState(1);
  const notes = useRestockNotes({ teamId, requestId, page });
  const rows = notes.data?.notes ?? [];
  const total = notes.data?.totalItems ?? 0;
  const actors = useNoteWriters(rows.map((n) => n.createdByUserId));

  // ON PAGE 1, A TIMELINE THAT FITS HAS NO PAGER (a-short-section-hides-its-pager); from page 2 on it always shows.
  const fits = page === 1 && total <= RESTOCK_NOTES_PAGE;

  // THE DATE ORDER (owner, 2026-12-21): a restock page's toggle picks it, the newest first by default. The pages are still
  // the server's — newest first — so page 1 is still the newest five; the order is within the page, and the pager sits on
  // the side the older notes are. The popup and Terima keep the last added on top.
  const shown = order === "oldest" ? [...rows].reverse() : rows;
  const pagerOver = order === "oldest";

  const pager = !fits && (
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
  );

  const addBox = canAdd && (
    <NoteAddBox
      teamId={teamId}
      requestId={requestId}
      inPlace={inPlace}
      fill={fill}
      atFoot={atFoot}
      onDraftChange={onDraftChange}
      // The added note is the newest: back to the first page, where it sits on top — on a restock page, at the foot.
      onAdded={() => setPage(1)}
    />
  );

  const list =
    notes.isPending && teamId !== undefined ? (
      <ListSkeleton rows={2} testId="restock-note-loading" />
    ) : notes.isError ? (
      <Text fontSize="sm" color="error.fg" data-testid="restock-note-error">
        {rpcError(notes.error)}
      </Text>
    ) : rows.length === 0 ? (
      // An empty list says so with its icon (an-empty-list-shows-a-hint); what to do about it only to who may add.
      <EmptyHint
        icon={MessageSquareText}
        title={t("restock.notes.empty")}
        description={canAdd ? t("restock.notes.emptyHint") : undefined}
        size="sm"
        testId="restock-note-empty"
      />
    ) : (
      <RefreshOverlay busy={notes.isFetching && !notes.isPending}>
        {/* The Riwayat's look (RestockTimeline): a quiet marker per step, centred on it, the line running icon to
            icon (the-timeline-is-centred-and-lines-up). */}
        <Timeline.Root size="lg" variant="subtle" css={LAST_GAP} data-testid="restock-note-list">
          {shown.map((note, i) => (
            <NoteStep
              key={note.id.toString()}
              note={note}
              actor={actors.data?.get(note.createdByUserId.toString())}
              first={i === 0}
              last={i === shown.length - 1}
              wide={wide}
            />
          ))}
        </Timeline.Root>
      </RefreshOverlay>
    );

  return (
    <Stack
      ref={measure}
      gap="card"
      minW="0"
      flex={fill ? "1" : undefined}
      data-testid="restock-note-timeline"
      data-add-at={addBelow ? "bottom" : "top"}
      data-order={order === "oldest" ? "oldest-first" : "newest-first"}
    >
      {!addBelow && addBox}
      {fill ? (
        <Card.Root data-testid="restock-note-card">
          <Card.Body>
            <Stack gap="card" minW="0">
              {pagerOver && pager}
              {list}
              {!pagerOver && pager}
            </Stack>
          </Card.Body>
        </Card.Root>
      ) : (
        <>
          {pagerOver && pager}
          {list}
          {!pagerOver && pager}
        </>
      )}
      {addBelow && addBox}
    </Stack>
  );
}

// ONE NOTE: when and who (TimelineHead), then a grey card — the words as typed, its team's badge under them.
function NoteStep({
  note,
  actor,
  first,
  last,
  wide,
}: {
  note: RestockNote;
  actor?: PublicUser;
  first: boolean;
  last: boolean;
  wide: boolean;
}) {
  const { t } = useTranslation();
  const testId = `restock-note-item-${note.id}`;
  const warehouse = note.side === RestockNoteSide.WAREHOUSE;
  // WHO: the person by id, read at read time — a name, else the id's number rather than claiming nobody wrote it; writer 0
  // is a note kept before its writer was (00050), said as that and never invented.
  const unknown = note.createdByUserId === 0n;
  const name = unknown
    ? t("restock.notes.writerUnknown")
    : actor
      ? undefined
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
        <Stack gap="1.5" minW="0">
          {/* Root or the System Administrator added it from outside the team (an-override-shows-a-platform-badge). */}
          <TimelineHead
            at={note.createdAtUnix}
            user={unknown ? undefined : actor}
            name={name}
            isOverride={note.isOverride}
            wide={wide}
            testId={testId}
          />
          <Stack gap="2" bg="bg.muted" rounded="l2" px="3" py="2" minW="0" data-testid={`${testId}-card`}>
            <Text fontSize="sm" whiteSpace="pre-wrap" wordBreak="break-word" data-testid={`${testId}-text`}>
              {note.note}
            </Text>
            <Box alignSelf="flex-start" data-testid={`${testId}-side`}>
              <TeamTypeBadge type={warehouse ? TeamType.WAREHOUSE : TeamType.SELLING} />
            </Box>
          </Stack>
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
  fill,
  atFoot,
  onDraftChange,
  onAdded,
}: {
  teamId: bigint;
  requestId: bigint;
  inPlace: boolean;
  /** At the foot of a phone's tab, filled in the main tone. */
  fill: boolean;
  /** A size up, held at the foot of the screen. */
  atFoot: boolean;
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
      {(() => {
        const open = (
          <Button
            variant={fill ? "solid" : "outline"}
            colorPalette={fill ? "brand" : undefined}
            size={atFoot ? "md" : undefined}
            w="full"
            mt={fill && !atFoot ? "auto" : undefined}
            data-testid="restock-note-add-open"
            onClick={() => setSheetOpen(true)}
          >
            <Icon as={Plus} boxSize="4" />
            {t("restock.notes.add")}
          </Button>
        );

        return atFoot ? <PhoneFoot testId="restock-note-foot">{open}</PhoneFoot> : open;
      })()}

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
