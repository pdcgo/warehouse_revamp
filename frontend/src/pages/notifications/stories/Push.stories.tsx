import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { fakePushBrowser } from "../../../../.storybook/pushBrowser";
import { browserNow, pickBrowser } from "../../../features/notifications/stories/kit";
import { userEvent } from "../../../lib/userEventStory";
import { NotificationsPage } from "../index";
import { PAGE_META, PHONE, listed } from "./kit";

// THE NOTIFIKASI PAGE — THE PUSH ROW at its top while push is off in this browser (notifications-open-from-a-menu-item-
// and-their-page: it moved here from the bell's panel; the-notifications-are-pushed-through-fcm, *asking permission*):
// Aktifkan when never asked, the how-to when blocked, the home-screen hint on an iPhone — gone once allowed.

const meta = {
  title: "Pages/Every Team/Notifications/Push",
  ...PAGE_META,
} satisfies Meta<typeof NotificationsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

// NEVER ASKED in this browser: *Aktifkan notifikasi* at the page's top, above the chips — the browser is not asked on its
// own.
export const PushAsk: Story = {
  name: "Never asked",
  beforeEach: () => {
    pickBrowser(fakePushBrowser("unasked"));
  },
  play: async ({ canvasElement }) => {
    const { canvas } = await listed(canvasElement);
    const row = await canvas.findByTestId("notification-push-prompt");
    await expect(row).toHaveAttribute("data-state", "ask");
    await expect(row.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      canvas.getByTestId("notifications-show").getBoundingClientRect().top,
    );
    await expect(canvas.getByTestId("notification-push-ask")).toBeVisible();
    await expect(browserNow().asked).toBe(0);
  },
};

// …Aktifkan asks the browser, and once allowed the row is gone.
export const PushAskAllowed: Story = {
  name: "Aktifkan, then gone",
  beforeEach: () => {
    pickBrowser(fakePushBrowser("unasked"));
  },
  play: async ({ canvasElement }) => {
    const { canvas } = await listed(canvasElement);
    await userEvent.click(await canvas.findByTestId("notification-push-ask"));
    await waitFor(() => expect(canvas.queryByTestId("notification-push-prompt")).toBeNull());
    await expect(browserNow().asked).toBe(1);
  },
};

// BLOCKED in the browser: the one-line how-to in the row's place, amber, no button.
export const PushBlocked: Story = {
  name: "Blocked",
  beforeEach: () => {
    pickBrowser(fakePushBrowser("blocked"));
  },
  play: async ({ canvasElement }) => {
    const { canvas } = await listed(canvasElement);
    await expect(await canvas.findByTestId("notification-push-prompt")).toHaveAttribute("data-state", "blocked");
    await expect(canvas.queryByTestId("notification-push-ask")).toBeNull();
  },
};

// AN IPHONE NOT ON THE HOME SCREEN: the row says how — Bagikan → Tambah ke Layar Utama.
export const PushOnAnIphone: Story = {
  ...PHONE,
  name: "On an iPhone",
  beforeEach: () => {
    pickBrowser(fakePushBrowser("needsHomeScreen"));
  },
  play: async ({ canvasElement }) => {
    const { canvas } = await listed(canvasElement);
    await expect(await canvas.findByTestId("notification-push-prompt")).toHaveAttribute("data-state", "homeScreen");
  },
};
