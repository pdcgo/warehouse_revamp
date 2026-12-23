import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { notificationScenario } from "../../../../.storybook/notificationStub";
import i18n from "../../../i18n/config";
import { userEvent } from "../../../lib/userEventStory";
import { NotificationsPage } from "../index";
import { PAGE_META, PageUnread, everythingRead, rowsOf, seeded } from "./kit";

// THE NOTIFIKASI PAGE — EACH CHIP'S EMPTY STATE (notifications-open-from-a-menu-item-and-their-page, an-empty-list-shows-a-hint):
// Semua with nothing yet, and Belum dibaca with nothing unread — never a bare line.

const meta = {
  title: "Pages/Every Team/Notifications/Empty",
  ...PAGE_META,
} satisfies Meta<typeof NotificationsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

// NOTHING YET on Semua: the feed's own empty state; Tandai Semua Dibaca off.
export const NothingYet: Story = {
  name: "Semua",
  beforeEach: () => {
    notificationScenario.items = [];
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = await canvas.findByTestId("notifications-empty", {}, { timeout: 6000 });
    await expect(empty).toHaveTextContent(i18n.t("notification.emptyTitle"));
    await expect(canvas.getByTestId("notifications-mark-all-read")).toBeDisabled();
  },
};

// NOTHING UNREAD on Belum dibaca: its own empty state, with Lihat Semua.
export const NothingUnread: Story = {
  name: "Belum dibaca",
  beforeEach: everythingRead,
  render: () => <PageUnread />,
  play: async ({ canvasElement }) => {
    const empty = await within(canvasElement).findByTestId("notifications-empty", {}, { timeout: 6000 });
    await expect(empty).toHaveTextContent(i18n.t("notification.page.unreadEmptyTitle"));
    await expect(within(empty).getByTestId("notifications-show-all-button")).toBeVisible();
  },
};

// …Lihat Semua takes the person back to every notification.
export const NothingUnreadShowAll: Story = {
  name: "Belum dibaca, Lihat Semua",
  beforeEach: everythingRead,
  render: () => <PageUnread />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = await canvas.findByTestId("notifications-empty", {}, { timeout: 6000 });
    await userEvent.click(within(empty).getByTestId("notifications-show-all-button"));
    await waitFor(() => expect(rowsOf(canvas.getByTestId("notifications-list"))).toHaveLength(seeded.selling.length));
    await expect(canvas.getByTestId("notifications-show-all")).toHaveAttribute("aria-pressed", "true");
  },
};
