import { useEffect, useState } from "react";

// What opens over the list — a row's ⋯ menu, its status popup, and every dialog or drawer an action opens.
const OPEN_LAYER = ["menu", "popover", "dialog", "select"]
  .map((scope) => `[data-scope="${scope}"][data-part="content"][data-state="open"]`)
  .join(", ");

/** Whether a menu, a popup or a dialog is open over the list. */
export const aLayerIsOpen = () => document.querySelector(OPEN_LAYER) !== null;

/**
 * THE ACTIVE LINE — the order whose ⋯ was opened last (drawn by `ACTIVE_ROW`, which marks its row `data-active`).
 *
 * A click outside that row lets it go. A click while something is open over the list does not: it is in the menu or the
 * dialog, or it only closes it — so the row is still marked once its menu, or the dialog opened from it, is closed. What is
 * open is read as the press goes down, because by the click a menu has already closed.
 */
export function useActiveRow() {
  const [active, setActive] = useState<bigint | null>(null);
  const on = active !== null;

  useEffect(() => {
    if (!on) return;
    let pressedOverALayer = false;

    const press = () => {
      pressedOverALayer = aLayerIsOpen();
    };
    const click = (e: MouseEvent) => {
      const closing = pressedOverALayer;
      pressedOverALayer = false;
      if (closing || aLayerIsOpen()) return;
      if (e.target instanceof Element && e.target.closest("tr[data-active]")) return;
      setActive(null);
    };

    // On the window and in the capture phase: before a menu or a dialog hears the same press and closes, and past every
    // stopPropagation of the page.
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("pointerdown", press, true);
      window.removeEventListener("click", click, true);
    };
  }, [on]);

  return [active, setActive] as const;
}
