import { useState } from "react";

import { rpcError } from "../../../api/clients";
import { draftOf, lostAfterBroken, surplusOf } from "../../../features/opname/adapt";
import { useCountOpnameRow, useMarkOpnameRowCounted } from "../../../features/opname/queries";
import { OpnameDraftType, type OpnameRow, OpnameRowStatus } from "../../../gen/warehouse/inventory/v1/opname_pb";

/** The count box opens at a real 0 — an empty place on the rack is sent as it is. */
const START = "0";

/** The first digit typed takes the 0's place, whichever side of it the caret stood: 4 is 4, never 04 or 40. */
function overTheStart(before: string, next: string): string {
  return before === START && next.length === 2 && next.includes(START) ? next.replace(START, "") : next;
}

/**
 * COUNTING ONE ROW — what is typed, what the system answers, and the two acts, the same on a desktop
 * and on a phone. The four steps (opname.md §How Staff Work On Session, a-row-is-marked-counted-after-its-drafts):
 *
 *   1. count BLIND — the book figure is not on the screen, nor in the answer that fills it (a-count-is-blind-then-
 *      revealed). Sellable units only: a torn one comes off the rack (a-count-is-of-sellable-units).
 *   2. REVEALED — expected, counted, the difference. One recount, which replaces the count (a-row-keeps-only-its-latest-count).
 *   3. the DRAFTS — short: the system's lost, and how many of those are broken; over: the system's surplus. Every draft
 *      needs its reason (a-difference-needs-its-reason-on-the-draft, a-short-rack-gets-a-lost-draft-from-the-system).
 *   4. MARK COUNTED — read-only after, until the admin sends it back (a-counted-row-is-read-only-until-sent-back).
 */
export function useCountRow(row: OpnameRow, teamId: bigint) {
  const count = useCountOpnameRow();
  const mark = useMarkOpnameRowCounted();

  const [typed, setTyped] = useState(START);
  const [recounting, setRecounting] = useState(false);
  const [broken, setBroken] = useState("");
  const [brokenNote, setBrokenNote] = useState("");
  const [lostNote, setLostNote] = useState(draftOf(row, OpnameDraftType.LOST)?.note ?? "");
  const [surplusNote, setSurplusNote] = useState(draftOf(row, OpnameDraftType.SURPLUS)?.note ?? "");
  const [error, setError] = useState("");

  const counted = row.status === OpnameRowStatus.COUNTED;
  const brokenN = broken === "" ? 0n : BigInt(broken);
  const lost = row.revealed ? lostAfterBroken(row, brokenN) : 0n;
  const surplus = row.revealed ? surplusOf(row) : 0n;
  const missingReason =
    (brokenN > 0n && brokenNote.trim() === "") ||
    (lost > 0n && lostNote.trim() === "") ||
    (surplus > 0n && surplusNote.trim() === "");

  return {
    counted,
    /** The count box is up: nothing sent yet, or the one recount. */
    counting: !counted && (!row.revealed || recounting),
    /** The count is in and its reasons are being written. */
    explaining: row.revealed && !counted && !recounting,
    canRecount: row.revealed && !counted && !row.recounted && !recounting,
    short: row.revealed && row.systemStockCount > row.recountedStockCount,
    typed,
    setTyped: (next: string) => setTyped((before) => overTheStart(before, next)),
    recounting,
    startRecount: () => setRecounting(true),
    stopRecount: () => {
      setRecounting(false);
      setTyped(START);
    },
    broken,
    setBroken,
    brokenN,
    brokenNote,
    setBrokenNote,
    lost,
    lostNote,
    setLostNote,
    surplus,
    surplusNote,
    setSurplusNote,
    missingReason,
    error,
    submitting: count.isPending,
    submit: () => {
      if (typed === "") return;
      setError("");
      count.mutate(
        { teamId, rowId: row.id, count: BigInt(typed) },
        {
          onSuccess: () => {
            setTyped(START);
            setRecounting(false);
          },
          onError: (err) => setError(rpcError(err)),
        },
      );
    },
    marking: mark.isPending,
    markCounted: () => {
      if (missingReason) return;
      setError("");
      mark.mutate(
        {
          teamId,
          rowId: row.id,
          brokenCount: brokenN,
          brokenNote: brokenN > 0n ? brokenNote.trim() : "",
          lostNote: lost > 0n ? lostNote.trim() : "",
          surplusNote: surplus > 0n ? surplusNote.trim() : "",
        },
        { onError: (err) => setError(rpcError(err)) },
      );
    },
  };
}

export type CountRow = ReturnType<typeof useCountRow>;
