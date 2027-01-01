import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { SupplierListScope } from "../../../gen/warehouse/supplier/v1/supplier_pb";
import { DesktopLayout } from "../../../layouts/desktop/DesktopLayout";
import { userEvent } from "../../../lib/userEventStory";
import {
  ADMIN_SUPPLIERS_META,
  KANCING,
  KENANGA,
  MAKMUR,
  SINAR,
  SUMBER,
  asAdminTeamAdmin,
  asAdminTeamOwner,
  asMelatisOwner,
  asRootOnTheRootTeam,
  desktopAt,
  lastListRequest,
  lineAfterInventory,
  listed,
  rowIds,
} from "./kit";
import { ADMIN_TEAM } from "../../../../.storybook/sessionScenario";

// THE ADMIN TEAM'S *PEMASOK* — the list (#568's accepted pictures 01–03, 23; the-admin-team-manages-every-teams-suppliers,
// docs/acceptances/supplier/admin_manage.md givens 1 and 5): ONE list of every selling team's suppliers, in the app's
// real desktop shell, for each role that gets it — the admin team's Owner and Admin, the root team's Root. The sidebar's
// *Pemasok* line sits right after Inventaris, lit. The search and the team filter narrow ON THE SERVER — the request is
// pinned, not just the rows.

const List = desktopAt("/admin-suppliers");
const KenangaOnly = desktopAt("/admin-suppliers?team=13");

const meta = {
  title: "Pages/Admin Team/Supplier/List",
  component: DesktopLayout,
  ...ADMIN_SUPPLIERS_META,
  render: () => <List />,
} satisfies Meta<typeof DesktopLayout>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The admin team's Owner: every selling team's suppliers, the team in the Tim column, a ⋯ on every row, Tambah. */
export const TheAdminTeamOwnersList: Story = {
  name: "Owner — every team's suppliers",
  beforeEach: asAdminTeamOwner,
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, [SUMBER.id, MAKMUR.id, KANCING.id]);

    await lineAfterInventory(canvas.getByTestId("nav-section-nav.sectionOperations"), true);
    await expect(canvas.getByRole("columnheader", { name: "Team" })).toBeVisible();
    await expect(canvas.getByTestId(`admin-supplier-row-${SUMBER.id}-team`)).toHaveTextContent("Toko Melati");
    await expect(canvas.getByTestId(`admin-supplier-row-${MAKMUR.id}-team`)).toHaveTextContent("Toko Kenanga");
    await expect(canvas.getByTestId(`admin-supplier-row-${KANCING.id}-team`)).toHaveTextContent("Toko Anggrek");
    await expect(canvas.getByTestId(`admin-supplier-actions-${SUMBER.id}`)).toBeInTheDocument();
    await expect(canvas.getByTestId("admin-supplier-add")).toBeVisible();
    // The read: SupplierList EVERY_TEAM, sent with the CURRENT team — the admin team's own — and no status (live).
    const req = lastListRequest()!;
    await expect(req.teamId).toBe(ADMIN_TEAM.id);
    await expect(req.filter?.scope).toBe(SupplierListScope.EVERY_TEAM);
    await expect(req.filter?.ownerTeamId).toBe(0n);
    await expect(req.filter?.status).toBeUndefined();
  },
};

/** The admin team's Admin, the team filter on Toko Kenanga (in the URL) — narrowed on the server, its suppliers only. */
export const TheAdminTeamAdminPicksATeam: Story = {
  name: "Admin — the team filter",
  beforeEach: asAdminTeamAdmin,
  render: () => <KenangaOnly />,
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, [MAKMUR.id], [SUMBER.id, KANCING.id]);

    await lineAfterInventory(canvas.getByTestId("nav-section-nav.sectionOperations"), true);
    for (const id of rowIds(canvas.getByTestId("admin-suppliers-table"))) {
      await expect(canvas.getByTestId(`admin-supplier-row-${id}-team`)).toHaveTextContent(KENANGA.teamName);
    }
    await expect(lastListRequest()!.filter?.ownerTeamId).toBe(KENANGA.teamId);
  },
};

/** Picking a team in the filter asks the server again with `owner_team_id`; Hapus filter brings every team back. */
export const TheTeamFilterNarrowsOnTheServer: Story = {
  name: "Team filter — picked",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, [SUMBER.id, MAKMUR.id]);

    const filter = canvas.getByTestId("admin-suppliers-team-filter");
    await userEvent.click(within(filter).getByRole("combobox"));
    const option = await waitFor(() => {
      const found = document.querySelector<HTMLElement>('[data-testid="team-select-option-SL-02"]');
      expect(found).not.toBeNull();
      return found!;
    }, { timeout: 5000 });
    // Selling teams only (only-a-selling-team-has-suppliers): no warehouse, no admin or root team offered.
    await expect(document.querySelector('[data-testid="team-select-option-WH-01"]')).toBeNull();
    await userEvent.click(option);

    await listed(canvasElement, [MAKMUR.id], [SUMBER.id]);
    await waitFor(() => expect(lastListRequest()!.filter?.ownerTeamId).toBe(KENANGA.teamId));
  },
};

/** The search is the server's `q` — the supplier's name, address, contact and live stores; never the team's name. */
export const TheSearchNarrowsOnTheServer: Story = {
  name: "Search",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, [SUMBER.id, SINAR.id]);

    await userEvent.click(canvas.getByTestId("admin-suppliers-search"));
    await userEvent.paste("makmur");
    await listed(canvasElement, [SUMBER.id, MAKMUR.id], [SINAR.id]);
    await waitFor(() => expect(lastListRequest()!.filter?.q).toBe("makmur"));
    await expect(canvas.getByTestId("admin-suppliers-filter")).toBeVisible();
  },
};

/** The root team's Root — the same page, the line right after Inventaris in Root's longer menu (picture 03). */
export const RootsList: Story = {
  name: "Root — the same list",
  beforeEach: asRootOnTheRootTeam,
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, [SUMBER.id, MAKMUR.id, KANCING.id]);
    const operations = canvas.getByTestId("nav-section-nav.sectionOperations");

    await lineAfterInventory(operations, true);
    const hrefs = [...operations.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    await expect(hrefs).toEqual(["/teams", "/categories", "/shipping", "/products", "/inventory", "/admin-suppliers"]);
    await expect(canvas.getByTestId("admin-supplier-add")).toBeVisible();
    await expect(lastListRequest()!.teamId).toBe(1n);
  },
};

/** A reader the page offers no write — a selling team's Owner typing the address: the list, no ⋯, no Tambah, no line. */
export const AReaderGetsNoWrite: Story = {
  name: "Not a manager — no write",
  beforeEach: asMelatisOwner,
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, [SUMBER.id, MAKMUR.id]);

    await expect(canvas.queryByTestId(`admin-supplier-actions-${SUMBER.id}`)).toBeNull();
    await expect(canvas.queryByTestId("admin-supplier-add")).toBeNull();
    await expect(canvas.queryByRole("columnheader", { name: "Actions" })).toBeNull();
    await expect(canvas.getByTestId("admin-suppliers-open-archive")).toBeVisible();
    await expect(canvasElement.querySelector('a[href="/admin-suppliers"]')).toBeNull();
  },
};

/** A row opens the supplier's page, with the team that keeps it in the address. */
export const ARowOpensItsPage: Story = {
  name: "A row opens its page",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, [SUMBER.id]);
    await userEvent.click(within(canvas.getByTestId(`admin-supplier-row-${SUMBER.id}`)).getByText(SUMBER.name));

    const page = await canvas.findByTestId("admin-supplier-page", {}, { timeout: 8000 });
    await waitFor(() => expect(within(page).getByTestId("admin-supplier-page-name")).toHaveTextContent(SUMBER.name), {
      timeout: 8000,
    });
    await expect(within(page).getByTestId("admin-supplier-page-team")).toHaveTextContent("Toko Melati");
    // The sidebar keeps Pemasok lit on the supplier's page.
    await lineAfterInventory(canvas.getByTestId("nav-section-nav.sectionOperations"), true);
  },
};
