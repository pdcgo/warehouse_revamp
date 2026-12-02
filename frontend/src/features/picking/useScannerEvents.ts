import { useEffect, useRef } from "react";

/** A scanner types faster than this between keys; a person types slower. Past it, what was gathered is dropped. */
const SCAN_GAP_MS = 100;
/** The shortest code taken as a scan. */
const SCAN_MIN_LENGTH = 2;

/** Whether the key landed in a field somebody types into — a scan is never read out of one. */
function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

// A HANDHELD SCANNER, HEARD WITHOUT A FIELD (owner: *"untuk scan tidak perlu input, dia check lewat event scan otomatis"*,
// a-product-is-fulfilled-by-scan-or-by-hand). A scanner is a keyboard: it types the code in a burst and presses Enter.
// So the page listens to the whole window — whatever is focused, a button included — gathers the characters that come
// in a burst, and hands the code over on Enter. Nothing has to be clicked or focused first.
//
//   a burst      keys under SCAN_GAP_MS apart are one code; a slower key starts the code again, so a person's stray
//                typing does not build into a scan
//   Enter        hands the gathered code over (SCAN_MIN_LENGTH or more) and swallows the Enter — so the button the
//                crew last pressed is not pressed again by the scanner's Enter
//   a field      a key typed into an input, a textarea or a select is that field's, never a scan
//   modifiers    Ctrl / Alt / Meta combinations are shortcuts, not codes
export function useScannerEvents(onScan: (code: string) => void, enabled: boolean) {
  const handler = useRef(onScan);
  handler.current = onScan;

  useEffect(() => {
    if (!enabled) return;

    let buffer = "";
    let last = 0;

    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditable(event.target)) return;

      const now = Date.now();

      if (event.key === "Enter") {
        const code = now - last <= SCAN_GAP_MS ? buffer.trim() : "";
        buffer = "";
        if (code.length >= SCAN_MIN_LENGTH) {
          event.preventDefault();
          event.stopPropagation();
          handler.current(code);
        }
        return;
      }

      if (event.key.length !== 1) return;
      if (now - last > SCAN_GAP_MS) buffer = "";
      buffer += event.key;
      last = now;
    };

    // CAPTURED, so the code is read before a focused button sees the Enter.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [enabled]);
}
