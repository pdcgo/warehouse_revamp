import { useRef } from "react";
import type { MouseEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Box, Button, CloseButton, Drawer, Flex, Popover, Portal, Stack, Text, chakra } from "@chakra-ui/react";

import { rowDotsOf } from "../../../components/chrome/RowTagsPopup";
import { ChangeShopButtons, ChangeShopFields, useChangeShopEditor } from "../../../features/orders/ChangeShopEditor";
import type { ChangeShopEditor } from "../../../features/orders/ChangeShopEditor";

// AN ORDER'S SHOP IS FIXED FROM THE PESANAN ROW (backlog #204, an-orders-shop-is-fixed-from-the-list-row) — since #208 from
// the row's MENU: *Ubah Toko* is an item of the row's ⋯ menu (a phone's ⋯ sheet), a correction rather than a
// daily step (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click: no ✎ in a cell). The item is offered
// wherever the order page would offer *Ubah Toko* — the same gate, asked of the same function by the page for each row
// (`mayFixOrderShop`: the order's own selling team, a writer — never a monitor — in every status since #211). The root
// team's list shows Tim, not Toko — no item there: Root fixes from the order page.
//
//   desktop   the item opens a popover under the row's Toko cell (the cell is its anchor; #202's row tag edit's shape)
//   phone     the item opens a bottom sheet, as #202's row tag edit (features/customShipment/tags/CustomShipmentRowTags) —
//             a 390 px screen gets the editor at full width
//
// Either holds UBAH TOKO'S ONE EDITOR (features/orders/ChangeShopEditor — the order page's dialog draws it too): the shop
// now, the new shop (the order's marketplace, the writable shops, closed after open), *Lanjut*, the confirm sentence,
// *Ubah Toko*. One write path, `useUpdateOrderShop`: the toast, the popover closes, and its invalidation of the orders
// re-reads the list — the row reads the new shop in place (a list filtered by the old shop drops it at that re-read). A
// refusal stays in the popover, its message on the pick step.
//
// ⚠ NOTHING IS READ UNTIL THE ITEM IS PICKED — the editor mounts with the popover (`lazyMount` + `unmountOnExit`), so a page
// of rows asks nothing more than before, and every opening starts at an empty pick (Batal / × / Esc / a click outside drop
// it).
//
// ⚠ A CLICK ANYWHERE IN THE POPOVER / SHEET — portalled, but inside the row in React's tree — never reaches the row, which
// opens the order: the positioner / the wrapper stops it, as RowStatusPopup's does.

/** A list row's order — what the editor needs of it: the shop it is in now, and the reference the person reads. */
export interface ShopFixRow {
  id: bigint;
  shopId: bigint;
  orderExternalRefId: string;
}

const stop = (e: MouseEvent) => e.stopPropagation();

/** The marketplace's reference — what the person reads on the row — or our own `#id` when the order has none. */
function refOf(order: ShopFixRow) {
  return order.orderExternalRefId || `#${order.id}`;
}

/** The whole Toko cell's box — the popover stands under the cell, not under the shop's name. */
const cellRect = (anchor: unknown) => (anchor instanceof HTMLElement ? (anchor.closest("td") ?? anchor).getBoundingClientRect() : null);

/**
 * The Toko cell's content as the shop fix's anchor, and the editor the row menu's *Ubah Toko* opens — drawn only where
 * `mayFixOrderShop` passes, which the page asks per row (SellerOrders), so a row without it keeps exactly today's cell.
 */
export function OrderRowShopFix({
  order,
  teamId,
  phone,
  editing,
  onEditingChange,
  children,
}: {
  order: ShopFixRow;
  /** The team the fix is sent as — the order's own selling team (`actingTeamFor`, checked by `mayFixOrderShop`). */
  teamId: bigint;
  /** The phone shell: the editor opens as a bottom sheet. */
  phone: boolean;
  /** Open — set by the row menu's *Ubah Toko*. */
  editing: boolean;
  onEditingChange: (open: boolean) => void;
  /** The cell's content (OwnerCell). */
  children: ReactNode;
}) {
  if (phone) {
    return (
      <>
        {children}
        <ShopFixSheet order={order} teamId={teamId} open={editing} onOpenChange={onEditingChange} />
      </>
    );
  }

  return (
    <ShopFixPopover order={order} teamId={teamId} open={editing} onOpenChange={onEditingChange}>
      {children}
    </ShopFixPopover>
  );
}

/** The editor on this row's order — sent as `teamId`, from the shop the row reads. */
function useRowEditor(order: ShopFixRow, teamId: bigint, close: () => void) {
  return useChangeShopEditor({ open: true, teamId, orderId: order.id, currentShopId: order.shopId, onSaved: close });
}

function Title({ order }: { order: ShopFixRow }) {
  const { t } = useTranslation();

  return (
    <Stack gap="0" flex="1" minW="0">
      <Text fontSize="sm" fontWeight="bold" truncate>
        {t("orders.changeShop.action")}
      </Text>
      <Text fontSize="xs" color="fg.muted" truncate data-testid={`order-row-change-shop-ref-${order.id}`}>
        {t("orders.changeShop.rowOrder", { ref: refOf(order) })}
      </Text>
    </Stack>
  );
}

function CancelButton({
  order,
  editor,
  close,
  size,
}: {
  order: ShopFixRow;
  editor: ChangeShopEditor;
  close: () => void;
  /** The popover's smaller buttons; the theme's default in a sheet. */
  size?: "xs";
}) {
  const { t } = useTranslation();

  return (
    <Button size={size} variant="outline" disabled={editor.busy} data-testid={`order-row-change-shop-cancel-${order.id}`} onClick={close}>
      {t("common.cancel")}
    </Button>
  );
}

/** A DESKTOP ROW: a popover under the row's Toko cell. */
function ShopFixPopover({
  order,
  teamId,
  open,
  onOpenChange,
  children,
}: {
  order: ShopFixRow;
  teamId: bigint;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  // The Toko cell's content — its row's ⋯ takes the focus back once the popover closes (the popover has no trigger, #246).
  const anchor = useRef<HTMLDivElement>(null);

  return (
    <Popover.Root
      open={open}
      onOpenChange={(e) => onOpenChange(e.open)}
      positioning={{ placement: "bottom-start", getAnchorRect: cellRect }}
      finalFocusEl={() => rowDotsOf(anchor.current)}
      lazyMount
      unmountOnExit
    >
      <Popover.Anchor asChild>
        <Box ref={anchor} minW="0" data-testid={`order-shop-fix-anchor-${order.id}`}>
          {children}
        </Box>
      </Popover.Anchor>
      <Portal>
        <Popover.Positioner onClick={stop}>
          <Popover.Content w="80" maxW="calc(100vw - 2rem)" data-testid={`order-row-change-shop-popover-${order.id}`}>
            <Popover.Arrow />
            <Popover.Body p="3">
              <PopoverEditor order={order} teamId={teamId} close={() => onOpenChange(false)} />
            </Popover.Body>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}

function PopoverEditor({ order, teamId, close }: { order: ShopFixRow; teamId: bigint; close: () => void }) {
  const editor = useRowEditor(order, teamId, close);

  return (
    <form onSubmit={editor.submit}>
      <Stack gap="3">
        <Flex align="start" gap="2">
          <Title order={order} />
          <Popover.CloseTrigger asChild>
            <CloseButton size="2xs" data-testid={`order-row-change-shop-close-${order.id}`} />
          </Popover.CloseTrigger>
        </Flex>

        <ChangeShopFields editor={editor} compact />

        <Flex gap="2" justify="flex-end">
          <ChangeShopButtons editor={editor} size="xs" cancel={<CancelButton order={order} editor={editor} close={close} size="xs" />} />
        </Flex>
      </Stack>
    </form>
  );
}

/**
 * A PHONE: a bottom sheet, as #202's row tag edit — the editor at full width, its buttons in the foot.
 *
 * ⚠ ITS FOCUS STARTS ON ITS × (#385), as the row's ⋯ sheet's does — never on the first field it holds, the shop picker:
 * the picker draws its field afresh once its shops land (ShopSelect's `key`), so a focus started there was thrown away
 * with it and fell to the page — or to the row's ⋯ behind the open sheet, where the ⋯ sheet's closing trap hands it a
 * beat later. (On a phone a field taking the focus could also raise the keyboard over the sheet.) Closing it (×, Batal,
 * Esc, the backdrop) gives the focus back to the row's ⋯: the ⋯ sheet hands it there as an item is picked (#245), and
 * this sheet's trap records it as where it was opened from.
 */
function ShopFixSheet({
  order,
  teamId,
  open,
  onOpenChange,
}: {
  order: ShopFixRow;
  teamId: bigint;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);

  // `display: contents` — no box of its own in the cell, yet a tap in the portalled sheet stops here.
  return (
    <chakra.span display="contents" onClick={stop}>
      <Drawer.Root
        open={open}
        onOpenChange={(e) => onOpenChange(e.open)}
        placement="bottom"
        initialFocusEl={() => closeButton.current}
        lazyMount
        unmountOnExit
      >
        <Portal>
          <Drawer.Backdrop />
          <Drawer.Positioner>
            <Drawer.Content roundedTop="l3" data-testid={`order-row-change-shop-popover-${order.id}`}>
              <SheetEditor order={order} teamId={teamId} close={() => onOpenChange(false)} />
              <Drawer.CloseTrigger asChild>
                <CloseButton ref={closeButton} size="sm" data-testid={`order-row-change-shop-close-${order.id}`} />
              </Drawer.CloseTrigger>
            </Drawer.Content>
          </Drawer.Positioner>
        </Portal>
      </Drawer.Root>
    </chakra.span>
  );
}

function SheetEditor({ order, teamId, close }: { order: ShopFixRow; teamId: bigint; close: () => void }) {
  const editor = useRowEditor(order, teamId, close);

  return (
    <form onSubmit={editor.submit}>
      <Drawer.Header>
        <Title order={order} />
      </Drawer.Header>
      <Drawer.Body>
        <ChangeShopFields editor={editor} compact />
      </Drawer.Body>
      <Drawer.Footer>
        <ChangeShopButtons editor={editor} cancel={<CancelButton order={order} editor={editor} close={close} />} />
      </Drawer.Footer>
    </form>
  );
}
