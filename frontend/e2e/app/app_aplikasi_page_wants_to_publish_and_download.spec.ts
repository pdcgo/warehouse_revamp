import { expect, test } from "@playwright/test";
import type { Browser, Download, Locator, Page, Request, Route } from "@playwright/test";
import { mkdirSync, readFileSync, truncateSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { SUFFIX } from "../shared/restock_helpers";
import { asRoot, login, root, signInAs } from "../shared/metric_ground";

// ── Root publishes apps and the teams download them — #242 + #251, the LIST and the FORM ─────────────────────────────
//
// Decisions: docs/business/apps/context_decision.md#root-publishes-apps-and-the-teams-download-them (the feature) and
// docs/technical/frontend/apps_decision.md#apps-prototype-is-accepted (the screens): an **Aplikasi** menu line, the LAST
// of the sidebar in a section of its own with no heading and a small gap above it (below *Tim*), lit on `/apps`, last when
// collapsed, the last line of the phone's More sheet — root, selling and warehouse teams, never the admin team. On
// `/apps` Root (in the root team) manages: Tambah Aplikasi, every app (a versionless one first), the ticks as badges, the
// newest version + date + uploader, Unduh + ⋯. Everyone else lists what the server returns: Unduh + Detail, no ticks /
// uploader / add / ⋯, an empty hint when nothing is shared. Unggah Versi: one file ≤ 50 MB (bigger refused before upload),
// real progress, then AppVersionCreate; a version taken is said inside. Unduh asks the link on the CLICK.
//
// #251 — docs/business/apps/context_decision.md#apps-get-a-detail-page-an-icon-and-a-markdown-guide and
// docs/technical/frontend/apps_decision.md#apps-detail-prototype-is-accepted (the owner's accept, 2026-12-04): every row
// leads with the app's ICON (its picture, or its first letter on a tile coloured by the name); the NAME links to the app's
// page `/apps/<id>`; a member's **Riwayat** is **Detail** (the page); Root's ⋯ is *Unggah Versi · Detail · Ubah · Hapus*.
// The History DIALOG is gone — the history lives on the page (its own spec, app_detail_page_wants_to_read_and_manage). In
// *Tambah / Ubah*: an icon picker (PNG / JPG / WebP ≤ 1 MB, refused inside before any upload; Pilih / Ganti / Hapus), the
// description ≤ 300 (n/300), and *Cara pakai* — Markdown with Tulis / Pratinjau. Ubah keeps Simpan off (*Memuat Cara
// pakai…*) until AppGet answered, so a save never wipes the guide.
//
// NO ACCEPTANCE ROWS (docs/acceptances has no apps folder): the thens are the hand-off notes of #242 and #251, written as
// plain steps. The backend's own rules are app_root_team_wants_to_publish_an_app.spec.ts (#241 / #250, API only).
//
// The screen is English (the e2e's default language) — "No version yet" is *Belum ada versi*, "Version 1.0.0 already
// exists for this app." is *Versi 1.0.0 sudah ada*, "Latest" is *Terbaru*, "Detail" is *Detail*, "Reading the guide…" is
// *Memuat Cara pakai…*, "Write" / "Preview" are *Tulis* / *Pratinjau*, "Change" / "Remove" are *Ganti* / *Hapus*.
//
// ⚠ THE APPS ARE GLOBAL within a worker's database (#241's and the detail page's live there too): every app here is named
// `E2E AppList <x> <SUFFIX>` and found by its row's test id; a whole-list check reads each row's own shape, never the
// list's contents. A then that is not about the creating click seeds its apps through AppService (Root's token, from the
// runner); the then's own action goes through the screen. /apps has no search — 20 a page, a versionless app first, then
// newest version first, so a freshly made (or freshly versioned) app is on page 1; afterAll deletes this spec's apps, so
// its versionless ones never crowd another spec's page.
//
// GROUND (beforeAll, root from the runner): a selling team with its CS, a warehouse with its staff, an admin team with
// its owner, and the root team's Administrator.

const PASSWORD = "e2e-aplikasi-242";
const ROOT_TEAM = "1";
const APP = "app.v1.AppService";
const DOC = "document.v1.DocumentService";

const ROOT = "TEAM_TYPE_ROOT";
const SELLING = "TEAM_TYPE_SELLING";
const WAREHOUSE = "TEAM_TYPE_WAREHOUSE";
const APP_FILE = "DOCUMENT_RESOURCE_TYPE_APP_FILE";
const APP_ICON = "DOCUMENT_RESOURCE_TYPE_APP_ICON";
const MiB = 1024 * 1024;

/** Every app of this spec is named so. */
const APPLIST = "E2E AppList";
const appName = (x: string) => `${APPLIST} ${x} ${SUFFIX}`;

// Two real 1×1 PNGs of different colours — red, blue — so a replaced icon is another picture.
const RED_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO4IyICAALUAQVZcNPCAAAAAElFTkSuQmCC", "base64");
const BLUE_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMQEbkDAAFEAQUI0UFLAAAAAElFTkSuQmCC", "base64");
// A real 1×1 GIF — a picture, but not one an icon may be.
const GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
// A PNG of 2 MiB: the red one's bytes, then zeros.
const BIG_PNG = Buffer.concat([RED_PNG, Buffer.alloc(2 * MiB - RED_PNG.length)]);

/** A Cara pakai guide: a heading, a numbered list and a link — no blanks around it (the form trims what it sends). */
const GUIDE = [
  "# Install the kit",
  "",
  "1. Unzip the file.",
  "2. Open chrome://extensions and turn on **Developer mode**.",
  "3. Click **Load unpacked**.",
  "",
  "Read the [full guide](https://example.com/applist-guide).",
].join("\n");
const GUIDE_STEPS = ["Unzip the file.", "Open chrome://extensions and turn on Developer mode.", "Click Load unpacked."];
const GUIDE_LINK = "https://example.com/applist-guide";

/** The letter tile's hues (appTile.ts APP_TILE_TONES). */
const TILE_TONE = /^(blue|teal|green|orange|purple|pink|cyan|red|yellow)$/;

type Json = Record<string, any>;

interface Person {
  username: string;
  team: string;
  token: string;
}
const ground = {
  selling: "",
  warehouse: "",
  adminTeam: "",
  rootName: "",
  people: {} as Record<"administrator" | "cs" | "staff" | "monitor", Person>,
};

// ── the API (Connect JSON from the runner) ───────────────────────────────────────────────────────────────────────────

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

// proto3 JSON leaves a zero out — read it as 0; an int64 arrives as a string.
const num = (v: unknown) => Number(v ?? 0);

/** A real (empty) .zip whose comment makes its bytes this upload's own. */
function zipOf(comment: string): Buffer {
  const text = Buffer.from(comment, "utf8");
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); // end of central directory, no entries
  end.writeUInt16LE(text.length, 20);

  return Buffer.concat([end, text]);
}

/** Root's file in the root team: RequestUpload → PUT → ConfirmUpload — the document's id. */
async function rootUpload(resourceType: string, contentType: string, bytes: Buffer, filename: string): Promise<string> {
  const token = await root();
  const requested = await ok(token, `${DOC}/RequestUpload`, {
    teamId: ROOT_TEAM,
    resourceType,
    contentType,
    sizeBytes: String(bytes.length),
    filename,
  });
  const put = await fetch(requested.uploadUrl, { method: requested.method, headers: requested.headers ?? {}, body: bytes });
  expect(put.status, `PUT ${filename}`).toBeLessThan(300);
  const confirmed = await ok(token, `${DOC}/ConfirmUpload`, { uploadToken: requested.uploadToken });

  return String(confirmed.document.id);
}

/** Root publishes an app — its id. */
async function publish(name: string, showTo: string[], description = ""): Promise<string> {
  const res = await ok(await root(), `${APP}/AppCreate`, { name, description, showTo });

  return String(res.app.id);
}

/** Root uploads a zip and records it as `version` of the app — the version's id and the file's bytes. */
async function addVersion(appId: string, version: string, note = "", filename = "applist.zip") {
  const bytes = zipOf(`${appId} ${version} ${SUFFIX}`);
  const documentId = await rootUpload(APP_FILE, "application/zip", bytes, filename);
  const res = await ok(await root(), `${APP}/AppVersionCreate`, { appId, version, note, documentId });

  return { id: String(res.version.id), bytes };
}

/** The app as Root reads it in the root team — AppGet, the one read that carries its guide. */
async function rootGet(appId: string): Promise<Json> {
  return (await ok(await root(), `${APP}/AppGet`, { teamId: ROOT_TEAM, appId })).app as Json;
}

/** The names `token` lists in `teamId` among the apps whose name holds `q`. */
/** The built-in Agen AI (MCP)'s id (#365, the-mcp-is-a-built-in-app): app_service's migration 00003 makes it under the key
 *  `mcp`, shown to Root · Selling · Warehouse WITHOUT a version and first in every list. Its row is its own (#367,
 *  the-mcp-app-prototype-is-accepted): the Bot glyph, *Built-in* where the version goes, no Unduh, Root's ⋯ Detail · Edit —
 *  so the uploaded apps' rules leave it out and its own test checks it. Its PAGE is app_agen_ai_wants_to_connect_an_agent's. */
let mcpId = "";
async function mcpAppId(): Promise<string> {
  if (mcpId === "") {
    const res = await ok(await root(), `${APP}/AppList`, { teamId: ROOT_TEAM, q: "Agen AI", page: { page: 1, limit: 20 } });
    const mcp = ((res.items ?? []) as Json[]).find((a) => a.key === "mcp");
    expect(mcp, "the built-in MCP app").toBeDefined();
    mcpId = String(mcp!.id);
  }

  return mcpId;
}

async function listed(token: string, teamId: string, q: string): Promise<string[]> {
  const res = await ok(token, `${APP}/AppList`, { teamId, q, page: { page: 1, limit: 200 } });

  return ((res.items ?? []) as Json[]).map((a) => String(a.name));
}

/** A request to `method` (`app.v1.AppService/AppCreate`) — the screen's own call. */
const isRpc = (url: string, method: string) => url.endsWith(`/warehouse.${method}`);

/** The screen's POST to `method`, answered — the response. */
const answerOf = (page: Page, method: string) => page.waitForResponse((r) => isRpc(r.url(), method) && r.request().method() === "POST");

/**
 * The screen's upload and write calls, in order, from now until `stop()` — `PUT` for the bytes, the method's name for an
 * RPC — with each RPC's JSON body.
 */
function watchCalls(page: Page) {
  const calls: { call: string; body: Json }[] = [];
  const methods = [`${DOC}/RequestUpload`, `${DOC}/ConfirmUpload`, `${APP}/AppCreate`, `${APP}/AppUpdate`, `${APP}/AppVersionCreate`];
  const watch = (r: Request) => {
    if (r.method() === "PUT") calls.push({ call: "PUT", body: {} });
    if (r.method() !== "POST") return;
    for (const m of methods) {
      if (isRpc(r.url(), m)) calls.push({ call: m.split("/")[1]!, body: (r.postDataJSON() ?? {}) as Json });
    }
  };
  page.on("request", watch);

  return {
    names: () => calls.map((c) => c.call),
    body: (call: string) => calls.find((c) => c.call === call)?.body ?? {},
    stop: () => page.off("request", watch),
  };
}

// ── the ground ───────────────────────────────────────────────────────────────────────────────────────────────────────

async function team(type: string, name: string, teamCode: string): Promise<string> {
  // A team code is at most 10 characters (AK + 1 + 6 digits).
  return String((await asRoot("team.v1.TeamService/TeamCreate", { type, name, teamCode, ownerUserId: ROOT_USER_ID })).team.id);
}

async function person(teamId: string, key: string, role: string): Promise<Person> {
  const username = `e2eaplk${key}${SUFFIX}`; // lowercase letters and digits only
  await asRoot("user.v1.UserService/CreateUser", { teamId, username, password: PASSWORD, name: `Aplk ${key} ${SUFFIX}`, role });

  return { username, team: teamId, token: await login(username, PASSWORD) };
}

// ── the screens ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** Root, signed in, standing in `team` (the root team unless told). */
const asRootIn = (page: Page, team = ROOT_TEAM) => signInAs(page, ROOT_USERNAME, ROOT_PASSWORD, team);

/** A member of the ground, signed in, standing in its one team. */
const asMember = (page: Page, who: Person) => signInAs(page, who.username, PASSWORD, who.team);

/** A second person's own tab (its own context) — closed by the caller. */
async function tabOf(browser: Browser, who: Person): Promise<Page> {
  const tab = await browser.newPage();
  await asMember(tab, who);

  return tab;
}

/** `/apps`, its list read (the table, the phone's blocks, or the empty hint). */
async function openApps(page: Page) {
  await page.goto("/apps");
  await expect(page.getByTestId("apps-page")).toBeVisible();
  await expect(page.getByTestId("apps-loading")).toHaveCount(0);
  await expect(page.getByTestId("apps-table").or(page.getByTestId("apps-list")).or(page.getByTestId("apps-empty"))).toBeVisible();
}

/** The app's page is open and shows the app named `name`. */
async function expectAppPage(page: Page, appId: string, name: string) {
  await expect(page).toHaveURL(new RegExp(`/apps/${appId}$`));
  await expect(page.getByTestId("app-detail-page")).toHaveAttribute("data-state", "shown");
  await expect(page.getByTestId("app-detail-name")).toHaveText(name);
}

/** The desktop sidebar's links. */
const sidebarNav = (page: Page) => page.getByTestId("sidebar").locator("nav");

/** Root's row ⋯ → one of its items (`upload` · `detail` · `edit` · `delete`). */
async function rowMenu(page: Page, appId: string, item: "upload" | "detail" | "edit" | "delete") {
  await page.getByTestId(`apps-actions-${appId}`).click();
  await page.getByTestId(`apps-menu-${item}-${appId}`).click();
}

/** An app's icon is its picture, from `url` when told, and the picture really drew (a broken one turns into the tile). */
async function expectPicture(icon: Locator, url?: string) {
  await expect(icon).toHaveAttribute("data-kind", "image");
  if (url !== undefined) await expect(icon).toHaveAttribute("src", url);
  await expect
    .poll(() => icon.evaluate((el) => (el instanceof HTMLImageElement && el.complete ? el.naturalWidth : 0)), { message: "the picture drew" })
    .toBeGreaterThan(0);
  await expect(icon).toHaveAttribute("data-kind", "image");
}

/** An app's icon is the letter tile: `name`'s first letter, upper-cased, on a coloured tile — its hue. */
async function expectLetterTile(icon: Locator, name: string): Promise<string> {
  await expect(icon).toHaveAttribute("data-kind", "letter");
  await expect(icon).toHaveText(name.trim()[0]!.toUpperCase());
  await expect(icon).toHaveAttribute("data-tone", TILE_TONE);
  const bg = await icon.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg, "the tile's colour").not.toMatch(/^(transparent|rgba\(0, 0, 0, 0\))$/);

  return String(await icon.getAttribute("data-tone"));
}

/** Ubah opened from the list, its guide read — the form. */
async function openEdit(page: Page, appId: string, guide: string): Promise<Locator> {
  await rowMenu(page, appId, "edit");
  const form = page.getByTestId("app-form");
  await expect(form).toBeVisible();
  await expect(form.getByTestId("app-form-usage-input")).toHaveValue(guide);
  await expect(form.getByTestId("app-form-save")).toBeEnabled();

  return form;
}

/** Today's day as a row's short date writes it in English — `4 Dec` (Jakarta's day). */
function todayShort(): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" })
      .formatToParts(new Date())
      .map((part) => [part.type, part.value]),
  );

  return `${p.day} ${p.month}`;
}

test.describe("Root publishes apps and the teams download them — the Aplikasi screens (#242, #251)", () => {
  test.describe.configure({ timeout: 90_000 });

  test.beforeAll(async () => {
    test.setTimeout(120_000);

    ground.selling = await team(SELLING, `E2E Aplk Selling ${SUFFIX}`, `AKS${SUFFIX}`);
    ground.warehouse = await team(WAREHOUSE, `E2E Aplk Warehouse ${SUFFIX}`, `AKW${SUFFIX}`);
    ground.adminTeam = await team("TEAM_TYPE_ADMIN", `E2E Aplk Admin Team ${SUFFIX}`, `AKA${SUFFIX}`);

    ground.people = {
      administrator: await person(ROOT_TEAM, "adm", "ROLE_ADMINISTRATOR"),
      cs: await person(ground.selling, "cs", "ROLE_SELLING_CS"),
      staff: await person(ground.warehouse, "wh", "ROLE_WAREHOUSE_STAFF"),
      monitor: await person(ground.adminTeam, "mon", "ROLE_ADMIN_OWNER"),
    };

    // Who a version names as its uploader: Root's own name.
    ground.rootName = String((await asRoot("user.v1.UserService/ProfileDetail", {})).user.name ?? "");
    expect(ground.rootName, "root's name").not.toBe("");
  });

  test.afterAll(async () => {
    // This spec's apps go (a versionless one heads Root's list — left, they would crowd another spec's page 1).
    const token = await root();
    const res = await send(token, `${APP}/AppList`, { teamId: ROOT_TEAM, q: APPLIST, page: { page: 1, limit: 200 } });
    for (const app of (res.json.items ?? []) as Json[]) {
      const name = String(app.name);
      if (name.startsWith(`${APPLIST} `) && name.endsWith(` ${SUFFIX}`)) await send(token, `${APP}/AppDelete`, { appId: String(app.id) });
    }
  });

  // ── thens 1–3 (#242): the menu line ────────────────────────────────────────────────────────────────────────────────

  test.describe("the Aplikasi menu line", () => {
    test("Root's sidebar ends with Aplikasi below Tim, lit on /apps, last when collapsed", async ({ page }) => {
      await asRootIn(page);
      await openApps(page);
      const nav = sidebarNav(page);
      const apps = nav.getByTestId("nav-section-apps");

      await test.step("the sidebar's last line is Aplikasi, below Tim with a gap and no heading", async () => {
        await expect(nav.locator('[data-testid^="nav-section-"]').last()).toHaveAttribute("data-testid", "nav-section-apps");
        await expect(nav.locator("a").last()).toHaveAttribute("href", "/apps");
        // Its own section: the one line, its name alone — no heading over it.
        await expect(apps.locator("a")).toHaveCount(1);
        await expect(apps).toHaveText("Apps");
        // Right after Tim, which has a heading; a small gap above it instead of one.
        expect(await apps.evaluate((el) => el.previousElementSibling?.getAttribute("data-testid"))).toBe("nav-section-nav.sectionTeam");
        await expect(nav.getByTestId("nav-section-nav.sectionTeam")).toContainText("Team");
        await expect(apps).toHaveAttribute("data-gap-above", "");
        expect(await apps.evaluate((el) => getComputedStyle(el).paddingTop), "the gap above it").not.toBe("0px");
      });

      await test.step("on /apps the Aplikasi line is lit", async () => {
        await expect(apps.locator('a[href="/apps"]')).toHaveAttribute("aria-current", "page");
        await expect(nav.locator('a[aria-current="page"]')).toHaveCount(1);
      });

      await test.step("collapsed, its icon is the last", async () => {
        await page.getByTestId("sidebar-toggle").click();
        await expect(page.getByTestId("sidebar")).toHaveAttribute("data-collapsed", "");
        const last = nav.locator("a").last();
        await expect(last).toHaveAttribute("href", "/apps");
        // Icon-only: the name is the link's label (and its tooltip), the icon its one drawing.
        await expect(last).toHaveAttribute("aria-label", "Apps");
        await expect(last.locator("svg")).toHaveCount(1);
        await expect(last).toHaveAttribute("aria-current", "page");
        await expect(nav.locator('[data-testid^="nav-section-"]').last()).toHaveAttribute("data-testid", "nav-section-apps");
        await expect(apps).toHaveAttribute("data-gap-above", "");
      });
    });

    test("a selling CS's and a warehouse staff's sidebar end with Aplikasi; the admin team's owner has none", async ({ page, browser }) => {
      const sides: [string, Person][] = [
        ["a selling CS", ground.people.cs],
        ["a warehouse staff", ground.people.staff],
      ];

      await test.step("Aplikasi is the last line of a selling CS's and a warehouse staff's sidebar", async () => {
        for (const [who, member] of sides) {
          const tab = await tabOf(browser, member);
          try {
            await tab.goto("/");
            const nav = sidebarNav(tab);
            await expect(nav.locator('[data-testid^="nav-section-"]').last(), who).toHaveAttribute("data-testid", "nav-section-apps");
            await expect(nav.locator("a").last(), who).toHaveAttribute("href", "/apps");
            await expect(nav.getByTestId("nav-section-apps"), who).toHaveText("Apps");
            await expect(nav.getByTestId("nav-section-apps"), who).toHaveAttribute("data-gap-above", "");
          } finally {
            await tab.context().close();
          }
        }
      });

      await test.step("the admin team's owner has no Aplikasi line", async () => {
        await asMember(page, ground.people.monitor);
        await page.goto("/");
        const nav = sidebarNav(page);
        // Its own menu drawn first (Teams is an admin team's line), so the absence is not a menu still loading.
        await expect(nav.locator('a[href="/teams"]')).toBeVisible();
        await expect(nav.locator('a[href="/apps"]')).toHaveCount(0);
        await expect(nav.getByTestId("nav-section-apps")).toHaveCount(0);
      });
    });

    test("on a phone the More sheet's last line is Aplikasi", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await asRootIn(page);
      await openApps(page);

      await test.step("the More sheet's last line is Aplikasi", async () => {
        await page.getByTestId("bottom-nav-more").click();
        const sheet = page.getByTestId("menu-sheet");
        await expect(sheet).toBeVisible();
        const last = sheet.locator("nav a").last();
        await expect(last).toHaveAttribute("href", "/apps");
        await expect(last).toHaveText("Apps");
        // …lit, as the page it is on.
        await expect(last).toHaveAttribute("aria-current", "page");
      });
    });
  });

  // ── Root manages: #242 thens 4–7, 10–12; #251 thens 1, 6, 7, 8 ─────────────────────────────────────────────────────

  test.describe("Root manages the apps", () => {
    test("Root's page: Tambah Aplikasi, an app with no version, every row's icon, the name a link, the row ⋯", async ({ page }) => {
      // The draft first, so it heads the list for having no version — not for being the newest made.
      const draftName = appName("Draft");
      const draft = await publish(draftName, [ROOT, SELLING], "No file yet.");
      const shippedName = appName("Shipped");
      const shipped = await publish(shippedName, [ROOT]);
      await addVersion(shipped, "1.0");
      // One with a picture: its icon uploaded and named on AppCreate.
      const picturedName = appName("Pictured");
      const iconDocumentId = await rootUpload(APP_ICON, "image/png", RED_PNG, "applist-pictured.png");
      const pictured = (await ok(await root(), `${APP}/AppCreate`, { name: picturedName, description: "", showTo: [ROOT], iconDocumentId })).app as Json;
      expect(String(pictured.iconUrl ?? ""), "the pictured app's icon url").not.toBe("");

      await asRootIn(page);
      await openApps(page);
      const row = page.getByTestId(`apps-row-${draft}`);

      await test.step("Root opens /apps → Tambah Aplikasi", async () => {
        await expect(page.getByTestId("apps-page")).toHaveAttribute("data-manages", "");
        await expect(page.getByTestId("apps-add")).toBeVisible();
        await expect(page.getByTestId("apps-add")).toHaveText("Add App");
      });

      await test.step("an app with no version reads \"Belum ada versi\" and has no Unduh", async () => {
        await expect(row.getByTestId(`apps-name-${draft}`)).toHaveText(draftName);
        await expect(row.getByTestId(`apps-no-version-${draft}`)).toHaveText("No version yet");
        await expect(row.getByTestId(`apps-download-${draft}`)).toHaveCount(0);
        await expect(row.getByTestId(`apps-latest-${draft}`)).toHaveCount(0);
        await expect(row.getByTestId(`apps-uploader-${draft}`)).toHaveText("—");
        // Its ticks as badges.
        await expect(row.getByTestId(`apps-show-${draft}-root`)).toHaveText("Root");
        await expect(row.getByTestId(`apps-show-${draft}-selling`)).toHaveText("Selling");
        await expect(row.getByTestId(`apps-show-${draft}-warehouse`)).toHaveCount(0);
        // The one with a version has its Unduh.
        await expect(page.getByTestId(`apps-download-${shipped}`)).toBeVisible();

        // A versionless app first: on the page, no app without a version comes after one with a version. The built-in Agen
        // AI (MCP) heads the list with no version by design and reads *Built-in*, not *No version yet* (#367) — it is not
        // an uploaded app, so its own test below checks its place.
        const connector = await mcpAppId();
        const kinds = await page
          .getByTestId("apps-table")
          .evaluate(
            (table, skip) =>
              [...table.querySelectorAll('tbody tr[data-testid^="apps-row-"]')]
                .filter((tr) => tr.getAttribute("data-testid") !== `apps-row-${skip}`)
                .map((tr) => (tr.querySelector('[data-testid^="apps-no-version-"]') ? "none" : "versioned")),
            connector,
          );
        const firstVersioned = kinds.indexOf("versioned");
        expect(firstVersioned, `the rows' kinds ${kinds.join(",")}`).toBeGreaterThan(0);
        expect(kinds.slice(firstVersioned), "a versionless app after one with a version").not.toContain("none");
      });

      await test.step("every row shows its icon (a picture, or the first letter on a coloured tile; the Agen AI (MCP) its Bot glyph)", async () => {
        // Each row of the page, whoever made it: one icon — a picture with an address, or the name's first letter on a tile.
        // The built-in Agen AI (MCP) alone draws a glyph — the Bot, by its key, while it has no picture (#367).
        const connector = await mcpAppId();
        const rows = await page.getByTestId("apps-table").evaluate((table) =>
          [...table.querySelectorAll('tbody tr[data-testid^="apps-row-"]')].map((tr) => {
            const id = tr.getAttribute("data-testid")!.slice("apps-row-".length);
            const icons = tr.querySelectorAll(`[data-testid="apps-icon-${id}"]`);
            const icon = icons[0] as HTMLElement | undefined;
            const name = tr.querySelector(`[data-testid="apps-name-${id}"]`)?.textContent ?? "";
            return {
              id,
              icons: icons.length,
              kind: icon?.getAttribute("data-kind") ?? "",
              src: icon?.getAttribute("src") ?? "",
              letter: icon?.getAttribute("data-kind") === "letter" ? (icon.textContent ?? "") : "",
              tone: icon?.getAttribute("data-tone") ?? "",
              first: ([...name.trim()][0] ?? "?").toLocaleUpperCase(),
            };
          }),
        );
        expect(rows.length, "rows on the page").toBeGreaterThan(0);
        const wrong = rows.filter((r) =>
          r.icons !== 1
            ? true
            : r.kind === "image"
              ? r.src === ""
              : r.kind === "letter"
                ? r.letter !== r.first || !TILE_TONE.test(r.tone)
                : r.kind === "glyph"
                  ? r.id !== connector
                  : true,
        );
        expect(wrong, "rows whose icon is neither a picture nor the name's letter tile (nor the Agen AI (MCP)'s glyph)").toEqual([]);

        // Ours: the pictured one draws its picture, the others their letter tile.
        await expectPicture(page.getByTestId(`apps-icon-${pictured.id}`), String(pictured.iconUrl));
        await expectLetterTile(row.getByTestId(`apps-icon-${draft}`), draftName);
        await expectLetterTile(page.getByTestId(`apps-icon-${shipped}`), shippedName);
      });

      await test.step("the name is a link to the app's page", async () => {
        const link = row.getByTestId(`apps-name-link-${draft}`);
        await expect(link).toHaveText(draftName);
        await expect(link).toHaveAttribute("href", `/apps/${draft}`);
        await link.click();
        await expectAppPage(page, draft, draftName);
        await page.goBack();
        await expect(page.getByTestId(`apps-row-${draft}`)).toBeVisible();
      });

      await test.step("the row ⋯ holds Unggah Versi · Detail · Ubah · Hapus", async () => {
        await row.getByTestId(`apps-actions-${draft}`).click();
        const menu = page.getByTestId(`apps-row-menu-${draft}`);
        await expect(menu).toBeVisible();
        await expect(menu.getByTestId(`apps-row-menu-${draft}-title`)).toHaveText(draftName);
        await expect(menu.getByRole("menuitem")).toHaveText(["Upload Version", "Detail", "Edit", "Delete"]);
        for (const item of ["upload", "detail", "edit", "delete"]) {
          await expect(menu.getByTestId(`apps-menu-${item}-${draft}`)).toBeVisible();
        }
        // No Riwayat any more — the history lives on the app's page.
        await expect(menu.getByTestId(`apps-menu-history-${draft}`)).toHaveCount(0);
        // Hapus last, after a rule.
        await expect(menu.getByTestId(`apps-row-menu-${draft}-rule`)).toHaveCount(1);

        // Detail opens the app's page.
        await menu.getByTestId(`apps-menu-detail-${draft}`).click();
        await expectAppPage(page, draft, draftName);
      });
    });

    test("the built-in Agen AI (MCP) heads Root's list: the Bot glyph, Built-in, no Unduh, its ⋯ Detail · Edit alone (#367)", async ({ page }) => {
      // the-mcp-app-prototype-is-accepted, *the list row* (pictures 01–05): first; the Bot glyph on its tile; *Bawaan*
      // (Built-in) in *Versi terbaru*; uploader —; Root's ⋯ **Detail · Ubah** — no Unggah Versi, no Hapus (the server
      // refuses both, #365). The app is the migration's, the same in every database: this test only reads it.
      const mcp = await mcpAppId();
      await asRootIn(page);
      await openApps(page);
      const row = page.getByTestId(`apps-row-${mcp}`);

      await test.step("Agen AI (MCP) is the first row of Root's list", async () => {
        await expect(row).toBeVisible();
        const first = page.getByTestId("apps-table").locator('tbody tr[data-testid^="apps-row-"]').first();
        await expect(first).toHaveAttribute("data-testid", `apps-row-${mcp}`);
        await expect(row.getByTestId(`apps-name-${mcp}`)).toHaveText("Agen AI (MCP)");
      });

      await test.step("its tile is the Bot glyph, Built-in in the version column, no Unduh, uploader —, shown to all three", async () => {
        await expect(row.getByTestId(`apps-icon-${mcp}`)).toHaveAttribute("data-kind", "glyph");
        await expect(row.getByTestId(`apps-built-in-${mcp}`)).toHaveText("Built-in");
        await expect(row.getByTestId(`apps-no-version-${mcp}`)).toHaveCount(0);
        await expect(row.getByTestId(`apps-latest-${mcp}`)).toHaveCount(0);
        await expect(row.getByTestId(`apps-download-${mcp}`)).toHaveCount(0);
        await expect(row.getByTestId(`apps-uploader-${mcp}`)).toHaveText("—");
        await expect(row.getByTestId(`apps-show-${mcp}-root`)).toHaveText("Root");
        await expect(row.getByTestId(`apps-show-${mcp}-selling`)).toHaveText("Selling");
        await expect(row.getByTestId(`apps-show-${mcp}-warehouse`)).toHaveText("Warehouse");
      });

      await test.step("its ⋯ holds Detail · Edit only — no Upload Version, no Delete — and Detail opens its page", async () => {
        await row.getByTestId(`apps-actions-${mcp}`).click();
        const menu = page.getByTestId(`apps-row-menu-${mcp}`);
        await expect(menu).toBeVisible();
        await expect(menu.getByRole("menuitem")).toHaveText(["Detail", "Edit"]);
        await expect(menu.getByTestId(`apps-menu-upload-${mcp}`)).toHaveCount(0);
        await expect(menu.getByTestId(`apps-menu-delete-${mcp}`)).toHaveCount(0);

        await menu.getByTestId(`apps-menu-detail-${mcp}`).click();
        await expectAppPage(page, mcp, "Agen AI (MCP)");
        await expect(page.getByTestId("app-detail-connect")).toBeVisible();
      });
    });

    test("Root adds an app and uploads its first version", async ({ page }) => {
      const name = appName("Added");
      let appId = "";

      await asRootIn(page);
      await openApps(page);
      const form = page.getByTestId("app-form");
      const save = form.getByTestId("app-form-save");

      await test.step("Tambah Aplikasi with no tick: the save stays off", async () => {
        await page.getByTestId("apps-add").click();
        await expect(form).toBeVisible();
        await form.getByTestId("app-form-name").fill(name);
        await form.getByTestId("app-form-description").fill("Unzip it, then Load unpacked on chrome://extensions.");
        await expect(save).toBeDisabled();
        await expect(form.getByTestId("app-form-ready-missing-show-to")).toHaveText("show to");
      });

      await test.step("Tambah Aplikasi with a name and Selling + Warehouse ticked → the row appears with both badges", async () => {
        await form.getByTestId("app-form-show-selling").click();
        await form.getByTestId("app-form-show-warehouse").click();
        await expect(form.getByTestId("app-form-ready-ready")).toBeVisible();
        await expect(save).toBeEnabled();
        const created = answerOf(page, `${APP}/AppCreate`);
        await save.click();
        const res = await created;
        expect(res.status(), "AppCreate").toBe(200);
        appId = String((await res.json()).app.id);
        await expect(form).toBeHidden();

        const row = page.getByTestId(`apps-row-${appId}`);
        await expect(row.getByTestId(`apps-name-${appId}`)).toHaveText(name);
        await expect(row.getByTestId(`apps-show-${appId}-selling`)).toHaveText("Selling");
        await expect(row.getByTestId(`apps-show-${appId}-warehouse`)).toHaveText("Warehouse");
        await expect(row.getByTestId(`apps-show-${appId}-root`)).toHaveCount(0);
        await expect(row.getByTestId(`apps-no-version-${appId}`)).toBeVisible();
      });

      await test.step("a name already used → refused inside the dialog", async () => {
        await page.getByTestId("apps-add").click();
        await expect(form).toBeVisible();
        await form.getByTestId("app-form-name").fill(name);
        await form.getByTestId("app-form-show-root").click();
        await save.click();
        const refusal = form.getByTestId("app-form-refusal");
        await expect(refusal).toHaveAttribute("data-reason", "name-taken");
        await expect(refusal).toHaveText(`Another app is already named “${name}”.`);
        await expect(form).toBeVisible();
        await form.getByTestId("app-form-close").click();
        await expect(form).toBeHidden();
        // Still the one app of that name.
        expect(await listed(await root(), ROOT_TEAM, name)).toEqual([name]);
      });

      const row = page.getByTestId(`apps-row-${appId}`);
      const up = page.getByTestId("app-version-form");

      await test.step("Unggah Versi 1.0.0 with a small .zip → progress, then the row shows 1.0.0, today, Root's name, Unduh", async () => {
        await rowMenu(page, appId, "upload");
        await expect(up).toBeVisible();
        await expect(up.getByTestId("app-version-form-app")).toContainText(name);
        await up.getByTestId("app-version-form-version").fill("1.0.0");
        await up.getByTestId("app-version-form-note").fill("First release");
        await up.getByTestId("app-version-form-file").setInputFiles({
          name: "applist-added.zip",
          mimeType: "application/zip",
          // Half a MiB before the zip's end record (still a readable zip) — enough bytes for the bar to follow.
          buffer: Buffer.concat([Buffer.alloc(512 * 1024), zipOf(`${name} 1.0.0`)]),
        });
        await expect(up.getByTestId("app-version-form-saved-as")).toContainText(`Downloads as ${name}-1.0.0.zip`);

        // The screen's calls, in order: the upload's three, then the version.
        const calls = watchCalls(page);
        // The confirm held until the bar is read: the bytes are up, the dialog still uploading.
        let release!: () => void;
        const gate = new Promise<void>((resolve) => (release = resolve));
        let held = false;
        const hold = async (route: Route) => {
          if (route.request().method() !== "POST") return route.continue();
          held = true;
          await gate;
          await route.continue();
        };
        await page.route(`**/warehouse.${DOC}/ConfirmUpload`, hold);
        try {
          await up.getByTestId("app-version-form-submit").click();
          await expect.poll(() => held, { message: "ConfirmUpload sent" }).toBe(true);
          const bar = up.getByTestId("app-version-form-progress");
          await expect(bar).toBeVisible();
          // The bar followed the real bytes: the PUT is done, so it reads 100.
          await expect(bar).toHaveAttribute("data-percent", "100");
          await expect(bar).toContainText("100%");
        } finally {
          release();
        }
        await expect(up).toBeHidden();
        await page.unroute(`**/warehouse.${DOC}/ConfirmUpload`, hold);
        calls.stop();
        expect(calls.names()).toEqual(["RequestUpload", "PUT", "ConfirmUpload", "AppVersionCreate"]);

        await expect(row.getByTestId(`apps-latest-${appId}`)).toContainText("1.0.0");
        await expect(row.getByTestId(`apps-latest-date-${appId}`)).toHaveText(new RegExp(`^${todayShort()} \\d{2}:\\d{2}$`));
        await expect(row.getByTestId(`apps-uploader-${appId}`)).toContainText(ground.rootName);
        await expect(row.getByTestId(`apps-download-${appId}`)).toBeVisible();
        await expect(row.getByTestId(`apps-no-version-${appId}`)).toHaveCount(0);
      });

      await test.step("the same version text again → \"Versi 1.0.0 sudah ada\" inside the dialog", async () => {
        await rowMenu(page, appId, "upload");
        await expect(up).toBeVisible();
        await expect(up.getByTestId("app-version-form-app")).toContainText("1.0.0");
        await up.getByTestId("app-version-form-version").fill("1.0.0");
        await up.getByTestId("app-version-form-file").setInputFiles({
          name: "applist-added-again.zip",
          mimeType: "application/zip",
          buffer: zipOf(`${name} 1.0.0 again`),
        });
        await up.getByTestId("app-version-form-submit").click();
        const refusal = up.getByTestId("app-version-form-refusal");
        await expect(refusal).toHaveAttribute("data-reason", "version-taken");
        await expect(refusal).toHaveText("Version 1.0.0 already exists for this app.");
        await expect(up).toBeVisible();
        await up.getByTestId("app-version-form-close").click();
        await expect(up).toBeHidden();
      });

      await test.step("a file over 50 MB → refused before any upload", async () => {
        // 50 MiB + 1 on disk (setInputFiles takes no buffer past 50 MB) — the page reads File.size.
        const big = test.info().outputPath("applist-too-big.zip");
        mkdirSync(dirname(big), { recursive: true });
        writeFileSync(big, "");
        truncateSync(big, 50 * MiB + 1);

        const calls = watchCalls(page);
        await rowMenu(page, appId, "upload");
        await expect(up).toBeVisible();
        await up.getByTestId("app-version-form-version").fill("2.0.0");
        await up.getByTestId("app-version-form-file").setInputFiles(big);
        const tooBig = up.getByTestId("app-version-form-too-big");
        await expect(tooBig).toContainText("applist-too-big.zip");
        await expect(tooBig).toContainText("the limit is 50 MB");
        await expect(up.getByTestId("app-version-form-picked")).toHaveCount(0);
        await expect(up.getByTestId("app-version-form-submit")).toBeDisabled();
        calls.stop();
        expect(calls.names(), "uploads sent for the big file").not.toContain("RequestUpload");
        await up.getByTestId("app-version-form-close").click();
        await expect(up).toBeHidden();
        // Still the one version.
        await expect(row.getByTestId(`apps-latest-${appId}`)).toContainText("1.0.0");
        const mine = await ok(await root(), `${APP}/AppList`, { teamId: ROOT_TEAM, q: name, page: { page: 1, limit: 20 } });
        expect(num((mine.items as Json[])[0]?.versionCount), "the app's versions").toBe(1);
      });
    });

    test("Root adds an app with a PNG icon, a short description and a Markdown guide", async ({ page }) => {
      const name = appName("Guided");
      const description = "Reads marketplace orders straight into the warehouse.";

      await asRootIn(page);
      await openApps(page);
      const form = page.getByTestId("app-form");
      await page.getByTestId("apps-add").click();
      await expect(form).toBeVisible();
      await form.getByTestId("app-form-name").fill(name);
      const picker = form.getByTestId("app-form-icon");
      const preview = picker.getByTestId("app-form-icon-preview");
      const caption = picker.getByTestId("app-form-icon-caption");
      const pick = picker.getByTestId("app-form-icon-pick");

      await test.step("Tambah Aplikasi: a PNG icon ≤ 1 MB → its preview, its name · size, Ganti · Hapus", async () => {
        // None yet: the letter tile the app would show, Pilih.
        await expectLetterTile(preview, name);
        await expect(caption).toHaveText("No icon — the first letter shows");
        await expect(pick).toHaveAttribute("data-action", "pick");
        await expect(pick).toHaveText("Choose");
        await expect(picker.getByTestId("app-form-icon-remove")).toHaveCount(0);

        await picker.getByTestId("app-form-icon-input").setInputFiles({ name: "applist-guided.png", mimeType: "image/png", buffer: RED_PNG });
        await expectPicture(preview);
        await expect(caption).toHaveText("applist-guided.png · 1 KB");
        await expect(pick).toHaveAttribute("data-action", "replace");
        await expect(pick).toHaveText("Change");
        await expect(picker.getByTestId("app-form-icon-remove")).toHaveText("Remove");
        await expect(picker.getByTestId("app-form-icon-refusal")).toHaveCount(0);
      });

      await test.step("a description: its count n/300", async () => {
        const box = form.getByTestId("app-form-description");
        await expect(box).toHaveAttribute("maxlength", "300");
        await box.fill(description);
        await expect(form.getByTestId("app-form-description-count")).toHaveText(`${description.length}/300`);
      });

      const editor = form.getByTestId("app-form-usage");

      await test.step("a guide: Tulis, then Pratinjau draws a heading, a numbered list and a link", async () => {
        await expect(editor).toHaveAttribute("data-tab", "write");
        await expect(editor.getByTestId("app-form-usage-write")).toHaveText("Write");
        await expect(editor.getByTestId("app-form-usage-hint")).toHaveText("# heading · **bold** · 1. step · [link](https://…)");
        await editor.getByTestId("app-form-usage-input").fill(GUIDE);
        await expect(editor.getByTestId("app-form-usage-count")).toHaveText(`${GUIDE.length}/5000`);

        await editor.getByTestId("app-form-usage-preview").click();
        await expect(editor).toHaveAttribute("data-tab", "preview");
        const drawn = editor.getByTestId("app-form-usage-rendered");
        await expect(drawn).toBeVisible();
        // The `#` heading drawn as a card-sized title, two levels below the page's own (an h3).
        const heading = drawn.locator('[data-md="h1"]');
        await expect(heading).toHaveText("Install the kit");
        await expect(heading).toHaveJSProperty("tagName", "H3");
        // The numbered list, its three steps (the marks drawn, not shown).
        await expect(drawn.locator('ol[data-md="ol"]')).toHaveCount(1);
        await expect(drawn.locator('[data-md="ol"] > [data-md="li"]')).toHaveText(GUIDE_STEPS);
        await expect(drawn.locator("strong")).toHaveText(["Developer mode", "Load unpacked"]);
        // The link: its words, its address, a new tab with no way back.
        const link = drawn.locator("a[data-md-link]");
        await expect(link).toHaveText("full guide");
        await expect(link).toHaveAttribute("href", GUIDE_LINK);
        await expect(link).toHaveAttribute("target", "_blank");
        await expect(link).toHaveAttribute("rel", "noopener noreferrer");
        await expect(drawn).not.toContainText("**");

        // Back on Tulis, the text as typed.
        await editor.getByTestId("app-form-usage-write").click();
        await expect(editor).toHaveAttribute("data-tab", "write");
        await expect(editor.getByTestId("app-form-usage-input")).toHaveValue(GUIDE);
      });

      await test.step("Simpan → the icon goes up, the app is added, and its row shows the picture", async () => {
        await form.getByTestId("app-form-show-warehouse").click();
        const calls = watchCalls(page);
        const confirmed = answerOf(page, `${DOC}/ConfirmUpload`);
        const created = answerOf(page, `${APP}/AppCreate`);
        await form.getByTestId("app-form-save").click();
        const iconDocumentId = String((await (await confirmed).json()).document.id);
        const res = await created;
        expect(res.status(), "AppCreate").toBe(200);
        const app = (await res.json()).app as Json;
        await expect(form).toBeHidden();
        calls.stop();

        // The icon as a PUBLIC app icon of the root team, uploaded on the save, then named on AppCreate with the guide.
        expect(calls.names()).toEqual(["RequestUpload", "PUT", "ConfirmUpload", "AppCreate"]);
        expect(calls.body("RequestUpload")).toMatchObject({ teamId: ROOT_TEAM, resourceType: APP_ICON, contentType: "image/png" });
        expect(calls.body("AppCreate")).toMatchObject({ name, description, usage: GUIDE, iconDocumentId, showTo: [WAREHOUSE] });

        const appId = String(app.id);
        const iconUrl = String(app.iconUrl ?? "");
        expect(iconUrl, "the app's icon url").not.toBe("");
        const row = page.getByTestId(`apps-row-${appId}`);
        await expect(row.getByTestId(`apps-name-${appId}`)).toHaveText(name);
        await expect(row.getByTestId(`apps-description-${appId}`)).toHaveText(description);
        await expectPicture(row.getByTestId(`apps-icon-${appId}`), iconUrl);

        // Kept as typed: the guide, the description, the icon.
        const kept = await rootGet(appId);
        expect(kept.usage, "the guide kept").toBe(GUIDE);
        expect(kept.description).toBe(description);
        expect(kept.iconUrl).toBe(iconUrl);
      });
    });

    test("an icon over 1 MB or a GIF is refused inside the dialog before any upload", async ({ page }) => {
      const name = appName("Refused Icon");

      await asRootIn(page);
      await openApps(page);
      const calls = watchCalls(page);
      const form = page.getByTestId("app-form");
      await page.getByTestId("apps-add").click();
      await expect(form).toBeVisible();
      await form.getByTestId("app-form-name").fill(name);
      const picker = form.getByTestId("app-form-icon");
      const refusal = picker.getByTestId("app-form-icon-refusal");

      /** The picker as it was: no icon, the letter tile, Pilih — and nothing sent. */
      const stillNone = async () => {
        await expectLetterTile(picker.getByTestId("app-form-icon-preview"), name);
        await expect(picker.getByTestId("app-form-icon-caption")).toHaveText("No icon — the first letter shows");
        await expect(picker.getByTestId("app-form-icon-pick")).toHaveAttribute("data-action", "pick");
        await expect(picker.getByTestId("app-form-icon-remove")).toHaveCount(0);
        await expect(form).toBeVisible();
        expect(calls.names(), "a call sent for a refused icon").toEqual([]);
      };

      await test.step("a 2 MB PNG icon → refused inside the dialog, nothing uploaded", async () => {
        await picker.getByTestId("app-form-icon-input").setInputFiles({ name: "applist-big.png", mimeType: "image/png", buffer: BIG_PNG });
        await expect(refusal).toHaveAttribute("data-reason", "size");
        await expect(refusal).toHaveText("applist-big.png is 2 MB — an icon is at most 1 MB. Pick a smaller picture.");
        await stillNone();
      });

      await test.step("a GIF icon → refused inside the dialog, nothing uploaded", async () => {
        await picker.getByTestId("app-form-icon-input").setInputFiles({ name: "applist-icon.gif", mimeType: "image/gif", buffer: GIF });
        await expect(refusal).toHaveAttribute("data-reason", "type");
        await expect(refusal).toHaveText("applist-icon.gif is not a PNG, JPG or WebP picture — pick another.");
        await stillNone();
      });

      await test.step("Simpan after both → the app is added with no icon; still nothing uploaded", async () => {
        await form.getByTestId("app-form-show-root").click();
        const created = answerOf(page, `${APP}/AppCreate`);
        await form.getByTestId("app-form-save").click();
        const res = await created;
        expect(res.status(), "AppCreate").toBe(200);
        const appId = String((await res.json()).app.id);
        await expect(form).toBeHidden();
        calls.stop();
        expect(calls.names()).toEqual(["AppCreate"]);
        expect(calls.body("AppCreate")).not.toHaveProperty("iconDocumentId");
        await expectLetterTile(page.getByTestId(`apps-icon-${appId}`), name);
        expect(String((await rootGet(appId)).iconUrl ?? ""), "the app's icon url").toBe("");
      });
    });

    test("Ubah from the list waits for the guide, keeps it, and keeps, replaces or removes the icon", async ({ page }) => {
      const name = appName("Edit Guide");
      const firstIcon = await rootUpload(APP_ICON, "image/png", RED_PNG, "applist-red.png");
      const created = (await ok(await root(), `${APP}/AppCreate`, {
        name,
        description: "Before the edit.",
        showTo: [ROOT],
        usage: GUIDE,
        iconDocumentId: firstIcon,
      })).app as Json;
      const app = String(created.id);
      const firstUrl = String(created.iconUrl ?? "");
      expect(firstUrl, "the seeded icon's url").not.toBe("");
      // The list carries no guide — only AppGet does, so Ubah must read it.
      const row = await ok(await root(), `${APP}/AppList`, { teamId: ROOT_TEAM, q: name, page: { page: 1, limit: 20 } });
      expect(String((row.items as Json[])[0]?.usage ?? ""), "AppList's guide").toBe("");

      await asRootIn(page);
      await openApps(page);
      const icon = page.getByTestId(`apps-icon-${app}`);
      await expectPicture(icon, firstUrl);
      const form = page.getByTestId("app-form");
      const save = form.getByTestId("app-form-save");
      const picker = form.getByTestId("app-form-icon");

      await test.step("Ubah from the list → Simpan stays off with \"Memuat Cara pakai…\" until the guide is read, then the guide is in the editor", async () => {
        // AppGet held until the waiting form is read.
        let release!: () => void;
        const gate = new Promise<void>((resolve) => (release = resolve));
        let held = false;
        const hold = async (route: Route) => {
          if (route.request().method() !== "POST") return route.continue();
          held = true;
          await gate;
          await route.continue();
        };
        await page.route(`**/warehouse.${APP}/AppGet`, hold);
        try {
          await rowMenu(page, app, "edit");
          await expect(form).toBeVisible();
          await expect.poll(() => held, { message: "AppGet sent" }).toBe(true);
          await expect(form.getByTestId("app-form-name")).toHaveValue(name);
          await expect(form.getByTestId("app-form-loading")).toHaveText("Reading the guide…");
          await expect(form.getByTestId("app-form-usage-loading")).toBeVisible();
          // No editor to type into before the guide is read, and no save.
          await expect(form.getByTestId("app-form-usage")).toHaveCount(0);
          await expect(save).toBeDisabled();
          // The loading line stands where the ready line goes.
          await expect(form.locator('[data-testid^="app-form-ready-"]')).toHaveCount(0);
        } finally {
          release();
        }
        await expect(form.getByTestId("app-form-usage-input")).toHaveValue(GUIDE);
        await expect(form.getByTestId("app-form-loading")).toHaveCount(0);
        await expect(form.getByTestId("app-form-usage-loading")).toHaveCount(0);
        await expect(save).toBeEnabled();
        await page.unroute(`**/warehouse.${APP}/AppGet`, hold);
      });

      await test.step("Simpan with the icon untouched → the guide and the icon stay", async () => {
        await expectPicture(picker.getByTestId("app-form-icon-preview"), firstUrl);
        await expect(picker.getByTestId("app-form-icon-caption")).toHaveText("The app's icon");
        await form.getByTestId("app-form-description").fill("After the first edit.");
        const calls = watchCalls(page);
        const updated = answerOf(page, `${APP}/AppUpdate`);
        await save.click();
        expect((await updated).status(), "AppUpdate").toBe(200);
        await expect(form).toBeHidden();
        calls.stop();
        // The guide sent whole; the icon neither replaced nor removed.
        expect(calls.names()).toEqual(["AppUpdate"]);
        const sent = calls.body("AppUpdate");
        expect(sent).toMatchObject({ appId: app, usage: GUIDE, description: "After the first edit." });
        expect(sent).not.toHaveProperty("iconDocumentId");
        expect(sent.removeIcon ?? false, "removeIcon").toBe(false);

        await expect(page.getByTestId(`apps-description-${app}`)).toHaveText("After the first edit.");
        await expectPicture(icon, firstUrl);
        const kept = await rootGet(app);
        expect(kept.usage, "the guide kept").toBe(GUIDE);
        expect(kept.iconUrl, "the icon kept").toBe(firstUrl);
      });

      let secondUrl = "";

      await test.step("Ganti on the icon → the new picture", async () => {
        await openEdit(page, app, GUIDE);
        const pick = picker.getByTestId("app-form-icon-pick");
        await expect(pick).toHaveAttribute("data-action", "replace");
        await expect(pick).toHaveText("Change");
        await picker.getByTestId("app-form-icon-input").setInputFiles({ name: "applist-blue.png", mimeType: "image/png", buffer: BLUE_PNG });
        await expect(picker.getByTestId("app-form-icon-caption")).toHaveText("applist-blue.png · 1 KB");
        await expect(picker.getByTestId("app-form-icon-preview")).toHaveAttribute("src", /^blob:/);

        const calls = watchCalls(page);
        const confirmed = answerOf(page, `${DOC}/ConfirmUpload`);
        const updated = answerOf(page, `${APP}/AppUpdate`);
        await save.click();
        const iconDocumentId = String((await (await confirmed).json()).document.id);
        expect((await updated).status(), "AppUpdate").toBe(200);
        await expect(form).toBeHidden();
        calls.stop();
        expect(calls.names()).toEqual(["RequestUpload", "PUT", "ConfirmUpload", "AppUpdate"]);
        expect(calls.body("AppUpdate")).toMatchObject({ appId: app, usage: GUIDE, iconDocumentId });

        const kept = await rootGet(app);
        secondUrl = String(kept.iconUrl ?? "");
        expect(secondUrl, "the new icon's url").not.toBe("");
        expect(secondUrl, "the new icon's url").not.toBe(firstUrl);
        expect(kept.usage, "the guide kept").toBe(GUIDE);
        await expectPicture(icon, secondUrl);
      });

      await test.step("Hapus on the icon → the letter tile", async () => {
        await openEdit(page, app, GUIDE);
        await expectPicture(picker.getByTestId("app-form-icon-preview"), secondUrl);
        await picker.getByTestId("app-form-icon-remove").click();
        const formTone = await expectLetterTile(picker.getByTestId("app-form-icon-preview"), name);
        await expect(picker.getByTestId("app-form-icon-caption")).toHaveText("No icon — the first letter shows");
        await expect(picker.getByTestId("app-form-icon-pick")).toHaveAttribute("data-action", "pick");

        const calls = watchCalls(page);
        const updated = answerOf(page, `${APP}/AppUpdate`);
        await save.click();
        expect((await updated).status(), "AppUpdate").toBe(200);
        await expect(form).toBeHidden();
        calls.stop();
        expect(calls.names()).toEqual(["AppUpdate"]);
        expect(calls.body("AppUpdate")).toMatchObject({ appId: app, usage: GUIDE, removeIcon: true });
        expect(calls.body("AppUpdate")).not.toHaveProperty("iconDocumentId");

        // The row's tile: the name's letter, the same colour the form showed (one function of the name).
        const rowTone = await expectLetterTile(icon, name);
        expect(rowTone, "the tile's colour in the row and in the form").toBe(formTone);
        const kept = await rootGet(app);
        expect(String(kept.iconUrl ?? ""), "the icon taken off").toBe("");
        expect(kept.usage, "the guide kept").toBe(GUIDE);
      });
    });

    // #534 — docs/technical/architecture/context_decision.md#each-service-declares-its-refusals-as-one-error-oneof: the
    // form and Unggah Versi read their save's AppServiceError CASE, never its Connect code. One ALREADY_EXISTS holds two
    // cases on each: AppUpdate's taken name OR another app's icon (`icon_taken`), AppVersionCreate's taken version OR a file
    // already another version's (`file_taken`). The screen never sends either by itself (each save uploads a fresh icon or
    // file), so the screen's own request is rewritten on its way out to name the other app's icon / the used file, and the
    // REAL server answers. Before #534 both read as the taken name / version.
    test("regression: Ubah sending another app's icon and Unggah Versi another version's file are each said as their own case — never a taken name or version (#534)", async ({ page }) => {
      const holderIcon = await rootUpload(APP_ICON, "image/png", RED_PNG, "applist-holder.png");
      await ok(await root(), `${APP}/AppCreate`, { name: appName("Icon Holder"), showTo: [ROOT], iconDocumentId: holderIcon });
      const name = appName("Crafted Refusal");
      const app = String(((await ok(await root(), `${APP}/AppCreate`, { name, showTo: [ROOT], usage: GUIDE })).app as Json).id);
      const usedFile = await rootUpload(APP_FILE, "application/zip", zipOf(`${app} 1.0.0 used ${SUFFIX}`), "applist-used.zip");
      await ok(await root(), `${APP}/AppVersionCreate`, { appId: app, version: "1.0.0", note: "", documentId: usedFile });

      /** The screen's POST to `method`, sent with `change` laid over its JSON body. */
      const rewrite = (method: string, change: Json) =>
        page.route(`**/warehouse.${method}`, async (route) => {
          if (route.request().method() !== "POST") return route.continue();
          await route.continue({ postData: JSON.stringify({ ...((route.request().postDataJSON() ?? {}) as Json), ...change }) });
        });
      /** The answer is `code` with ONE AppServiceError detail whose case is `kase`. */
      const refusedWith = async (res: Awaited<ReturnType<typeof answerOf>>, code: string, kase: string) => {
        const body = (await res.json()) as Json;
        expect(body.code, `${res.url()}: ${res.status()} ${JSON.stringify(body)}`).toBe(code);
        const details = ((body.details ?? []) as Json[]).filter((d) => d.type === "warehouse.app.v1.AppServiceError");
        expect(details, `one AppServiceError detail — ${JSON.stringify(body)}`).toHaveLength(1);
        expect(Object.keys((details[0]!.debug ?? {}) as Json), "its case").toEqual([kase]);
      };

      await asRootIn(page);
      await openApps(page);
      const form = page.getByTestId("app-form");
      const picker = form.getByTestId("app-form-icon");

      await test.step("regression: Ubah whose AppUpdate names another app's icon → iconTaken, said under the icon in its own words, the name not red", async () => {
        await openEdit(page, app, GUIDE);
        await picker.getByTestId("app-form-icon-input").setInputFiles({ name: "applist-crafted.png", mimeType: "image/png", buffer: BLUE_PNG });
        await expect(picker.getByTestId("app-form-icon-caption")).toHaveText("applist-crafted.png · 1 KB");
        await rewrite(`${APP}/AppUpdate`, { iconDocumentId: holderIcon });
        try {
          const updated = answerOf(page, `${APP}/AppUpdate`);
          await form.getByTestId("app-form-save").click();
          await refusedWith(await updated, "already_exists", "iconTaken");
        } finally {
          await page.unroute(`**/warehouse.${APP}/AppUpdate`);
        }
        const refusal = form.getByTestId("app-form-refusal");
        await expect(refusal).toHaveAttribute("data-reason", "icon-refused");
        await expect(refusal).toHaveText("The icon was not accepted: This icon is already another app's. — pick another picture.");
        await expect(refusal).not.toContainText("already named");
        await expect(form.getByTestId("app-form-name")).not.toHaveAttribute("aria-invalid");
        await expect(form).toBeVisible();
        await form.getByTestId("app-form-close").click();
        await expect(form).toBeHidden();
        expect(String((await rootGet(app)).iconUrl ?? ""), "the app still has no icon").toBe("");
      });

      await test.step("regression: Unggah Versi whose AppVersionCreate names another version's file → fileTaken, said in its own words, the version not red", async () => {
        const up = page.getByTestId("app-version-form");
        await rowMenu(page, app, "upload");
        await expect(up).toBeVisible();
        await up.getByTestId("app-version-form-version").fill("2.0.0");
        await up.getByTestId("app-version-form-file").setInputFiles({
          name: "applist-crafted.zip",
          mimeType: "application/zip",
          buffer: zipOf(`${name} 2.0.0 crafted`),
        });
        await rewrite(`${APP}/AppVersionCreate`, { documentId: usedFile });
        try {
          const created = answerOf(page, `${APP}/AppVersionCreate`);
          await up.getByTestId("app-version-form-submit").click();
          await refusedWith(await created, "already_exists", "fileTaken");
        } finally {
          await page.unroute(`**/warehouse.${APP}/AppVersionCreate`);
        }
        const refusal = up.getByTestId("app-version-form-refusal");
        await expect(refusal).toHaveAttribute("data-reason", "failed");
        await expect(refusal).toHaveText("This file is already another version's.");
        await expect(refusal).not.toContainText("already exists for this app");
        await expect(up.getByTestId("app-version-form-version")).not.toHaveAttribute("aria-invalid");
        await up.getByTestId("app-version-form-close").click();
        await expect(up).toBeHidden();
        const latest = page.getByTestId(`apps-latest-${app}`);
        await expect(latest).toContainText("1.0.0");
        await expect(latest).not.toContainText("2.0.0");
      });
    });

    test("Root unticks Warehouse and the warehouse no longer lists the app", async ({ page, browser }) => {
      const name = appName("Untick Kit");
      const app = await publish(name, [SELLING, WAREHOUSE]);
      await addVersion(app, "1.0.0");
      // An app the warehouse keeps — its row says the list has been read.
      const anchor = await publish(appName("Depot Anchor"), [WAREHOUSE]);
      await addVersion(anchor, "1.0.0");

      const staff = await tabOf(browser, ground.people.staff);
      try {
        await openApps(staff);
        await expect(staff.getByTestId(`apps-row-${app}`), "the warehouse lists it before").toBeVisible();

        await asRootIn(page);
        await openApps(page);
        const row = page.getByTestId(`apps-row-${app}`);

        await test.step("Root: Ubah, untick Warehouse → the row keeps Selling alone", async () => {
          await rowMenu(page, app, "edit");
          const form = page.getByTestId("app-form");
          await expect(form).toBeVisible();
          await expect(form.getByTestId("app-form-name")).toHaveValue(name);
          await expect(form.getByTestId("app-form-show-warehouse")).toHaveAttribute("data-state", "checked");
          await form.getByTestId("app-form-show-warehouse").click();
          await expect(form.getByTestId("app-form-show-warehouse")).toHaveAttribute("data-state", "unchecked");
          const updated = answerOf(page, `${APP}/AppUpdate`);
          await form.getByTestId("app-form-save").click();
          expect((await updated).status(), "AppUpdate").toBe(200);
          await expect(form).toBeHidden();
          await expect(row.getByTestId(`apps-show-${app}-selling`)).toBeVisible();
          await expect(row.getByTestId(`apps-show-${app}-warehouse`)).toHaveCount(0);
        });

        await test.step("the warehouse staff's /apps no longer lists it", async () => {
          await openApps(staff);
          await expect(staff.getByTestId(`apps-row-${anchor}`)).toBeVisible();
          await expect(staff.getByTestId(`apps-row-${app}`)).toHaveCount(0);
        });
      } finally {
        await staff.context().close();
      }
    });

    // The history moved from the list's dialog to the app's page: its "newest first, 10 a page" is the detail page's spec
    // (app_detail_page_wants_to_read_and_manage, then 3); deleting the NEWEST — the one before becoming Terbaru, the row's
    // newest following — is kept here, reached the list's way (⋯ → Detail).
    test("Root opens Detail from the row ⋯ and deletes the newest version on the app's page", async ({ page }) => {
      const name = appName("History Kit");
      const app = await publish(name, [ROOT]);
      // Three versions, 1.0.0 … 1.0.2 — the last made is the newest.
      const versions: { id: string }[] = [];
      for (let i = 0; i <= 2; i++) {
        versions.push(await addVersion(app, `1.0.${i}`, i === 2 ? "The newest" : `Build ${i}`, `applist-history-${i}.zip`));
      }
      const newest = versions[2]!;
      const before = versions[1]!;

      await asRootIn(page);
      await openApps(page);
      await rowMenu(page, app, "detail");
      await expectAppPage(page, app, name);
      const history = page.getByTestId("app-detail-history");
      const numbers = history.locator('[data-testid^="apps-version-number-"]');
      await expect(numbers).toHaveText(["1.0.2", "1.0.1", "1.0.0"]);
      await expect(history.getByTestId(`apps-version-latest-${newest.id}`)).toHaveText("Latest");

      await test.step("Hapus the newest → the one before becomes Terbaru, and the page's and the row's newest follow", async () => {
        await history.getByTestId(`apps-version-delete-${newest.id}`).click();
        const confirm = page.getByRole("alertdialog");
        await expect(confirm).toBeVisible();
        // The file goes with it, and it says which becomes the newest.
        await expect(confirm).toContainText("and its file with it");
        await expect(confirm).toContainText("1.0.1 becomes the latest");
        await confirm.getByTestId("confirm-action").click();
        await expect(confirm).toBeHidden();

        await expect(history.getByTestId(`apps-version-${newest.id}`)).toHaveCount(0);
        await expect(numbers).toHaveText(["1.0.1", "1.0.0"]);
        await expect(history.getByTestId(`apps-version-latest-${before.id}`)).toHaveText("Latest");
        await expect(history.locator('[data-testid^="apps-version-latest-"]')).toHaveCount(1);
        await expect(page.getByTestId("app-detail-latest-version")).toHaveText("1.0.1");

        await page.getByTestId("app-detail-back").click();
        await expect(page).toHaveURL(/\/apps$/);
        await expect(page.getByTestId(`apps-latest-${app}`)).toContainText("1.0.1");
      });
    });

    test("Root deletes an app — the confirm names its versions, then it is gone for everyone", async ({ page }) => {
      const name = appName("Retired Kit");
      const app = await publish(name, [ROOT, SELLING, WAREHOUSE]);
      await addVersion(app, "1.0");
      await addVersion(app, "1.1");
      const p = ground.people;
      // Every team type saw it.
      expect(await listed(p.cs.token, ground.selling, name), "the selling CS before").toEqual([name]);
      expect(await listed(p.staff.token, ground.warehouse, name), "the warehouse staff before").toEqual([name]);
      expect(await listed(p.administrator.token, ROOT_TEAM, name), "the Administrator before").toEqual([name]);

      await asRootIn(page);
      await openApps(page);
      const confirm = page.getByRole("alertdialog");

      await test.step("Hapus Aplikasi → the confirm names its versions", async () => {
        await rowMenu(page, app, "delete");
        await expect(confirm).toBeVisible();
        await expect(confirm).toContainText(`${name} is deleted with every version and its file: 1.1, 1.0.`);
      });

      await test.step("after it the app is gone for everyone", async () => {
        await confirm.getByTestId("confirm-action").click();
        await expect(confirm).toBeHidden();
        await expect(page.getByTestId(`apps-row-${app}`)).toHaveCount(0);

        expect(await listed(await root(), ROOT_TEAM, name), "Root").toEqual([]);
        expect(await listed(p.cs.token, ground.selling, name), "the selling CS").toEqual([]);
        expect(await listed(p.staff.token, ground.warehouse, name), "the warehouse staff").toEqual([]);
        expect(await listed(p.administrator.token, ROOT_TEAM, name), "the Administrator").toEqual([]);
      });
    });
  });

  // ── #258: the dialog on a short window — docs/technical/frontend/apps_decision.md#the-app-dialog-scrolls-inside-its-box ─
  //
  // The verdict (owner A, 2026-12-08): the shared Tambah / Ubah Aplikasi dialog never grows past the window — its box is
  // the window less the dialog's margins, the header (title + ×) at the top and the footer (the ready line · Tambah
  // Aplikasi / Simpan) at the bottom stay in view, and only the form between them scrolls. A dialog shorter than the
  // window (Unggah Versi) looks as before; a phone's bottom sheet is unchanged. ⚠ my-spec row: a refusal under the fold
  // scrolls into view inside the box on Simpan. No acceptance row names it — the steps are `regression:`.
  //
  // The window is a 1366 × 768 laptop's (the owner's case): with the icon picker and the Cara pakai editor the form is
  // about 964 px tall, so it does not fit there. Test ids (#258's note): <testId>-body (the part that scrolls) and
  // <testId>-footer on app-form and app-version-form.

  test.describe("the Tambah / Ubah dialog on a 1366 × 768 laptop (#258)", () => {
    const LAPTOP = { width: 1366, height: 768 };

    /** The dialog's open animation over: a box read mid-scale is smaller than the box. */
    async function settledBox(dialog: Locator) {
      await expect(dialog).toBeVisible();
      await dialog.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined))));
      const box = await dialog.boundingBox();
      expect(box, "the dialog's box").not.toBeNull();

      return box!;
    }

    /** The box stays inside the window, its × and its footer's `save` in view — the top edge too. */
    async function expectInsideTheWindow(page: Page, testId: string, save: string) {
      const dialog = page.getByTestId(testId);
      const box = await settledBox(dialog);
      const height = page.viewportSize()!.height;
      expect(box.y, "the box's top inside the window").toBeGreaterThanOrEqual(0);
      expect(box.y + box.height, "the box's bottom inside the window").toBeLessThanOrEqual(height);
      await expect(dialog.getByTestId(`${testId}-close`), "the × in view").toBeInViewport({ ratio: 1 });
      await expect(dialog.getByTestId(`${testId}-footer`), "the footer in view").toBeInViewport({ ratio: 1 });
      await expect(dialog.getByTestId(save), "the save in view").toBeInViewport({ ratio: 1 });

      return box;
    }

    /** The body's scroll: its height, the part shown, and where it is scrolled to. */
    const scrollOf = (body: Locator) =>
      body.evaluate((el) => ({ height: el.scrollHeight, shown: el.clientHeight, top: el.scrollTop, overflow: getComputedStyle(el).overflowY }));

    /** Scrolled to its end: the body's last part in view, its first one gone above — the header and the save kept. */
    async function scrollToTheEnd(page: Page, top: number) {
      const form = page.getByTestId("app-form");
      const body = form.getByTestId("app-form-body");
      await body.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      await expect.poll(async () => (await scrollOf(body)).top, { message: "the body scrolled" }).toBeGreaterThan(0);
      await expect(form.getByTestId("app-form-usage-field"), "Cara pakai, the last field, in view").toBeInViewport();
      await expect(form.getByTestId("app-form-name"), "the name, the first field, scrolled away").not.toBeInViewport();
      // Only the form moved: the box did not, and its × and its save are where they were.
      const box = await expectInsideTheWindow(page, "app-form", "app-form-save");
      expect(Math.round(box.y), "the box did not move").toBe(Math.round(top));
    }

    test("Tambah Aplikasi stays inside the window — the × and the save in view, only the form scrolls — and saves from there", async ({ page }) => {
      const name = appName("Laptop Add");
      await page.setViewportSize(LAPTOP);
      await asRootIn(page);
      await openApps(page);
      const form = page.getByTestId("app-form");
      const body = form.getByTestId("app-form-body");
      let top = 0;

      await test.step("regression: Tambah Aplikasi opens inside the window, its × and its save in view", async () => {
        await page.getByTestId("apps-add").click();
        top = (await expectInsideTheWindow(page, "app-form", "app-form-save")).y;
        expect(page.viewportSize(), "the laptop's window").toEqual(LAPTOP);
      });

      await test.step("regression: the form is taller than its box and scrolls inside it", async () => {
        const scroll = await scrollOf(body);
        expect(scroll.overflow, "the body scrolls").toMatch(/^(auto|scroll)$/);
        expect(scroll.height, "the form is taller than the part shown").toBeGreaterThan(scroll.shown);
      });

      await test.step("regression: scrolled to Cara pakai, the × and the save stay where they were", async () => {
        await scrollToTheEnd(page, top);
      });

      await test.step("regression: filled and saved from the footer — the app is made", async () => {
        await form.getByTestId("app-form-name").fill(name);
        await form.getByTestId("app-form-show-root").click();
        await form.getByTestId("app-form-usage-input").fill(GUIDE);
        await expect(form.getByTestId("app-form-ready-ready")).toBeVisible();
        const created = answerOf(page, `${APP}/AppCreate`);
        await form.getByTestId("app-form-save").click();
        expect((await created).status(), "AppCreate").toBe(200);
        await expect(form).toBeHidden();
        expect(await listed(await root(), ROOT_TEAM, name)).toEqual([name]);
      });
    });

    test("Ubah with a guide stays inside the window too — the guide scrolls inside, Simpan in view and keeps it", async ({ page }) => {
      const name = appName("Laptop Edit");
      const app = String(((await ok(await root(), `${APP}/AppCreate`, { name, description: "Before.", showTo: [ROOT], usage: GUIDE })).app as Json).id);
      await page.setViewportSize(LAPTOP);
      await asRootIn(page);
      await openApps(page);
      const form = page.getByTestId("app-form");
      let top = 0;

      await test.step("regression: Ubah opens inside the window, the guide read, its × and Simpan in view", async () => {
        await openEdit(page, app, GUIDE);
        top = (await expectInsideTheWindow(page, "app-form", "app-form-save")).y;
        const scroll = await scrollOf(form.getByTestId("app-form-body"));
        expect(scroll.height, "the form is taller than the part shown").toBeGreaterThan(scroll.shown);
      });

      await test.step("regression: scrolled to the guide, Simpan saves the edit and keeps the guide", async () => {
        await scrollToTheEnd(page, top);
        await form.getByTestId("app-form-description").fill("After the laptop edit.");
        const updated = answerOf(page, `${APP}/AppUpdate`);
        await form.getByTestId("app-form-save").click();
        expect((await updated).status(), "AppUpdate").toBe(200);
        await expect(form).toBeHidden();
        const saved = await rootGet(app);
        expect(String(saved.description ?? "")).toBe("After the laptop edit.");
        expect(String(saved.usage ?? ""), "the guide kept").toBe(GUIDE);
      });
    });

    test("a refusal under the fold scrolls into view inside the box on Tambah Aplikasi", async ({ page }) => {
      const name = appName("Laptop Taken");
      await publish(name, [ROOT]);
      await page.setViewportSize(LAPTOP);
      await asRootIn(page);
      await openApps(page);
      const form = page.getByTestId("app-form");
      const body = form.getByTestId("app-form-body");
      const refusal = form.getByTestId("app-form-refusal");

      await test.step("regression: a used name, saved with Cara pakai in view → the refusal scrolls into view, in the box", async () => {
        await page.getByTestId("apps-add").click();
        const top = (await expectInsideTheWindow(page, "app-form", "app-form-save")).y;
        await form.getByTestId("app-form-name").fill(name);
        await form.getByTestId("app-form-show-root").click();
        await scrollToTheEnd(page, top);
        const scrolled = (await scrollOf(body)).top;

        await form.getByTestId("app-form-save").click();
        await expect(refusal).toHaveAttribute("data-reason", "name-taken");
        await expect(refusal, "the refusal in view").toBeInViewport({ ratio: 1 });
        // …because the BODY scrolled up to it: it sits inside the part shown, and the box still fits the window.
        expect((await scrollOf(body)).top, "the body scrolled up").toBeLessThan(scrolled);
        const shown = (await body.boundingBox())!;
        const line = (await refusal.boundingBox())!;
        expect(line.y, "the refusal below the body's top").toBeGreaterThanOrEqual(shown.y - 1);
        expect(line.y + line.height, "the refusal above the body's bottom").toBeLessThanOrEqual(shown.y + shown.height + 1);
        await expectInsideTheWindow(page, "app-form", "app-form-save");
        await form.getByTestId("app-form-close").click();
        await expect(form).toBeHidden();
        expect(await listed(await root(), ROOT_TEAM, name), "still the one app of that name").toEqual([name]);
      });
    });

    test("Unggah Versi on the same laptop: inside the window, its submit in view", async ({ page }) => {
      const app = await publish(appName("Laptop Upload"), [ROOT]);
      await page.setViewportSize(LAPTOP);
      await asRootIn(page);
      await openApps(page);

      await test.step("regression: the shorter dialog sits inside the window as before, its × and submit in view", async () => {
        await rowMenu(page, app, "upload");
        await expectInsideTheWindow(page, "app-version-form", "app-version-form-submit");
        await page.getByTestId("app-version-form-close").click();
        await expect(page.getByTestId("app-version-form")).toBeHidden();
      });
    });

    test("on a phone Tambah Aplikasi is still the bottom sheet — its form scrolls inside, the save in view", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await asRootIn(page);
      await openApps(page);
      const sheet = page.getByTestId("app-form");

      await test.step("regression: a sheet from the window's bottom edge, its save in view and its body scrolling", async () => {
        await page.getByTestId("apps-add").click();
        const box = await settledBox(sheet);
        expect(Math.round(box.y + box.height), "the sheet sits on the bottom edge").toBe(844);
        await expect(sheet.getByTestId("app-form-save"), "the save in view").toBeInViewport({ ratio: 1 });
        const scroll = await scrollOf(sheet.getByTestId("app-form-body"));
        expect(scroll.height, "the form is taller than the part shown").toBeGreaterThan(scroll.shown);
        await sheet.getByTestId("app-form-close").click();
        await expect(sheet).toBeHidden();
      });
    });
  });

  // ── the teams read: #242 thens 8–9, 13–14; #251 thens 2, 10 ────────────────────────────────────────────────────────

  test.describe("the teams read and download the apps", () => {
    /** Every row of a member's page: Unduh, and Detail to the row's own page — no Riwayat, no ⋯. The built-in Agen AI
     *  (MCP) leads the list with NO version (#365, the-mcp-is-a-built-in-app): its own row (#367) is Detail alone —
     *  *Built-in* in the version column, no Unduh, no ⋯ (the-mcp-app-prototype-is-accepted, *the list row*). */
    async function expectMemberRows(page: Page) {
      const connector = await mcpAppId();
      const rows = await page.getByTestId("apps-table").evaluate((table) =>
        [...table.querySelectorAll('tbody tr[data-testid^="apps-row-"]')].map((tr) => {
          const id = tr.getAttribute("data-testid")!.slice("apps-row-".length);
          return {
            id,
            download: tr.querySelectorAll(`[data-testid="apps-download-${id}"]`).length,
            detail: tr.querySelector(`[data-testid="apps-detail-${id}"]`)?.getAttribute("href") ?? "",
            history: tr.querySelectorAll('[data-testid^="apps-history-"]').length,
            menu: tr.querySelectorAll(`[data-testid="apps-actions-${id}"]`).length,
          };
        }),
      );
      expect(rows.length, "rows on the page").toBeGreaterThan(1);
      expect(rows[0]!.id, "the built-in Agen AI (MCP) is the first row").toBe(connector);
      expect(rows[0], "the Agen AI (MCP) row: Detail to its page, no Unduh, no Riwayat, no ⋯").toEqual({
        id: connector,
        download: 0,
        detail: `/apps/${connector}`,
        history: 0,
        menu: 0,
      });
      await expect(page.getByTestId(`apps-built-in-${connector}`)).toHaveText("Built-in");
      await expect(page.getByTestId(`apps-icon-${connector}`)).toHaveAttribute("data-kind", "glyph");
      expect(
        rows.filter((r) => r.id !== connector).filter((r) => r.download !== 1 || r.detail !== `/apps/${r.id}` || r.history !== 0 || r.menu !== 0),
        "rows without Unduh + Detail, or with Riwayat / ⋯",
      ).toEqual([]);
    }

    test("a selling CS lists the app with Unduh + Detail, downloads it, and Detail opens its page", async ({ page }) => {
      const name = appName("Kit");
      const app = await publish(name, [SELLING, WAREHOUSE], "Unzip it.");
      const v = await addVersion(app, "1.0.0", "First release", "applist-kit.zip");

      await asMember(page, ground.people.cs);
      // Every link the page asks for — none on render, one per click.
      let minted = 0;
      page.on("request", (r) => {
        if (r.method() === "POST" && isRpc(r.url(), `${APP}/AppVersionDownloadUrl`)) minted += 1;
      });
      await openApps(page);
      const row = page.getByTestId(`apps-row-${app}`);

      await test.step("a selling CS opens /apps → each row Unduh + Detail (no Riwayat), no ticks, no ⋯, no Tambah", async () => {
        await expect(row.getByTestId(`apps-name-${app}`)).toHaveText(name);
        await expect(row.getByTestId(`apps-description-${app}`)).toHaveText("Unzip it.");
        await expect(row.getByTestId(`apps-latest-${app}`)).toContainText("1.0.0");
        await expect(row.getByTestId(`apps-latest-date-${app}`)).toHaveText(new RegExp(`^${todayShort()} \\d{2}:\\d{2}$`));
        await expect(row.getByTestId(`apps-download-${app}`)).toBeVisible();
        await expect(row.getByTestId(`apps-detail-${app}`)).toHaveText("Detail");
        await expect(row.getByTestId(`apps-history-${app}`)).toHaveCount(0);
        await expect(row.getByTestId(`apps-show-${app}`)).toHaveCount(0);
        await expect(row.getByTestId(`apps-uploader-${app}`)).toHaveCount(0);
        await expect(row.getByTestId(`apps-actions-${app}`)).toHaveCount(0);
        await expect(page.getByTestId("apps-add")).toHaveCount(0);
        await expect(page.getByTestId("apps-page")).not.toHaveAttribute("data-manages");
        await expectMemberRows(page);
      });

      await test.step("Unduh downloads \"<app name>-1.0.0.zip\"; the link is asked on the click", async () => {
        expect(minted, "a link minted on render").toBe(0);
        // The link opens in a new tab (noopener — no `popup`), which downloads it; a download a new window starts may be
        // reported on its opener, so both are heard.
        let download: Download | undefined;
        const caught = (d: Download) => (download = d);
        page.on("download", caught);
        page.context().on("page", (tab) => tab.on("download", caught));
        const answered = answerOf(page, `${APP}/AppVersionDownloadUrl`);
        await row.getByTestId(`apps-download-${app}`).click();
        const res = await answered;
        expect(res.status(), "AppVersionDownloadUrl").toBe(200);
        expect(String((await res.json()).url), "the link").not.toBe("");
        expect(minted, "links minted by one click").toBe(1);

        await expect.poll(() => download?.suggestedFilename(), { message: "the download", timeout: 15_000 }).toBe(`${name}-1.0.0.zip`);
        expect(readFileSync(await download!.path()).equals(v.bytes), "the version's bytes").toBe(true);
      });

      await test.step("Detail opens /apps/<id>", async () => {
        await row.getByTestId(`apps-detail-${app}`).click();
        await expectAppPage(page, app, name);
      });
    });

    test("a warehouse staff lists the app ticked Warehouse with Unduh + Detail, not one ticked Selling only", async ({ page }) => {
      const sharedName = appName("Depot Kit");
      const shared = await publish(sharedName, [SELLING, WAREHOUSE]);
      await addVersion(shared, "1.0.0");
      const sellerName = appName("Seller Kit");
      const sellerOnly = await publish(sellerName, [SELLING]);
      await addVersion(sellerOnly, "1.0.0");

      await asMember(page, ground.people.staff);
      await openApps(page);
      const row = page.getByTestId(`apps-row-${shared}`);

      await test.step("a warehouse staff → the app ticked Warehouse; each row Unduh + Detail (no Riwayat)", async () => {
        await expect(row.getByTestId(`apps-name-${shared}`)).toHaveText(sharedName);
        await expect(row.getByTestId(`apps-download-${shared}`)).toBeVisible();
        await expect(row.getByTestId(`apps-detail-${shared}`)).toHaveText("Detail");
        await expect(row.getByTestId(`apps-history-${shared}`)).toHaveCount(0);
        await expect(row.getByTestId(`apps-actions-${shared}`)).toHaveCount(0);
        await expect(row.getByTestId(`apps-show-${shared}`)).toHaveCount(0);
        await expectMemberRows(page);
      });

      await test.step("an app ticked Selling only is not listed", async () => {
        await expect(page.getByTestId(`apps-row-${sellerOnly}`)).toHaveCount(0);
        // …while the selling team does list it.
        expect(await listed(ground.people.cs.token, ground.selling, sellerName)).toEqual([sellerName]);
      });

      await test.step("Detail opens /apps/<id>", async () => {
        await row.getByTestId(`apps-detail-${shared}`).click();
        await expectAppPage(page, shared, sharedName);
      });
    });

    test("the root team's Administrator lists only the Root-ticked apps that have a version", async ({ page }) => {
      const officeName = appName("Office Kit");
      const office = await publish(officeName, [ROOT]);
      await addVersion(office, "1.0.0");
      const officeDraft = await publish(appName("Office Draft"), [ROOT]);
      const field = await publish(appName("Field Kit"), [SELLING, WAREHOUSE]);
      await addVersion(field, "1.0.0");

      await asMember(page, ground.people.administrator);
      await openApps(page);
      const row = page.getByTestId(`apps-row-${office}`);

      await test.step("the root team's Administrator → only apps ticked Root that have a version", async () => {
        await expect(row.getByTestId(`apps-name-${office}`)).toHaveText(officeName);
        await expect(page.getByTestId(`apps-row-${officeDraft}`)).toHaveCount(0);
        await expect(page.getByTestId(`apps-row-${field}`)).toHaveCount(0);
        // No row of its page lacks a version: the built-in Agen AI (MCP), which has none by design (#365), reads *Built-in*
        // — never *No version yet* (#367).
        const mcp = await mcpAppId();
        await expect(page.locator('[data-testid^="apps-no-version-"]')).toHaveCount(0);
        await expect(page.getByTestId(`apps-built-in-${mcp}`)).toHaveText("Built-in");
      });

      await test.step("no Tambah, no ⋯ — Unduh + Detail", async () => {
        await expect(page.getByTestId("apps-page")).not.toHaveAttribute("data-manages");
        await expect(page.getByTestId("apps-add")).toHaveCount(0);
        await expect(row.getByTestId(`apps-actions-${office}`)).toHaveCount(0);
        await expect(row.getByTestId(`apps-show-${office}`)).toHaveCount(0);
        await expect(row.getByTestId(`apps-uploader-${office}`)).toHaveCount(0);
        await expect(row.getByTestId(`apps-download-${office}`)).toBeVisible();
        await expect(row.getByTestId(`apps-detail-${office}`)).toHaveAttribute("href", `/apps/${office}`);
        await expect(row.getByTestId(`apps-history-${office}`)).toHaveCount(0);
      });
    });

    test("a team with nothing shared reads the empty hint", async ({ page }) => {
      // A team lists every app ticked for its TYPE that has a version — whoever made it — so a worker's database (other
      // specs' apps) cannot promise a whole type with nothing shared. AppList is answered empty here instead.
      await asMember(page, ground.people.cs);
      let answered = 0;
      await page.route(`**/warehouse.${APP}/AppList`, async (route) => {
        const req = route.request();
        if (req.method() !== "POST") return route.continue();
        answered += 1;
        await route.fulfill({
          status: 200,
          headers: { "access-control-allow-origin": req.headers()["origin"] ?? "*", vary: "Origin" },
          contentType: "application/json",
          body: JSON.stringify({ items: [], pageInfo: { currentPage: 1, totalPage: 0, totalItems: "0" } }),
        });
      });
      await openApps(page);

      await test.step("a team with nothing shared → the empty hint, no button", async () => {
        expect(answered, "AppList answered empty").toBeGreaterThan(0);
        const empty = page.getByTestId("apps-empty");
        await expect(empty).toBeVisible();
        await expect(empty).toContainText("No app is shared with this team yet");
        await expect(empty.getByRole("button")).toHaveCount(0);
        await expect(page.getByTestId("apps-empty-add")).toHaveCount(0);
        await expect(page.getByTestId("apps-add")).toHaveCount(0);
        await expect(page.getByTestId("apps-pager")).toHaveCount(0);
      });
    });
  });
});
