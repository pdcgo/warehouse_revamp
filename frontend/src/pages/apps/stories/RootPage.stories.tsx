import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { withApps } from "../../../../.storybook/appScenario";
import { userEvent } from "../../../lib/userEventStory";
import { APPS_META, PHONE, isBottomSheet, isCentred, openAppMenu, popup, rowAction, tr } from "./kit";

// APLIKASI — Root's page (*what Root sees*): the row's ⋯ and the four edits it holds, each a centred dialog on a desktop
// and a bottom sheet on a phone; the empty list. Grouped by the part of the screen (stories-are-grouped-by-the-part-of-
// the-screen); what the files share is ./kit.tsx.

const meta = {
  title: "Pages/Every Team/Apps/Root",
  ...APPS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// THE ROW MENU (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click): Unduh is the row's step; the ⋯
// beside it — never a right-click, which stays the browser's — opens a dropdown named after the app: Unggah Versi,
// Detail (the app's page — the history lives there now), Ubah, then Hapus after a rule.
export const TheRowMenuHoldsTheFourEdits: Story = {
  name: "The ⋯ — Unggah Versi · Detail · Ubah · Hapus",
  play: async () => {
    const menu = await openAppMenu("1");
    await expect(within(menu).getByTestId("apps-row-menu-1-title")).toHaveTextContent("San Warehouse Extension");
    await expect(rowMenuOrder(menu)).toEqual([
      "apps-row-menu-1-title",
      "apps-menu-upload-1",
      "apps-menu-detail-1",
      "apps-menu-edit-1",
      "apps-row-menu-1-rule",
      "apps-menu-delete-1",
    ]);
    await expect(within(menu).getByTestId("apps-menu-upload-1")).toHaveTextContent(tr("apps.menu.upload"));
    await expect(within(menu).getByTestId("apps-menu-detail-1")).toHaveTextContent(tr("apps.detail.open"));
    await expect(within(menu).getByTestId("apps-menu-edit-1")).toHaveTextContent(tr("apps.menu.edit"));
    await expect(within(menu).getByTestId("apps-menu-delete-1")).toHaveTextContent(tr("apps.menu.delete"));
  },
};

// Each of the ⋯'s edits — and Tambah Aplikasi — opens a CENTRED dialog (the size and place of a row menu's other edits),
// the app it is about named in it.
export const EveryEditIsACentredDialog: Story = {
  name: "Each edit — a centred dialog",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("apps-row-1", {}, { timeout: 5000 });

    await userEvent.click(canvas.getByTestId("apps-add"));
    let dialog = await popup("app-form");
    await isCentred(dialog);
    await expect(dialog).toHaveTextContent(tr("apps.form.addTitle"));
    await userEvent.click(within(dialog).getByTestId("app-form-close"));
    await waitFor(() => expect(screen.queryByTestId("app-form")).toBeNull(), { timeout: 5000 });

    for (const [item, testId] of [
      ["upload", "app-version-form"],
      ["edit", "app-form"],
    ] as const) {
      await rowAction("1", item);
      dialog = await popup(testId);
      await isCentred(dialog);
      // The app it is about: named at its top — Ubah holds it in its name field.
      if (item === "edit") await expect(within(dialog).getByTestId("app-form-name")).toHaveValue("San Warehouse Extension");
      else await expect(dialog).toHaveTextContent("San Warehouse Extension");
      await userEvent.click(within(dialog).getByTestId(`${testId}-close`));
      await waitFor(() => expect(screen.queryByTestId(testId)).toBeNull(), { timeout: 5000 });
    }
  },
};

// A PHONE: the ⋯ is a bottom sheet, and every edit it opens is a bottom sheet too (the-phone-opens-its-panels-from-the-
// bottom) — Tambah Aplikasi's as well.
export const PhoneEveryEditIsABottomSheet: Story = {
  name: "Phone · each edit — a bottom sheet",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("apps-row-1", {}, { timeout: 5000 });

    await userEvent.click(canvas.getByTestId("apps-add"));
    let sheet = await popup("app-form");
    await isBottomSheet(sheet);
    await userEvent.click(within(sheet).getByTestId("app-form-close"));
    await waitFor(() => expect(screen.queryByTestId("app-form")).toBeNull(), { timeout: 5000 });

    for (const [item, testId] of [
      ["upload", "app-version-form"],
      ["edit", "app-form"],
    ] as const) {
      await rowAction("1", item, true);
      sheet = await popup(testId);
      await isBottomSheet(sheet);
      await userEvent.click(within(sheet).getByTestId(`${testId}-close`));
      await waitFor(() => expect(screen.queryByTestId(testId)).toBeNull(), { timeout: 5000 });
    }
  },
};

// NO APP YET — Root's empty list says so and offers the add (an-empty-list-shows-a-hint); its button opens the form.
export const RootWithNoApp: Story = {
  name: "No app yet — the hint offers the add",
  beforeEach: withApps(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = await canvas.findByTestId("apps-empty", {}, { timeout: 5000 });
    await expect(empty).toHaveTextContent(tr("apps.empty.rootTitle"));
    await expect(empty).toHaveTextContent(tr("apps.empty.rootDescription"));
    await expect(canvas.queryByTestId("apps-table")).toBeNull();
    await expect(canvas.queryByTestId("apps-pager")).toBeNull();
    await waitFor(() => expect(canvas.getByTestId("apps-add")).toBeVisible(), { timeout: 5000 });

    await userEvent.click(canvas.getByTestId("apps-empty-add"));
    await expect(await popup("app-form")).toHaveTextContent(tr("apps.form.addTitle"));
  },
};
