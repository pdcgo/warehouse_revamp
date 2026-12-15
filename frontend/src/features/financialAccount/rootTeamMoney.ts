import { Landmark } from "lucide-react";

import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import type { RootTeamScopeSpec } from "../team/RootTeamScope";

// THE ROOT TEAM'S AKUN AND BIAYA PICK A TEAM (backlog #177, the-root-team-manages-its-own-and-every-teams-money — the
// verdict's *every team's money* row, on #176's screens, in #179's accepted look): Root and the System Administrator, on
// the root team, keep its own money as the DEFAULT — *Daftar Akun*, *Laporan Akun* and *Biaya* exactly as #176 built them,
// the picker reading *Root team* — or pick any selling team or warehouse, searched like the switcher's *All teams*, and
// that team's accounts and expenses are read and written exactly as inside it (a selling team's full types and its
// shops, a warehouse's list), under the *Not a member — acting as Root.* strip; the server stamps what Root records
// there as its override (an-override-is-stamped-in-every-service), which the screens badge *by Root team*.
//
// ONE scope over the five routes (router.tsx): the accounts list, the account report, an account's page, Biaya and
// Laporan Keuangan (#451) — so moving between them keeps the picked team's context, and every link between them carries
// `?team=` through useScopedPath. A pick made on a screen opens THAT screen's top for the new team: Biaya stays on Biaya,
// the report on the report, Laporan Keuangan on Laporan Keuangan; an account's page (an account of the last team) goes
// to the list.
export const ROOT_MONEY_SCOPE: RootTeamScopeSpec = {
  teamTypes: [TeamType.SELLING, TeamType.WAREHOUSE],
  rootTeamEntry: "financialAccounts.rootTeam.ownTeam",
  home: (pathname) =>
    pathname.startsWith("/expenses")
      ? "/expenses"
      : pathname.startsWith("/financial-report")
        ? "/financial-report"
        : pathname.startsWith("/financial-accounts/report")
          ? "/financial-accounts/report"
          : "/financial-accounts",
  icon: Landmark,
  testId: "root-money",
  teamLabel: "financialAccounts.rootTeam.teamLabel",
  pickPlaceholder: "financialAccounts.rootTeam.pickPlaceholder",
  pickPrompt: "financialAccounts.rootTeam.pickPrompt",
};
