import { useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Store, Tag } from "lucide-react";

import { RowMenu, RowMenuButton, RowMenuDots } from "../../../components/chrome/RowMenu";
import type { RowMenuItem } from "../../../components/chrome/RowMenu";
import { RowStepButton } from "../../../components/chrome/RowStepButton";
import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { rowStepOf } from "../../../features/orders/rowActions";
import { useOrderActions } from "../../../features/orders/useOrderActions";
import type { OrderStageId } from "../../../features/orders/stages";
import { OrderRowTagsPopup } from "../../../features/orders/tags/OrderRowTags";
import { useMayTagOrder } from "../../../features/orders/tags/tagQueries";
import { OrderRowShopFix } from "./OrderRowShopFix";
import type { ShopFixRow } from "./OrderRowShopFix";

// THE PESANAN ROW'S ACTIONS ON THE OWNER'S ROW RULE (backlog #208, a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-
// right-click) — the owner's per-status table (`rowActions.ts`) drawn as ONE button and a menu:
//
//   │ TK-88120411 Sudah diserahkan │ … │ Rp 96.000 │ [🚚 Kirim] ⋯ │   the team's next step, a SHORT label, the full name
//                                                                     in its tooltip (*Jadikan Dikirim*) — `ROW_STEP`
//                                       the row's ⋯ ─▶ ┌ Pesanan TK-88120411 ┐
//                                              │ 🏪 Ubah Toko         │   corrections first (#204's shop fix: its popover
//                                              │ 🚚 Jadikan Dikirim   │   under the Toko cell), then the moves — the row's
//                                              │ ──────────────────── │   step again, by its full name
//                                              │ ↩ Retur Barang       │   the destructive ones last, red, after a rule
//                                              └──────────────────────┘
//
// The ⋯ (`order-actions-<id>`, today's id) opens the menu under it — the only way in on a desktop: a right-click on the
// row opens nothing of ours (owner, 2026-12-01: *"three dot in right is better than right click"*, then "B"). A phone reads the same
// table: its last cell holds the button and the ⋯, opening the same items as a bottom sheet. *Lihat Detail* left the
// menu — the row's click opens the order. A status with nothing to offer draws no ⋯ and opens no menu (the browser's own
// shows).
//
// ⚠ IT ONLY DRAWS. Which actions an order offers is `rowActions.ts`; what pressing one does is `useOrderActions`, shared
// with the detail page's button bar — the button and the menu item run the same act.
//
// ⚠ BESIDE THE ROW, NEVER INSIDE IT: the confirm and Edit Resi dialogs are mounted after the row, so a click in one never
// reaches the row's own click (which opens the order). The shop fix's popover is anchored IN the Toko cell, so it stops
// its own clicks (OrderRowShopFix).
//
// *UBAH TAG* (#233, ubah-tag-is-in-every-tagged-lists-row-menu): offered after *Ubah Toko* — before the moves — on a row
// whose order the list passes with its tags (`order.tags`, SellerOrders' every row, every stage tab) to whoever may tag
// it (`useMayTagOrder`, the order pages' gate). It opens the shared row-tag shell with OrderTagsBox (OrderRowTagsPopup),
// mounted in the ⋯'s cell (`dots`), which stops its own clicks and gives the focus back to the ⋯ — and leaves with the
// row when a Tag filter drops it.

export interface OrderRowParts {
  /** The row's one button (desktop and phone), or null. */
  step: ReactNode;
  /** The ⋯ — a desktop's opens the row menu under it, a phone's a bottom sheet; nothing when the row offers nothing. */
  dots: ReactNode;
  /** The Toko cell's content wrapped in the shop fix's anchor (or as it is, where no fix is offered). */
  shopCell: (cell: ReactNode) => ReactNode;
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
  /** The row's order — its id, its shop now, the reference the person reads, its own selling team (a shop fix's) and,
   *  where the list passes them, its tags with what Ubah Tag's identity card says (*Ubah Tag* is offered only then). */
  order: ShopFixRow & { teamId: bigint } & ({ tags?: undefined } | Pick<Order, "tags" | "receiptCode" | "shipmentChannelId" | "status">);
  /** Which status the order is in — the key to the action table. */
  stage: OrderStageId | undefined;
  /** The warehouse fulfilling it. Equal to `teamId` when a crew is reading its own queue. */
  warehouseId: bigint;
  /** *Ubah Toko* is offered — the page asks `mayFixOrderShop` per row, on the selling team's Toko cell only. */
  shopFixable: boolean;
  /** The phone shell: the ⋯ opens a bottom sheet instead of the desktop's dropdown. */
  phone: boolean;
  /** The row, drawn from its parts. */
  children: (parts: OrderRowParts) => ReactElement;
}) {
  const { t } = useTranslation();
  const [fixingShop, setFixingShop] = useState(false);
  const [tagging, setTagging] = useState(false);
  const { actions, press, dialog } = useOrderActions({
    teamId,
    orderId: order.id,
    stage,
    warehouseId,
    orderRef: order.orderExternalRefId,
  });
  const id = order.id;
  const rowRef = order.orderExternalRefId || `#${id}`;
  const title = t("orders.rowMenu.title", { ref: rowRef });
  const step = rowStepOf(stage, actions);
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

  const menuDots = phone ? (
    <RowMenuButton title={title} items={items} label={t("orders.actions")} testId={`order-actions-${id}`} menuTestId={`order-menu-${id}`} />
  ) : (
    <RowMenuDots label={t("orders.actions")} testId={`order-actions-${id}`} />
  );

  const parts: OrderRowParts = {
    step: step ? (
      <RowStepButton
        icon={step.icon}
        label={t(`orders.rowStep.${step.id}`)}
        fullLabel={t(`orders.rowAction.${step.id}`)}
        testId={`order-step-${id}`}
        onClick={() => press(step)}
      />
    ) : null,
    dots:
      taggable && tagged ? (
        <>
          {menuDots}
          <OrderRowTagsPopup order={tagged} rowRef={rowRef} phone={phone} open={tagging} onOpenChange={setTagging} />
        </>
      ) : (
        menuDots
      ),
    shopCell: (cell) =>
      fixable ? (
        <OrderRowShopFix order={order} teamId={order.teamId} phone={phone} editing={fixingShop} onEditingChange={setFixingShop}>
          {cell}
        </OrderRowShopFix>
      ) : (
        cell
      ),
  };

  return (
    <>
      {phone ? (
        children(parts)
      ) : (
        <RowMenu title={title} items={items} testId={`order-menu-${id}`}>
          {children(parts)}
        </RowMenu>
      )}
      {dialog}
    </>
  );
}
