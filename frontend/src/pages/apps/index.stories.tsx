import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { appScenario, appSeed } from "../../../.storybook/appScenario";
import { formatUnixDateTimeShort } from "../../lib/datetime";
import { userEvent } from "../../lib/userEventStory";
import { APPS_META, PHONE, isBottomSheet, openAppMenu, openedLink, pageLoaded, tr } from "./stories/kit";

// APLIKASI — the live page (`/apps`, root-publishes-apps-and-the-teams-download-them as apps-prototype-is-accepted drew
// it), reading app_service through the stub (.storybook/appStub.ts, which answers as the server does). Default and
// Mobile sit FIRST: Root's page on a desktop and on a phone. The rest is grouped by the part of the screen
// (stories-are-grouped-by-the-part-of-the-screen), one file each in ./stories:
//
//   Menu            the Aplikasi line — last, its own section with a gap above; root / selling / warehouse, never the
//                   admin team; lit on /apps
//   Root            Root's page — the ⋯ and its four edits, the empty list
//   Teams           a selling / warehouse member's page, the root team's Administrator, Root inside another team, empty
//   App form        Tambah / Ubah Aplikasi — the ticks, at least one; a name already used
//   Upload version  Unggah Versi — one file ≤ 50 MB, the real upload's progress, a version already there, a file refused
//   Detail          an app's page — the icon, the guide, the newest version with Unduh; Root's Unggah Versi + ⋯;
//                   not found (Detail actions: Root's writes from the page; Detail phone: 390)
//   History         Riwayat Versi on the app's page — newest first, ten a page, Unduh, Root's Hapus per version
//   Detail list     the list's icons, the name a link, Detail where Riwayat was
//   Form icon guide Tambah / Ubah's icon (keep / replace / remove, ≤ 1 MB) and Cara pakai (Ubah waits for AppGet)
//   Delete app      Hapus Aplikasi — the confirm naming its versions
//   Shell           the page in the real shells, the line lit

const meta = {
  title: "Pages/Every Team/Apps",
  ...APPS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const [extension, printer, rootTool, draft] = appSeed();

// ROOT'S PAGE (*what Root sees*): every app the server returns, in its order — Draft App first (no version yet), then
// newest version first. The name and the description's first line, the ticks as badges, the newest version with its
// date and its uploader, and Unduh at the row's right with the ⋯. Draft App: *Belum ada versi*, no Unduh, no uploader.
// Tambah Aplikasi above the list. Unduh asks for the newest version's link ON THE CLICK — nothing is asked on render —
// and opens it.
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await pageLoaded(canvasElement);
    const page = canvas.getByTestId("apps-page");
    await expect(page).toHaveAttribute("data-manages");
    await waitFor(() => expect(canvas.getByRole("heading", { name: tr("apps.title") })).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("apps-add")).toHaveTextContent(tr("apps.add"));
    await expect(canvas.getByTestId("apps-add").querySelector("svg")).not.toBeNull();

    // Asked for the root team, the first page of twenty.
    await expect(appScenario.listAsks[0]).toEqual({ teamId: 1n, page: 1, limit: 20 });

    // Every app, in the server's order: the versionless one first, then the newest version first.
    const rows = [...canvas.getByTestId("apps-table").querySelectorAll("[data-testid^='apps-row-']")];
    await expect(rows.map((row) => row.getAttribute("data-testid"))).toEqual(["apps-row-4", "apps-row-1", "apps-row-2", "apps-row-3"]);

    // The ticks, as badges — only the ticked types.
    await waitFor(() => expect(canvas.getByTestId("apps-show-1-selling")).toBeVisible(), { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId("apps-show-1-warehouse")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("apps-show-1-root")).toBeNull();
    await expect(within(canvas.getByTestId("apps-show-2")).getAllByText(/./)).toHaveLength(1);
    await waitFor(() => expect(canvas.getByTestId("apps-show-3-root")).toBeVisible(), { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId("apps-show-4-selling")).toBeVisible(), { timeout: 5000 });

    // The newest version, its date (the app's short date) and its uploader.
    const newest = extension!.versions[0]!;
    await expect(canvas.getByTestId("apps-latest-1")).toHaveTextContent(newest.version);
    await expect(canvas.getByTestId("apps-latest-date-1")).toHaveTextContent(formatUnixDateTimeShort(newest.uploadedAtUnix));
    await expect(canvas.getByTestId("apps-uploader-1")).toHaveTextContent(newest.uploadedByName);
    await expect(canvas.getByTestId("apps-latest-2")).toHaveTextContent(printer!.versions[0]!.version);
    await expect(canvas.getByTestId("apps-latest-3")).toHaveTextContent(rootTool!.versions[0]!.version);
    await expect(canvas.getByTestId("apps-description-1")).toHaveTextContent(extension!.description.split("\n")[0]!);

    // Draft App — no version: said, and no Unduh, no uploader.
    await expect(canvas.getByTestId(`apps-no-version-${draft!.id}`)).toHaveTextContent(tr("apps.noVersion"));
    await expect(canvas.queryByTestId(`apps-download-${draft!.id}`)).toBeNull();
    await expect(canvas.queryByTestId(`apps-latest-${draft!.id}`)).toBeNull();
    await expect(canvas.getByTestId(`apps-uploader-${draft!.id}`)).toHaveTextContent("—");

    // Every row has its ⋯; Root's rows carry no separate Detail button (it is in the ⋯) — the name is a link to the page.
    for (const app of appSeed()) await waitFor(() => expect(canvas.getByTestId(`apps-actions-${app.id}`)).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("apps-detail-1")).toBeNull();
    await expect(canvas.getByTestId("apps-name-link-1")).toHaveAttribute("href", "/apps/1");
    // Every row leads with its icon — the extension's picture, the letter tile where there is none.
    await waitFor(() => expect(canvas.getByTestId("apps-icon-1")).toHaveAttribute("data-kind", "image"), { timeout: 5000 });
    await expect(canvas.getByTestId("apps-icon-2")).toHaveAttribute("data-kind", "letter");

    // Unduh — no link was minted while the page drew; the click asks for the newest version's and opens it.
    await expect(appScenario.downloadAsks).toEqual([]);
    await expect(window.open).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByTestId("apps-download-1"));
    await waitFor(() =>
      expect(window.open).toHaveBeenCalledWith(openedLink("San Warehouse Extension-1.2.0.zip"), "_blank", "noopener,noreferrer"),
    );
    await expect(appScenario.downloadAsks).toEqual([newest.id]);
    await waitFor(() => expect(canvas.getByTestId("apps-pager")).toBeVisible(), { timeout: 5000 });
  },
};

// A PHONE (every-page-has-a-mobile-story): each app a block (a-phone-reads-each-line-as-a-block) — name, description
// (two lines), the ticks, the newest version · its date · its uploader, Unduh; the ⋯ opens the same four items as a
// bottom sheet. Tambah Aplikasi is the header's icon (a-phone-header-action-is-an-icon). No table; nothing past the
// screen's edge.
export const Mobile: Story = {
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const block = await canvas.findByTestId("apps-row-1", {}, { timeout: 5000 });
    await expect(canvas.queryAllByRole("columnheader")).toHaveLength(0);
    await waitFor(() => expect(canvas.getByTestId("apps-list")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("apps-add")).toHaveAccessibleName(tr("apps.add"));
    await expect(canvas.getByTestId("apps-add")).toHaveTextContent("");

    await waitFor(() => expect(within(block).getByTestId("apps-show-1-selling")).toBeVisible(), { timeout: 5000 });
    await expect(within(block).getByTestId("apps-latest-1")).toHaveTextContent(extension!.versions[0]!.version);
    await expect(within(block).getByTestId("apps-uploader-1")).toHaveTextContent(extension!.versions[0]!.uploadedByName);
    await waitFor(() => expect(within(block).getByTestId("apps-download-1")).toBeVisible(), { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId("apps-no-version-4")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("apps-download-4")).toBeNull();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);

    // The ⋯ — a bottom sheet named after the app, the four items in order, Hapus last after a rule.
    const sheet = await openAppMenu("1", true);
    await expect(within(sheet).getByTestId("apps-row-menu-1-title")).toHaveTextContent(extension!.name);
    const order = ["upload", "detail", "edit", "delete"].map((item) => `apps-menu-${item}-1`);
    const ids = [...sheet.querySelectorAll("[data-testid^='apps-menu-']")].map((el) => el.getAttribute("data-testid"));
    await expect(ids).toEqual(order);
    await isBottomSheet(sheet);
    await waitFor(() => expect(within(sheet).getByTestId("apps-menu-delete-1")).toBeVisible(), { timeout: 5000 });
  },
};
