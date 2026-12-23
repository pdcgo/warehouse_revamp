import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { LONG_GUIDE, appScenario, appSeed, withApp } from "../../../../.storybook/appScenario";
import { userEvent } from "../../../lib/userEventStory";
import { APPS_META, PHONE, PageOfDraft, PageOfExtension, PageOfMissing, asSellingMember, detailLoaded, tr, versionOrder } from "./kit";

// APLIKASI — AN APP'S PAGE ON A PHONE (390), live against the stub: ONE column in the order the eye takes it — the
// header (back, icon, name, Root's actions as icons — a-phone-header-action-is-an-icon), the newest version with Unduh,
// the guide, the history; every title 20px; nothing past the screen's edge (nothing-runs-past-a-phones-edge).

const meta = {
  title: "Pages/Every Team/Apps/Detail phone",
  ...APPS_META,
  globals: PHONE,
  render: () => <PageOfExtension />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const [extension, , , draft] = appSeed();

/** The page's blocks, top to bottom — by where they are drawn, not by the DOM. */
function blockOrder(canvasElement: HTMLElement) {
  return ["app-detail-name", "app-detail-latest", "app-detail-usage", "app-detail-history"]
    .map((id) => [id, canvasElement.querySelector(`[data-testid='${id}']`)?.getBoundingClientRect().top] as const)
    .filter(([, top]) => top !== undefined)
    .sort((a, b) => a[1]! - b[1]!)
    .map(([id]) => id);
}

/** One column: every block as wide as the page, and nothing wider than the screen. */
async function oneColumn(canvasElement: HTMLElement) {
  const latest = canvasElement.querySelector("[data-testid='app-detail-latest']")!.getBoundingClientRect();
  const history = canvasElement.querySelector("[data-testid='app-detail-history']")!.getBoundingClientRect();
  await expect(Math.abs(latest.width - history.width)).toBeLessThan(2);
  await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
}

// ROOT: the header, then the newest version, the guide, the history — one column. Unggah Versi is the header's icon,
// Ubah and Hapus in its ⋯.
export const PhoneRoot: Story = {
  name: "Phone · Root",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await waitFor(() => expect(versionOrder(canvas.getByTestId("app-detail-history"))).toEqual(["13", "12", "11"]), { timeout: 5000 });
    await expect(blockOrder(canvasElement)).toEqual(["app-detail-name", "app-detail-latest", "app-detail-usage", "app-detail-history"]);
    await oneColumn(canvasElement);
    await expect(canvas.getByTestId("app-detail-upload")).toHaveAccessibleName(tr("apps.menu.upload"));
    await expect(canvas.getByTestId("app-detail-upload")).toHaveTextContent("");
    await userEvent.click(canvas.getByTestId("app-detail-actions"));
    await waitFor(() => expect(screen.getByTestId("app-detail-menu-edit")).toBeVisible(), { timeout: 5000 });
    await expect(screen.getByTestId("app-detail-menu-delete")).toHaveTextContent(tr("apps.menu.delete"));
    await userEvent.keyboard("{Escape}");
  },
};

// A SELLING MEMBER: the same order, no actions; Unduh the newest version's width of the card.
export const PhoneSellingMember: Story = {
  name: "Phone · selling member",
  beforeEach: asSellingMember,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await expect(canvas.getByTestId("app-detail-name")).toHaveTextContent(extension!.name);
    await waitFor(() => expect(versionOrder(canvas.getByTestId("app-detail-history"))).toEqual(["13", "12", "11"]), { timeout: 5000 });
    await expect(blockOrder(canvasElement)).toEqual(["app-detail-name", "app-detail-latest", "app-detail-usage", "app-detail-history"]);
    await oneColumn(canvasElement);
    await expect(canvas.queryByTestId("app-detail-actions")).toBeNull();
    await expect(canvas.queryByTestId("app-detail-upload")).toBeNull();
    await userEvent.click(canvas.getByTestId("app-detail-download"));
    await waitFor(() => expect(appScenario.downloadAsks).toEqual([13n]), { timeout: 5000 });
  },
};

// A LONG GUIDE on a phone: its table and code blocks scroll inside their own boxes; the page never runs past the edge.
export const PhoneLongGuide: Story = {
  name: "Phone · a long guide",
  beforeEach: withApp(1n, (app) => (app.usage = LONG_GUIDE)),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await expect(canvas.getByTestId("app-detail-usage-body").querySelectorAll("h5")).toHaveLength(6);
    await oneColumn(canvasElement);
  },
};

// NO VERSION (Root): the card says so with the hint; no Unduh; one column.
export const PhoneNoVersionRoot: Story = {
  name: "Phone · no version yet (Root)",
  render: () => <PageOfDraft />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await expect(canvas.getByTestId("app-detail-name")).toHaveTextContent(draft!.name);
    await expect(canvas.getByTestId("app-detail-no-version")).toHaveTextContent(tr("apps.noVersion"));
    await expect(canvas.queryByTestId("app-detail-download")).toBeNull();
    await oneColumn(canvasElement);
  },
};

// NOT FOUND on a phone.
export const PhoneNotFound: Story = {
  name: "Phone · not found",
  render: () => <PageOfMissing />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await expect(canvas.getByTestId("app-detail-not-found")).toHaveTextContent(tr("apps.detail.notFoundTitle"));
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
