import type { MessageInitShape } from "@bufbuild/protobuf";

import type { AddressValue } from "../../../components/customers/AddressPicker";
import type { OrderDraft, OrderDraftUpdateRequestSchema } from "../../../gen/warehouse/selling/v1/order_draft_pb";
import { addressOf } from "../../../pages/order-create/draftAddress";
import type { LocalStore } from "../../platform";
import type { ShopeeOrderAddress, ShopeeOrderRead } from "../../shopee/types";
import { tiktokBuyerHidden } from "../../tiktok/orders";

// THE BUYER, FILLED IN BY HAND (the-panel-fills-in-the-buyer-by-hand, docs/technical/frontend/
// san_warehouse_extension_decision.md, owner 2026-12-11) — the order card's *Isi data pembeli* dialog: the recipient's
// name, the phone, the buyer's username and the address, typed by CS because the marketplace hides them (TikTok on every
// order, Shopee on an unpaid one). Pure, so the rules are unit-tested in Node (buyerEntry.test.ts):
//
//   no mark yet        the dialog starts from what the panel READ (a masked value — a `*` — is empty; the address's
//                      picker on the place the read names match, as the finalize page's pre-fill) overlaid with what
//                      was typed before. Simpan keeps only the fields the person CHANGED, per order number, in
//                      chrome.storage.session (`buyerKey`): kept while the panel closes and reopens, gone with the
//                      browser. Kirim pushes the read with them in place of the read ones (`pushReadOf`), then writes
//                      them as a PERSON'S edit (`draftUpdateOf` → OrderDraftUpdate on the draft the push answered), so a
//                      later push — TikTok's read is masked again — leaves them: the push writes untouched fields only.
//                      Once written, the panel's copy goes (the draft holds them)
//   one's own Draf     the dialog starts from the draft itself (OrderDraftDetail, read fresh) and Simpan writes the
//                      changed fields to it at once (OrderDraftUpdate) — anything still kept from before rides along
//   another's Draf     a draft is personal (only its author opens it), and a push makes the pusher its author: treated
//                      as no mark — kept, then written after Perbarui Draf's push
//
// ⚠ my spec: "typed" = what differs from where the dialog started, so a field the person left as read is never marked
// a person's (a later push may still bring Shopee's own value); the address is ONE field, whole (the proto's rule:
// "somebody who corrects a kecamatan has corrected the address") — compared on its names, kode pos and street.

/** The four things the dialog edits. The address as the web app's AddressPicker holds it (codes AND names). */
export interface Buyer {
  name: string;
  phone: string;
  username: string;
  address: AddressValue;
}

export type BuyerField = keyof Buyer;

/** What the person typed — only the fields they changed; absent = as read. */
export type TypedBuyer = Partial<Buyer>;

const FIELDS: readonly BuyerField[] = ["name", "phone", "username", "address"];
const TEXT_FIELDS = ["name", "phone", "username"] as const;
const ADDRESS_KEYS: readonly (keyof AddressValue)[] = [
  "provinsiCode",
  "provinsiName",
  "kabupatenCode",
  "kabupatenName",
  "kecamatanCode",
  "kecamatanName",
  "desaCode",
  "desaName",
  "kodePos",
  "addressLine",
];

/** No address at all — the picker's own empty value (AddressPicker's `emptyAddress`, kept here so this file stays
 *  free of the picker's runtime). */
export const NO_ADDRESS: AddressValue = {
  provinsiCode: "",
  provinsiName: "",
  kabupatenCode: "",
  kabupatenName: "",
  kecamatanCode: "",
  kecamatanName: "",
  desaCode: "",
  desaName: "",
  kodePos: "",
  addressLine: "",
};

/** The chrome.storage.session key one order's typed buyer is kept under — per marketplace and order number. */
export function buyerKey(marketplace: "shopee" | "tiktok", orderSn: string): string {
  return `swx.buyer.${marketplace}.${orderSn.trim()}`;
}

/** A value the marketplace showed — trimmed; a masked one (any `*`) is no value. */
export function shownValue(value: string | undefined): string {
  const v = value?.trim() ?? "";

  return v.includes("*") ? "" : v;
}

function isAddress(value: unknown): value is AddressValue {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  return ADDRESS_KEYS.every((k) => typeof (value as Record<string, unknown>)[k] === "string");
}

/** What the store holds, read back: each field kept only when it has the right shape — anything else is dropped (an
 *  older or broken copy never reaches a push). */
export function parseTypedBuyer(raw: string | undefined): TypedBuyer {
  if (raw === undefined) {
    return {};
  }

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return {};
  }

  if (typeof value !== "object" || value === null) {
    return {};
  }

  const kept = value as Record<string, unknown>;
  const typed: TypedBuyer = {};

  for (const field of TEXT_FIELDS) {
    if (typeof kept[field] === "string") {
      typed[field] = kept[field];
    }
  }

  if (isAddress(kept.address)) {
    typed.address = Object.fromEntries(ADDRESS_KEYS.map((k) => [k, (kept.address as AddressValue)[k]])) as AddressValue;
  }

  return typed;
}

/** Whether anything was typed. */
export function hasTyped(typed: TypedBuyer): boolean {
  return FIELDS.some((field) => typed[field] !== undefined);
}

/** The typed buyer kept for `key`; nothing when none is, or the store fails (the dialog never waits on it). */
export async function readTypedBuyer(store: LocalStore, key: string): Promise<TypedBuyer> {
  try {
    return parseTypedBuyer(await store.get(key));
  } catch (err) {
    console.warn("San Warehouse Extension: the typed buyer could not be read — the dialog starts from the page", err);

    return {};
  }
}

/** Keeps `typed` for `key` — or forgets it when nothing is typed. A failing store is logged, never shown. */
export async function writeTypedBuyer(store: LocalStore, key: string, typed: TypedBuyer): Promise<void> {
  try {
    if (hasTyped(typed)) {
      await store.set(key, JSON.stringify(typed));
    } else {
      await store.remove(key);
    }
  } catch (err) {
    console.warn("San Warehouse Extension: the typed buyer could not be kept", err);
  }
}

/** The read address's names, as RegionMatch asks them — masked parts empty. */
export function readRegionNames(read: ShopeeOrderRead): {
  provinsi: string;
  kabupaten: string;
  kecamatan: string;
  desa: string;
  kodePos: string;
} {
  const a = read.address;

  return {
    provinsi: shownValue(a?.provinsi),
    kabupaten: shownValue(a?.kabupaten),
    kecamatan: shownValue(a?.kecamatan),
    desa: shownValue(a?.desa),
    kodePos: shownValue(a?.kodePos),
  };
}

/**
 * Where the dialog starts with no draft of one's own: what the panel READ — a masked value empty — and the address as
 * the finalize page would open it (draftAddress.ts `addressOf`, one rule for both): the place the read names match
 * (`match`, RegionMatch's answer) with its codes, the read kode pos winning over the place's, the read street; no match
 * → the levels empty, the read kode pos and street kept.
 */
export function buyerOfRead(
  read: ShopeeOrderRead,
  match: { provinsiCode: string; provinsiName: string; kabupatenCode: string; kabupatenName: string; kecamatanCode: string; kecamatanName: string; desaCode: string; desaName: string; kodePos: string } | null | undefined,
): Buyer {
  const names = readRegionNames(read);

  return {
    name: shownValue(read.customerName),
    phone: shownValue(read.customerPhone),
    username: shownValue(read.buyerUsername),
    address: addressOf({
      address: {
        $typeName: "warehouse.selling.v1.OrderAddress",
        provinsiCode: "",
        provinsiName: names.provinsi,
        kabupatenCode: "",
        kabupatenName: names.kabupaten,
        kecamatanCode: "",
        kecamatanName: names.kecamatan,
        desaCode: "",
        desaName: names.desa,
        kodePos: names.kodePos,
        addressLine: shownValue(read.address?.line),
      },
      regionMatch: match ? { $typeName: "warehouse.selling.v1.OrderAddress", ...match, addressLine: "" } : undefined,
    }),
  };
}

/** Where the dialog starts on one's own draft: the draft as it stands (its address as the order form opens it). */
export function buyerOfDraft(draft: Pick<OrderDraft, "customerName" | "customerPhone" | "buyerUsername" | "address" | "regionMatch">): Buyer {
  return {
    name: draft.customerName,
    phone: draft.customerPhone,
    username: draft.buyerUsername,
    address: addressOf(draft),
  };
}

/** `start` with what was typed in its place. */
export function withTyped(start: Buyer, typed: TypedBuyer): Buyer {
  return {
    name: typed.name ?? start.name,
    phone: typed.phone ?? start.phone,
    username: typed.username ?? start.username,
    address: typed.address ?? start.address,
  };
}

/** Two addresses are the same address when their names, kode pos and street agree (trimmed, any case) — the draft keeps
 *  names only (an-address-is-plain-names), so a code alone is no change. */
export function sameAddress(a: AddressValue, b: AddressValue): boolean {
  const norm = (v: string) => v.trim().toLowerCase();
  const keys: (keyof AddressValue)[] = ["provinsiName", "kabupatenName", "kecamatanName", "desaName", "kodePos", "addressLine"];

  return keys.every((k) => norm(a[k]) === norm(b[k]));
}

/** What the person changed between where the dialog started and what it holds at Simpan. */
export function changedFields(start: Buyer, saved: Buyer): TypedBuyer {
  const changed: TypedBuyer = {};

  for (const field of TEXT_FIELDS) {
    if (saved[field].trim() !== start[field].trim()) {
      changed[field] = saved[field].trim();
    }
  }

  if (!sameAddress(start.address, saved.address)) {
    changed.address = trimmedAddress(saved.address);
  }

  return changed;
}

function trimmedAddress(a: AddressValue): AddressValue {
  return Object.fromEntries(ADDRESS_KEYS.map((k) => [k, a[k].trim()])) as AddressValue;
}

/** The read the push is built from: the typed fields in place of the read ones (Kirim sends them, not what was read).
 *  The address goes whole, as the picker names it (the region list's own names — what the region match takes). */
export function pushReadOf(read: ShopeeOrderRead, typed: TypedBuyer): ShopeeOrderRead {
  const address: ShopeeOrderAddress | undefined =
    typed.address === undefined
      ? read.address
      : {
          line: typed.address.addressLine,
          desa: typed.address.desaName,
          kecamatan: typed.address.kecamatanName,
          kabupaten: typed.address.kabupatenName,
          provinsi: typed.address.provinsiName,
          kodePos: typed.address.kodePos,
        };

  return {
    ...read,
    ...(typed.name !== undefined ? { customerName: typed.name } : {}),
    ...(typed.phone !== undefined ? { customerPhone: typed.phone } : {}),
    ...(typed.username !== undefined ? { buyerUsername: typed.username } : {}),
    address,
  };
}

export type BuyerUpdate = Pick<
  MessageInitShape<typeof OrderDraftUpdateRequestSchema>,
  "customerName" | "customerPhone" | "buyerUsername" | "address"
>;

/** The typed fields as a person's OrderDraftUpdate — each SET field is written and marked touched (the push then leaves
 *  it); an absent one is not sent, so it is neither edited nor marked. The address goes whole, codes and all (the draft
 *  keeps the names). */
export function draftUpdateOf(typed: TypedBuyer): BuyerUpdate {
  return {
    ...(typed.name !== undefined ? { customerName: typed.name.trim() } : {}),
    ...(typed.phone !== undefined ? { customerPhone: typed.phone.trim() } : {}),
    ...(typed.username !== undefined ? { buyerUsername: typed.username.trim() } : {}),
    ...(typed.address !== undefined ? { address: { ...trimmedAddress(typed.address) } } : {}),
  };
}

/** Whether any of the four holds something — the button then reads *Ubah data pembeli*. */
export function buyerIsSet(buyer: Buyer): boolean {
  return (
    buyer.name.trim() !== "" ||
    buyer.phone.trim() !== "" ||
    buyer.username.trim() !== "" ||
    addressLineOf(buyer.address) !== ""
  );
}

/** The address on one line: street, desa, kecamatan, kabupaten, provinsi, kode pos — the parts that are set. */
export function addressLineOf(a: AddressValue): string {
  return [a.addressLine, a.desaName, a.kecamatanName, a.kabupatenName, a.provinsiName, a.kodePos]
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .join(", ");
}

/** The read's address on one line — what the dialog shows above its picker, as the order form shows a draft's. */
export function readAddressLineOf(read: ShopeeOrderRead): string {
  const n = readRegionNames(read);

  return [shownValue(read.address?.line), n.desa, n.kecamatan, n.kabupaten, n.provinsi, n.kodePos].filter((p) => p !== "").join(", ");
}

/** The buyer as the send area knows it with no draft of one's own: the read — its address by its own names, no region
 *  match is read for this — with what was typed in its place. */
export function shownBuyerOf(read: ShopeeOrderRead, typed: TypedBuyer): Buyer {
  const n = readRegionNames(read);
  const asRead: Buyer = {
    name: shownValue(read.customerName),
    phone: shownValue(read.customerPhone),
    username: shownValue(read.buyerUsername),
    address: {
      ...NO_ADDRESS,
      provinsiName: n.provinsi,
      kabupatenName: n.kabupaten,
      kecamatanName: n.kecamatan,
      desaName: n.desa,
      kodePos: n.kodePos,
      addressLine: shownValue(read.address?.line),
    },
  };

  return withTyped(asRead, typed);
}

/** The buyer as the send area knows it on one's own draft: the draft as it stands — its address by its own names (no
 *  region match needed to say it) — with anything still kept from before in its place. */
export function shownDraftBuyerOf(
  draft: Pick<OrderDraft, "customerName" | "customerPhone" | "buyerUsername" | "address">,
  typed: TypedBuyer,
): Buyer {
  const a = draft.address;

  return withTyped(
    {
      name: draft.customerName,
      phone: draft.customerPhone,
      username: draft.buyerUsername,
      address: {
        ...NO_ADDRESS,
        provinsiName: a?.provinsiName ?? "",
        kabupatenName: a?.kabupatenName ?? "",
        kecamatanName: a?.kecamatanName ?? "",
        desaName: a?.desaName ?? "",
        kodePos: a?.kodePos ?? "",
        addressLine: a?.addressLine ?? "",
      },
    },
    typed,
  );
}

/**
 * TikTok's *"TikTok menyembunyikan…"* line (#309): due while TikTok hid part of the buyer from the panel AND the name, the
 * phone and the street are not all set yet — by hand (kept, or on one's own draft). Once the three are set it goes.
 */
export function tiktokHiddenLineDue(read: ShopeeOrderRead, buyer: Buyer): boolean {
  const set = buyer.name.trim() !== "" && buyer.phone.trim() !== "" && buyer.address.addressLine.trim() !== "";

  return tiktokBuyerHidden(read) && !set;
}
