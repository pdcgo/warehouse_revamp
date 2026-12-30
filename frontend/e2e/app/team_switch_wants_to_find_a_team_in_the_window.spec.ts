import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { asRoot } from "../shared/metric_ground";
import { signIn } from "../session";

// THE SWITCH TEAM WINDOW (#567 — docs/technical/frontend/context_decision.md the-workspace-is-a-window-in-the-middle,
// owner "C", then follow-up 1 "A"). On the desktop the team card opens a window in the MIDDLE of the screen, the page
// dimmed, instead of a panel under the card:
//   · the search on top with the cursor in it; typing narrows every group at once (your own teams, in the browser);
//     ↑ ↓ light a row in reading order and Enter picks it (the first hit is lit while something is typed);
//   · chips — All and one per team type the person HAS a team of, each with its count (the counts follow the search);
//   · Recently used — the last 4 picks, newest first, in this browser; hidden while a search is typed or a chip is on;
//     its rows are team-recent-option-<id>, so team-option-<id> stays ONE row per team;
//   · a group per type, its count in the heading, A–Z inside, three to a row; a row is the avatar and the name — no
//     type badge, the current team ✓, a long name cut with …;
//   · closing: a pick, the ×, a click on the dimmed page, or Escape — with text typed, Escape clears it first;
//   · Ctrl K opens it from anywhere;
//   · Root, the Administrator and the admin team get two tabs, My teams · n (first) and All teams · n: All teams is every
//     team they are not in (the-switcher-offers-every-team), searched on the SERVER, A–Z; the admin team's All teams
//     holds only warehouse and selling teams (the-admin-team-monitors-read-only). The typed text stays when the tab
//     changes, the chip goes back to All;
//   · EACH TYPE GROUP PAGES ON ITS OWN (#572 — the decision's *paging* row, follow-up 2, owner "B"): a ‹ [n] › at the
//     right end of the group's heading line (team-pager-<type>), 12 teams a page — four rows of three — still on screen
//     on one page, ‹ [1] › with both arrows off (a-dialog-pager-is-one-number); a step moves that group alone. My teams
//     pages in the browser, All teams reads each group's page from the server. The dev's spec (built defaults): a typed
//     search, a chip or a tab change takes every group back to page 1; Recently used is not paged; ↑ ↓ walk the rows on
//     screen; the window keeps the height it reached; it opens with every group on page 1. Show More (team-more) is gone;
//     a step puts the cursor back in the search, as a chip and a tab do, so ↑ ↓ Enter work on the new page at once (#573);
//   · the phone keeps its bottom drawer, 75% of the screen, its content the window's — one team to a row, paged the same;
//     a step there leaves the search alone (a field taking the focus would open the keyboard over the list).
// A pick is unchanged: the app reloads into that team (TeamContext.selectTeam, #178 —
// team_switch_wants_to_switch_without_a_reload.spec.ts).
//
// Its own teams and people (codes WJ?<SUFFIX> / WQ<nn><SUFFIX>, usernames e2ewin…); every team name ends in TAG or
// starts with PAGER, so one search finds this spec's teams only — except the paged member's 13 warehouses, which no
// search of this spec's reaches. The UI is English (Switch Team, My teams, All teams).

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-win-pass-1";
const TAG = `WJ${SUFFIX}`;
const PAGER = `Pager ${SUFFIX}`;
const PAGER_COUNT = 17; // a page of 12 and a second of 5
const PAGE_SIZE = 12; // a type group's page (#572)
const PHONE = { width: 390, height: 844 };

const OPTION = '[data-testid^="team-option-"]';

const NAMES = {
  awal: `Toko Awal ${TAG}`, // the member's first team: root's, the member made in it
  gAlpha: `Gudang Alpha ${TAG}`,
  gBeta: `Gudang Beta ${TAG}`,
  gCempaka: `Gudang Cempaka ${TAG}`,
  anggrek: `Toko Anggrek ${TAG}`,
  long: `Toko Bougenville Dengan Nama Yang Sangat Panjang Sekali Sampai Tidak Muat ${TAG}`,
  dahlia: `Toko Dahlia ${TAG}`,
  kamboja: `Toko Kamboja ${TAG}`,
  melati: `Toko Melati ${TAG}`,
  adminKedua: `Admin Kedua ${TAG}`, // an admin team root is NOT in
  adminMon: `Admin Monitor ${TAG}`, // the monitor's admin team — root owns it
};
type Key = keyof typeof NAMES;

// The paged member's warehouses, 13 of them — a page of 12 and one more, so two groups each span pages. No search of
// this spec's (TAG, PAGER, Gudang, Toko, Melati) runs on a tab they are on.
const PAGED_WAREHOUSE = `Halaman Gudang ${SUFFIX}`;
const PAGED_WAREHOUSE_COUNT = 13;

interface Person {
  id: string;
  username: string;
}

const ground = {
  ids: {} as Record<Key, string>,
  pager: [] as string[], // pager[i] = the id of "Pager <SUFFIX> <i>", 1-based
  pagedWarehouses: [] as string[], // pagedWarehouses[i] = the id of "Halaman Gudang <SUFFIX> <i>", 1-based
  member: { id: "", username: "" } as Person,
  paged: { id: "", username: "" } as Person, // a plain member: Toko Awal + the 17 Pager teams, 13 warehouses
  monitor: { id: "", username: "" } as Person,
};

const id = (v: unknown) => String(v ?? "0");
const pad = (i: number) => String(i).padStart(2, "0");

async function team(type: string, name: string, teamCode: string, owner: string): Promise<string> {
  // A team code is at most 10 characters (WJ + 1 + 6 digits, WQ + 2 + 6 digits).
  return id((await asRoot("team.v1.TeamService/TeamCreate", { type, name, teamCode, ownerUserId: owner })).team.id);
}

async function person(teamId: string, key: string, role: string): Promise<Person> {
  const username = `e2ewin${key}${SUFFIX}`; // lowercase letters and digits only
  const created = await asRoot("user.v1.UserService/CreateUser", {
    teamId,
    username,
    password: PASSWORD,
    name: `Win ${key} ${SUFFIX}`,
    role,
  });

  return { id: id(created.user.id), username };
}

/** The ids of the rows under `l`, in the order drawn (reading order). */
async function idsIn(l: Locator, prefix = "team-option-"): Promise<string[]> {
  return l
    .locator(`[data-testid^="${prefix}"]`)
    .evaluateAll((els, p) => els.map((e) => (e.getAttribute("data-testid") ?? "").slice(p.length)), prefix);
}

async function box(l: Locator) {
  const b = await l.boundingBox();
  expect(b, "drawn").not.toBeNull();

  return b!;
}

/** A type group's pager — ‹ [n] › at its heading line's end (#572). `n` is the page on; `prev` / `next` whether its
 *  arrows can be pressed. Compact: the page on is the one number drawn (a-dialog-pager-is-one-number). */
async function expectPage(scope: Locator, type: string, n: number, arrows: { prev: boolean; next: boolean }) {
  const pager = scope.getByTestId(`team-pager-${type}`);
  await expect(pager.getByTestId(`team-pager-${type}-page-${n}`)).toHaveAttribute("aria-current", "page");
  await expect(pager.locator(`[data-testid^="team-pager-${type}-page-"]`)).toHaveCount(1);
  const prev = pager.getByTestId(`team-pager-${type}-prev`);
  const next = pager.getByTestId(`team-pager-${type}-next`);
  await (arrows.prev ? expect(prev).toBeEnabled() : expect(prev).toBeDisabled());
  await (arrows.next ? expect(next).toBeEnabled() : expect(next).toBeDisabled());
}

/** The pager sits on its group's heading line, at its right end: level with the heading's words, right of them, the
 *  line's right edge, above the group's first row. */
async function expectPagerOnHeading(group: Locator, type: string, heading: string) {
  const g = await box(group);
  const words = await box(group.getByText(heading, { exact: true }));
  const pager = await box(group.getByTestId(`team-pager-${type}`));
  const firstRow = await box(group.locator(OPTION).first());
  expect(Math.abs(pager.y + pager.height / 2 - (words.y + words.height / 2)), "level with the heading").toBeLessThan(
    pager.height / 2,
  );
  expect(pager.x, "right of the heading's words").toBeGreaterThan(words.x + words.width);
  expect(g.x + g.width - (pager.x + pager.width), "at the line's right end").toBeLessThan(16);
  expect(pager.y + pager.height, "above the first row").toBeLessThanOrEqual(firstRow.y + 1);
}

const ids = (...keys: Key[]) => keys.map((k) => ground.ids[k]);
const windowOf = (page: Page) => page.getByTestId("team-switcher-window");
const cardOf = (page: Page) => page.getByTestId("team-switcher");

async function openWindow(page: Page): Promise<Locator> {
  await cardOf(page).click();
  const win = windowOf(page);
  await expect(win).toBeVisible();

  return win;
}

/** A pick through the window's row — the app reloads into that team. */
async function pick(page: Page, key: Key) {
  const win = await openWindow(page);
  await win.getByTestId(`team-option-${ground.ids[key]}`).click();
  await expect(cardOf(page)).toContainText(NAMES[key]);
}

test.describe("the Switch Team window: search, type chips, recently used, groups A–Z, each group paged on its own; root's All teams tab (#567, #572)", () => {
  test.describe.configure({ mode: "serial", timeout: 150_000 });

  test("Setup: a member in 3 warehouses and 6 selling teams, an admin team root is not in, 17 Pager selling teams (a second member's, with one warehouse), the admin team's monitor", async () => {
    // TeamCreate names an EXISTING person as the Owner (and does not make root a member): the member and the other
    // owners are made first in Toko Awal, a team of root's.
    ground.ids.awal = await team("TEAM_TYPE_SELLING", NAMES.awal, `WJA${SUFFIX}`, ROOT_USER_ID);
    ground.member = await person(ground.ids.awal, "mem", "ROLE_SELLING_ADMIN");
    const other = await person(ground.ids.awal, "oth", "ROLE_SELLING_ADMIN");
    ground.paged = await person(ground.ids.awal, "pag", "ROLE_SELLING_ADMIN");

    // Created out of A–Z order — the window's order is its own sort, not the creation's.
    ground.ids.gCempaka = await team("TEAM_TYPE_WAREHOUSE", NAMES.gCempaka, `WJC${SUFFIX}`, ground.member.id);
    ground.ids.gAlpha = await team("TEAM_TYPE_WAREHOUSE", NAMES.gAlpha, `WJL${SUFFIX}`, ground.member.id);
    ground.ids.gBeta = await team("TEAM_TYPE_WAREHOUSE", NAMES.gBeta, `WJB${SUFFIX}`, ground.member.id);
    ground.ids.melati = await team("TEAM_TYPE_SELLING", NAMES.melati, `WJT${SUFFIX}`, ground.member.id);
    ground.ids.kamboja = await team("TEAM_TYPE_SELLING", NAMES.kamboja, `WJK${SUFFIX}`, ground.member.id);
    ground.ids.dahlia = await team("TEAM_TYPE_SELLING", NAMES.dahlia, `WJD${SUFFIX}`, ground.member.id);
    ground.ids.long = await team("TEAM_TYPE_SELLING", NAMES.long, `WJG${SUFFIX}`, ground.member.id);
    ground.ids.anggrek = await team("TEAM_TYPE_SELLING", NAMES.anggrek, `WJN${SUFFIX}`, ground.member.id);

    // 17 → 01: the ids fall while the names rise, so both tabs' order is the name sort. Their owner is the paged
    // member — a plain member (no admin team, so no tabs) whose Selling group is Toko Awal + 17 = 18 and whose
    // Warehouse group is 13: both span two pages.
    for (let i = PAGER_COUNT; i >= 1; i--) {
      ground.pager[i] = await team("TEAM_TYPE_SELLING", `${PAGER} ${pad(i)}`, `WQ${pad(i)}${SUFFIX}`, ground.paged.id);
    }
    for (let i = PAGED_WAREHOUSE_COUNT; i >= 1; i--) {
      ground.pagedWarehouses[i] = await team(
        "TEAM_TYPE_WAREHOUSE",
        `${PAGED_WAREHOUSE} ${pad(i)}`,
        `WP${pad(i)}${SUFFIX}`,
        ground.paged.id,
      );
    }

    ground.ids.adminKedua = await team("TEAM_TYPE_ADMIN", NAMES.adminKedua, `WJE${SUFFIX}`, other.id);
    ground.ids.adminMon = await team("TEAM_TYPE_ADMIN", NAMES.adminMon, `WJM${SUFFIX}`, ROOT_USER_ID);
    ground.monitor = await person(ground.ids.adminMon, "mon", "ROLE_ADMIN_OWNER");
  });

  test("a member: the card opens Switch Team in the middle — the cursor in its search, no tabs, a chip per type with counts, a group per type A–Z three to a row, the current team ✓, a long name cut", async ({
    page,
  }) => {
    await signIn(page, ground.member.username, PASSWORD);
    const win = await openWindow(page);

    await test.step("a window in the middle of the screen, about 760px wide, over the dimmed page", async () => {
      await expect(win.getByRole("heading", { name: "Switch Team" })).toBeVisible();
      await expect(page.locator('[data-scope="dialog"][data-part="backdrop"]')).toBeVisible();
      const vp = page.viewportSize()!;
      // polled: the window scales in
      await expect
        .poll(async () => {
          const b = await box(win);

          return [Math.round(b.x + b.width / 2), Math.round(b.width)];
        })
        .toEqual([Math.round(vp.width / 2), 760]);
    });

    await test.step("the cursor is already in the search; a member gets no tabs", async () => {
      await expect(win.getByTestId("team-search")).toBeFocused();
      await expect(win.getByTestId("team-tab-mine")).toHaveCount(0);
      await expect(win.getByTestId("team-tab-all")).toHaveCount(0);
    });

    await test.step("chips: All and one per type the member has a team of, each with its count; All is on", async () => {
      await expect(win.getByTestId("team-chip-all")).toHaveText(/^All\s*9$/);
      await expect(win.getByTestId("team-chip-warehouse")).toHaveText(/^Warehouse\s*3$/);
      await expect(win.getByTestId("team-chip-selling")).toHaveText(/^Selling\s*6$/);
      await expect(win.getByTestId("team-chip-all")).toHaveAttribute("aria-pressed", "true");
      await expect(win.getByTestId("team-chip-root")).toHaveCount(0);
      await expect(win.getByTestId("team-chip-admin")).toHaveCount(0);
    });

    await test.step("nothing picked yet: no Recently used", async () => {
      await expect(win.getByTestId("team-recent")).toHaveCount(0);
    });

    const wh = win.getByTestId("team-group-warehouse");
    const se = win.getByTestId("team-group-selling");

    await test.step("a group per type, its count in the heading, A–Z inside — every team once", async () => {
      await expect(wh).toContainText("Warehouse · 3");
      await expect(se).toContainText("Selling · 6");
      expect((await box(wh)).y).toBeLessThan((await box(se)).y);
      await expect(win.locator(OPTION)).toHaveCount(9);
      expect(await idsIn(wh)).toEqual(ids("gAlpha", "gBeta", "gCempaka"));
      expect(await idsIn(se)).toEqual(ids("anggrek", "awal", "long", "dahlia", "kamboja", "melati"));
    });

    await test.step("each group's heading carries its own pager at the line's right end — one page: ‹ [1] ›, both arrows off; no Show More", async () => {
      await expectPagerOnHeading(wh, "warehouse", "Warehouse · 3");
      await expectPagerOnHeading(se, "selling", "Selling · 6");
      await expectPage(wh, "warehouse", 1, { prev: false, next: false });
      await expectPage(se, "selling", 1, { prev: false, next: false });
      await expect(win.getByTestId("team-more")).toHaveCount(0);
    });

    await test.step("three to a row", async () => {
      const rows = se.locator(OPTION);
      const b = await Promise.all([0, 1, 2, 3].map((i) => box(rows.nth(i))));
      expect(Math.abs(b[1].y - b[0].y)).toBeLessThan(1);
      expect(Math.abs(b[2].y - b[0].y)).toBeLessThan(1);
      expect(b[0].x).toBeLessThan(b[1].x);
      expect(b[1].x).toBeLessThan(b[2].x);
      expect(b[3].y).toBeGreaterThan(b[0].y + b[0].height / 2);
      expect(Math.abs(b[3].x - b[0].x)).toBeLessThan(1);
    });

    await test.step("a row is the avatar and the name — no type badge", async () => {
      for (const row of await win.locator(OPTION).all()) {
        await expect(row).not.toContainText(/Warehouse|Selling/);
      }
    });

    await test.step("the current team ✓ — one row, the card's team", async () => {
      const checked = win.locator(OPTION).filter({ has: page.locator("svg.lucide-check") });
      await expect(checked).toHaveCount(1);
      const currentId = ((await checked.getAttribute("data-testid")) ?? "").slice("team-option-".length);
      const key = (Object.keys(ground.ids) as Key[]).find((k) => ground.ids[k] === currentId);
      expect(key, `the ✓ row ${currentId} is one of the member's teams`).toBeDefined();
      await expect(cardOf(page)).toContainText(NAMES[key!]);
    });

    await test.step("a long name is cut with … on one line", async () => {
      const longRow = win.getByTestId(`team-option-${ground.ids.long}`);
      const shortRow = win.getByTestId(`team-option-${ground.ids.dahlia}`);
      expect(Math.round((await box(longRow)).height)).toBe(Math.round((await box(shortRow)).height));
      const cut = await longRow.getByText(NAMES.long).evaluate((el) => ({
        clamp: getComputedStyle(el).getPropertyValue("-webkit-line-clamp"),
        overflows: el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1,
      }));
      expect(cut).toEqual({ clamp: "1", overflows: true });
    });
  });

  test("a member: typing narrows every group, Escape clears then closes, a chip narrows to its type, × and the dimmed page close, Ctrl K opens it, ↑ ↓ and Enter pick", async ({
    page,
  }) => {
    await signIn(page, ground.member.username, PASSWORD);
    const win = await openWindow(page);
    const search = win.getByTestId("team-search");
    const wh = win.getByTestId("team-group-warehouse");
    const se = win.getByTestId("team-group-selling");

    await test.step("typing narrows every group at once; the chips count what it leaves; the first hit is lit", async () => {
      await search.fill("Gudang");
      await expect(se).toHaveCount(0);
      await expect(wh).toContainText("Warehouse · 3");
      expect(await idsIn(wh)).toEqual(ids("gAlpha", "gBeta", "gCempaka"));
      await expect(win.getByTestId("team-chip-all")).toHaveText(/^All\s*3$/);
      await expect(win.getByTestId("team-chip-selling")).toHaveText(/^Selling\s*0$/);
      await expect(win.getByTestId(`team-option-${ground.ids.gAlpha}`)).toHaveAttribute("data-active", "");
    });

    await test.step("Escape with text typed clears the search and keeps the window; a second Escape closes it", async () => {
      await page.keyboard.press("Escape");
      await expect(search).toHaveValue("");
      await expect(win).toBeVisible();
      await expect(se).toContainText("Selling · 6");
      await page.keyboard.press("Escape");
      await expect(win).toBeHidden();
    });

    await test.step("a chip narrows the window to its type", async () => {
      await openWindow(page);
      await win.getByTestId("team-chip-warehouse").click();
      await expect(win.getByTestId("team-chip-warehouse")).toHaveAttribute("aria-pressed", "true");
      await expect(win.getByTestId("team-chip-all")).toHaveAttribute("aria-pressed", "false");
      await expect(se).toHaveCount(0);
      expect(await idsIn(win)).toEqual(ids("gAlpha", "gBeta", "gCempaka"));
    });

    await test.step("the × closes it", async () => {
      await win.getByRole("button", { name: "Close", exact: true }).click();
      await expect(win).toBeHidden();
    });

    await test.step("a click on the dimmed page closes it", async () => {
      await openWindow(page);
      const vp = page.viewportSize()!;
      await page.mouse.click(20, Math.round(vp.height / 2));
      await expect(win).toBeHidden();
    });

    await test.step("Ctrl K opens it from anywhere, the cursor in the search", async () => {
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.keyboard.press("Control+k");
      await expect(win).toBeVisible();
      await expect(search).toBeFocused();
      await expect(se).toContainText("Selling · 6");
    });

    await test.step("↑ ↓ light a row in reading order, Enter picks the lit one — the app reloads into it", async () => {
      await search.fill("Toko");
      const row = (k: Key) => win.getByTestId(`team-option-${ground.ids[k]}`);
      // A–Z: Anggrek, Awal, Bougenville…, Dahlia — the first hit lit
      await expect(row("anggrek")).toHaveAttribute("data-active", "");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowDown");
      await expect(row("dahlia")).toHaveAttribute("data-active", "");
      await page.keyboard.press("ArrowUp");
      await expect(row("long")).toHaveAttribute("data-active", "");
      await expect(row("dahlia")).not.toHaveAttribute("data-active", "");
      await page.keyboard.press("ArrowDown");
      await expect(row("dahlia")).toHaveAttribute("data-active", "");
      await page.keyboard.press("Enter");
      await expect(win).toBeHidden();
      await expect(cardOf(page)).toContainText(NAMES.dahlia);
    });
  });

  test("a member: Recently used — the last 4 picked, newest first, above the groups; hidden while typing or with a chip on; one team-option row per team", async ({
    page,
  }) => {
    await signIn(page, ground.member.username, PASSWORD);
    const win = windowOf(page);

    for (const key of ["gAlpha", "gBeta", "anggrek", "dahlia", "kamboja"] as Key[]) {
      await pick(page, key);
    }

    await openWindow(page);
    const recent = win.getByTestId("team-recent");

    await test.step("the last 4 picked, newest first — the first pick dropped out; the current team ✓; no pager of its own", async () => {
      await expect(recent).toContainText("Recently used");
      expect(await idsIn(recent, "team-recent-option-")).toEqual(ids("kamboja", "dahlia", "anggrek", "gBeta"));
      await expect(
        recent.getByTestId(`team-recent-option-${ground.ids.kamboja}`).locator("svg.lucide-check"),
      ).toHaveCount(1);
      await expect(recent.locator('[data-testid^="team-pager-"]')).toHaveCount(0);
    });

    await test.step("above the groups, and team-option-<id> stays one row per team — its group's", async () => {
      expect((await box(recent)).y).toBeLessThan((await box(win.getByTestId("team-group-warehouse"))).y);
      await expect(win.getByTestId(`team-option-${ground.ids.kamboja}`)).toHaveCount(1);
      await expect(win.locator(OPTION)).toHaveCount(9);
    });

    await test.step("↓ from rest lights the first recent row", async () => {
      await expect(win.getByTestId("team-search")).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(win.getByTestId(`team-recent-option-${ground.ids.kamboja}`)).toHaveAttribute("data-active", "");
    });

    await test.step("hidden while a search is typed; back once it is cleared", async () => {
      await win.getByTestId("team-search").fill("Toko");
      await expect(recent).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(win.getByTestId("team-search")).toHaveValue("");
      await expect(recent).toBeVisible();
    });

    await test.step("hidden while a type chip is on; back with All", async () => {
      await win.getByTestId("team-chip-selling").click();
      await expect(recent).toHaveCount(0);
      await win.getByTestId("team-chip-all").click();
      await expect(recent).toBeVisible();
    });

    await test.step("a pick from Recently used goes to its front, once", async () => {
      await win.getByTestId(`team-recent-option-${ground.ids.anggrek}`).click();
      await expect(cardOf(page)).toContainText(NAMES.anggrek);
      await openWindow(page);
      expect(await idsIn(recent, "team-recent-option-")).toEqual(ids("anggrek", "kamboja", "dahlia", "gBeta"));
    });
  });

  test("a member with more than 12 of a type: each group pages on its own — 12 a page, four rows of three; ‹ [n] › steps that group alone; a search or a chip takes every group back to page 1; ↑ ↓ walk the rows on screen; the window keeps its height and opens on page 1", async ({
    page,
  }) => {
    await signIn(page, ground.paged.username, PASSWORD);
    const win = await openWindow(page);
    const search = win.getByTestId("team-search");
    const wh = win.getByTestId("team-group-warehouse");
    const se = win.getByTestId("team-group-selling");
    // A–Z: Pager 01 … 17, then Toko Awal — 12 on page 1, 6 on page 2. Halaman Gudang 01 … 13 — 12, then 1.
    const page1 = ground.pager.slice(1, PAGE_SIZE + 1);
    const page2 = [...ground.pager.slice(PAGE_SIZE + 1), ground.ids.awal];
    const whPage1 = ground.pagedWarehouses.slice(1, PAGE_SIZE + 1);
    const whPage2 = ground.pagedWarehouses.slice(PAGE_SIZE + 1);

    await test.step("a plain member, no tabs: the chips and the headings count every team of the type, not the page", async () => {
      await expect(win.getByTestId("team-tab-all")).toHaveCount(0);
      await expect(win.getByTestId("team-chip-all")).toHaveText(/^All\s*31$/);
      await expect(win.getByTestId("team-chip-warehouse")).toHaveText(/^Warehouse\s*13$/);
      await expect(win.getByTestId("team-chip-selling")).toHaveText(/^Selling\s*18$/);
      await expect(wh).toContainText("Warehouse · 13");
      await expect(se).toContainText("Selling · 18");
    });

    await test.step("page 1 of each group: its first 12, A–Z, four rows of three; ‹ [1] › with › on at the heading's end", async () => {
      // polled: the window scales in — the boxes below are read once it stands at its full 760px
      await expect.poll(async () => Math.round((await box(win)).width)).toBe(760);
      expect(await idsIn(wh)).toEqual(whPage1);
      expect(await idsIn(se)).toEqual(page1);
      const rows = await Promise.all((await se.locator(OPTION).all()).map((r) => box(r)));
      const lines = [...new Set(rows.map((b) => Math.round(b.y)))];
      expect(lines, "four rows").toHaveLength(4);
      for (const y of lines) {
        expect(rows.filter((b) => Math.round(b.y) === y), "three to a row").toHaveLength(3);
      }
      await expectPagerOnHeading(wh, "warehouse", "Warehouse · 13");
      await expectPagerOnHeading(se, "selling", "Selling · 18");
      await expectPage(wh, "warehouse", 1, { prev: false, next: true });
      await expectPage(se, "selling", 1, { prev: false, next: true });
    });

    await test.step("› steps Selling ALONE to page 2 — the 5 Pager teams left and Toko Awal, the heading still 18, › off; Warehouse stays on its page 1", async () => {
      await se.getByTestId("team-pager-selling-next").click();
      await expectPage(se, "selling", 2, { prev: true, next: false });
      expect(await idsIn(se)).toEqual(page2);
      await expect(se).toContainText("Selling · 18");
      await expectPage(wh, "warehouse", 1, { prev: false, next: true });
      expect(await idsIn(wh)).toEqual(whPage1);
    });

    await test.step("› steps Warehouse alone to its page 2 — the 13th; Selling stays on its page 2", async () => {
      await wh.getByTestId("team-pager-warehouse-next").click();
      await expectPage(wh, "warehouse", 2, { prev: true, next: false });
      expect(await idsIn(wh)).toEqual(whPage2);
      await expect(wh).toContainText("Warehouse · 13");
      await expectPage(se, "selling", 2, { prev: true, next: false });
      expect(await idsIn(se)).toEqual(page2);
    });

    await test.step("‹ steps each back to page 1 — the cursor back in the search after the step", async () => {
      await se.getByTestId("team-pager-selling-prev").click();
      await expectPage(se, "selling", 1, { prev: false, next: true });
      expect(await idsIn(se)).toEqual(page1);
      await expect(search, "the cursor is back in the search after ‹").toBeFocused();
      await expectPage(wh, "warehouse", 2, { prev: true, next: false });
      await wh.getByTestId("team-pager-warehouse-prev").click();
      await expectPage(wh, "warehouse", 1, { prev: false, next: true });
      expect(await idsIn(wh)).toEqual(whPage1);
    });

    await test.step("a typed search takes every group back to page 1 — and pages what it leaves", async () => {
      await se.getByTestId("team-pager-selling-next").click();
      await expectPage(se, "selling", 2, { prev: true, next: false });
      await search.fill("Pager");
      await expect(se).toContainText("Selling · 17");
      await expect(wh).toHaveCount(0);
      await expectPage(se, "selling", 1, { prev: false, next: true });
      expect(await idsIn(se)).toEqual(page1);
      await se.getByTestId("team-pager-selling-next").click();
      await expectPage(se, "selling", 2, { prev: true, next: false });
      expect(await idsIn(se)).toEqual(ground.pager.slice(PAGE_SIZE + 1));
      await search.fill("");
      await expectPage(se, "selling", 1, { prev: false, next: true });
      expect(await idsIn(se)).toEqual(page1);
    });

    await test.step("a chip takes every group back to page 1 — on and off; a page step keeps the window's height", async () => {
      await wh.getByTestId("team-pager-warehouse-next").click();
      await se.getByTestId("team-pager-selling-next").click();
      await expectPage(wh, "warehouse", 2, { prev: true, next: false });
      await expectPage(se, "selling", 2, { prev: true, next: false });
      await win.getByTestId("team-chip-selling").click();
      await expect(wh).toHaveCount(0);
      await expectPage(se, "selling", 1, { prev: false, next: true });
      expect(await idsIn(se)).toEqual(page1);
      // polled: the window scales in on opening — its height is read once it stands at its full 760px
      await expect.poll(async () => Math.round((await box(win)).width)).toBe(760);
      const tall = Math.round((await box(win)).height);
      await se.getByTestId("team-pager-selling-next").click();
      await expectPage(se, "selling", 2, { prev: true, next: false });
      expect(await idsIn(se)).toEqual(page2);
      expect(Math.round((await box(win)).height), "six rows do not shrink the window").toBe(tall);
      await win.getByTestId("team-chip-all").click();
      await expectPage(se, "selling", 1, { prev: false, next: true });
      await expectPage(wh, "warehouse", 1, { prev: false, next: true });
      expect(await idsIn(se)).toEqual(page1);
      expect(await idsIn(wh)).toEqual(whPage1);
    });

    await test.step("closed with the × on page 2 and opened again, no pick: every group starts on page 1", async () => {
      await wh.getByTestId("team-pager-warehouse-next").click();
      await se.getByTestId("team-pager-selling-next").click();
      await expectPage(wh, "warehouse", 2, { prev: true, next: false });
      await expectPage(se, "selling", 2, { prev: true, next: false });
      await win.getByRole("button", { name: "Close", exact: true }).click();
      await expect(win).toBeHidden();
      await openWindow(page);
      await expectPage(wh, "warehouse", 1, { prev: false, next: true });
      await expectPage(se, "selling", 1, { prev: false, next: true });
      expect(await idsIn(wh)).toEqual(whPage1);
      expect(await idsIn(se)).toEqual(page1);
    });

    await test.step("a page step puts the cursor back in the search, as a chip does — so ↑ ↓ walk the rows on screen with no click on it: Selling alone, on its page 2 — ↓ from rest lights Pager 13, not page 1's Pager 01; Enter picks the lit one", async () => {
      await win.getByTestId("team-chip-selling").click();
      await se.getByTestId("team-pager-selling-next").click();
      await expectPage(se, "selling", 2, { prev: true, next: false });
      // #573: the › click used to leave the focus on the arrow; the step itself now hands it back to the search
      await expect(search, "the cursor is back in the search after ›").toBeFocused();
      const row = (teamId: string) => win.getByTestId(`team-option-${teamId}`);
      await page.keyboard.press("ArrowDown");
      await expect(row(ground.pager[13])).toHaveAttribute("data-active", "");
      for (let i = 0; i < 5; i++) {
        await page.keyboard.press("ArrowDown");
      }
      await expect(row(ground.ids.awal)).toHaveAttribute("data-active", "");
      await page.keyboard.press("ArrowUp");
      await expect(row(ground.pager[17])).toHaveAttribute("data-active", "");
      await page.keyboard.press("Enter");
      await expect(win).toBeHidden();
      await expect(cardOf(page)).toContainText(`${PAGER} 17`);
    });

    await test.step("opened again, every group starts on page 1 — the current team (Selling's page 2) ✓ under Recently used", async () => {
      await openWindow(page);
      await expectPage(se, "selling", 1, { prev: false, next: true });
      await expectPage(wh, "warehouse", 1, { prev: false, next: true });
      expect(await idsIn(se)).toEqual(page1);
      await expect(
        win.getByTestId(`team-recent-option-${ground.pager[17]}`).locator("svg.lucide-check"),
      ).toHaveCount(1);
      await expect(win.getByTestId(`team-option-${ground.pager[17]}`), "its own row is on page 2, not drawn").toHaveCount(0);
    });
  });

  test("the phone: a group pages the same in the drawer — 12 a page, one team to a row, ‹ [n] › at its heading's end", async ({
    page,
  }) => {
    await signIn(page, ground.paged.username, PASSWORD);
    await page.setViewportSize(PHONE);
    await expect(page.getByTestId("bottom-nav")).toBeVisible();
    await cardOf(page).click();
    const drawer = page.getByTestId("team-switcher-drawer");
    await expect(drawer).toBeVisible();
    // polled: the drawer slides in — the boxes below are read once it stands at the screen's foot
    await expect
      .poll(async () => {
        const b = await box(drawer);

        return Math.round(b.y + b.height);
      })
      .toBe(PHONE.height);
    const se = drawer.getByTestId("team-group-selling");

    await test.step("page 1: the first 12, one to a row; its pager ‹ [1] › with › on at the heading's end — Warehouse's too", async () => {
      await expect(se).toContainText("Selling · 18");
      expect(await idsIn(se)).toEqual(ground.pager.slice(1, PAGE_SIZE + 1));
      const rows = await Promise.all((await se.locator(OPTION).all()).map((r) => box(r)));
      expect(new Set(rows.map((b) => Math.round(b.x))).size, "one to a row").toBe(1);
      await expectPagerOnHeading(se, "selling", "Selling · 18");
      await expectPage(se, "selling", 1, { prev: false, next: true });
      await expectPage(drawer.getByTestId("team-group-warehouse"), "warehouse", 1, { prev: false, next: true });
    });

    await test.step("› — Selling's page 2: the 5 Pager teams left and Toko Awal, › off; Warehouse stays on its page 1; the search left alone (no keyboard over the list)", async () => {
      await se.getByTestId("team-pager-selling-next").click();
      await expectPage(se, "selling", 2, { prev: true, next: false });
      expect(await idsIn(se)).toEqual([...ground.pager.slice(PAGE_SIZE + 1), ground.ids.awal]);
      await expectPage(drawer.getByTestId("team-group-warehouse"), "warehouse", 1, { prev: false, next: true });
      await expect(drawer.getByTestId("team-search"), "the phone's step does not take the search").not.toBeFocused();
    });
  });

  test("root: My teams first, then All teams — the search on the open tab; All teams is the server's, A–Z, each type group paged from the server, 12 a page; a team root is not in picked from it", async ({
    page,
  }) => {
    // Every TeamList the switcher asks while the Pager teams are searched — what each group's page asks the server.
    const asked: { type: string; page: number; limit: number }[] = [];
    page.on("request", (req) => {
      if (req.method() === "POST" && req.url().includes(".TeamService/TeamList")) {
        const body = JSON.parse(req.postData() ?? "{}") as {
          filter?: { q?: string; teamType?: string };
          page?: { page?: number | string; limit?: number | string };
        };
        if (body.filter?.q === PAGER) {
          asked.push({
            type: body.filter.teamType ?? "",
            page: Number(body.page?.page ?? 0),
            limit: Number(body.page?.limit ?? 0),
          });
        }
      }
    });

    await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
    const win = await openWindow(page);
    const mine = win.getByTestId("team-tab-mine");
    const all = win.getByTestId("team-tab-all");
    const search = win.getByTestId("team-search");

    await test.step("two tabs under the title — My teams · n first and open, All teams · n second", async () => {
      await expect(mine).toHaveAttribute("aria-selected", "true");
      await expect(mine).toHaveText(/^My teams · \d+$/);
      await expect(all).toHaveText(/^All teams · \d+$/);
      expect((await box(mine)).x).toBeLessThan((await box(all)).x);
      await expect(search).toBeFocused();
    });

    await test.step("My teams searches root's own teams: none of the Pager teams", async () => {
      await win.getByTestId("team-chip-selling").click();
      await search.fill(PAGER);
      await expect(win.locator(OPTION)).toHaveCount(0);
      await expect(win.getByText("No teams found.")).toBeVisible();
    });

    const se = win.getByTestId("team-group-selling");

    await test.step("All teams keeps the typed text, the chip back to All, and reads the server: page 1 of the type, 12 of 17, A–Z", async () => {
      await all.click();
      await expect(all).toHaveAttribute("aria-selected", "true");
      await expect(search).toHaveValue(PAGER);
      await expect(win.getByTestId("team-chip-all")).toHaveAttribute("aria-pressed", "true");
      await expect(se).toContainText(`Selling · ${PAGER_COUNT}`);
      await expect(se.locator(OPTION)).toHaveCount(PAGE_SIZE);
      const first = Array.from({ length: PAGE_SIZE }, (_, i) => ground.pager[i + 1]);
      expect(await idsIn(se)).toEqual(first);
      await expect(win.getByTestId("team-group-warehouse")).toHaveCount(0);
      await expect(win.getByTestId("team-group-admin")).toHaveCount(0);
      await expectPagerOnHeading(se, "selling", `Selling · ${PAGER_COUNT}`);
      await expectPage(se, "selling", 1, { prev: false, next: true });
      await expect(win.getByTestId("team-more")).toHaveCount(0);
    });

    await test.step("› reads the type's next page from the server — page 2, 12 a page: the last 5, the heading still 17, › off; the cursor back in the search", async () => {
      await se.getByTestId("team-pager-selling-next").click();
      await expectPage(se, "selling", 2, { prev: true, next: false });
      await expect(search, "the cursor is back in the search after › on All teams").toBeFocused();
      await expect(se.locator(OPTION)).toHaveCount(PAGER_COUNT - PAGE_SIZE);
      expect(await idsIn(se)).toEqual(ground.pager.slice(PAGE_SIZE + 1));
      await expect(se).toContainText(`Selling · ${PAGER_COUNT}`);
      expect(asked, "the page asked of the server").toContainEqual({ type: "TEAM_TYPE_SELLING", page: 2, limit: PAGE_SIZE });
      expect(
        asked.filter((a) => a.limit !== PAGE_SIZE),
        "every page of a group is 12",
      ).toEqual([]);
    });

    await test.step("‹ back to page 1", async () => {
      await se.getByTestId("team-pager-selling-prev").click();
      await expectPage(se, "selling", 1, { prev: false, next: true });
      expect(await idsIn(se)).toEqual(ground.pager.slice(1, PAGE_SIZE + 1));
    });

    await test.step("a tab change takes every group back to page 1", async () => {
      await se.getByTestId("team-pager-selling-next").click();
      await expectPage(se, "selling", 2, { prev: true, next: false });
      await mine.click();
      await expect(mine).toHaveAttribute("aria-selected", "true");
      await all.click();
      await expectPage(se, "selling", 1, { prev: false, next: true });
      await expect(se.locator(OPTION)).toHaveCount(PAGE_SIZE);
    });

    await test.step("a typed search takes every group back to page 1", async () => {
      await se.getByTestId("team-pager-selling-next").click();
      await expectPage(se, "selling", 2, { prev: true, next: false });
      await search.fill(TAG);
      await expect(se).toContainText("Selling · 5");
      await expectPage(se, "selling", 1, { prev: false, next: false });
    });

    await test.step("root reaches every type: an admin team it is not in, the member's teams — never its own", async () => {
      await search.fill(TAG);
      const admin = win.getByTestId("team-group-admin");
      await expect(admin).toContainText("Admin · 1");
      await expect.poll(() => idsIn(admin)).toEqual(ids("adminKedua"));
      await expect(win.getByTestId("team-group-warehouse")).toContainText("Warehouse · 3");
      await expect(se).toContainText("Selling · 5");
      await expect.poll(() => idsIn(se)).toEqual(ids("anggrek", "long", "dahlia", "kamboja", "melati"));
      await expect(win.getByTestId("team-chip-admin")).toHaveText(/^Admin\s*1$/);
      await expect(win.getByTestId(`team-option-${ground.ids.awal}`)).toHaveCount(0);
      await expect(win.getByTestId(`team-option-${ground.ids.adminMon}`)).toHaveCount(0);
    });

    await test.step("a team root is not in, picked from All teams — the app reloads into it", async () => {
      await win.getByTestId(`team-option-${ground.ids.melati}`).click();
      await expect(cardOf(page)).toContainText(NAMES.melati);
    });

    await test.step("opened again: My teams first, the search empty, Recently used holding the All teams pick", async () => {
      await openWindow(page);
      await expect(mine).toHaveAttribute("aria-selected", "true");
      await expect(search).toHaveValue("");
      expect(await idsIn(win.getByTestId("team-recent"), "team-recent-option-")).toEqual(ids("melati"));
    });
  });

  test("the admin team's monitor: All teams holds the warehouse and selling teams only; one type on My teams gets no chip row", async ({
    page,
  }) => {
    await signIn(page, ground.monitor.username, PASSWORD);
    const win = await openWindow(page);
    const all = win.getByTestId("team-tab-all");

    await test.step("My teams · 1 — one type, so no chips", async () => {
      await expect(win.getByTestId("team-tab-mine")).toHaveText("My teams · 1");
      await expect(win.getByTestId("team-tab-mine")).toHaveAttribute("aria-selected", "true");
      await expect(win.getByTestId("team-chip-all")).toHaveCount(0);
      expect(await idsIn(win)).toEqual(ids("adminMon"));
    });

    await test.step("All teams, searched: warehouses and selling teams — no admin team, no admin or root chip", async () => {
      await all.click();
      await win.getByTestId("team-search").fill(TAG);
      await expect(win.getByTestId("team-group-warehouse")).toContainText("Warehouse · 3");
      await expect(win.getByTestId("team-group-selling")).toContainText("Selling · 6");
      await expect
        .poll(() => idsIn(win.getByTestId("team-group-selling")))
        .toEqual(ids("anggrek", "awal", "long", "dahlia", "kamboja", "melati"));
      await expect(win.getByTestId("team-group-admin")).toHaveCount(0);
      await expect(win.getByTestId(`team-option-${ground.ids.adminKedua}`)).toHaveCount(0);
      await expect(win.getByTestId("team-chip-admin")).toHaveCount(0);
      await expect(win.getByTestId("team-chip-root")).toHaveCount(0);
      await expect(win.getByTestId("team-chip-warehouse")).toHaveText(/^Warehouse\s*3$/);
      await expect(win.getByTestId("team-chip-selling")).toHaveText(/^Selling\s*6$/);
    });
  });

  test("the phone: the bubble opens the bottom drawer, 75% of the screen — the window's content, one team to a row", async ({
    page,
  }) => {
    // Signed in on the desktop (its sidebar names the person), then the phone's width: one shell mounts by a JS
    // breakpoint, so the page turns into the phone's shell in place.
    await signIn(page, ground.member.username, PASSWORD);
    await page.setViewportSize(PHONE);
    await expect(page.getByTestId("bottom-nav")).toBeVisible();
    await cardOf(page).click();
    const drawer = page.getByTestId("team-switcher-drawer");

    await test.step("a drawer at the screen's foot, three-quarters of its height — no window", async () => {
      await expect(drawer).toBeVisible();
      await expect(windowOf(page)).toHaveCount(0);
      // polled: the drawer slides in
      await expect
        .poll(async () => {
          const b = await box(drawer);

          return [Math.round(b.y + b.height), Math.round(b.height)];
        })
        .toEqual([PHONE.height, Math.round(PHONE.height * 0.75)]);
    });

    await test.step("the window's content: the search (not focused — no keyboard over the list), the chips, the groups", async () => {
      await expect(drawer.getByTestId("team-search")).toBeVisible();
      await expect(drawer.getByTestId("team-search")).not.toBeFocused();
      await expect(drawer.getByTestId("team-chip-all")).toHaveText(/^All\s*9$/);
      await expect(drawer.getByTestId("team-chip-selling")).toHaveText(/^Selling\s*6$/);
      await expect(drawer.getByTestId("team-group-warehouse")).toContainText("Warehouse · 3");
      await expect(drawer.getByTestId("team-group-selling")).toContainText("Selling · 6");
      expect(await idsIn(drawer.getByTestId("team-group-selling"))).toEqual(
        ids("anggrek", "awal", "long", "dahlia", "kamboja", "melati"),
      );
    });

    await test.step("one team to a row", async () => {
      const rows = drawer.getByTestId("team-group-selling").locator(OPTION);
      const b = await Promise.all([0, 1, 2].map((i) => box(rows.nth(i))));
      expect(Math.abs(b[1].x - b[0].x)).toBeLessThan(1);
      expect(Math.abs(b[2].x - b[0].x)).toBeLessThan(1);
      expect(b[1].y).toBeGreaterThan(b[0].y + b[0].height / 2);
      expect(b[2].y).toBeGreaterThan(b[1].y + b[1].height / 2);
    });

    await test.step("a pick from the drawer — the app reloads into it", async () => {
      await drawer.getByTestId("team-search").fill("Melati");
      await drawer.getByTestId(`team-option-${ground.ids.melati}`).click();
      await expect(page.getByTestId("team-switcher-name")).toHaveText(NAMES.melati);
    });
  });
});
