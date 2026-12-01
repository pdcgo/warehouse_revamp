import { useTranslation } from "react-i18next";

import { OrderTimelineFrom } from "../../gen/warehouse/selling/v1/order_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { TeamTypeBadge } from "../../components/badges/TeamTypeBadge";
import { timelineFromKey } from "./timelineLogs";

export const description =
  "Which end of an order a note or a timeline row came from — *Gudang* or *Penjual* — as a badge in that team type's colour. Nothing for a row with no side.";

// WHICH END WROTE IT, AS A BADGE (owner, on the warehouse order's notes: *"gudang dan penjual badge"*, then *"di timeline
// gudang dan penjual juga"*) — the side's own words (`orders.timeline.from.*`) in the colour of the team type it is
// (TeamTypeBadge's, never re-typed here): Gudang in a warehouse's, Penjual in a selling team's. Read by the notes and
// the timeline of both order pages.
export function OrderSideBadge({ from, testId }: { from: OrderTimelineFrom; testId?: string }) {
  const { t } = useTranslation();
  const key = timelineFromKey(from);

  if (!key) return null;

  return (
    <TeamTypeBadge
      type={from === OrderTimelineFrom.WAREHOUSE ? TeamType.WAREHOUSE : TeamType.SELLING}
      label={t(key)}
      size="sm"
      verticalAlign="middle"
      data-testid={testId ?? `order-side-${from === OrderTimelineFrom.WAREHOUSE ? "warehouse" : "selling"}`}
    />
  );
}
