import type { RouteObject } from "react-router-dom";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { asPlatformOnly, asRole, sessionScenario } from "../../../../.storybook/sessionScenario";
import { openRowMenu, openRowSheet, pickRowMenuItem } from "../../../components/chrome/rowMenuStory";
import { toaster } from "../../../components/feedback/Toaster";
import i18n from "../../../i18n/config";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { Sidebar } from "../../../layouts/desktop/Sidebar";
import { MenuSheet } from "../../../layouts/mobile/MenuSheet";
import { AppsPage } from "..";
import { userEvent } from "../../../lib/userEventStory";
import { AppPage } from "../detail";

// STORY-ONLY — the Apps pages' kit: the REAL list on `/apps` and the REAL app page on `/apps/<id>` against the stub
// (.storybook/appStub.ts — app_service as the server answers, its table and recorders in appScenario.ts), the callers,
// the live menus, and the helpers the plays share. Imported by `*.stories.tsx` only.

const ROOT_TEAM = 1n;
/** Toko Melati — a selling team of the fixtures. */
export const SELLING_TEAM = 12n;
/** Gudang Pusat — a warehouse of the fixtures. */
export const WAREHOUSE_TEAM = 11n;

/** Root, in the root team — Root's page. */
export const asRootTeamRoot = () => {
  asPlatformOnly(Role.ROOT, [])();
  asTeam(ROOT_TEAM)();
};
/** The root team's Administrator — sees what is ticked Root, manages nothing. */
export const asRootTeamAdministrator = () => {
  asPlatformOnly(Role.ADMINISTRATOR, [])();
  asTeam(ROOT_TEAM)();
};
/** A member of every fixture team holding `role` — undoing the meta's root-team-only Root. */
const inEveryTeamAs = (role: Role) => {
  asRole(role)();
  sessionScenario.memberOf = null;
};

/** Root acting inside a selling team — that team's page, as the server answers it. */
export const asRootInSellingTeam = () => {
  inEveryTeamAs(Role.ROOT);
  asTeam(SELLING_TEAM)();
};
/** A selling team's CS. */
export const asSellingMember = () => {
  inEveryTeamAs(Role.SELLING_CS);
  asTeam(SELLING_TEAM)();
};
/** A warehouse's staff. */
export const asWarehouseMember = () => {
  inEveryTeamAs(Role.WAREHOUSE_STAFF);
  asTeam(WAREHOUSE_TEAM)();
};

/** The two routes, as router.tsx has them — the list's links and Detail land on the real page, its back link on the list. */
const appRoutes: RouteObject[] = [
  { path: "/apps", element: <AppsPage /> },
  { path: "/apps/:appId", element: <AppPage /> },
];

/** The real page at `/apps` — built once, at module scope (pageStory.tsx's reason). */
export const AppsAtItsRoute = routedPage(appRoutes, "/apps");

/** Each seed app's page (and an id nobody has — not found), built once at module scope. */
export const PageOfExtension = routedPage(appRoutes, "/apps/1");
export const PageOfPrinter = routedPage(appRoutes, "/apps/2");
export const PageOfRootTool = routedPage(appRoutes, "/apps/3");
export const PageOfDraft = routedPage(appRoutes, "/apps/4");
export const PageOfMissing = routedPage(appRoutes, "/apps/99");

export const PHONE = { viewport: { value: "phone390" } } as const;
/** A 1366 × 768 laptop — shorter than the Tambah / Ubah dialog (the-app-dialog-scrolls-inside-its-box). */
export const LAPTOP = { viewport: { value: "laptop1366" } } as const;

/** Everything in a page story file's meta but its title and tags — Root's page by default; a story says its caller. */
export const APPS_META = {
  parameters: {
    signedIn: true,
    dataRouter: true,
    viewport: {
      options: {
        phone390: { name: "Phone 390", styles: { width: "390px", height: "844px" }, type: "mobile" },
        laptop1366: { name: "Laptop 1366", styles: { width: "1366px", height: "768px" }, type: "desktop" },
      },
    },
  },
  beforeEach: () => {
    toaster.remove();
    asRootTeamRoot();
    // Unduh opens the link it was handed — a new tab, which a story must not open.
    const open = spyOn(window, "open").mockReturnValue(null);
    return () => open.mockRestore();
  },
  render: () => <AppsAtItsRoute />,
};

/** The page has answered: its first row, or its empty hint. */
export async function pageLoaded(canvasElement: HTMLElement) {
  await waitFor(
    () => expect(canvasElement.querySelector("[data-testid^='apps-row-'], [data-testid='apps-empty']")).not.toBeNull(),
    { timeout: 5000 },
  );
}

/** The app's page has answered — the app, not found, or the error; never its loading skeleton. */
export async function detailLoaded(canvasElement: HTMLElement) {
  await waitFor(
    () => expect(canvasElement.querySelector("[data-testid='app-detail-page']:not([data-state='loading'])")).not.toBeNull(),
    { timeout: 5000 },
  );
}

/** The link Unduh opened — the stub names it after the file it downloads as. */
export const openedLink = (fileName: string) => `https://example.invalid/apps/${encodeURIComponent(fileName)}`;

/**
 * A row's ⋯ — on a desktop the dropdown under it (after pinning that a right-click on the row opens nothing of ours,
 * rowMenuStory's rule), on a phone the bottom sheet. Waited for, then returned.
 */
export async function openAppMenu(appId: string, phone = false): Promise<HTMLElement> {
  const row = await screen.findByTestId(`apps-row-${appId}`, {}, { timeout: 5000 });
  if (phone) return openRowSheet(within(row).getByTestId(`apps-actions-${appId}`), `apps-row-menu-${appId}`);

  return (await openRowMenu(row, `apps-row-menu-${appId}`)).menu;
}

/** Opens a row's ⋯ and picks one of its items — `upload`, `detail`, `edit` or `delete`. */
export async function rowAction(appId: string, item: "upload" | "detail" | "edit" | "delete", phone = false) {
  const menu = await openAppMenu(appId, phone);
  await pickRowMenuItem(menu, `apps-menu-${item}-${appId}`);
}

/** The popup is a bottom sheet: the screen's whole width, standing on its foot. */
export async function isBottomSheet(el: HTMLElement) {
  await waitFor(
    () => {
      const r = el.getBoundingClientRect();
      expect(Math.abs(r.bottom - window.innerHeight)).toBeLessThan(2);
      expect(r.width).toBeGreaterThanOrEqual(window.innerWidth - 1);
    },
    { timeout: 5000 },
  );
}

/**
 * The popup is a centred dialog: as much room at its left as at its right, clear of the screen's top AND its foot. Tambah
 * / Ubah with the icon and the guide (≈ 960px) is taller than a 900px screen, so it scrolls inside its own box
 * (the-app-dialog-scrolls-inside-its-box) — never again starting at the top edge and scrolling with the page.
 */
export async function isCentred(el: HTMLElement) {
  await waitFor(
    () => {
      const r = el.getBoundingClientRect();
      expect(Math.abs(r.left - (window.innerWidth - r.right))).toBeLessThan(2);
      expect(r.left).toBeGreaterThan(20);
      expect(r.top).toBeGreaterThan(20);
      expect(r.bottom).toBeLessThan(window.innerHeight - 20);
    },
    { timeout: 5000 },
  );
}

/** The history's versions, top to bottom — their ids. */
export const versionOrder = (dialog: HTMLElement) =>
  [...dialog.querySelectorAll("[data-testid^='apps-version-']")]
    .map((el) => el.getAttribute("data-testid")!)
    .filter((id) => /^apps-version-\d+$/.test(id))
    .map((id) => id.replace("apps-version-", ""));

/** A popup (dialog or sheet) by its test id, once it shows. */
export async function popup(testId: string): Promise<HTMLElement> {
  const el = await screen.findByTestId(testId, {}, { timeout: 4000 });
  await waitFor(() => expect(el).toBeVisible(), { timeout: 5000 });

  return el;
}

/** The history's rows have come — the list, not its skeleton (the page's Riwayat Versi card). */
export async function historyLoaded(card: HTMLElement) {
  await waitFor(() => expect(within(card).getByTestId("apps-history-list")).toBeVisible(), { timeout: 5000 });
}

/** Clears a field and types into it, slowly enough for a controlled input. */
export async function typeInto(el: HTMLElement, value: string) {
  await userEvent.clear(el);
  await userEvent.type(el, value, { delay: 20 });
}

/** A made-up file of `bytes`, rounded to whole bytes (claimed — the content stays small, the browser reads the size we give). */
export function fakeFile(name: string, bytes: number): File {
  const file = new File(["story"], name, { type: "application/zip" });
  Object.defineProperty(file, "size", { value: Math.round(bytes) });

  return file;
}

/** A made-up picture File of `bytes` (claimed) — a real PNG drawn on a canvas, so its preview shows. */
export async function pictureFile(name: string, type: string, bytes?: number): Promise<File> {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#0ea5e9";
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = "#ffffff";
  g.fillRect(16, 16, 32, 32);
  const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), "image/png"));
  const file = new File([blob], name, { type });
  if (bytes !== undefined) Object.defineProperty(file, "size", { value: Math.round(bytes) });

  return file;
}

export const tr = (key: string, options?: Record<string, unknown>) => i18n.t(key, options);

// ── the live menus ──────────────────────────────────────────────────────────────────────────────────

/** The desktop sidebar — a splat route, so every link it draws lands somewhere (Sidebar.stories' reason). */
const sidebarRoute: RouteObject = { path: "*", element: <Sidebar /> };
/** Standing on `/apps` — Aplikasi lit. */
export const SidebarOnApps = routedPage([sidebarRoute], "/apps");
/** Standing on Home — Aplikasi drawn, not lit. */
export const SidebarOnHome = routedPage([sidebarRoute], "/");

/** The phone's More sheet, standing on `/apps`. */
export const SheetOnApps = routedPage([{ path: "*", element: <MenuSheet open onClose={() => {}} /> }], "/apps");
