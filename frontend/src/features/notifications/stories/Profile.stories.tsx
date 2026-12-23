import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@chakra-ui/react";
import { expect, waitFor, within } from "storybook/test";

import i18n from "../../../i18n/config";
import { userEvent } from "../../../lib/userEventStory";
import { ProfilePage } from "../../../pages/profile";
import { PROFILE_FOLDED_KEY } from "../../../pages/profile/components/profileFolds";
import { NotificationFeedProvider } from "../NotificationFeed";
import type { PushPermission } from "../pushState";
import { SELLING_FEED } from "./samples";

// THE PROFILE'S *NOTIFIKASI PUSH* SWITCH — PROTOTYPE (backlog #332, `the-notifications-are-pushed-through-fcm`, *turning
// it off*): Ani's profile with the prototype's provider, so its Notifikasi section is drawn — between Kata sandi and
// Agen AI. The live app draws it from its own feed (backlog #335 — `Features/Notifications/Live`, *Profile · …*); a page
// story with no provider (Pages/Profile/ProfilePage) draws no Notifikasi section.
//
//   | this browser          | the switch                          | the line under it                     | story          |
//   | --------------------- | ----------------------------------- | ------------------------------------- | -------------- |
//   | allowed, on           | on                                  | ✓ Browser ini menerima notifikasi push | Push on        |
//   | allowed, turned off   | off — the page keeps everything     | (none)                                | Turned off     |
//   | never asked           | off; turning it on asks the browser | Menyalakannya akan meminta izin …     | Not asked yet  |
//   | blocked               | off, locked                         | the how-to                            | Blocked        |
//   | an iPhone in Safari   | off, locked                         | the add-to-home-screen hint           | On an iPhone   |

function Profile({ permission, enabled = true }: { permission: PushPermission; enabled?: boolean }) {
  return (
    <NotificationFeedProvider initial={SELLING_FEED} push={{ permission, enabled }}>
      {/* The page's own gutter, as the shell frames it. */}
      <Box p={{ base: "card", md: "page" }}>
        <ProfilePage />
      </Box>
    </NotificationFeedProvider>
  );
}

const meta = {
  title: "Features/Notifications/Profile",
  component: ProfilePage,
  parameters: { signedIn: true, layout: "fullscreen" },
  beforeEach: () => {
    // Every section starts open: forget a fold another story left in the browser.
    localStorage.removeItem(PROFILE_FOLDED_KEY);
  },
  render: () => <Profile permission="allowed" />,
} satisfies Meta<typeof ProfilePage>;

export default meta;
type Story = StoryObj<typeof meta>;

async function section(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const name = await canvas.findByTestId("profile-name", {}, { timeout: 4000 });
  await waitFor(() => expect(name).toHaveValue("Ani Rahayu"));
  const card = await canvas.findByTestId("profile-notifications");

  return { canvas, card, toggle: within(card).getByTestId("profile-push-switch") };
}

/** The switch's own input — what a screen reader and a click act on. */
const input = (toggle: HTMLElement) => toggle.querySelector<HTMLInputElement>("input")!;

export const PushOn: Story = {
  name: "Push on",
  play: async ({ canvasElement }) => {
    const { card, toggle } = await section(canvasElement);
    // Last, under Kata sandi — Profile has no Agen AI section since the MCP became a built-in app (#367).
    const order = Array.from(canvasElement.querySelectorAll<HTMLElement>("[data-section]")).map((el) => el.dataset.section);
    await expect(order).toEqual(["details", "password", "notifications"]);
    await expect(toggle).toHaveTextContent(i18n.t("notification.push.switchLabel"));
    await expect(input(toggle)).toBeChecked();
    await expect(input(toggle)).toBeEnabled();
    await expect(within(card).getByTestId("profile-push-device")).toHaveAttribute("data-state", "allowed");
  },
};

// TURNED OFF — the pushes stop, the Notifikasi page is unaffected; no "this browser receives" line under a switch that is off.
export const TurnedOff: Story = {
  name: "Turned off",
  play: async ({ canvasElement }) => {
    const { card, toggle } = await section(canvasElement);
    await userEvent.click(toggle.querySelector("[data-part=control]")!);
    await waitFor(() => expect(input(toggle)).not.toBeChecked());
    await expect(within(card).queryByTestId("profile-push-device")).toBeNull();
  },
};

// NEVER ASKED in this browser: off; turning it on asks — the browser's own prompt — and, allowed, it is on.
export const NotAskedYet: Story = {
  name: "Not asked yet",
  render: () => <Profile permission="unasked" />,
  play: async ({ canvasElement }) => {
    const { card, toggle } = await section(canvasElement);
    await expect(input(toggle)).not.toBeChecked();
    await expect(input(toggle)).toBeEnabled();
    await expect(within(card).getByTestId("profile-push-device")).toHaveTextContent(i18n.t("notification.push.switchAsks"));
  },
};

// …and turning it on.
export const NotAskedYetTurnedOn: Story = {
  name: "Not asked yet, turned on",
  render: () => <Profile permission="unasked" />,
  play: async ({ canvasElement }) => {
    const { card, toggle } = await section(canvasElement);
    await userEvent.click(toggle.querySelector("[data-part=control]")!);
    await waitFor(() => expect(input(toggle)).toBeChecked());
    await expect(within(card).getByTestId("profile-push-device")).toHaveAttribute("data-state", "allowed");
  },
};

// BLOCKED — locked off, the how-to under it.
export const Blocked: Story = {
  render: () => <Profile permission="blocked" />,
  play: async ({ canvasElement }) => {
    const { card, toggle } = await section(canvasElement);
    await expect(input(toggle)).not.toBeChecked();
    await expect(input(toggle)).toBeDisabled();
    await expect(within(card).getByTestId("profile-push-device")).toHaveTextContent(i18n.t("notification.push.blockedHint"));
  },
};

// AN IPHONE IN SAFARI — locked off until the app is on the home screen.
export const OnAnIphone: Story = {
  name: "On an iPhone",
  globals: { viewport: { value: "mobile2" } },
  render: () => <Profile permission="needsHomeScreen" />,
  play: async ({ canvasElement }) => {
    const { card, toggle } = await section(canvasElement);
    await expect(input(toggle)).toBeDisabled();
    await expect(within(card).getByTestId("profile-push-device")).toHaveTextContent(i18n.t("notification.push.homeScreenHint"));
  },
};
