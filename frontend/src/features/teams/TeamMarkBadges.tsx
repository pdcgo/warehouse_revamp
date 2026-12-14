import { Badge, Icon } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import type { Team } from "../../gen/warehouse/team/v1/team_pb";
import { DIVISION } from "../products/division";

// A TEAM'S MARKS AS BADGES — *Prioritas* and *Riset* (an-administrator-marks-a-team-prioritas,
// a-research-team-marks-its-research-products), beside the team's name on the Teams page's row and on its detail page.
//
//   Toko Kenanga  [★ Prioritas] [⚗ Riset]
//
// The Discover badge's look, from the SAME source (`prioritas-is-primary-riset-is-warning`, division.ts): Prioritas the
// primary palette with a star, Riset the warning palette with a flask — solid, white text, small — and the Discover
// chips' own words (`discover.division.*`), so the badge a team carries here and the one its products carry on Discover
// read as one mark. Prioritas first. A team with neither carries nothing — there is no *Umum* badge
// (`umum-carries-no-badge-and-stock-can-be-empty`).
//
// It draws the marks the read answered: the server sets them on selling teams only, so a warehouse never shows one.
const MARKS = [
  { division: "priority", has: (team: TeamMarks) => team.priorityProduct, testId: "team-priority-badge" },
  { division: "research", has: (team: TeamMarks) => team.research, testId: "team-research-badge" },
] as const;

type TeamMarks = Pick<Team, "teamCode" | "priorityProduct" | "research">;

/** The team's mark badges, as siblings — the caller's HStack lays them out. `team-priority-badge-<code>`, `team-research-badge-<code>`. */
export function TeamMarkBadges({ team }: { team: TeamMarks }) {
  const { t } = useTranslation();

  return (
    <>
      {MARKS.filter((mark) => mark.has(team)).map((mark) => (
        <Badge
          key={mark.division}
          size="sm"
          variant="solid"
          colorPalette={DIVISION[mark.division].palette}
          color="white"
          flexShrink={0}
          data-testid={`${mark.testId}-${team.teamCode}`}
        >
          <Icon as={DIVISION[mark.division].icon} boxSize="3" />
          {t(`discover.division.${mark.division}`)}
        </Badge>
      ))}
    </>
  );
}
