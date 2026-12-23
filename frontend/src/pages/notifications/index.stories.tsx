import type { Meta, StoryObj } from "@storybook/react-vite";
import { ConnectError, Code } from "@connectrpc/connect";
import { expect, waitFor, within } from "storybook/test";

import { notificationScenario } from "../../../.storybook/notificationStub";
import { SELLING, WAREHOUSE, callsOf, rowId, seedMany } from "../../features/notifications/stories/kit";
import i18n from "../../i18n/config";
import { userEvent } from "../../lib/userEventStory";
import { NotificationsPage } from "./index";
import { PAGE_META, PHONE, PageUnread, listed, rowsOf, seeded } from "./stories/kit";

// NOTIFIKASI — the team's notifications as a page (backlog #353, notifications-open-from-a-menu-item-and-their-page): the
// sidebar's *Notifikasi* item and the phone's More-sheet line open it; it replaces the bell's panel. Toko Melati (12),
// three unread from its warehouses and nine read (features/notifications/stories/kit.tsx), on the app's own feed
// through the stub transport. Its parts: stories/Rows (a tap, Tandai Semua Dibaca), stories/Empty (each chip's empty
// state), stories/Push (the push row at the top). The menu item and the phone's line: Features/Notifications/Shell.

const meta = {
  title: "Pages/Every Team/Notifications",
  ...PAGE_META,
} satisfies Meta<typeof NotificationsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

// The team's notifications, newest first — unread tinted with the dot; the chips on Semua; Tandai Semua Dibaca in the
// header; with push allowed in this browser, no push row. Read a page at a time (20), never the unread alone.
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const { canvas, list } = await listed(canvasElement);
    const rows = rowsOf(list);
    await expect(rows.map((r) => r.getAttribute("data-testid"))).toEqual(seeded.selling.map(rowId));
    await expect(rows.filter((r) => r.hasAttribute("data-unread"))).toHaveLength(3);
    // Who did what on one line, and on the same line at its right the record and the time.
    await expect(within(rows[0]!).getByTestId("notification-row-text")).toHaveTextContent(WAREHOUSE.name);
    await expect(within(rows[0]!).getByTestId("notification-row-text")).toHaveTextContent(i18n.t("notification.kind.restockReceived"));
    const text = within(rows[0]!).getByTestId("notification-row-text").getBoundingClientRect();
    const record = within(rows[0]!).getByTestId("notification-row-record").getBoundingClientRect();
    await expect(Math.abs(text.top - record.top)).toBeLessThan(6);
    await expect(record.left).toBeGreaterThan(text.left);
    await expect(rows[1]).toHaveTextContent(i18n.t("notification.record.transferFrom", { ref: "57", other: WAREHOUSE.name }));
    await expect(rows[2]).toHaveAttribute("href", `/liability/${WAREHOUSE.id}`);

    await expect(canvas.getByTestId("notifications-show-all")).toHaveAttribute("aria-pressed", "true");
    await expect(canvas.getByTestId("notifications-mark-all-read")).toBeEnabled();
    await expect(canvas.queryByTestId("notification-push-prompt")).toBeNull();
    await expect(callsOf("NotificationList").at(-1)).toMatchObject({ teamId: SELLING.id, page: 1, limit: 20, unreadOnly: false });
    await expect(canvas.getByTestId("notifications-pager")).toBeVisible();
  },
};

// A phone: each row two lines — who did what, then the record and the time under it — a thumb's height; the header's
// action is its icon.
export const Mobile: Story = {
  ...PHONE,
  play: async ({ canvasElement }) => {
    const { canvas, list } = await listed(canvasElement);
    const first = rowsOf(list)[0]!;
    const text = within(first).getByTestId("notification-row-text").getBoundingClientRect();
    const record = within(first).getByTestId("notification-row-record").getBoundingClientRect();
    await expect(record.top).toBeGreaterThanOrEqual(text.bottom - 1);
    await expect(first.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    const markAll = canvas.getByRole("button", { name: i18n.t("notification.markAllRead") });
    await expect(markAll).not.toHaveTextContent(i18n.t("notification.markAllRead"));
  },
};

// BELUM DIBACA — the person's unread alone, asked of the server (`unread_only`), the chip kept in the address.
export const UnreadOnly: Story = {
  name: "Belum dibaca",
  play: async ({ canvasElement }) => {
    const { canvas } = await listed(canvasElement);
    await userEvent.click(canvas.getByTestId("notifications-show-unread"));
    await waitFor(() => expect(callsOf("NotificationList").at(-1)).toMatchObject({ page: 1, unreadOnly: true }));
    await waitFor(() => expect(rowsOf(canvas.getByTestId("notifications-list"))).toHaveLength(3));
    const rows = rowsOf(canvas.getByTestId("notifications-list"));
    await expect(rows.every((r) => r.hasAttribute("data-unread"))).toBe(true);
    // The address follows the chip — written a beat after the chip moves (lib/urlState.ts queues its writes).
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("show=unread"));
    await expect(canvas.getByTestId("notifications-show-unread")).toHaveAttribute("aria-pressed", "true");
  },
};

// …and opened from the address, it starts there.
export const UnreadFromTheAddress: Story = {
  name: "Belum dibaca, from the address",
  render: () => <PageUnread />,
  play: async ({ canvasElement }) => {
    const { canvas, list } = await listed(canvasElement);
    await expect(rowsOf(list)).toHaveLength(3);
    await expect(canvas.getByTestId("notifications-show-unread")).toHaveAttribute("aria-pressed", "true");
  },
};

// PAGED AS EVERY LIST: 25 notifications — 20 on the first page, › opens the next five.
export const Paged: Story = {
  name: "Paged",
  beforeEach: () => {
    notificationScenario.items = [];
    seedMany();
  },
  play: async ({ canvasElement }) => {
    const { canvas, list } = await listed(canvasElement);
    await expect(rowsOf(list)).toHaveLength(20);
    await userEvent.click(canvas.getByTestId("notifications-pager-next"));
    await waitFor(() => expect(callsOf("NotificationList").at(-1)).toMatchObject({ page: 2, limit: 20 }));
    await waitFor(() => expect(rowsOf(canvas.getByTestId("notifications-list"))).toHaveLength(5));
  },
};

// THE READ REFUSED: the server's words, never the empty state saying there is nothing.
export const ReadRefused: Story = {
  name: "The read is refused",
  beforeEach: () => {
    notificationScenario.refuse = {
      rpc: "NotificationList",
      error: new ConnectError("the notifications are resting", Code.FailedPrecondition),
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const error = await canvas.findByTestId("notifications-error", {}, { timeout: 8000 });
    await expect(error).toHaveTextContent(i18n.t("notification.loadFailed"));
    await expect(error).toHaveTextContent("the notifications are resting");
    await expect(canvas.queryByTestId("notifications-empty")).toBeNull();
  },
};
