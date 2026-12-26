import {
  goodUnits,
  isBrokenOverReceived,
  isCounted,
  isOverCount,
  toBroken,
  toCount,
} from "../restock/counting";
import { keptPhoto } from "../restock/doorPhoto";
import type { DoorPhoto } from "../restock/doorPhoto";

// WHAT THE PERSON AT THE DOOR HAS TYPED for one line, and everything the screen works out from it — in one pure place,
// so the line card, the header's progress, the Accept button and the payload cannot disagree about what "ready" means.
//
// The rules mirror both accept handlers (restock_request_accept.go, warehouse_transfer_accept.go) one for one, because a
// screen that lets somebody press Accept on a count the server refuses is the worst moment to be told. *Ordered* is, on a
// transfer, what the other warehouse SENT:
//
//   received   typed, required — what is IN THE BOX, broken included (any-warehouse-member-counts-what-arrived)
//   broken     typed, optional — blank is none; never above received. Recorded as broken only: its count, note and
//              photo — no rack, no placement (a-restocks-broken-units-are-just-broken-for-now)
//   good       = received − broken → stock, on placements that hold EXACTLY that many (there-is-no-unplaced-pile)
//   missing    = ordered − received, worked out, never typed (a-short-unit-at-the-door-is-missing)
//   over       received above ordered is refused — the selling team edits first (accept-refuses-more-than-the-line-says)
//   placements each named once per line; the handler refuses a placement twice
//   expiry     typed, optional — the date read off the box (the-warehouse-types-the-expiry-at-the-accept); sent only
//              when the line has good units, since a line with none mints no batch for it to land on
//   photo      picked, optional — the broken units' (a-broken-product-carries-a-photo), uploaded as it is picked; sent
//              only when the line has broken units, since only their row keeps it

/** A LINE OF THE BOX — what its record says is inside: a restock's line, or a transfer's. */
export interface BoxItem {
  id: bigint;
  productId: bigint;
  productCode: string;
  name: string;
  /** What the count is checked against — ordered on a restock, sent on a transfer. */
  count: bigint;
  /** The selling team's word on this line; a transfer's lines carry none. */
  note?: string;
  /**
   * A borrowed line of a return: the selling team's OWN product its units come back as — the label to print, and the
   * product they are put away as (a-returned-borrowed-unit-is-relabelled-at-the-accept).
   */
  relabel?: { productId: bigint; productCode: string; name: string };
}

/** One placement row: where some of the good units go. `place` is a placement id string, "" = not chosen yet. */
export interface PlacementDraft {
  key: string;
  place: string;
  quantity: string;
}

export interface LineDraft {
  /** "" = not counted yet, which is NOT 0 — a blank blocks Accept. */
  received: string;
  /** "" = none broke. */
  broken: string;
  /** The warehouse's optional notes on the broken / missing rows (three-notes-one-writer-each). */
  brokenNote: string;
  missingNote: string;
  /**
   * A photo of the broken units — optional, one per line (a-broken-product-carries-a-photo): uploaded under the warehouse
   * as it is picked, and its document sent on the received line, kept on the line's broken row.
   */
  brokenPhoto: DoorPhoto | null;
  /**
   * The expiry read off the box, `yyyy-mm-dd` — "" = none (the-warehouse-types-the-expiry-at-the-accept): optional, one
   * per line, the soonest printed date when the box mixes several. Goes on the batch the line's good units mint.
   */
  expiresOn: string;
  placements: PlacementDraft[];
  /**
   * The FIRST row holds whatever the other rows do not — the good units, until the line is split — until somebody
   * types into it. Counting 12 and then typing 12 again into the shelf row is a second count of the same box.
   */
  firstFollows: boolean;
}

let seq = 0;

export function nextKey(): string {
  seq += 1;
  return `p${seq}`;
}

export function emptyLine(): LineDraft {
  return {
    received: "",
    broken: "",
    brokenNote: "",
    missingNote: "",
    brokenPhoto: null,
    expiresOn: "",
    placements: [{ key: "first", place: "", quantity: "" }],
    firstFollows: true,
  };
}

/** A line of a box that opens whole (source.ts `startsWhole`) — all of it received, until something is typed. */
export function wholeLine(count: bigint): LineDraft {
  return { ...emptyLine(), received: count.toString() };
}

export interface PlacementRow extends PlacementDraft {
  /** The units this row puts away — the remainder for a following first row, else what was typed (blank = 0). */
  effective: bigint;
  /** Holds units but names no placement. */
  needsPlace: boolean;
  /** Names a placement another row of this line already holds. */
  duplicate: boolean;
}

export interface LineState {
  counted: boolean;
  received: bigint;
  broken: bigint;
  /** received above ordered, by how many; 0 when not. */
  over: bigint;
  brokenOver: boolean;
  good: bigint;
  missing: bigint;
  /**
   * What the broken / missing units were worth — the line's share, never typed (the-problem-price-is-filled-by-the-system).
   * Nothing on a transfer: a warehouse is given no price for another team's goods (a-warehouse-sees-no-seller-money).
   */
  brokenValue?: number;
  missingValue?: number;
  rows: PlacementRow[];
  placed: bigint;
  /** good − placed: above 0 still to place, below 0 too many. */
  toPlace: bigint;
  needsPlace: boolean;
  duplicate: boolean;
  ready: boolean;
}

// What n broken or missing units are worth: the line's LANDED unit price × n, the same price a good unit carries
// (all-qty-is-every-unit-ordered), filled by the system (the-problem-price-is-filled-by-the-system).
export function worthOf(landed: number | undefined, n: bigint): number | undefined {
  if (landed === undefined) return undefined;
  if (n <= 0n) return 0;

  return landed * Number(n);
}

// `landed` is the line's landed unit price (unitHpp), worked out by the page from the whole restock's costs — none on a
// transfer.
export function lineState(item: BoxItem, draft: LineDraft, landed: number | undefined): LineState {
  const counted = isCounted(draft.received);
  const received = toCount(draft.received);
  const broken = toBroken(draft.broken);

  const over = counted && isOverCount(received, item.count) ? received - item.count : 0n;
  const brokenOver = counted && isBrokenOverReceived(broken, received);
  const good = counted && !brokenOver ? goodUnits(received, broken) : 0n;
  const missing = counted && over === 0n ? item.count - received : 0n;

  // Blank is 0 for a placement quantity too — toBroken is "blank or a count".
  const others = draft.placements.slice(1).reduce((sum, row) => sum + toBroken(row.quantity), 0n);

  const rows: PlacementRow[] = draft.placements.map((row, i) => {
    const effective =
      i === 0 && draft.firstFollows ? (good - others > 0n ? good - others : 0n) : toBroken(row.quantity);

    return { ...row, effective, needsPlace: effective > 0n && row.place === "", duplicate: false };
  });

  const seen = new Map<string, number>();
  rows.forEach((row, i) => {
    if (row.effective === 0n || row.place === "") return;

    const first = seen.get(row.place);
    if (first === undefined) {
      seen.set(row.place, i);
      return;
    }

    row.duplicate = true;
    rows[first]!.duplicate = true;
  });

  // A line with no good units sends no placements at all — whatever rows are on screen are not asked about.
  const relevant = good > 0n;
  const placed = relevant ? rows.reduce((sum, row) => sum + row.effective, 0n) : 0n;
  const toPlace = relevant ? good - placed : 0n;
  const needsPlace = relevant && rows.some((row) => row.needsPlace);
  const duplicate = relevant && rows.some((row) => row.duplicate);

  // The broken units ask for nothing more than their count: no rack, so nothing of theirs holds the line up
  // (a-restocks-broken-units-are-just-broken-for-now).
  const ready = counted && over === 0n && !brokenOver && (!relevant || (toPlace === 0n && !needsPlace && !duplicate));

  return {
    counted,
    received,
    broken,
    over,
    brokenOver,
    good,
    missing,
    brokenValue: worthOf(landed, brokenOver ? 0n : broken),
    missingValue: worthOf(landed, missing),
    rows,
    placed,
    toPlace,
    needsPlace,
    duplicate,
    ready,
  };
}

/** THE WHOLE BOX, SUMMED — what a page's own cards and its confirm read. */
export interface BoxTotals {
  /** How many lines. */
  products: number;
  expected: bigint;
  received: bigint;
  good: bigint;
  broken: bigint;
  missing: bigint;
  /** The good units of the lines that are relabelled — a label each. */
  relabelled: bigint;
  /** Good units by placement id — what goes where. */
  byPlace: ReadonlyMap<string, bigint>;
}

export function boxTotals(lines: { item: BoxItem; st: LineState }[]): BoxTotals {
  const byPlace = new Map<string, bigint>();
  const out = { products: lines.length, expected: 0n, received: 0n, good: 0n, broken: 0n, missing: 0n, relabelled: 0n };

  for (const { item, st } of lines) {
    out.expected += item.count;
    out.received += st.received;
    out.good += st.good;
    out.broken += st.broken;
    out.missing += st.missing;
    if (item.relabel) out.relabelled += st.good;
    if (st.good === 0n) continue;
    for (const row of st.rows) {
      if (row.place !== "" && row.effective > 0n) byPlace.set(row.place, (byPlace.get(row.place) ?? 0n) + row.effective);
    }
  }

  return { ...out, byPlace };
}

/** The same figures and the same placements in the same order — a key that moves none of them. */
export function sameTotals(a: BoxTotals, b: BoxTotals): boolean {
  const figures = ["products", "expected", "received", "good", "broken", "missing", "relabelled"] as const;
  if (figures.some((f) => a[f] !== b[f]) || a.byPlace.size !== b.byPlace.size) return false;
  const right = [...b.byPlace];

  return [...a.byPlace].every(([place, n], i) => right[i]![0] === place && right[i]![1] === n);
}

/** A LINE AS IT WAS COUNTED — what each page turns into its own request. */
export interface CountedLine {
  itemId: bigint;
  received: bigint;
  broken: bigint;
  brokenNote: string;
  missingNote: string;
  placements: { placementId: bigint; quantity: bigint }[];
  /** `yyyy-mm-dd`, "" = none. */
  expiresOn: string;
  /** The broken units' photo's document, "" = none. */
  brokenPhotoFile: string;
}

// Only called once every line is ready, so every number here is one the handler accepts. A note — and the broken units'
// photo — is sent only beside a row it can belong to.
export function countedLine(item: BoxItem, draft: LineDraft, st: LineState): CountedLine {
  return {
    itemId: item.id,
    received: st.received,
    broken: st.broken,
    brokenNote: st.broken > 0n ? draft.brokenNote.trim() : "",
    missingNote: st.missing > 0n ? draft.missingNote.trim() : "",
    placements:
      st.good > 0n
        ? st.rows
            .filter((row) => row.effective > 0n && row.place !== "")
            .map((row) => ({ placementId: BigInt(row.place), quantity: row.effective }))
        : [],
    // On the batch the good units mint; a line with none mints no batch, so its date has nowhere to land and is not sent.
    expiresOn: st.good > 0n ? draft.expiresOn : "",
    // On the line's broken row; a line with none writes no such row, so its photo is not sent.
    brokenPhotoFile: st.broken > 0n ? keptPhoto(draft.brokenPhoto) : "",
  };
}
