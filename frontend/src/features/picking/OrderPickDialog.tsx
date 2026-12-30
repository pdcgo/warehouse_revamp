import { useTranslation } from "react-i18next";
import { CloseButton, Portal } from "@chakra-ui/react";

import { useSheetFrame } from "../../components/chrome/sheetFrame";
import { OrderPick } from "./OrderPick";

// AMBIL PESANAN AS A DIALOG — the pick page's very body (OrderPick) over the screen it was asked from: the warehouse's
// order list, an order's page. Closed while `ids` is null. Nearly the whole screen on a desktop, a drawer over
// all of it on a phone; only its body scrolls. A click outside does not close it — the count of what was scanned lives in it.
// The page itself stays (`/warehouse-orders/pick?ids=…`, `/warehouse-orders/:id`).
export function OrderPickDialog({
  ids,
  onClose,
  onOpen,
}: {
  ids: bigint[] | null;
  onClose: () => void;
  /** An order of the list is opened — the dialog closes first. */
  onOpen: (id: bigint) => void;
}) {
  const { t } = useTranslation();
  const { Frame, sheet, content } = useSheetFrame({ full: true });

  return (
    <Frame.Root
      open={ids !== null}
      onOpenChange={(e) => {
        if (!e.open) onClose();
      }}
      placement={sheet ? "bottom" : "center"}
      size={sheet ? undefined : "cover"}
      scrollBehavior={sheet ? undefined : "inside"}
      closeOnInteractOutside={false}
      lazyMount
      unmountOnExit
    >
      <Portal>
        <Frame.Backdrop />
        {/* Nearly the screen's height, as the scan dialogs — `cover` alone leaves 5rem over and under it, `inside` 7.5rem more. */}
        <Frame.Positioner {...(sheet ? undefined : { py: "0" })}>
          <Frame.Content data-testid="order-pick-dialog" {...(sheet ? content : { h: "96dvh", maxH: "96dvh" })}>
            <Frame.Header>
              <Frame.Title>{t("bulkPick.title")}</Frame.Title>
            </Frame.Header>
            <Frame.Body>
              {ids !== null && (
                // Keyed by its orders: another set of orders never inherits a count.
                <OrderPick
                  key={ids.join(",")}
                  modal
                  ids={ids}
                  onBack={onClose}
                  onOpen={(id) => {
                    onClose();
                    onOpen(id);
                  }}
                />
              )}
            </Frame.Body>
            <Frame.CloseTrigger asChild>
              <CloseButton size="sm" data-testid="order-pick-dialog-close" />
            </Frame.CloseTrigger>
          </Frame.Content>
        </Frame.Positioner>
      </Portal>
    </Frame.Root>
  );
}
