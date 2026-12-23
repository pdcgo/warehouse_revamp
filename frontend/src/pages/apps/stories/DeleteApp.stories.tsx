import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { appScenario } from "../../../../.storybook/appScenario";
import { userEvent } from "../../../lib/userEventStory";
import { APPS_META, PHONE, rowAction, tr } from "./kit";

// APLIKASI — Hapus Aplikasi (*deleting an app*, ⚠ Root only, after a confirm; every version and file goes with it): the
// confirm names the versions that go with the app. Confirmed, the row is gone.

const meta = {
  title: "Pages/Every Team/Apps/Delete app",
  ...APPS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const confirmBox = async () => {
  const confirm = await screen.findByTestId("confirm-action", {}, { timeout: 5000 });

  return { confirm, box: confirm.closest<HTMLElement>("[role='alertdialog'], [role='dialog']")! };
};

// The confirm names San Warehouse Extension's three versions; confirmed, its row is gone and the others stay.
export const TheConfirmNamesTheVersions: Story = {
  name: "The confirm names the versions",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowAction("1", "delete");
    const { confirm, box } = await confirmBox();
    await expect(box).toHaveTextContent(tr("apps.deleteApp.title"));
    // The names come from the app's history, read as the confirm opens.
    await waitFor(
      () => expect(box).toHaveTextContent(tr("apps.deleteApp.message", { name: "San Warehouse Extension", versions: "1.2.0, 1.1.0, 1.0.0" })),
      { timeout: 5000 },
    );
    await expect(confirm).toHaveTextContent(tr("apps.deleteApp.confirm"));

    await userEvent.click(confirm);
    await waitFor(() => expect(canvas.queryByTestId("apps-row-1")).toBeNull(), { timeout: 5000 });
    await expect(appScenario.apps.some((app) => app.id === 1n)).toBe(false);
    await waitFor(() => expect(canvas.getByTestId("apps-row-2")).toBeVisible(), { timeout: 5000 });
  },
};

// An app with no version: only the app goes, and the confirm says so.
export const AnAppWithNoVersion: Story = {
  name: "An app with no version",
  play: async ({ canvasElement }) => {
    await rowAction("4", "delete");
    const { box } = await confirmBox();
    await expect(box).toHaveTextContent(tr("apps.deleteApp.messageNone", { name: "Draft App" }));
    await userEvent.click(within(box).getByTestId("confirm-dismiss"));
    await waitFor(() => expect(screen.queryByTestId("confirm-action")).toBeNull(), { timeout: 5000 });
    await waitFor(() => expect(within(canvasElement).getByTestId("apps-row-4")).toBeVisible(), { timeout: 5000 });
  },
};

// A PHONE: Hapus from the block's ⋯ sheet; the confirm is the app's shared ConfirmDialog — CENTRED on a phone too
// (apps-prototype-is-accepted point 5), never a bottom sheet.
export const PhoneDeleteFromTheSheet: Story = {
  name: "Phone · Hapus from the ⋯ sheet",
  globals: PHONE,
  play: async () => {
    await rowAction("1", "delete", true);
    const { box } = await confirmBox();
    await expect(box).toHaveTextContent(tr("apps.deleteApp.title"));
    await waitFor(
      () => {
        const r = box.getBoundingClientRect();
        expect(window.innerHeight - r.bottom).toBeGreaterThan(20);
        expect(Math.abs(r.left - (window.innerWidth - r.right))).toBeLessThan(2);
      },
      { timeout: 5000 },
    );
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
