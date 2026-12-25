import { expect, waitFor, within } from "storybook/test";

import { fillIn } from "../inputs/fillInStory";

// WHAT A LIST'S SEARCH MARKS (a-search-marks-what-it-found) — read the same way on every list.

/** What is marked in an element, in reading order. */
export const marksIn = (root: HTMLElement) => [...root.querySelectorAll("mark")].map((mark) => mark.textContent);

/**
 * Searches a list for `term`, then the row — one the search leaves on screen — marks exactly `marks`. The list draws its
 * rows again as the search settles, so the row is read afresh each time.
 */
export async function searchMarks(
  canvasElement: HTMLElement,
  { search, term, row, marks }: { search: string; term: string; row: string; marks: string[] },
): Promise<void> {
  const canvas = within(canvasElement);
  await fillIn(canvas.getByTestId(search), term);
  await waitFor(() => expect(marksIn(canvas.getByTestId(row))).toEqual(marks), { timeout: 4000 });
}
