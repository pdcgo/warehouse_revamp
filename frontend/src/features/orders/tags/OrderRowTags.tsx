import type { ReactNode } from "react";
import { Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { RowTagsPopup } from "../../../components/chrome/RowTagsPopup";
import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { OrderIdentityCard } from "../OrderIdentityCard";
import { OrderTagsBox } from "./OrderTagsBox";
import { tagsOfOrder } from "./orderTags";
import type { OrderSides } from "./tagQueries";
import { useOrderTags } from "./tagQueries";

// AN ORDER'S TAGS EDITED FROM A LIST'S ROW (backlog #233, ubah-tag-is-in-every-tagged-lists-row-menu). Pesanan and the
// warehouse's order list offer *Ubah Tag* in the row's ⋯ (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-
// click: tags are not crucial) to whoever may tag the order — the order pages' own gate (tagQueries `mayTagOrder`: the
// acting team is one of the order's two sides, every role but a monitor, every status; from the root team the order's
// selling team). It opens the shared row-tag shell (components/chrome/RowTagsPopup — the custom-shipment lists' own):
//
//   desktop row    ⋯ → Ubah Tag → a dialog as the menu's other edits open, *Tag · <the order's ref>*, ×, Selesai
//   phone          ⋯ → Ubah Tag → a bottom sheet
//
// Inside it THE ORDER PAGES' OWN TAG BOX (OrderTagsBox, `compact`: no hint line, no *Kelola tag pesanan* — the admins'
// rename and delete stay on the order's page): add from the orders' list, *Buat tag*, × on a tag; Root and the
// Administrator also *Buat tag sistem* and × on a system tag. One write path (tagQueries `useOrderTags`): the answer is set
// into every cached list page holding the order, its page and its pick page, so the row's chips change in place; then
// the domain re-reads — a Tag-filtered list drops a row that no longer carries a picked tag, and its popup goes with it.

/** A list row's order — its two sides, its id, its own tags as the list read them (`Order.tags`), and what its identity card says. */
export interface RowOrder extends OrderSides, Pick<Order, "receiptCode" | "shipmentChannelId" | "status"> {
  id: bigint;
  tags: Order["tags"];
}

export function OrderRowTagsPopup({
  order,
  rowRef,
  status,
  phone,
  open,
  onOpenChange,
  returnFocus,
}: {
  order: RowOrder;
  /** The identity card's badge, where the list names the statuses its own way (the warehouse's). */
  status?: ReactNode;
  /** The row's name as its menu's title says it — the marketplace's reference, or `#<id>`. */
  rowRef: string;
  phone: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Where a desktop dialog leaves the focus once closed — default the ⋯ of the row it is mounted in (the shell's). */
  returnFocus?: () => HTMLElement | null;
}) {
  const { t } = useTranslation();

  return (
    <RowTagsPopup
      open={open}
      onOpenChange={onOpenChange}
      title={t("orders.tags.rowTitle", { ref: rowRef })}
      phone={phone}
      testIds={{
        popup: `order-list-tag-popup-${order.id}`,
        close: `order-list-tag-close-${order.id}`,
        done: `order-list-tag-done-${order.id}`,
      }}
      returnFocus={returnFocus}
    >
      <Stack gap="section">
        <OrderIdentityCard order={order} status={status} testId={`order-list-tag-order-${order.id}`} />
        <RowTagsBox order={order} />
      </Stack>
    </RowTagsPopup>
  );
}

/** The order pages' box, on this row's order — read and written through the one tags API. */
function RowTagsBox({ order }: { order: RowOrder }) {
  const api = useOrderTags(order);

  return <OrderTagsBox orderId={order.id} tags={tagsOfOrder(order)} api={api} compact />;
}
