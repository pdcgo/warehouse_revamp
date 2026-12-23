import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { escapeFrom, layerHears } from "../../../components/chrome/layerStory";
import { userEvent } from "../../../lib/userEventStory";
import { Sidebar } from "../Sidebar";
import { SELLING, SIDEBAR_META, sidebarWidth } from "./kit";

// THE SIDEBAR — COLLAPSED (`the-sidebar-collapses-to-its-icons`): the rail of icons, how it opens and shuts, what a
// group and a count become on it.

const meta = {
  title: "Layouts/Desktop/Sidebar/Collapsed",
  ...SIDEBAR_META,
} satisfies Meta<typeof Sidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

// THE SIDEBAR COLLAPSES TO ITS ICONS (owner) — the « in the logo row takes it to 64px: a section's heading becomes a
// line, an item its icon (its name kept for a screen reader and shown in a tooltip). The choice is remembered.
export const TheSidebarCollapsesToItsIcons: Story = {
  name: "Collapses to its icons",
  beforeEach: asTeam(SELLING.id),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole("link", { name: "Shops" })).toBeVisible());
    await waitFor(() => expect(sidebarWidth(canvas)).toBe(258));

    await userEvent.click(canvas.getByTestId("sidebar-toggle"));
    await waitFor(() => expect(sidebarWidth(canvas)).toBe(64));
    await expect(canvas.getByTestId("sidebar-toggle")).toHaveAttribute("aria-expanded", "false");
    await expect(canvas.queryByText("Operations")).toBeNull();
    const shops = canvas.getByRole("link", { name: "Shops" });
    await expect(shops).not.toHaveTextContent("Shops");
    await expect(localStorage.getItem("wh-sidebar-collapsed")).toBe("1");

    // A tooltip names the icon.
    await userEvent.hover(shops);
    await waitFor(() => expect(screen.getByText("Shops")).toBeVisible());

    await userEvent.click(canvas.getByTestId("sidebar-toggle"));
    await waitFor(() => expect(sidebarWidth(canvas)).toBe(258));
    await expect(localStorage.getItem("wh-sidebar-collapsed")).toBe("0");
  },
};

// …remembered: a browser that collapsed it opens collapsed.
export const ACollapsedSidebarStaysCollapsed: Story = {
  name: "Stays collapsed",
  beforeEach: () => {
    asTeam(SELLING.id)();
    localStorage.setItem("wh-sidebar-collapsed", "1");
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole("link", { name: "Shops" })).toBeInTheDocument());
    await expect(sidebarWidth(canvas)).toBe(64);
  },
};

// Ctrl+B toggles it — but not while somebody is typing in a field.
export const CtrlBTogglesTheSidebar: Story = {
  name: "Ctrl+B toggles it",
  beforeEach: asTeam(SELLING.id),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole("link", { name: "Shops" })).toBeVisible());

    await userEvent.keyboard("{Control>}b{/Control}");
    await waitFor(() => expect(sidebarWidth(canvas)).toBe(64));
    await userEvent.keyboard("{Control>}b{/Control}");
    await waitFor(() => expect(sidebarWidth(canvas)).toBe(258));

    // In the team switcher's search box, Ctrl+B is the field's — typed once the panel hears (layerHears) and the box
    // holds the focus: the focus the panel moves in a frame after it opens otherwise landed after the click into the
    // box, and Ctrl+B went to the page — red under the late-frame probes (#409).
    await userEvent.click(canvas.getByTestId("team-switcher"));
    await layerHears(await screen.findByTestId("team-switcher-panel"));
    await userEvent.click(await screen.findByTestId("team-search-mine"));
    const search = await screen.findByTestId("team-search");
    await userEvent.click(search);
    await waitFor(() => expect(search).toHaveFocus());
    await userEvent.keyboard("{Control>}b{/Control}");
    await expect(sidebarWidth(canvas)).toBe(258);
  },
};

// COLLAPSED, A GROUP OPENS A FLYOUT — on a click, never a hover: its name and its children, by name and without
// icons (`a-submenu-item-has-no-icon`). Escape shuts it; so does going somewhere.
export const ACollapsedGroupOpensAFlyout: Story = {
  name: "A group opens a flyout",
  beforeEach: () => {
    asTeam(SELLING.id)();
    localStorage.setItem("wh-sidebar-collapsed", "1");
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("nav-group-toggle-nav.products"));
    const flyout = await screen.findByTestId("nav-flyout-nav.products");
    await waitFor(() => expect(flyout).toBeVisible());
    await expect(flyout).toHaveTextContent("Products");
    const mine = within(flyout).getByRole("link", { name: "My Product" });
    await expect(mine.querySelector("svg")).toBeNull();

    // Esc once the flyout hears it (escapeFrom): pressed before its layer armed, the Esc went to the page and the flyout
    // stayed open — red under the batched late-frame probe (#409).
    await escapeFrom(flyout);
    await waitFor(() => expect(screen.queryByTestId("nav-flyout-nav.products")).toBeNull());

    // Going somewhere from it closes it.
    await userEvent.click(canvas.getByTestId("nav-group-toggle-nav.products"));
    const reopened = await screen.findByTestId("nav-flyout-nav.products");
    await userEvent.click(await within(reopened).findByRole("link", { name: "Discover Product" }));
    await waitFor(() => expect(screen.queryByTestId("nav-flyout-nav.products")).toBeNull());
  },
};

// Collapsed, Pembayaran's count rides the Kewajiban group's icon corner — Gudang Pusat's one payment awaiting confirmation.
export const ACollapsedCountRidesTheIcon: Story = {
  name: "A count rides the icon",
  beforeEach: () => {
    localStorage.setItem("wh-sidebar-collapsed", "1");
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Pembayaran is a child of the Kewajiban group, so the count rides the GROUP's icon (liability-is-its-own-menu-of-three).
    const count = await canvas.findByTestId("nav-group-count-nav.liability", {}, { timeout: 4000 });
    await expect(count).toHaveTextContent("1");
    await expect(canvas.getByTestId("nav-group-toggle-nav.liability")).toContainElement(count);
  },
};
