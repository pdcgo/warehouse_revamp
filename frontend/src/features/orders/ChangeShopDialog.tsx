import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, CloseButton, Dialog, Drawer, HStack, Icon, Portal, Spinner, Stack } from "@chakra-ui/react";
import { Store } from "lucide-react";

import { useIsMobile } from "../../layouts/shell";
import { useCanWrite } from "../team/TeamContext";
import { ChangeShopFields, CurrentShop, useChangeShopEditor } from "./ChangeShopEditor";
import { OrderIdentityCard } from "./OrderIdentityCard";
import { useOrder } from "./queries";
import { mayFixOrderShop } from "./shopFix";

export const description =
  "Ubah Toko: the selling team moves an order filed under the wrong shop to another shop of the same team and marketplace that the person may write, in any status. Pick the shop, then confirm — the order's notes name both shops, and the reports count the move today. The order's identity card heads it with the shop it is in now; a modal on a desktop, a drawer from the bottom on a phone.";

// WHERE THE SHOP MAY BE FIXED — in every status, a cancelled order included (`mayFixOrderShop`, ./shopFix.ts: the one
// gate, which the Pesanan row's fix asks too).

/**
 * UBAH TOKO beside the order's shop: the button, and the dialog while it is open. Offered to the order's SELLING team
 * reading it (every selling role may — `selling:all`; the warehouse has its own page and never sees it) — and to Root
 * and the Administrator from the root team, who act as it (`actingTeamFor`,
 * root-manages-every-teams-orders-from-the-root-team) — while it may
 * write (useCanWrite — never while the admin team monitors), in every status. Which shops it may
 * pick is the dialog's picker's: the same marketplace, the ones the person may write.
 */
export function ChangeShopAction({
  teamId,
  order,
}: {
  /** The team the fix is sent as — the reader's; from the root team, the order's own (`actingTeamFor`). */
  teamId: bigint | undefined;
  order: { id: bigint; teamId: bigint };
}) {
  const { t } = useTranslation();
  const writable = useCanWrite();
  const [open, setOpen] = useState(false);

  if (!mayFixOrderShop({ writable, teamId, order }) || teamId === undefined) return null;

  return (
    <>
      <Button size="2xs" variant="outline" data-testid="order-change-shop" onClick={() => setOpen(true)}>
        <Icon as={Store} boxSize="3" />
        {t("orders.changeShop.action")}
      </Button>
      {open && <ChangeShopDialog open onOpenChange={setOpen} teamId={teamId} orderId={order.id} />}
    </>
  );
}

// FIX AN ORDER'S SHOP (an-orders-shop-is-fixed-and-counted-on-the-day) — ONE dialog, opened from the shop on the seller's
// order page (SellerOrderDetail's Info card) and from a row's *Ubah Toko* on the order list
// (an-orders-shop-is-fixed-from-the-list-row). Not in the order page's action bar: that bar is the order's MOVES
// (rowActions.ts), and a fix moves no status.
//
//   Ubah Toko                                        ×
//   ┌ [🛒] AJ0954… ⧉                  [Selesai dikemas] ┐   the order's identity card, the shop it is in now under it
//   │      [JNE]                                       │
//   │ ──────────────────────────────────────────────── │
//   │ Toko sekarang                                    │
//   │ [S] Melati Official                              │
//   └──────────────────────────────────────────────────┘
//   Toko baru *
//   [Pilih toko                                     ⌄]
//   Hanya toko Shopee tim ini yang boleh Anda kelola.
//                                    [Batal] [Lanjut]     → the confirm sentence, [Kembali] [Ubah Toko]
//
// A modal on a desktop, a drawer from the bottom on a phone. What it edits is ./ChangeShopEditor.tsx.
//
// ⚠ MOUNT IT ONLY WHILE OPEN — both callers do. Mounted, it reads the order and the team's shops. And BESIDE a list's row,
// never inside it: a click in it must not reach the row, which opens the order.
export function ChangeShopDialog({
  open,
  onOpenChange,
  teamId,
  orderId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The selling team — the order's own. */
  teamId: bigint;
  orderId: bigint;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const closeButton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const order = useOrder({ teamId, orderId });
  const editor = useChangeShopEditor({
    open,
    teamId,
    orderId,
    currentShopId: order.data?.shopId,
    onSaved: () => onOpenChange(false),
  });
  const { confirming, busy, changed } = editor;

  const title = t("orders.changeShop.action");
  const body =
    !order.data || !editor.currentShop ? (
      <Spinner size="sm" />
    ) : (
      <Stack gap="field">
        {/* WHICH ORDER it is about, first (an-act-names-its-record-and-its-status-move), and the shop it is in now. */}
        <OrderIdentityCard order={order.data} foot={<CurrentShop editor={editor} />} testId="change-shop-order" />
        <ChangeShopFields editor={editor} />
      </Stack>
    );

  // On a phone the two buttons share the drawer's width; in a dialog they sit at its right.
  const half = phone ? "1" : undefined;
  const cancel = (
    <Button variant="outline" flex={half} disabled={busy} data-testid="change-shop-cancel">
      {t("common.cancel")}
    </Button>
  );
  const back = (
    <Button variant="outline" flex={half} disabled={busy} data-testid="change-shop-back" onClick={() => editor.setConfirming(false)}>
      {t("orders.changeShop.back")}
    </Button>
  );
  const next = (
    <Button
      type="submit"
      colorPalette="brand"
      flex={half}
      loading={busy}
      disabled={!changed}
      data-testid={confirming ? "change-shop-save" : "change-shop-next"}
    >
      {confirming ? title : t("orders.changeShop.next")}
    </Button>
  );

  // ON A PHONE, A DRAWER FROM THE BOTTOM — its focus starts on the ×, so the keyboard does not rise over it.
  if (phone) {
    return (
      <Drawer.Root open={open} onOpenChange={(e) => onOpenChange(e.open)} placement="bottom" initialFocusEl={() => closeButton.current}>
        <Portal>
          <Drawer.Backdrop />
          <Drawer.Positioner>
            <Drawer.Content roundedTop="l3" maxH="90dvh" data-testid="change-shop-dialog" asChild>
              <form onSubmit={editor.submit}>
                <Drawer.Header>
                  <Drawer.Title>{title}</Drawer.Title>
                </Drawer.Header>
                <Drawer.Body>{body}</Drawer.Body>
                <Drawer.Footer>
                  <HStack gap="2" w="full">
                    {confirming ? back : <Drawer.ActionTrigger asChild>{cancel}</Drawer.ActionTrigger>}
                    {next}
                  </HStack>
                </Drawer.Footer>
                <Drawer.CloseTrigger asChild>
                  <CloseButton ref={closeButton} size="sm" />
                </Drawer.CloseTrigger>
              </form>
            </Drawer.Content>
          </Drawer.Positioner>
        </Portal>
      </Drawer.Root>
    );
  }

  // A MODAL — its focus starts on the panel: the order is still being read, and the first control there is Batal.
  return (
    <Dialog.Root open={open} onOpenChange={(e) => onOpenChange(e.open)} placement="center" initialFocusEl={() => panel.current}>
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content ref={panel} data-testid="change-shop-dialog">
            <form onSubmit={editor.submit}>
              <Dialog.Header>
                <Dialog.Title>{title}</Dialog.Title>
              </Dialog.Header>
              <Dialog.Body>{body}</Dialog.Body>
              <Dialog.Footer>
                {confirming ? back : <Dialog.ActionTrigger asChild>{cancel}</Dialog.ActionTrigger>}
                {next}
              </Dialog.Footer>
              <Dialog.CloseTrigger asChild>
                <CloseButton size="sm" />
              </Dialog.CloseTrigger>
            </form>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
