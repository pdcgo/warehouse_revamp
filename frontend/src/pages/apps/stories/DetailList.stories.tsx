import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { appScenario } from "../../../../.storybook/appScenario";
import { pickRowMenuItem } from "../../../components/chrome/rowMenuStory";
import { userEvent } from "../../../lib/userEventStory";
import { APPS_META, PHONE, asSellingMember, detailLoaded, openAppMenu, pageLoaded, tr } from "./kit";

// APLIKASI — THE LIST'S DETAIL PARTS (apps-detail-prototype-is-accepted, *the list*): every row leads with the app's
// icon (the letter tile when none, or when its file is gone), the name links to the app's page, and the row's Riwayat
// is **Detail** — a member's button, Root's ⋯ item (*Unggah Versi · Detail · Ubah · Hapus*). The icon comes on the
// LIST'S OWN answer (AppList's `icon_url`); the guide never does — the list asks no AppGet.

const meta = {
  title: "Pages/Every Team/Apps/Detail list",
  ...APPS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// ROOT'S LIST: the extension's picture, a letter tile for the ones with none (and for Root Tool, whose picture will not
// load); the name a link to the app's page; the ⋯ holds Unggah Versi · Detail · Ubah · Hapus — Detail where Riwayat
// was. No AppGet asked — the list carries no guides. Ends with the ⋯ open, for its picture.
export const RootListWithIconsAndDetail: Story = {
  name: "Root — icons, the name a link, Detail in the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await pageLoaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("apps-icon-1")).toHaveAttribute("data-kind", "image"), { timeout: 5000 });
    await expect(canvas.getByTestId("apps-icon-2")).toHaveAttribute("data-kind", "letter");
    await expect(canvas.getByTestId("apps-icon-4")).toHaveAttribute("data-kind", "letter");
    await waitFor(() => expect(canvas.getByTestId("apps-icon-3")).toHaveAttribute("data-kind", "letter"), { timeout: 8000 });
    await expect(canvas.getByTestId("apps-name-link-2")).toHaveAttribute("href", "/apps/2");
    await expect(appScenario.getAsks).toEqual([]);

    const menu = await openAppMenu("1");
    const ids = [...menu.querySelectorAll("[data-testid^='apps-menu-']")].map((el) => el.getAttribute("data-testid"));
    await expect(ids).toEqual(["apps-menu-upload-1", "apps-menu-detail-1", "apps-menu-edit-1", "apps-menu-delete-1"]);
    await expect(within(menu).getByTestId("apps-menu-detail-1")).toHaveTextContent(tr("apps.detail.open"));
  },
};

// DETAIL in Root's ⋯ opens the app's page.
export const DetailInTheMenuOpensThePage: Story = {
  name: "Root — Detail in the ⋯ opens the page",
  play: async ({ canvasElement }) => {
    await pageLoaded(canvasElement);
    await pickRowMenuItem(await openAppMenu("1"), "apps-menu-detail-1");
    await detailLoaded(canvasElement);
    await expect(within(canvasElement).getByTestId("app-detail-name")).toHaveTextContent("San Warehouse Extension");
  },
};

// A MEMBER'S LIST: the icon, and **Detail** where the Riwayat button was — a link to the app's page.
export const MemberListHasDetail: Story = {
  name: "Selling member — Detail where Riwayat was",
  beforeEach: asSellingMember,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await pageLoaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("apps-icon-1")).toHaveAttribute("data-kind", "image"), { timeout: 5000 });
    const detail = canvas.getByTestId("apps-detail-1");
    await expect(detail).toHaveTextContent(tr("apps.detail.open"));
    await expect(detail).toHaveAttribute("href", "/apps/1");
    await userEvent.click(detail);
    await detailLoaded(canvasElement);
    await expect(canvas.getByTestId("app-detail-name")).toHaveTextContent("San Warehouse Extension");
  },
};

// THE NAME opens the app's page.
export const TheNameOpensThePage: Story = {
  name: "The name opens the page",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await pageLoaded(canvasElement);
    await userEvent.click(await canvas.findByTestId("apps-name-link-2", {}, { timeout: 5000 }));
    await detailLoaded(canvasElement);
    await expect(canvas.getByTestId("app-detail-name")).toHaveTextContent("Label Printer Helper");
  },
};

// A PHONE: each block leads with its icon, nothing past the screen's edge; the ⋯ sheet holds Detail.
export const PhoneList: Story = {
  name: "Phone · the list with icons",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await pageLoaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("apps-icon-1")).toHaveAttribute("data-kind", "image"), { timeout: 5000 });
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    const sheet = await openAppMenu("1", true);
    await expect(within(sheet).getByTestId("apps-menu-detail-1")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("apps-row-menu-1")).toBeNull(), { timeout: 5000 });
  },
};
