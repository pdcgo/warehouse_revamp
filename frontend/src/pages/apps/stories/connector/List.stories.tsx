import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { appClient } from "../../../../api/clients";

import { userEvent } from "../../../../lib/userEventStory";
import { APPS_META, PHONE, asRootTeamRoot, openAppMenu, tr } from "../kit";
import { ConnectorList, MCP_ID, MCP_NAME, asSellingOwner, asWarehouseOwner, withMcpInStub } from "./kit";

// APLIKASI WITH THE BUILT-IN AGEN AI (MCP) (the-mcp-is-a-built-in-app, drawn as the-mcp-app-prototype-is-accepted; the
// live page against the stubs, the connector a stub row of kind CONNECTOR, key `mcp`): the connector FIRST, the uploaded apps after it in their own order (*its place in the
// list*); the Bot glyph on its tile, *Bawaan* where a version would be, no Unduh. A member's row has Detail; Root's ⋯
// holds Detail · Ubah — no Unggah Versi, no Hapus (*what Root may change*). Shown to all three team types.

const meta = {
  title: "Pages/Every Team/Apps/Agen AI (MCP)/List",
  ...APPS_META,
  beforeEach: [APPS_META.beforeEach, withMcpInStub],
  render: () => <ConnectorList />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const MCP = MCP_ID.toString();

const rowIds = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll("[data-testid^='apps-row-']")]
    .map((row) => row.getAttribute("data-testid")!)
    .filter((id) => /^apps-row-\d+$/.test(id));

/** The list has answered — the uploaded apps are in, under the connector. */
async function listed(canvasElement: HTMLElement, after: string) {
  await within(canvasElement).findByTestId(`apps-row-${after}`, {}, { timeout: 5000 });
}

/** The connector's row as a member and Root both see it: first, its glyph, its name and text, *Bawaan*, no Unduh. */
async function connectorRow(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await expect(rowIds(canvasElement)[0]).toBe(`apps-row-${MCP}`);
  await expect(canvas.getByTestId(`apps-icon-${MCP}`)).toHaveAttribute("data-kind", "glyph");
  await expect(canvas.getByTestId(`apps-name-${MCP}`)).toHaveTextContent(MCP_NAME);
  await expect(canvas.getByTestId(`apps-name-link-${MCP}`)).toHaveAttribute("href", `/apps/${MCP}`);
  await expect(canvas.getByTestId(`apps-built-in-${MCP}`)).toHaveTextContent(tr("apps.connector.builtIn"));
  await expect(canvas.queryByTestId(`apps-download-${MCP}`)).toBeNull();
}

// ROOT: the connector first and once (Root's list from the server holds it too), its ticks Root · Selling · Warehouse;
// its ⋯ holds Detail and Ubah alone — the uploaded apps keep all four. Ends with the connector's ⋯ open.
export const Root: Story = {
  name: "Root — first, ⋯ Detail · Ubah",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await listed(canvasElement, "1");
    await connectorRow(canvasElement);
    await expect(rowIds(canvasElement).filter((id) => id === `apps-row-${MCP}`)).toHaveLength(1);
    for (const type of ["root", "selling", "warehouse"]) {
      await expect(canvas.getByTestId(`apps-show-${MCP}-${type}`)).toBeInTheDocument();
    }

    // The extension's ⋯ keeps its four; the connector's has two.
    const other = await openAppMenu("1");
    await expect(within(other).getByTestId("apps-menu-upload-1")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("apps-row-menu-1")).toBeNull(), { timeout: 5000 });

    const menu = await openAppMenu(MCP);
    await expect(within(menu).getByTestId(`apps-menu-detail-${MCP}`)).toHaveTextContent(tr("apps.detail.open"));
    await expect(within(menu).getByTestId(`apps-menu-edit-${MCP}`)).toHaveTextContent(tr("apps.menu.edit"));
    await expect(within(menu).queryByTestId(`apps-menu-upload-${MCP}`)).toBeNull();
    await expect(within(menu).queryByTestId(`apps-menu-delete-${MCP}`)).toBeNull();
  },
};

// A SELLING TEAM (its owner): the connector first — although it has no version, it is shown to Selling — then the
// extension with its Unduh; the connector's row has Detail and no Unduh.
export const SellingTeam: Story = {
  name: "Selling team — first, Detail, no Unduh",
  beforeEach: asSellingOwner,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await listed(canvasElement, "1");
    await connectorRow(canvasElement);
    await expect(rowIds(canvasElement)).toEqual([`apps-row-${MCP}`, "apps-row-1"]);
    await expect(canvas.getByTestId(`apps-detail-${MCP}`)).toHaveAttribute("href", `/apps/${MCP}`);
    await expect(canvas.getByTestId("apps-download-1")).toBeInTheDocument();
    await expect(canvas.queryByTestId(`apps-actions-${MCP}`)).toBeNull();
  },
};

// A WAREHOUSE (its owner): the same — the connector, then the extension and Label Printer Helper, newest version first.
export const WarehouseTeam: Story = {
  name: "Warehouse team — first",
  beforeEach: asWarehouseOwner,
  play: async ({ canvasElement }) => {
    await listed(canvasElement, "2");
    await connectorRow(canvasElement);
    await expect(rowIds(canvasElement)).toEqual([`apps-row-${MCP}`, "apps-row-1", "apps-row-2"]);
  },
};

// THE NAME OPENS ITS PAGE — the connector's own (Hubungkan Agen in Versi Terbaru's place). The list already said it is a
// connector, so its page asks for NO history (a connector has none): AppVersionList is never called.
export const NameOpensItsPage: Story = {
  name: "Its name opens its page — no history asked",
  beforeEach: asSellingOwner,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await listed(canvasElement, "1");
    const history = spyOn(appClient, "appVersionList");
    await userEvent.click(canvas.getByTestId(`apps-name-link-${MCP}`));
    await expect(await canvas.findByTestId("app-detail-connect", {}, { timeout: 5000 })).toBeInTheDocument();
    await expect(canvas.getByTestId("app-detail-name")).toHaveTextContent(MCP_NAME);
    await waitFor(() => expect(canvas.getByTestId("app-detail-usage")).toBeInTheDocument(), { timeout: 5000 });
    await expect(history).not.toHaveBeenCalled();
    history.mockRestore();
  },
};

// A PHONE · ROOT: one block per app, the connector's first — *Bawaan* on its line, its ⋯ at its top right.
export const PhoneRoot: Story = {
  name: "Phone · Root",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    await listed(canvasElement, "1");
    await connectorRow(canvasElement);
    await expect(within(canvasElement).getByTestId(`apps-actions-${MCP}`)).toBeVisible();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

// A PHONE · ROOT, THE CONNECTOR'S ⋯: the bottom sheet — Detail and Ubah alone. Ends open.
export const PhoneRootSheet: Story = {
  name: "Phone · Root — the connector's sheet",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    await listed(canvasElement, "1");
    const sheet = await openAppMenu(MCP, true);
    await expect(within(sheet).getByTestId(`apps-menu-detail-${MCP}`)).toBeVisible();
    await expect(within(sheet).getByTestId(`apps-menu-edit-${MCP}`)).toBeVisible();
    await expect(within(sheet).queryByTestId(`apps-menu-upload-${MCP}`)).toBeNull();
    await expect(within(sheet).queryByTestId(`apps-menu-delete-${MCP}`)).toBeNull();
  },
};

// A PHONE · A SELLING TEAM: the connector's block with Detail, the extension's with Unduh and Detail.
export const PhoneSellingTeam: Story = {
  name: "Phone · Selling team",
  globals: PHONE,
  beforeEach: asSellingOwner,
  play: async ({ canvasElement }) => {
    await listed(canvasElement, "1");
    await connectorRow(canvasElement);
    await expect(within(canvasElement).getByTestId(`apps-detail-${MCP}`)).toBeVisible();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

// ROOT'S UBAH FROM THE LIST: the same Ubah Aplikasi as any app — its icon picker shows the Bot glyph where the letter would
// be, and says so; the name, description, ticks and the guide (read through AppGet) are the connector's. Ends open.
export const RootEdit: Story = {
  name: "Root — Ubah from the list",
  beforeEach: asRootTeamRoot,
  play: async ({ canvasElement }) => {
    await listed(canvasElement, "1");
    const menu = await openAppMenu(MCP);
    await userEvent.click(within(menu).getByTestId(`apps-menu-edit-${MCP}`));
    const form = await screen.findByTestId("app-form", {}, { timeout: 5000 });
    await waitFor(() => expect(within(form).getByTestId("app-form-icon-preview")).toHaveAttribute("data-kind", "glyph"), { timeout: 5000 });
    await expect(within(form).getByTestId("app-form-icon-caption")).toHaveTextContent(tr("apps.connector.iconNone"));
    await expect(within(form).getByTestId("app-form-name")).toHaveValue(MCP_NAME);
    await waitFor(() => expect(within(form).getByTestId("app-form-save")).toBeEnabled(), { timeout: 5000 });
  },
};
