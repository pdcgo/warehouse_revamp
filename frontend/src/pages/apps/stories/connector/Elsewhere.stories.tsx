import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { NotificationFeedProvider } from "../../../../features/notifications/NotificationFeed";
import { SELLING_FEED } from "../../../../features/notifications/stories/samples";
import { ProfilePage } from "../../../profile";
import { PROFILE_FOLDED_KEY } from "../../../profile/components/profileFolds";
import { SETTINGS_FOLDED_KEY } from "../../../settings/components/settingsFolds";
import { TeamAgentsCard } from "../../../settings/components/TeamAgentsCard";
import { MCP_APP_HREF } from "../../../../features/apps/connector";
import { tr } from "../kit";

// WHAT THE AGEN AI (MCP) APP CHANGES ELSEWHERE (the-mcp-is-a-built-in-app, drawn as the-mcp-app-prototype-is-accepted):
//
//   /profile            *Profile › Agen AI* moves to the app's page — Profile keeps Data diri and Kata sandi (and Notifikasi,
//                       its own section where this browser takes pushes); no link left behind (*Profile*)
//   Settings › Agen AI  stays — the switch and every connection reading the team; its hint ends with *Cara menghubungkan*,
//                       a link to the app's page by its key, `/apps/mcp` (*Settings*)

const meta = {
  title: "Pages/Every Team/Apps/Agen AI (MCP)/Profile and Settings",
  parameters: {
    signedIn: true,
    viewport: {
      options: {
        phone390: { name: "Phone 390", styles: { width: "390px", height: "844px" }, type: "mobile" },
      },
    },
  },
  beforeEach: () => {
    // Every section starts open.
    localStorage.removeItem(PROFILE_FOLDED_KEY);
    localStorage.removeItem(SETTINGS_FOLDED_KEY);
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const PHONE = { viewport: { value: "phone390" } } as const;

/** /profile once Agen AI has moved — in a browser that takes pushes, so Notifikasi (its own decision) shows as it does live. */
function ProfileAfterTheMove() {
  return (
    <NotificationFeedProvider initial={SELLING_FEED} push={{ permission: "allowed", enabled: true }}>
      <ProfilePage />
    </NotificationFeedProvider>
  );
}

async function profileLoaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const name = await canvas.findByTestId("profile-name", {}, { timeout: 5000 });
  await waitFor(() => expect(name).toHaveValue("Ani Rahayu"));
  return canvas;
}

/** The sections' title bars, top to bottom. */
const sections = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll("[data-testid^='profile-']")]
    .map((el) => el.getAttribute("data-testid")!)
    .filter((id) => ["profile-details", "profile-password", "profile-notifications", "profile-agents"].includes(id));

// /PROFILE AFTER THE MOVE: Data diri, Kata sandi, Notifikasi — no Agen AI, no URL, no link to it.
export const Profile: Story = {
  name: "Profile — Agen AI gone",
  render: () => <ProfileAfterTheMove />,
  play: async ({ canvasElement }) => {
    const canvas = await profileLoaded(canvasElement);
    await expect(sections(canvasElement)).toEqual(["profile-details", "profile-password", "profile-notifications"]);
    await expect(canvas.queryByTestId("profile-agents-mcp-url")).toBeNull();
    await expect(canvas.queryByText(tr("agents.title"))).toBeNull();
  },
};

export const ProfilePhone: Story = {
  name: "Profile — Agen AI gone · phone",
  globals: PHONE,
  render: () => <ProfileAfterTheMove />,
  play: async ({ canvasElement }) => {
    await profileLoaded(canvasElement);
    await expect(sections(canvasElement)).toEqual(["profile-details", "profile-password", "profile-notifications"]);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

// SETTINGS › AGEN AI (Toko Melati's owner): as today — the switch, every connection reading the team — with the hint
// ending in *Cara menghubungkan*, a link to the app's page.
export const Settings: Story = {
  name: "Settings — the hint links the app",
  render: () => <TeamAgentsCard teamId={12n} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("agent-connection-703", {}, { timeout: 5000 });
    const link = canvas.getByTestId("settings-agents-connect-link");
    await expect(link).toHaveTextContent(tr("apps.connector.settingsLink"));
    await expect(link).toHaveAttribute("href", MCP_APP_HREF);
    await waitFor(() => expect(canvas.getByTestId("settings-agents-members")).toHaveAttribute("data-state", "unchecked"));
  },
};

export const SettingsPhone: Story = {
  name: "Settings — the hint links the app · phone",
  globals: PHONE,
  render: () => <TeamAgentsCard teamId={12n} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("agent-connection-703", {}, { timeout: 5000 });
    await expect(canvas.getByTestId("settings-agents-connect-link")).toBeVisible();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
