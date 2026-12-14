import type { ReactNode } from "react";

import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useTeam } from "./TeamContext";

// ONE PATH, TWO SCREENS, CHOSEN BY THE CURRENT TEAM'S TYPE — once the team is SETTLED (#351).
//
// A path read from both ends (the restock list and its detail, the order list) draws the warehouse's screen for a
// warehouse and the other one for everybody else: selling, and root and the admin team looking on. The team switcher
// changes the team without navigating, so one path re-renders the right screen (router.tsx, RestockRoute).
//
// NOTHING UNTIL `ready`, as ProductsPage and StockForward wait for it: before the memberships answer, `current` is
// null — which reads as "not a warehouse", so the other side's screen mounted for a beat under a warehouse, sent its
// own reads (the restock list's warehouse lens: one TeamList too many on 4 of 6 of the speed audit's loads) and said
// "pick a team" before the right screen replaced it. Drawn as a page draws a team it does not have yet: nothing.
//
// The screens are ELEMENTS, not rendered children: only the chosen one ever mounts, so a lazy page of the other side
// is never even downloaded.
export function ByTeamType({ warehouse, other }: { warehouse: ReactNode; other: ReactNode }) {
  const { current, ready } = useTeam();

  if (!ready) {
    return null;
  }

  return <>{current?.teamType === TeamType.WAREHOUSE ? warehouse : other}</>;
}
