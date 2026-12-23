import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { userEvent } from "../../../lib/userEventStory";
import { Sidebar } from "../Sidebar";
import { SIDEBAR_META } from "./kit";

// THE SIDEBAR — USER CARD: who is signed in, in which role here, and the account menu at the foot.

const meta = {
  title: "Layouts/Desktop/Sidebar/User Card",
  ...SIDEBAR_META,
} satisfies Meta<typeof Sidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

// The user card is the identity AND the scope's role — "Warehouse Admin here", not "Warehouse Admin"
// as a property of the person. Its menu opens UPWARD (it sits at the sidebar foot, with nowhere below
// to go) and carries the two app-wide preferences plus the way out.
export const TheAccountMenuCarriesThemeLanguageAndSignOut: Story = {
  name: "Theme, language, sign out",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("current-user")).toHaveTextContent("ani"));
    await expect(canvas.getByText("Warehouse Admin")).toBeInTheDocument();

    await userEvent.click(canvas.getByTestId("user-menu"));

    // The menu is PORTALLED, so it is on `screen` rather than in the canvas.
    const theme = await screen.findByTestId("theme-switch");
    await waitFor(() => expect(theme).toBeVisible());
    await expect(screen.getByTestId("lang-switch")).toHaveTextContent("EN");
    await expect(screen.getByTestId("sign-out")).toBeInTheDocument();

    // Theme is ONE class on <html> (lib/colorMode.ts) — the same single line the toolbar switch runs. The ROW is the
    // control (the-account-menu-switches-theme-and-language), and the menu stays open to show the change.
    await userEvent.click(theme);
    await waitFor(() => expect(document.documentElement).toHaveClass("dark"));
    await expect(screen.getByTestId("theme-switch")).toBeVisible();
    await userEvent.click(screen.getByTestId("theme-switch"));
    await waitFor(() => expect(document.documentElement).not.toHaveClass("dark"));
  },
};

// Profile from the user card — the person's page, beside their theme and language.
export const ProfileIsInTheUserCard: Story = {
  name: "Profile",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("user-menu"));
    const profile = await screen.findByTestId("user-menu-profile");
    await waitFor(() => expect(profile).toBeVisible());
    await expect(profile).toHaveTextContent("Profile");
    await userEvent.click(profile);
    await waitFor(() => expect(screen.queryByTestId("user-menu-profile")).toBeNull());
  },
};
