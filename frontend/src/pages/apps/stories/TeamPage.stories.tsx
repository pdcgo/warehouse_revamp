import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { formatUnixDateTimeShort } from "../../../lib/datetime";
import { TeamType } from "../../../gen/warehouse/team/v1/team_pb";
import { appScenario, appSeed, withApps } from "../../../../.storybook/appScenario";
import { userEvent } from "../../../lib/userEventStory";
import {
  APPS_META,
  PHONE,
  SELLING_TEAM,
  asRootInSellingTeam,
  asRootTeamAdministrator,
  asSellingMember,
  asWarehouseMember,
  detailLoaded,
  historyLoaded,
  tr,
  versionOrder,
} from "./kit";

// APLIKASI — a team's page (*what a team sees*, ⚠ my spec as written): only the apps shown to its team type that have a
// version — the name, the description, the newest version and its date, Unduh (the newest) and Detail. No ticks, no
// add, no ⋯; an app with no version yet is Root's alone. The root team's Administrator sees what is shown to *Root* and
// does not manage (*who manages*, ⚠); Root acting inside another team sees that team's page. Nothing shown to it: an
// empty state that offers nothing. Every list here is the SERVER'S answer (the stub plays app_service's AppList by the
// scoped team's type) — the page filters nothing.

const SEED_APPS = appSeed();

const meta = {
  title: "Pages/Every Team/Apps/Teams",
  ...APPS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const rowIds = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll("[data-testid^='apps-row-']")].map((row) => row.getAttribute("data-testid"));

/** Nothing of Root's: no add, no ticks, no ⋯, no uploader column. */
async function managesNothing(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await expect(canvas.getByTestId("apps-page")).not.toHaveAttribute("data-manages");
  await expect(canvas.queryByTestId("apps-add")).toBeNull();
  await expect(canvasElement.querySelector("[data-testid^='apps-show-']")).toBeNull();
  await expect(canvasElement.querySelector("[data-testid^='apps-actions-']")).toBeNull();
  await expect(canvasElement.querySelector("[data-testid^='apps-uploader-']")).toBeNull();
  await expect(canvas.queryByText(tr("apps.table.showTo"))).toBeNull();
}

// A SELLING MEMBER: San Warehouse Extension alone — Label Printer Helper is the warehouses', Root Tool Root's, and Draft
// App, though ticked Selling, has no version yet. Unduh asks for its newest version; Detail is the app's page.
export const SellingMember: Story = {
  name: "Selling member — its apps, Unduh and Detail",
  beforeEach: asSellingMember,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("apps-row-1", {}, { timeout: 5000 });
    // Asked as Toko Melati — the server answers by its type.
    await expect(appScenario.listAsks.map((ask) => ask.teamId)).toEqual([SELLING_TEAM]);
    await expect(rowIds(canvasElement)).toEqual(["apps-row-1"]);
    await managesNothing(canvasElement);
    await waitFor(() => expect(canvas.getByText(tr("apps.subtitleTeam"))).toBeVisible(), { timeout: 5000 });

    const newest = SEED_APPS[0]!.versions[0]!;
    await expect(canvas.getByTestId("apps-latest-1")).toHaveTextContent(newest.version);
    await expect(canvas.getByTestId("apps-latest-date-1")).toHaveTextContent(formatUnixDateTimeShort(newest.uploadedAtUnix));
    await expect(canvas.getByTestId("apps-detail-1")).toHaveTextContent(tr("apps.detail.open"));
    await expect(canvas.getByTestId("apps-detail-1")).toHaveAttribute("href", "/apps/1");

    await userEvent.click(canvas.getByTestId("apps-download-1"));
    await waitFor(() => expect(appScenario.downloadAsks).toEqual([newest.id]), { timeout: 5000 });
    await waitFor(() => expect(window.open).toHaveBeenCalledTimes(1));
  },
};

// A WAREHOUSE MEMBER: San Warehouse Extension and Label Printer Helper — both ticked Warehouse, both with a version.
export const WarehouseMember: Story = {
  name: "Warehouse member — its two apps",
  beforeEach: asWarehouseMember,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("apps-row-2", {}, { timeout: 5000 });
    await expect(rowIds(canvasElement)).toEqual(["apps-row-1", "apps-row-2"]);
    await managesNothing(canvasElement);
    await userEvent.click(canvas.getByTestId("apps-download-2"));
    await waitFor(() => expect(appScenario.downloadAsks).toEqual([SEED_APPS[1]!.versions[0]!.id]), { timeout: 5000 });
  },
};

// THE ROOT TEAM'S ADMINISTRATOR (*who manages*, ⚠): sees what is shown to Root — Root Tool — and manages nothing.
export const RootTeamAdministrator: Story = {
  name: "Root team's Administrator — sees Root's, manages nothing",
  beforeEach: asRootTeamAdministrator,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("apps-row-3", {}, { timeout: 5000 });
    await expect(rowIds(canvasElement)).toEqual(["apps-row-3"]);
    await managesNothing(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("apps-download-3")).toBeVisible(), { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId("apps-detail-3")).toBeVisible(), { timeout: 5000 });
  },
};

// ROOT ACTING INSIDE A SELLING TEAM (revamp's root-team reach): that team's page, as the server answers it — the selling
// view, asked for Toko Melati; Root manages only from the root team.
export const RootInsideASellingTeam: Story = {
  name: "Root inside a selling team — that team's page",
  beforeEach: asRootInSellingTeam,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("apps-row-1", {}, { timeout: 5000 });
    await expect(rowIds(canvasElement)).toEqual(["apps-row-1"]);
    await expect(appScenario.listAsks.map((ask) => ask.teamId)).toEqual([SELLING_TEAM]);
    await managesNothing(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("apps-detail-1")).toBeVisible(), { timeout: 5000 });
  },
};

// THE HISTORY, AS A TEAM READS IT (*the history*, ⚠ shown to everyone who sees the app): Detail opens the app's page —
// every version, newest first, with Unduh — and no Hapus.
export const ATeamReadsTheHistoryWithoutDelete: Story = {
  name: "Detail — the page's Riwayat, every version, no Hapus",
  beforeEach: asSellingMember,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId("apps-detail-1", {}, { timeout: 5000 }));
    await detailLoaded(canvasElement);
    const history = canvas.getByTestId("app-detail-history");
    await historyLoaded(history);
    await expect(versionOrder(history)).toEqual(["13", "12", "11"]);
    await expect(canvasElement.querySelector("[data-testid^='apps-version-delete-']")).toBeNull();

    await userEvent.click(within(history).getByTestId("apps-version-download-12"));
    await waitFor(() => expect(appScenario.downloadAsks).toEqual([12n]), { timeout: 5000 });
  },
};

// NOTHING SHOWN TO THIS TEAM (an-empty-list-shows-a-hint): words saying no app is shared with it yet — and nothing to
// press, since adding is Root's alone (a write control hidden from a role takes its hint with it). Here the only app
// ticked Selling has no version, so a selling member sees none.
export const NothingSharedWithThisTeam: Story = {
  name: "Nothing shared yet — the empty state",
  beforeEach: [asSellingMember, withApps((app) => app.versions.length === 0 || !app.showTo.includes(TeamType.SELLING))],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = await canvas.findByTestId("apps-empty", {}, { timeout: 5000 });
    await expect(empty).toHaveTextContent(tr("apps.empty.teamTitle"));
    await expect(empty).toHaveTextContent(tr("apps.empty.teamDescription", { type: "Selling" }));
    await expect(canvas.queryByTestId("apps-empty-add")).toBeNull();
    await expect(canvas.queryByTestId("apps-add")).toBeNull();
    await expect(canvas.queryByTestId("apps-table")).toBeNull();
    await expect(canvas.queryByTestId("apps-pager")).toBeNull();
  },
};

// A PHONE: a member's blocks — Unduh and Detail on each, no ⋯; Detail opens the app's page, its history on it.
export const PhoneWarehouseMember: Story = {
  name: "Phone · warehouse member",
  globals: PHONE,
  beforeEach: asWarehouseMember,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const block = await canvas.findByTestId("apps-row-2", {}, { timeout: 5000 });
    await expect(canvas.queryAllByRole("columnheader")).toHaveLength(0);
    await managesNothing(canvasElement);
    await waitFor(() => expect(within(block).getByTestId("apps-download-2")).toBeVisible(), { timeout: 5000 });
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);

    await userEvent.click(within(block).getByTestId("apps-detail-2"));
    await detailLoaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("apps-version-21")).toBeVisible(), { timeout: 5000 });
    await expect(screen.queryByTestId("apps-version-delete-21")).toBeNull();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
