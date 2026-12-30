import { useTranslation } from "react-i18next";
import { CloseButton, Dialog, Portal } from "@chakra-ui/react";

import { useIsMobile } from "../../layouts/shell";
import { OrderPick, type PickGoal } from "./OrderPick";

// AMBIL PESANAN AS A DIALOG — the pick page's very body (OrderPick) over the screen it was asked from: the warehouse's
// order list, an order's page. Closed while `ids` is null. Nearly the whole screen on a desktop, all of it on a phone;
// only its body scrolls. A click outside does not close it — the count of what was scanned lives in it.
// The page itself stays (`/warehouse-orders/pick?ids=…`, `/warehouse-orders/:id`).
export function OrderPickDialog({
  ids,
  goal,
  onClose,
  onOpen,
}: {
  ids: bigint[] | null;
  /** What it was opened for — *Ambil* (the default) or *Ambil & Kemas*. */
  goal?: PickGoal;
  onClose: () => void;
  /** An order of the list is opened — the dialog closes first. */
  onOpen: (id: bigint) => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  return (
    <Dialog.Root
      open={ids !== null}
      onOpenChange={(e) => {
        if (!e.open) onClose();
      }}
      size={isMobile ? "full" : "cover"}
      scrollBehavior="inside"
      closeOnInteractOutside={false}
      lazyMount
      unmountOnExit
    >
      <Portal>
        <Dialog.Backdrop />
        {/* Nearly the screen's height, as the scan dialogs — `cover` alone leaves 5rem over and under it, `inside` 7.5rem more. */}
        <Dialog.Positioner {...(isMobile ? undefined : { py: "0" })}>
          <Dialog.Content data-testid="order-pick-dialog" {...(isMobile ? undefined : { h: "96dvh", maxH: "96dvh" })}>
            <Dialog.Header>
              <Dialog.Title>{t("bulkPick.title")}</Dialog.Title>
            </Dialog.Header>
            <Dialog.Body>
              {ids !== null && (
                // Keyed by its orders: another set of orders never inherits a count.
                <OrderPick
                  key={ids.join(",")}
                  modal
                  ids={ids}
                  goal={goal}
                  onBack={onClose}
                  onOpen={(id) => {
                    onClose();
                    onOpen(id);
                  }}
                />
              )}
            </Dialog.Body>
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" data-testid="order-pick-dialog-close" />
            </Dialog.CloseTrigger>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
