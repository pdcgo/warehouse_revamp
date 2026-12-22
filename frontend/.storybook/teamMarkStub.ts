// THE TEAM MARKS (backlog #343 part A) — TeamPrioritySet and TeamResearchSet (TeamService) on the stub transport, with
// the server's rules (team_v1, backlog #342): a SELLING team only — a warehouse, admin or the root team is refused
// FailedPrecondition, it owns no product to mark; an unknown or deleted team is NotFound; the mark the team has already
// is no change (`changed` false, nothing written). A change writes the FIXTURE team, so TeamList, TeamByIds and
// TeamDetail re-read it — the Teams page's badges and the team detail's follow without a reload.
//
// Root and the Administrator only on the server (unscoped policy); like every stub here, this one does not enforce the
// policy — the screens' gate is pinned by stories that look for the actions under another role.
//
// Every call is recorded in `teamMarkScenario.calls` — what a story reads back to pin the team id and the on/off it sent.

import { Code } from "@connectrpc/connect";

import type { TeamPrioritySetRequest, TeamResearchSetRequest } from "../src/gen/warehouse/team/v1/team_pb";
import { TeamType } from "../src/gen/warehouse/team/v1/team_pb";
import { teams } from "./fixtures";
import { teamRefusal } from "./refusalStub";

export interface TeamMarkCall {
  rpc: "TeamPrioritySet" | "TeamResearchSet";
  teamId: bigint;
  /** The state the call asked for — `priority` or `research`. */
  on: boolean;
}

export const teamMarkScenario = {
  calls: [] as TeamMarkCall[],
};

// The marks as the fixtures declare them — what every story starts from.
const ORIGINAL_MARKS = new Map(teams.map((team) => [team.id, { priorityProduct: team.priorityProduct, research: team.research ?? false }]));

/** preview.tsx's `beforeEach`: the calls forgotten, every team back to its fixture marks. */
export function resetTeamMarkStub() {
  teamMarkScenario.calls.length = 0;

  for (const team of teams) {
    const original = ORIGINAL_MARKS.get(team.id);
    if (original) Object.assign(team, original);
  }
}

/**
 * For ONE story (its `beforeEach`): a team's marks as if Root had set them — Discover's chips and cards, the product
 * page's Riset switch and the discover detail's badges read them on their next read. preview.tsx's reset puts them back.
 */
export function marksForStory(teamId: bigint, marks: { priorityProduct?: boolean; research?: boolean }) {
  const team = teams.find((row) => row.id === teamId);
  if (team) Object.assign(team, marks);
}

/** The team a mark is set on — the server's NotFound and FailedPrecondition, in its order. */
function markable(teamId: bigint) {
  const team = teams.find((row) => row.id === teamId && !row.deleted);
  if (!team) throw teamRefusal("team not found", Code.NotFound, { case: "teamNotFound", value: {} });
  if (team.type !== TeamType.SELLING) {
    throw teamRefusal("only a selling team can be marked", Code.FailedPrecondition, { case: "markNotSelling", value: {} });
  }

  return team;
}

function answer(team: (typeof teams)[number], changed: boolean) {
  return { team: { ...team }, changed };
}

export const teamMarkService = {
  teamPrioritySet: (req: TeamPrioritySetRequest) => {
    teamMarkScenario.calls.push({ rpc: "TeamPrioritySet", teamId: req.teamId, on: req.priority });
    const team = markable(req.teamId);
    const changed = team.priorityProduct !== req.priority;
    team.priorityProduct = req.priority;

    return answer(team, changed);
  },
  teamResearchSet: (req: TeamResearchSetRequest) => {
    teamMarkScenario.calls.push({ rpc: "TeamResearchSet", teamId: req.teamId, on: req.research });
    const team = markable(req.teamId);
    const changed = (team.research ?? false) !== req.research;
    team.research = req.research;

    return answer(team, changed);
  },
};
