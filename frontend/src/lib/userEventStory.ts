import { userEvent as paced } from "storybook/test";

// STORY-ONLY — the `userEvent` every `*.stories.tsx` and story kit imports, never `storybook/test`'s own
// (userEventStory.test.ts names a file that does). Imported by stories and story kits only.

/** No timer between a call's steps, nor after it — user-event's `delay: null`. */
const AT_ONCE = { delay: null } as const;

/**
 * THE KIT'S userEvent — `storybook/test`'s own, with fewer timers where a story clicks (#537, #540).
 *
 * A CLICK: `storybook/test`'s (user-event's `delay: 0`) waits a TIMER between the pointer's move, press and release and
 * one after them, and Storybook's wrapper one more — four a click; on a full run each waits behind the other story
 * files' work, and with every timer 2 s late (the late-timer probe, accepts/537/probe.md) Custom Shipments › Summary's
 * *A filter leaves the cards* ran past vitest's 15 s, as in its full-run red of 12-22. This one gives the same events
 * in the same order in TWO calls with no timer of user-event's: the move (`hover`), then press and release
 * (`skipHover`) — two timers, Storybook's wrapper's one after each call. The one after the move is a turn the page
 * needs: every zag menu picks the item its last render marked under the pointer, so the press must come after the move
 * is drawn — one call at once (`delay: null` alone) picked nothing, and 92 stories went red.
 *
 * ALSO WITHOUT USER-EVENT'S TIMERS (Storybook's one after the call stays): `hover`, `unhover`, `upload`,
 * `selectOptions`, `deselectOptions`, `paste`.
 * user-event's OWN PACE, unchanged: `type` and `keyboard` — keys, whose pace a controlled input needs (CLAUDE.md's
 * story rows: `{ delay: 40 }` where it drops characters, `typeNumber` for a number box, `fillIn` where the keys are not
 * the point); `clear` and `tab`, whose direct calls take no options; `dblClick`, `tripleClick`, `pointer`, `copy`,
 * `cut` (a handful of calls between them); `setup`.
 * A call's own `delay` wins: `{ delay: 0 }` brings user-event's timers back for a part that needs them — say why beside
 * it.
 */
export const userEvent: typeof paced = {
  ...paced,
  click: async (element, options) => {
    if (options?.delay !== undefined) return paced.click(element, options);

    if (!options?.skipHover) await paced.hover(element, { ...AT_ONCE, ...options });
    await paced.click(element, { ...AT_ONCE, ...options, skipHover: true });
  },
  hover: (element, options) => paced.hover(element, { ...AT_ONCE, ...options }),
  unhover: (element, options) => paced.unhover(element, { ...AT_ONCE, ...options }),
  upload: (element, fileOrFiles, options) => paced.upload(element, fileOrFiles, { ...AT_ONCE, ...options }),
  selectOptions: (select, values, options) => paced.selectOptions(select, values, { ...AT_ONCE, ...options }),
  deselectOptions: (select, values, options) => paced.deselectOptions(select, values, { ...AT_ONCE, ...options }),
  paste: (clipboardData, options) => paced.paste(clipboardData, { ...AT_ONCE, ...options }),
};
