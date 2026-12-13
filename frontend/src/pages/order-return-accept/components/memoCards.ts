import { memo } from "react";

import { ReturnAcceptInfo as PlainReturnAcceptInfo } from "./ReturnAcceptInfo";
import { ReturnCourierCard as PlainReturnCourierCard } from "./ReturnCourierCard";
import { ReturnLineCard as PlainReturnLineCard } from "./ReturnLineCard";
import { ReturnSummary as PlainReturnSummary } from "./ReturnSummary";

// TERIMA RETUR'S PARTS, EACH RE-RENDERING ONLY WHEN WHAT IT SHOWS CHANGES (#431, as Terima's — #421,
// pages/restock-accept/components/memoCards.ts — and Order Create's cards — #135) — the line cards, the summary on top,
// the order's info and the courier's ask, as their `React.memo`, under the names the page always used, so the page
// reads exactly as it did.
//
// WHY: every line's draft and the courier's ask live in the PAGE's state (index.tsx, no-global-store-every-read-is-a-
// query-hook), so every key renders `OrderReturnAcceptPage` — and before this, every line card under it (each with its
// rack picker's items), the summary, the info and the courier's card: ~4,500 components a key on a parcel of 8 lines
// (`san audit frontend`, return-accept's typing). A memoised part is skipped when its props are the same as last time,
// and the page keeps them the same: a line untouched keeps its draft and its worked-out state (the page's per-line
// cache) and its `update` (one per line, made once); the totals and the seller are kept while their values stay; the
// courier's card takes the page's state setters. A key in one line hands only that line new props. The confirm's
// figures need none: the closed dialog draws no content.
//
// ⚠ ONLY THIS PAGE'S USE IS MEMOISED — the components themselves are untouched, so a story or another screen drawing
// them renders them as before.

export const ReturnLineCard = memo(PlainReturnLineCard);
export const ReturnSummary = memo(PlainReturnSummary);
export const ReturnAcceptInfo = memo(PlainReturnAcceptInfo);
export const ReturnCourierCard = memo(PlainReturnCourierCard);
