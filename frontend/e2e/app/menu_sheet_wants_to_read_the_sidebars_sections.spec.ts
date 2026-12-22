import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { asRoot, signInAs } from "../shared/metric_ground";

// THE PHONE'S MENU SHEET IN THE SIDEBAR'S SECTIONS (#462). No acceptance row covers the sheet: every check is a step
// named `regression: …`. Business rules — docs/technical/frontend/context_decision.md:
//   · the-sidebar-is-in-sections, its 2026-12-15 line (owner A on #462's mock, *As drawn* 1–11) — the phone's More sheet
//     draws the menu as the desktop sidebar does: the same sections in the same order, the headings OPERASIONAL ·
//     KEUANGAN · TIM (Operations · Finance · Team in this English UI, set in capitals), the lead (Home · Analytic) and
//     Apps headless; a group is its icon and name — a label, always open, no chevron — over its children, which sit
//     under a thin rail one step in; a top-level line sits flush with a group's heading;
//   · biaya-is-a-menu-of-its-own — so Biaya (Expenses) reads as Finance's own line right after the Accounts group,
//     outside its rail, lit on /expenses.
// Each reader's sheet is compared with the SAME person's desktop sidebar — its sections, headings, top-level entries and
// each group's children — so the sheet passes only by drawing the sidebar's menu. Notifications is left out of both:
// the sheet draws it as the line above the menu (unchanged by #462).
//
// GROUND — a selling team and a warehouse of the spec's own, each with its owner; root in the root team.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-menusheet-pass-1";
const PHONE = { width: 390, height: 844 };

interface Reader {
  username: string;
  password: string;
  team: string;
}
const readers = {} as Record<"sellingOwner" | "warehouseOwner", Reader>;

type Entry = { group: string; children: string[] } | { href: string };
interface Section {
  id: string;
  heading: string | null;
  entries: Entry[];
}

// proto3 JSON: a uint64 arrives as a string.
const idOf = (v: unknown) => String(v ?? "0");

async function person(team: string, key: string, role: string): Promise<{ id: string; username: string }> {
  const username = `e2ems${key}${SUFFIX}`;
  const created = await asRoot("user.v1.UserService/CreateUser", { teamId: team, username, password: PASSWORD, name: `MenuSheet ${key} ${SUFFIX}`, role });
  return { id: idOf(created.user.id), username };
}

async function teamOf(type: string, name: string, code: string, owner: string): Promise<string> {
  return idOf((await asRoot("team.v1.TeamService/TeamCreate", { type, name, teamCode: code, ownerUserId: owner })).team.id);
}

/** The desktop sidebar's menu — its sections in order, each heading, each top-level entry, each group's children. */
async function sidebarMenu(page: Page): Promise<Section[]> {
  const sidebar = page.getByTestId("sidebar");
  await expect(sidebar).toBeVisible();
  const sections = await sidebar.locator('[data-testid^="nav-section-"]').evaluateAll((secs) =>
    secs.map((sec) => {
      const id = (sec.getAttribute("data-testid") ?? "").replace("nav-section-", "");
      const entries: { group?: string; href?: string }[] = [];
      sec.querySelectorAll('[data-testid^="nav-group-"], a[href]').forEach((el) => {
        const tid = el.getAttribute("data-testid") ?? "";
        if (el.tagName === "A") {
          if (el.closest('[data-testid^="nav-group-"]')) return; // a group's child
          entries.push({ href: el.getAttribute("href") ?? "" });
        } else if (!/^nav-group-(toggle|count)-/.test(tid)) {
          entries.push({ group: tid.replace("nav-group-", "") });
        }
      });
      // A section with a label opens with its heading — the one child carrying no entry.
      const first = sec.firstElementChild;
      const heading = id.startsWith("nav.") && first && !first.querySelector("a[href], [data-testid]") ? (first.textContent ?? "") : null;
      return { id, heading, entries };
    }),
  );

  // A group's children: the group opened (the sidebar's accordion shows one at a time), its links read.
  for (const section of sections) {
    for (const entry of section.entries) {
      if (!entry.group) continue;
      const group = sidebar.getByTestId(`nav-group-${entry.group}`);
      const links = group.locator("a[href]");
      if (!(await links.first().isVisible())) await sidebar.getByTestId(`nav-group-toggle-${entry.group}`).click();
      await expect(links.first(), `${entry.group}'s children`).toBeVisible();
      (entry as { children?: string[] }).children = await links.evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
    }
  }

  return sections.map((s) => ({
    id: s.id,
    heading: s.heading,
    entries: s.entries
      .filter((e) => e.href !== "/notifications")
      .map((e) => (e.group ? { group: e.group, children: (e as { children?: string[] }).children ?? [] } : { href: e.href ?? "" })),
  }));
}

/** The phone's More sheet (open): its sections in order, each heading, each top-level entry, each group's children. */
async function sheetMenu(sheet: Locator): Promise<Section[]> {
  return sheet.locator('[data-testid^="menu-sheet-section-"]').evaluateAll((secs) =>
    secs.map((sec) => {
      const id = (sec.getAttribute("data-testid") ?? "").replace("menu-sheet-section-", "");
      const heading = sec.querySelector(`[data-testid="menu-sheet-heading-${id}"]`)?.textContent ?? null;
      const entries: ({ group: string; children: string[] } | { href: string })[] = [];
      sec.querySelectorAll('[data-testid^="sheet-section-"], a[href]').forEach((el) => {
        if (el.tagName === "A") {
          if (el.closest('[data-testid^="sheet-section-"]')) return; // a group's child
          entries.push({ href: el.getAttribute("href") ?? "" });
          return;
        }
        const group = (el.getAttribute("data-testid") ?? "").replace("sheet-section-", "");
        const rail = el.querySelector(`[data-testid="sheet-group-children-${group}"]`);
        entries.push({ group, children: [...(rail?.querySelectorAll("a[href]") ?? [])].map((a) => a.getAttribute("href") ?? "") });
      });
      return { id, heading, entries };
    }),
  );
}

/** The More sheet opened from the phone's bottom bar. */
async function openSheet(page: Page): Promise<Locator> {
  await expect(page.getByTestId("bottom-nav")).toBeVisible();
  await page.getByTestId("bottom-nav-more").click();
  const sheet = page.getByTestId("menu-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('[data-testid^="menu-sheet-section-"]').first()).toBeVisible();
  return sheet;
}

/** The left edge of an element's (first) icon — where a line visibly starts. */
const iconLeft = async (loc: Locator) => (await loc.locator("svg").first().boundingBox())!.x;

/**
 * THE SHEET IS THE SIDEBAR'S MENU: the reader's sidebar read at the desktop size, then the same person's More sheet on
 * a phone — the same sections in the same order, the same headings, the same entries, each group's children in its rail.
 */
async function sheetDrawsTheSidebar(page: Page, who: Reader): Promise<{ sheet: Locator; sidebar: Section[] }> {
  await signInAs(page, who.username, who.password, who.team);
  await page.goto("/");
  const sidebar = await sidebarMenu(page);
  expect(sidebar.map((s) => s.id), "the sidebar's sections").toContain("nav.sectionFinance");

  await page.setViewportSize(PHONE);
  const sheet = await openSheet(page);
  expect(await sheetMenu(sheet), "the sheet's sections, headings, entries and groups — the sidebar's").toEqual(sidebar);

  return { sheet, sidebar };
}

/** The headings are the labelled sections' only, in capitals; every group a label over a rail, a line flush with it. */
async function drawnAsTheSidebarDraws(sheet: Locator, sections: Section[]) {
  for (const section of sections) {
    const block = sheet.getByTestId(`menu-sheet-section-${section.id}`);
    const heading = sheet.getByTestId(`menu-sheet-heading-${section.id}`);
    if (section.heading === null) {
      await expect(heading, `${section.id} has no heading`).toHaveCount(0);
    } else {
      await expect(heading).toHaveText(section.heading);
      expect(await heading.evaluate((el) => getComputedStyle(el).textTransform), `${section.id}'s heading in capitals`).toBe("uppercase");
    }

    const groups = section.entries.filter((e): e is { group: string; children: string[] } => "group" in e);
    for (const { group } of groups) {
      const head = block.getByTestId(`sheet-group-heading-${group}`);
      const rail = block.getByTestId(`sheet-group-children-${group}`);
      // A label, always open: no button and no chevron — its one icon and its name.
      expect(await head.evaluate((el) => el.tagName), `${group}'s heading`).not.toBe("BUTTON");
      await expect(head.locator("button")).toHaveCount(0);
      await expect(head.locator("svg")).toHaveCount(1);
      await expect(rail).toBeVisible();
      // The rail: a thin line on its left, one step in from the heading's icon; every child inside it.
      expect(await rail.evaluate((el) => getComputedStyle(el).borderLeftWidth), `${group}'s rail`).toBe("1px");
      const railBox = (await rail.boundingBox())!;
      expect(railBox.x, `${group}'s rail is a step in`).toBeGreaterThan(await iconLeft(head));
      await expect(block.getByTestId(`sheet-section-${group}`).locator("a[href]")).toHaveCount(await rail.locator("a[href]").count());
    }

    // A top-level line starts where a group's heading starts — flush, not a step in.
    if (groups.length > 0) {
      const groupLeft = await iconLeft(block.getByTestId(`sheet-group-heading-${groups[0]!.group}`));
      for (const entry of section.entries) {
        if (!("href" in entry)) continue;
        const line = block.locator(`:scope > a[href="${entry.href}"]`);
        expect(Math.abs((await iconLeft(line)) - groupLeft), `${entry.href} flush with the group heading`).toBeLessThanOrEqual(1);
      }
    }
  }
}

/** Biaya: Finance's own line right after the Accounts group — outside its rail, flush with the group's heading. */
async function biayaAfterAccounts(sheet: Locator) {
  const finance = sheet.getByTestId("menu-sheet-section-nav.sectionFinance");
  const biaya = finance.locator('[data-testid="sheet-section-nav.financialAccounts"] + a[href="/expenses"]');
  await expect(biaya, "Expenses — the line right after the Accounts group").toBeVisible();
  await expect(biaya).toHaveText("Expenses");
  await expect(sheet.getByTestId("sheet-group-children-nav.financialAccounts").locator('a[href="/expenses"]'), "no Expenses in the rail").toHaveCount(0);
  const groupLeft = await iconLeft(finance.getByTestId("sheet-group-heading-nav.financialAccounts"));
  expect(Math.abs((await iconLeft(biaya)) - groupLeft), "Expenses flush with the Accounts heading").toBeLessThanOrEqual(1);
}

test.describe("regression: the phone's More sheet reads in the sidebar's sections — headings, groups under a rail, Biaya Finance's own line (#462)", () => {
  test.describe.configure({ mode: "serial", timeout: 120_000 });

  test("Setup: a selling team and a warehouse, each with its owner", async () => {
    // TeamCreate names an EXISTING person as the owner: the owners are made first in a scratch team of root's.
    const scratch = await teamOf("TEAM_TYPE_SELLING", `E2E MenuSheet Scratch ${SUFFIX}`, `MSX${SUFFIX}`, ROOT_USER_ID);
    const sOwner = await person(scratch, "sown", "ROLE_SELLING_ADMIN");
    const wOwner = await person(scratch, "wown", "ROLE_SELLING_ADMIN");
    const seller = await teamOf("TEAM_TYPE_SELLING", `E2E MenuSheet Seller ${SUFFIX}`, `MSS${SUFFIX}`, sOwner.id);
    const warehouse = await teamOf("TEAM_TYPE_WAREHOUSE", `E2E MenuSheet Gudang ${SUFFIX}`, `MSW${SUFFIX}`, wOwner.id);
    readers.sellingOwner = { username: sOwner.username, password: PASSWORD, team: seller };
    readers.warehouseOwner = { username: wOwner.username, password: PASSWORD, team: warehouse };
  });

  test("selling:owner — the More sheet is the sidebar's menu: Operations · Finance · Team in capitals, each group under its rail, Expenses Finance's own line after Accounts, lit on /expenses", async ({ page }) => {
    let drawn = {} as { sheet: Locator; sidebar: Section[] };

    await test.step("regression: the sheet's sections, headings, entries and groups are the selling owner's sidebar's", async () => {
      drawn = await sheetDrawsTheSidebar(page, readers.sellingOwner);
      expect(drawn.sidebar.map((s) => s.id)).toEqual(["lead", "nav.sectionOperations", "nav.sectionFinance", "nav.sectionTeam", "apps"]);
      expect(drawn.sidebar.filter((s) => s.heading !== null).map((s) => s.heading)).toEqual(["Operations", "Finance", "Team"]);
    });

    await test.step("regression: headings in capitals, the lead and Apps without one; each group a label over its rail; a line flush with a group's heading", async () => {
      await drawnAsTheSidebarDraws(drawn.sheet, drawn.sidebar);
    });

    await test.step("regression: Expenses is Finance's own line right after the Accounts group, outside its rail", async () => {
      await biayaAfterAccounts(drawn.sheet);
    });

    await test.step("regression: on /expenses the sheet lights Expenses — Finance's line, the page it is on", async () => {
      await drawn.sheet.locator('a[href="/expenses"]').click();
      await expect(page).toHaveURL(/\/expenses(\?|$)/);
      await expect(drawn.sheet).toBeHidden();
      const sheet = await openSheet(page);
      await expect(sheet.getByTestId("menu-sheet-section-nav.sectionFinance").locator(':scope > a[href="/expenses"]')).toHaveAttribute("aria-current", "page");
      await expect(sheet.locator('[aria-current="page"]')).toHaveCount(1);
    });
  });

  test("warehouse:owner — the More sheet is the sidebar's menu: its groups under their rails, Expenses after Accounts, Statement a Finance line of its own", async ({ page }) => {
    let drawn = {} as { sheet: Locator; sidebar: Section[] };

    await test.step("regression: the sheet's sections, headings, entries and groups are the warehouse owner's sidebar's", async () => {
      drawn = await sheetDrawsTheSidebar(page, readers.warehouseOwner);
      expect(drawn.sidebar.filter((s) => s.heading !== null).map((s) => s.heading)).toEqual(["Operations", "Finance", "Team"]);
    });

    await test.step("regression: headings in capitals; each group a label over its rail; a line flush with a group's heading", async () => {
      await drawnAsTheSidebarDraws(drawn.sheet, drawn.sidebar);
    });

    await test.step("regression: Expenses after the Accounts group, outside its rail; the warehouse's Statement a top-level Finance line", async () => {
      await biayaAfterAccounts(drawn.sheet);
      await expect(drawn.sheet.getByTestId("menu-sheet-section-nav.sectionFinance").locator(':scope > a[href="/statement"]')).toBeVisible();
    });
  });

  test("root in the root team — the More sheet is the sidebar's menu, Team heading included", async ({ page }) => {
    let drawn = {} as { sheet: Locator; sidebar: Section[] };

    await test.step("regression: the sheet's sections, headings, entries and groups are root's sidebar's", async () => {
      drawn = await sheetDrawsTheSidebar(page, { username: ROOT_USERNAME, password: ROOT_PASSWORD, team: "1" });
      expect(drawn.sidebar.filter((s) => s.heading !== null).map((s) => s.heading)).toEqual(["Operations", "Finance", "Team"]);
    });

    await test.step("regression: headings in capitals, the lead and Apps without one; each group a label over its rail; a line flush with a group's heading", async () => {
      await drawnAsTheSidebarDraws(drawn.sheet, drawn.sidebar);
    });
  });
});
