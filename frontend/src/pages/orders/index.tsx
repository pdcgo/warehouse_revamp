import { Navigate } from "react-router-dom";

import { ByTeamType } from "../../features/team/ByTeamType";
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
//
// ⚠ ONLY ONCE THE TEAM IS SETTLED (ByTeamType, #351). Before the memberships answer there is no team, so the seller's
// screen mounted for a beat and asked the Tim column's TeamList — `rowShowsShop` reads false with no team — even for a
// selling team, whose rows name shops (the speed audit's orders: one TeamList too many on 1 of 6 loads).
export function OrdersPage() {
  return <ByTeamType warehouse={<Navigate to="/outbound/warehouse-orders" replace />} other={<SellerOrdersPage />} />;
}
