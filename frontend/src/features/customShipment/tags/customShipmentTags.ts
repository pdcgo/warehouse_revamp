// A CUSTOM SHIPMENT'S TAGS — what a parcel's tag is, and the few rules every screen reads the same way (backlog #193, the
// screens on #192's backend: custom-shipments-have-their-own-tag-list).
//
// The owner's decision (docs/business/custom_shipments/context_decision.md — custom-shipments-have-their-own-tag-list,
// its ⚠ *my spec* rows):
//   · custom shipments (*Kirim Paket*) keep a tag list of their OWN, apart from the orders', the restocks' and the
//     products' — an order, restock or product tag is never offered on a parcel; a name is unique WITHIN the list
//     (trimmed, spaces folded, any case) and making one that exists answers THAT tag, never a twin;
//   · `system` / `custom` (a-restock-tag-is-system-or-custom); a custom tag made and used by anyone who may tag a parcel;
//     a system tag made, put on or taken off — and any tag renamed or deleted — by Root / the Administrator only
//     (custom-tags-are-shared-system-tags-are-the-admins-and-the-apps);
//   · both sides tag — the owning selling team and the parcel's warehouse — every role but a monitor, in every status;
//   · NO APP TAGS for now (the order tags' 🔄): the app puts no tag on a parcel, so nothing here locks a tag for an admin.
//
// THE DESIGN FOLLOWED: the-order-tags-prototype-is-accepted — the restock's chips (features/restock/RestockTagChips,
// reused as the order tags reuse them), and the order tags' filter, Tags box and Kelola tag copied beside this file
// (CustomShipmentTagFilter, CustomShipmentTagsBox, CustomShipmentTagManageDialog) with the parcels' test ids and words.
//
// THE API (proto/warehouse/inventory/v1/custom_shipment_tag.proto, on CustomShipmentService — tagQueries.ts calls it;
// inventory rpc.md *Custom shipment tags*):
//   CustomShipmentTagList                the list, every team's (a read — the filter and the add box; a picker feed)
//   CustomShipmentTagManageList          the admins' list, each tag's parcel count (Kelola tag kirim paket)
//   CustomShipmentTagCreate              a CUSTOM tag; a name the list already has, any case, answers THAT tag
//   CustomShipmentTagSystemCreate        a SYSTEM tag — Root / Administrator only
//   CustomShipmentTagRename / Delete     Root / Administrator only; a taken name is AlreadyExists; a delete takes the
//                                        tag off every parcel
//   CustomShipmentTagAdd / Remove        a custom tag on / off a parcel the caller's team is a side of (else NotFound)
//   CustomShipmentSystemTagAdd / Remove  an admin's system tag on / off
//   every put-on / take-off answers the parcel's tags after it — the page sets them into its cache
//   CustomShipment.tags                  the parcel's tags, on the list's rows and every single-parcel answer
//   CustomShipmentListFilter.tag_ids     ANY of — inside the list's one scope, so the rows and the count agree

import type { CustomShipmentTag as WireTag } from "../../../gen/warehouse/inventory/v1/custom_shipment_tag_pb";
import { CustomShipmentTagType as WireTagType } from "../../../gen/warehouse/inventory/v1/custom_shipment_tag_pb";
import type { RestockTagType } from "../../restock/restockTags";
import { NO_TAGS as NO_TAG_IDS, TAGS_CODEC as TAG_IDS_CODEC, sortTags } from "../../restock/restockTags";

export type CustomShipmentTagType = RestockTagType;

/** A custom shipment's tag — the order tag's shape (no app-owned parcel tags for now). */
export interface CustomShipmentTag {
  id: bigint;
  name: string;
  type: CustomShipmentTagType;
}

/** A tag as the wire carries it, in the screens' words. */
export function tagFromWire(tag: WireTag): CustomShipmentTag {
  return { id: tag.id, name: tag.name, type: tag.type === WireTagType.SYSTEM ? "SYSTEM" : "CUSTOM" };
}

/** A parcel's tags as the wire carries them, in every screen's order — the system's first, then by name. */
export function tagsFromWire(tags: readonly WireTag[]): CustomShipmentTag[] {
  return sortTags(tags.map(tagFromWire));
}

/** The lists' Tag filter in the address — the picked ids, comma-joined (`?tag=1,2`); none picked is left out. */
export const TAGS_CODEC = TAG_IDS_CODEC;
/** No tag picked — "any tag". One array, so the filter's default is the same value every render. */
export const NO_TAGS: bigint[] = NO_TAG_IDS;

// One name, one tag — compared trimmed, inner spaces folded, case ignored; kept as typed (restockTags.ts' rules, reused).
export { cleanTagName, sortTags, tagNameKey, tagNamed } from "../../restock/restockTags";
