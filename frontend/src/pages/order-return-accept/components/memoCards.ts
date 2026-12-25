import { memo } from "react";

import { ReturnAcceptInfo as PlainReturnAcceptInfo } from "./ReturnAcceptInfo";
import { ReturnSummary as PlainReturnSummary } from "./ReturnSummary";

// TERIMA RETUR'S OWN CARDS, EACH RE-RENDERING ONLY WHEN WHAT IT SHOWS CHANGES (#431) — the summary on top and the order's
// info, as their `React.memo`. The lines and the courier's charge are the shared body's, memoised there
// (features/receiving/memoCards.ts); the body keeps the totals it hands the summary while their figures stay.

export const ReturnSummary = memo(PlainReturnSummary);
export const ReturnAcceptInfo = memo(PlainReturnAcceptInfo);
