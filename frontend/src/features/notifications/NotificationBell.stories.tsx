import type { Meta, StoryObj } from "@storybook/react-vite";
import { Flex } from "@chakra-ui/react";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import i18n from "../../i18n/config";
import { NotificationBell } from "./NotificationBell";
import { NotificationFeedProvider, useNotificationFeed } from "./NotificationFeed";
import type { NotificationItem } from "./notificationKinds";
import { WAREHOUSE_FEED, allRead, manyNotifications } from "./stories/samples";

// THE DESKTOP BELL — PROTOTYPE (backlog #332, `the-bell-is-a-teams-notification-feed`): made-up items through the
// prototype's provider. Seen in its place in the sidebar under Features/Notifications/Shell.
//
//   | rule                                   | story                         |
//   | -------------------------------------- | ----------------------------- |
//   | the unread count on the bell's corner  | Unread                        |
//   | 9+ past nine                           | More than nine                |
//   | nothing at zero                        | Nothing unread                |
//   | a click opens the latest 20 under it   | Opens its panel, Latest twenty|
//   | Tandai Semua Dibaca clears the count   | Mark all read                 |
//   | a tap opens the record, marks it read  | Opening one marks it read     |
//   | an empty state                         | Empty panel                   |
//   | collapsed: the panel beside the rail   | Collapsed                     |
//
// ⚠ The panel is PORTALLED — query it on `screen`.

function Bell({ initial, collapsed = false }: { initial: NotificationItem[]; collapsed?: boolean }) {
  return (
    <NotificationFeedProvider initial={initial}>
      <FromTheFeed collapsed={collapsed} />
    </NotificationFeedProvider>
  );
}

function FromTheFeed({ collapsed }: { collapsed: boolean }) {
  const feed = useNotificationFeed()!;

  return (
    <Flex p="4" ps={collapsed ? "4" : "40"}>
      <NotificationBell feed={feed} collapsed={collapsed} />
    </Flex>
  );
}

const meta = {
  title: "Features/Notifications/NotificationBell",
  component: NotificationBell,
  parameters: { layout: "fullscreen" },
  args: { feed: undefined as never, collapsed: false },
  render: () => <Bell initial={WAREHOUSE_FEED} />,
} satisfies Meta<typeof NotificationBell>;

export default meta;
type Story = StoryObj<typeof meta>;

const openPanel = async (canvasElement: HTMLElement) => {
  await userEvent.click(within(canvasElement).getByTestId("notification-bell"));
  const panel = await screen.findByTestId("notification-panel");
  await waitFor(() => expect(panel).toBeVisible());

  return panel;
};

export const Unread: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("notification-bell-count")).toBeVisible());
    await expect(canvas.getByTestId("notification-bell-count")).toHaveTextContent(/^3$/);
    // The count is in the bell's name too — the figure alone says nothing to a screen reader.
    await expect(canvas.getByTestId("notification-bell")).toHaveAccessibleName(
      `${i18n.t("notification.title")} · ${i18n.t("notification.unreadCount", { count: 3 })}`,
    );
  },
};

export const MoreThanNine: Story = {
  name: "More than nine",
  render: () => <Bell initial={manyNotifications()} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("notification-bell-count")).toHaveTextContent(/^9\+$/));
  },
};

// NOTHING AT ZERO — a mark that never clears is what took the old bell away.
export const NothingUnread: Story = {
  name: "Nothing unread",
  render: () => <Bell initial={allRead(WAREHOUSE_FEED)} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("notification-bell")).toBeVisible());
    await expect(canvas.queryByTestId("notification-bell-count")).toBeNull();
    await expect(canvas.getByTestId("notification-bell")).toHaveAccessibleName(i18n.t("notification.title"));
  },
};

// A CLICK OPENS THE PANEL UNDER THE BELL — newest first, the unread ones tinted and dotted.
export const OpensItsPanel: Story = {
  name: "Opens its panel",
  play: async ({ canvasElement }) => {
    const panel = await openPanel(canvasElement);
    const bell = within(canvasElement).getByTestId("notification-bell");
    // Under it, not beside it — read once the popover has been placed (it is drawn at 0,0 first).
    await waitFor(() => expect(panel.getBoundingClientRect().top).toBeGreaterThanOrEqual(bell.getBoundingClientRect().bottom));
    // Push is on in this browser: no Aktifkan row above the list.
    await expect(within(panel).queryByTestId("notification-push-prompt")).toBeNull();

    const rows = within(panel).getAllByTestId(/^notification-row-n\d+$/);
    await expect(rows).toHaveLength(WAREHOUSE_FEED.length);
    await expect(rows.filter((r) => r.hasAttribute("data-unread"))).toHaveLength(3);
    // Newest first: the restock four minutes ago leads.
    await expect(rows[0]).toHaveTextContent("Toko Melati");
    await expect(rows[0]).toHaveTextContent(i18n.t("notification.kind.restockSent"));
    await expect(rows[0]).toHaveAttribute("href", "/inventories/restock/102");
    await expect(within(panel).getByTestId("notification-mark-all-read")).toBeEnabled();
    // The focus stays on the bell — Tandai Semua Dibaca is not handed it, so it never opens looking pressed.
    await expect(within(panel).getByTestId("notification-mark-all-read")).not.toHaveFocus();
  },
};

// THE LATEST 20 — with 25 kept, the panel shows the newest twenty.
export const LatestTwenty: Story = {
  name: "Latest twenty",
  render: () => <Bell initial={manyNotifications()} />,
  play: async ({ canvasElement }) => {
    const panel = await openPanel(canvasElement);
    await expect(within(panel).getAllByTestId(/^notification-row-n\d+$/)).toHaveLength(20);
  },
};

// TANDAI SEMUA DIBACA — every row plain, the count gone, the button off.
export const MarkAllRead: Story = {
  name: "Mark all read",
  play: async ({ canvasElement }) => {
    const panel = await openPanel(canvasElement);
    await userEvent.click(within(panel).getByTestId("notification-mark-all-read"));

    await waitFor(() => expect(within(canvasElement).queryByTestId("notification-bell-count")).toBeNull());
    await expect(within(panel).getAllByTestId(/^notification-row-n\d+$/).filter((r) => r.hasAttribute("data-unread"))).toHaveLength(0);
    await expect(within(panel).getByTestId("notification-mark-all-read")).toBeDisabled();
  },
};

// A TAP OPENS THE RECORD AND MARKS THAT ITEM READ — the panel shuts, the count drops by one.
export const OpeningOneMarksItRead: Story = {
  name: "Opening one marks it read",
  play: async ({ canvasElement }) => {
    const panel = await openPanel(canvasElement);
    const [first] = within(panel).getAllByTestId(/^notification-row-n\d+$/);
    await userEvent.click(first!);

    await waitFor(() => expect(screen.queryByTestId("notification-panel")).toBeNull());
    await expect(within(canvasElement).getByTestId("notification-bell-count")).toHaveTextContent(/^2$/);
  },
};

export const EmptyPanel: Story = {
  name: "Empty panel",
  render: () => <Bell initial={[]} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId("notification-bell-count")).toBeNull();
    const panel = await openPanel(canvasElement);
    await expect(within(panel).getByTestId("notification-empty")).toHaveTextContent(i18n.t("notification.emptyTitle"));
    await expect(within(panel).getByTestId("notification-mark-all-read")).toBeDisabled();
  },
};

// COLLAPSED — the bell is under the mark, and its panel opens beside the rail, as the workspace's does.
export const Collapsed: Story = {
  render: () => <Bell initial={WAREHOUSE_FEED} collapsed />,
  play: async ({ canvasElement }) => {
    const panel = await openPanel(canvasElement);
    const bell = within(canvasElement).getByTestId("notification-bell");
    await waitFor(() => expect(panel.getBoundingClientRect().left).toBeGreaterThanOrEqual(bell.getBoundingClientRect().right));
  },
};
