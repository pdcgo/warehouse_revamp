import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { unreadIn } from "../../../../.storybook/notificationStub";
import { SELLING, callsOf, rowId } from "../../../features/notifications/stories/kit";
import { userEvent } from "../../../lib/userEventStory";
import { NotificationsPage } from "../index";
import { PAGE_META, listed, seeded } from "./kit";

// THE NOTIFIKASI PAGE — ITS ROWS: a tap opens the record (an unread one marked read for this person), and Tandai Semua
// Dibaca in the header marks every row (notifications-open-from-a-menu-item-and-their-page).

const meta = {
  title: "Pages/Every Team/Notifications/Rows",
  ...PAGE_META,
} satisfies Meta<typeof NotificationsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

// A TAP on an unread row: read for this person, and its record opens.
export const TapMarksRead: Story = {
  name: "A tap opens the record and marks it read",
  play: async ({ canvasElement }) => {
    const { canvas } = await listed(canvasElement);
    const first = seeded.selling[0]!;
    await userEvent.click(canvas.getByTestId(rowId(first)));
    await waitFor(() => expect(canvas.getByTestId("at-restock")).toBeVisible(), { timeout: 5000 });
    await expect(callsOf("NotificationMarkRead")).toEqual([{ rpc: "NotificationMarkRead", teamId: SELLING.id, ids: [first.id] }]);
    await expect(unreadIn(SELLING.id)).toBe(2);
  },
};

// A read row's tap only opens it — nothing is written.
export const TapReadItem: Story = {
  name: "A read row's tap writes nothing",
  play: async ({ canvasElement }) => {
    const { canvas } = await listed(canvasElement);
    await userEvent.click(canvas.getByTestId(rowId(seeded.selling[3]!)));
    await waitFor(() => expect(canvas.getByTestId("at-order")).toBeVisible(), { timeout: 5000 });
    await expect(callsOf("NotificationMarkRead")).toHaveLength(0);
  },
};

// TANDAI SEMUA DIBACA: every row read for this person at once, the button off.
export const MarkAllRead: Story = {
  name: "Tandai Semua Dibaca",
  play: async ({ canvasElement }) => {
    const { canvas } = await listed(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("notifications-mark-all-read")).toBeEnabled());
    await userEvent.click(canvas.getByTestId("notifications-mark-all-read"));
    await waitFor(() => expect(canvasElement.querySelectorAll("[data-unread]")).toHaveLength(0));
    await expect(callsOf("NotificationMarkAllRead")).toEqual([{ rpc: "NotificationMarkAllRead", teamId: SELLING.id }]);
    await waitFor(() => expect(canvas.getByTestId("notifications-mark-all-read")).toBeDisabled());
  },
};
