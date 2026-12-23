import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { userEvent } from "../../../lib/userEventStory";
import { Sidebar } from "../Sidebar";
import { AtDiscover, AtDrafts, SELLING, SIDEBAR_META, linkTo } from "./kit";

// THE SIDEBAR — ACTIVE: which one item is lit, which group opens itself, and that only one group is open.

const meta = {
  title: "Layouts/Desktop/Sidebar/Active",
  ...SIDEBAR_META,
} satisfies Meta<typeof Sidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

// ⚠ ONE WINNER, and it is the LONGEST matching prefix (#119). "/products" is a prefix of
// "/products/discover", so a naive match lights both and the sidebar stops telling you where you
// are — while a detail route like /products/123 must still light its parent.
export const OnlyTheLongestMatchingRouteIsActive: Story = {
  name: "Longest route wins",
  beforeEach: asTeam(SELLING.id),
  render: () => <AtDiscover />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const discover = await canvas.findByRole("link", { name: "Discover Product" });
    await waitFor(() => expect(discover).toHaveAttribute("aria-current", "page"));
    await expect(canvas.getByRole("link", { name: "My Product" })).not.toHaveAttribute(
      "aria-current",
    );
  },
};

// THE DRAFTS LIGHT THEIR OWN ITEM — a list of their own (the-drafts-are-a-list-of-their-own), in Pesanan beside its list
// (Pesanan ▸ Daftar · Draf, the-menu-is-back-to-inventaris-and-pesanan), so standing on them lights Drafts, and Pesanan
// opens itself to show it.
export const TheDraftsLightTheirOwnItem: Story = {
  name: "Drafts light their own item",
  beforeEach: asTeam(SELLING.id),
  render: () => <AtDrafts />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const drafts = await canvas.findByRole("link", { name: "Drafts" });
    await waitFor(() => expect(drafts).toHaveAttribute("aria-current", "page"));
    await expect(drafts).toBeVisible();
  },
};

// …and the group holding the winner OPENS ITSELF. With only one group allowed open (#123), landing
// on a sub-menu route with every group shut would hide the very item that is highlighted — the app
// would be telling you where you are somewhere you cannot see.
export const TheGroupHoldingTheActiveRouteOpensItself: Story = {
  name: "Its group opens itself",
  beforeEach: asTeam(SELLING.id),
  render: () => <AtDiscover />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // No click anywhere: the group is open because of where we are standing.
    await waitFor(() => expect(canvas.getByRole("link", { name: "Discover Product" })).toBeVisible());
    // The other group is still shut — opening the owning one is not opening everything.
    await expect(linkTo(canvasElement, "/inventories/restock")).not.toBeVisible();
  },
};

// THE GROUPS ARE AN ACCORDION (#123): at most one open, so the sidebar never becomes a wall of links
// that pushes the item you were reaching for off the bottom.
export const OpeningAGroupClosesTheOther: Story = {
  name: "One group open at a time",
  beforeEach: asTeam(SELLING.id),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("nav-group-toggle-nav.products"));
    await waitFor(() => expect(canvas.getByRole("link", { name: "My Product" })).toBeVisible());

    await userEvent.click(canvas.getByTestId("nav-group-toggle-nav.inventories"));
    await waitFor(() => expect(canvas.getByRole("link", { name: "Restock" })).toBeVisible());
    // The drawer transitions `visibility`, so the hidden state arrives a beat after the click.
    await waitFor(() => expect(linkTo(canvasElement, "/products")).not.toBeVisible());

    // Clicking the open one shuts it, leaving nothing open.
    await userEvent.click(canvas.getByTestId("nav-group-toggle-nav.inventories"));
    await waitFor(() => expect(linkTo(canvasElement, "/inventories/restock")).not.toBeVisible());
  },
};
