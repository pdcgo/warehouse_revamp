import { expect, waitFor, within } from "storybook/test";

// STORY-ONLY — waiting for a part of the page to be drawn. Imported by `*.stories.tsx` and story kits only.

/**
 * WAITS UNTIL `testId` IS DRAWN in `container` and answers it — the page a story opens, or the one a save or a link
 * goes to. Use it instead of `findByTestId(…, {}, { timeout })` for a whole page's draw.
 *
 * A `findBy…` that misses builds its error, a dump of the WHOLE page, on every miss — each DOM change and every 50 ms.
 * On a busy full run those dumps held back the very draw it waited for: the restock page after Buat missed its 4 s find
 * (#484) and an empty list its 3 s one (#482). Asking `queryByTestId` costs nothing while it misses. The wait is long
 * (8 s) because a page's first draw on a loaded PC is seconds, not a frame; vitest's 15 s per story still bounds it.
 */
export async function drawn(container: HTMLElement, testId: string, timeout = 8000): Promise<HTMLElement> {
  await waitFor(() => expect(within(container).queryByTestId(testId)).not.toBeNull(), { timeout });

  return within(container).getByTestId(testId);
}
