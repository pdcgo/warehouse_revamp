import { useEffect, useRef, useState } from "react";
import type { MouseEvent, PointerEvent } from "react";

import { aLayerIsOpen } from "./useActiveRow";

/** Held this long, Shift has started the range before it is let go — longer than a capital letter or a scanner's Shift. */
const STARTS_MS = 120;
/** Held longer than this while pulled, letting Shift go ends the range; shorter is a tap, and the range goes on. */
const TAP_MS = 400;

/** Where Shift writes capitals — there only a Shift pressed and let go alone starts a range. */
const TYPED_IN =
  'textarea, [contenteditable="true"], input:not([type="checkbox"]):not([type="radio"]):not([type="button"])';

/** The keys that only scroll the page — a range goes on over them. */
const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End"]);

const isTyping = () => document.activeElement?.matches(TYPED_IN) ?? false;

const rowIdOf = (target: EventTarget | null) =>
  (target instanceof Element ? target.closest("tr[data-row-id]")?.getAttribute("data-row-id") : null) ?? null;

interface Range {
  /** The row it was started on. */
  from: string;
  /** The row the pointer is on. */
  to: string;
}

/**
 * A RANGE OF ROWS, FROM A PRESS OF SHIFT — the row under the pointer is ticked, and pulled down or up every row it passes,
 * the mouse's button pressed or not. ONLY THE RANGE IS TICKED: what was ticked before goes, and so do the rows it is pulled
 * back from.
 *
 * SHIFT IS NOT HELD: the wheel does not scroll a page down while it is. A tap starts the range, the page scrolls freely under
 * it (the row that comes under the pointer is reached), and a click or another tap ends it — or any key that does not scroll.
 * Held and pulled all the same, it ends as Shift is let go. The ticks stay, the outline round the range (`rangeRow`) goes.
 *
 * SHIFT + CLICK runs the range at once from the TOPMOST row ticked to the row clicked. A click with Shift down, or one that
 * ends a range, opens no cell, no order and no menu.
 *
 * Spread `bodyProps` on the `Table.Body`; every row carries its id as `data-row-id`.
 */
export function useShiftRange(ids: string[], selected: Set<string>, setSelected: (ids: Set<string>) => void) {
  const [range, setRange] = useState<Range | null>(null);
  // What the listeners read — the newest list, ticks and range, not the ones of the render they were made in.
  const now = useRef({ ids, selected, range, setSelected });
  now.current = { ids, selected, range, setSelected };

  const hold = useRef<{
    /** The row under the pointer, and where the pointer is — a scroll moves the rows under it. */
    over: string | null;
    x: number;
    y: number;
    body: Element | null;
    /** When Shift went down — undefined once that press has done something else. */
    since: number | undefined;
    timer: number | undefined;
    /** What was ticked before this range — Shift + click starts from the topmost of them. */
    before: Set<string>;
  }>({ over: null, x: 0, y: 0, body: null, since: undefined, timer: undefined, before: new Set() }).current;

  function draw(next: Range) {
    const list = now.current.ids;
    const [a, z] = [list.indexOf(next.from), list.indexOf(next.to)].sort((x, y) => x - y) as [number, number];
    if (a === -1) return;
    const ticked = new Set(list.slice(a, z + 1));
    now.current = { ...now.current, range: next, selected: ticked };
    setRange(next);
    now.current.setSelected(ticked);
  }

  function start() {
    if (hold.over === null || now.current.range !== null || aLayerIsOpen()) return;
    // A key pressed draws the focus ring round what was clicked last (a tab, a box) — the person is at the table now.
    if (!isTyping() && document.activeElement instanceof HTMLElement) document.activeElement.blur();
    hold.before = now.current.selected;
    draw({ from: hold.over, to: hold.over });
  }

  function pullTo(id: string | null | undefined) {
    const current = now.current.range;
    if (id && current !== null && current.to !== id) draw({ from: current.from, to: id });
  }

  function letShiftGo() {
    window.clearTimeout(hold.timer);
    hold.since = undefined;
  }

  function end() {
    letShiftGo();
    now.current = { ...now.current, range: null };
    setRange(null);
  }

  // The newest of each, for listeners set once.
  const act = useRef({ start, pullTo, letShiftGo, end });
  act.current = { start, pullTo, letShiftGo, end };

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key !== "Shift") {
        // A capital letter, a shortcut, a scanner — that Shift was not for a range.
        act.current.letShiftGo();
        if (now.current.range !== null && !SCROLL_KEYS.has(e.key)) act.current.end();
        return;
      }
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
      if (now.current.range !== null) {
        act.current.end();
        return;
      }
      hold.since = performance.now();
      window.clearTimeout(hold.timer);
      hold.timer = window.setTimeout(() => !isTyping() && act.current.start(), STARTS_MS);
    };

    const up = (e: KeyboardEvent) => {
      if (e.key !== "Shift" || hold.since === undefined) return;
      const held = performance.now() - hold.since;
      act.current.letShiftGo();
      const current = now.current.range;
      if (current === null) act.current.start();
      else if (held > TAP_MS && current.from !== current.to) act.current.end();
    };

    // The page moved and the pointer did not: the row now under it, or the list's last (first) one once it is scrolled past.
    const scroll = () => {
      if (now.current.range === null || hold.body === null) return;
      const box = hold.body.getBoundingClientRect();
      const list = now.current.ids;
      const under = rowIdOf(document.elementFromPoint(hold.x, hold.y));
      act.current.pullTo(under ?? (hold.y > box.bottom ? list[list.length - 1] : hold.y < box.top ? list[0] : null));
    };

    // A click anywhere else, or another window, ends it too.
    const away = () => {
      act.current.letShiftGo();
      if (now.current.range !== null) act.current.end();
    };

    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("click", away);
    window.addEventListener("blur", away);
    return () => {
      window.clearTimeout(hold.timer);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("click", away);
      window.removeEventListener("blur", away);
    };
  }, [hold]);

  const bodyProps = {
    onPointerMove: (e: PointerEvent) => {
      hold.over = rowIdOf(e.target);
      hold.x = e.clientX;
      hold.y = e.clientY;
      hold.body = e.currentTarget;
      pullTo(hold.over);
    },
    onPointerLeave: () => {
      hold.over = null;
    },
    // A press with Shift down would select the text from the last click to this one.
    onMouseDown: (e: MouseEvent) => {
      if (e.shiftKey) e.preventDefault();
    },
    onClickCapture: (e: MouseEvent) => {
      const current = now.current.range;
      if (!e.shiftKey && current === null) return;
      e.stopPropagation();
      e.preventDefault();

      const id = rowIdOf(e.target);
      // Shift + click, not a pull that ends here: from the topmost tick.
      if (e.shiftKey && id !== null && (current === null || current.from === current.to)) {
        const before = current === null ? now.current.selected : hold.before;
        const top = now.current.ids.find((row) => before.has(row));
        draw({ from: top ?? id, to: id });
      }
      end();
    },
  };

  /** Where a row stands in the range — its outline's part; undefined outside it, or with no range going on. */
  function placeOf(id: string): { first: boolean; last: boolean } | undefined {
    if (range === null) return undefined;
    const [a, z] = [ids.indexOf(range.from), ids.indexOf(range.to)].sort((x, y) => x - y) as [number, number];
    const at = ids.indexOf(id);
    if (a === -1 || at < a || at > z) return undefined;
    return { first: at === a, last: at === z };
  }

  return { bodyProps, placeOf };
}
