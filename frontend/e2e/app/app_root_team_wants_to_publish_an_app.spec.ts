import { expect, test } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { SUFFIX } from "../shared/restock_helpers";
import { asRoot, login, root } from "../shared/metric_ground";

// ── Root publishes apps and the teams download them — #241, the backend ──────────────────────────────────────────────
//
// Decision: docs/business/apps/context_decision.md#root-publishes-apps-and-the-teams-download-them — the root team's
// Root publishes apps, each shown to team types (Root · Selling · Warehouse, any mix, at least one), uploads their
// versions as files (any type, up to 50 MB), keeps every version in the history until it deletes one; the members of
// the ticked team types list and download them; what a team sees follows the SCOPED TEAM'S TYPE (an app with no version
// is Root's alone); the root team's Administrator does not manage; a download is a short-lived link named
// `<app name>-<version>.<ext>`. Contract: proto/warehouse/app/v1/app.proto, proto/warehouse/document/v1/document.proto
// (DOCUMENT_RESOURCE_TYPE_APP_FILE).
//
// THERE IS NO SCREEN YET (the screens are #242): every check is an RPC sent from the test runner (Node fetch, the
// Connect JSON protocol) under the person's own Login token. A refusal is Connect's JSON error `{code: …}`.
//
// The thens (hand-off #241):
//   1  Root AppCreate{name:" San Warehouse Extension ", show_to:[WAREHOUSE,SELLING]} → name trimmed, show_to
//      [SELLING, WAREHOUSE], no latest_version, version_count 0.
//   2  An app "Foo" exists → Root AppCreate{name:"foo"} → ALREADY_EXISTS.
//   3  The root team's Administrator on any of the 5 writes → PERMISSION_DENIED, nothing written; a selling / warehouse /
//      admin-team member or a non-member → PERMISSION_DENIED.
//   4  Root uploads a zip (RequestUpload team 1 APP_FILE → PUT → ConfirmUpload), AppVersionCreate{version:"1.0.0"} → the
//      version carries the file's name, size and uploaded_by_name; the app's latest_version is it, count 1.
//   5  AppVersionCreate with an order receipt's document_id → INVALID_ARGUMENT, the receipt untouched.
//   6  A version text the app has in another case (V1.0 vs v1.0) → ALREADY_EXISTS and the new upload's document is
//      deleted; re-sending a file that is already a version → ALREADY_EXISTS and that file stays.
//   7  Selling CS AppList(its team) → only apps ticked Selling that have a version, each with its newest version.
//   8  Warehouse staff AppList → only Warehouse-ticked apps; a Selling-only app's AppVersionList and
//      AppVersionDownloadUrl → NOT_FOUND.
//   9  Root AppList(team 1) → every app, version-less first; the Administrator AppList(team 1) → only Root-ticked apps
//      with a version.
//   10 Root AppList(team_id = a selling team) → exactly that selling team's list.
//   11 Admin-team owner AppList with its own team or a selling team's id → PERMISSION_DENIED.
//   12 Selling CS AppVersionDownloadUrl → a URL whose download name is "San Warehouse Extension-1.0.0.zip", expiring
//      ~15 min later.
//   13 AppUpdate removing the Selling tick → the selling team's AppList no longer shows it; its download URL → NOT_FOUND.
//   14 AppVersionDelete of the newest → the previous becomes latest_version, count drops, the file is gone; deleting the
//      only version → teams no longer see the app, Root still does (no version).
//   15 AppDelete → the app, its versions and every file gone. AppVersionList → newest first, with page info.
//   16 DocumentService.RequestUpload APP_FILE of 50 MiB by Root in team 1 → accepted; 50 MiB + 1 → refused; an
//      order_receipt of 15 MiB + 1 → still refused. RequestUpload takes a DECLARED size_bytes checked before a byte is
//      sent, so the caps are proven on the declared size alone — no 50 MiB is uploaded.
//
// ⚠ THE APPS ARE GLOBAL and the database persists between runs: every list read is narrowed by `q` to a token only this
// test's apps carry (its names hold SUFFIX), and the whole-list reads only check a rule every row must keep. Each test
// seeds its own apps (a failing test restarts the worker and SUFFIX moves); the San Warehouse Extension (thens 1, 4,
// 12, 13) is made once per worker by whichever test needs it first.
//
// GROUND (beforeAll, root from the runner): a selling team with its CS, a warehouse with its staff, the root team's
// Administrator, an admin team with its owner, and another selling team's owner (the non-member of the first).

const PASSWORD = "e2e-app-publish-241";
const ROOT_TEAM = "1";
const APP = "app.v1.AppService";
const DOC = "document.v1.DocumentService";

const ROOT = "TEAM_TYPE_ROOT";
const SELLING = "TEAM_TYPE_SELLING";
const WAREHOUSE = "TEAM_TYPE_WAREHOUSE";
const APP_FILE = "DOCUMENT_RESOURCE_TYPE_APP_FILE";
const ORDER_RECEIPT = "DOCUMENT_RESOURCE_TYPE_ORDER_RECEIPT";
const MiB = 1024 * 1024;

// The then-1 app — its trimmed name names the download of then 12.
const EXTENSION = `San Warehouse Extension ${SUFFIX}`;
const EXTENSION_FILE = "san_warehouse_extension.zip";

type Json = Record<string, any>;

interface Person {
  username: string;
  token: string;
}
const ground = {
  selling: "",
  warehouse: "",
  adminTeam: "",
  otherSelling: "",
  rootName: "",
  people: {} as Record<"administrator" | "cs" | "staff" | "monitor" | "outsider", Person>,
  // The San Warehouse Extension, once made (then 1), and its 1.0.0 (then 4).
  extension: "",
  v100: undefined as undefined | { id: string; documentId: string; bytes: Buffer },
};

// ── the API ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** An RPC that may be refused, as `token`: its HTTP status and JSON body, never a throw. */
async function send(token: string, method: string, body: unknown): Promise<{ status: number; json: Json }> {
  const res = await fetch(`${API_URL}/warehouse.${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify(body),
  });
  const text = await res.text();

  return { status: res.status, json: (text === "" ? {} : JSON.parse(text)) as Json };
}

/** An RPC that must be answered: its JSON body. */
async function ok(token: string, method: string, body: unknown): Promise<Json> {
  const res = await send(token, method, body);
  expect(res.status, `${method} ${JSON.stringify(body)} → ${JSON.stringify(res.json)}`).toBe(200);

  return res.json;
}

/** An RPC that must be refused with Connect's `code`. */
async function refused(token: string, method: string, body: unknown, code: string, what = method) {
  const res = await send(token, method, body);
  expect(res.json.code, `${what}: ${res.status} ${JSON.stringify(res.json)}`).toBe(code);
}

/** A refusal app_service TYPES (#529, each-service-declares-its-refusals-as-one-error-oneof): `refused`'s code, plus ONE
 *  `warehouse.app.v1.AppServiceError` detail whose case is `kase`, read from the detail's protojson `debug` — the case
 *  the screen says in id / en (serviceError.app.<case>). */
async function refusedAs(token: string, method: string, body: unknown, code: string, kase: string, what = method) {
  const res = await send(token, method, body);
  expect(res.json.code, `${what}: ${res.status} ${JSON.stringify(res.json)}`).toBe(code);
  const details = ((res.json.details ?? []) as { type?: string; debug?: Record<string, unknown> }[]).filter(
    (d) => d.type === "warehouse.app.v1.AppServiceError",
  );
  expect(details, `${what}: one AppServiceError detail — ${JSON.stringify(res.json)}`).toHaveLength(1);
  expect(Object.keys(details[0]!.debug ?? {}), `${what}: its case`).toEqual([kase]);
}

// proto3 JSON leaves a zero out — read it as 0; an int64 arrives as a string.
const num = (v: unknown) => Number(v ?? 0);
const nowUnix = () => Math.floor(Date.now() / 1000);

/** A real (empty) .zip whose comment makes its bytes this upload's own. */
function zipOf(comment: string): Buffer {
  const text = Buffer.from(comment, "utf8");
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); // end of central directory, no entries
  end.writeUInt16LE(text.length, 20);

  return Buffer.concat([end, text]);
}

/** The two-phase upload the screens will make: RequestUpload → PUT the bytes → ConfirmUpload — the document. */
async function upload(token: string, teamId: string, resourceType: string, filename: string, contentType: string, bytes: Buffer) {
  const requested = await ok(token, `${DOC}/RequestUpload`, {
    teamId,
    resourceType,
    contentType,
    sizeBytes: String(bytes.length),
    filename,
  });
  const put = await fetch(requested.uploadUrl, { method: requested.method, headers: requested.headers ?? {}, body: bytes });
  expect(put.status, `PUT ${filename}`).toBeLessThan(300);
  const confirmed = await ok(token, `${DOC}/ConfirmUpload`, { uploadToken: requested.uploadToken });

  return confirmed.document as { id: string; filename: string; sizeBytes: string };
}

/** Root's app file in the root team: the zip, uploaded and confirmed. */
const appFile = async (bytes: Buffer, filename = EXTENSION_FILE) =>
  upload(await root(), ROOT_TEAM, APP_FILE, filename, "application/zip", bytes);

/** Root publishes an app — its id. */
async function publish(name: string, showTo: string[], description = ""): Promise<string> {
  const res = await ok(await root(), `${APP}/AppCreate`, { name, description, showTo });

  return String(res.app.id);
}

/** Root uploads a file and records it as `version` of the app. */
async function addVersion(appId: string, version: string, note = "") {
  const bytes = zipOf(`${appId} ${version} ${SUFFIX}`);
  const doc = await appFile(bytes);
  const res = await ok(await root(), `${APP}/AppVersionCreate`, { appId, version, note, documentId: doc.id });

  return { id: String(res.version.id), documentId: doc.id, bytes, version: res.version as Json };
}

/** AppList as `token` in `teamId`, the names containing `q` — the page's apps and its page info. */
async function appList(token: string, teamId: string, q = "", limit = 200): Promise<{ items: Json[]; pageInfo: Json }> {
  const res = await ok(token, `${APP}/AppList`, { teamId, q, page: { page: 1, limit } });

  return { items: (res.items ?? []) as Json[], pageInfo: (res.pageInfo ?? {}) as Json };
}
const namesOf = (items: Json[]) => items.map((a) => String(a.name));
const appIn = (items: Json[], id: string) => items.find((a) => String(a.id) === id);

// The built-in connector a migration makes (#365, the-mcp-is-a-built-in-app): kind CONNECTOR under the fixed key `mcp`,
// *Agen AI (MCP)*, ticked Root · Selling · Warehouse — shown to those teams WITHOUT a version, first in every list.
const isConnector = (app: Json) => app.kind === "APP_KIND_CONNECTOR";
function theMcpLeads(items: Json[], who: string) {
  const first = items[0] ?? {};
  expect([first.key, first.kind, first.name], `${who}: the built-in Agen AI (MCP) leads the list`).toEqual([
    "mcp",
    "APP_KIND_CONNECTOR",
    "Agen AI (MCP)",
  ]);
  expect(first.latestVersion, `${who}: the connector has no version`).toBeUndefined();
  expect(num(first.versionCount)).toBe(0);
  expect(items.filter(isConnector).map((a) => a.key)).toEqual(["mcp"]);
  // every other app is an uploaded one: kind DOWNLOAD, no key
  for (const app of items.filter((a) => !isConnector(a))) expect([app.kind, app.key ?? ""], `${app.name}'s kind`).toEqual(["APP_KIND_DOWNLOAD", ""]);
}

/** Root's own read of one app in the root team (every app is Root's to see there). */
async function rootApp(id: string, q: string): Promise<Json | undefined> {
  return appIn((await appList(await root(), ROOT_TEAM, q)).items, id);
}

/** The stored file behind a document, as Root reads it in the root team: the link's answer, or the refusal. */
const rootLink = async (documentId: string) => send(await root(), `${DOC}/GetDownloadUrl`, { teamId: ROOT_TEAM, documentId });

/** GET a signed link: its status, bytes and the name it downloads as (Content-Disposition). */
async function fetched(url: string): Promise<{ status: number; bytes: Buffer; name: string }> {
  const res = await fetch(url);
  const bytes = Buffer.from(await res.arrayBuffer());
  const disposition = res.headers.get("content-disposition") ?? "";
  const name = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)?.[1] ?? "";

  return { status: res.status, bytes, name: decodeURIComponent(name) };
}

/** The San Warehouse Extension of this worker — made by then 1, or here when a test needs it first. */
async function extension(): Promise<string> {
  ground.extension ||= await publish(` ${EXTENSION} `, [WAREHOUSE, SELLING], "Unzip it.\nLoad it unpacked on chrome://extensions.");

  return ground.extension;
}

/** Its 1.0.0 — recorded by then 4, or here when a test needs it first. */
async function extensionV100() {
  if (!ground.v100) {
    const bytes = zipOf(`San Warehouse Extension 1.0.0 ${SUFFIX}`);
    const doc = await appFile(bytes);
    const res = await ok(await root(), `${APP}/AppVersionCreate`, {
      appId: await extension(),
      version: "1.0.0",
      note: "First release",
      documentId: doc.id,
    });
    ground.v100 = { id: String(res.version.id), documentId: doc.id, bytes };
  }

  return ground.v100;
}

// ── the ground ───────────────────────────────────────────────────────────────────────────────────────────────────────

async function team(type: string, name: string, teamCode: string): Promise<string> {
  // ownerUserId is root, as the other specs' grounds; a team code is at most 10 characters (VJ + 1 + 6 digits).
  return String((await asRoot("team.v1.TeamService/TeamCreate", { type, name, teamCode, ownerUserId: ROOT_USER_ID })).team.id);
}

async function person(teamId: string, key: string, role: string): Promise<Person> {
  const username = `e2eapp${key}${SUFFIX}`; // lowercase letters and digits only
  await asRoot("user.v1.UserService/CreateUser", { teamId, username, password: PASSWORD, name: `Apps ${key} ${SUFFIX}`, role });

  return { username, token: await login(username, PASSWORD) };
}

// ── #250: the icon, the guide (usage) and AppGet ─────────────────────────────────────────────────────────────────────
//
// Decision: docs/business/apps/context_decision.md#apps-get-a-detail-page-an-icon-and-a-markdown-guide — an app may have
// an ICON (optional; a square PNG, JPG or WebP up to 1 MB; a PUBLIC image like a profile picture — anyone holding its
// link opens it; a replaced or removed icon's file is deleted, and deleting the app deletes it), a CARA PAKAI guide in
// Markdown (`usage`, ≤ 5000, stored as typed, drawn only on the detail page) and a description of at most 300; whoever
// sees the app in the list sees its detail page (AppGet) — anyone else gets *not found*. Contract: app.proto (AppGet,
// icon_document_id / remove_icon, usage), document.proto (DOCUMENT_RESOURCE_TYPE_APP_ICON).
//
// The thens (hand-off #250):
//   1  RequestUpload{team 1, APP_ICON, image/png, 1 MiB} as Root → ok; 1 MiB + 1 → INVALID_ARGUMENT; the root team's
//      Administrator or a selling team → PERMISSION_DENIED; image/gif → INVALID_ARGUMENT; a zip PUT as image/png →
//      refused at ConfirmUpload.
//   2  The confirmed icon's public_url is set, unsigned; AppCreate{icon_document_id} → icon_url = that URL; AppList rows
//      carry icon_url and no usage.
//   3  An APP_FILE id, a pending id or an unknown id as the icon → INVALID_ARGUMENT, nothing written; another app's icon
//      → ALREADY_EXISTS.
//   4  AppUpdate: no icon field keeps it; a new id replaces it, the old file gone; the same id keeps it; remove_icon takes
//      it off, its file gone; both → INVALID_ARGUMENT; usage is replaced like the other fields (unsent = "").
//   5  AppDelete deletes the icon's file too.
//   6  AppGet → usage, icon_url, latest_version, version_count for whoever lists the app; another team type's app, an app
//      with no version (anyone but Root in team 1), an unknown id → NOT_FOUND; a monitor → PERMISSION_DENIED.
//   7  A 301-character description or a 5001-character usage → INVALID_ARGUMENT on AppCreate and AppUpdate.
//
// "The file is gone" is read from the test runner, as the version files' are: the icon's public URL is the e2e stack's
// local storage, which really deletes — the URL answers 404 — and Root's GetDownloadUrl of the document NOT_FOUND.

const APP_ICON = "DOCUMENT_RESOURCE_TYPE_APP_ICON";
// Two real 1×1 PNGs of different colours — red, blue — so "the URL serves the new icon" is told by its bytes.
const RED_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO4IyICAALUAQVZcNPCAAAAAElFTkSuQmCC", "base64");
const BLUE_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMQEbkDAAFEAQUI0UFLAAAAAElFTkSuQmCC", "base64");
// A Cara pakai guide as Root types it: Markdown, the trailing newline included ("stored as typed").
const GUIDE =
  "## Pasang\n\n1. Unduh **zip**-nya.\n2. Buka `chrome://extensions`, nyalakan *Developer mode*.\n3. Klik **Load unpacked**.\n\n" +
  "> Muat ulang setiap ada versi baru — [panduan](https://example.com/panduan).\n";

/** Root's app icon in the root team — uploaded and confirmed; the document (its id, public_url, thumbnail_url). */
const appIcon = async (bytes: Buffer = RED_PNG, filename = "ikon.png") =>
  (await upload(await root(), ROOT_TEAM, APP_ICON, filename, "image/png", bytes)) as Json;

/** Root's AppCreate — the app it answers. */
const createApp = async (body: Json): Promise<Json> => (await ok(await root(), `${APP}/AppCreate`, body)).app as Json;

/** AppGet as `token` in `teamId` — the answer or the refusal, never a throw. */
const appGet = (token: string, teamId: string, appId: string) => send(token, `${APP}/AppGet`, { teamId, appId });

/** The app as Root reads it in the root team — AppGet, the one read that carries its guide. */
async function rootGet(appId: string): Promise<Json> {
  return (await ok(await root(), `${APP}/AppGet`, { teamId: ROOT_TEAM, appId })).app as Json;
}

/** An icon's file is stored: its public URL serves these bytes to someone signed in as nobody; its document is Root's. */
async function iconServes(doc: Json, bytes: Buffer, what: string) {
  const got = await fetched(String(doc.publicUrl));
  expect(got.status, `${what}: its public URL`).toBe(200);
  expect(got.bytes.equals(bytes), `${what}: its bytes`).toBe(true);
  expect((await rootLink(String(doc.id))).status, `${what}: its document`).toBe(200);
}

/** An icon's file is gone: its public URL (and its thumbnail's, when it has one) answers 404, its document NOT_FOUND. */
async function iconGone(doc: Json, what: string) {
  expect((await fetched(String(doc.publicUrl))).status, `${what}: its public URL`).toBe(404);
  if (doc.thumbnailUrl) {
    expect((await fetched(String(doc.thumbnailUrl))).status, `${what}: its thumbnail`).toBe(404);
  }
  const link = await rootLink(String(doc.id));
  expect(link.json.code, `${what}: its document — ${JSON.stringify(link.json)}`).toBe("not_found");
}

/** An icon upload Root asked for and PUT but never confirmed — its document id. RequestUpload hands back no id: the
 *  upload token binds the pending document (`base64url("<id>:<expiry>").<signature>`) and the upload URL's key names it. */
async function pendingIcon(): Promise<string> {
  const requested = await ok(await root(), `${DOC}/RequestUpload`, {
    teamId: ROOT_TEAM,
    resourceType: APP_ICON,
    contentType: "image/png",
    sizeBytes: String(RED_PNG.length),
    filename: "tertunda.png",
  });
  const put = await fetch(requested.uploadUrl, { method: requested.method, headers: requested.headers ?? {}, body: RED_PNG });
  expect(put.status, "PUT tertunda.png").toBeLessThan(300);
  const id = Buffer.from(String(requested.uploadToken).split(".")[0]!, "base64url").toString("utf8").split(":")[0]!;
  expect(id, "the pending document's id").toMatch(/^[0-9a-f]{32}$/);
  expect(String(requested.uploadUrl), "the upload URL's key").toContain(id);

  return id;
}

/** A text of exactly `n` characters starting with `head` (an em dash in it: characters count, not bytes). */
const textOf = (n: number, head: string) => head + "x".repeat(n - head.length);

test.describe("Root publishes apps and the teams download them (#241)", () => {
  test.describe.configure({ timeout: 120_000 });

  test.beforeAll(async () => {
    test.setTimeout(120_000);

    ground.selling = await team(SELLING, `E2E Apps Selling ${SUFFIX}`, `VJS${SUFFIX}`);
    ground.warehouse = await team(WAREHOUSE, `E2E Apps Warehouse ${SUFFIX}`, `VJW${SUFFIX}`);
    ground.adminTeam = await team("TEAM_TYPE_ADMIN", `E2E Apps Admin Team ${SUFFIX}`, `VJA${SUFFIX}`);
    ground.otherSelling = await team(SELLING, `E2E Apps Other Selling ${SUFFIX}`, `VJO${SUFFIX}`);

    ground.people = {
      administrator: await person(ROOT_TEAM, "adm", "ROLE_ADMINISTRATOR"),
      cs: await person(ground.selling, "cs", "ROLE_SELLING_CS"),
      staff: await person(ground.warehouse, "wh", "ROLE_WAREHOUSE_STAFF"),
      monitor: await person(ground.adminTeam, "mon", "ROLE_ADMIN_OWNER"),
      outsider: await person(ground.otherSelling, "out", "ROLE_SELLING_OWNER"),
    };

    // Who a version names as its uploader: Root's own name.
    ground.rootName = String((await asRoot("user.v1.UserService/ProfileDetail", {})).user.name ?? "");
    expect(ground.rootName, "root's name").not.toBe("");
  });

  // ── thens 1–2 ──────────────────────────────────────────────────────────────────────────────────────────────────────

  test("Root publishes an app with the team types it is shown to", async () => {
    await test.step("then: the name is trimmed, shown to Selling · Warehouse, no version yet", async () => {
      const res = await ok(await root(), `${APP}/AppCreate`, {
        name: ` ${EXTENSION} `,
        description: "Unzip it.\nLoad it unpacked on chrome://extensions.",
        showTo: [WAREHOUSE, SELLING],
      });
      const app = res.app as Json;
      ground.extension = String(app.id);

      expect(app.name).toBe(EXTENSION);
      expect(app.description).toBe("Unzip it.\nLoad it unpacked on chrome://extensions.");
      // Always ROOT, SELLING, WAREHOUSE in that order, whatever order they were sent in.
      expect(app.showTo).toEqual([SELLING, WAREHOUSE]);
      expect(app.latestVersion, "no latest_version").toBeUndefined();
      expect(num(app.versionCount)).toBe(0);

      // Root's list reads it the same.
      const listed = await rootApp(ground.extension, EXTENSION);
      expect(listed?.name).toBe(EXTENSION);
      expect(listed?.showTo).toEqual([SELLING, WAREHOUSE]);
      expect(listed?.latestVersion).toBeUndefined();
      expect(num(listed?.versionCount)).toBe(0);
    });

    await test.step("then: a name taken in another case is ALREADY_EXISTS", async () => {
      const foo = await publish(`Foo ${SUFFIX}`, [ROOT]);
      await refusedAs(await root(), `${APP}/AppCreate`, { name: `foo ${SUFFIX}`, showTo: [SELLING] }, "already_exists", "nameTaken");

      // Still the one app of that name.
      const { items } = await appList(await root(), ROOT_TEAM, `foo ${SUFFIX}`);
      expect(items.map((a) => String(a.id))).toEqual([foo]);
      expect(namesOf(items)).toEqual([`Foo ${SUFFIX}`]);
    });
  });

  // ── then 3 ─────────────────────────────────────────────────────────────────────────────────────────────────────────

  test("only Root manages the apps", async () => {
    const TOKEN = `guard${SUFFIX}`;
    const guarded = await publish(`Guarded Kit ${TOKEN}`, [ROOT, SELLING]);
    const version = await addVersion(guarded, "1.0");
    // A confirmed app file no version holds yet — what a refused AppVersionCreate names.
    const spare = await appFile(zipOf(`spare ${TOKEN}`));
    const before = await rootApp(guarded, TOKEN);
    expect(num(before?.versionCount)).toBe(1);

    await test.step("then: the Administrator and every other team's member are refused the 5 writes, nothing written", async () => {
      const p = ground.people;
      const callers: [string, Person][] = [
        ["the root team's Administrator", p.administrator],
        ["a selling CS", p.cs],
        ["warehouse staff", p.staff],
        ["the admin team's owner", p.monitor],
        ["a non-member (another selling team's owner)", p.outsider],
      ];
      for (const [who, caller] of callers) {
        const tag = caller.username;
        await refused(caller.token, `${APP}/AppCreate`, { name: `Refused Kit ${tag} ${TOKEN}`, showTo: [SELLING] }, "permission_denied", `${who} · AppCreate`);
        await refused(
          caller.token,
          `${APP}/AppUpdate`,
          { appId: guarded, name: `Renamed Kit ${tag} ${TOKEN}`, showTo: [WAREHOUSE] },
          "permission_denied",
          `${who} · AppUpdate`,
        );
        await refused(
          caller.token,
          `${APP}/AppVersionCreate`,
          { appId: guarded, version: "9.9.9", documentId: spare.id },
          "permission_denied",
          `${who} · AppVersionCreate`,
        );
        await refused(caller.token, `${APP}/AppVersionDelete`, { versionId: version.id }, "permission_denied", `${who} · AppVersionDelete`);
        await refused(caller.token, `${APP}/AppDelete`, { appId: guarded }, "permission_denied", `${who} · AppDelete`);
      }
      // The non-member reads the selling team's apps no more than it writes them.
      await refused(p.outsider.token, `${APP}/AppList`, { teamId: ground.selling, q: "", page: { page: 1, limit: 20 } }, "permission_denied", "a non-member · AppList(the selling team)");

      // Nothing written: the one app, as it was — no new app, no rename, no tick moved, its one version.
      const { items } = await appList(await root(), ROOT_TEAM, TOKEN);
      expect(namesOf(items)).toEqual([`Guarded Kit ${TOKEN}`]);
      expect(items[0]!.showTo).toEqual([ROOT, SELLING]);
      expect(num(items[0]!.versionCount)).toBe(1);
      expect(String(items[0]!.latestVersion?.id)).toBe(version.id);
      const history = await ok(await root(), `${APP}/AppVersionList`, { teamId: ROOT_TEAM, appId: guarded, page: { page: 1, limit: 20 } });
      expect((history.items as Json[]).map((v) => v.version)).toEqual(["1.0"]);
      // …and both files still stored: the version's and the spare the refused creates named.
      expect((await rootLink(version.documentId)).status, "the version's file").toBe(200);
      expect((await rootLink(spare.id)).status, "the spare file").toBe(200);
      const link = await ok(await root(), `${APP}/AppVersionDownloadUrl`, { teamId: ROOT_TEAM, versionId: version.id });
      expect((await fetched(link.url)).bytes.equals(version.bytes)).toBe(true);
    });
  });

  // ── thens 4–6 ──────────────────────────────────────────────────────────────────────────────────────────────────────

  test("Root uploads a version of an app", async () => {
    await test.step("then: the version carries the file's name, size and uploader; it is the app's latest, count 1", async () => {
      const appId = await extension();
      const bytes = zipOf(`San Warehouse Extension 1.0.0 ${SUFFIX}`);
      const doc = await appFile(bytes);
      expect(num(doc.sizeBytes)).toBe(bytes.length);
      const since = nowUnix();
      const res = await ok(await root(), `${APP}/AppVersionCreate`, { appId, version: "1.0.0", note: "First release", documentId: doc.id });
      const v = res.version as Json;
      ground.v100 = { id: String(v.id), documentId: doc.id, bytes };

      expect(String(v.appId)).toBe(appId);
      expect(v.version).toBe("1.0.0");
      expect(v.note).toBe("First release");
      expect(v.filename).toBe(EXTENSION_FILE);
      expect(num(v.sizeBytes)).toBe(bytes.length);
      expect(String(v.uploadedByUserId)).toBe(ROOT_USER_ID);
      expect(v.uploadedByName).toBe(ground.rootName);
      expect(num(v.uploadedAtUnix)).toBeGreaterThanOrEqual(since - 120);
      expect(num(v.uploadedAtUnix)).toBeLessThanOrEqual(nowUnix() + 120);

      const app = await rootApp(appId, EXTENSION);
      expect(app?.latestVersion?.id, "latest_version").toBe(v.id);
      expect(app?.latestVersion?.version).toBe("1.0.0");
      expect(app?.latestVersion?.filename).toBe(EXTENSION_FILE);
      expect(num(app?.latestVersion?.sizeBytes)).toBe(bytes.length);
      expect(app?.latestVersion?.uploadedByName).toBe(ground.rootName);
      expect(num(app?.versionCount)).toBe(1);
    });

    const TOKEN = `vrule${SUFFIX}`;
    const rules = await publish(`Version Rules Kit ${TOKEN}`, [ROOT]);

    await test.step("then: an order receipt's document is INVALID_ARGUMENT, the receipt untouched", async () => {
      // The selling CS's own receipt, a private ORDER_RECEIPT of its team.
      const receiptBytes = Buffer.from(`%PDF-1.4\n% receipt ${TOKEN}\n%%EOF\n`, "utf8");
      const receipt = await upload(ground.people.cs.token, ground.selling, ORDER_RECEIPT, "resi.pdf", "application/pdf", receiptBytes);

      await refusedAs(await root(), `${APP}/AppVersionCreate`, { appId: rules, version: "1.0", documentId: receipt.id }, "invalid_argument", "fileNotConfirmed");

      // The receipt untouched: its team still opens it, the same bytes under its own name.
      const link = await ok(ground.people.cs.token, `${DOC}/GetDownloadUrl`, { teamId: ground.selling, documentId: receipt.id });
      const got = await fetched(link.url);
      expect(got.status).toBe(200);
      expect(got.bytes.equals(receiptBytes), "the receipt's bytes").toBe(true);
      // …and no version was recorded.
      const app = await rootApp(rules, TOKEN);
      expect(app?.latestVersion).toBeUndefined();
      expect(num(app?.versionCount)).toBe(0);
    });

    await test.step("then: a version text in another case or a file already a version is ALREADY_EXISTS", async () => {
      const first = await addVersion(rules, "v1.0");

      // V1.0 against v1.0: refused, and the new upload's document deleted with its bytes.
      const second = await appFile(zipOf(`second ${TOKEN}`));
      const secondLink = await ok(await root(), `${DOC}/GetDownloadUrl`, { teamId: ROOT_TEAM, documentId: second.id });
      expect((await fetched(secondLink.url)).status, "the new upload before").toBe(200);
      await refusedAs(await root(), `${APP}/AppVersionCreate`, { appId: rules, version: "V1.0", documentId: second.id }, "already_exists", "versionTaken", "V1.0");
      const gone = await rootLink(second.id);
      expect(gone.json.code, `the new upload's document: ${JSON.stringify(gone.json)}`).toBe("not_found");
      expect((await fetched(secondLink.url)).status, "the new upload's bytes").toBe(404);

      // The file v1.0 holds, sent again under another text: refused, and that file stays.
      await refusedAs(await root(), `${APP}/AppVersionCreate`, { appId: rules, version: "2.0", documentId: first.documentId }, "already_exists", "fileTaken", "the same file");
      expect((await rootLink(first.documentId)).status, "v1.0's file").toBe(200);
      const link = await ok(await root(), `${APP}/AppVersionDownloadUrl`, { teamId: ROOT_TEAM, versionId: first.id });
      const got = await fetched(link.url);
      expect(got.status).toBe(200);
      expect(got.bytes.equals(first.bytes), "v1.0's bytes").toBe(true);

      // Still the one version.
      const app = await rootApp(rules, TOKEN);
      expect(num(app?.versionCount)).toBe(1);
      expect(String(app?.latestVersion?.id)).toBe(first.id);
      const history = await ok(await root(), `${APP}/AppVersionList`, { teamId: ROOT_TEAM, appId: rules, page: { page: 1, limit: 20 } });
      expect((history.items as Json[]).map((v) => v.version)).toEqual(["v1.0"]);
    });
  });

  // ── thens 7–11 ─────────────────────────────────────────────────────────────────────────────────────────────────────

  test("each team sees the apps shown to its type", async () => {
    const TOKEN = `vis${SUFFIX}`;
    // The draft first, so it heads Root's list for having no version — not for being the newest made.
    const draft = await publish(`Draft Kit ${TOKEN}`, [ROOT, SELLING, WAREHOUSE]);
    const depot = await publish(`Depot Kit ${TOKEN}`, [WAREHOUSE]);
    const office = await publish(`Head Office Kit ${TOKEN}`, [ROOT]);
    const everyone = await publish(`Everyone Kit ${TOKEN}`, [ROOT, SELLING, WAREHOUSE]);
    const seller = await publish(`Seller Kit ${TOKEN}`, [SELLING]);
    await addVersion(depot, "1.0");
    await addVersion(office, "1.0");
    const everyoneV = await addVersion(everyone, "1.0");
    await addVersion(seller, "1.0");
    const sellerNewest = await addVersion(seller, "1.1", "the newest");
    // Newest version first: Seller (1.1) · Everyone · Head Office · Depot; the draft has none.
    const p = ground.people;

    await test.step("then: a selling CS lists only the Selling-ticked apps with a version, each with its newest", async () => {
      const { items } = await appList(p.cs.token, ground.selling, TOKEN);
      expect(namesOf(items)).toEqual([`Seller Kit ${TOKEN}`, `Everyone Kit ${TOKEN}`]);
      const s = appIn(items, seller)!;
      expect(s.latestVersion?.version).toBe("1.1");
      expect(String(s.latestVersion?.id)).toBe(sellerNewest.id);
      expect(s.latestVersion?.uploadedByName).toBe(ground.rootName);
      expect(s.latestVersion?.uploadedAtUnix).toBe(sellerNewest.version.uploadedAtUnix);
      expect(num(s.versionCount)).toBe(2);
      const e = appIn(items, everyone)!;
      expect(e.latestVersion?.version).toBe("1.0");
      expect(e.latestVersion?.uploadedByName).toBe(ground.rootName);
      expect(e.latestVersion?.uploadedAtUnix).toBe(everyoneV.version.uploadedAtUnix);

      // Every app the team lists, whoever made it: ticked Selling — and each uploaded one with a version. The built-in
      // Agen AI (MCP) leads the list WITHOUT one (#365, the-mcp-is-a-built-in-app).
      const whole = (await appList(p.cs.token, ground.selling)).items;
      theMcpLeads(whole, "a selling CS");
      for (const app of whole) {
        expect(app.showTo, `${app.name}'s ticks`).toContain(SELLING);
        if (!isConnector(app)) expect(app.latestVersion, `${app.name}'s newest version`).toBeDefined();
      }
    });

    await test.step("then: warehouse staff list only the Warehouse-ticked apps; a Selling-only app is NOT_FOUND", async () => {
      const { items } = await appList(p.staff.token, ground.warehouse, TOKEN);
      expect(namesOf(items)).toEqual([`Everyone Kit ${TOKEN}`, `Depot Kit ${TOKEN}`]);
      const staffWhole = (await appList(p.staff.token, ground.warehouse)).items;
      theMcpLeads(staffWhole, "warehouse staff");
      for (const app of staffWhole) {
        expect(app.showTo, `${app.name}'s ticks`).toContain(WAREHOUSE);
        if (!isConnector(app)) expect(app.latestVersion, `${app.name}'s newest version`).toBeDefined();
      }

      await refused(p.staff.token, `${APP}/AppVersionList`, { teamId: ground.warehouse, appId: seller, page: { page: 1, limit: 20 } }, "not_found", "AppVersionList(Seller Kit)");
      await refused(p.staff.token, `${APP}/AppVersionDownloadUrl`, { teamId: ground.warehouse, versionId: sellerNewest.id }, "not_found", "AppVersionDownloadUrl(Seller Kit 1.1)");
      // The same reads of an app it is shown are answered.
      await ok(p.staff.token, `${APP}/AppVersionList`, { teamId: ground.warehouse, appId: everyone, page: { page: 1, limit: 20 } });
      await ok(p.staff.token, `${APP}/AppVersionDownloadUrl`, { teamId: ground.warehouse, versionId: everyoneV.id });
    });

    await test.step("then: Root lists every app, version-less first; the Administrator only Root-ticked apps with a version", async () => {
      const mine = await appList(await root(), ROOT_TEAM, TOKEN);
      expect(namesOf(mine.items)).toEqual([
        `Draft Kit ${TOKEN}`,
        `Seller Kit ${TOKEN}`,
        `Everyone Kit ${TOKEN}`,
        `Head Office Kit ${TOKEN}`,
        `Depot Kit ${TOKEN}`,
      ]);
      expect(appIn(mine.items, draft)?.latestVersion).toBeUndefined();
      expect(num(appIn(mine.items, draft)?.versionCount)).toBe(0);
      expect(num(mine.pageInfo.totalItems)).toBe(5);
      // Over Root's whole list: no app with a version comes before one without.
      const rootWhole = (await appList(await root(), ROOT_TEAM)).items;
      theMcpLeads(rootWhole, "Root");
      let versioned = false;
      for (const app of rootWhole) {
        if (app.latestVersion) versioned = true;
        else expect(versioned, `${app.name} (no version) after an app with one`).toBe(false);
      }

      const theirs = await appList(p.administrator.token, ROOT_TEAM, TOKEN);
      expect(namesOf(theirs.items)).toEqual([`Everyone Kit ${TOKEN}`, `Head Office Kit ${TOKEN}`]);
      const adminWhole = (await appList(p.administrator.token, ROOT_TEAM)).items;
      theMcpLeads(adminWhole, "the root team's Administrator");
      for (const app of adminWhole) {
        expect(app.showTo, `${app.name}'s ticks`).toContain(ROOT);
        if (!isConnector(app)) expect(app.latestVersion, `${app.name}'s newest version`).toBeDefined();
      }
    });

    await test.step("then: Root acting in a selling team lists exactly that team's apps", async () => {
      const asRootThere = await appList(await root(), ground.selling, TOKEN);
      const asTeam = await appList(p.cs.token, ground.selling, TOKEN);
      expect(asRootThere).toEqual(asTeam);
      expect(namesOf(asRootThere.items)).toEqual([`Seller Kit ${TOKEN}`, `Everyone Kit ${TOKEN}`]);
      expect(await appList(await root(), ground.selling)).toEqual(await appList(p.cs.token, ground.selling));
    });

    await test.step("then: the admin team's owner is PERMISSION_DENIED in its own team and a selling team's", async () => {
      const page = { page: 1, limit: 20 };
      await refused(p.monitor.token, `${APP}/AppList`, { teamId: ground.adminTeam, q: "", page }, "permission_denied", "AppList(its own team)");
      await refused(p.monitor.token, `${APP}/AppList`, { teamId: ground.selling, q: "", page }, "permission_denied", "AppList(a selling team)");
    });
  });

  // ── thens 12–13 ────────────────────────────────────────────────────────────────────────────────────────────────────

  test("a team downloads an app's version", async () => {
    const appId = await extension();
    const v100 = await extensionV100();
    const p = ground.people;
    let handedOut = "";

    await test.step("then: a selling CS gets a link named '<app name>-1.0.0.zip', expiring ~15 min later", async () => {
      const asked = nowUnix();
      const res = await ok(p.cs.token, `${APP}/AppVersionDownloadUrl`, { teamId: ground.selling, versionId: v100.id });
      handedOut = String(res.url);
      expect(handedOut).not.toBe("");
      const ttl = num(res.expiresAtUnix) - asked;
      expect(ttl, "seconds until the link expires").toBeGreaterThanOrEqual(15 * 60 - 120);
      expect(ttl, "seconds until the link expires").toBeLessThanOrEqual(15 * 60 + 120);

      // The link names the download, and the storage answers it under that name with the uploaded bytes.
      const got = await fetched(handedOut);
      expect(got.status).toBe(200);
      expect(got.name, "the download's name").toBe(`${EXTENSION}-1.0.0.zip`);
      expect(got.bytes.equals(v100.bytes), "the file's bytes").toBe(true);
    });

    await test.step("then: with the Selling tick off the selling team lists it no more and its link is NOT_FOUND", async () => {
      const app = await rootApp(appId, EXTENSION);
      await ok(await root(), `${APP}/AppUpdate`, { appId, name: app?.name, description: app?.description ?? "", showTo: [WAREHOUSE] });

      expect(namesOf((await appList(p.cs.token, ground.selling, EXTENSION)).items)).toEqual([]);
      await refused(p.cs.token, `${APP}/AppVersionDownloadUrl`, { teamId: ground.selling, versionId: v100.id }, "not_found", "the selling CS's link");
      await refused(p.cs.token, `${APP}/AppVersionList`, { teamId: ground.selling, appId, page: { page: 1, limit: 20 } }, "not_found", "the selling CS's history");
      // The warehouse keeps its tick, and its link.
      expect(namesOf((await appList(p.staff.token, ground.warehouse, EXTENSION)).items)).toEqual([EXTENSION]);
      await ok(p.staff.token, `${APP}/AppVersionDownloadUrl`, { teamId: ground.warehouse, versionId: v100.id });
      // A link already handed out lives out its few minutes (the decision's *a change of ticks* row).
      expect((await fetched(handedOut)).status, "the link handed out before").toBe(200);
    });
  });

  // ── thens 14–15 ────────────────────────────────────────────────────────────────────────────────────────────────────

  test("Root deletes stale versions and apps", async () => {
    const p = ground.people;

    await test.step("then: deleting the newest makes the one before latest; deleting the only one hides the app from the teams", async () => {
      const TOKEN = `stale${SUFFIX}`;
      const app = await publish(`Stale Kit ${TOKEN}`, [SELLING, WAREHOUSE]);
      const older = await addVersion(app, "1.0");
      const newest = await addVersion(app, "1.1");
      expect(num((await rootApp(app, TOKEN))?.versionCount)).toBe(2);
      const newestLink = String((await ok(await root(), `${APP}/AppVersionDownloadUrl`, { teamId: ROOT_TEAM, versionId: newest.id })).url);

      await ok(await root(), `${APP}/AppVersionDelete`, { versionId: newest.id });
      const after = await rootApp(app, TOKEN);
      expect(String(after?.latestVersion?.id), "latest_version").toBe(older.id);
      expect(after?.latestVersion?.version).toBe("1.0");
      expect(num(after?.versionCount)).toBe(1);
      // The deleted version's file is gone — its document and its bytes.
      expect((await rootLink(newest.documentId)).json.code, "the deleted version's document").toBe("not_found");
      expect((await fetched(newestLink)).status, "the deleted version's bytes").toBe(404);
      await refusedAs(await root(), `${APP}/AppVersionDownloadUrl`, { teamId: ROOT_TEAM, versionId: newest.id }, "not_found", "versionNotFound", "the deleted version's link");
      // The selling team sees 1.0 as the newest now.
      expect(appIn((await appList(p.cs.token, ground.selling, TOKEN)).items, app)?.latestVersion?.version).toBe("1.0");

      // Deleting the only version: no team sees the app; Root still does, with no version.
      await ok(await root(), `${APP}/AppVersionDelete`, { versionId: older.id });
      expect(namesOf((await appList(p.cs.token, ground.selling, TOKEN)).items)).toEqual([]);
      expect(namesOf((await appList(p.staff.token, ground.warehouse, TOKEN)).items)).toEqual([]);
      await refused(p.cs.token, `${APP}/AppVersionList`, { teamId: ground.selling, appId: app, page: { page: 1, limit: 20 } }, "not_found", "the selling CS's history");
      const rootSees = await rootApp(app, TOKEN);
      expect(rootSees?.name).toBe(`Stale Kit ${TOKEN}`);
      expect(rootSees?.latestVersion).toBeUndefined();
      expect(num(rootSees?.versionCount)).toBe(0);
      expect((await rootLink(older.documentId)).json.code, "the last version's document").toBe("not_found");
    });

    await test.step("then: AppDelete takes the app, its versions and every file; the history reads newest first with page info", async () => {
      const TOKEN = `gone${SUFFIX}`;
      const app = await publish(`Retired Kit ${TOKEN}`, [SELLING]);
      const versions = [await addVersion(app, "1.0"), await addVersion(app, "1.1"), await addVersion(app, "1.2")];

      // The history, newest first, two to a page.
      const first = await ok(p.cs.token, `${APP}/AppVersionList`, { teamId: ground.selling, appId: app, page: { page: 1, limit: 2 } });
      expect((first.items as Json[]).map((v) => v.version)).toEqual(["1.2", "1.1"]);
      expect({ current: num(first.pageInfo?.currentPage), pages: num(first.pageInfo?.totalPage), total: num(first.pageInfo?.totalItems) }).toEqual({
        current: 1,
        pages: 2,
        total: 3,
      });
      const second = await ok(p.cs.token, `${APP}/AppVersionList`, { teamId: ground.selling, appId: app, page: { page: 2, limit: 2 } });
      expect((second.items as Json[]).map((v) => v.version)).toEqual(["1.0"]);
      expect(num(second.pageInfo?.currentPage)).toBe(2);
      expect((first.items as Json[])[0]!.uploadedByName).toBe(ground.rootName);

      const links: string[] = [];
      for (const v of versions) {
        links.push(String((await ok(await root(), `${APP}/AppVersionDownloadUrl`, { teamId: ROOT_TEAM, versionId: v.id })).url));
      }

      await ok(await root(), `${APP}/AppDelete`, { appId: app });

      expect(namesOf((await appList(await root(), ROOT_TEAM, TOKEN)).items), "Root's list").toEqual([]);
      expect(namesOf((await appList(p.cs.token, ground.selling, TOKEN)).items), "the selling team's list").toEqual([]);
      await refused(await root(), `${APP}/AppVersionList`, { teamId: ROOT_TEAM, appId: app, page: { page: 1, limit: 20 } }, "not_found", "the history");
      for (const [i, v] of versions.entries()) {
        await refused(await root(), `${APP}/AppVersionDownloadUrl`, { teamId: ROOT_TEAM, versionId: v.id }, "not_found", `version ${v.version}'s link`);
        expect((await rootLink(v.documentId)).json.code, `version ${v.version}'s document`).toBe("not_found");
        expect((await fetched(links[i]!)).status, `version ${v.version}'s bytes`).toBe(404);
      }
      await refusedAs(await root(), `${APP}/AppDelete`, { appId: app }, "not_found", "appNotFound", "deleting it again");
    });
  });

  // ── #365: the built-in connector ───────────────────────────────────────────────────────────────────────────────────
  // the-mcp-is-a-built-in-app (owner A, 2026-12-11): Agen AI (MCP) is made by app_service's migration 00003 under the
  // key `mcp` — never deleted, no version ever uploaded to it; Root may still edit it as any app (not changed here: other
  // specs on the worker's database read it).

  test("the built-in Agen AI (MCP) is never deleted and takes no version (#365)", async () => {
    const mcp = (await appList(await root(), ROOT_TEAM)).items.find((a) => a.key === "mcp");
    expect(mcp, "the MCP app on Root's list").toBeDefined();
    const id = String(mcp!.id);

    await test.step("then: AppDelete on it is FAILED_PRECONDITION and it stays", async () => {
      await refusedAs(await root(), `${APP}/AppDelete`, { appId: id }, "failed_precondition", "connectorKept", "AppDelete(Agen AI (MCP))");
      expect((await appList(await root(), ROOT_TEAM)).items.filter((a) => String(a.id) === id)).toHaveLength(1);
    });

    await test.step("then: a version uploaded to it is FAILED_PRECONDITION, the upload's document deleted, its history empty", async () => {
      const doc = await appFile(zipOf(`mcp version ${SUFFIX}`));
      await refusedAs(await root(), `${APP}/AppVersionCreate`, { appId: id, version: "1.0", documentId: doc.id }, "failed_precondition", "connectorNoVersions", "AppVersionCreate(Agen AI (MCP))");
      const gone = await rootLink(doc.id);
      expect(gone.json.code, `the refused upload's document: ${JSON.stringify(gone.json)}`).toBe("not_found");
      const history = await ok(await root(), `${APP}/AppVersionList`, { teamId: ROOT_TEAM, appId: id, page: { page: 1, limit: 20 } });
      expect(history.items ?? []).toEqual([]);
      const after = await rootApp(id, "Agen AI");
      expect([after?.latestVersion, num(after?.versionCount)]).toEqual([undefined, 0]);
    });

    await test.step("then: a selling CS and warehouse staff read it with AppGet — its guide, no version", async () => {
      for (const [who, token, team] of [
        ["a selling CS", ground.people.cs.token, ground.selling],
        ["warehouse staff", ground.people.staff.token, ground.warehouse],
      ] as const) {
        const got = await appGet(token, team, id);
        expect(got.status, `${who}: ${JSON.stringify(got.json)}`).toBe(200);
        const app = got.json.app as Json;
        expect([app.key, app.kind, app.name], who).toEqual(["mcp", "APP_KIND_CONNECTOR", "Agen AI (MCP)"]);
        expect(app.latestVersion, who).toBeUndefined();
        expect(String(app.usage ?? "").length, `${who}: its Cara pakai`).toBeGreaterThan(0);
      }
    });
  });

  // ── then 16 ────────────────────────────────────────────────────────────────────────────────────────────────────────

  test("an app file may be 50 MiB, every other file 15 MiB", async () => {
    await test.step("then: Root's 50 MiB app file in team 1 is accepted, 50 MiB + 1 refused, a 15 MiB + 1 receipt still refused", async () => {
      // The declared size is checked before a byte is sent — no bytes are uploaded here.
      const ask = (resourceType: string, sizeBytes: number, token: string, teamId = ROOT_TEAM) =>
        send(token, `${DOC}/RequestUpload`, {
          teamId,
          resourceType,
          contentType: resourceType === APP_FILE ? "application/zip" : "application/pdf",
          sizeBytes: String(sizeBytes),
          filename: resourceType === APP_FILE ? `cap-${SUFFIX}.zip` : `cap-${SUFFIX}.pdf`,
        });
      const rootToken = await root();

      const fifty = await ask(APP_FILE, 50 * MiB, rootToken);
      expect(fifty.status, `50 MiB: ${JSON.stringify(fifty.json)}`).toBe(200);
      expect(fifty.json.uploadUrl).toBeTruthy();
      expect(fifty.json.uploadToken).toBeTruthy();

      const over = await ask(APP_FILE, 50 * MiB + 1, rootToken);
      expect(over.json.code, `50 MiB + 1: ${JSON.stringify(over.json)}`).toBe("invalid_argument");

      const receipt = await ask(ORDER_RECEIPT, 15 * MiB + 1, rootToken);
      expect(receipt.json.code, `a receipt of 15 MiB + 1: ${JSON.stringify(receipt.json)}`).toBe("invalid_argument");
      const receiptAtCap = await ask(ORDER_RECEIPT, 15 * MiB, rootToken);
      expect(receiptAtCap.status, `a receipt of 15 MiB: ${JSON.stringify(receiptAtCap.json)}`).toBe(200);

      // Only Root, in the root team, asks for an app file at all.
      const administrator = await ask(APP_FILE, 1024, ground.people.administrator.token);
      expect(administrator.json.code, `the Administrator: ${JSON.stringify(administrator.json)}`).toBe("permission_denied");
      const elsewhere = await ask(APP_FILE, 1024, rootToken, ground.selling);
      expect(elsewhere.json.code, `Root in a selling team: ${JSON.stringify(elsewhere.json)}`).toBe("permission_denied");
    });
  });

  // ── #250 — the icon, the guide and AppGet (the ground above) ───────────────────────────────────────────────────────

  test.describe("app icon, guide and AppGet (#250)", () => {
    // ── then 1 ───────────────────────────────────────────────────────────────────────────────────────────────────────

    test("Root uploads an app icon: a PNG, JPEG or WebP up to 1 MiB", async () => {
      const p = ground.people;
      // The declared type and size are checked before a byte is sent.
      const ask = (token: string, contentType: string, sizeBytes: number, teamId = ROOT_TEAM) =>
        send(token, `${DOC}/RequestUpload`, { teamId, resourceType: APP_ICON, contentType, sizeBytes: String(sizeBytes), filename: `ikon-${SUFFIX}.png` });
      const said = (res: { status: number; json: Json }) => `${res.status} ${JSON.stringify(res.json)}`;
      /** PUT `bytes` as a declared PNG icon and confirm it — the ConfirmUpload answer. */
      const landed = async (bytes: Buffer, declared = bytes.length) => {
        const asked = await ask(await root(), "image/png", declared);
        expect(asked.status, `RequestUpload: ${said(asked)}`).toBe(200);
        const put = await fetch(asked.json.uploadUrl, { method: asked.json.method, headers: asked.json.headers ?? {}, body: bytes });
        expect(put.status, "PUT").toBeLessThan(300);

        return send(await root(), `${DOC}/ConfirmUpload`, { uploadToken: asked.json.uploadToken });
      };

      await test.step("then: Root's 1 MiB PNG in team 1 is accepted, 1 MiB + 1 is INVALID_ARGUMENT; a JPEG and a WebP are accepted", async () => {
        const rootToken = await root();
        const atCap = await ask(rootToken, "image/png", MiB);
        expect(atCap.status, `1 MiB: ${said(atCap)}`).toBe(200);
        expect(atCap.json.uploadUrl).toBeTruthy();
        expect(atCap.json.uploadToken).toBeTruthy();
        const over = await ask(rootToken, "image/png", MiB + 1);
        expect(over.json.code, `1 MiB + 1: ${said(over)}`).toBe("invalid_argument");
        for (const type of ["image/jpeg", "image/webp"]) {
          const res = await ask(rootToken, type, 1024);
          expect(res.status, `${type}: ${said(res)}`).toBe(200);
        }
      });

      await test.step("then: the root team's Administrator and a selling team are PERMISSION_DENIED", async () => {
        const callers: [string, string, string][] = [
          ["the root team's Administrator", p.administrator.token, ROOT_TEAM],
          ["Root in a selling team", await root(), ground.selling],
          ["a selling CS in its team", p.cs.token, ground.selling],
          ["a selling owner in its team", p.outsider.token, ground.otherSelling],
        ];
        for (const [who, token, teamId] of callers) {
          const res = await ask(token, "image/png", 1024, teamId);
          expect(res.json.code, `${who}: ${said(res)}`).toBe("permission_denied");
        }
      });

      await test.step("then: a GIF is INVALID_ARGUMENT; a zip PUT as image/png is refused at ConfirmUpload", async () => {
        const gif = await ask(await root(), "image/gif", 1024);
        expect(gif.json.code, `image/gif: ${said(gif)}`).toBe("invalid_argument");

        // The declared type passes; the bytes that land are a zip.
        const zip = await landed(zipOf(`not an icon ${SUFFIX}`));
        expect(zip.status, `ConfirmUpload of a zip: ${said(zip)}`).not.toBe(200);
        expect(zip.json.code, `ConfirmUpload of a zip: ${said(zip)}`).toBeTruthy();
        expect(zip.json.document, "no document").toBeUndefined();
      });

      await test.step("then: a PNG that lands over 1 MiB is refused at ConfirmUpload", async () => {
        // Declared at the cap; PUT one byte more — a real PNG's head, so only its size is wrong.
        const big = await landed(Buffer.concat([RED_PNG, Buffer.alloc(MiB + 1 - RED_PNG.length)]), MiB);
        expect(big.status, `ConfirmUpload of 1 MiB + 1: ${said(big)}`).not.toBe(200);
        expect(big.json.code, `ConfirmUpload of 1 MiB + 1: ${said(big)}`).toBe("invalid_argument");
      });
    });

    // ── then 2 ───────────────────────────────────────────────────────────────────────────────────────────────────────

    test("an app's icon is a public image named in AppCreate", async () => {
      const TOKEN = `ipub${SUFFIX}`;
      let icon: Json = {};

      await test.step("then: the confirmed icon has a public URL with no signature, open to anyone holding it", async () => {
        icon = await appIcon(RED_PNG, "ikon.png");
        expect(icon.resourceType).toBe(APP_ICON);
        expect(icon.mimeType).toBe("image/png");
        const url = String(icon.publicUrl ?? "");
        expect(url, "public_url").not.toBe("");
        // No signature: nothing rides on the link — no query, no expiry.
        expect(new URL(url).search, "the public URL's query").toBe("");
        // Opened by a fetch that signs in as nobody: the PNG Root uploaded.
        await iconServes(icon, RED_PNG, "the icon");
        // Root's read of the document says the same: public, that URL, never expiring.
        const link = await ok(await root(), `${DOC}/GetDownloadUrl`, { teamId: ROOT_TEAM, documentId: icon.id });
        expect(link.public, "public").toBe(true);
        expect(link.url).toBe(url);
        expect(num(link.expiresAtUnix)).toBe(0);
      });

      await test.step("then: AppCreate with the icon sets icon_url to that URL; the list rows carry icon_url and no usage", async () => {
        const made = await createApp({ name: `Icon Kit ${TOKEN}`, description: "With an icon.", showTo: [ROOT], usage: GUIDE, iconDocumentId: icon.id });
        expect(made.iconUrl, "AppCreate's icon_url").toBe(icon.publicUrl);
        const plain = await createApp({ name: `Plain Kit ${TOKEN}`, showTo: [ROOT] });
        expect(plain.iconUrl ?? "", "an app with no icon").toBe("");

        const { items } = await appList(await root(), ROOT_TEAM, TOKEN);
        const row = appIn(items, String(made.id));
        expect(row?.iconUrl, "the row's icon_url").toBe(icon.publicUrl);
        expect(row?.usage ?? "", "the row's usage").toBe("");
        expect(appIn(items, String(plain.id))?.iconUrl ?? "", "the plain row's icon_url").toBe("");
        // No row of Root's whole list carries a guide.
        for (const app of (await appList(await root(), ROOT_TEAM)).items) {
          expect(app.usage ?? "", `${app.name}'s usage in the list`).toBe("");
        }
        // The guide is the app's: AppGet reads it as typed.
        const got = await rootGet(String(made.id));
        expect(got.usage, "AppGet's usage").toBe(GUIDE);
        expect(got.iconUrl).toBe(icon.publicUrl);
      });
    });

    // ── then 3 ───────────────────────────────────────────────────────────────────────────────────────────────────────

    test("an icon must be a confirmed app icon no other app holds", async () => {
      const TOKEN = `irule${SUFFIX}`;
      const own = await appIcon(RED_PNG, "milik.png");
      const target = await createApp({ name: `Icon Rules Kit ${TOKEN}`, description: "Kept.", showTo: [ROOT], usage: GUIDE, iconDocumentId: own.id });
      const targetId = String(target.id);
      const before = await rootGet(targetId);
      expect(before.iconUrl).toBe(own.publicUrl);

      await test.step("then: an app file, a pending upload or an unknown id as the icon is INVALID_ARGUMENT, nothing written", async () => {
        const file = await appFile(zipOf(`icon rules ${TOKEN}`));
        const bad: [string, string][] = [
          ["an app file", file.id],
          ["a pending upload", await pendingIcon()],
          ["an unknown id", `e2e-no-such-icon-${SUFFIX}`],
        ];
        for (const [what, id] of bad) {
          await refusedAs(await root(), `${APP}/AppCreate`, { name: `Refused Icon Kit ${TOKEN}`, showTo: [ROOT], iconDocumentId: id }, "invalid_argument", "iconNotConfirmed", `AppCreate with ${what}`);
          await refused(
            await root(),
            `${APP}/AppUpdate`,
            { appId: targetId, name: `Renamed Icon Kit ${TOKEN}`, description: "Changed.", showTo: [SELLING], usage: "Changed.", iconDocumentId: id },
            "invalid_argument",
            `AppUpdate with ${what}`,
          );
        }
        // Nothing written: no new app; the target as it was, its own icon still served; the app file still stored.
        expect(namesOf((await appList(await root(), ROOT_TEAM, TOKEN)).items)).toEqual([`Icon Rules Kit ${TOKEN}`]);
        expect(await rootGet(targetId), "the target after the refusals").toEqual(before);
        await iconServes(own, RED_PNG, "the target's icon");
        expect((await rootLink(file.id)).status, "the app file").toBe(200);
      });

      await test.step("then: another app's icon is ALREADY_EXISTS on AppCreate and AppUpdate, both apps unchanged", async () => {
        const theirs = await appIcon(BLUE_PNG, "punya-lain.png");
        const holder = String((await createApp({ name: `Icon Holder Kit ${TOKEN}`, showTo: [ROOT], iconDocumentId: theirs.id })).id);
        const holderBefore = await rootGet(holder);

        await refusedAs(await root(), `${APP}/AppCreate`, { name: `Icon Copy Kit ${TOKEN}`, showTo: [ROOT], iconDocumentId: theirs.id }, "already_exists", "iconTaken", "AppCreate with another app's icon");
        await refused(
          await root(),
          `${APP}/AppUpdate`,
          { appId: targetId, name: before.name, description: before.description, showTo: before.showTo, usage: GUIDE, iconDocumentId: theirs.id },
          "already_exists",
          "AppUpdate with another app's icon",
        );

        expect(namesOf((await appList(await root(), ROOT_TEAM, TOKEN)).items).sort()).toEqual([`Icon Holder Kit ${TOKEN}`, `Icon Rules Kit ${TOKEN}`]);
        expect(await rootGet(targetId), "the target").toEqual(before);
        expect(await rootGet(holder), "the icon's holder").toEqual(holderBefore);
        await iconServes(own, RED_PNG, "the target's icon");
        await iconServes(theirs, BLUE_PNG, "the holder's icon");
      });

      await test.step("then: a write refused for its name keeps the icon it sent, which can be sent again", async () => {
        const fresh = await appIcon(RED_PNG, "baru.png");
        await refusedAs(await root(), `${APP}/AppCreate`, { name: `icon rules kit ${TOKEN}`, showTo: [ROOT], iconDocumentId: fresh.id }, "already_exists", "nameTaken", "a taken name with a new icon");
        await iconServes(fresh, RED_PNG, "the refused write's icon");
        const again = await createApp({ name: `Icon Retry Kit ${TOKEN}`, showTo: [ROOT], iconDocumentId: fresh.id });
        expect(again.iconUrl, "the icon sent again").toBe(fresh.publicUrl);
      });
    });

    // ── then 4 ───────────────────────────────────────────────────────────────────────────────────────────────────────

    test("Root keeps, replaces or removes an app's icon", async () => {
      const TOKEN = `iswap${SUFFIX}`;
      const name = `Icon Swap Kit ${TOKEN}`;
      const red = await appIcon(RED_PNG, "merah.png");
      const appId = String((await createApp({ name, description: "First.", showTo: [ROOT], usage: GUIDE, iconDocumentId: red.id })).id);
      /** AppUpdate replaces the fields WHOLE: what `fields` leaves out is sent as nothing. */
      const update = async (fields: Json) => (await ok(await root(), `${APP}/AppUpdate`, { appId, name, showTo: [ROOT], ...fields })).app as Json;
      let blue: Json = {};

      await test.step("then: an update with no icon field keeps the icon; the guide is replaced like the other fields, unsent = none", async () => {
        const kept = await update({ description: "Second.", showTo: [ROOT, SELLING], usage: "## Baru\n\nLangkah baru." });
        expect(kept.iconUrl, "AppUpdate's icon_url").toBe(red.publicUrl);
        expect(kept.description).toBe("Second.");
        expect(kept.showTo).toEqual([ROOT, SELLING]);
        let got = await rootGet(appId);
        expect(got.iconUrl).toBe(red.publicUrl);
        expect(got.usage, "the replaced guide").toBe("## Baru\n\nLangkah baru.");
        await iconServes(red, RED_PNG, "the kept icon");

        // An update that sends no usage leaves the app with none — and still keeps the icon.
        await update({ description: "Second." });
        got = await rootGet(appId);
        expect(got.usage ?? "", "the guide after an update without one").toBe("");
        expect(got.description).toBe("Second.");
        expect(got.showTo).toEqual([ROOT]);
        expect(got.iconUrl).toBe(red.publicUrl);
        await iconServes(red, RED_PNG, "the kept icon");
      });

      await test.step("then: a new icon replaces it and the old file is gone; the same icon again keeps it", async () => {
        blue = await appIcon(BLUE_PNG, "biru.png");
        const replaced = await update({ description: "Second.", iconDocumentId: blue.id });
        expect(replaced.iconUrl, "the new icon_url").toBe(blue.publicUrl);
        expect(replaced.iconUrl).not.toBe(red.publicUrl);
        expect((await rootGet(appId)).iconUrl).toBe(blue.publicUrl);
        await iconServes(blue, BLUE_PNG, "the new icon");
        await iconGone(red, "the replaced icon");

        const same = await update({ description: "Second.", iconDocumentId: blue.id });
        expect(same.iconUrl, "the icon named again").toBe(blue.publicUrl);
        expect((await rootGet(appId)).iconUrl).toBe(blue.publicUrl);
        await iconServes(blue, BLUE_PNG, "the icon named again");
      });

      await test.step("then: remove_icon takes it off and its file is gone; both ways at once is INVALID_ARGUMENT", async () => {
        const spare = await appIcon(RED_PNG, "cadangan.png");
        await refusedAs(
          await root(),
          `${APP}/AppUpdate`,
          { appId, name, description: "Third.", showTo: [ROOT], iconDocumentId: spare.id, removeIcon: true },
          "invalid_argument",
          "iconBothWays",
          "a new icon and remove_icon at once",
        );
        const after = await rootGet(appId);
        expect(after.iconUrl, "the icon after both ways").toBe(blue.publicUrl);
        expect(after.description, "nothing written").toBe("Second.");
        await iconServes(blue, BLUE_PNG, "the icon after both ways");

        const removed = await update({ description: "Second.", removeIcon: true });
        expect(removed.iconUrl ?? "", "icon_url after remove_icon").toBe("");
        expect((await rootGet(appId)).iconUrl ?? "", "AppGet's icon_url").toBe("");
        expect(appIn((await appList(await root(), ROOT_TEAM, TOKEN)).items, appId)?.iconUrl ?? "", "the row's icon_url").toBe("");
        await iconGone(blue, "the removed icon");
      });
    });

    // ── then 5 ───────────────────────────────────────────────────────────────────────────────────────────────────────

    test("deleting an app deletes its icon", async () => {
      await test.step("then: AppDelete takes the icon's file with the app and its versions", async () => {
        const TOKEN = `idel${SUFFIX}`;
        const icon = await appIcon(BLUE_PNG, "pensiun.png");
        const appId = String((await createApp({ name: `Icon Retired Kit ${TOKEN}`, showTo: [SELLING], usage: GUIDE, iconDocumentId: icon.id })).id);
        const version = await addVersion(appId, "1.0");
        await iconServes(icon, BLUE_PNG, "the icon before");

        await ok(await root(), `${APP}/AppDelete`, { appId });

        await iconGone(icon, "the deleted app's icon");
        expect((await rootLink(version.documentId)).json.code, "the version's file").toBe("not_found");
        await refusedAs(await root(), `${APP}/AppGet`, { teamId: ROOT_TEAM, appId }, "not_found", "appNotFound", "AppGet of the deleted app");
        // The icon is no more: naming it again is INVALID_ARGUMENT.
        await refusedAs(await root(), `${APP}/AppCreate`, { name: `Icon Reborn Kit ${TOKEN}`, showTo: [ROOT], iconDocumentId: icon.id }, "invalid_argument", "iconNotConfirmed", "the deleted icon named");
      });
    });

    // ── then 6 ───────────────────────────────────────────────────────────────────────────────────────────────────────

    test("AppGet reads one app for whoever sees it in the list", async () => {
      const TOKEN = `aget${SUFFIX}`;
      const p = ground.people;
      const sellerIcon = await appIcon(RED_PNG, "penjual.png");
      const seller = String(
        (await createApp({ name: `Guide Seller Kit ${TOKEN}`, description: "For the shops.", showTo: [SELLING], usage: GUIDE, iconDocumentId: sellerIcon.id })).id,
      );
      const depot = String((await createApp({ name: `Guide Depot Kit ${TOKEN}`, showTo: [WAREHOUSE], usage: "Gudang saja." })).id);
      const office = String((await createApp({ name: `Guide Office Kit ${TOKEN}`, showTo: [ROOT], usage: "Kantor pusat." })).id);
      const draft = String((await createApp({ name: `Guide Draft Kit ${TOKEN}`, showTo: [ROOT, SELLING, WAREHOUSE], usage: "Belum ada versi." })).id);
      await addVersion(seller, "1.0");
      const sellerNewest = await addVersion(seller, "1.1", "the newest");
      await addVersion(depot, "1.0");
      await addVersion(office, "1.0");
      const unknown = "999999999999";

      /** AppGet as the caller is exactly the caller's own list row, plus the guide. */
      async function readsAsListed(token: string, teamId: string, appId: string, usage: string, who: string): Promise<Json> {
        const res = await appGet(token, teamId, appId);
        expect(res.status, `${who} · AppGet: ${JSON.stringify(res.json)}`).toBe(200);
        const { usage: guide, ...row } = res.json.app as Json;
        expect(guide ?? "", `${who}: the guide`).toBe(usage);
        expect(row, `${who}: its list's row`).toEqual(appIn((await appList(token, teamId, TOKEN)).items, appId));

        return res.json.app as Json;
      }

      await test.step("then: each team reads the apps its list shows — the guide, icon_url, newest version and count", async () => {
        const s = await readsAsListed(p.cs.token, ground.selling, seller, GUIDE, "a selling CS");
        expect(s.iconUrl).toBe(sellerIcon.publicUrl);
        expect(s.description).toBe("For the shops.");
        expect(String(s.latestVersion?.id)).toBe(sellerNewest.id);
        expect(s.latestVersion?.version).toBe("1.1");
        expect(s.latestVersion?.uploadedByName).toBe(ground.rootName);
        expect(num(s.versionCount)).toBe(2);

        const d = await readsAsListed(p.staff.token, ground.warehouse, depot, "Gudang saja.", "warehouse staff");
        expect(d.iconUrl ?? "", "no icon").toBe("");
        expect(num(d.versionCount)).toBe(1);
        await readsAsListed(p.administrator.token, ROOT_TEAM, office, "Kantor pusat.", "the root team's Administrator");
        const r = await readsAsListed(await root(), ROOT_TEAM, draft, "Belum ada versi.", "Root in team 1");
        expect(r.latestVersion, "the draft's newest version").toBeUndefined();
        expect(num(r.versionCount)).toBe(0);

        // Root acting inside the selling team reads exactly what that team reads.
        const asRootThere = await appGet(await root(), ground.selling, seller);
        expect(asRootThere.status).toBe(200);
        expect(asRootThere.json).toEqual((await appGet(p.cs.token, ground.selling, seller)).json);
      });

      await test.step("then: another team type's app, an app with no version (but for Root in team 1) and an unknown id are NOT_FOUND", async () => {
        const rootToken = await root();
        const hidden: [string, string, string, string][] = [
          ["a selling CS · the Warehouse-only app", p.cs.token, ground.selling, depot],
          ["a selling CS · the Root-only app", p.cs.token, ground.selling, office],
          ["a selling CS · the app with no version", p.cs.token, ground.selling, draft],
          ["a selling CS · an unknown id", p.cs.token, ground.selling, unknown],
          ["warehouse staff · the Selling-only app", p.staff.token, ground.warehouse, seller],
          ["warehouse staff · the app with no version", p.staff.token, ground.warehouse, draft],
          ["the Administrator · the Selling-only app", p.administrator.token, ROOT_TEAM, seller],
          ["the Administrator · the app with no version", p.administrator.token, ROOT_TEAM, draft],
          ["Root in the selling team · the Warehouse-only app", rootToken, ground.selling, depot],
          ["Root in the selling team · the app with no version", rootToken, ground.selling, draft],
          ["Root in team 1 · an unknown id", rootToken, ROOT_TEAM, unknown],
        ];
        for (const [who, token, teamId, appId] of hidden) {
          await refused(token, `${APP}/AppGet`, { teamId, appId }, "not_found", who);
        }
      });

      await test.step("then: the admin team's owner is PERMISSION_DENIED in its own team and a selling team's; so is a non-member", async () => {
        await refused(p.monitor.token, `${APP}/AppGet`, { teamId: ground.adminTeam, appId: seller }, "permission_denied", "the monitor · its own team");
        await refused(p.monitor.token, `${APP}/AppGet`, { teamId: ground.selling, appId: seller }, "permission_denied", "the monitor · a selling team");
        await refused(p.outsider.token, `${APP}/AppGet`, { teamId: ground.selling, appId: seller }, "permission_denied", "a non-member · the selling team");
      });
    });

    // ── then 7 ───────────────────────────────────────────────────────────────────────────────────────────────────────

    test("the description is at most 300 characters and the guide at most 5000", async () => {
      const TOKEN = `alen${SUFFIX}`;
      const name = `Short Text Kit ${TOKEN}`;
      const d300 = textOf(300, "Apa yang dilakukannya — ");
      const d301 = textOf(301, "Apa yang dilakukannya — ");
      const u5000 = textOf(5000, "## Cara pakai — langkah\n\n1. ");
      const u5001 = textOf(5001, "## Cara pakai — langkah\n\n1. ");
      expect([d300, d301, u5000, u5001].map((t) => Array.from(t).length)).toEqual([300, 301, 5000, 5001]);
      let appId = "";

      await test.step("then: a 301-character description is INVALID_ARGUMENT on AppCreate and AppUpdate; 300 is kept whole", async () => {
        await refused(await root(), `${APP}/AppCreate`, { name, description: d301, showTo: [ROOT] }, "invalid_argument", "AppCreate, 301 characters");
        expect(namesOf((await appList(await root(), ROOT_TEAM, TOKEN)).items), "nothing written").toEqual([]);

        const made = await createApp({ name, description: d300, showTo: [ROOT] });
        appId = String(made.id);
        expect(made.description, "AppCreate, 300 characters").toBe(d300);
        await refused(await root(), `${APP}/AppUpdate`, { appId, name, description: d301, showTo: [ROOT] }, "invalid_argument", "AppUpdate, 301 characters");
        expect((await rootGet(appId)).description, "after the refused update").toBe(d300);
      });

      await test.step("then: a 5001-character usage is INVALID_ARGUMENT on AppCreate and AppUpdate; 5000 is kept whole", async () => {
        await refused(await root(), `${APP}/AppCreate`, { name: `Long Guide Kit ${TOKEN}`, showTo: [ROOT], usage: u5001 }, "invalid_argument", "AppCreate, 5001 characters");
        expect(namesOf((await appList(await root(), ROOT_TEAM, TOKEN)).items), "nothing written").toEqual([name]);
        await refused(await root(), `${APP}/AppUpdate`, { appId, name, description: "Pendek.", showTo: [ROOT], usage: u5001 }, "invalid_argument", "AppUpdate, 5001 characters");
        const after = await rootGet(appId);
        expect(after.description, "after the refused update").toBe(d300);
        expect(after.usage ?? "").toBe("");

        await ok(await root(), `${APP}/AppUpdate`, { appId, name, description: "Pendek.", showTo: [ROOT], usage: u5000 });
        expect((await rootGet(appId)).usage, "AppUpdate, 5000 characters").toBe(u5000);
        const full = String((await createApp({ name: `Full Guide Kit ${TOKEN}`, showTo: [ROOT], usage: u5000 })).id);
        expect((await rootGet(full)).usage, "AppCreate, 5000 characters").toBe(u5000);
      });
    });
  });
});
