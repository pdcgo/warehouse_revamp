import type { LucideIcon } from "lucide-react";
import { FlaskConical, FlaskConicalOff, Star, StarOff } from "lucide-react";
import { useTranslation } from "react-i18next";

import { rpcError } from "../../api/clients";
import { toaster } from "../../components/feedback/Toaster";
import type { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { type Team, TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { isGlobalAdmin } from "../../lib/roles";
import { useSetTeamPriority, useSetTeamResearch } from "./queries";

// THE TEAM MARKS' ACTIONS — Prioritas and Riset (an-administrator-marks-a-team-prioritas,
// a-research-team-marks-its-research-products): one list, drawn by the Teams page's row ⋯ and by the team detail's
// header alike, so the two pages offer the same words, icons, test ids and toasts.
//
//   ⋯ (a selling team)                       the state each one SETS is `on`
//   ├ ★  Jadikan Prioritas / ☆ Hapus Prioritas      by the team's priorityProduct
//   └ ⚗  Jadikan Tim Riset / ⚗̸ Hapus Tim Riset      by the team's research
//
// ⚠ my spec — NO confirm: each mark is undone by the same menu in one click, and CLAUDE.md confirms only what is not
// trivially reversible. The toast names the team and the state it is in now; a failure is an error toast with the
// server's words. `changed` false (another administrator set it a moment before) is the same success — the team is in
// the state asked for.

export type TeamMark = "priority" | "research";

export interface TeamMarkAction {
  /** Which mark — the menu item's value. */
  mark: TeamMark;
  /** "Jadikan Prioritas", "Hapus Tim Riset", … — Title Case, it is an action. */
  label: string;
  icon: LucideIcon;
  /** The state this action SETS: true marks the team, false takes the mark away. */
  on: boolean;
  /** `priority-team-<code>` / `research-team-<code>`. */
  testId: string;
  run: () => void;
}

/**
 * WHO MARKS WHICH TEAM — Root and the Administrator (the gate the Teams page's Edit already uses), on a SELLING team
 * only: a warehouse, admin or the root team owns no product to mark (the server refuses it FailedPrecondition). Never a
 * team's own roles — a team could grant itself the feature. UX only: TeamPrioritySet / TeamResearchSet's policy is the
 * real gate.
 */
export function canMarkTeam(role: Role | undefined, team: Pick<Team, "type">): boolean {
  return isGlobalAdmin(role) && team.type === TeamType.SELLING;
}

const MARKS: Record<
  TeamMark,
  {
    has: (team: Team) => boolean;
    make: string;
    remove: string;
    madeToast: string;
    removedToast: string;
    makeIcon: LucideIcon;
    removeIcon: LucideIcon;
  }
> = {
  priority: {
    has: (team) => team.priorityProduct,
    make: "teams.marks.makePriority",
    remove: "teams.marks.removePriority",
    madeToast: "teams.marks.priorityOn",
    removedToast: "teams.marks.priorityOff",
    makeIcon: Star,
    removeIcon: StarOff,
  },
  research: {
    has: (team) => team.research,
    make: "teams.marks.makeResearch",
    remove: "teams.marks.removeResearch",
    madeToast: "teams.marks.researchOn",
    removedToast: "teams.marks.researchOff",
    makeIcon: FlaskConical,
    removeIcon: FlaskConicalOff,
  },
};

const ORDER: TeamMark[] = ["priority", "research"];

/** The two mark actions of a team, in the menus' order — Prioritas, then Riset. Call it only where `canMarkTeam` holds. */
export function useTeamMarkActions(): (team: Team) => TeamMarkAction[] {
  const { t } = useTranslation();
  const setPriority = useSetTeamPriority();
  const setResearch = useSetTeamResearch();

  const write = (mark: TeamMark, team: Team, on: boolean) =>
    mark === "priority"
      ? setPriority.mutateAsync({ teamId: team.id, priority: on })
      : setResearch.mutateAsync({ teamId: team.id, research: on });

  return (team) =>
    ORDER.map((mark) => {
      const spec = MARKS[mark];
      const has = spec.has(team);
      const on = !has;

      return {
        mark,
        on,
        label: t(has ? spec.remove : spec.make),
        icon: has ? spec.removeIcon : spec.makeIcon,
        testId: `${mark}-team-${team.teamCode}`,
        // `mutateAsync` settles only once the lists behind it re-read (the hook returns its invalidation), so the toast
        // and the row's new badge arrive together.
        run: () => {
          write(mark, team, on).then(
            () => toaster.create({ type: "success", title: t(on ? spec.madeToast : spec.removedToast, { name: team.name }) }),
            (err: unknown) => toaster.create({ type: "error", title: t("teams.marks.failed"), description: rpcError(err) }),
          );
        },
      };
    });
}
