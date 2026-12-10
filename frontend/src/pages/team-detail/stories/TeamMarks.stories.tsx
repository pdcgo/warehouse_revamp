import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { routedPage } from "../../../../.storybook/pageStory";
import { asPlatformOnly, asRole } from "../../../../.storybook/sessionScenario";
import { teamMarkScenario } from "../../../../.storybook/teamMarkStub";
import { toaster } from "../../../components/feedback/Toaster";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../../i18n/config";
import { TeamDetailPage } from "../index";

// A TEAM'S PAGE → PRIORITAS AND RISET (backlog #343 part A; an-administrator-marks-a-team-prioritas,
// a-research-team-marks-its-research-products). The team's marks as the Teams row's badges, beside its name; and for
// Root and the Administrator on a SELLING team the row's two ⋯ items among the page's header actions, beside Edit —
// three labelled buttons on a desktop, folded behind one ⋯ on a phone (HeaderActions). A mark written here re-reads the
// page (useTeamDetail is a `teams` reader). The server is .storybook/teamMarkStub.ts.
//
// Toko Melati (12, SL-01) has neither mark, Toko Kenanga (13, SL-02) both; Gudang Pusat (11) is a warehouse.

const routes = [{ path: "/teams/:teamId", element: <TeamDetailPage backTo="/teams" /> }];
const AtTokoMelati = routedPage(routes, "/teams/12");
const AtTokoKenanga = routedPage(routes, "/teams/13");
const AtGudangPusat = routedPage(routes, "/teams/11");

const meta = {
  title: "Pages/Teams/TeamDetailPage/TeamMarks",
  component: AtTokoKenanga,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asPlatformOnly(Role.ROOT)();
  },
} satisfies Meta<typeof AtTokoKenanga>;

export default meta;
type Story = StoryObj<typeof meta>;

const t = (key: string, options?: Record<string, unknown>) => i18n.t(key, options);

/** The badge sits right after the team's name — never pushed to the far edge of the page. */
async function besideTheName(canvas: ReturnType<typeof within>, name: string, badge: string) {
  const gap = canvas.getByTestId(badge).getBoundingClientRect().left - canvas.getByText(name).getBoundingClientRect().right;
  await expect(gap).toBeGreaterThan(0);
  await expect(gap).toBeLessThan(24);
}

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("team-detail-name", {}, { timeout: 5000 });
  return canvas;
}

/** TOKO KENANGA ON A DESKTOP — both badges beside its name; Edit, *Hapus Prioritas* and *Hapus Tim Riset* as the header's
 * three labelled buttons. */
export const TheMarksBesideTheName: Story = {
  name: "Badges and actions",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const name = within(canvas.getByTestId("team-detail-name"));

    await waitFor(() => expect(name.getByTestId("team-priority-badge-SL-02")).toBeVisible(), { timeout: 5000 });
    await expect(name.getByTestId("team-priority-badge-SL-02")).toHaveTextContent(t("discover.division.priority"));
    await expect(name.getByTestId("team-research-badge-SL-02")).toHaveTextContent(t("discover.division.research"));
    await besideTheName(canvas, "Toko Kenanga", "team-priority-badge-SL-02");

    await expect(canvas.getByTestId("team-detail-edit")).toBeVisible();
    await expect(canvas.getByTestId("priority-team-SL-02")).toHaveTextContent(t("teams.marks.removePriority"));
    await expect(canvas.getByTestId("research-team-SL-02")).toHaveTextContent(t("teams.marks.removeResearch"));
    // Three actions fit a desktop header: no ⋯.
    await expect(canvas.queryByTestId("team-detail-actions")).toBeNull();
  },
};

/** WRITES — *Jadikan Prioritas* on Toko Melati's page sends TeamPrioritySet {12, on}; the page re-reads: the badge appears
 * beside the name, the button reads *Hapus Prioritas*, the toast names the team. */
export const AMarkWrittenHereShowsHere: Story = {
  name: "Make Priority here (writes)",
  render: () => <AtTokoMelati />,
  play: async ({ canvasElement }) => {
    toaster.remove();
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryByTestId("team-priority-badge-SL-01")).toBeNull();

    await userEvent.click(await canvas.findByTestId("priority-team-SL-01"));

    await waitFor(() => expect(canvas.getByTestId("team-priority-badge-SL-01")).toBeVisible(), { timeout: 5000 });
    await expect(teamMarkScenario.calls).toEqual([{ rpc: "TeamPrioritySet", teamId: 12n, on: true }]);
    await waitFor(() => expect(canvas.getByTestId("priority-team-SL-01")).toHaveTextContent(t("teams.marks.removePriority")));
    await waitFor(() => expect(screen.getByText(t("teams.marks.priorityOn", { name: "Toko Melati" }))).toBeVisible(), {
      timeout: 5000,
    });
  },
};

/** WRITES — *Hapus Tim Riset* on Toko Kenanga's page sends TeamResearchSet {13, off}; the Riset badge goes, Prioritas
 * stays. */
export const ResearchTakenAwayHere: Story = {
  name: "Remove Research Team here (writes)",
  play: async ({ canvasElement }) => {
    toaster.remove();
    const canvas = await loaded(canvasElement);
    await canvas.findByTestId("team-research-badge-SL-02", {}, { timeout: 5000 });

    await userEvent.click(canvas.getByTestId("research-team-SL-02"));

    await waitFor(() => expect(canvas.queryByTestId("team-research-badge-SL-02")).toBeNull(), { timeout: 5000 });
    await expect(teamMarkScenario.calls).toEqual([{ rpc: "TeamResearchSet", teamId: 13n, on: false }]);
    await expect(canvas.getByTestId("team-priority-badge-SL-02")).toBeVisible();
    await waitFor(() => expect(screen.getByText(t("teams.marks.researchOff", { name: "Toko Kenanga" }))).toBeVisible(), {
      timeout: 5000,
    });
  },
};

/** A WAREHOUSE'S PAGE — Edit only: no mark to offer, no badge. */
export const NoneOnAWarehouse: Story = {
  name: "None on a warehouse",
  render: () => <AtGudangPusat />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("team-detail-edit")).toBeVisible());
    await expect(canvas.queryByTestId("priority-team-WH-01")).toBeNull();
    await expect(canvas.queryByTestId("research-team-WH-01")).toBeNull();
    await expect(canvas.queryByTestId("team-priority-badge-WH-01")).toBeNull();
    await expect(canvas.queryByTestId("team-research-badge-WH-01")).toBeNull();
  },
};

/** NOT FOR A TEAM'S OWN PEOPLE — a Selling Owner on Toko Kenanga's page sees its badges, and no action at all. */
export const NotForATeamsOwnPeople: Story = {
  name: "Not for a team's own people",
  beforeEach: asRole(Role.SELLING_OWNER),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("team-priority-badge-SL-02")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("priority-team-SL-02")).toBeNull();
    await expect(canvas.queryByTestId("research-team-SL-02")).toBeNull();
    await expect(canvas.queryByTestId("team-detail-edit")).toBeNull();
    await expect(canvas.queryByTestId("team-detail-actions")).toBeNull();
  },
};

/** ON A PHONE — the three actions fold behind one ⋯ (a-phone-header-action-is-an-icon), each with its icon and its name;
 * the badges stay beside the name. Ends with the ⋯ open. */
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("team-research-badge-SL-02")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("team-detail-name").getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    await besideTheName(canvas, "Toko Kenanga", "team-priority-badge-SL-02");

    await userEvent.click(canvas.getByTestId("team-detail-actions"));
    await waitFor(() => expect(screen.getByTestId("priority-team-SL-02")).toBeVisible());
    await expect(screen.getByTestId("priority-team-SL-02")).toHaveTextContent(t("teams.marks.removePriority"));
    await expect(screen.getByTestId("research-team-SL-02")).toHaveTextContent(t("teams.marks.removeResearch"));
    await expect(screen.getByTestId("team-detail-edit")).toHaveTextContent(t("teams.edit"));
  },
};

/** WRITES ON A PHONE — *Hapus Prioritas* from the ⋯ sends {13, off}; the badge goes. */
export const MobileWrites: Story = {
  name: "Mobile — Remove Priority (writes)",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    toaster.remove();
    const canvas = await loaded(canvasElement);
    await canvas.findByTestId("team-priority-badge-SL-02", {}, { timeout: 5000 });

    await userEvent.click(canvas.getByTestId("team-detail-actions"));
    await waitFor(() => expect(screen.getByTestId("priority-team-SL-02")).toBeVisible());
    await userEvent.click(screen.getByTestId("priority-team-SL-02"));

    await waitFor(() => expect(canvas.queryByTestId("team-priority-badge-SL-02")).toBeNull(), { timeout: 5000 });
    await expect(teamMarkScenario.calls).toEqual([{ rpc: "TeamPrioritySet", teamId: 13n, on: false }]);
  },
};
