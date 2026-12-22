// app_service's AppService as Storybook's stub — the apps Root publishes and the teams download
// (docs/services/app_service/rpc.md). It answers as the server does:
//
//   | the caller                                         | AppList                                          |
//   | -------------------------------------------------- | ------------------------------------------------ |
//   | Root in the root team (role ROOT, team 1)          | every app — one with no version first            |
//   | anyone else in a root / selling / warehouse team   | the apps ticked for the SCOPED team's type, with |
//   | (the Administrator, Root acting in another team)   | a version                                        |
//   | the admin team, a monitor                          | PERMISSION_DENIED                                |
//
// THE BUILT-IN CONNECTORS (the-mcp-is-a-built-in-app — a seed with `kind: AppKind.CONNECTOR` and its key, e.g. the
// connector stories' Agen AI (MCP)) are shown to their ticked types WITHOUT a version and listed FIRST; AppDelete and
// AppVersionCreate refuse one (FAILED_PRECONDITION), as the server does. Every row carries its kind and key.
//
// newest version first (`latest_version_at DESC, id DESC` — a versionless one, NULL, first); an app or version not shown
// is NOT_FOUND to AppGet, its history and its link. Each row carries its icon URL; only AppGet fills `usage` (the list
// and the writes' answers leave it ""). The writes are Root's alone (PERMISSION_DENIED otherwise); a taken name or
// version is ALREADY_EXISTS (trimmed, any case); the contract's caps — a description ≤ 300, a guide ≤ 5000 — are
// INVALID_ARGUMENT. AppVersionCreate names a CONFIRMED app file of the root team (`appScenario.files`, recorded by the
// document stub's ConfirmUpload) — anything else is INVALID_ARGUMENT. THE ICON (rpc.md *The icon — three ways*):
// AppCreate / AppUpdate name a CONFIRMED app icon of the root team (`appScenario.icons`) — anything else INVALID_ARGUMENT,
// another app's ALREADY_EXISTS; AppUpdate keeps it (neither field), replaces it (`icon_document_id`; the app's own again
// = a keep) or takes it off (`remove_icon`); both at once INVALID_ARGUMENT, nothing written.
//
// WRITEABLE: the table is `appScenario.apps` (appScenario.ts), reset by preview.tsx before each story.

import { Code, ConnectError, type ServiceImpl } from "@connectrpc/connect";

import { AppKind } from "../src/gen/warehouse/app/v1/app_pb";
import type { AppService } from "../src/gen/warehouse/app/v1/app_pb";
import { Role } from "../src/gen/warehouse/role_base/v1/role_pb";
import { TeamType } from "../src/gen/warehouse/team/v1/team_pb";
import { downloadName } from "../src/pages/apps/limits";
import { appScenario, resetAppScenario } from "./appScenario";
import type { AppFileUpload, AppIconUpload, AppSeed, AppSeedVersion, AppWriteAsk } from "./appScenario";
import { teams } from "./fixtures";
import { appRefusal } from "./refusalStub";
import { ADMIN_TEAM, sessionScenario } from "./sessionScenario";

const ROOT_TEAM = 1n;
let seq = 1000n;

export function resetAppStub() {
  resetAppScenario();
  seq = 1000n;
}

/** document_service's stub, on a confirmed APP_FILE: the file AppVersionCreate may name. */
export function recordAppFile(file: AppFileUpload) {
  appScenario.files.push(file);
}

/** document_service's stub, on a confirmed APP_ICON: the icon AppCreate / AppUpdate may name. */
export function recordAppIcon(icon: AppIconUpload) {
  appScenario.icons.push(icon);
}

function teamTypeOf(teamId: bigint): TeamType | undefined {
  if (teamId === ROOT_TEAM) return TeamType.ROOT;
  if (teamId === ADMIN_TEAM.id) return TeamType.ADMIN;

  return teams.find((t) => t.id === teamId)?.type;
}

const ADMIN_TEAM_ROLES = new Set<Role>([Role.ADMIN_OWNER, Role.ADMIN_ADMINISTRATOR]);
const denied = () => new ConnectError("permission denied", Code.PermissionDenied);

/** A built-in connector — no versions, never deleted. */
const builtIn = (app: AppSeed) => app.kind === AppKind.CONNECTOR;
// A refusal app_service types (each-service-declares-its-refusals-as-one-error-oneof): its sentence and case.
const connectorKept = () => appRefusal("a built-in app is never deleted", Code.FailedPrecondition, { case: "connectorKept", value: {} });
const connectorNoVersions = () =>
  appRefusal("a built-in app has no versions", Code.FailedPrecondition, { case: "connectorNoVersions", value: {} });

/**
 * What the scoped team sees: `all` (Root in the root team), else the apps ticked for its type that have a version — a
 * built-in connector its ticked types' without one.
 */
function viewOf(teamId: bigint): (app: AppSeed) => boolean {
  const role = sessionScenario.role;
  const type = teamTypeOf(teamId);
  // The admin team in its own team (the policy) or monitoring another (the handler's IsMonitor) is refused.
  if (type === undefined || type === TeamType.ADMIN || ADMIN_TEAM_ROLES.has(role)) throw denied();
  if (teamId === ROOT_TEAM && role === Role.ROOT) return () => true;

  return (app) => (builtIn(app) || app.versions.length > 0) && app.showTo.includes(type);
}

function onlyRoot() {
  if (sessionScenario.role !== Role.ROOT) throw denied();
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const versionOut = (app: AppSeed, v: AppSeedVersion) => ({ ...v, appId: app.id });

/** An app as the list and the writes answer it — its icon, never its guide (`usage` ""; AppGet alone fills it). */
const appOut = (app: AppSeed) => ({
  id: app.id,
  name: app.name,
  description: app.description,
  showTo: [...app.showTo],
  latestVersion: app.versions[0] ? versionOut(app, app.versions[0]) : undefined,
  versionCount: app.versions.length,
  createdAtUnix: app.createdAtUnix,
  iconUrl: app.iconUrl,
  usage: "",
  kind: app.kind ?? AppKind.DOWNLOAD,
  key: app.key ?? "",
});

const invalid = (why: string) => new ConnectError(why, Code.InvalidArgument);

/** The write as the stub received it — what a story asserts the form SENT. */
function asked(req: {
  name: string;
  description: string;
  showTo: TeamType[];
  usage: string;
  iconDocumentId?: string;
  removeIcon?: boolean;
}): AppWriteAsk {
  return {
    name: req.name,
    description: req.description,
    showTo: [...req.showTo],
    usage: req.usage,
    iconDocumentId: req.iconDocumentId,
    removeIcon: req.removeIcon ?? false,
  };
}

/** The contract's caps (buf.validate) — refused before the handler. */
function checkCaps(req: { description: string; usage: string }) {
  if ([...req.description].length > 300) throw invalid("description: at most 300 characters");
  if ([...req.usage].length > 5000) throw invalid("usage: at most 5000 characters");
}

/** A guide is stored as typed — only blanks are "". */
const storedUsage = (usage: string) => (usage.trim() === "" ? "" : usage);

/** The icon a write names: a confirmed APP_ICON of the root team, not another app's. */
function iconFor(documentId: string, self: bigint | undefined): AppIconUpload {
  const icon = appScenario.icons.find((i) => i.documentId === documentId && i.teamId === ROOT_TEAM);
  if (!icon || appScenario.refuseIcon === "not-confirmed") {
    throw appRefusal("the icon is not a confirmed app icon of the root team — upload it again", Code.InvalidArgument, {
      case: "iconNotConfirmed",
      value: {},
    });
  }
  if (appScenario.refuseIcon === "taken" || appScenario.apps.some((a) => a.id !== self && a.iconDocumentId === documentId)) {
    throw appRefusal("this icon is already another app's", Code.AlreadyExists, { case: "iconTaken", value: {} });
  }

  return icon;
}

/** The built-in connectors first, then `latest_version_at DESC, id DESC` — Postgres puts a NULL (no version) first. */
function newestFirst(a: AppSeed, b: AppSeed): number {
  if (builtIn(a) !== builtIn(b)) return builtIn(a) ? -1 : 1;
  const at = (app: AppSeed) => app.versions[0]?.uploadedAtUnix;
  const [x, y] = [at(a), at(b)];
  if (x === undefined && y !== undefined) return -1;
  if (y === undefined && x !== undefined) return 1;
  if (x !== undefined && y !== undefined && x !== y) return x > y ? -1 : 1;

  return a.id > b.id ? -1 : a.id < b.id ? 1 : 0;
}

function paged<T>(rows: T[], page: { page: number; limit: number } | undefined) {
  const p = page?.page || 1;
  const limit = page?.limit || 20;

  return {
    items: rows.slice((p - 1) * limit, p * limit),
    pageInfo: { currentPage: p, totalPage: Math.ceil(rows.length / limit), totalItems: BigInt(rows.length) },
  };
}

const appNotFound = () => appRefusal("app not found", Code.NotFound, { case: "appNotFound", value: {} });
const versionNotFound = () => appRefusal("app version not found", Code.NotFound, { case: "versionNotFound", value: {} });

function shownApp(teamId: bigint, appId: bigint): AppSeed {
  const app = appScenario.apps.find((a) => a.id === appId);
  if (!app || !viewOf(teamId)(app)) throw appNotFound();

  return app;
}

function findVersion(versionId: bigint): { app: AppSeed; version: AppSeedVersion } | undefined {
  for (const app of appScenario.apps) {
    const version = app.versions.find((v) => v.id === versionId);
    if (version) return { app, version };
  }

  return undefined;
}

const now = () => BigInt(Math.floor(Date.now() / 1000));

export const appService: Partial<ServiceImpl<typeof AppService>> = {
  appList: (req) => {
    appScenario.listAsks.push({ teamId: req.teamId, page: req.page?.page ?? 0, limit: req.page?.limit ?? 0 });
    const shown = viewOf(req.teamId);
    const q = req.q.trim().toLowerCase();
    const rows = appScenario.apps.filter((app) => shown(app) && (q === "" || app.name.toLowerCase().includes(q))).sort(newestFirst);
    const { items, pageInfo } = paged(rows, req.page);

    return { items: items.map(appOut), pageInfo };
  },

  appGet: async (req) => {
    appScenario.getAsks.push({ teamId: req.teamId, appId: req.appId });
    if (appScenario.getLatencyMs > 0) await new Promise((resolve) => setTimeout(resolve, appScenario.getLatencyMs));
    const app = shownApp(req.teamId, req.appId);

    return { app: { ...appOut(app), usage: app.usage } };
  },

  appVersionList: (req) => {
    const app = shownApp(req.teamId, req.appId);
    const { items, pageInfo } = paged(app.versions, req.page);

    return { items: items.map((v) => versionOut(app, v)), pageInfo };
  },

  appVersionDownloadUrl: (req) => {
    appScenario.downloadAsks.push(req.versionId);
    const found = findVersion(req.versionId);
    if (!found || !viewOf(req.teamId)(found.app)) throw versionNotFound();
    const name = downloadName(found.app.name, found.version.version, found.version.filename);

    return { url: `https://example.invalid/apps/${encodeURIComponent(name)}`, expiresAtUnix: now() + 15n * 60n };
  },

  appCreate: (req) => {
    onlyRoot();
    appScenario.creates.push(asked(req));
    checkCaps(req);
    const name = req.name.trim();
    if (appScenario.apps.some((a) => same(a.name, name))) {
      throw appRefusal("another app already has this name", Code.AlreadyExists, { case: "nameTaken", value: {} });
    }
    const icon = req.iconDocumentId === undefined ? undefined : iconFor(req.iconDocumentId, undefined);
    const app: AppSeed = {
      id: seq++,
      name,
      description: req.description.trim(),
      showTo: [...req.showTo],
      createdAtUnix: now(),
      versions: [],
      iconUrl: icon?.publicUrl ?? "",
      iconDocumentId: icon?.documentId ?? "",
      usage: storedUsage(req.usage),
    };
    appScenario.apps.push(app);

    return { app: appOut(app) };
  },

  appUpdate: (req) => {
    onlyRoot();
    appScenario.updates.push({ ...asked(req), appId: req.appId });
    checkCaps(req);
    if (req.iconDocumentId !== undefined && req.removeIcon) {
      throw appRefusal("an update either replaces the icon or removes it, not both", Code.InvalidArgument, { case: "iconBothWays", value: {} });
    }
    const app = appScenario.apps.find((a) => a.id === req.appId);
    if (!app) throw appNotFound();
    const name = req.name.trim();
    if (appScenario.apps.some((a) => a.id !== app.id && same(a.name, name))) {
      throw appRefusal("another app already has this name", Code.AlreadyExists, { case: "nameTaken", value: {} });
    }
    // The icon three ways — every check before anything is written.
    const icon =
      req.iconDocumentId === undefined || req.iconDocumentId === app.iconDocumentId ? undefined : iconFor(req.iconDocumentId, app.id);
    app.name = name;
    app.description = req.description.trim();
    app.showTo = [...req.showTo];
    // Replaced WHOLE, as every field — unsent is "".
    app.usage = storedUsage(req.usage);
    if (icon) {
      app.iconUrl = icon.publicUrl;
      app.iconDocumentId = icon.documentId;
    } else if (req.removeIcon) {
      app.iconUrl = "";
      app.iconDocumentId = "";
    }

    return { app: appOut(app) };
  },

  appDelete: (req) => {
    onlyRoot();
    const app = appScenario.apps.find((a) => a.id === req.appId);
    if (!app) throw appNotFound();
    if (builtIn(app)) throw connectorKept();
    appScenario.apps = appScenario.apps.filter((a) => a.id !== req.appId);

    return {};
  },

  appVersionCreate: (req) => {
    onlyRoot();
    appScenario.versionCreates.push({ appId: req.appId, version: req.version, note: req.note, documentId: req.documentId });
    const file = appScenario.files.find((f) => f.documentId === req.documentId && f.teamId === ROOT_TEAM);
    if (!file || appScenario.refuseFile === "not-confirmed") {
      throw appRefusal("the file is not a confirmed app file of the root team — upload it again", Code.InvalidArgument, {
        case: "fileNotConfirmed",
        value: {},
      });
    }
    const app = appScenario.apps.find((a) => a.id === req.appId);
    if (!app) throw appNotFound();
    if (builtIn(app)) throw connectorNoVersions();
    const version = req.version.trim();
    // The insert's unique clash, as refusedCreate answers it: a file another version holds wins over a taken version.
    if (appScenario.refuseFile === "taken") {
      throw appRefusal("this file is already another version", Code.AlreadyExists, { case: "fileTaken", value: {} });
    }
    if (app.versions.some((v) => same(v.version, version))) {
      throw appRefusal("the app already has this version", Code.AlreadyExists, { case: "versionTaken", value: {} });
    }
    const row: AppSeedVersion = {
      id: seq++,
      version,
      note: req.note.trim(),
      filename: file.filename,
      sizeBytes: file.sizeBytes,
      uploadedByUserId: appScenario.uploader.userId,
      uploadedByName: appScenario.uploader.name,
      uploadedAtUnix: now(),
    };
    app.versions = [row, ...app.versions];

    return { version: versionOut(app, row) };
  },

  appVersionDelete: (req) => {
    onlyRoot();
    const found = findVersion(req.versionId);
    if (!found) throw versionNotFound();
    found.app.versions = found.app.versions.filter((v) => v.id !== req.versionId);

    return {};
  },
};
