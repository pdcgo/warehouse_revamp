// THE LABELS THIS DEVICE PRINTED IN THE LAST 24 HOURS (owner, 2026-12-02: *"simpan resi yang sudah klik cetak … kasih
// keterangan disimpan berapa lama"*, a-printed-label-is-remembered-for-a-day) — each order whose label went to the
// printer, with when, per warehouse. It marks the label *Sudah dicetak*, and an order printed in that time opens UNTICKED.
//
// A DAY, ON THE DEVICE — not one session: a session ends when the tab closes, and the print page is opened in a new tab
// from the list several times a shift, so it would forget a print made an hour earlier. A day covers a shift and the
// night after it; by the next day those orders have moved on. Browser storage, so it can be missing or refuse — the page
// then marks nothing and ticks everything, as before.

export const PRINTED_KEY = "print-receipts.printed.v1";
/** How long a print is remembered — said on the page in hours (`PRINTED_HOURS`). */
export const PRINTED_HOURS = 24;
const PRINTED_TTL_MS = PRINTED_HOURS * 60 * 60 * 1000;

/** order id → when its label went to the printer, ms since the epoch. */
export type PrintedMap = Map<string, number>;

type Stored = Record<string, Record<string, number>>;

function read(): Stored {
  try {
    const raw = window.localStorage.getItem(PRINTED_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? (parsed as Stored) : {};
  } catch {
    return {};
  }
}

/** Only the prints younger than a day, and only well-formed ones. */
function fresh(entries: Record<string, number> | undefined, now: number): PrintedMap {
  const map: PrintedMap = new Map();
  for (const [id, at] of Object.entries(entries ?? {})) {
    if (/^\d+$/.test(id) && typeof at === "number" && Number.isFinite(at) && now - at < PRINTED_TTL_MS && at <= now + 60_000) {
      map.set(id, at);
    }
  }
  return map;
}

/** This warehouse's prints of the last day. */
export function loadPrinted(teamId: bigint | undefined, now = Date.now()): PrintedMap {
  if (teamId === undefined) return new Map();
  return fresh(read()[teamId.toString()], now);
}

/**
 * Remember these orders as printed now — and let go of every print older than a day, every warehouse's. Returns this
 * warehouse's prints as they now stand.
 */
export function savePrinted(teamId: bigint, orderIds: string[], now = Date.now()): PrintedMap {
  const stored = read();
  const next: Stored = {};
  for (const [team, entries] of Object.entries(stored)) {
    const kept = fresh(entries, now);
    if (kept.size > 0) next[team] = Object.fromEntries(kept);
  }
  const mine = new Map(Object.entries(next[teamId.toString()] ?? {}));
  for (const id of orderIds) mine.set(id, now);
  next[teamId.toString()] = Object.fromEntries(mine);

  try {
    window.localStorage.setItem(PRINTED_KEY, JSON.stringify(next));
  } catch {
    // Storage refused — the marks still hold for this visit.
  }
  return mine;
}
