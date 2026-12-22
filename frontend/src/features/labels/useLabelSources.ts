import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { cameFrom } from "../../lib/cameFrom";
import { LABELS_MAX_SOURCES } from "./labelSet";

// THE TRANSACTIONS ON THE PRINT — the address's `?ids=503,502`, one address for one or several (the-labels-have-one-address).
// Every id once, in order; anything that is not a whole number is dropped; past LABELS_MAX_SOURCES the rest are left off.
function idsOf(search: string): bigint[] {
  const parts = (new URLSearchParams(search).get("ids") ?? "").split(",");
  const ids: bigint[] = [];
  for (const part of parts) {
    if (ids.length >= LABELS_MAX_SOURCES) break;
    const p = part.trim();
    if (!/^\d+$/.test(p)) continue;
    const id = BigInt(p);
    if (id > 0n && !ids.includes(id)) ids.push(id);
  }

  return ids;
}

export interface LabelSources {
  ids: bigint[];
  add: (id: bigint) => void;
  /** The last one stays: a print of nothing is not a page. */
  remove: (id: bigint) => void;
  /**
   * EVERY WAY OUT GOES WHERE THE PAGE WAS OPENED (a-form-returns-where-it-was-opened) — the list with its filters, or a
   * transaction's page; reached by a link, the transaction's page, or the list for several.
   */
  backTo: string;
}

/** What is on the print, read from the address and written back to it as they go on and off — so a refresh prints the same. */
export function useLabelSources({
  pathOf,
  pageOf,
  listPath,
}: {
  /** The labels' address for these ids. */
  pathOf: (ids: bigint[]) => string;
  /** One transaction's own page. */
  pageOf: (id: bigint) => string;
  listPath: string;
}): LabelSources {
  const location = useLocation();
  const navigate = useNavigate();
  const [ids, setIds] = useState<bigint[]>(() => idsOf(location.search));
  // Read once: the address changes as they are added, and the way back must not change with it.
  const [openedFrom] = useState(() => cameFrom(location));

  // The address follows, replaced, carrying the way back.
  const change = (next: bigint[]) => {
    setIds(next);
    navigate(pathOf(next), {
      replace: true,
      preventScrollReset: true,
      state: openedFrom ? { from: openedFrom } : undefined,
    });
  };

  return {
    ids,
    add: (id) => {
      if (!ids.includes(id) && ids.length < LABELS_MAX_SOURCES) change([...ids, id]);
    },
    remove: (id) => {
      if (ids.length > 1) change(ids.filter((x) => x !== id));
    },
    backTo: openedFrom ?? (ids.length === 1 ? pageOf(ids[0]!) : listPath),
  };
}
