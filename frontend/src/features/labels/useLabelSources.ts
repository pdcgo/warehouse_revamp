import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { cameFrom } from "../../lib/cameFrom";
import { LABELS_MAX_SOURCES } from "./labelSet";
import type { SourceId } from "./labelSet";

// THE TRANSACTIONS ON THE PRINT — the address's `?ids=503,502`, one address for one or several (the-labels-have-one-address).
// Every id once, in order; anything that is not a whole number — or one after a `prefix` the page knows — is dropped; past
// LABELS_MAX_SOURCES the rest are left off.
function idsOf(search: string, prefix: string): SourceId[] {
  const parts = (new URLSearchParams(search).get("ids") ?? "").split(",");
  const ids: SourceId[] = [];
  for (const part of parts) {
    if (ids.length >= LABELS_MAX_SOURCES) break;
    const p = part.trim();
    const kind = prefix !== "" && p.startsWith(prefix) ? prefix : "";
    const digits = p.slice(kind.length);
    if (!/^\d+$/.test(digits)) continue;
    const number = BigInt(digits);
    const id = `${kind}${number}`;
    if (number > 0n && !ids.includes(id)) ids.push(id);
  }

  return ids;
}

export interface LabelSources {
  ids: SourceId[];
  add: (id: SourceId) => void;
  /** The last one stays: a print of nothing is not a page. */
  remove: (id: SourceId) => void;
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
  prefix = "",
}: {
  /** The labels' address for these ids. */
  pathOf: (ids: SourceId[]) => string;
  /** One transaction's own page. */
  pageOf: (id: SourceId) => string;
  listPath: string;
  /** What a second kind's ids start with, on a page that prints two (SourceId). */
  prefix?: string;
}): LabelSources {
  const location = useLocation();
  const navigate = useNavigate();
  const [ids, setIds] = useState<SourceId[]>(() => idsOf(location.search, prefix));
  // Read once: the address changes as they are added, and the way back must not change with it.
  const [openedFrom] = useState(() => cameFrom(location));

  // The address follows, replaced, carrying the way back.
  const change = (next: SourceId[]) => {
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
