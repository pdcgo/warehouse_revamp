import type { Meta, StoryObj } from "@storybook/react-vite";
import { Code, ConnectError } from "@connectrpc/connect";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { agentConnectionExists, withNoAgentConnections } from "../../../../../.storybook/agentStub";
import { agentClient, rpcError } from "../../../../api/clients";
import { mcpUrl } from "../../../../features/agents/connect";
import { userEvent } from "../../../../lib/userEventStory";
import { APPS_META, PHONE, asRootTeamRoot, detailLoaded, tr } from "../kit";
import { appScenario } from "../../../../../.storybook/appScenario";
import { TeamType } from "../../../../gen/warehouse/team/v1/team_pb";
import {
  ConnectorByKeyPage,
  ConnectorPage,
  MCP_DESCRIPTION,
  MCP_ID,
  MCP_NAME,
  asSellingCsSwitchOff,
  asSellingCsSwitchOn,
  asSellingOwner,
  asWarehouseOwner,
  withMcpInStub,
} from "./kit";

// THE AGEN AI (MCP) APP'S PAGE (the-mcp-is-a-built-in-app, *its detail page*, drawn as the-mcp-app-prototype-is-accepted;
// the live AppPage against the stubs, top to bottom): the header as for any app (the Bot glyph on its tile, the name, the description;
// Root's *Tampil untuk* badges); in place of Unduh, **Hubungkan Agen** — the MCP URL and **Salin** — at the right on a
// desktop, first on a phone; **Agen saya**, Profile's list moved whole (the team each agent reads, *Semua tim* for Root's,
// Cabut, its empty and error states); **Cara pakai**, the migration's guide. No version, no Unduh, no history. CS and staff
// while the team's switch is off read the decision's line instead of the URL and Salin. Root's action is Ubah alone.
// `/apps/mcp` (Settings' *Cara menghubungkan*) finds it by its KEY and opens the same page.

const meta = {
  title: "Pages/Every Team/Apps/Agen AI (MCP)/Detail",
  ...APPS_META,
  beforeEach: [APPS_META.beforeEach, withMcpInStub],
  render: () => <ConnectorPage />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The page's blocks, top to bottom — by where they are drawn, not by the DOM. */
function blockOrder(canvasElement: HTMLElement) {
  return ["app-detail-name", "app-detail-connect", "app-detail-agents", "app-detail-usage"]
    .map((id) => [id, canvasElement.querySelector(`[data-testid='${id}']`)?.getBoundingClientRect().top] as const)
    .filter(([, top]) => top !== undefined)
    .sort((a, b) => a[1]! - b[1]!)
    .map(([id]) => id);
}

/** Agen saya has answered with Ani's two agents. */
async function agentsListed(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("agent-connection-701", {}, { timeout: 5000 });
  await waitFor(() => expect(canvas.getByTestId("agent-connection-context-701")).toHaveTextContent("Toko Melati"), { timeout: 5000 });
  await expect(canvas.getByTestId("agent-connection-context-702")).toHaveTextContent(tr("agents.connect.everyTeam"));
}

/** Root's Ubah, once the team is known and the header has faded in (a browser that animates rejects a click before). */
async function clickUbah(canvasElement: HTMLElement) {
  const ubah = await within(canvasElement).findByTestId("app-detail-edit", {}, { timeout: 5000 });
  await waitFor(() => expect(ubah).toBeVisible(), { timeout: 5000 });
  await userEvent.click(ubah);
}

/** Nothing of an uploaded app's: no version, no Unduh, no history. */
async function noVersionParts(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  for (const gone of ["app-detail-latest", "app-detail-download", "app-detail-history", "app-detail-no-version"]) {
    await expect(canvas.queryByTestId(gone)).toBeNull();
  }
}

// A SELLING TEAM'S OWNER: every part — the glyph, the name and text; Hubungkan Agen at the RIGHT with the URL (the API's
// base and /mcp) and Salin; Agen saya and the guide at its left; no version parts; nothing of Root's.
export const Owner: Story = {
  name: "Selling owner — every part",
  beforeEach: asSellingOwner,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await expect(canvas.getByTestId("app-detail-icon")).toHaveAttribute("data-kind", "glyph");
    await expect(canvas.getByTestId("app-detail-name")).toHaveTextContent(MCP_NAME);
    await expect(canvas.getByTestId("app-detail-description")).toHaveTextContent(MCP_DESCRIPTION);
    await expect(canvas.getByTestId("app-detail-back")).toHaveAttribute("href", "/apps");

    const connect = canvas.getByTestId("app-detail-connect");
    await waitFor(() => expect(connect).toHaveAttribute("data-state", "allowed"), { timeout: 5000 });
    await expect(canvas.getByTestId("app-detail-mcp-url")).toHaveTextContent(mcpUrl());
    await expect(canvas.getByTestId("app-detail-mcp-url").textContent).toMatch(/^https?:\/\/.+\/mcp$/);
    await expect(canvas.getByTestId("app-detail-copy")).toHaveTextContent(tr("apps.connector.copy"));

    await agentsListed(canvasElement);
    await expect(canvas.getByTestId("app-detail-agents")).toHaveTextContent(tr("apps.connector.agentsTitle"));
    // Two agents fit page 1: a section card's pager steps aside (a-section-cards-pager-steps-aside-when-it-fits).
    await expect(canvas.queryByTestId("app-detail-agents-pager")).toBeNull();
    const guide = canvas.getByTestId("app-detail-usage-body");
    await expect(guide.querySelectorAll("h4").length).toBeGreaterThanOrEqual(4);
    await expect(guide.querySelector("table")).not.toBeNull();

    await noVersionParts(canvasElement);
    for (const gone of ["app-detail-edit", "app-detail-upload", "app-detail-actions", "app-detail-show-to"]) {
      await expect(canvas.queryByTestId(gone)).toBeNull();
    }

    // A desktop: Hubungkan Agen at the right of Agen saya, the guide under Agen saya.
    const connectBox = connect.getBoundingClientRect();
    const agentsBox = canvas.getByTestId("app-detail-agents").getBoundingClientRect();
    const usageBox = canvas.getByTestId("app-detail-usage").getBoundingClientRect();
    await expect(connectBox.left).toBeGreaterThan(agentsBox.right);
    await expect(usageBox.top).toBeGreaterThan(agentsBox.bottom);
  },
};

// SALIN copies the URL whole — and says ✓ Tersalin on the button, as only a write the browser took does.
export const SalinCopies: Story = {
  name: "Salin copies the URL",
  beforeEach: asSellingOwner,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await userEvent.click(await canvas.findByTestId("app-detail-copy", {}, { timeout: 5000 }));
    await waitFor(() => expect((window as unknown as { __copiedText?: string }).__copiedText).toBe(mcpUrl()));
    await expect(canvas.getByTestId("app-detail-copy")).toHaveAttribute("data-state", "copied");
    await expect(canvas.getByTestId("app-detail-copy")).toHaveTextContent(tr("apps.connector.copied"));
  },
};

// ROOT (in the root team): the *Tampil untuk* badges Root · Selling · Warehouse, and Ubah ALONE — no Unggah Versi, no ⋯,
// no Hapus. Agen saya lists Root's own, the every-team one as *Semua tim*.
export const Root: Story = {
  name: "Root — Ubah alone",
  beforeEach: asRootTeamRoot,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    // Root's parts follow once the team is known.
    await waitFor(() => expect(canvas.getByTestId("app-detail-page")).toHaveAttribute("data-manages"), { timeout: 5000 });
    for (const type of ["root", "selling", "warehouse"]) {
      await expect(canvas.getByTestId(`app-detail-show-to-${type}`)).toBeInTheDocument();
    }
    await expect(canvas.getByTestId("app-detail-edit")).toHaveTextContent(tr("apps.menu.edit"));
    for (const gone of ["app-detail-upload", "app-detail-actions", "app-detail-menu-delete"]) {
      await expect(canvas.queryByTestId(gone)).toBeNull();
    }
    await waitFor(() => expect(canvas.getByTestId("app-detail-connect")).toHaveAttribute("data-state", "allowed"), { timeout: 5000 });
    await agentsListed(canvasElement);
    await noVersionParts(canvasElement);
  },
};

// ROOT'S UBAH: the same dialog as any app's — the Bot glyph in the icon picker (*Belum ada ikon — simbol Bot yang
// tampil*), the name, description, ticks and the guide to edit. Ends open.
export const RootEdit: Story = {
  name: "Root — Ubah",
  beforeEach: asRootTeamRoot,
  play: async ({ canvasElement }) => {
    await detailLoaded(canvasElement);
    await clickUbah(canvasElement);
    const form = await screen.findByTestId("app-form", {}, { timeout: 5000 });
    await waitFor(() => expect(within(form).getByTestId("app-form-icon-preview")).toHaveAttribute("data-kind", "glyph"), { timeout: 5000 });
    await expect(within(form).getByTestId("app-form-icon-caption")).toHaveTextContent(tr("apps.connector.iconNone"));
    await expect(within(form).getByTestId("app-form-icon-field")).toHaveTextContent(tr("apps.connector.iconHelp"));
    await expect(within(form).getByTestId("app-form-description")).toHaveValue(MCP_DESCRIPTION);
    await waitFor(() => expect(within(form).getByTestId("app-form-save")).toBeEnabled(), { timeout: 5000 });
  },
};

// NO AGENT YET: Agen saya says so, and points at the URL; the URL and Salin stay.
export const NoAgentYet: Story = {
  name: "Agen saya — none yet",
  beforeEach: [asSellingOwner, withNoAgentConnections],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    const empty = await canvas.findByTestId("app-detail-agents-empty", {}, { timeout: 5000 });
    await expect(empty).toHaveTextContent(tr("agents.profile.emptyTitle"));
    await expect(empty).toHaveTextContent(tr("apps.connector.agentsEmptyHint"));
    await waitFor(() => expect(canvas.getByTestId("app-detail-mcp-url")).toBeVisible(), { timeout: 5000 });
  },
};

// MORE AGENTS THAN A PAGE (10): the pager stays under the list — the section card's pager steps aside only while it fits.
export const ManyAgents: Story = {
  name: "Agen saya — more than a page",
  beforeEach: [
    asSellingOwner,
    () => {
      const now = BigInt(Math.floor(Date.now() / 1000));
      const rows = Array.from({ length: 10 }, (_, i) => ({
        id: BigInt(800 + i),
        userId: 61n,
        teamId: 12n,
        name: `ChatGPT, laptop ${i + 1}`,
        clientName: "ChatGPT",
        createdAtUnix: now - BigInt(i * 86_400),
        expiresAtUnix: now + 80n * 86_400n,
        lastUsedAtUnix: 0n,
      }));
      const spy = spyOn(agentClient, "agentConnectionList").mockResolvedValue({
        items: [{ d: { case: "connection", value: { mapData: Object.fromEntries(rows.map((r) => [r.id.toString(), r])) } } }],
        ids: rows.map((r) => r.id),
        pageInfo: { currentPage: 1, totalPage: 2, totalItems: 14n },
      } as never);
      return () => spy.mockRestore();
    },
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await canvas.findByTestId("agent-connection-809", {}, { timeout: 5000 });
    await expect(canvas.getByTestId("app-detail-agents-pager")).toBeInTheDocument();
  },
};

// AGEN SAYA FAILS TO READ: said in its place with the server's words; the URL and the guide stay.
export const AgentsFail: Story = {
  name: "Agen saya — a read that fails",
  beforeEach: [
    asSellingOwner,
    () => {
      const spy = spyOn(agentClient, "agentConnectionList").mockRejectedValue(new ConnectError("the server is not answering", Code.Unavailable));
      return () => spy.mockRestore();
    },
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    const error = await canvas.findByTestId("app-detail-agents-error", {}, { timeout: 8000 });
    await expect(error).toHaveTextContent(rpcError(new ConnectError("the server is not answering", Code.Unavailable)));
    await waitFor(() => expect(canvas.getByTestId("app-detail-mcp-url")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("app-detail-usage-body")).toBeInTheDocument();
  },
};

// CABUT asks first (ConfirmDialog, as on Profile). Ends with the confirm open — nothing revoked yet.
export const Revoking: Story = {
  name: "Cabut — asks first",
  beforeEach: asSellingOwner,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await agentsListed(canvasElement);
    await userEvent.click(canvas.getByTestId("agent-revoke-701"));
    const dialog = await screen.findByRole("alertdialog");
    await expect(dialog).toHaveTextContent(tr("agents.row.revokeTitle", { name: "ChatGPT, Ani's laptop" }));
    await expect(agentConnectionExists(701n)).toBe(true);
  },
};

// CABUT confirmed: the agent goes from the list, the other stays — revoking one signs the person out of nothing else.
export const Revoked: Story = {
  name: "Cabut — confirmed",
  beforeEach: asSellingOwner,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await agentsListed(canvasElement);
    await userEvent.click(canvas.getByTestId("agent-revoke-701"));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByTestId("confirm-action"));
    await waitFor(() => expect(canvas.queryByTestId("agent-connection-701")).toBeNull(), { timeout: 5000 });
    await expect(agentConnectionExists(701n)).toBe(false);
    await expect(canvas.getByTestId("agent-connection-702")).toBeInTheDocument();
  },
};

// CS WHILE THE TEAM'S SWITCH IS OFF (Toko Melati): the page, its guide and Agen saya — but in place of the URL and Salin
// the decision's line; Agen saya's empty state offers no URL.
export const CsSwitchOff: Story = {
  name: "CS, the switch off — the line instead of the URL",
  beforeEach: [asSellingCsSwitchOff, withNoAgentConnections],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("app-detail-connect")).toHaveAttribute("data-state", "not-allowed"), { timeout: 5000 });
    await expect(canvas.getByTestId("app-detail-connect-not-allowed")).toHaveTextContent(tr("apps.connector.notAllowed"));
    await expect(canvas.queryByTestId("app-detail-mcp-url")).toBeNull();
    await expect(canvas.queryByTestId("app-detail-copy")).toBeNull();
    const empty = await canvas.findByTestId("app-detail-agents-empty", {}, { timeout: 5000 });
    await expect(empty).not.toHaveTextContent(tr("apps.connector.agentsEmptyHint"));
    await expect(canvas.getByTestId("app-detail-usage-body")).toBeInTheDocument();
  },
};

// CS ONCE THE OWNER TURNED IT ON (Toko Kenanga): the URL and Salin, as the owner's.
export const CsSwitchOn: Story = {
  name: "CS, the switch on — the URL",
  beforeEach: asSellingCsSwitchOn,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("app-detail-connect")).toHaveAttribute("data-state", "allowed"), { timeout: 5000 });
    await expect(canvas.getByTestId("app-detail-mcp-url")).toHaveTextContent(mcpUrl());
  },
};

// ── a phone ───────────────────────────────────────────────────────────────────────────────────────────

// A PHONE · THE OWNER: one column — the header, Hubungkan Agen, Agen saya, Cara pakai; nothing past the screen's edge.
export const PhoneOwner: Story = {
  name: "Phone · Selling owner",
  globals: PHONE,
  beforeEach: asSellingOwner,
  play: async ({ canvasElement }) => {
    await detailLoaded(canvasElement);
    await agentsListed(canvasElement);
    await expect(blockOrder(canvasElement)).toEqual(["app-detail-name", "app-detail-connect", "app-detail-agents", "app-detail-usage"]);
    await expect(within(canvasElement).getByTestId("agent-revoke-701")).toBeVisible();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

// A PHONE · ROOT: Ubah is the header's icon (a-phone-header-action-is-an-icon) — no ⋯, nothing else.
export const PhoneRoot: Story = {
  name: "Phone · Root",
  globals: PHONE,
  beforeEach: asRootTeamRoot,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await expect(await canvas.findByTestId("app-detail-edit", {}, { timeout: 5000 })).toHaveAccessibleName(tr("apps.menu.edit"));
    await expect(canvas.queryByTestId("app-detail-upload")).toBeNull();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

// A PHONE · ROOT'S UBAH: the bottom sheet, the Bot glyph in its icon picker. Ends open.
export const PhoneRootEdit: Story = {
  name: "Phone · Root — Ubah",
  globals: PHONE,
  beforeEach: asRootTeamRoot,
  play: async ({ canvasElement }) => {
    await detailLoaded(canvasElement);
    await clickUbah(canvasElement);
    const form = await screen.findByTestId("app-form", {}, { timeout: 5000 });
    await waitFor(() => expect(within(form).getByTestId("app-form-icon-preview")).toHaveAttribute("data-kind", "glyph"), { timeout: 5000 });
    await waitFor(() => expect(within(form).getByTestId("app-form-save")).toBeEnabled(), { timeout: 5000 });
  },
};

// A PHONE · CS, THE SWITCH OFF: the line first under the header.
export const PhoneCsSwitchOff: Story = {
  name: "Phone · CS, the switch off",
  globals: PHONE,
  beforeEach: [asSellingCsSwitchOff, withNoAgentConnections],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("app-detail-connect-not-allowed")).toBeVisible(), { timeout: 5000 });
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

// A PHONE · CABUT asks first — the centred confirm, as every destructive act's. Ends open.
export const PhoneRevoking: Story = {
  name: "Phone · Cabut — asks first",
  globals: PHONE,
  beforeEach: asSellingOwner,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await detailLoaded(canvasElement);
    await agentsListed(canvasElement);
    await userEvent.click(canvas.getByTestId("agent-revoke-701"));
    await waitFor(() => expect(screen.getByRole("alertdialog")).toBeVisible(), { timeout: 5000 });
  },
};

// BY ITS KEY — `/apps/mcp`, Settings' *Cara menghubungkan*: the team's list (the connectors first) names its id, and the
// connector's own page opens.
export const ByKey: Story = {
  name: "/apps/mcp — found by its key",
  beforeEach: asSellingOwner,
  render: () => <ConnectorByKeyPage />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId("app-detail-connect", {}, { timeout: 5000 })).toBeInTheDocument();
    await expect(canvas.getByTestId("app-detail-name")).toHaveTextContent(MCP_NAME);
    await expect(canvas.getByTestId("app-detail-icon")).toHaveAttribute("data-kind", "glyph");
  },
};

// BY ITS KEY, NOT SHOWN TO THIS TEAM — Root took Warehouse's tick off: `/apps/mcp` is not found, as a hidden app is.
export const ByKeyNotShown: Story = {
  name: "/apps/mcp — not shown to this team type",
  beforeEach: [
    asWarehouseOwner,
    () => {
      const mcp = appScenario.apps.find((app) => app.id === MCP_ID)!;
      mcp.showTo = [TeamType.ROOT, TeamType.SELLING];
    },
  ],
  render: () => <ConnectorByKeyPage />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId("app-detail-not-found", {}, { timeout: 5000 })).toBeInTheDocument();
    await expect(canvas.queryByTestId("app-detail-connect")).toBeNull();
  },
};
