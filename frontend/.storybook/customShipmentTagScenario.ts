// THE CUSTOM SHIPMENT TAGS as Storybook's stub plays them (backlog #193, the screens on #192's backend) — the server's
// rules of proto/warehouse/inventory/v1/custom_shipment_tag.proto (inventory rpc.md *Custom shipment tags*), kept beside
// the parcels of customShipmentStub.ts, whose CustomShipmentService answers the ten tag RPCs from here (its list rows and
// every single-parcel answer carry `tags`, its list filters `tag_ids`). The order tags' orderTagScenario.ts, for the
// parcels' own list:
//
//   custom-shipments-have-their-own-tag-list (its ⚠ *my spec* rows)
//       the PARCELS' OWN list — the orders', restocks' and products' tags are other lists and never appear here; a name
//       unique trimmed, spaces folded, case ignored — creating one that exists answers THAT tag (created false), never a
//       twin; a CUSTOM tag by any team role but a monitor; a SYSTEM tag, a rename, a delete and a system tag put on /
//       taken off only by Root / the Administrator (PermissionDenied); a rename onto another tag's name is
//       AlreadyExists; a delete takes the tag off every parcel and says how many. No app-owned parcel tags.
//       Both sides tag — the owning selling team and the parcel's warehouse — in every status; any other team (the root
//       team included: it is neither side) is NotFound (customShipmentStub's `tagSide`); the list's `tag_ids` is ANY of.
//
// The seed:
//
//   id  name            type     who made it / where it is on
//   1   Cek Gudang      SYSTEM   an admin (Root / Administrator) — on 802
//   11  Sampel VIP      CUSTOM   Toko Melati — on 801, 804
//   12  Fragile         CUSTOM   Toko Melati — on 801
//   13  Kirim Pagi      CUSTOM   Toko Kenanga — on 807 (another team's tag, still in Melati's list: one list, every team)
//   14  Bungkus Ulang   CUSTOM   Gudang Pusat (the warehouse tags too) — on 801, 805
//   15  Retur Supplier  CUSTOM   on 901, the inbound reshipping (when a story seeds it)
//
// The parcels (customShipmentFixtures.ts): Toko Melati (12) owns 801–806 and 808, Toko Kenanga (13) 807; Gudang Pusat
// (11) ships all but 806 (Gudang Cabang, 14).
//
// WRITEABLE, reset per story with the parcels (customShipmentStub `resetCustomShipmentStub`, from preview's beforeEach).

import { Code, ConnectError } from "@connectrpc/connect";
import { inventoryRefusal } from "./refusalStub";

import { cleanTagName, tagNameKey } from "../src/features/customShipment/tags/customShipmentTags";
import { CustomShipmentTagType } from "../src/gen/warehouse/inventory/v1/custom_shipment_tag_pb";
import { Role } from "../src/gen/warehouse/role_base/v1/role_pb";
import { sessionScenario } from "./sessionScenario";

// The viewports the tag stories are judged at — the restock tags' (restockTagKit.ts), as the order tags'.
export { DESKTOP, PHONE, TAG_VIEWPORTS } from "./restockTagKit";

export const TAG = {
  cekGudang: 1n,
  sampelVip: 11n,
  fragile: 12n,
  kirimPagi: 13n,
  bungkusUlang: 14n,
  returSupplier: 15n,
} as const;

/** The id the next tag made in a story takes — one past the list's last. */
export const NEXT_TAG_ID = 16n;

interface TagRow {
  id: bigint;
  name: string;
  type: CustomShipmentTagType;
}

const SEED: TagRow[] = [
  { id: TAG.cekGudang, name: "Cek Gudang", type: CustomShipmentTagType.SYSTEM },
  { id: TAG.sampelVip, name: "Sampel VIP", type: CustomShipmentTagType.CUSTOM },
  { id: TAG.fragile, name: "Fragile", type: CustomShipmentTagType.CUSTOM },
  { id: TAG.kirimPagi, name: "Kirim Pagi", type: CustomShipmentTagType.CUSTOM },
  { id: TAG.bungkusUlang, name: "Bungkus Ulang", type: CustomShipmentTagType.CUSTOM },
  { id: TAG.returSupplier, name: "Retur Supplier", type: CustomShipmentTagType.CUSTOM },
];

const SEED_ON: Record<string, bigint[]> = {
  "801": [TAG.sampelVip, TAG.fragile, TAG.bungkusUlang],
  "802": [TAG.cekGudang],
  "804": [TAG.sampelVip],
  "805": [TAG.bungkusUlang],
  "807": [TAG.kirimPagi],
  "901": [TAG.returSupplier],
};

/** What the screens sent — every tag write, in order, with the team it named. Reset with the stub. */
export type CustomShipmentTagCall =
  | { rpc: "CustomShipmentTagCreate" | "CustomShipmentTagSystemCreate"; name: string }
  | { rpc: "CustomShipmentTagAdd" | "CustomShipmentSystemTagAdd"; teamId: bigint; parcelId: bigint; tagId: bigint }
  | { rpc: "CustomShipmentTagRemove" | "CustomShipmentSystemTagRemove"; teamId: bigint; parcelId: bigint; tagId: bigint }
  | { rpc: "CustomShipmentTagRename"; tagId: bigint; name: string }
  | { rpc: "CustomShipmentTagDelete"; tagId: bigint };

export const customShipmentTagScenario = {
  calls: [] as CustomShipmentTagCall[],
  /** The Tag filter each CustomShipmentList was asked with, in order (`filter.tag_ids`). */
  listTagIds: [] as bigint[][],
};

let tags: TagRow[] = [];
/** parcel id → the tags it carries. */
let carried = new Map<string, bigint[]>();
let nextId = NEXT_TAG_ID;

/** Back to the seed. */
export function resetCustomShipmentTagScenario() {
  tags = SEED.map((tag) => ({ ...tag }));
  carried = new Map(Object.entries(SEED_ON).map(([id, ids]) => [id, [...ids]]));
  nextId = NEXT_TAG_ID;
  customShipmentTagScenario.calls = [];
  customShipmentTagScenario.listTagIds = [];
}
resetCustomShipmentTagScenario();

/** A story's own tags on a parcel (a `beforeEach`, after the stub's reset) — e.g. many tags, to see `+N`. */
export function parcelTagsForStory(parcelId: bigint, ...tagIds: bigint[]) {
  carried.set(parcelId.toString(), [...tagIds]);
}

// ── reads ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const ordered = (list: TagRow[]) =>
  [...list].sort((a, b) => {
    if (a.type !== b.type) return a.type === CustomShipmentTagType.SYSTEM ? -1 : 1;
    const byName = a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    return byName !== 0 ? byName : Number(a.id - b.id);
  });

const countOf = (tagId: bigint) => [...carried.values()].filter((ids) => ids.includes(tagId)).length;

function wire(tag: TagRow, withCount = false) {
  return { id: tag.id, name: tag.name, type: tag.type, customShipmentCount: withCount ? BigInt(countOf(tag.id)) : 0n, appTask: "" };
}

/** A parcel's tags as its reads carry them (`CustomShipment.tags`), the system's first, then by name. */
export function tagsOnWire(parcelId: bigint) {
  const ids = carried.get(parcelId.toString()) ?? [];
  return ordered(tags.filter((tag) => ids.includes(tag.id))).map((tag) => wire(tag));
}

/** The list's filter: no pick is any tag; else the parcel carries ANY of them (customShipmentListScope's EXISTS). */
export function carriesAnyTag(parcelId: bigint, tagIds: readonly bigint[] | undefined): boolean {
  if (!tagIds || tagIds.length === 0) return true;
  const ids = carried.get(parcelId.toString()) ?? [];

  return tagIds.some((id) => ids.includes(id));
}

type PageReq = { page?: number; limit?: number } | undefined;

function paged(q: string, page: PageReq, withCount: boolean) {
  const needle = tagNameKey(q);
  const all = ordered(tags).filter((tag) => needle === "" || tagNameKey(tag.name).includes(needle));
  const limit = page?.limit || 20;
  const current = page?.page || 1;

  return {
    tags: all.slice((current - 1) * limit, current * limit).map((tag) => wire(tag, withCount)),
    pageInfo: { currentPage: current, totalPage: Math.max(1, Math.ceil(all.length / limit)), totalItems: BigInt(all.length) },
  };
}

export const listTags = (q: string, page: PageReq) => paged(q, page, false);
export const manageTags = (q: string, page: PageReq) => paged(q, page, true);

// ── writes ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const ADMINS: readonly Role[] = [Role.ROOT, Role.ADMINISTRATOR];
const TAGGERS: readonly Role[] = [
  ...ADMINS,
  Role.SELLING_OWNER,
  Role.SELLING_ADMIN,
  Role.SELLING_CS,
  Role.WAREHOUSE_OWNER,
  Role.WAREHOUSE_ADMIN,
  Role.WAREHOUSE_STAFF,
];

/** The proto's request policy: an admin RPC refuses everyone but Root / the Administrator; a team's, a monitor. */
export function refuseUnlessRole(admin: boolean) {
  const allowed = admin ? ADMINS : TAGGERS;
  if (!allowed.includes(sessionScenario.role)) throw new ConnectError("permission denied", Code.PermissionDenied);
}

function tagById(tagId: bigint): TagRow {
  const tag = tags.find((t) => t.id === tagId);
  if (!tag) throw inventoryRefusal("custom shipment tag not found", Code.NotFound, { case: "customShipmentTagNotFound", value: {} });

  return tag;
}

/** Makes a tag — or answers the one that already carries the name, whatever its case (never a twin). */
export function createTag(name: string, type: CustomShipmentTagType) {
  const clean = cleanTagName(name);
  if (clean === "") throw inventoryRefusal("a tag needs a name", Code.InvalidArgument, { case: "customShipmentTagNameEmpty", value: {} });

  customShipmentTagScenario.calls.push({
    rpc: type === CustomShipmentTagType.SYSTEM ? "CustomShipmentTagSystemCreate" : "CustomShipmentTagCreate",
    name: clean,
  });

  const held = tags.find((tag) => tagNameKey(tag.name) === tagNameKey(clean));
  if (held) return { tag: wire(held), created: false };

  const tag: TagRow = { id: nextId++, name: clean, type };
  tags.push(tag);

  return { tag: wire(tag), created: true };
}

export function renameTag(tagId: bigint, name: string) {
  const clean = cleanTagName(name);
  if (clean === "") throw inventoryRefusal("a tag needs a name", Code.InvalidArgument, { case: "customShipmentTagNameEmpty", value: {} });

  customShipmentTagScenario.calls.push({ rpc: "CustomShipmentTagRename", tagId, name: clean });

  const tag = tagById(tagId);
  if (tags.some((other) => other.id !== tagId && tagNameKey(other.name) === tagNameKey(clean))) {
    throw inventoryRefusal("another custom shipment tag already carries this name", Code.AlreadyExists, { case: "customShipmentTagNameTaken", value: {} });
  }
  tag.name = clean;

  return { tag: wire(tag) };
}

export function deleteTag(tagId: bigint) {
  customShipmentTagScenario.calls.push({ rpc: "CustomShipmentTagDelete", tagId });

  tagById(tagId);
  const customShipmentCount = BigInt(countOf(tagId));
  tags = tags.filter((t) => t.id !== tagId);
  for (const [id, ids] of carried) carried.set(id, ids.filter((t) => t !== tagId));

  return { customShipmentCount };
}

/**
 * Puts `tagId` on the parcel (on) or takes it off — the caller's side already checked (customShipmentStub `tagSide`).
 * `admin` is the admins' RPC (a system tag); otherwise the team's (a custom tag). Already on / not on is no change; both
 * answer the parcel's tags after.
 */
export function setTag(teamId: bigint, parcelId: bigint, tagId: bigint, admin: boolean, on: boolean) {
  customShipmentTagScenario.calls.push({
    rpc: admin
      ? on
        ? "CustomShipmentSystemTagAdd"
        : "CustomShipmentSystemTagRemove"
      : on
        ? "CustomShipmentTagAdd"
        : "CustomShipmentTagRemove",
    teamId,
    parcelId,
    tagId,
  });

  const tag = tagById(tagId);
  if (!admin && tag.type !== CustomShipmentTagType.CUSTOM) {
    throw new ConnectError("a system tag is put on and taken off only by an admin", Code.PermissionDenied);
  }
  if (admin && tag.type !== CustomShipmentTagType.SYSTEM) {
    throw inventoryRefusal("a custom tag goes on and comes off as any tag does — this is for system tags", Code.InvalidArgument, { case: "customShipmentTagNotSystem", value: {} });
  }

  const key = parcelId.toString();
  const ids = carried.get(key) ?? [];
  if (on && !ids.includes(tagId)) carried.set(key, [...ids, tagId]);
  if (!on) carried.set(key, ids.filter((t) => t !== tagId));

  return { tags: tagsOnWire(parcelId) };
}
