import { createElement, memo } from "react";
import type { ComponentProps } from "react";

import { ExpiryField as PlainExpiryField } from "./ExpiryField";

// A LINE CARD'S HEAVIEST PART, RE-RENDERING ONLY WHEN ITS OWN DATE CHANGES (#421) — the expiry's calendar draws its
// whole month (and its month and year views) even closed, ~1,000 components: in a line typed into it was most of what a
// key in the count or a note drew. Memoised here, it is skipped on every key but its own; the card hands it a stable
// `onChange` (LineCard.tsx). Its own module, under the name LineCard always used, so the card reads as it did — and
// apart from components/memoCards.ts, which imports LineCard itself.
//
// ⚠ HOW LONG IS LEFT ("20 hari lagi") IS READ FROM THE CLOCK while it renders (ExpiryLeft), and its calendar marks
// today. Before #421 it rendered on every key, so a page left open over midnight moved both on the next key; memoised,
// it would keep yesterday's until its own date changed. `today` is the page's, read on every render (index.tsx): equal
// all day (no re-render), different from the first render after midnight — exactly when the old field would have read
// the new day.
type ExpiryFieldProps = ComponentProps<typeof PlainExpiryField>;

function ExpiryFieldOfToday({ today: _today, ...props }: ExpiryFieldProps & { today: string }) {
  return createElement(PlainExpiryField, props);
}

export const ExpiryField = memo(ExpiryFieldOfToday);
