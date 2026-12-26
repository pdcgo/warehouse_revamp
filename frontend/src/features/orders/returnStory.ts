import { asTeam } from "../../../.storybook/pageStory";
import { statusChangeScenario, withOrdersInReturn } from "../../../.storybook/sessionScenario";
import { OrderStatus, OrderTimelineFrom } from "../../gen/warehouse/selling/v1/order_pb";

// STORY-ONLY — ORDER 101 AS A RETURN, for the order page's Retur section and the return's own page: the timeline rows a
// return is dated by (returnDates.ts) — claimed back by the seller on 2 Dec and, accepted, Terima Retur by Budi on 4 Dec.
const CLAIMED = 1796176800n; // 2 Dec 2026, 09.00 in Jakarta
const ACCEPTED = 1796350320n; // 4 Dec 2026, 09.12 in Jakarta
const BUDI = 62n; // Budi Santoso

/** Order 101's timeline rows into return (and, accepted, out of it). */
export function withReturnRows(accepted: boolean) {
  return () => {
    statusChangeScenario.logs = {
      "101": [
        { id: 980n, status: OrderStatus.RETURN, from: OrderTimelineFrom.SELLING, actorId: 61n, createdAtUnix: CLAIMED, forced: false },
        ...(accepted
          ? [
              {
                id: 981n,
                status: OrderStatus.RETURN_COMPLETED,
                from: OrderTimelineFrom.WAREHOUSE,
                actorId: BUDI,
                createdAtUnix: ACCEPTED,
                forced: false,
              },
            ]
          : []),
      ],
    };
  };
}

/** 101 back from the buyer, waiting for Terima Retur since 2 Dec — a `beforeEach`. */
export function aWaitingReturn() {
  asTeam(11n)();
  withOrdersInReturn(101n)();
  withReturnRows(false)();
}
