import { waitFor, within, expect } from "storybook/test";

import { notificationScenario } from "../../../../.storybook/notificationStub";
import type { StubNotification } from "../../../../.storybook/notificationStub";
import { asTeam } from "../../../../.storybook/pageStory";
import { fakePushBrowser } from "../../../../.storybook/pushBrowser";
import { asRole } from "../../../../.storybook/sessionScenario";
import { SELLING, pageAt, pickBrowser, seedSelling } from "../../../features/notifications/stories/kit";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { NotificationsPage } from "../index";

// What the Notifikasi page's story files share (Pages/Every Team/Notifications and its parts). Each file writes its own `title`
// (Storybook reads it statically) and spreads PAGE_META for the rest. The feed and the seed are the notification
// stories' own (features/notifications/stories/kit.tsx).

export const Page = pageAt();
export const PageUnread = pageAt("/notifications?show=unread");

/** Toko Melati's twelve, newest first — the seed of the story running now. */
export const seeded: { selling: StubNotification[] } = { selling: [] };

/** Everything in a file's meta but its title. */
export const PAGE_META = {
  component: NotificationsPage,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(SELLING.id)();
    asRole(Role.SELLING_OWNER)();
    seeded.selling = seedSelling();
    pickBrowser(fakePushBrowser("allowed"));
  },
  render: () => <Page />,
};

export const PHONE = { globals: { viewport: { value: "mobile2" } } } as const;

/** Every item read — the person caught up. */
export function everythingRead() {
  for (const n of notificationScenario.items) {
    n.read = true;
  }
}

/** The page has its rows, and no re-read is dimming them. */
export async function listed(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const list = await canvas.findByTestId("notifications-list", {}, { timeout: 6000 });
  await waitFor(() => expect(canvas.getByTestId("refresh-overlay")).not.toHaveAttribute("data-busy"));

  return { canvas, list };
}

export const rowsOf = (list: HTMLElement) => within(list).getAllByTestId(/^notification-row-\d+$/);
