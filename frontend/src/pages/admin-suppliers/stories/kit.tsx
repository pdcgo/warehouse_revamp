import type { RouteObject } from "react-router-dom";
import { Text } from "@chakra-ui/react";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { ADMIN_TEAM, asAdminTeam, asPlatformOnly, asRole, resetSessionScenario } from "../../../../.storybook/sessionScenario";
import { supplierFixture } from "../../../../.storybook/supplierFixtures";
import { supplierClient } from "../../../api/clients";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { DesktopLayout } from "../../../layouts/desktop/DesktopLayout";
import { MobileLayout } from "../../../layouts/mobile/MobileLayout";
import { AdminSupplierPage } from "../AdminSupplierPage";
import { AdminSuppliersPage } from "../index";

// WHAT THE ADMIN TEAM'S *PEMASOK* STORIES SHARE (#570, built live on #568's accepted pictures) — who stands in front of
// the screen, and the app's REAL shells (DesktopLayout, MobileLayout) around the LIVE pages, over the Storybook stub
// (.storybook/supplierStub.ts — every selling team's suppliers: 12 Toko Melati, 13 Toko Kenanga, 15 Toko Anggrek).

export const MELATI = { teamId: 12n, teamName: "Toko Melati" };
export const KENANGA = { teamId: 13n, teamName: "Toko Kenanga" };
export const ANGGREK = { teamId: 15n, teamName: "Toko Anggrek" };

/** PT Sumber Makmur — Toko Melati's, with three live stores. */
export const SUMBER = supplierFixture("PT Sumber Makmur");
/** UD Makmur Jaya — Toko Kenanga's. */
export const MAKMUR = supplierFixture("UD Makmur Jaya");
/** CV Kancing Mas — Toko Anggrek's. */
export const KANCING = supplierFixture("CV Kancing Mas");
/** Toko Grosir Sinar — Toko Melati's, no store at all. */
export const SINAR = supplierFixture("Toko Grosir Sinar");

/** A supplier's page address, as a row links it — with the team that keeps it. */
export const pageOf = (s: { id: bigint; teamId: bigint }) => `/admin-suppliers/${s.id}?team=${s.teamId}`;

// ── Who stands in front of it ────────────────────────────────────────────────────────────────────────────────────

/** A `beforeEach`: the admin team's Owner, on the admin team. */
export function asAdminTeamOwner() {
  asAdminTeam(Role.ADMIN_OWNER)();
  asTeam(ADMIN_TEAM.id)();
}

/** A `beforeEach`: the admin team's Admin, on the admin team. */
export function asAdminTeamAdmin() {
  asAdminTeam(Role.ADMIN_ADMINISTRATOR)();
  asTeam(ADMIN_TEAM.id)();
}

/** A `beforeEach`: Root, on the root team (team 1) alone. */
export function asRootOnTheRootTeam() {
  asPlatformOnly(Role.ROOT)();
  asTeam(1n)();
}

/** A `beforeEach`: Toko Melati's Owner on Toko Melati — a reader the page offers no write (a typed address). */
export function asMelatisOwner() {
  resetSessionScenario();
  asTeam(MELATI.teamId)();
  asRole(Role.SELLING_OWNER)();
}

// ── The routes ─────────────────────────────────────────────────────────────────────────────────────────────────────

function shell(layout: "desktop" | "mobile"): RouteObject {
  return {
    path: "/",
    element: layout === "desktop" ? <DesktopLayout /> : <MobileLayout />,
    children: [
      { index: true, element: <Text data-testid="at-home">at-home</Text> },
      { path: "admin-suppliers", element: <AdminSuppliersPage /> },
      { path: "admin-suppliers/archived", element: <AdminSuppliersPage key="archived" archived /> },
      { path: "admin-suppliers/:supplierId", element: <AdminSupplierPage /> },
      { path: "*", element: <Text data-testid="at-elsewhere">at-elsewhere</Text> },
    ],
  };
}

/** The page in the desktop shell, opened at `path`. Build ONCE, at module scope (pageStory's `routedPage`). */
export const desktopAt = (path: string) => routedPage([shell("desktop")], path);
/** The page in the phone's shell. */
export const phoneAt = (path: string) => routedPage([shell("mobile")], path);

/** A phone's 390 × 844 — the stories set `globals: PHONE.globals`. */
export const PHONE = { globals: { viewport: { value: "phone390" } } } as const;

/** Everything in a file's meta but its title and render — the admin team's Owner, the list's read spied from the start. */
export const ADMIN_SUPPLIERS_META = {
  parameters: {
    signedIn: true,
    dataRouter: true,
    layout: "fullscreen",
    viewport: { options: { phone390: { name: "Phone 390", styles: { width: "390px", height: "844px" }, type: "mobile" } } },
  },
  beforeEach: () => {
    asAdminTeamOwner();
    spyOnReads();
  },
};

// ── The requests ───────────────────────────────────────────────────────────────────────────────────────────────────
//
// Spied BEFORE the page renders (the meta's beforeEach), so the first read is caught too — a spy set in `play` sees only
// what comes after the page's first paint.

const spyList = () => spyOn(supplierClient, "supplierList");
const spyDetail = () => spyOn(supplierClient, "supplierDetail");
let listSpy: ReturnType<typeof spyList> | undefined;
let detailSpy: ReturnType<typeof spyDetail> | undefined;

/** Spies on the supplier reads the pages send — SupplierList and SupplierDetail. */
export function spyOnReads() {
  listSpy = spyList();
  detailSpy = spyDetail();
}

/** Every SupplierList request so far, oldest first. */
export const listRequests = () => (listSpy?.mock.calls ?? []).map(([req]) => req);
/** The newest SupplierList request. */
export const lastListRequest = () => listRequests().at(-1);
/** Every SupplierDetail request so far. */
export const detailRequests = () => (detailSpy?.mock.calls ?? []).map(([req]) => req);

/** The ids of the rows on screen, in order. */
export function rowIds(scope: HTMLElement): bigint[] {
  return [...scope.querySelectorAll("[data-testid]")]
    .map((el) => el.getAttribute("data-testid")!)
    .filter((id) => /^admin-supplier-row-\d+$/.test(id))
    .map((id) => BigInt(id.replace("admin-supplier-row-", "")));
}

/** The list on screen, once `present` are drawn and `absent` are not. */
export async function listed(canvasElement: HTMLElement, present: bigint[], absent: bigint[] = []) {
  const canvas = within(canvasElement);
  const table = await canvas.findByTestId("admin-suppliers-table", {}, { timeout: 8000 });
  await waitFor(
    () => {
      const ids = rowIds(table);
      for (const id of present) expect(ids).toContain(id);
      for (const id of absent) expect(ids).not.toContain(id);
    },
    { timeout: 5000 },
  );
  return canvas;
}

/** The *Pemasok* line in a menu (the sidebar's Operasional, or the More sheet): right after Inventaris, lit or not. */
export async function lineAfterInventory(scope: HTMLElement, lit: boolean) {
  const line = await waitFor(() => {
    const found = scope.querySelector<HTMLAnchorElement>('a[href="/admin-suppliers"]');
    expect(found).not.toBeNull();
    return found!;
  });
  const hrefs = [...(line.parentElement?.querySelectorAll("a") ?? [])].map((a) => a.getAttribute("href"));
  await expect(hrefs.indexOf("/admin-suppliers")).toBe(hrefs.indexOf("/inventory") + 1);
  if (lit) {
    await expect(line).toHaveAttribute("aria-current", "page");
  } else {
    await expect(line).not.toHaveAttribute("aria-current", "page");
  }
  return line;
}
