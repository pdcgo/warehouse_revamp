import { useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Store, Tag } from "lucide-react";

import { RowMenu, RowMenuDots, RowMenuSheet } from "../../../components/chrome/RowMenu";
import type { RowMenuItem } from "../../../components/chrome/RowMenu";
import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { useOrderActions } from "../../../features/orders/useOrderActions";
import type { OrderStageId } from "../../../features/orders/stages";
import { OrderRowTagsPopup } from "../../../features/orders/tags/OrderRowTags";
import { useMayTagOrder } from "../../../features/orders/tags/tagQueries";
import { ChangeShopDialog } from "../../../features/orders/ChangeShopDialog";

// THE PESANAN ROW'S ACTIONS ON THE OWNER'S ROW RULE (backlog #208, a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-
// right-click) — the owner's per-status table (`rowActions.ts`) in a menu, and no button beside it on any status:
//
//   │ TK-88120411 Dikirim │ … │ Rp 96.000 │ ⋯ │
//                                           ▼
//                     ┌ Pesanan TK-88120411 ┐
//                     │ 🏪 Ubah Toko         │   corrections first (#204's shop fix: a modal, a phone's drawer),
//                     │ ✓ Selesaikan Order   │   then the moves
//                     │ ──────────────────── │
//                     │ ↩ Retur Barang       │   the destructive ones last, red, after a rule
//                     └──────────────────────┘
//
// The ⋯ (`order-actions-<id>`, today's id) opens the menu under it — the only way in on a desktop: a right-click on the
// row opens nothing of ours (owner, 2026-12-01: *"three dot in right is better than right click"*, then "B"). A PHONE'S CARD draws
// no ⋯: HOLDING it opens the same items as a bottom sheet (`onHold`, a-phone-card-with-acts-is-held-
// for-them). *Lihat Detail* left the menu — the row's click opens the order. A status with nothing to offer draws no ⋯ and
// opens nothing.
//
// ⚠ IT ONLY DRAWS. Which actions an order offers is `rowActions.ts`; what pressing one does is `useOrderActions`, shared
// with the detail page's button bar — its button and the menu item here run the same act.
//
// ⚠ BESIDE THE ROW, NEVER INSIDE IT: the confirm, Edit Resi and Ubah Toko dialogs are mounted after the row, so a click in
// one never reaches the row's own click (which opens the order).
//
// *UBAH TAG* (#233, ubah-tag-is-in-every-tagged-lists-row-menu): offered after *Ubah Toko* — before the moves — on a row
// whose order the list passes with its tags (`order.tags`, SellerOrders' every row, every stage tab) to whoever may tag
// it (`useMayTagOrder`, the order pages' gate). It opens the shared row-tag shell with OrderTagsBox (OrderRowTagsPopup),
// mounted in the ⋯'s cell (`dots`), which stops its own clicks and gives the focus back to the ⋯ — and leaves with the
// row when a Tag filter drops it. On a phone it is mounted beside the card. The row's Tag cell opens it too (`onTags`,
// a-tag-cell-offers-a-plus-and-opens-its-editor).

export interface OrderRowParts {
  /** The ⋯ opening the row menu under it; nothing when the row offers nothing, or on a phone. */
  dots: ReactNode;
  /** A phone's card held — opens its acts as a bottom sheet. Undefined when it offers none, or on a desktop. */
  onHold?: () => void;
  /** Opens *Ubah Tag* — undefined when the reader may not tag. */
  onTags?: () => void;
}

export function OrderRowMenu({
  teamId,
  order,
  stage,
  warehouseId,
  shopFixable,
  phone,
  children,
}: {
  /** The team the actions are sent as — the list's own; from the root team, the row's selling team (`actingTeamFor`). */
  teamId: bigint | undefined;
  /** The row's order — its id, the reference the person reads, its own selling team (a shop fix's) and, where the list
   *  passes them, its tags with what Ubah Tag's identity card says (*Ubah Tag* is offered only then). */
  order: Pick<Order, "id" | "orderExternalRefId" | "teamId"> & ({ tags?: undefined } | Pick<Order, "tags" | "receiptCode" | "shipmentChannelId" | "status">);
  /** Which status the order is in — the key to the action table. */
  stage: OrderStageId | undefined;
  /** The warehouse fulfilling it. Equal to `teamId` when a crew is reading its own queue. */
  warehouseId: bigint;
  /** *Ubah Toko* is offered — the page asks `mayFixOrderShop` per row, on the selling team's Toko cell only. */
  shopFixable: boolean;
  /** The phone shell: the acts are a bottom sheet the held card opens, instead of the ⋯'s dropdown. */
  phone: boolean;
  /** The row, drawn from its parts. */
  children: (parts: OrderRowParts) => ReactElement;
}) {
  const { t } = useTranslation();
  const [fixingShop, setFixingShop] = useState(false);
  const [tagging, setTagging] = useState(false);
  const [acting, setActing] = useState(false);
  const { actions, press, dialog } = useOrderActions({
    teamId,
    orderId: order.id,
    stage,
    warehouseId,
    orderRef: order.orderExternalRefId,
    order: order.tags !== undefined ? order : undefined,
  });
  const id = order.id;
  const rowRef = order.orderExternalRefId || `#${id}`;
  const title = t("orders.rowMenu.title", { ref: rowRef });
  const fixable = shopFixable && teamId !== undefined;
  // The row's order with its tags — `undefined` when the list passed none, so no *Ubah Tag*.
  const tagged =
    order.tags !== undefined
      ? {
          id,
          teamId: order.teamId,
          warehouseId,
          tags: order.tags,
          receiptCode: order.receiptCode,
          shipmentChannelId: order.shipmentChannelId,
          status: order.status,
        }
      : undefined;
  const taggable = useMayTagOrder(tagged);

  const items: RowMenuItem[] = [
    ...(fixable
      ? [{ id: "changeShop", label: t("orders.changeShop.action"), icon: Store, testId: `order-changeShop-${id}`, onSelect: () => setFixingShop(true) }]
      : []),
    ...(taggable
      ? [{ id: "editTags", label: t("orders.tags.editItem"), icon: Tag, testId: `order-editTags-${id}`, onSelect: () => setTagging(true) }]
      : []),
    ...actions.map((action) => ({
      id: action.id,
      label: t(`orders.rowAction.${action.id}`),
      icon: action.icon,
      danger: action.destructive,
      testId: `order-${action.id}-${id}`,
      onSelect: () => press(action),
    })),
  ];

  const tagPopup = taggable && tagged && (
    <OrderRowTagsPopup order={tagged} rowRef={rowRef} phone={phone} open={tagging} onOpenChange={setTagging} />
  );

  const parts: OrderRowParts = {
    dots: phone ? null : (
      <>
        <RowMenuDots label={t("orders.actions")} testId={`order-actions-${id}`} />
        {tagPopup}
      </>
    ),
    onHold: phone && items.length > 0 ? () => setActing(true) : undefined,
    onTags: taggable ? () => setTagging(true) : undefined,
  };

  return (
    <>
      {phone ? (
        // Beside the card, never in it: a tap in the sheet or a dialog behind it must not open the order.
        <>
          {children(parts)}
          <RowMenuSheet title={title} items={items} open={acting} onOpenChange={setActing} menuTestId={`order-menu-${id}`} />
          {tagPopup}
        </>
      ) : (
        <RowMenu title={title} items={items} testId={`order-menu-${id}`}>
          {children(parts)}
        </RowMenu>
      )}
      {dialog}
      {/* Mounted only while open: it reads the order and the team's shops. */}
      {fixable && fixingShop && <ChangeShopDialog open onOpenChange={setFixingShop} teamId={order.teamId} orderId={id} />}
    </>
  );
}
