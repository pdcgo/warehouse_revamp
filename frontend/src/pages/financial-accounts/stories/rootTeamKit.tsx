import type { RouteObject } from "react-router-dom";
import { Text } from "@chakra-ui/react";
import { useLocation } from "react-router-dom";
import { expect, screen, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam } from "../../../../.storybook/pageStory";
import { teams } from "../../../../.storybook/fixtures";
import { openAccountForStory } from "../../../../.storybook/financialAccountStub";
import { ADMIN_TEAM, asAdminTeam, asPlatformOnly } from "../../../../.storybook/sessionScenario";
import { ROOT_MONEY_SCOPE } from "../../../features/financialAccount/rootTeamMoney";
import { RootTeamScope } from "../../../features/team/RootTeamScope";
import {
  FinancialAccountProvider,
  FinancialAccountStatus,
  FinancialAccountType,
} from "../../../gen/warehouse/financial_account/v1/financial_account_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { TeamType } from "../../../gen/warehouse/team/v1/team_pb";
import { userEvent } from "../../../lib/userEventStory";
import { ExpensesPage } from "../../expenses";
import { FinancialAccountDetailPage } from "../../financial-account-detail";
import { FinancialAccountReportPage } from "../../financial-account-report";
import { FinancialAccountsPage } from "../index";

// WHAT THE ROOT TEAM'S MONEY STORIES SHARE (backlog #177, the-root-team-manages-its-own-and-every-teams-money — the
// *every team's money* row): ./RootTeam.stories.tsx (Daftar Akun, an account's page, Laporan Akun) and
// pages/expenses/stories/RootTeamPick.stories.tsx (Biaya). The routes are router.tsx's: ONE scope
// (features/team/RootTeamScope.tsx with ROOT_MONEY_SCOPE) as a layout route over the four live screens.
//
// Who stands in front of it: Root (or the System Administrator), a member of the ROOT team alone (team 1), on it. The
// default is the root team's own money — BCA Kantor Pusat (1340) is its one account here, as #176's stories open it;
// a pick enters Toko Melati (12, SL-01 — accounts 1301…, shops Melati Official…) or Gudang Pusat (11, WH-01 — Kas Gudang
// 1306, BCA Gudang 1307) as a team they are not in.

export const ROOT_TEAM = 1n;
export const MELATI = 12n;
export const GUDANG_PUSAT = 11n;
export const BCA_KANTOR_PUSAT = 1340n;

/** The root team's own bank — its money by default. */
export function openHeadOfficeAccount() {
  openAccountForStory({
    id: BCA_KANTOR_PUSAT,
    teamId: ROOT_TEAM,
    type: FinancialAccountType.BANK_ACCOUNT,
    provider: FinancialAccountProvider.BCA,
    status: FinancialAccountStatus.ACTIVE,
    accountNumber: "8800000001",
    name: "BCA Kantor Pusat",
    holderName: "PT Kantor Pusat",
    description: "",
    shopIds: [],
  });
}

/** A `beforeEach`: Root, in the root team only, standing in it — the root team's own account open. */
export function asRootOnTheRootTeam() {
  asPlatformOnly(Role.ROOT)();
  asTeam(ROOT_TEAM)();
  openHeadOfficeAccount();
}

/** A story's `beforeEach` after the meta's: the System Administrator instead — the same reach as Root. */
export function asTheAdministrator() {
  asPlatformOnly(Role.ADMINISTRATOR)();
}

/** A story's `beforeEach` after the meta's: the admin team's Owner on the admin team (TEAM_TYPE_ADMIN) — left as it is. */
export function asTheAdminTeam() {
  asAdminTeam(Role.ADMIN_OWNER)();
  asTeam(ADMIN_TEAM.id)();
}

/** A `beforeEach`: an ADMIN-type team in TeamList for the story — the picker must never offer it. Returns its restore. */
export function withAnAdminTeamListed() {
  teams.push({
    id: ADMIN_TEAM.id,
    type: TeamType.ADMIN,
    name: ADMIN_TEAM.name,
    teamCode: "AD-01",
    description: "",
    deleted: false,
    imageUrl: "",
    priorityProduct: false,
  });

  return () => {
    const at = teams.findIndex((team) => team.id === ADMIN_TEAM.id);
    if (at >= 0) teams.splice(at, 1);
  };
}

/** The router's path and query, off the review — what a story reads to see where a link went. */
function PathProbe() {
  const { pathname, search } = useLocation();

  return (
    <Text data-testid="location-path" srOnly>
      {pathname + search}
    </Text>
  );
}

/** router.tsx's money routes: the scope as a pathless layout route over the four live screens. */
export function rootMoneyRoutes(): RouteObject {
  return {
    element: (
      <>
        <RootTeamScope spec={ROOT_MONEY_SCOPE} />
        <LocationProbe hidden />
        <PathProbe />
      </>
    ),
    children: [
      { path: "financial-accounts", element: <FinancialAccountsPage /> },
      { path: "financial-accounts/report", element: <FinancialAccountReportPage /> },
      { path: "financial-accounts/:accountId", element: <FinancialAccountDetailPage /> },
      { path: "expenses", element: <ExpensesPage /> },
    ],
  };
}

/** The scope bar's picker field. */
export async function pickerField(canvasElement: HTMLElement) {
  return within(canvasElement).findByTestId("root-money-team-picker", {}, { timeout: 5000 });
}

/** Open the scope bar's picker — the team codes it offers, in order (TeamSelect portals its list — `screen`). */
export async function offeredCodes(canvasElement: HTMLElement): Promise<string[]> {
  const field = await pickerField(canvasElement);
  await userEvent.click(within(field).getByRole("combobox"));
  await waitFor(() => expect(screen.queryAllByTestId("team-select-option-SL-01").length).toBeGreaterThan(0), { timeout: 5000 });

  return screen
    .queryAllByTestId(/^team-select-option-/)
    .filter((o) => o.checkVisibility())
    .map((o) => o.dataset.testid!.replace("team-select-option-", ""));
}

/** Pick a team in the scope bar's picker, by its team code — `ROOT` is the root team's own entry. */
export async function pickTeam(canvasElement: HTMLElement, teamCode: string) {
  const field = await pickerField(canvasElement);
  await userEvent.click(within(field).getByRole("combobox"));

  const id = `team-select-option-${teamCode}`;
  const visible = () => screen.queryAllByTestId(id).find((o) => o.checkVisibility());
  await waitFor(() => expect(visible()).toBeDefined(), { timeout: 5000 });
  const option = visible()!;
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option);
}

/** The picker's field reads `name`. */
export async function pickerReads(canvasElement: HTMLElement, name: string) {
  const field = await pickerField(canvasElement);
  await waitFor(() => expect(within(field).getByRole("combobox")).toHaveValue(name), { timeout: 5000 });
}

/** The router stands at `path` — its path and query, exactly. */
export async function at(canvasElement: HTMLElement, path: string) {
  await waitFor(() => expect(within(canvasElement).getByTestId("location-path").textContent).toBe(path), { timeout: 5000 });
}

/** The strip says Root (or `role`) acts here as a non-member. */
export async function actingAs(canvasElement: HTMLElement, role = "Root") {
  await waitFor(
    () =>
      expect(within(canvasElement).getByTestId("root-money-acting-as")).toHaveTextContent(
        `Not a member of this team — acting as ${role}.`,
      ),
    { timeout: 5000 },
  );
}
