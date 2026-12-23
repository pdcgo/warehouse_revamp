import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@chakra-ui/react";
import { expect, waitFor, within } from "storybook/test";

import i18n from "../../i18n/config";
import { userEvent } from "../../lib/userEventStory";
import { NotificationFeedProvider, useNotificationFeed } from "./NotificationFeed";
import { PushPrompt } from "./PushPrompt";
import type { PushPermission } from "./pushState";
import { SELLING_FEED } from "./stories/samples";

// THE PUSH ROW — PROTOTYPE (backlog #332, `the-notifications-are-pushed-through-fcm`, *asking permission*): the row at
// the top of the Notifikasi page (since #353 — it sat on the bell's panel before), here on its own. In its place under
// Pages/Notifications/Push; the profile's switch under Features/Notifications/Profile.
//
//   | this browser            | the row                                         | story            |
//   | ----------------------- | ----------------------------------------------- | ---------------- |
//   | never asked             | Aktifkan notifikasi + [Aktifkan]                 | Never asked      |
//   | …after Allow            | gone                                            | Aktifkan, then gone |
//   | blocked                 | the one-line how-to, amber                      | Blocked          |
//   | an iPhone, in Safari    | the add-to-home-screen hint                     | On an iPhone     |
//   | allowed                 | nothing                                         | Allowed          |
//   | no push at all          | nothing — nothing to offer                      | No push in this browser |

function Row({ permission }: { permission: PushPermission }) {
  return (
    <NotificationFeedProvider initial={SELLING_FEED} push={{ permission, enabled: true }}>
      <AtThePanelsWidth />
    </NotificationFeedProvider>
  );
}

function AtThePanelsWidth() {
  const feed = useNotificationFeed()!;

  return (
    <Box w="400px" maxW="full" borderWidth="1px" borderColor="border" rounded="l2" overflow="hidden" data-testid="story-panel">
      <PushPrompt feed={feed} />
    </Box>
  );
}

const meta = {
  title: "Features/Notifications/PushPrompt",
  component: PushPrompt,
  args: { feed: undefined as never },
  render: () => <Row permission="unasked" />,
} satisfies Meta<typeof PushPrompt>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NeverAsked: Story = {
  name: "Never asked",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = await canvas.findByTestId("notification-push-prompt");
    await expect(row).toHaveAttribute("data-state", "ask");
    await expect(row).toHaveTextContent(i18n.t("notification.push.askTitle"));
    await expect(canvas.getByTestId("notification-push-ask")).toHaveTextContent(i18n.t("notification.push.askButton"));
  },
};

// AKTIFKAN opens the browser's own prompt; once allowed, the row is gone.
export const AktifkanThenGone: Story = {
  name: "Aktifkan, then gone",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId("notification-push-ask"));
    await waitFor(() => expect(canvas.queryByTestId("notification-push-prompt")).toBeNull());
  },
};

// BLOCKED — no button (only the browser's settings undo it): the one-line how-to.
export const Blocked: Story = {
  render: () => <Row permission="blocked" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = await canvas.findByTestId("notification-push-prompt");
    await expect(row).toHaveAttribute("data-state", "blocked");
    await expect(canvas.getByTestId("notification-push-hint")).toHaveTextContent(i18n.t("notification.push.blockedHint"));
    await expect(canvas.queryByTestId("notification-push-ask")).toBeNull();
  },
};

// AN IPHONE IN SAFARI — web push only from the home screen (iOS 16.4+): the one-line hint, no button.
export const OnAnIphone: Story = {
  name: "On an iPhone",
  render: () => <Row permission="needsHomeScreen" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = await canvas.findByTestId("notification-push-prompt");
    await expect(row).toHaveAttribute("data-state", "homeScreen");
    await expect(canvas.getByTestId("notification-push-hint")).toHaveTextContent(i18n.t("notification.push.homeScreenHint"));
    await expect(canvas.queryByTestId("notification-push-ask")).toBeNull();
  },
};

export const Allowed: Story = {
  render: () => <Row permission="allowed" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("story-panel");
    await expect(canvas.queryByTestId("notification-push-prompt")).toBeNull();
  },
};

export const NoPushInThisBrowser: Story = {
  name: "No push in this browser",
  render: () => <Row permission="unsupported" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("story-panel");
    await expect(canvas.queryByTestId("notification-push-prompt")).toBeNull();
  },
};
