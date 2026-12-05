import { Navigate } from "react-router-dom";

import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useTeam } from "../../features/team/TeamContext";
import { SellerOrdersPage } from "./SellerOrders";

// `/outbound/orders` IS THE SELLING TEAM'S LIST. It is read from both ends (#151) — a selling team reads the orders it PLACED, a
// warehouse the orders it has to SHIP — and the two were two screens chosen here by team type (owner, 2026-09-29,
// the-two-ends-are-two-screens): the seller's rebuilt around the money, the warehouse keeping its old list.
//
// THE WAREHOUSE'S OLD LIST IS RETIRED (owner, 2026-11-30, the-old-warehouse-list-is-retired). Its own screen has lived at
// `/outbound/warehouse-orders` since 2026-11-09 and the warehouse's menu leads there; the old one was only reachable by typing
// `/outbound/orders`. A warehouse team that does — an old bookmark, a link in a chat — lands on its list rather than a dead end.
//
// ⚠ A <Navigate>, not a loader redirect: which list is the TEAM's type, and a loader cannot read the team context.
//
// ⚠ THE TEAM TYPE, NOT A ROLE. Root and admin fall through to the seller's screen, which is where the Tim column lives.
export function OrdersPage() {
  const { current } = useTeam();

  if (current?.teamType === TeamType.WAREHOUSE) {
    return <Navigate to="/outbound/warehouse-orders" replace />;
  }

  return <SellerOrdersPage />;
}
