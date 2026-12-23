import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../.storybook/pageStory";
import { asRole } from "../../../.storybook/sessionScenario";
import { callsOf } from "../../../.storybook/holdRpc";
import { liabilityTermsClient } from "../../api/clients";
import { openRowMenu, openRowSheet, pickRowMenuItem } from "../../components/chrome/rowMenuStory";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../lib/userEventStory";
import { LiabilityLimitsPage } from "./index";
import { testsAt } from "../../../.storybook/testViewport";

// KEWAJIBAN ▸ BATAS & KETENTUAN (/liability/limits) — every limit Gudang Pusat (11) set, the default row first, and the
// change log of all of them (owner B, liability-is-its-own-menu-of-three — out of the team page; the prototype accepted as
// drawn, owner "A"). The stub serves the fixtures' terms: the default (unlimited), Toko Melati 10.000.000 (it owes
// 8.700.000 — 87%, near), Toko Kenanga frozen, Gudang Cabang 5.000.000 (it owes 6.200.000 — over); Toko Anggrek has no
// limit of its own and sits on the default.

const AtLimits = routedPage(
  [
    { path: "/liability/limits", element: <LiabilityLimitsPage /> },
    marker("/liability/:counterpartyId", "at-pair-detail"),
  ],
  "/liability/limits",
);

const meta = {
  title: "Pages/Every Team/Liability/Limits",
  component: LiabilityLimitsPage,
  render: () => <AtLimits />,
  parameters: { signedIn: true, dataRouter: true },
  globals: testsAt("desktop1440"),
  // Gudang Pusat's Owner — limits are theirs to set (the-warehouse-admin-equals-the-owner-except-money).
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_OWNER)();
  },
} satisfies Meta<typeof LiabilityLimitsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

const rowIds = (canvasElement: HTMLElement) =>
  Array.from(canvasElement.querySelectorAll("[data-testid^='liability-limits-row-']"))
    .map((el) => el.getAttribute("data-testid")!)
    .filter((id) => /^liability-limits-row-\d+$/.test(id))
    .map((id) => id.replace("liability-limits-row-", ""));

async function listed(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("liability-limits-list", {}, { timeout: 5000 });
  await waitFor(() => expect(canvas.getByTestId("liability-limits-team-12")).toHaveTextContent("Toko Melati"), { timeout: 4000 });
  return canvas;
}

/**
 * THE LIMITS: the default leads (*Default — every team without its own*, with how many teams are on it), then each team's
 * own — Toko Melati 87% of Rp 10.000.000 (near), Toko Kenanga frozen, Gudang Cabang past its Rp 5.000.000 (over).
 * *Set Terms* at the top right.
 */
export const Limits: Story = {
  name: "Limits",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);

    await expect(rowIds(canvasElement)).toEqual(["0", "12", "13", "14"]);
    await expect(canvas.getByTestId("liability-limits-team-0")).toHaveTextContent("Default — every team without its own");
    await waitFor(() => expect(canvas.getByTestId("liability-limits-default-count")).toHaveTextContent("Teams on it now: 1"));
    await expect(canvas.getByTestId("liability-limits-limit-0")).toHaveTextContent("Unlimited");
    await expect(canvas.getByTestId("liability-limits-used-12")).toHaveTextContent("87%");
    await expect(canvas.getByTestId("liability-limits-used-12-warn")).toBeInTheDocument();
    await expect(canvas.getByTestId("liability-limits-limit-13")).toHaveTextContent("Frozen");
    await expect(canvas.getByTestId("liability-limits-used-14-warn")).toBeInTheDocument();
    await expect(canvas.getByTestId("liability-limits-set")).toBeVisible();
  },
};

/** A team's ⋯: *Edit Terms*, then *Remove Terms*. */
export const ATeamsRowMenu: Story = {
  name: "A team's menu",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);

    const { menu } = await openRowMenu(canvas.getByTestId("liability-limits-row-12"), "liability-limits-row-menu-12");
    await expect(within(menu).getByTestId("liability-limits-edit-12")).toBeVisible();
    await expect(within(menu).getByTestId("liability-limits-remove-12")).toBeVisible();
  },
};

/** The default row's ⋯ holds *Edit Terms* alone — removing the default would lift every team on it at once. */
export const TheDefaultIsEditedNotRemoved: Story = {
  name: "The default row's menu",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);

    const { menu } = await openRowMenu(canvas.getByTestId("liability-limits-row-0"), "liability-limits-row-menu-0");
    await expect(within(menu).getByTestId("liability-limits-edit-0")).toBeVisible();
    await expect(within(menu).queryByTestId("liability-limits-remove-0")).toBeNull();
  },
};

/**
 * THE DEFAULT ROW'S DIALOG — its counterparty PINNED to the default, never a dropdown that could quietly set one real team's
 * terms instead (the old list's Default Terms, the-default-terms-row-is-a-dialog-on-the-list, now on this row).
 */
export const TheDefaultRowOpensItsPinnedDialog: Story = {
  name: "The default row's dialog",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);

    const { menu } = await openRowMenu(canvas.getByTestId("liability-limits-row-0"), "liability-limits-row-menu-0");
    await pickRowMenuItem(menu, "liability-limits-edit-0");
    await expect(await screen.findByTestId("terms-counterparty-fixed")).toBeInTheDocument();
    await expect(screen.queryByTestId("terms-counterparty")).toBeNull();
  },
};

/** *Edit Terms* opens the centred TermsEditDialog on the row — the team named, its limit chosen. */
export const EditALimit: Story = {
  name: "Edit terms — the centred dialog",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);

    const { menu } = await openRowMenu(canvas.getByTestId("liability-limits-row-12"), "liability-limits-row-menu-12");
    await pickRowMenuItem(menu, "liability-limits-edit-12");
    await waitFor(() => expect(screen.getByTestId("terms-counterparty-fixed")).toHaveTextContent("Toko Melati"));
    await expect(screen.getByTestId("terms-limit-amount")).toBeVisible();
  },
};

/** *Remove Terms* confirms first — the team falls back to the default; on yes the row leaves the list. */
export const RemoveALimitConfirms: Story = {
  name: "Remove terms — confirmed",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);

    const { menu } = await openRowMenu(canvas.getByTestId("liability-limits-row-13"), "liability-limits-row-menu-13");
    await pickRowMenuItem(menu, "liability-limits-remove-13");
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await expect(screen.getByRole("alertdialog")).toHaveTextContent("Toko Kenanga");
    await userEvent.click(confirm);

    await waitFor(() => expect(canvas.queryByTestId("liability-limits-row-13")).toBeNull());
  },
};

/**
 * *Set Terms* sets one for a team without its own — the same dialog, its picker the shared TeamSelect offering exactly
 * those teams (Toko Anggrek), inside the dialog, with its type badge (the-liability-popups-pick-a-team-with-team-select).
 * It starts empty — Save waits for a team.
 */
export const SetALimit: Story = {
  name: "Set terms for a team without one",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);

    await userEvent.click(canvas.getByTestId("liability-limits-set"));
    const picker = await screen.findByTestId("terms-counterparty");
    await waitFor(() => expect(picker).toBeVisible());
    await expect(within(picker).getByRole("combobox")).toHaveValue("");
    await expect(screen.getByTestId("terms-submit")).toBeDisabled();

    await userEvent.click(within(picker).getByRole("combobox"));
    const anggrek = await screen.findByTestId("team-select-option-SL-03");
    await waitFor(() => expect(anggrek).toBeVisible());
    await expect(anggrek).toHaveTextContent("Toko Anggrek");
    await expect(within(anggrek).getByText("Selling")).toBeVisible();
    // Only the team without a limit of its own — never one that has one, and the default row is its own dialog.
    const offered = screen.getAllByTestId(/^team-select-option-/).map((o) => o.dataset.testid);
    await expect(offered).toEqual(["team-select-option-SL-03"]);
    await expect(screen.getByRole("dialog")).toContainElement(anggrek);
  },
};

/**
 * A team PICKED through TeamSelect is the one whose terms are set: Toko Anggrek, frozen — the write names it, and its own
 * row lands on the page.
 */
export const SetALimitPicksTheTeam: Story = {
  name: "Set terms — the team picked is the one set",
  beforeEach: () => {
    const set = spyOn(liabilityTermsClient, "liabilityTermsSet");
    return () => set.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);

    await userEvent.click(canvas.getByTestId("liability-limits-set"));
    const picker = await screen.findByTestId("terms-counterparty");
    await waitFor(() => expect(picker).toBeVisible());
    await userEvent.click(within(picker).getByRole("combobox"));
    const anggrek = await screen.findByTestId("team-select-option-SL-03");
    await waitFor(() => expect(anggrek).toBeVisible());
    await userEvent.click(anggrek);
    await waitFor(() => expect(within(picker).getByRole("combobox")).toHaveValue("Toko Anggrek"));

    await userEvent.click(screen.getByTestId("terms-limit-frozen"));
    const save = screen.getByTestId("terms-submit");
    await waitFor(() => expect(save).toBeEnabled());
    await userEvent.click(save);

    await waitFor(() => expect(callsOf(liabilityTermsClient.liabilityTermsSet)).toHaveLength(1));
    const req = callsOf(liabilityTermsClient.liabilityTermsSet)[0]![0] as { counterpartyId: bigint; creditLimit?: number };
    await expect(req.counterpartyId).toBe(15n);
    await expect(req.creditLimit).toBe(0);
    await waitFor(() => expect(canvas.getByTestId("liability-limits-row-15")).toBeInTheDocument(), { timeout: 5000 });
  },
};

/** A team row opens its team page; the default row — not a pair — opens nothing. */
export const ATeamRowOpensItsPage: Story = {
  name: "A team row opens its team page",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);

    await userEvent.click(canvas.getByTestId("liability-limits-team-0"));
    await expect(canvas.queryByTestId("at-pair-detail")).toBeNull();
    await userEvent.click(canvas.getByTestId("liability-limits-team-12"));
    await expect(await canvas.findByTestId("at-pair-detail")).toBeInTheDocument();
  },
};

/** *Change history*: every team's limit changes — the log the team page showed per pair, here for all of them. */
export const ChangeHistory: Story = {
  name: "Change history",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);

    await userEvent.click(canvas.getByTestId("liability-limits-tab-history"));
    const table = await canvas.findByTestId("terms-history-table", {}, { timeout: 5000 });
    await waitFor(() => expect(table.querySelectorAll("tbody tr").length).toBeGreaterThan(1));
  },
};

/** A warehouse's ADMIN reads the limits — no Set Terms, no ⋯ (the-warehouse-admin-equals-the-owner-except-money). */
export const TheWarehouseAdminReads: Story = {
  name: "The warehouse admin reads",
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_ADMIN)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);

    await expect(canvas.queryByTestId("liability-limits-set")).toBeNull();
    await expect(canvas.queryByTestId("liability-limits-actions-12")).toBeNull();
  },
};

/** A PHONE: each limit a block — the team and its limit, the share used under it, the ⋯ beside; Set Terms a header icon. */
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);

    await expect(canvas.getByTestId("liability-limits-list")).toHaveAttribute("data-layout", "blocks");
    await expect(canvas.getByTestId("liability-limits-set")).toBeVisible();
    const sheet = await openRowSheet(canvas.getByTestId("liability-limits-actions-12"), "liability-limits-row-menu-12");
    await expect(within(sheet).getByTestId("liability-limits-edit-12")).toBeVisible();
  },
};
