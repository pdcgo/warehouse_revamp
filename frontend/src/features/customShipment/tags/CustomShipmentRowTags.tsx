import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Flex, Stack } from "@chakra-ui/react";

import { RowTagsPopup } from "../../../components/chrome/RowTagsPopup";
import { RestockTagChips } from "../../restock/RestockTagChips";
import type { CustomShipmentTag } from "./customShipmentTags";
import { CustomShipmentTagsBox } from "./CustomShipmentTagsBox";
import type { TaggedParcel } from "./tagQueries";
import { useCustomShipmentTags, useMayTagParcel } from "./tagQueries";

// A ROW'S TAGS ON THE CUSTOM-SHIPMENT LISTS — AND THEIR TAGGING, FROM THE ROW (backlog #202,
// custom-shipment-tags-are-edited-in-the-row-too). The selling team's Kirim Paket list (its inbound reshipping rows too)
// and the warehouse's queue draw a parcel's tags as the restock's chips (#193). Since #207 the cell carries no ✎: the
// tagging is opened by the row's menu — *Ubah Tag*, offered to anyone who may tag the parcel (every role but a monitor,
// on either side, in every status — tagQueries `useMayTagParcel`; ../rowMenu.tsx `useRowTagsItem`) — and the row passes
// its open state here (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click):
//
//   desktop row    ⋯ → Ubah Tag → a POPUP: a dialog, as the menu's Ubah Ongkir opens its own (#230 — the owner: "edit tag
//                  use popup, not like tooltip"; it was a popover under the row's Tag cell): its size and place, a
//                  backdrop, the title, ×, Selesai; Esc or a click on the backdrop closes it too
//   phone block    ⋯ → Ubah Tag → a bottom sheet (the Filter sheet's Drawer, as a phone edits a note:
//                  a-phone-edits-the-note-in-a-sheet) — unchanged by #230
//
// Since #233 both are THE SHARED ROW-TAG SHELL (components/chrome/RowTagsPopup, ubah-tag-is-in-every-tagged-lists-row-menu),
// moved out of this file as they were: the order lists open their own Tag box in it too.
//
// Either holds THE PARCEL PAGE'S OWN TAG BOX (CustomShipmentTagsBox, `compact`: no hint line, no Kelola tag — the admins'
// rename and delete stay on the parcel's page): add from the list, *Buat tag*, × on a tag; Root and the Administrator also
// *Buat tag sistem* and × on a system tag. One write path (tagQueries): the answer is set into every cached list page
// holding the row, so the row changes in place, then the list re-reads — a Tag-filtered list drops a row that no longer
// carries a picked tag, and the open dialog / sheet goes with its row.
//
// A click anywhere in the dialog / sheet (portalled, but inside the row in React's tree — its backdrop too) never reaches
// the row, which opens the parcel (the shell stops it); a click on the chips still does. A monitor gets the chips alone —
// exactly as before.

/** A list row's parcel — an outbound one (CustomShipment) or an inbound reshipping (InboundParcel). */
export interface RowParcel extends TaggedParcel {
  id: bigint;
  tags: CustomShipmentTag[];
}

/** Whether the row's tag editor is open — the row's menu opens it (*Ubah Tag*), its own × / Selesai / Esc close it. */
export interface RowTagsEditing {
  editing: boolean;
  onEditingChange: (open: boolean) => void;
}

export function CustomShipmentRowTags({
  parcel,
  identity,
  phone,
  tags,
  narrow = false,
}: {
  parcel: RowParcel;
  /** The parcel's identity card, over the box in the editor. */
  identity: ReactNode;
  phone: boolean;
  tags?: RowTagsEditing;
  /** A desktop table short of room: one chip and `+N` on one line (the restock lists' narrow Tag column). */
  narrow?: boolean;
}) {
  const writable = useMayTagParcel(parcel);
  const chipsId = `custom-shipment-list-tags-${parcel.id}`;
  // The chips as #193 drew them: a cell's two + `+N`; a block's three, wrapping, and no line at all when there are none.
  const chips = phone ? (
    parcel.tags.length > 0 && <RestockTagChips tags={parcel.tags} max={3} wrap testId={chipsId} />
  ) : (
    <RestockTagChips tags={parcel.tags} narrow={narrow} testId={chipsId} />
  );

  if (!writable || !tags) return <>{chips}</>;

  const popup = <CustomShipmentTagsPopup parcel={parcel} identity={identity} phone={phone} tags={tags} />;

  return phone ? (
    <>
      {chips}
      {popup}
    </>
  ) : (
    <>
      {/* #207's popover anchor: since #230 it anchors nothing (the editor is a dialog), yet the cell keeps this box and its
          id — the tester's queued spec for #207 (custom_shipments_wants_to_tag) reads it. */}
      <Flex align="center" minW="0" data-testid={`custom-shipment-list-tag-anchor-${parcel.id}`}>
        {chips}
      </Flex>
      {popup}
    </>
  );
}

/**
 * THE EDITOR ALONE — the dialog, or a phone's sheet. A phone card held for its acts mounts it BESIDE itself: a press inside
 * the sheet must not reach the card's own hold.
 *
 * KEPT test ids (#230): `-popover-` (now the dialog), `-close-`, `-done-` and the box's own — the tester's queued specs
 * for #202 / #207 / #208 read them. Closing the dialog gives the focus back to the row's ⋯ (the shell's default).
 */
export function CustomShipmentTagsPopup({
  parcel,
  identity,
  phone,
  tags,
}: {
  parcel: RowParcel;
  identity: ReactNode;
  phone: boolean;
  tags: RowTagsEditing;
}) {
  const { t } = useTranslation();

  return (
    <RowTagsPopup
      open={tags.editing}
      onOpenChange={tags.onEditingChange}
      title={t("customShipment.tags.rowTitle", { id: parcel.id.toString() })}
      phone={phone}
      testIds={{
        popup: `custom-shipment-list-tag-popover-${parcel.id}`,
        close: `custom-shipment-list-tag-close-${parcel.id}`,
        done: `custom-shipment-list-tag-done-${parcel.id}`,
      }}
    >
      <Stack gap="section">
        {identity}
        <RowTagsBox parcel={parcel} />
      </Stack>
    </RowTagsPopup>
  );
}

/** The parcel page's box, on this row's parcel — read and written through the one tags API. */
function RowTagsBox({ parcel }: { parcel: RowParcel }) {
  const api = useCustomShipmentTags(parcel);

  return <CustomShipmentTagsBox parcelId={parcel.id} tags={parcel.tags} api={api} compact />;
}
