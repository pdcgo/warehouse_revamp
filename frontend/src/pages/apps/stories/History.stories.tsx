import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { appScenario, appSeed, withApp, withVersions } from "../../../../.storybook/appScenario";
import { moveTheClock } from "../../../../.storybook/heldClock";
import { formatUnixDateTime, formatUnixDateTimeShort } from "../../../lib/datetime";
import { userEvent } from "../../../lib/userEventStory";
import { formatFileSize } from "../components/fileSize";
import { downloadName } from "../limits";
import {
  APPS_META,
  PHONE,
  PageOfExtension,
  PageOfPrinter,
  PageOfRootTool,
  detailLoaded,
  historyLoaded,
  openedLink,
  tr,
  versionOrder,
} from "./kit";

// APLIKASI — Riwayat Versi (*the history*, apps-prototype-is-accepted point 4), on the APP'S PAGE since
// apps-detail-prototype-is-accepted (the list's history dialog is gone): every version of the app, newest first, TEN a
// page (AppVersionList's page of 10, the section card's pager stepping aside while it fits) — its version (the newest
// marked *Terbaru*), its note, its date and uploader, the file it downloads as and its size, and **Unduh** (the link
// asked on the click). Root alone has a **Hapus** per version (*deleting a version*, ⚠ any version, the newest
// included): a confirm saying the file goes with it, and — for the newest — which one becomes the newest.

const meta = {
  title: "Pages/Every Team/Apps/History",
  ...APPS_META,
  render: () => <PageOfExtension />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const extension = appSeed()[0]!;

/** The page's Riwayat Versi card, its rows come. */
async function historyCard(canvasElement: HTMLElement) {
  await detailLoaded(canvasElement);
  const card = within(canvasElement).getByTestId("app-detail-history");
  await historyLoaded(card);

  return card;
}

/** Clicks a version's Hapus and returns the confirm's box and its button. */
async function deleteVersion(card: HTMLElement, versionId: string) {
  await userEvent.click(within(card).getByTestId(`apps-version-delete-${versionId}`));
  const confirm = await screen.findByTestId("confirm-action", {}, { timeout: 5000 });

  return { confirm, box: confirm.closest<HTMLElement>("[role='alertdialog'], [role='dialog']")! };
}

// THE LIST: 1.2.0 · 1.1.0 · 1.0.0, the first marked Terbaru; each line's note, date, uploader, the file it downloads as
// and its size; Unduh on an older version asks for THAT version's link and opens it.
export const EveryVersionNewestFirst: Story = {
  name: "Every version, newest first",
  play: async ({ canvasElement }) => {
    const card = await historyCard(canvasElement);
    await expect(card).toHaveTextContent(tr("apps.detail.historyTitle"));
    await expect(versionOrder(card)).toEqual(["13", "12", "11"]);
    await expect(within(card).getByTestId("apps-version-latest-13")).toHaveTextContent(tr("apps.history.latest"));
    await expect(within(card).queryByTestId("apps-version-latest-12")).toBeNull();
    await expect(within(card).getByTestId("apps-version-13")).toHaveAttribute("data-latest");

    for (const v of extension.versions) {
      const line = within(card).getByTestId(`apps-version-${v.id}`);
      await expect(within(line).getByTestId(`apps-version-number-${v.id}`)).toHaveTextContent(v.version);
      await expect(line).toHaveTextContent(v.note);
      const meta = within(line).getByTestId(`apps-version-meta-${v.id}`);
      await expect(meta).toHaveTextContent(formatUnixDateTimeShort(v.uploadedAtUnix));
      await expect(meta).toHaveTextContent(v.uploadedByName);
      await expect(meta).toHaveTextContent(downloadName(extension.name, v.version, v.filename));
      await expect(meta).toHaveTextContent(formatFileSize(Number(v.sizeBytes)));
      await expect(within(line).getByTestId(`apps-version-download-${v.id}`)).toHaveTextContent(tr("apps.history.download"));
      await expect(within(line).getByTestId(`apps-version-delete-${v.id}`)).toHaveTextContent(tr("apps.history.delete"));
    }
    // Three versions fit one page: the pager steps aside.
    await expect(within(card).queryByTestId("apps-history-pager")).toBeNull();

    await expect(appScenario.downloadAsks).toEqual([]);
    await userEvent.click(within(card).getByTestId("apps-version-download-11"));
    await waitFor(() =>
      expect(window.open).toHaveBeenCalledWith(openedLink("San Warehouse Extension-1.0.0.zip"), "_blank", "noopener,noreferrer"),
    );
    await expect(appScenario.downloadAsks).toEqual([11n]);
  },
};

// TEN A PAGE: an app with twelve versions shows the newest ten — the newest marked — and the pager's › opens the last
// two, where nothing is marked Terbaru; the newest-version card stays the newest.
export const TenVersionsAPage: Story = {
  name: "Ten versions a page",
  beforeEach: withVersions(1n, 12),
  play: async ({ canvasElement }) => {
    const card = await historyCard(canvasElement);
    const first = versionOrder(card);
    await expect(first).toHaveLength(10);
    await expect(first[0]).toBe("1012");
    await expect(within(card).getByTestId("apps-version-1012")).toHaveAttribute("data-latest");
    const pager = within(card).getByTestId("apps-history-pager");
    await waitFor(() => expect(pager).toBeVisible(), { timeout: 5000 });

    await userEvent.click(within(pager).getByTestId("apps-history-pager-next"));
    await waitFor(() => expect(versionOrder(card)).toEqual(["1002", "1001"]), { timeout: 5000 });
    await expect(card.querySelector("[data-latest]")).toBeNull();
    await expect(within(canvasElement).getByTestId("app-detail-latest-version")).toHaveTextContent("1.11.0");
  },
};

// A version with no note says so.
export const AVersionWithNoNote: Story = {
  name: "A version with no note",
  render: () => <PageOfRootTool />,
  play: async ({ canvasElement }) => {
    const card = await historyCard(canvasElement);
    await expect(within(card).getByTestId("apps-version-31")).toHaveTextContent(tr("apps.history.noNote"));
  },
};

// DELETING THE NEWEST: the confirm says the file goes with it and that 1.1.0 becomes the newest; confirmed, the list is
// 1.1.0 · 1.0.0 with 1.1.0 marked Terbaru, and the newest-version card follows.
export const DeletingTheNewestMakesTheOneBeforeItTheNewest: Story = {
  name: "Hapus the newest — the one before it is the newest",
  play: async ({ canvasElement }) => {
    const card = await historyCard(canvasElement);
    const { confirm, box } = await deleteVersion(card, "13");
    await expect(box).toHaveTextContent(tr("apps.history.deleteTitle", { version: "1.2.0" }));
    await expect(box).toHaveTextContent(tr("apps.history.deleteMessage", { version: "1.2.0", name: extension.name }));
    await expect(box).toHaveTextContent(tr("apps.history.deleteLatest", { previous: "1.1.0" }));
    await userEvent.click(confirm);

    await waitFor(() => expect(versionOrder(card)).toEqual(["12", "11"]), { timeout: 5000 });
    await waitFor(() => expect(within(card).getByTestId("apps-version-12")).toHaveAttribute("data-latest"));
    await waitFor(() => expect(within(canvasElement).getByTestId("app-detail-latest-version")).toHaveTextContent("1.1.0"));
    await expect(appScenario.apps[0]!.versions.map((v) => v.id)).toEqual([12n, 11n]);
  },
};

// DELETING AN OLDER VERSION says nothing about the newest, which stays.
export const DeletingAnOlderVersion: Story = {
  name: "Hapus an older version",
  play: async ({ canvasElement }) => {
    const card = await historyCard(canvasElement);
    const { confirm, box } = await deleteVersion(card, "11");
    await expect(box).not.toHaveTextContent(tr("apps.history.deleteLatest", { previous: "1.1.0" }));
    await userEvent.click(confirm);
    await waitFor(() => expect(versionOrder(card)).toEqual(["13", "12"]), { timeout: 5000 });
  },
};

// DELETING THE ONLY VERSION: the confirm says the teams no longer see the app; after it the history is empty and the
// newest-version card says *Belum ada versi* — Root still sees the app's page.
export const DeletingTheOnlyVersion: Story = {
  name: "Hapus the only version — the teams no longer see it",
  render: () => <PageOfPrinter />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = await historyCard(canvasElement);
    const { confirm, box } = await deleteVersion(card, "21");
    await expect(box).toHaveTextContent(tr("apps.history.deleteOnly"));
    await userEvent.click(confirm);

    const empty = await within(card).findByTestId("apps-history-empty", {}, { timeout: 5000 });
    await expect(empty).toHaveTextContent(tr("apps.history.emptyTitle"));
    await waitFor(() => expect(canvas.queryByTestId("app-detail-download")).toBeNull(), { timeout: 5000 });
    await expect(canvas.getByTestId("app-detail-no-version")).toHaveTextContent(tr("apps.noVersion"));
  },
};

// A PHONE: the history is the page's last card, as wide as the page; each line's Unduh and Hapus stack at its right.
export const PhoneHistoryIsThePagesLastCard: Story = {
  name: "Phone · Riwayat — the page's last card",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const card = await historyCard(canvasElement);
    await expect(versionOrder(card)).toEqual(["13", "12", "11"]);
    const latest = within(canvasElement).getByTestId("app-detail-latest").getBoundingClientRect();
    await expect(Math.abs(card.getBoundingClientRect().width - latest.width)).toBeLessThan(2);
    await expect(card.getBoundingClientRect().top).toBeGreaterThan(latest.bottom);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

// PAST THE 6-MONTH LINE a date drops its clock for its year (a-table-date-is-short-and-every-time-is-wib, 🔄
// 2026-12-12), and the line gives the full moment back on hover (#403). Today held at 10:00 WIB on 2 Jan 2027: 1.2.0
// went up last week, inside the line; 1.0.0 in June, past it.
const OLD = BigInt(Date.parse("2026-06-14T02:10:00Z") / 1000); // 14 Jun 2026 09:10 WIB
const RECENT = BigInt(Date.parse("2026-12-30T03:00:00Z") / 1000); // 30 Dec 2026 10:00 WIB

export const AnOldVersionGivesItsClockOnHover: Story = {
  name: "A date past 6 months — its year, the clock on hover",
  beforeEach: () => {
    withApp(1n, (app) => {
      app.versions.find((v) => v.id === 13n)!.uploadedAtUnix = RECENT;
      app.versions.find((v) => v.id === 11n)!.uploadedAtUnix = OLD;
    })();

    return moveTheClock("2027-01-02T03:00:00Z");
  },
  play: async ({ canvasElement }) => {
    const card = await historyCard(canvasElement);

    const old = within(card).getByTestId("apps-version-meta-11");
    await expect(old).toHaveTextContent(/^14 Jun 2026 · /);
    await expect(old).toHaveAttribute("title", formatUnixDateTime(OLD));
    await expect(formatUnixDateTime(OLD)).toMatch(/09:10/);

    const recent = within(card).getByTestId("apps-version-meta-13");
    await expect(recent).toHaveTextContent(/^30 Dec 10:00 · /);
    await expect(recent).not.toHaveAttribute("title");
  },
};
