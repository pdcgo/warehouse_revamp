import { useEffect, useRef } from "react";
import type { MouseEvent, PointerEvent } from "react";

/** How long a press is held before it counts — a phone's own long press. */
const HOLD_MS = 450;
/** How far the finger may drift and still be holding; past it, it is scrolling. */
const DRIFT_PX = 10;

/**
 * PRESS AND HOLD — spread on the block that answers it. The click that ends a hold is swallowed, so a block that opens
 * something on a tap does not open it too. The phone's own long press (its context menu, the text selection) is turned off
 * on the block. Nothing is spread when there is nothing to hold for.
 */
export function useHold(onHold: (() => void) | undefined) {
  const timer = useRef<number>();
  const from = useRef({ x: 0, y: 0 });
  const held = useRef(false);
  const cancel = () => window.clearTimeout(timer.current);

  useEffect(() => cancel, []);

  if (!onHold) return {};

  return {
    // A new press forgets the last hold — in the capture phase, so one on a control that keeps its press to itself (the
    // card's tick box) does too: a phone often sends no click after a hold, and the next tap was swallowed in its place.
    onPointerDownCapture: () => {
      held.current = false;
    },
    onPointerDown: (e: PointerEvent) => {
      if (e.button !== 0) return;
      from.current = { x: e.clientX, y: e.clientY };
      cancel();
      timer.current = window.setTimeout(() => {
        held.current = true;
        navigator.vibrate?.(10);
        onHold();
      }, HOLD_MS);
    },
    onPointerMove: (e: PointerEvent) => {
      if (Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > DRIFT_PX) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onContextMenu: (e: MouseEvent) => e.preventDefault(),
    onClickCapture: (e: MouseEvent) => {
      if (!held.current) return;
      held.current = false;
      e.stopPropagation();
      e.preventDefault();
    },
    style: { userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" } as const,
  };
}
