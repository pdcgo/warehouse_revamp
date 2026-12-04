import { expect, test } from "@playwright/test";
import type { Download, Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { SUFFIX } from "../shared/restock_helpers";
import { asRoot, login, root, signInAs } from "../shared/metric_ground";

// ── An app's page /apps/<id> — #251, the detail page, the icon and the Markdown guide ────────────────────────────────
//
// Decisions: docs/technical/frontend/apps_decision.md#apps-detail-prototype-is-accepted (the owner's accept, 2026-12-04 —
// the live design) on docs/business/apps/context_decision.md#apps-get-a-detail-page-an-icon-and-a-markdown-guide (the
// feature): a back link to Aplikasi; the header — icon, name, Root's *Tampil untuk* badges, the WHOLE description;
// **Versi Terbaru** (number, date, uploader, size, *Diunduh sebagai …*, **Unduh**) in a card at the RIGHT of the guide on
// a desktop, FIRST on a phone (one column: header, Versi Terbaru, Cara Pakai, Riwayat Versi); **Cara Pakai** drawn from
// Markdown (no raw HTML, an image mark as a link, links in a new tab; none → no block, Root sees an add-a-guide hint);
// **Riwayat Versi** newest first, 10 a page; Root gets Unggah Versi + ⋯ (Ubah · Hapus); a not-found state (deleted, or
// not shown to this team) with the way back. Pictures: D:/hermes/profiles/revamp_dev/accepts/251/live/ (README).
//
// NO ACCEPTANCE ROWS (docs/acceptances has no apps folder): the thens are the hand-off note of #251 (numbered 3, 4, 5,
// 6 — the page's half —, 9, 10), written as plain steps. The list's thens (1, 2, 6–8 on the dialogs) are
// app_aplikasi_page_wants_to_publish_and_download.spec.ts'; the backend's (AppGet, the icon) app_root_team_wants_to_
// publish_an_app.spec.ts'.
//
// The screen is English (the e2e's default language): *Versi Terbaru* is "Latest Version", *Cara Pakai* "How to Use",
// *Riwayat Versi* "Version History", *Diunduh sebagai* "Downloads as", *Unggah Versi* "Upload Version", *Ubah · Hapus*
// "Edit · Delete", *Tampil untuk* "Shown to", *Tulis Panduan* "Write a Guide", *Aplikasi tidak ditemukan* "App not found".
//
// ⚠ THE APPS ARE GLOBAL within a worker's database (the list spec's live there too): every app here is named
// `E2E AppDetail <x> <SUFFIX>`, shown to ONE team type (Selling for the CS's pages, Root for Root's own), found by its id,
// and no step reads a whole list. Every app is seeded through AppService from the runner (Root's token) — the icon and the
// versions through RequestUpload → PUT → ConfirmUpload, as the two sibling specs do; the then's own action goes through
// the screen.
//
// GROUND (beforeAll, root from the runner): a selling team with its CS; the root team's Root (the seeded root user).
// THE KIT (beforeAll): one app shown to Selling with an icon, a long description, a guide and ELEVEN versions — the pages
// that only read it share it; an app shown to Selling with one version and no guide.

const PASSWORD = "e2e-appdetail-251";
const ROOT_TEAM = "1";
const APP = "app.v1.AppService";
const DOC = "document.v1.DocumentService";

const ROOT = "TEAM_TYPE_ROOT";
const SELLING = "TEAM_TYPE_SELLING";
const WAREHOUSE = "TEAM_TYPE_WAREHOUSE";
const APP_FILE = "DOCUMENT_RESOURCE_TYPE_APP_FILE";
const APP_ICON = "DOCUMENT_RESOURCE_TYPE_APP_ICON";
const KiB = 1024;

/** Every app of this spec carries it. */
const DTL = "E2E AppDetail";

// A real 1×1 PNG (the API spec's red one) — the app's icon.
const RED_PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO4IyICAALUAQVZcNPCAAAAAElFTkSuQmCC", "base64");

/** The kit's description — two lines, near the 300 cap, so "the whole" is more than the list's one line. */
const DESCRIPTION =
  `Reads marketplace orders straight into San Warehouse (${SUFFIX}). It runs in Chrome, reads the marketplace tab and ` +
  "keeps its settings per team.\nThe second line goes on: every word of a long description shows on the app's page, " +
  "none of it cut to one line as the list cuts it.";

/** The kit's Cara pakai — a heading, a numbered list and a link, as Root types it. */
const GUIDE =
  "## Pasang ekstensi\n\n1. Unduh zip-nya.\n2. Buka `chrome://extensions`, nyalakan **Developer mode**.\n3. Klik **Load unpacked**.\n\n" +
  `Baca [panduan lengkap](https://example.com/dtl-kit-${SUFFIX}) sebelum mulai.\n`;

type Json = Record<string, any>;

interface Person {
  username: string;
  team: string;
  token: string;
}

interface Version {
  id: string;
  version: string;
  bytes: Buffer;
}

const ground = {
  selling: "",
  rootName: "",
  cs: undefined as unknown as Person,
  /** The kit: an icon, a long description, a guide, eleven versions 1.0.0 … 1.0.10 — shown to Selling. */
  kit: { id: "", name: "", iconUrl: "", versions: [] as Version[] },
  /** One version, no guide — shown to Selling. */
  bare: { id: "", name: "" },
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

/** A real (empty) .zip whose comment makes its bytes this upload's own — `pad` bytes before its end record. */
function zipOf(comment: string, pad = 0): Buffer {
  const text = Buffer.from(comment, "utf8");
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); // end of central directory, no entries
  end.writeUInt16LE(text.length, 20);

  return Buffer.concat([Buffer.alloc(pad), end, text]);
}

/** Root's two-phase upload in the root team: RequestUpload → PUT → ConfirmUpload — the document. */
async function upload(resourceType: string, filename: string, contentType: string, bytes: Buffer): Promise<Json> {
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

  return confirmed.document as Json;
}

/** Root publishes an app (`fields`: description, usage, iconDocumentId) — the app AppCreate answers. */
async function publish(name: string, showTo: string[], fields: Json = {}): Promise<Json> {
  return (await ok(await root(), `${APP}/AppCreate`, { name, showTo, ...fields })).app as Json;
}

/** Root uploads a zip and records it as `version` of the app. */
async function addVersion(appId: string, version: string, filename: string, pad = 0): Promise<Version> {
  const bytes = zipOf(`${appId} ${version} ${SUFFIX}`, pad);
  const doc = await upload(APP_FILE, filename, "application/zip", bytes);
  const res = await ok(await root(), `${APP}/AppVersionCreate`, { appId, version, note: `Build ${version}`, documentId: doc.id });

  return { id: String(res.version.id), version, bytes };
}

/** The names Root lists in the root team among the apps whose name holds `q`. */
async function rootListed(q: string): Promise<string[]> {
  const res = await ok(await root(), `${APP}/AppList`, { teamId: ROOT_TEAM, q, page: { page: 1, limit: 200 } });

  return ((res.items ?? []) as Json[]).map((a) => String(a.name));
}

/** A request to `method` (`app.v1.AppService/AppGet`) — the screen's own call. */
const isRpc = (url: string, method: string) => url.endsWith(`/warehouse.${method}`);

// ── the ground ───────────────────────────────────────────────────────────────────────────────────────────────────────

async function team(type: string, name: string, teamCode: string): Promise<string> {
  // A team code is at most 10 characters (DT + 1 + 6 digits).
  return String((await asRoot("team.v1.TeamService/TeamCreate", { type, name, teamCode, ownerUserId: ROOT_USER_ID })).team.id);
}

async function person(teamId: string, key: string, role: string): Promise<Person> {
  const username = `e2edtl${key}${SUFFIX}`; // lowercase letters and digits only
  await asRoot("user.v1.UserService/CreateUser", { teamId, username, password: PASSWORD, name: `AppDetail ${key} ${SUFFIX}`, role });

  return { username, team: teamId, token: await login(username, PASSWORD) };
}

// ── the screens ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** Root, signed in, standing in the root team. */
const asRootIn = (page: Page) => signInAs(page, ROOT_USERNAME, ROOT_PASSWORD, ROOT_TEAM);

/** The selling CS, signed in, standing in its one team. */
const asCs = (page: Page) => signInAs(page, ground.cs.username, PASSWORD, ground.cs.team);

/** `/apps/<id>`, read to its end — `state` the page settles in (`shown` once its history is read too). */
async function openDetail(page: Page, appId: string, state: "shown" | "not-found" = "shown") {
  await page.goto(`/apps/${appId}`);
  const detail = page.getByTestId("app-detail-page");
  await expect(detail).toHaveAttribute("data-state", state);
  if (state === "shown") await expect(page.getByTestId("app-detail-history-loading")).toHaveCount(0);

  return detail;
}

/** Today's day as the page's short date writes it in English — `4 Dec` (Jakarta's day). */
function todayShort(): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" })
      .formatToParts(new Date())
      .map((part) => [part.type, part.value]),
  );

  return `${p.day} ${p.month}`;
}

/** A block's box on the screen — `{x, y, width, height}`, after the page's enter motion has had its say. */
async function boxOf(page: Page, testId: string) {
  const box = await page.getByTestId(testId).boundingBox();
  expect(box, `${testId}'s box`).not.toBeNull();

  return box!;
}

/** The history's version numbers, top to bottom. */
const historyNumbers = (page: Page) => page.getByTestId("app-detail-history").locator('[data-testid^="apps-version-number-"]');

/** The kit's versions, newest first — 1.0.10 … 1.0.0. */
const newestFirst = () => [...ground.kit.versions].reverse().map((v) => v.version);

/**
 * Every download a click starts: Unduh opens the link in a new tab (noopener — no `popup`), which downloads it; a
 * download a new window starts may be reported on its opener, so both are heard (the list spec's catch).
 */
function catchDownloads(page: Page) {
  const caught: Download[] = [];
  const hear = (d: Download) => caught.push(d);
  page.on("download", hear);
  page.context().on("page", (tab) => tab.on("download", hear));

  return caught;
}

/** The not-found state with its way back — never the error state; the back link leads to Aplikasi. */
async function notFoundWithTheWayBack(page: Page) {
  const detail = page.getByTestId("app-detail-page");
  await expect(detail).toHaveAttribute("data-state", "not-found");
  const hint = page.getByTestId("app-detail-not-found");
  await expect(hint).toContainText("App not found");
  await expect(hint).toContainText("It was deleted, or it is not shared with this team.");
  await expect(page.getByTestId("app-detail-error")).toHaveCount(0);
  await expect(page.locator('[data-testid="app-detail-page"][data-state="error"]')).toHaveCount(0);
  // Nothing of an app drawn.
  await expect(page.getByTestId("app-detail-name")).toHaveCount(0);
  await expect(page.getByTestId("app-detail-latest")).toHaveCount(0);

  const back = page.getByTestId("app-detail-back");
  await expect(back).toHaveAttribute("href", "/apps");
  await expect(back).toHaveText("Apps");
  await back.click();
  await expect(page).toHaveURL(/\/apps$/);
  await expect(page.getByTestId("apps-page")).toBeVisible();
}

test.describe("An app's page /apps/<id> (#251)", () => {
  test.describe.configure({ timeout: 90_000 });

  test.beforeAll(async () => {
    test.setTimeout(180_000);

    ground.selling = await team(SELLING, `${DTL} Selling ${SUFFIX}`, `DTS${SUFFIX}`);
    ground.cs = await person(ground.selling, "cs", "ROLE_SELLING_CS");

    // Who a version names as its uploader: Root's own name.
    ground.rootName = String((await asRoot("user.v1.UserService/ProfileDetail", {})).user.name ?? "");
    expect(ground.rootName, "root's name").not.toBe("");

    // The kit: its icon, its description and guide, then eleven versions — the last made (1.0.10, 300 KiB) the newest.
    expect(DESCRIPTION.length, "the description is within its 300").toBeLessThanOrEqual(300);
    const icon = await upload(APP_ICON, "dtl-kit.png", "image/png", RED_PNG);
    const kitName = `${DTL} Kit ${SUFFIX}`;
    const kit = await publish(kitName, [SELLING], { description: DESCRIPTION, usage: GUIDE, iconDocumentId: icon.id });
    ground.kit = { id: String(kit.id), name: kitName, iconUrl: String(kit.iconUrl ?? ""), versions: [] };
    expect(ground.kit.iconUrl, "the kit's icon_url").not.toBe("");
    for (let i = 0; i <= 10; i++) {
      ground.kit.versions.push(await addVersion(ground.kit.id, `1.0.${i}`, `dtl-kit-${i}.zip`, i === 10 ? 300 * KiB : 0));
    }

    // The bare one: a version, no guide, no icon.
    const bareName = `${DTL} Bare ${SUFFIX}`;
    ground.bare = { id: String((await publish(bareName, [SELLING], { description: "One version, nothing to read." })).id), name: bareName };
    await addVersion(ground.bare.id, "2.0", "dtl-bare.zip");
  });

  // ── then 3 (and 4's member half): a member reads a shown app ───────────────────────────────────────────────────────

  test.describe("a member wants to read an app's page (a shown app)", () => {
    test("selling:cs opens /apps/<id> on a desktop (a shown app)", async ({ page }) => {
      const kit = ground.kit;
      const newest = kit.versions[10]!;
      await asCs(page);
      const detail = await openDetail(page, kit.id);

      await test.step("then: /apps/<id> for a shown app → back link, icon, name, the whole description", async () => {
        await expect(detail).toHaveAttribute("data-state", "shown");
        const back = page.getByTestId("app-detail-back");
        await expect(back).toHaveAttribute("href", "/apps");
        await expect(back).toHaveAttribute("aria-label", "Back to Apps");

        // The icon: the app's own picture, loaded — never the letter tile.
        const icon = page.getByTestId("app-detail-icon");
        await expect(icon).toHaveAttribute("data-kind", "image");
        await expect(icon).toHaveAttribute("src", kit.iconUrl);
        await expect.poll(() => icon.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), { message: "the icon loaded" }).toBe(true);
        await expect(page.getByTestId("app-detail-icon-open")).toBeVisible();

        await expect(page.getByTestId("app-detail-name")).toHaveText(kit.name);
        // The WHOLE description: every word, both lines, nothing clamped or cut.
        const description = page.getByTestId("app-detail-description");
        await expect(description).toHaveText(DESCRIPTION);
        const cut = await description.evaluate((el) => ({
          clamp: getComputedStyle(el).webkitLineClamp,
          hidden: el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1,
        }));
        expect(cut, "the description is drawn whole").toEqual({ clamp: "none", hidden: false });
      });

      await test.step('then: Versi Terbaru (number, date, uploader, size, "Diunduh sebagai <name>-<version>.<ext>", Unduh) at the RIGHT of Cara Pakai on a desktop', async () => {
        const latest = page.getByTestId("app-detail-latest");
        await expect(latest).toContainText("Latest Version");
        await expect(latest.getByTestId("app-detail-latest-version")).toHaveText(newest.version);
        const meta = latest.getByTestId("app-detail-latest-meta");
        await expect(meta).toHaveText(new RegExp(`^${todayShort()} \\d{2}:\\d{2} · .+ · 300 KB$`));
        await expect(meta).toContainText(ground.rootName);
        await expect(latest.getByTestId("app-detail-latest-file")).toHaveText(`Downloads as ${kit.name}-${newest.version}.zip`);
        await expect(latest.getByTestId("app-detail-download")).toHaveText("Download");
        await expect(latest.getByTestId("app-detail-download")).toBeEnabled();

        await expect(page.getByTestId("app-detail-usage")).toContainText("How to Use");
        // The card beside the guide, its top level with the guide's; the history under the guide, in its column.
        await expect
          .poll(async () => {
            const usage = await boxOf(page, "app-detail-usage");
            const card = await boxOf(page, "app-detail-latest");
            const history = await boxOf(page, "app-detail-history");

            return {
              rightOfTheGuide: card.x >= usage.x + usage.width - 1,
              levelWithTheGuide: Math.abs(card.y - usage.y) <= 2,
              historyUnderTheGuide: history.y >= usage.y + usage.height - 1 && Math.abs(history.x - usage.x) <= 1,
            };
          }, { message: "Versi Terbaru at the right of Cara Pakai" })
          .toEqual({ rightOfTheGuide: true, levelWithTheGuide: true, historyUnderTheGuide: true });
      });

      await test.step("then: Riwayat Versi newest first, 10 a page", async () => {
        const history = page.getByTestId("app-detail-history");
        await expect(history).toContainText("Version History");
        const all = newestFirst();
        await expect(historyNumbers(page)).toHaveText(all.slice(0, 10));
        // Terbaru on the newest alone; each row its date · uploader · the name it downloads as · size, and its Unduh.
        await expect(history.locator('[data-testid^="apps-version-latest-"]')).toHaveCount(1);
        await expect(history.getByTestId(`apps-version-latest-${newest.id}`)).toHaveText("Latest");
        await expect(history.getByTestId(`apps-version-${newest.id}`)).toHaveAttribute("data-latest", "");
        const meta = history.getByTestId(`apps-version-meta-${newest.id}`);
        await expect(meta).toContainText(todayShort());
        await expect(meta).toContainText(ground.rootName);
        await expect(meta).toContainText(`${kit.name}-${newest.version}.zip · 300 KB`);
        await expect(history.locator('[data-testid^="apps-version-download-"]')).toHaveCount(10);

        // Page 2: the eleventh, the oldest — no Terbaru there.
        await history.getByTestId("apps-history-pager-next").click();
        await expect(history.getByTestId("apps-history-pager-page-2")).toBeVisible();
        await expect(historyNumbers(page)).toHaveText(all.slice(10));
        await expect(history.locator('[data-testid^="apps-version-latest-"]')).toHaveCount(0);
        await history.getByTestId("apps-history-pager-prev").click();
        await expect(historyNumbers(page)).toHaveText(all.slice(0, 10));
      });

      await test.step("then: a member sees none of these (Unggah Versi, ⋯ Ubah · Hapus, the Tampil untuk badges, Hapus per version, the add-a-guide hint)", async () => {
        await expect(detail).not.toHaveAttribute("data-manages");
        await expect(page.getByTestId("app-detail-upload")).toHaveCount(0);
        await expect(page.getByTestId("app-detail-actions")).toHaveCount(0);
        await expect(page.getByTestId("app-detail-menu-edit")).toHaveCount(0);
        await expect(page.getByTestId("app-detail-menu-delete")).toHaveCount(0);
        await expect(page.getByTestId("app-detail-show-to")).toHaveCount(0);
        await expect(page.locator('[data-testid^="app-detail-show-to-"]')).toHaveCount(0);
        await expect(page.locator('[data-testid^="apps-version-delete-"]')).toHaveCount(0);
        await expect(page.getByTestId("app-detail-usage-add")).toHaveCount(0);
        await expect(page.getByTestId("app-detail-usage-add-action")).toHaveCount(0);
      });
    });

    test("selling:cs opens /apps/<id> on a phone (a shown app)", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await asCs(page);
      await openDetail(page, ground.kit.id);

      await test.step("then: Versi Terbaru FIRST on a phone (390, one column: header, Versi Terbaru, Cara Pakai, Riwayat Versi)", async () => {
        await expect(page.getByTestId("app-detail-latest-version")).toHaveText(ground.kit.versions[10]!.version);
        await expect
          .poll(async () => {
            const name = await boxOf(page, "app-detail-name");
            const description = await boxOf(page, "app-detail-description");
            const latest = await boxOf(page, "app-detail-latest");
            const usage = await boxOf(page, "app-detail-usage");
            const history = await boxOf(page, "app-detail-history");
            const column = [latest, usage, history];

            return {
              headerFirst: name.y < latest.y && description.y + description.height <= latest.y + 1,
              latestThenGuide: latest.y + latest.height <= usage.y + 1,
              guideThenHistory: usage.y + usage.height <= history.y + 1,
              oneColumn: column.every((b) => Math.abs(b.x - latest.x) <= 1 && Math.abs(b.width - latest.width) <= 1),
              withinThePhone: column.every((b) => b.x >= 0 && b.x + b.width <= 390 + 1),
            };
          }, { message: "header, Versi Terbaru, Cara Pakai, Riwayat Versi — one column" })
          .toEqual({ headerFirst: true, latestThenGuide: true, guideThenHistory: true, oneColumn: true, withinThePhone: true });
      });
    });

    test("selling:cs opens /apps/<id> of an app with no guide (no guide)", async ({ page }) => {
      await asCs(page);
      const detail = await openDetail(page, ground.bare.id);

      await test.step("then: a member sees no Cara Pakai block and no add-a-guide hint", async () => {
        await expect(page.getByTestId("app-detail-name")).toHaveText(ground.bare.name);
        await expect(page.getByTestId("app-detail-latest-version")).toHaveText("2.0");
        await expect(detail).not.toHaveAttribute("data-manages");
        await expect(page.getByTestId("app-detail-usage")).toHaveCount(0);
        await expect(page.getByTestId("app-detail-usage-add")).toHaveCount(0);
        // No icon: the first letter on its tile.
        await expect(page.getByTestId("app-detail-icon")).toHaveAttribute("data-kind", "letter");
        await expect(page.getByTestId("app-detail-icon")).toHaveText("E");
        await expect(page.getByTestId("app-detail-icon-open")).toHaveCount(0);
      });
    });
  });

  // ── then 4: Root manages on the page ───────────────────────────────────────────────────────────────────────────────

  test.describe("Root wants to manage an app on its page (root team)", () => {
    test("root:root opens /apps/<id> (an app with a guide)", async ({ page }) => {
      await asRootIn(page);
      const detail = await openDetail(page, ground.kit.id);

      await test.step("then: Root on the page → Unggah Versi + ⋯ (Ubah · Hapus)", async () => {
        await expect(detail).toHaveAttribute("data-manages", "");
        await expect(page.getByTestId("app-detail-upload")).toBeVisible();
        await expect(page.getByTestId("app-detail-upload")).toHaveText("Upload Version");
        const more = page.getByTestId("app-detail-actions");
        await expect(more).toHaveAttribute("aria-label", "App actions");
        await more.click();
        const menu = page.getByRole("menu");
        await expect(menu).toBeVisible();
        await expect(menu.getByRole("menuitem")).toHaveText(["Edit", "Delete"]);
        await expect(page.getByTestId("app-detail-menu-edit")).toHaveText("Edit");
        await expect(page.getByTestId("app-detail-menu-delete")).toHaveText("Delete");
        await page.keyboard.press("Escape");
        await expect(menu).toBeHidden();
      });

      await test.step("then: the Tampil untuk badges", async () => {
        const showTo = page.getByTestId("app-detail-show-to");
        await expect(showTo).toContainText("Shown to");
        await expect(showTo.getByTestId("app-detail-show-to-selling")).toHaveText("Selling");
        await expect(showTo.locator('[data-testid^="app-detail-show-to-"]')).toHaveCount(1);
      });

      await test.step("then: Hapus per version", async () => {
        await expect(historyNumbers(page)).toHaveCount(10);
        const history = page.getByTestId("app-detail-history");
        for (const v of ground.kit.versions.slice(1)) {
          await expect(history.getByTestId(`apps-version-delete-${v.id}`), v.version).toHaveText("Delete");
        }
        await expect(history.locator('[data-testid^="apps-version-delete-"]')).toHaveCount(10);
        // A guide is there, so no hint offers one.
        await expect(page.getByTestId("app-detail-usage-body")).toBeVisible();
        await expect(page.getByTestId("app-detail-usage-add")).toHaveCount(0);
      });
    });

    test("root:root opens /apps/<id> (an app with no guide)", async ({ page }) => {
      await asRootIn(page);
      await openDetail(page, ground.bare.id);

      await test.step("then: an add-a-guide hint when none", async () => {
        const hint = page.getByTestId("app-detail-usage-add");
        await expect(page.getByTestId("app-detail-usage")).toContainText("How to Use");
        await expect(hint).toContainText("No guide yet");
        await expect(page.getByTestId("app-detail-usage-body")).toHaveCount(0);
        const action = page.getByTestId("app-detail-usage-add-action");
        await expect(action).toHaveText("Write a Guide");
        // It is Ubah — the app's form opens on it.
        await action.click();
        const form = page.getByTestId("app-form");
        await expect(form).toBeVisible();
        await expect(form.getByTestId("app-form-name")).toHaveValue(ground.bare.name);
        await form.getByTestId("app-form-close").click();
        await expect(form).toBeHidden();
      });
    });
  });

  // ── then 5: not found, never the error ─────────────────────────────────────────────────────────────────────────────

  test.describe("a member wants to open an app it is not shown (not found)", () => {
    test("selling:cs opens /apps/<id> of an app shown to another team type (another team type)", async ({ page }) => {
      const name = `${DTL} Depot Only ${SUFFIX}`;
      const id = String((await publish(name, [WAREHOUSE])).id);
      await addVersion(id, "1.0", "dtl-depot.zip");
      // It is there — Root reads it.
      expect((await send(await root(), `${APP}/AppGet`, { teamId: ROOT_TEAM, appId: id })).status, "Root's AppGet").toBe(200);

      await asCs(page);
      await openDetail(page, id, "not-found");

      await test.step('then: "Aplikasi tidak ditemukan" + the way back, never the error state', async () => {
        await notFoundWithTheWayBack(page);
      });
    });

    test("selling:cs opens /apps/<id> of a deleted app (deleted)", async ({ page }) => {
      const name = `${DTL} Gone ${SUFFIX}`;
      const id = String((await publish(name, [SELLING])).id);
      await addVersion(id, "1.0", "dtl-gone.zip");
      // Shown to the CS until it is deleted.
      expect((await send(ground.cs.token, `${APP}/AppGet`, { teamId: ground.selling, appId: id })).status, "the CS's AppGet before").toBe(200);
      await ok(await root(), `${APP}/AppDelete`, { appId: id });

      await asCs(page);
      await openDetail(page, id, "not-found");

      await test.step('then: "Aplikasi tidak ditemukan" + the way back, never the error state', async () => {
        await notFoundWithTheWayBack(page);
      });
    });

    test("selling:cs opens /apps/<id> of an app with no version (no version)", async ({ page }) => {
      const name = `${DTL} Draft ${SUFFIX}`;
      const id = String((await publish(name, [SELLING], { usage: "## Nanti\n\nBelum ada berkas." })).id);
      // Root reads it — its page, with no version yet.
      expect((await send(await root(), `${APP}/AppGet`, { teamId: ROOT_TEAM, appId: id })).status, "Root's AppGet").toBe(200);

      await asCs(page);
      await openDetail(page, id, "not-found");

      await test.step('then: "Aplikasi tidak ditemukan" + the way back, never the error state', async () => {
        await notFoundWithTheWayBack(page);
      });
    });
  });

  // ── then 6, the page's half: the guide drawn safely ────────────────────────────────────────────────────────────────

  test.describe("a member wants to read the Cara pakai guide (a Markdown guide)", () => {
    test("selling:cs opens /apps/<id> of an app with a guide (a heading, a numbered list, a link, raw HTML, an image mark)", async ({ page }) => {
      const name = `${DTL} Guide ${SUFFIX}`;
      const linkUrl = `https://example.com/dtl-guide-${SUFFIX}`;
      const pictureUrl = `https://example.com/dtl-shot-${SUFFIX}.png`;
      const guide = [
        "# Panduan aman",
        "",
        "1. Satu langkah",
        "2. Dua langkah",
        "3. Tiga langkah",
        "",
        `Lihat [buka panduan](${linkUrl}) dulu.`,
        "",
        '<img src="x" onerror="window.__dtlBlockImg = 1">',
        "",
        "<script>window.__dtlScript = 1</script>",
        "",
        'Teks <b>tebal</b> dan <img src="y" onerror="window.__dtlInlineImg = 1"> selesai.',
        "",
        `![layar](${pictureUrl})`,
        "",
      ].join("\n");
      const id = String((await publish(name, [SELLING], { usage: guide })).id);
      await addVersion(id, "1.0", "dtl-guide.zip");

      // The guide's addresses answered here, never by the internet; a picture asked for is counted.
      let pictureAsked = 0;
      await page.context().route("https://example.com/**", async (route) => {
        if (route.request().url() === pictureUrl) pictureAsked += 1;
        await route.fulfill({ status: 200, contentType: "text/html", body: "<html><head><title>panduan</title></head><body>panduan</body></html>" });
      });
      await asCs(page);
      await openDetail(page, id);
      const body = page.getByTestId("app-detail-usage-body");

      await test.step("then: the page draws the guide (a heading, a numbered list)", async () => {
        await expect(page.getByTestId("app-detail-usage")).toContainText("How to Use");
        const heading = body.getByRole("heading", { name: "Panduan aman" });
        await expect(heading).toBeVisible();
        await expect(heading).toHaveAttribute("data-md", "h1");
        // A guide's `#` is drawn at card-title size, never as big as the page's own title.
        const sizes = {
          guide: await heading.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
          page: await page.getByTestId("app-detail-name").evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
        };
        expect(sizes.guide, `the guide's heading ${sizes.guide}px under the page title's ${sizes.page}px`).toBeLessThan(sizes.page);
        const list = body.locator("ol");
        await expect(list).toHaveCount(1);
        await expect(list).toHaveAttribute("data-md", "ol");
        await expect(list.locator("li")).toHaveText(["Satu langkah", "Dua langkah", "Tiga langkah"]);
      });

      await test.step("then: the link opens in a new tab (rel noopener)", async () => {
        const link = body.locator("a[data-md-link]:not([data-md-image])");
        await expect(link).toHaveCount(1);
        await expect(link).toHaveText("buka panduan");
        await expect(link).toHaveAttribute("href", linkUrl);
        await expect(link).toHaveAttribute("target", "_blank");
        await expect(link).toHaveAttribute("rel", /\bnoopener\b/);
        const opened = page.context().waitForEvent("page");
        await link.click();
        const tab = await opened;
        try {
          await tab.waitForURL(linkUrl);
          await tab.waitForLoadState();
          // No handle back to the app.
          expect(await tab.evaluate(() => window.opener), "window.opener in the new tab").toBeNull();
        } finally {
          await tab.close();
        }
        await expect(page).toHaveURL(new RegExp(`/apps/${id}$`));
      });

      await test.step("then: raw HTML typed in the guide shows as text, never runs", async () => {
        // Its words stay, as plain text; the tags make no element and no handler runs.
        await expect(body).toContainText(/Teks\s+tebal\s+dan\s+selesai\./);
        await expect(body.locator("b")).toHaveCount(0);
        await expect(body.locator("img")).toHaveCount(0);
        await expect(body.locator("script")).toHaveCount(0);
        await expect(page.locator("script").filter({ hasText: "__dtlScript" })).toHaveCount(0);
        await expect(page.locator('[onerror*="__dtl"]')).toHaveCount(0);
        const flags = await page.evaluate(() => {
          const w = window as unknown as Record<string, unknown>;
          return [w.__dtlBlockImg, w.__dtlScript, w.__dtlInlineImg].map((v) => v ?? null);
        });
        expect(flags, "the flags the raw HTML would set").toEqual([null, null, null]);
      });

      await test.step("then: an image mark shows as a link", async () => {
        const mark = body.locator("a[data-md-image]");
        await expect(mark).toHaveCount(1);
        await expect(mark).toHaveText("layar");
        await expect(mark).toHaveAttribute("href", pictureUrl);
        await expect(mark).toHaveAttribute("target", "_blank");
        await expect(body.locator("img")).toHaveCount(0);
        expect(pictureAsked, "the picture fetched").toBe(0);
      });
    });
  });

  // ── then 9: Hapus on the page ──────────────────────────────────────────────────────────────────────────────────────

  test.describe("Root wants to delete an app from its page (root team)", () => {
    test("root:root clicks ⋯ → Hapus on /apps/<id> (an app with two versions)", async ({ page }) => {
      const name = `${DTL} Retired ${SUFFIX}`;
      const id = String((await publish(name, [ROOT])).id);
      await addVersion(id, "1.0", "dtl-retired-0.zip");
      await addVersion(id, "1.1", "dtl-retired-1.zip");
      expect(await rootListed(name), "Root lists it before").toEqual([name]);

      await asRootIn(page);
      await openDetail(page, id);
      const confirm = page.getByRole("alertdialog", { name: "Delete App" });

      await test.step("then: Hapus on the page → the confirm names the versions", async () => {
        await page.getByTestId("app-detail-actions").click();
        await page.getByTestId("app-detail-menu-delete").click();
        await expect(confirm).toBeVisible();
        await expect(confirm).toContainText(`${name} is deleted with every version and its file: 1.1, 1.0.`);
      });

      await test.step("then: back on /apps, the app gone", async () => {
        const deleted = page.waitForResponse((r) => isRpc(r.url(), `${APP}/AppDelete`) && r.request().method() === "POST");
        await confirm.getByTestId("confirm-action").click();
        expect((await deleted).status(), "AppDelete").toBe(200);
        await expect(confirm).toBeHidden();
        await expect(page).toHaveURL(/\/apps$/);
        await expect(page.getByTestId("apps-page")).toBeVisible();
        await expect(page.getByTestId("apps-loading")).toHaveCount(0);
        await expect(page.getByTestId("apps-table").or(page.getByTestId("apps-list")).or(page.getByTestId("apps-empty"))).toBeVisible();
        await expect(page.getByTestId(`apps-row-${id}`)).toHaveCount(0);
        // Gone for the server too: AppList no longer has it, AppGet answers not found.
        expect(await rootListed(name), "Root's AppList after").toEqual([]);
        const got = await send(await root(), `${APP}/AppGet`, { teamId: ROOT_TEAM, appId: id });
        expect(got.json.code, `Root's AppGet after: ${JSON.stringify(got.json)}`).toBe("not_found");
      });
    });
  });

  // ── then 10: Unduh on the page ─────────────────────────────────────────────────────────────────────────────────────

  test.describe("a member wants to download from an app's page (Unduh)", () => {
    test("selling:cs clicks Unduh on Versi Terbaru and on a history row (a shown app)", async ({ page }) => {
      const kit = ground.kit;
      const newest = kit.versions[10]!;
      const older = kit.versions[3]!;
      await asCs(page);
      // Every link the page asks for — none on render, one per click.
      let minted = 0;
      page.on("request", (r) => {
        if (r.method() === "POST" && isRpc(r.url(), `${APP}/AppVersionDownloadUrl`)) minted += 1;
      });
      const caught = catchDownloads(page);
      await openDetail(page, kit.id);
      await expect(historyNumbers(page)).toHaveCount(10);

      /** Click `button`: one link asked for at the click, and the file it downloads — its name and bytes. */
      async function unduh(testId: string, version: Version) {
        const before = { minted, downloads: caught.length };
        const answered = page.waitForResponse((r) => isRpc(r.url(), `${APP}/AppVersionDownloadUrl`) && r.request().method() === "POST");
        await page.getByTestId(testId).click();
        const res = await answered;
        expect(res.status(), "AppVersionDownloadUrl").toBe(200);
        expect(String((await res.json()).url), "the link").not.toBe("");
        expect(minted - before.minted, "links asked by one click").toBe(1);
        await expect.poll(() => caught.length - before.downloads, { message: "the download", timeout: 15_000 }).toBe(1);
        const download = caught[caught.length - 1]!;
        expect(download.suggestedFilename(), "the downloaded file's name").toBe(`${kit.name}-${version.version}.zip`);
        expect(readFileSync(await download.path()).equals(version.bytes), `${version.version}'s bytes`).toBe(true);
      }

      await test.step('then: Unduh on the Versi Terbaru card downloads "<app>-<version>.<ext>"; the link is asked on the click', async () => {
        expect(minted, "links asked on render").toBe(0);
        await unduh("app-detail-download", newest);
      });

      await test.step('then: Unduh on a history row downloads "<app>-<version>.<ext>"; the link is asked on the click', async () => {
        await unduh(`apps-version-download-${older.id}`, older);
        expect(minted, "links asked by the two clicks").toBe(2);
      });
    });
  });
});
