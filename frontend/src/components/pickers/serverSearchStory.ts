import { expect, screen, waitFor } from "storybook/test";

import { fillIn } from "../inputs/fillInStory";

// STORY-ONLY — a word searched in a picker that asks the SERVER, and its answer. Imported by `*.stories.tsx` only.

/** The options the list draws now, read afresh on every call — `getAllByRole("option")` throws while it draws none. */
export type DrawnOptions = () => HTMLElement[];

/**
 * SEARCHES `word` IN A PICKER THAT ASKS THE SERVER — ProductSelect, UserSelect, SupplierSearchSelect — AND WAITS FOR ITS
 * ANSWER: the word in one go (`fillIn`), then every option drawn names it (case aside).
 *
 * Such a picker asks 250 ms after the last key (useDebounced), and the answer draws its list AGAIN: the new search has
 * no rows yet, so the list empties and the answer's options are NEW nodes — an option found before (on the first page
 * the picker opened on, or a prefix's answer when the word went in key by key) leaves the document under a read or a
 * click that comes after (#581: opname-count Found's red, *element is not in the document*; the click went nowhere).
 * So after this, read every option afresh (`within(list).getByTestId(…)` at each read and click) — never hold one.
 *
 * Only where the answer is not empty, and where the first page holds an option NOT naming the word — else the wait passes
 * on the first page. Where the first page holds only the word's options (Toko Kenanga's catalogue is Gula alone), the
 * wait cannot tell the two apart, but a fresh read and click then pick the same product from either.
 * `options` defaults to the portalled list; pass `() => within(<the dialog or sheet>).getAllByRole("option")` for a
 * list drawn in place, the options by test id where a modal dialog hides its portalled list from the role queries, or
 * the drawer's rows on a phone (SelectSheet draws buttons, not options).
 */
export async function searchFor(
  input: HTMLElement,
  word: string,
  options: DrawnOptions = () => screen.getAllByRole("option"),
): Promise<void> {
  await fillIn(input, word);
  const named = word.toLowerCase();
  await waitFor(() =>
    expect(options().filter((option) => !option.textContent?.toLowerCase().includes(named))).toEqual([]),
  );
}
