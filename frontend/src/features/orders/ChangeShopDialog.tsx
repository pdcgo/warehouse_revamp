import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, CloseButton, Dialog, Icon, Portal } from "@chakra-ui/react";
import { Store } from "lucide-react";

import { useCanWrite } from "../team/TeamContext";
import { ChangeShopButtons, ChangeShopFields, useChangeShopEditor } from "./ChangeShopEditor";
import { useOrder } from "./queries";
import { mayFixOrderShop } from "./shopFix";

export const description =
  "Ubah Toko: the selling team moves an order filed under the wrong shop to another shop of the same team and marketplace that the person may write, in any status. Pick the shop, then confirm — the order's notes name both shops, and the reports count the move today.";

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

// FIX AN ORDER'S SHOP (an-orders-shop-is-fixed-and-counted-on-the-day) — opened from the shop on the seller's order page
// (SellerOrderDetail's Info card), beside the shop it changes. Not in the header's action bar: that bar is the order's
// MOVES (rowActions.ts), and a fix moves no status.
//
// ITS BODY IS UBAH TOKO'S ONE EDITOR (./ChangeShopEditor.tsx — an-orders-shop-is-fixed-from-the-list-row), which the
// Pesanan row's popover draws too: the picker offering only what the server takes, the two steps, the refusal, the toast.
//
// ⚠ MOUNT IT ONLY WHILE OPEN — the page does. Mounted, it reads the order and the team's shops.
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
  const order = useOrder({ teamId, orderId });
  const editor = useChangeShopEditor({
    open,
    teamId,
    orderId,
    currentShopId: order.data?.shopId,
    onSaved: () => onOpenChange(false),
  });

  return (
    <Dialog.Root open={open} onOpenChange={(e) => onOpenChange(e.open)} placement="center">
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid="change-shop-dialog">
            <form onSubmit={editor.submit}>
              <Dialog.Header>
                <Dialog.Title>{t("orders.changeShop.action")}</Dialog.Title>
              </Dialog.Header>

              <Dialog.Body>
                <ChangeShopFields editor={editor} />
              </Dialog.Body>

              <Dialog.Footer>
                <ChangeShopButtons
                  editor={editor}
                  cancel={
                    <Dialog.ActionTrigger asChild>
                      <Button variant="outline" disabled={editor.busy}>
                        {t("common.cancel")}
                      </Button>
                    </Dialog.ActionTrigger>
                  }
                />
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
