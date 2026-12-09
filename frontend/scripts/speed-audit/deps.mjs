// THE DEPENDENCY PASS'S READING OF ONE HELD LOAD (run.mjs onePass) — a pure function, so it can be checked on numbers
// without a browser.
//
// A request "waits on" the held one when holding that answer back by D ms made it start at least D/2 later. But nothing
// can wait on an answer that has not come: a request that moved that much although it started BEFORE the held answer
// arrived was moved by something else — the whole load was slow (a busy machine: a full run's Go or Storybook step
// beside the audit), and every link that load reads is noise. run.mjs re-runs such a load, and keeps only the possible
// links of one that stays slow. Backlog #323: run 20261208-201214 read order create 4·3 deep from 25 such links (the
// warehouses' TeamList, started at 489 ms, "waited on" WarehouseReceivingStatus, started at 584 ms); its chain is 2.
//
// "Before the held answer" is read by ORDER — a request's `seq` (it started) against the held request's `seq_end` (it
// finished), one counter in the order run.mjs saw them — never by the held request's timing: Playwright restarts a
// request's timing when its route lets it go, so a held request's `end` counts the hold twice (order create's held
// TeamList "answered" at 2534 ms although it finished at 1488, and WarehouseReceivingStatus, fired from that answer at
// 1503, would read as early). tools/san reads the same rule on the reference load (audit_frontend_measure.go,
// waitedPossible), where nothing is held and the timings hold.

/**
 * heldMoves reads one held load against the reference load.
 *
 * @param {{start: number}[]} refReqs the reference load's requests
 * @param {string[]} refKeys their occurrence keys (method, body, nth)
 * @param {number} t the held request's index in the reference load
 * @param {{start: number, seq: number, seq_end: number}[]} heldReqs the held load's requests, with the order each
 *   started (seq) and finished (seq_end) in
 * @param {string[]} heldKeys their occurrence keys
 * @param {number} D how long the answer was held, ms
 * @returns {{moved: number[], early: number[]}} the reference indices that started at least D/2 later (the links),
 *   and those of them that started before the held answer came — a slow load, not a wait. A held request that never
 *   fired (or never finished) in the held load leaves nothing to wait on: every move is early.
 */
export function heldMoves(refReqs, refKeys, t, heldReqs, heldKeys, D) {
  const at = new Map(heldKeys.map((k, i) => [k, i]));
  const h = at.get(refKeys[t]);
  const answered = h === undefined ? Infinity : heldReqs[h].seq_end;
  const moved = [];
  const early = [];

  refKeys.forEach((k, i) => {
    if (i === t) return;

    const j = at.get(k);
    if (j === undefined || heldReqs[j].start - refReqs[i].start < D / 2) return;

    moved.push(i);
    if (!(heldReqs[j].seq > answered)) early.push(i);
  });

  return { moved, early };
}
