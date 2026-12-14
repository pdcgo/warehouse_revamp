// WHAT THE PAGE ITSELF TELLS THE RECORD (the-browser-records-and-exports-its-own-spans): a click, a browser error, and
// the tab going away. Installed once by start.ts on the web app and on each extension page; no click add-on, no
// zone.js (point 6).
import { leave, recordBrowserError, recordClick } from "./recorder";

/** Something a click can land on: an element, which knows its nearest ancestor (or itself) matching a selector. */
interface Closest {
  closest?: (selector: string) => { getAttribute(name: string): string | null } | null;
}

/**
 * The test id a click is named by: the `data-testid` of the clicked element or its nearest ancestor holding one —
 * never its text. None at all = the click is not recorded (⚠ my spec, in the decision).
 */
export function testIdOf(target: EventTarget | null): string | undefined {
  const closest = (target as Closest | null)?.closest;
  if (typeof closest !== "function") {
    return undefined;
  }

  const id = closest.call(target, "[data-testid]")?.getAttribute("data-testid");

  return id === null || id === undefined || id === "" ? undefined : id;
}

/** The two event sources the listeners need — the page's document and window (a test passes fakes). */
export interface PageEvents {
  doc: Pick<Document, "addEventListener" | "visibilityState">;
  win: Pick<Window, "addEventListener">;
}

/**
 * Installs the page's listeners:
 *   - a click anywhere (capture phase, so a component stopping the event does not hide it) → `click` on the visit;
 *   - a window error, an unhandled rejection → `exception` on the visit, with its message and stack;
 *   - the tab hidden (`visibilitychange`) or closed (`pagehide`) → the visit ends and is sent then.
 */
export function listen({ doc, win }: PageEvents): void {
  doc.addEventListener(
    "click",
    (event) => {
      const id = testIdOf(event.target);
      if (id !== undefined) {
        recordClick(id);
      }
    },
    { capture: true },
  );

  win.addEventListener("error", (event) => {
    recordBrowserError((event as ErrorEvent).error ?? (event as ErrorEvent).message);
  });
  win.addEventListener("unhandledrejection", (event) => {
    recordBrowserError((event as PromiseRejectionEvent).reason);
  });

  doc.addEventListener("visibilitychange", () => {
    if (doc.visibilityState === "hidden") {
      leave();
    }
  });
  win.addEventListener("pagehide", () => {
    leave();
  });
}
