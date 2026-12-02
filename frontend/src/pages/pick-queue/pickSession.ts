import { useState } from "react";

// THE PICK STATION'S SESSION — *N dikemas sesi ini* and *Baru saja dikemas* (the-pick-station-prototype-is-accepted:
// "counts until the browser tab closes (kept through a reload)"). Kept in the TAB's sessionStorage, one list per
// warehouse, so a reload or a trip to an order's pick page and back keeps it, a new tab starts at 0, and switching to
// another warehouse never shows this one's picks. Nothing of it is on the server: the orders' own history is the record.

/** One order packed in this session — newest first in *Baru saja dikemas*. */
export interface StationPick {
  id: bigint;
  ref: string;
  shopId: bigint;
  channelId: bigint;
  atUnix: bigint;
  forced: boolean;
}

/** The sessionStorage key of a warehouse's station session — exported for the stories that seed or clear it. */
export function pickSessionKey(warehouseId: bigint): string {
  return `warehouse_revamp.pickStation.${warehouseId}`;
}

interface Stored {
  id: string;
  ref: string;
  shopId: string;
  channelId: string;
  atUnix: string;
  forced: boolean;
}

/** The warehouse's session as this tab kept it; [] when there is none or it cannot be read. */
export function readPickSession(warehouseId: bigint): StationPick[] {
  try {
    const raw = sessionStorage.getItem(pickSessionKey(warehouseId));
    if (!raw) return [];

    return (JSON.parse(raw) as Stored[]).map((pick) => ({
      id: BigInt(pick.id),
      ref: pick.ref,
      shopId: BigInt(pick.shopId),
      channelId: BigInt(pick.channelId),
      atUnix: BigInt(pick.atUnix),
      forced: pick.forced,
    }));
  } catch {
    return [];
  }
}

/** Writes the warehouse's session (a story seeds one with it too). */
export function writePickSession(warehouseId: bigint, session: StationPick[]) {
  const stored: Stored[] = session.map((pick) => ({
    id: pick.id.toString(),
    ref: pick.ref,
    shopId: pick.shopId.toString(),
    channelId: pick.channelId.toString(),
    atUnix: pick.atUnix.toString(),
    forced: pick.forced,
  }));

  try {
    sessionStorage.setItem(pickSessionKey(warehouseId), JSON.stringify(stored));
  } catch {
    // A full or refused storage loses the list after a reload, not the move — the order's history has it.
  }
}

/**
 * The station's session for one warehouse: the list, newest first, and `add` for an order just packed. An order packed
 * again in the same session (handed back, packed again) moves to the top rather than counting twice.
 */
export function usePickSession(warehouseId: bigint): { session: StationPick[]; add: (pick: StationPick) => void } {
  const [session, setSession] = useState<StationPick[]>(() => readPickSession(warehouseId));

  function add(pick: StationPick) {
    setSession((prev) => {
      const next = [pick, ...prev.filter((p) => p.id !== pick.id)];
      writePickSession(warehouseId, next);

      return next;
    });
  }

  return { session, add };
}
