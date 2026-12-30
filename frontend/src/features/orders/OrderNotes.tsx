import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, Button, Card, CloseButton, Drawer, Field, Flex, HStack, Icon, Portal, Stack, Text, Textarea, Timeline } from "@chakra-ui/react";
import { MessageSquareText, Plus } from "lucide-react";

import { rpcError } from "../../api/clients";
import type { Order, OrderTimelineLog } from "../../gen/warehouse/selling/v1/order_pb";
import type { PublicUser } from "../../gen/warehouse/user/v1/user_pb";
import { type DateOrder } from "../../components/chrome/DateSortToggle";
import { PhoneFoot } from "../../components/chrome/PhoneFoot";
import { TimelineHead, useWideTimeline } from "../../components/chrome/TimelineHead";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { toaster } from "../../components/feedback/Toaster";
import { CharCount } from "../../components/inputs/CharCount";
import { NOTE_MAX, noteWriter } from "./NotesSection";
import { OrderSideBadge } from "./OrderSideBadge";
import { useCreateOrderNote } from "./queries";
import { orderNotes } from "./timelineLogs";
import { CENTRED, LAST_GAP, StepLines } from "../restock/RestockTimeline";
import { useCanWrite } from "../team/TeamContext";
import { useActors } from "../users/queries";

// AN ORDER'S NOTES AT THE WAREHOUSE, its page's and its return's (a-note-is-a-timeline-row) — drawn as a restock's (RestockNoteTimeline): each headed
// by its date and its writer, its words in a grey card with the side's badge under them, the box to add one below them. On a
// phone the notes are in a card and Tambah Catatan is held at the foot of the screen, opening a bottom sheet.
//
// WHO ADDS ONE: the order's two ends — the selling team and the warehouse that shipped it (noteWriter). A warehouse that
// only takes the return in reads them; a monitor reads them.
export function OrderNotes({
  order,
  warehouseId,
  dateOrder,
  phone,
  hint,
  placeholder,
  people,
  readOnly = false,
}: {
  order: Order;
  warehouseId: bigint;
  dateOrder: DateOrder;
  /** The phone's Catatan tab. */
  phone: boolean;
  /** Under "no notes yet" — what is worth writing here. */
  hint: string;
  /** The box's example. */
  placeholder: string;
  /** The notes' writers, when the page has read them already; without it they are read here. */
  people?: ReadonlyMap<string, PublicUser>;
  /** Terima Retur reads them and adds none, as Terima Kiriman its restock's. */
  readOnly?: boolean;
}) {
  const { t } = useTranslation();
  const canWrite = useCanWrite();
  const writer = noteWriter(warehouseId, order);
  const [measure, wide] = useWideTimeline<HTMLDivElement>();
  // Newest first, as orderNotes gives them.
  const notes = orderNotes(order.timelineLogs);
  const own = useActors(people ? [] : notes.map((log) => log.actorId));
  const actors = people ?? own.data;
  const shown = dateOrder === "oldest" ? [...notes].reverse() : notes;
  const canAdd = writer !== undefined && canWrite && !readOnly;

  const list =
    notes.length === 0 ? (
      <EmptyHint
        icon={MessageSquareText}
        title={t("restock.notes.empty")}
        description={canAdd ? hint : undefined}
        size="sm"
        testId="notes-empty"
      />
    ) : (
      <Timeline.Root size="lg" variant="subtle" css={LAST_GAP} data-testid="notes-list" data-order={dateOrder}>
        {shown.map((log, i) => (
          <NoteStep
            key={log.id > 0n ? log.id.toString() : `i${i}`}
            log={log}
            actor={actors?.get(log.actorId.toString())}
            first={i === 0}
            last={i === shown.length - 1}
            wide={wide}
          />
        ))}
      </Timeline.Root>
    );

  return (
    <Stack ref={measure} gap="card" minW="0" flex={phone ? "1" : undefined}>
      {phone ? (
        <Card.Root>
          <Card.Body>{list}</Card.Body>
        </Card.Root>
      ) : (
        list
      )}
      {canAdd && <NoteAdd teamId={writer} orderId={order.id} phone={phone} placeholder={placeholder} />}
    </Stack>
  );
}

function NoteStep({
  log,
  actor,
  first,
  last,
  wide,
}: {
  log: OrderTimelineLog;
  actor?: PublicUser;
  first: boolean;
  last: boolean;
  wide: boolean;
}) {
  const { t } = useTranslation();
  const testId = `order-note-${log.id}`;
  // 0 is a note kept before its writer was; an id not looked up names its number.
  const unknown = log.actorId === 0n;
  const name = unknown
    ? t("restock.notes.writerUnknown")
    : actor
      ? undefined
      : t("orders.timeline.userRef", { id: log.actorId.toString() });

  return (
    <Timeline.Item data-testid="order-note">
      <Timeline.Connector {...CENTRED}>
        <StepLines first={first} last={last} />
        <Timeline.Indicator color="fg.muted">
          <Icon as={MessageSquareText} boxSize="4" />
        </Timeline.Indicator>
      </Timeline.Connector>
      <Timeline.Content flex="1" minW="0">
        <Stack gap="1.5" minW="0">
          <TimelineHead
            at={log.createdAtUnix}
            user={unknown ? undefined : actor}
            name={name}
            isOverride={log.isOverride}
            wide={wide}
            testId={testId}
          />
          <Stack gap="2" bg="bg.muted" rounded="l2" px="3" py="2" minW="0">
            <Text fontSize="sm" whiteSpace="pre-wrap" wordBreak="break-word" data-testid="order-note-text">
              {log.note}
            </Text>
            <Box alignSelf="flex-start">
              <OrderSideBadge from={log.from} />
            </Box>
          </Stack>
        </Stack>
      </Timeline.Content>
    </Timeline.Item>
  );
}

function NoteAdd({
  teamId,
  orderId,
  phone,
  placeholder,
}: {
  teamId: bigint;
  orderId: bigint;
  phone: boolean;
  placeholder: string;
}) {
  const { t } = useTranslation();
  const add = useCreateOrderNote();
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const blank = draft.trim() === "";

  const close = () => {
    setOpen(false);
    setDraft("");
  };

  async function submit() {
    if (blank || add.isPending) return;
    try {
      await add.mutateAsync({ teamId, orderId, note: draft.trim() });
      toaster.create({ type: "success", title: t("restock.notes.added") });
      close();
    } catch (err) {
      // Refused: the server's words, and what was typed stays where it was.
      toaster.create({ type: "error", title: t("orderDetail.notes.failed"), description: rpcError(err) });
    }
  }

  const field = (
    <Field.Root>
      <Textarea
        ref={input}
        value={draft}
        maxLength={NOTE_MAX}
        rows={phone ? 5 : 3}
        autoresize
        placeholder={placeholder}
        aria-label={t("orderDetail.notes.label")}
        data-testid="notes-input"
        onChange={(e) => setDraft(e.target.value)}
      />
      <CharCount value={draft} max={NOTE_MAX} testId="notes-count" />
    </Field.Root>
  );

  if (!phone) {
    return (
      <Stack gap="2" data-testid="notes-composer">
        {field}
        <Flex justify="flex-end">
          <Button colorPalette="brand" disabled={blank} loading={add.isPending} data-testid="notes-add" onClick={() => void submit()}>
            <Icon as={Plus} boxSize="4" />
            {t("orderDetail.notes.add")}
          </Button>
        </Flex>
      </Stack>
    );
  }

  return (
    <>
      <PhoneFoot testId="notes-foot">
        <Button colorPalette="brand" size="md" w="full" data-testid="notes-add-open" onClick={() => setOpen(true)}>
          <Icon as={Plus} boxSize="4" />
          {t("orderDetail.notes.add")}
        </Button>
      </PhoneFoot>

      {/* A tap outside does not throw a typed note away — Batal or × do. */}
      <Drawer.Root
        open={open}
        onOpenChange={(e) => !e.open && close()}
        placement="bottom"
        closeOnInteractOutside={false}
        initialFocusEl={() => input.current}
      >
        <Portal>
          <Drawer.Backdrop />
          <Drawer.Positioner>
            <Drawer.Content roundedTop="l3" data-testid="notes-add-sheet">
              <Drawer.Header>
                <Drawer.Title>{t("orderDetail.notes.add")}</Drawer.Title>
              </Drawer.Header>
              <Drawer.CloseTrigger asChild>
                <CloseButton size="sm" />
              </Drawer.CloseTrigger>
              <Drawer.Body>{field}</Drawer.Body>
              <Drawer.Footer>
                <HStack gap="2" w="full">
                  <Button variant="outline" flex="1" onClick={close}>
                    {t("common.cancel")}
                  </Button>
                  <Button
                    colorPalette="brand"
                    flex="1"
                    disabled={blank}
                    loading={add.isPending}
                    data-testid="notes-add"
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
