import type { Meta, StoryObj } from "@storybook/react-vite";
import { Code, ConnectError } from "@connectrpc/connect";
import { expect, screen, waitFor, within } from "storybook/test";

import { LONG_GUIDE, appScenario, appSeed, withApp } from "../../../../.storybook/appScenario";
import { ADMIN_TEAM, asPlatformOnly } from "../../../../.storybook/sessionScenario";
import { asTeam, inTabTitleFrame, tabTitleIs } from "../../../../.storybook/pageStory";
import { rpcError } from "../../../api/clients";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { formatUnixDateTimeShort } from "../../../lib/datetime";
import { userEvent } from "../../../lib/userEventStory";
import { appTileLetter, appTileTone } from "../components/appTile";
import { formatFileSize } from "../components/fileSize";
import { downloadName } from "../limits";
import {
  APPS_META,
  PageOfDraft,
  PageOfExtension,
  PageOfMissing,
  PageOfPrinter,
  PageOfRootTool,
  SELLING_TEAM,
  asSellingMember,
  asWarehouseMember,
  detailLoaded,
  openedLink,
  popup,
  tr,
  versionOrder,
} from "./kit";

// APLIKASI — AN APP'S PAGE (`/apps/<id>`, apps-detail-prototype-is-accepted), LIVE against the stub: AppGet answers the
// app — the icon, the name, Root's show-to badges, the whole description, the newest version with Unduh, the Cara pakai
// guide from Markdown (none → no block; Root sees a hint offering one) — and AppVersionList its history. Who sees it is
// the SERVER'S (the list's rule): a hidden app is NOT_FOUND — the not-found state, never the error state. Root's writes
// from the page: Detail actions; the history: History; a phone: Detail phone.

const meta = {
  title: "Pages/Every Team/Apps/Detail",
  ...APPS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const [extension, printer, rootTool, draft] = appSeed();

// ROOT ON THE EXTENSION'S PAGE: every part, in its place — AppGet asked for the root team; the newest version at the
// right of the guide, *Diunduh sebagai …* (the upload dialog's words); Unduh asks for the newest version's link on the
// CLICK, never on render; a version's Hapus is there; three versions fit, so the pager steps aside. The browser tab
// names the app (the-browser-tab-names-the-page-and-its-record).
export const Root: Story = {
  name: "Root — every part",
  decorators: [inTabTitleFrame],
  render: () => <PageOfExtension />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await tabTitleIs("San Warehouse Extension · PDC Warehouse");
    await expect(appScenario.getAsks[0]).toEqual({ teamId: 1n, appId: 1n });
    await expect(canvas.getByTestId("app-detail-page")).toHaveAttribute("data-manages");
    await expect(canvas.getByTestId("app-detail-back")).toHaveAttribute("href", "/apps");
    await expect(canvas.getByTestId("app-detail-back")).toHaveTextContent(tr("apps.detail.backShort"));
    await expect(canvas.getByTestId("app-detail-icon")).toHaveAttribute("data-kind", "image");
    await expect(canvas.getByTestId("app-detail-name")).toHaveTextContent(extension!.name);
    await expect(canvas.getByTestId("app-detail-show-to-selling")).toBeInTheDocument();
    await expect(canvas.getByTestId("app-detail-show-to-warehouse")).toBeInTheDocument();
    await expect(canvas.queryByTestId("app-detail-show-to-root")).toBeNull();
    await expect(canvas.getByTestId("app-detail-description")).toHaveTextContent(extension!.description);

    // The newest version: its number, date, uploader, size, the name it downloads as.
    const newest = extension!.versions[0]!;
    await expect(canvas.getByTestId("app-detail-latest-version")).toHaveTextContent(newest.version);
    const meta = canvas.getByTestId("app-detail-latest-meta");
    await expect(meta).toHaveTextContent(formatUnixDateTimeShort(newest.uploadedAtUnix));
    await expect(meta).toHaveTextContent(newest.uploadedByName);
    await expect(meta).toHaveTextContent(formatFileSize(Number(newest.sizeBytes)));
    const file = downloadName(extension!.name, newest.version, newest.filename);
    await expect(canvas.getByTestId("app-detail-latest-file")).toHaveTextContent(tr("apps.upload.savedAs", { file }));

    // Unduh — nothing minted while the page drew; the click asks for the newest version's link and opens it.
    await expect(appScenario.downloadAsks).toEqual([]);
    await userEvent.click(canvas.getByTestId("app-detail-download"));
    await waitFor(() => expect(window.open).toHaveBeenCalledWith(openedLink(file), "_blank", "noopener,noreferrer"));
    await expect(appScenario.downloadAsks).toEqual([newest.id]);

    // Root's actions: Unggah Versi, and the ⋯ holding Ubah · Hapus.
    await expect(canvas.getByTestId("app-detail-upload")).toHaveTextContent(tr("apps.menu.upload"));
    await userEvent.click(canvas.getByTestId("app-detail-actions"));
    await waitFor(() => expect(screen.getByTestId("app-detail-menu-edit")).toBeVisible(), { timeout: 5000 });
    await expect(screen.getByTestId("app-detail-menu-delete")).toHaveTextContent(tr("apps.menu.delete"));
    await userEvent.keyboard("{Escape}");

    // The guide, drawn from AppGet's Markdown.
    const guide = canvas.getByTestId("app-detail-usage-body");
    await expect(guide.querySelector("h4")).toHaveTextContent("Pasang pertama kali");
    await expect(guide.querySelectorAll("ol li").length).toBeGreaterThanOrEqual(4);
    await expect(guide.querySelector("table")).not.toBeNull();
    await expect(guide.querySelector("a")).toHaveAttribute("rel", "noopener noreferrer");

    // Riwayat Versi — newest first, the newest marked, a Hapus per version (Root's); no pager.
    const history = canvas.getByTestId("app-detail-history");
    await waitFor(() => expect(versionOrder(history)).toEqual(["13", "12", "11"]), { timeout: 5000 });
    await expect(within(history).getByTestId("apps-version-13")).toHaveAttribute("data-latest");
    await expect(within(history).getByTestId("apps-version-delete-11")).toHaveTextContent(tr("apps.history.delete"));
    await expect(within(history).queryByTestId("apps-history-pager")).toBeNull();
    // A section card's list: with no pager under it, no line under its last row (a-section-cards-pager-steps-aside-when-it-fits).
    await expect(getComputedStyle(within(history).getByTestId("apps-version-11")).borderBottomWidth).toBe("0px");

    // A desktop: the newest version stands at the right of the guide.
    const latestBox = canvas.getByTestId("app-detail-latest").getBoundingClientRect();
    const usageBox = canvas.getByTestId("app-detail-usage").getBoundingClientRect();
    await expect(latestBox.left).toBeGreaterThan(usageBox.right);
  },
};

// A SELLING MEMBER sees the app, its guide, its versions and Unduh — no badges, no Unggah, no ⋯, no Hapus (the gate's
// refused side; Root's above is the allowed side). Asked for its own team.
export const SellingMember: Story = {
  name: "Selling member — reads and downloads",
  beforeEach: asSellingMember,
  render: () => <PageOfExtension />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await expect(appScenario.getAsks[0]).toEqual({ teamId: SELLING_TEAM, appId: 1n });
    await expect(canvas.getByTestId("app-detail-page")).not.toHaveAttribute("data-manages");
    await expect(canvas.getByTestId("app-detail-name")).toHaveTextContent(extension!.name);
    await expect(canvas.getByTestId("app-detail-usage-body")).toHaveTextContent("Pasang pertama kali");
    await waitFor(() => expect(versionOrder(canvas.getByTestId("app-detail-history"))).toEqual(["13", "12", "11"]), { timeout: 5000 });
    for (const gone of ["app-detail-show-to", "app-detail-upload", "app-detail-actions", "app-detail-usage-add", "apps-version-delete-13"]) {
      await expect(canvas.queryByTestId(gone)).toBeNull();
    }
    await userEvent.click(canvas.getByTestId("apps-version-download-11"));
    await waitFor(() => expect(appScenario.downloadAsks).toEqual([11n]), { timeout: 5000 });
  },
};

// A WAREHOUSE MEMBER on Label Printer Helper: no icon — the letter tile — and its short guide.
export const WarehouseMember: Story = {
  name: "Warehouse member — Label Printer Helper",
  beforeEach: asWarehouseMember,
  render: () => <PageOfPrinter />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await expect(canvas.getByTestId("app-detail-name")).toHaveTextContent(printer!.name);
    await expect(canvas.getByTestId("app-detail-icon")).toHaveAttribute("data-kind", "letter");
    await expect(canvas.getByTestId("app-detail-usage-body").querySelectorAll("ol li")).toHaveLength(3);
    await expect(canvas.queryByTestId("app-detail-upload")).toBeNull();
  },
};

// NO ICON: the app's first letter on its tile — the colour `appTileTone(name)` gives, the same on every visit; the
// tile is no button (nothing to open).
export const NoIcon: Story = {
  name: "No icon — the letter tile",
  render: () => <PageOfPrinter />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    const tile = canvas.getByTestId("app-detail-icon");
    await expect(tile).toHaveAttribute("data-kind", "letter");
    await expect(tile).toHaveTextContent(appTileLetter(printer!.name));
    await expect(tile).toHaveAttribute("data-tone", appTileTone(printer!.name));
    await expect(canvas.queryByTestId("app-detail-icon-open")).toBeNull();
  },
};

// A BROKEN ICON (its file gone): the letter tile, never the browser's broken picture.
export const BrokenIcon: Story = {
  name: "A broken icon — the letter tile",
  render: () => <PageOfRootTool />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("app-detail-icon")).toHaveAttribute("data-kind", "letter"), { timeout: 8000 });
    await expect(canvas.getByTestId("app-detail-icon")).toHaveTextContent(appTileLetter(rootTool!.name));
    await expect(canvas.getByTestId("app-detail-page").querySelector("img")).toBeNull();
  },
};

// AN ICON OPENS BIG (a-small-picture-opens-its-preview), titled with the app's name.
export const TheIconOpensBig: Story = {
  name: "The icon opens big",
  render: () => <PageOfExtension />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await userEvent.click(canvas.getByTestId("app-detail-icon-open"));
    const big = await popup("image-preview");
    await expect(within(big).getByRole("heading")).toHaveTextContent(extension!.name);
  },
};

// NO GUIDE, ROOT: the Cara Pakai block offers one — Tulis Panduan opens Ubah, its editor once the guide is read.
export const NoGuideRoot: Story = {
  name: "No guide · Root — the hint offers one",
  render: () => <PageOfRootTool />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    const hint = canvas.getByTestId("app-detail-usage-add");
    await expect(hint).toHaveTextContent(tr("apps.usage.addTitle"));
    await expect(canvas.queryByTestId("app-detail-usage-body")).toBeNull();
    await userEvent.click(canvas.getByTestId("app-detail-usage-add-action"));
    const form = await popup("app-form");
    await waitFor(() => expect(within(form).getByTestId("app-form-usage-input")).toBeVisible(), { timeout: 5000 });
  },
};

// NO GUIDE, A MEMBER: no Cara Pakai block at all — and no hint (offering a guide is Root's).
export const NoGuideMember: Story = {
  name: "No guide · member — no block",
  beforeEach: [asSellingMember, withApp(1n, (app) => (app.usage = ""))],
  render: () => <PageOfExtension />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await expect(canvas.queryByTestId("app-detail-usage")).toBeNull();
    await expect(canvas.queryByTestId("app-detail-usage-add")).toBeNull();
    await waitFor(() => expect(versionOrder(canvas.getByTestId("app-detail-history"))).toEqual(["13", "12", "11"]), { timeout: 5000 });
  },
};

// A LONG GUIDE: drawn whole — every section — and nothing runs past the page's edge.
export const LongGuide: Story = {
  name: "A long guide",
  beforeEach: withApp(1n, (app) => (app.usage = LONG_GUIDE)),
  render: () => <PageOfExtension />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    const guide = canvas.getByTestId("app-detail-usage-body");
    await expect(guide.querySelectorAll("h5")).toHaveLength(6);
    await expect(guide.querySelectorAll("pre").length).toBe(6);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

// AN APP WITH NO VERSION (Root's alone): *Belum ada versi* and the hint to upload — no Unduh; the history is empty.
export const NoVersionRoot: Story = {
  name: "No version yet · Root",
  render: () => <PageOfDraft />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await expect(canvas.getByTestId("app-detail-name")).toHaveTextContent(draft!.name);
    await expect(canvas.getByTestId("app-detail-no-version")).toHaveTextContent(tr("apps.noVersion"));
    await expect(canvas.getByTestId("app-detail-no-version")).toHaveTextContent(tr("apps.detail.noVersionHint"));
    await expect(canvas.queryByTestId("app-detail-download")).toBeNull();
    await expect(await canvas.findByTestId("apps-history-empty", {}, { timeout: 5000 })).toHaveTextContent(tr("apps.history.emptyTitle"));
    await expect(canvas.getByTestId("app-detail-upload")).toBeVisible();
  },
};

// A MEMBER never sees an app with no version — the server answers NOT_FOUND, and the page says *not found* (never its
// error state).
export const MemberAtAVersionlessApp: Story = {
  name: "No version · member — not found",
  beforeEach: asSellingMember,
  render: () => <PageOfDraft />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await expect(canvas.getByTestId("app-detail-not-found")).toHaveTextContent(tr("apps.detail.notFoundTitle"));
    await expect(canvas.queryByTestId("app-detail-error")).toBeNull();
    await expect(canvas.queryByTestId("app-detail-name")).toBeNull();
    await expect(appScenario.getAsks).toEqual([{ teamId: SELLING_TEAM, appId: 4n }]);
  },
};

// AN APP NOT SHOWN TO THIS TEAM'S TYPE (Root Tool, Root's alone) is not found to a warehouse — the same NOT_FOUND.
export const HiddenFromThisTeam: Story = {
  name: "Not shown to this team — not found",
  beforeEach: asWarehouseMember,
  render: () => <PageOfRootTool />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await expect(canvas.getByTestId("app-detail-not-found")).toHaveTextContent(tr("apps.detail.notFoundDescription"));
    await expect(canvas.queryByTestId("app-detail-error")).toBeNull();
  },
};

// NOT FOUND (an id nobody has — or deleted): said, with the way back to Aplikasi.
export const NotFound: Story = {
  name: "Not found — the way back",
  render: () => <PageOfMissing />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await expect(canvas.getByTestId("app-detail-not-found")).toHaveTextContent(tr("apps.detail.notFoundDescription"));
    await userEvent.click(canvas.getByTestId("app-detail-back"));
    await waitFor(() => expect(canvas.getByTestId("apps-page")).toBeInTheDocument(), { timeout: 5000 });
  },
};

// A READ THAT FAILS is the error state — here the admin team, which the server refuses (PERMISSION_DENIED): said with
// the server's words, never as *not found*.
export const AReadThatFails: Story = {
  name: "A refused read — the error, not not-found",
  beforeEach: () => {
    asPlatformOnly(Role.ADMIN_OWNER, [ADMIN_TEAM.id])();
    asTeam(ADMIN_TEAM.id)();
  },
  render: () => <PageOfExtension />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await expect(canvas.getByTestId("app-detail-error")).toHaveTextContent(rpcError(new ConnectError("permission denied", Code.PermissionDenied)));
    await expect(canvas.queryByTestId("app-detail-not-found")).toBeNull();
  },
};
