import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, spyOn, waitFor, within } from "storybook/test";

import { callsOf } from "../../../.storybook/holdRpc";
import i18n from "../../i18n/config";
import { teamClient } from "../../api/clients";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { userEvent } from "../../lib/userEventStory";
import { TeamSelect } from "./TeamSelect";

// ONLY THESE TEAMS (the-liability-popups-pick-a-team-with-team-select): a list the page already knows — Buat
// Pembayaran's teams this team owes, Atur Ketentuan's teams without a limit of their own — offered in the caller's order,
// their names and types read for THOSE ids only (TeamByIds), never the whole team list (TeamList). An empty list offers
// nothing and says so. Without the option every TeamSelect asks exactly what it asked before.
// (Beside TeamSelect.stories.tsx, which holds 17 stories already.)
//
// The fixtures' teams: 11 Gudang Pusat WH-01 · 12 Toko Melati SL-01 · 13 Toko Kenanga SL-02 · 14 Gudang Cabang WH-02 ·
// 15 Toko Anggrek SL-03.

const meta = {
  title: "Components/Teams/TeamSelect/OnlyTheseTeams",
  component: TeamSelect,
  args: { onChange: fn(), onlyTeamIds: [15n, 11n, 13n] },
  beforeEach: () => {
    const teamList = spyOn(teamClient, "teamList");
    const teamByIds = spyOn(teamClient, "teamByIds");
    return () => {
      teamList.mockRestore();
      teamByIds.mockRestore();
    };
  },
} satisfies Meta<typeof TeamSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

const codesShown = () =>
  screen.queryAllByTestId(/^team-select-option-/).map((o) => o.dataset.testid!.replace("team-select-option-", ""));

/** Opens the list and waits for its first option to show. */
async function openList(canvasElement: HTMLElement, firstCode: string) {
  await userEvent.click(within(canvasElement).getByRole("combobox"));
  await waitFor(() => expect(screen.getByTestId(`team-select-option-${firstCode}`)).toBeVisible(), { timeout: 5000 });
}

/** Exactly the teams asked for — Toko Melati and Gudang Cabang, never offered, are not in the list. */
export const OffersOnlyThoseTeams: Story = {
  name: "Offers only those teams",
  play: async ({ canvasElement }) => {
    await openList(canvasElement, "SL-03");

    await expect([...codesShown()].sort()).toEqual(["SL-02", "SL-03", "WH-01"]);
    await expect(screen.queryByTestId("team-select-option-SL-01")).toBeNull();
    await expect(screen.queryByTestId("team-select-option-WH-02")).toBeNull();
  },
};

/** In the CALLER'S order — Anggrek, Pusat, Kenanga — not the read's (by id). */
export const InTheCallersOrder: Story = {
  name: "In the caller's order",
  play: async ({ canvasElement }) => {
    await openList(canvasElement, "SL-03");

    await expect(codesShown()).toEqual(["SL-03", "WH-01", "SL-02"]);
  },
};

/**
 * Named by ONE by-ids read for those ids alone — the whole team list (TeamList) is never asked. Each option carries its
 * type badge, since the list mixes warehouses and selling teams.
 */
export const ReadForThoseIdsOnly: Story = {
  name: "Read for those ids only",
  play: async ({ canvasElement }) => {
    await openList(canvasElement, "SL-03");

    await expect(callsOf(teamClient.teamList)).toHaveLength(0);
    const asked = callsOf(teamClient.teamByIds).map(
      (call) => ((call[0] as { filter?: { ids?: bigint[] } }).filter?.ids ?? []).map(String).sort(),
    );
    await expect(asked).toEqual([["11", "13", "15"]]);

    await expect(screen.getByTestId("team-select-option-WH-01")).toHaveTextContent("Gudang Pusat");
    // A warehouse is its own identity — its code as a badge under its name, no type badge (a-picker-option-leads-with-its-kind).
    await expect(screen.getByTestId("team-select-code-WH-01")).toHaveTextContent("WH-01");
    await expect(within(screen.getByTestId("team-select-option-WH-01")).queryByText("Warehouse")).toBeNull();
    await expect(within(screen.getByTestId("team-select-option-SL-03")).getByText("Selling")).toBeVisible();
  },
};

/** The search still filters by name or code — within those teams only. */
export const SearchesByNameOrCode: Story = {
  name: "Searches by name or code",
  play: async ({ canvasElement }) => {
    const input = within(canvasElement).getByRole("combobox");
    await openList(canvasElement, "SL-03");

    await userEvent.click(input);
    await userEvent.paste("WH-01");
    await waitFor(() => expect(codesShown()).toEqual(["WH-01"]), { timeout: 5000 });

    await userEvent.clear(input);
    await userEvent.paste("kenanga");
    await waitFor(() => expect(codesShown()).toEqual(["SL-02"]), { timeout: 5000 });
  },
};

/** AN EMPTY LIST offers nothing and says so — and asks nothing at all. */
export const AnEmptyListSaysSo: Story = {
  name: "An empty list says so",
  args: { onlyTeamIds: [] },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("combobox"));

    const none = await screen.findByTestId("team-select-none-offered", {}, { timeout: 5000 });
    await waitFor(() => expect(none).toBeVisible(), { timeout: 5000 });
    await expect(none).toHaveTextContent(i18n.t("teamSelect.noneOffered"));
    await expect(codesShown()).toEqual([]);
    await expect(callsOf(teamClient.teamList)).toHaveLength(0);
    await expect(callsOf(teamClient.teamByIds)).toHaveLength(0);
  },
};

/** It composes with `excludeTeamIds` (Gudang Pusat left out) and `optionNote` (a note beside each team offered). */
export const ComposesWithExcludeAndNote: Story = {
  name: "Composes with exclude and a note",
  args: {
    excludeTeamIds: [11n],
    optionNote: (id: bigint) => <span data-testid={`note-${id}`}>Utang #{id.toString()}</span>,
  },
  play: async ({ canvasElement }) => {
    await openList(canvasElement, "SL-03");

    await expect(codesShown()).toEqual(["SL-03", "SL-02"]);
    await expect(screen.getByTestId("team-select-option-SL-02")).toHaveTextContent("Utang #13");
    await expect(screen.queryByTestId("note-11")).toBeNull();
  },
};

/** A picked team (a prefilled form) shows its name and badge, read by its id like the rest. */
export const APickedTeamShowsItsName: Story = {
  name: "A picked team shows its name",
  args: { value: 13n },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByRole("combobox")).toHaveValue("Toko Kenanga"), { timeout: 5000 });
    const shown = within(canvas.getByTestId("team-select-selected"));
    await expect(shown.getByText("Toko Kenanga")).toBeVisible();
    await expect(shown.getByText("Selling")).toBeVisible();
    await expect(callsOf(teamClient.teamList)).toHaveLength(0);
  },
};

/** Picking one emits its id, as every TeamSelect does. */
export const PickingEmitsTheId: Story = {
  name: "Picking emits the id",
  play: async ({ args, canvasElement }) => {
    await openList(canvasElement, "SL-03");

    await userEvent.click(screen.getByTestId("team-select-option-WH-01"));
    await waitFor(() => expect(args.onChange).toHaveBeenCalledWith(11n));
  },
};

/**
 * WITHOUT THE OPTION — every existing TeamSelect — the request is today's, byte for byte: one TeamList for every team of
 * the type, a page of 200, and no by-ids read at all; the list is the whole read.
 */
export const WithoutItTodaysRead: Story = {
  name: "Without it, today's read",
  args: { onlyTeamIds: undefined, teamType: TeamType.WAREHOUSE },
  play: async ({ canvasElement }) => {
    await openList(canvasElement, "WH-01");

    const calls = callsOf(teamClient.teamList);
    await expect(calls).toHaveLength(1);
    const req = calls[0]![0] as { filter?: { teamType?: TeamType }; page?: { page?: number; limit?: number }; dataRequest?: unknown[] };
    await expect(req.filter).toEqual({ teamType: TeamType.WAREHOUSE });
    await expect(req.page).toEqual({ page: 1, limit: 200 });
    await expect(Object.keys(req).sort()).toEqual(["dataRequest", "filter", "page"]);
    await expect(callsOf(teamClient.teamByIds)).toHaveLength(0);
    await expect([...codesShown()].sort()).toEqual(["WH-01", "WH-02"]);
  },
};
