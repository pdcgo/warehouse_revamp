import { expect, spyOn, waitFor } from "storybook/test";

import { BEEP_URLS, type BeepKind } from "./beep";

// STORY-ONLY — hearing the scanner's sounds (lib/beep.ts). Imported by `*.stories.tsx` only.
//
// Every scan screen answers through `beep`, which plays one of the app's files on an audio element. `listen` stands in for
// the element's `play`: it writes down which file was asked for and makes no noise — each sound over at once, so a batch
// said one after the other (`beepInTurn`) goes on to its next.

/** Every sound played since the story began, in order. */
export const heard: BeepKind[] = [];

/** The sound a media element plays — by its file. */
const kindOf = (el: HTMLMediaElement): BeepKind | undefined =>
  (Object.keys(BEEP_URLS) as BeepKind[]).find((kind) => new URL(BEEP_URLS[kind], document.baseURI).href === el.src);

/** A story's `beforeEach`: nothing heard yet, and the listener in the page (the browser's own put back after). */
export function listen() {
  heard.length = 0;
  const play = spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) {
    const kind = kindOf(this);
    if (kind) heard.push(kind);
    setTimeout(() => this.onended?.(new Event("ended")), 0);
    return Promise.resolve();
  });

  return () => play.mockRestore();
}

/** The ONE sound an act makes — it waits for it, and fails on none or on two. */
export async function soundOf(act: () => Promise<void>): Promise<BeepKind> {
  const before = heard.length;
  await act();
  await waitFor(() => expect(heard.length).toBeGreaterThan(before), { timeout: 5000 });
  await new Promise((r) => setTimeout(r, 100));
  await expect(heard.slice(before)).toHaveLength(1);

  return heard[before]!;
}
