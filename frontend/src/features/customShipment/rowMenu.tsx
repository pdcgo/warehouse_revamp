import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Tag } from "lucide-react";

import type { RowMenuItem } from "../../components/chrome/RowMenu";
import type { CustomShipment } from "./customShipments";
import { useSellingActItems } from "./SellingCustomShipmentActions";
import type { RowParcel, RowTagsEditing } from "./tags/CustomShipmentRowTags";
import { useMayTagParcel } from "./tags/tagQueries";

// A CUSTOM-SHIPMENT ROW'S MENU (backlog #207, a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click): none
// of a parcel's acts on these lists is the team's next step, so every one is in the row's menu — right-click on a desktop
// row, the block's ⋯ on a phone (components/chrome/RowMenu):
//
//   ┌ Paket #802      ┐
//   │ 🏷 Ubah Tag     │   anyone who may tag the parcel (#202's gate: every role but a monitor, both sides) — it opens
//   │ 👛 Ubah Ongkir  │   #202's editor: a dialog as Ubah Ongkir's (#230), a bottom sheet on a phone
//   │ ─────────────── │   the selling team's acts (sellingActions), the warehouse's queue has none
//   │ ⊘ Batalkan      │   risky: last, red, after a rule
//   └─────────────────┘
//
// A monitor has none of them, so its rows open no menu at all.

/** *Ubah Tag* for a list row's parcel (outbound or inbound), and the open state of the editor it opens. */
export function useRowTagsItem(parcel: RowParcel): { item: RowMenuItem | null; tags: RowTagsEditing } {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const may = useMayTagParcel(parcel);

  const item: RowMenuItem | null = may
    ? {
        id: "tags",
        label: t("customShipment.tags.editItem"),
        icon: Tag,
        testId: `custom-shipment-action-edit-tags-${parcel.id}`,
        onSelect: () => setEditing(true),
      }
    : null;

  return { item, tags: { editing, onEditingChange: setEditing } };
}

/** The menu's first line, naming the row — *Paket #802*. */
export function useRowMenuTitle(id: bigint): string {
  const { t } = useTranslation();

  return t("customShipment.actions.rowMenuTitle", { id: id.toString() });
}

/**
 * An outbound parcel's row menu on its list: Ubah Tag, then the selling team's acts (none on the warehouse's queue).
 * `dialog` is mounted by the caller beside the row, never inside it.
 */
export function useCustomShipmentRowMenu(
  shipment: CustomShipment,
  side: "selling" | "warehouse",
): { title: string; items: RowMenuItem[]; dialog: ReactNode; tags: RowTagsEditing } {
  const title = useRowMenuTitle(shipment.id);
  const tags = useRowTagsItem(shipment);
  const selling = useSellingActItems(shipment, side === "selling");

  return {
    title,
    items: [...(tags.item ? [tags.item] : []), ...selling.items],
    dialog: selling.dialog,
    tags: tags.tags,
  };
}
