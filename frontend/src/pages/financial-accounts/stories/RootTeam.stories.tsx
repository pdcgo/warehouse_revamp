import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { routedPage } from "../../../../.storybook/pageStory";
import { accountLogByForStory } from "../../../../.storybook/financialAccountStub";
import { userEvent } from "../../../lib/userEventStory";
import {
  BCA_KANTOR_PUSAT,
  actingAs,
  asRootOnTheRootTeam,
  asTheAdminTeam,
  asTheAdministrator,
  at,
  offeredCodes,
  pickTeam,
  pickerReads,
  rootMoneyRoutes,
  withAnAdminTeamListed,
} from "./rootTeamKit";

// ACCOUNTS — THE ROOT TEAM PICKS A TEAM (backlog #177, the-root-team-manages-its-own-and-every-teams-money — the
// *every team's money* row, in #179's accepted look). On the root team, Daftar Akun, an account's page and Laporan Akun
// keep the root team's OWN money as the default — the screens as #176 built them, under a bar whose picker reads *Root
// team* — and a pick of a selling team or a warehouse opens THAT team's money exactly as inside it, under the *Not a
// member — acting as Root.* strip. The pick rides every link between the screens (`?team=12`) through useScopedPath.
// Biaya's stories: pages/expenses/stories/RootTeamPick.stories.tsx; what both share, ./rootTeamKit.tsx.
//
//   | story                        | what it pins                                                                       |
//   | ---------------------------- | ---------------------------------------------------------------------------------- |
//   | OwnMoneyByDefault            | no pick: the picker reads Root team, no strip, the root team's own account; the    |
//   |                              | report link carries no pick                                                        |
//   | OffersRootSellingWarehouses  | the picker: Root team first, then the selling teams and the warehouses — never an  |
//   |                              | admin team                                                                         |
//   | ASellingTeamPicked           | Toko Melati's accounts under the strip, the pick in the address; a row → its page  |
//   |                              | with the pick; back → the same team's list; the report → the same team's report    |
//   | AWarehousePicked             | Gudang Pusat's two accounts under the strip — no seller's                          |
//   | BackToRootTeam               | picking Root team again drops the pick: the root team's own list, no strip         |
//   | RootsWriteIsBadged           | on the picked team's account page, Root's transfer row carries *by Root team*      |
//   | ReportUnderThePick           | the report opened with a pick: the strip, and its way back keeps the pick          |
//   | TheAdministrator             | the System Administrator picks a warehouse the same way, acting as themselves      |
//   | TheAdminTeamUnchanged        | the admin team: no bar, no picker — a `?team=` names nothing there                 |
//   | APickNamingNoOfferedTeam     | `?team=` of a team the picker does not offer: the bar and a prompt, no money drawn |

const routes = [rootMoneyRoutes()];
const AtAccounts = routedPage(routes, "/financial-accounts");
const AtMelati = routedPage(routes, "/financial-accounts?team=12");
const AtMelatisBca = routedPage(routes, "/financial-accounts/1301?team=12");
const AtGudangsReport = routedPage(routes, "/financial-accounts/report?team=11");
const AtAnAdminTeam = routedPage(routes, "/financial-accounts?team=9");

const meta = {
  title: "Pages/Every Team/Accounts/List/RootTeam",
  component: AtAccounts,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: asRootOnTheRootTeam,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The list's row for an account, once the list has answered. */
async function row(canvasElement: HTMLElement, id: bigint) {
  return within(canvasElement).findByTestId(`account-row-${id}`, {}, { timeout: 8000 });
}

/** No pick: the root team's own money, as #176 built it — the bar's picker reads Root team, no strip. */
export const OwnMoneyByDefault: Story = {
  name: "Own money by default",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await row(canvasElement, BCA_KANTOR_PUSAT);
    await pickerReads(canvasElement, "Root team");
    await expect(canvas.getByTestId("root-money-scope-bar")).toBeVisible();
    await expect(canvas.queryByTestId("root-money-acting-as")).toBeNull();
    await expect(canvas.queryByTestId("root-money-pick-team")).toBeNull();
    await expect(canvas.queryByTestId("account-row-1301")).toBeNull();
    await at(canvasElement, "/financial-accounts");

    await userEvent.click(canvas.getByTestId("open-account-report"));
    await at(canvasElement, "/financial-accounts/report");
  },
};

/** The picker offers Root team first, then every selling team and warehouse — an admin team never. */
export const OffersRootSellingWarehouses: Story = {
  name: "Offers Root team, sellers and warehouses",
  beforeEach: withAnAdminTeamListed,
  play: async ({ canvasElement }) => {
    await row(canvasElement, BCA_KANTOR_PUSAT);

    const codes = await offeredCodes(canvasElement);
    await expect(codes[0]).toBe("ROOT");
    await expect([...new Set(codes)].sort()).toEqual(["ROOT", "SL-01", "SL-02", "SL-03", "WH-01", "WH-02"]);
  },
};

/** Toko Melati picked: its accounts under the strip, the pick in the address and in every link between the screens. */
export const ASellingTeamPicked: Story = {
  name: "A selling team picked",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await row(canvasElement, BCA_KANTOR_PUSAT);

    await pickTeam(canvasElement, "SL-01");

    await userEvent.click(await row(canvasElement, 1301n));
    await at(canvasElement, "/financial-accounts/1301?team=12");
    await canvas.findByTestId("financial-account-page", {}, { timeout: 8000 });
    await actingAs(canvasElement);
    await expect(canvas.queryByTestId(`account-row-${BCA_KANTOR_PUSAT}`)).toBeNull();

    await userEvent.click(canvas.getByTestId("back-to-accounts").querySelector("a") ?? canvas.getByTestId("back-to-accounts"));
    await at(canvasElement, "/financial-accounts?team=12");
    await row(canvasElement, 1302n);
    await expect(canvas.getByTestId("financial-accounts-page")).toHaveTextContent("Toko Melati");
    await expect(canvas.getByTestId("open-create-account")).toBeVisible();
    await pickerReads(canvasElement, "Toko Melati");

    await userEvent.click(canvas.getByTestId("open-account-report"));
    await at(canvasElement, "/financial-accounts/report?team=12");
    await actingAs(canvasElement);
  },
};

/** Gudang Pusat picked: a warehouse's own two accounts, under the strip — nothing of a seller's. */
export const AWarehousePicked: Story = {
  name: "A warehouse picked",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await row(canvasElement, BCA_KANTOR_PUSAT);

    await pickTeam(canvasElement, "WH-01");

    await row(canvasElement, 1306n);
    await row(canvasElement, 1307n);
    await at(canvasElement, "/financial-accounts?team=11");
    await actingAs(canvasElement);
    await expect(canvas.queryByTestId("account-row-1301")).toBeNull();
    await expect(canvas.queryByTestId(`account-row-${BCA_KANTOR_PUSAT}`)).toBeNull();
    await expect(canvas.getByTestId("financial-accounts-page")).toHaveTextContent("Gudang Pusat");
  },
};

/** Picking Root team again leaves the picked team: the root team's own list, the pick gone from the address. */
export const BackToRootTeam: Story = {
  name: "Back to Root team",
  render: () => <AtMelati />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await row(canvasElement, 1301n);

    await pickTeam(canvasElement, "ROOT");

    await row(canvasElement, BCA_KANTOR_PUSAT);
    await at(canvasElement, "/financial-accounts");
    await expect(canvas.queryByTestId("root-money-acting-as")).toBeNull();
    await expect(canvas.queryByTestId("account-row-1301")).toBeNull();
  },
};

/** What Root moved in the picked team names its person with *by Root team* — the server's own is_override. */
export const RootsWriteIsBadged: Story = {
  name: "Root's write is badged",
  render: () => <AtMelatisBca />,
  beforeEach: () => {
    accountLogByForStory(1412n, 61n, true);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const way = await canvas.findByTestId("account-log-way-1412", {}, { timeout: 8000 });
    await waitFor(() => expect(within(way).getByTestId("root-team-badge")).toBeVisible(), { timeout: 5000 });
    await expect(within(canvas.getByTestId("account-log-way-1409")).queryByTestId("root-team-badge")).toBeNull();
    await actingAs(canvasElement);
  },
};

/** The report opened with a pick (a pasted link): the picked team's report under the strip; back keeps the pick. */
export const ReportUnderThePick: Story = {
  name: "Report under the pick",
  render: () => <AtGudangsReport />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByTestId("account-report-page", {}, { timeout: 8000 });
    await actingAs(canvasElement);
    await expect(canvas.getByTestId("account-report-page")).toHaveTextContent("Gudang Pusat");

    await userEvent.click(within(canvas.getByTestId("account-report-page")).getByRole("link", { name: /Accounts/ }));
    await at(canvasElement, "/financial-accounts?team=11");
    await row(canvasElement, 1306n);
  },
};

/** The System Administrator, the root team's other role, picks a warehouse the same way. */
export const TheAdministrator: Story = {
  name: "The Administrator",
  beforeEach: asTheAdministrator,
  play: async ({ canvasElement }) => {
    await row(canvasElement, BCA_KANTOR_PUSAT);

    await pickTeam(canvasElement, "WH-01");

    await row(canvasElement, 1306n);
    await at(canvasElement, "/financial-accounts?team=11");
    await actingAs(canvasElement, "System Administrator");
  },
};

/** The admin team keeps its screens as they are: no bar, no picker, and a `?team=` in the address changes nothing. */
export const TheAdminTeamUnchanged: Story = {
  name: "The admin team unchanged",
  render: () => <AtMelati />,
  beforeEach: asTheAdminTeam,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByTestId("financial-accounts-page", {}, { timeout: 8000 });
    await expect(canvas.queryByTestId("root-money-scope-bar")).toBeNull();
    await expect(canvas.queryByTestId("root-money-team-picker")).toBeNull();
    await expect(canvas.queryByTestId("account-row-1301")).toBeNull();
  },
};

/** A hand-edited `?team=` naming no team the picker offers (an admin team): the bar and a prompt — nobody's money drawn. */
export const APickNamingNoOfferedTeam: Story = {
  name: "A pick naming no offered team",
  render: () => <AtAnAdminTeam />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(
      () =>
        expect(canvas.getByTestId("root-money-pick-team")).toHaveTextContent(
          "Pick Root team, a selling team or a warehouse to see and manage its money.",
        ),
      { timeout: 8000 },
    );
    await expect(canvas.getByTestId("root-money-scope-bar")).toBeVisible();
    await expect(canvas.queryByTestId("financial-accounts-page")).toBeNull();
    await expect(canvas.queryByTestId("root-money-acting-as")).toBeNull();
  },
};
