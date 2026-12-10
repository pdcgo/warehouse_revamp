import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box, Text } from "@chakra-ui/react";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import i18n from "../../i18n/config";
import { NotificationFeedProvider, useNotificationFeed } from "./NotificationFeed";
import type { NotificationItem } from "./notificationKinds";
import { NotificationSheet, NotificationsMenuLine } from "./NotificationSheet";
import { SELLING_FEED, allRead } from "./stories/samples";

// THE PHONE'S NOTIFICATIONS — PROTOTYPE (backlog #332, `the-bell-is-a-teams-notification-feed`): the More sheet's
// *Notifikasi* line and the list's bottom sheet, here on their own; in the shell (the ☰ dot, the line at the top of the
// real More sheet) under Features/Notifications/Shell.
//
// ⚠ The sheet is PORTALLED — query it on `screen`.

function Phone({ initial, startOpen = false }: { initial: NotificationItem[]; startOpen?: boolean }) {
  return (
    <NotificationFeedProvider initial={initial}>
      <LineAndSheet startOpen={startOpen} />
    </NotificationFeedProvider>
  );
}

function LineAndSheet({ startOpen }: { startOpen: boolean }) {
  const feed = useNotificationFeed()!;
  const [open, setOpen] = useState(startOpen);

  return (
    <Box p="card">
      <NotificationsMenuLine feed={feed} onOpen={() => setOpen(true)} />
      <Text fontSize="sm" color="fg.muted" px="3" py="2.5">
        {i18n.t("nav.home")}
      </Text>
      <NotificationSheet feed={feed} open={open} onClose={() => setOpen(false)} />
    </Box>
  );
}

const meta = {
  title: "Features/Notifications/NotificationSheet",
  component: NotificationSheet,
  parameters: { layout: "fullscreen" },
  globals: { viewport: { value: "mobile2" } },
  args: { feed: undefined as never, open: false, onClose: () => {} },
  render: () => <Phone initial={SELLING_FEED} />,
} satisfies Meta<typeof NotificationSheet>;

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

// A TAP OPENS THE LIST AS A SHEET FROM THE BOTTOM — each row a thumb's height.
export const TheLineOpensTheSheet: Story = {
  name: "The line opens the sheet",
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByTestId("menu-sheet-notifications"));
    const sheet = await screen.findByTestId("notification-sheet");
    await waitFor(() => expect(sheet).toBeVisible());

    const rows = within(sheet).getAllByTestId(/^notification-row-n\d+$/);
    await expect(rows).toHaveLength(SELLING_FEED.length);
    for (const row of rows) {
      await expect(row.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
    // From the bottom: the sheet ends at the screen's foot.
    await expect(Math.round(sheet.getBoundingClientRect().bottom)).toBe(window.innerHeight);
    // The header's ✕ sits AFTER Tandai Semua Dibaca, never over it — and it holds the focus, as the More sheet's does.
    const markAll = within(sheet).getByTestId("notification-mark-all-read").getBoundingClientRect();
    const close = within(sheet).getByRole("button", { name: /close|tutup/i });
    await expect(markAll.right).toBeLessThanOrEqual(close.getBoundingClientRect().left);
    await waitFor(() => expect(close).toHaveFocus());
  },
};

// TANDAI SEMUA DIBACA at the sheet's top clears the line's count.
export const MarkAllReadInTheSheet: Story = {
  name: "Mark all read in the sheet",
  render: () => <Phone initial={SELLING_FEED} startOpen />,
  play: async ({ canvasElement }) => {
    const sheet = await screen.findByTestId("notification-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    await userEvent.click(within(sheet).getByTestId("notification-mark-all-read"));
    await waitFor(() => expect(within(canvasElement).queryByTestId("menu-sheet-notifications-count")).toBeNull());
    await expect(within(sheet).getByTestId("notification-mark-all-read")).toBeDisabled();
  },
};

export const AnEmptySheet: Story = {
  name: "An empty sheet",
  render: () => <Phone initial={[]} startOpen />,
  play: async () => {
    const sheet = await screen.findByTestId("notification-sheet");
    await waitFor(() => expect(within(sheet).getByTestId("notification-empty")).toBeVisible());
  },
};
