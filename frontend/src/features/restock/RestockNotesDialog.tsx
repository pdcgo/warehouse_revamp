import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, CloseButton, Dialog, Portal, Stack, Text } from "@chakra-ui/react";

import { useRestockRequest } from "./queries";
import { RestockNoteTimeline } from "./RestockNoteTimeline";

// THE NOTES, FROM THE LIST (owner: *"di listnya aku ingin ada modal menampilkan catatannya atau dialog bukan modal di aksi,
// bisa edit juga"*, the-list-opens-the-notes-in-a-dialog) — the row's ⋯ › Catatan opens the restock's notes as ONE
// timeline, the last added on top, with the box to add one over it (a-restocks-notes-are-a-timeline-added-to-never-edited):
//
//   ┌ Catatan Restok ─────────────────────────── × ┐
//   │ INV/2026/10/1001                              │
//   │ ┌───────────────────────────────────────────┐ │
//   │ │ Contoh: Kardus penyok di sudut, isi aman  │ │   ← RestockNoteTimeline — the same as the restock pages'
//   │ └───────────────────────────────────────────┘ │
//   │                                        0/1000 │
//   │                             [+ Tambah Catatan] │
//   │ ● [Gudang]  Budi Santoso · 30 Nov 09:12       │
//   │ │ Kardus penyok di sudut                      │
//   │ ● [Penjual] Ani Rahayu · 29 Nov 13:05         │
//   │   Untuk promo 10.10                           │
//   │                                       [Tutup] │
//   └───────────────────────────────────────────────┘
//
// The reference comes from the STORED restock by id (not the list's row), as before; the notes are their own read, asked
// side by side with it once the popup is open. It adds where it is on a phone too — the popup is already its own surface.
export function RestockNotesDialog({
  open,
  onOpenChange,
  teamId,
  requestId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  teamId: bigint;
  requestId: bigint;
}) {
  const { t } = useTranslation();
  const query = useRestockRequest({ teamId: open ? teamId : undefined, requestId });
  const request = query.data ?? null;
  const [typed, setTyped] = useState(false);

  return (
    // While a note is being typed, a click outside does not throw it away — × or Tutup do.
    <Dialog.Root open={open} onOpenChange={(e) => onOpenChange(e.open)} closeOnInteractOutside={!typed} size="md">
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid="restock-notes-dialog">
            <Dialog.Header>
              <Stack gap="0.5" minW="0">
                <Dialog.Title>{t("restock.notes.title")}</Dialog.Title>
                {/* Which restock — by the reference people quote, as its page is titled (the-title-is-the-reference-alone). */}
                {request && (
                  <Text fontSize="sm" color="fg.muted" truncate data-testid="restock-notes-reference">
                    {request.invoiceRefId || request.receipt || t("restock.detail.requestTitle", { id: request.id.toString() })}
                  </Text>
                )}
              </Stack>
            </Dialog.Header>
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>

            <Dialog.Body>
              {open && <RestockNoteTimeline teamId={teamId} requestId={requestId} inPlace onDraftChange={setTyped} />}
            </Dialog.Body>

            {/* Tutup alone — the box's own Tambah Catatan sits with the box. */}
            <Dialog.Footer>
              <Dialog.ActionTrigger asChild>
                <Button variant="outline" data-testid="restock-notes-close">
                  {t("common.close")}
                </Button>
              </Dialog.ActionTrigger>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
