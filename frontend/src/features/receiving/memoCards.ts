import { memo } from "react";

import { BoxStatCards as PlainBoxStatCards } from "../inventory/BoxStatCards";
import { ChargeSection as PlainChargeSection } from "./ChargeSection";
import { LineCard as PlainLineCard } from "./LineCard";

// TERIMA'S PARTS, EACH RE-RENDERING ONLY WHEN WHAT IT SHOWS CHANGES (#421, as Order Create's cards — #135,
// pages/order-create/components/memoCards.ts) — the line cards, the box's stat cards and the courier's charge, as their
// `React.memo`, under the names the page always used, so the body reads exactly as it did.
//
// WHY: every line's draft and the charge live in ReceiveBoxView's state (no-global-store-every-read-is-a-query-hook), so
// every key renders it — and before this, every line card under it (each with its rack picker and its expiry calendar),
// the stat cards and the charge: ~13,000 components a key on a box of 8 lines (`san audit frontend`, restock-accept's
// typing). A memoised part is skipped when its props are the same as last time, and the body keeps them the same: a line
// untouched keeps its draft and its worked-out state (the per-line cache), its put-away suggestions and its `update` (one
// per line, made once); a key in one line hands only that line new props. Inside the line typed in, its expiry calendar is
// memoised too (memoFields.ts). The record's own cards (`info`) are the PAGE's element, which no key here makes again.
//
// ⚠ A LINE CARD TAKES `today` (Jakarta's, the body's): its expiry reads the clock — see memoFields.ts.
//
// ⚠ ONLY THIS USE IS MEMOISED — the components themselves are untouched, so every other screen drawing them renders them
// as before.

export const BoxStatCards = memo(PlainBoxStatCards);
export const ChargeSection = memo(PlainChargeSection);
export const LineCard = memo(PlainLineCard);
