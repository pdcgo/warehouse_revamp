import { Bot } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { AppKind } from "../../gen/warehouse/app/v1/app_pb";
import type { App } from "../../gen/warehouse/app/v1/app_pb";
import type { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { connectNeedsOwnersConsent } from "../../lib/roles";
import { mcpUrl } from "../agents/connect";

// THE BUILT-IN CONNECTORS — the second KIND of app (the-mcp-is-a-built-in-app, drawn as
// the-mcp-app-prototype-is-accepted): Root's uploaded apps are DOWNLOAD apps; a CONNECTOR is made by app_service's
// migration under a fixed `key` — no file, no versions, no Unduh, no history, never deleted, shown to its ticked team
// types without a version. The first and only one is Agen AI (MCP), key `mcp`: its page holds the MCP URL with Salin,
// *Agen saya* and the guide.
//
// The screens tell a connector by the contract's `kind`, and find the MCP app by its KEY — never by its name or id,
// which differ per database. Shared by Aplikasi (pages/apps) and Settings › Agen AI (its *Cara menghubungkan* link),
// so it lives here (CLAUDE.md: a file several pages use goes in `features/`).

/** The key the migration makes Agen AI (MCP) under — how the screens find it (*how it is made*). */
export const MCP_APP_KEY = "mcp";

/** Its glyph — the `Bot` on its tile while Root has given it no icon (*its name, text, icon*). */
export const MCP_GLYPH = Bot;

/**
 * The Agen AI (MCP) app's page by its KEY — `/apps/mcp`. The app page (pages/apps/detail/index.tsx) looks the key up in
 * the team's list (the connectors come first, so page 1 holds it) and moves to `/apps/<id>`. Settings' *Cara
 * menghubungkan* links here, so Settings reads nothing more to draw its link.
 */
export const MCP_APP_HREF = `/apps/${MCP_APP_KEY}`;

/** A built-in connector — no versions, no Unduh, no history, never deleted. */
export function isConnector(app: Pick<App, "kind">): boolean {
  return app.kind === AppKind.CONNECTOR;
}

/** The glyph an app's tile draws in place of its letter while it has no icon — the MCP's Bot; any other app none. */
export function glyphOf(app: Pick<App, "key"> | null | undefined): LucideIcon | undefined {
  return app?.key === MCP_APP_KEY ? MCP_GLYPH : undefined;
}

/**
 * A connector's KEY in an app page's address (`/apps/mcp`) — a plain lowercase word, as the server's `apps_key_valid`
 * holds every key; anything else (an id, a typo with a digit) is not a key.
 */
export function connectorKeyOf(raw: string | undefined): string | null {
  return raw !== undefined && /^[a-z]+$/.test(raw) ? raw : null;
}

/**
 * THE URL THIS PERSON IS SHOWN — or `null`: CS and staff while the team's owner has not turned the switch on see the
 * line *Pemilik tim belum mengizinkan …* in its place (*someone who may not connect*,
 * the-owner-decides-who-connects-an-agent). The owner, the admin and Root connect without asking; AgentConnect is the
 * boundary — this only lets the page say so before the person tries.
 */
export function connectUrlFor(role: Role | undefined, membersMayConnect: boolean | undefined): string | null {
  if (connectNeedsOwnersConsent(role) && membersMayConnect !== true) return null;

  return mcpUrl();
}
