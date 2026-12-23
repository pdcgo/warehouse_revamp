import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box, Text } from "@chakra-ui/react";
import { expect, waitFor, within } from "storybook/test";

import i18n from "../../i18n/config";
import { userEvent } from "../../lib/userEventStory";
import { NotificationFeedProvider, useNotificationFeed } from "./NotificationFeed";
import type { NotificationItem } from "./notificationKinds";
import { NotificationsMenuLine } from "./NotificationsMenuLine";
import { SELLING_FEED, allRead } from "./stories/samples";

// THE PHONE'S NOTIFIKASI LINE (backlog #353, notifications-open-from-a-menu-item-and-their-page): the More sheet's first
// line, here on its own — *Notifikasi* and the unread count, opening the Notifikasi page (no list sheet of its own any
// more). In the shell (the ☰ dot, the line at the top of the real More sheet, the page it opens) under
// Features/Notifications/Shell and Features/Notifications/Live.

function Phone({ initial, active = false }: { initial: NotificationItem[]; active?: boolean }) {
  return (
    <NotificationFeedProvider initial={initial}>
      <Line active={active} />
    </NotificationFeedProvider>
  );
}

function Line({ active }: { active: boolean }) {
  const feed = useNotificationFeed()!;
  // How many times the line said it opened — the More sheet closes itself on it.
  const [opened, setOpened] = useState(0);

  return (
    <Box p="card">
      <NotificationsMenuLine feed={feed} active={active} onOpen={() => setOpened((n) => n + 1)} />
      <Text fontSize="sm" color="fg.muted" px="3" py="2.5">
        {i18n.t("nav.home")}
      </Text>
      <Text hidden data-testid="line-opened">
        {opened}
      </Text>
    </Box>
  );
}

const meta = {
  title: "Features/Notifications/NotificationsMenuLine",
  component: NotificationsMenuLine,
  parameters: { layout: "fullscreen" },
  globals: { viewport: { value: "mobile2" } },
  args: { feed: undefined as never, active: false, onOpen: () => {} },
  render: () => <Phone initial={SELLING_FEED} />,
} satisfies Meta<typeof NotificationsMenuLine>;

export default meta;
type Story = StoryObj<typeof meta>;

// THE LINE — *Notifikasi* and the unread count, a thumb's height.
export const TheLine: Story = {
  name: "The line",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const line = await canvas.findByTestId("menu-sheet-notifications");
    await expect(line).toHaveTextContent(i18n.t("notification.title"));
    await expect(canvas.getByTestId("menu-sheet-notifications-count")).toHaveTextContent(/^3$/);
    await expect(line.getBoundingClientRect().height).toBeGreaterThanOrEqual(40);
    await expect(line).not.toHaveAttribute("aria-current");
  },
};

// …nothing at zero.
export const TheLineWithNothingUnread: Story = {
  name: "The line, nothing unread",
  render: () => <Phone initial={allRead(SELLING_FEED)} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("menu-sheet-notifications");
    await expect(canvas.queryByTestId("menu-sheet-notifications-count")).toBeNull();
  },
};

// A TAP OPENS THE NOTIFIKASI PAGE — a link to it, and the sheet is told so it can close.
export const TheLineOpensThePage: Story = {
  name: "The line opens the page",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const line = await canvas.findByTestId("menu-sheet-notifications");
    await expect(line).toHaveAttribute("href", "/notifications");
    await userEvent.click(line);
    await waitFor(() => expect(canvas.getByTestId("line-opened")).toHaveTextContent(/^1$/));
  },
};

// ON THE PAGE the line is lit, as the sheet's other lines are on their screens.
export const TheLineLitOnThePage: Story = {
  name: "The line, lit on the page",
  render: () => <Phone initial={SELLING_FEED} active />,
  play: async ({ canvasElement }) => {
    const line = await within(canvasElement).findByTestId("menu-sheet-notifications");
    await expect(line).toHaveAttribute("aria-current", "page");
  },
};
