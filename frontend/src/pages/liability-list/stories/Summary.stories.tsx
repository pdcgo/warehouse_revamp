import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { marker, routedPage, asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { liabilityPairScenario } from "../../../../.storybook/liabilityScenario";
import { daysAgo } from "../../../../.storybook/fixtures";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { LiabilityListPage } from "../index";

// THE PAIR LIST'S SUMMARY TILES, as docs/acceptances/balance/position.md's `frontend` givens draw them — each story names
// its acceptance id. Toko Melati (12, selling — the seed's Selling 1) reads its own list; Toko Kenanga (13) is the
// seed's Selling 2.
const Routed = routedPage(
  [
    { path: "/liability", element: <LiabilityListPage /> },
    marker("/liability/:counterpartyId", "at-pair-detail"),
  ],
  "/liability",
);

const meta = {
  title: "Pages/Every Team/Accounts/Liability/List/Summary",
  component: LiabilityListPage,
  render: () => <Routed />,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();
  },
} satisfies Meta<typeof LiabilityListPage>;

export default meta;
type Story = StoryObj<typeof meta>;

// The colour a theme token paints, read off a probe beside the element — so "in red" is the theme's red, whatever hue
// the palette gives it.
function tokenColor(beside: HTMLElement, token: string): string {
  const probe = document.createElement("span");
  probe.style.color = `var(--chakra-colors-${token})`;
  beside.parentElement!.appendChild(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color;
}

/**
 * position.md 3 — `selling:owner`: Toko Kenanga owes us Rp 100.000, its oldest unsettled entry 30 days old → oldest
 * unsettled 30 days, in red, the tile naming the team it belongs to.
 */
export const TheOldestDebtReadsThirtyDaysInRed: Story = {
  name: "3 · The oldest debt reads 30 days, in red",
  beforeEach: () => {
    liabilityPairScenario.positionsOf["12"] = [
      { counterpartyId: 13n, balance: 100_000, oldestUnsettledAtUnix: daysAgo(30), awaitingConfirmation: 0 },
    ];
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const age = await canvas.findByTestId("liability-oldest", {}, { timeout: 3000 });

    await waitFor(() => expect(age).toHaveTextContent("30 days"));
    await expect(getComputedStyle(age).color).toBe(tokenColor(age, "error-fg"));
    await expect(getComputedStyle(age).color).not.toBe(tokenColor(age, "warning-fg"));
    await waitFor(() => expect(canvas.getByTestId("liability-oldest-card")).toHaveTextContent("Toko Kenanga"));
  },
};
