import { waitFor, within } from "storybook/test";

// STORY-ONLY — waiting for a part of the page to be drawn. Imported by `*.stories.tsx` and story kits only.

/**
 * WAITS UNTIL `testId` IS DRAWN in `container` and answers it — the page a story opens, or the one a save or a link
 * goes to. Use it instead of `findByTestId(…, {}, { timeout })` for a whole page's draw.
 *
 * A `findBy…` that misses builds its error, a dump of the WHOLE page, on every miss — each DOM change and every 50 ms.
 * On a busy full run those dumps held back the very draw it waited for: the restock page after Buat missed its 4 s find
 * (#484) and an empty list its 3 s one (#482). Asking `queryByTestId` costs nothing while it misses. The wait is long
 * (8 s) because a page's first draw on a loaded PC is seconds, not a frame; vitest's 15 s per story still bounds it.
 *
 * A MISS SAYS WHICH WAIT MISSED (#488): the error names the test id and, in ONE short line, what IS drawn — never the
 * page's dump, which is what this wait exists to avoid — and its stack starts at the story's line, so a red in a file
 * with several `drawn` waits points at the one that missed.
 */
export async function drawn(container: HTMLElement, testId: string, timeout = 8000): Promise<HTMLElement> {
  // Taken HERE, before the first await, while the story's frame is still on the stack: once the wait runs, every frame
  // is a timer's. V8 (the stories' Chromium) also drops this function's own frame, so the top one is the story's line.
  const caller = new Error();
  (Error as CaptureStack).captureStackTrace?.(caller, drawn);

  await waitFor(
    () => {
      if (within(container).queryByTestId(testId) === null) throw NOT_YET;
    },
    {
      timeout,
      onTimeout: () => missed(`"${testId}" was not drawn in ${timeout} ms — on screen: ${onScreen(container)}`, caller),
    },
  );

  return within(container).getByTestId(testId);
}

type CaptureStack = { captureStackTrace?: (target: object, below?: (...args: never[]) => unknown) => void };

// Thrown on every check that misses: one error made once, so a miss costs nothing to say. Only the timeout's is read.
const NOT_YET = new Error("not drawn yet");

/** The error a miss throws: its message, on the stack taken where the story called `drawn`. */
function missed(message: string, caller: Error): Error {
  const miss = new Error(message);
  miss.stack = `Error: ${message}\n${(caller.stack ?? "").replace(/^Error\n/, "")}`;

  return miss;
}

const SHOWN_IDS = 4;

/** What IS drawn, in one short line: the outermost test ids (each names a part), or the first words when none is. */
function onScreen(container: HTMLElement): string {
  const outermost = [...container.querySelectorAll<HTMLElement>("[data-testid]")].filter((el) => {
    const up = el.parentElement?.closest("[data-testid]");

    return !up || up === container || !container.contains(up);
  });
  if (outermost.length > 0) {
    const ids = outermost.slice(0, SHOWN_IDS).map((el) => clip(el.dataset.testid ?? "", 48));
    const more = outermost.length > SHOWN_IDS ? ` (+${outermost.length - SHOWN_IDS} more)` : "";

    return `test ids ${ids.join(", ")}${more}`;
  }
  const words = (container.textContent ?? "").replace(/\s+/g, " ").trim();

  return words ? `no test id, text "${clip(words, 80)}"` : "nothing";
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
