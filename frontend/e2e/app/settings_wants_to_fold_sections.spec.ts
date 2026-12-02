import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, api, login } from "../shared/restock_helpers";

// SETTINGS IS FULL WIDTH, AND EVERY CARD A SECTION THAT FOLDS (backlog #181). The rules
// (docs/technical/frontend/settings_decision.md):
//
//   settings-is-full-width-sections-that-fold — no width cap on /settings (it was 512px); Foto and Nama are ONE section,
//     *Profil tim*; every card is a section whose title bar folds it; Simpan at its own width at the card's right; a
//     single field about 560px at most; the two weekly grids side by side where both fit whole (a 1440 screen), one under
//     the other otherwise (1280); *Hari Tutup* its own section — the same cards and gates as before;
//   a-settings-section-carries-its-icon — every title bar: its icon before the title, the chevron at its right end;
//   settings-sections-start-open-and-remember-a-fold — every section open on arrival; a section folded stays folded in
//     THAT browser (`wh-settings-folded`), after a reload too, until it is opened again.
//
// The ground, the spec's own (root seeds it through the API in beforeAll): a selling team and a warehouse team, an owner
// each. Every test starts with the fold store cleared — a fold is remembered across reloads in the same browser.

const PASSWORD = "e2e-settings-fold-1";
const FOLDED_KEY = "wh-settings-folded";
const TEAM_KEY = "warehouse_revamp.team";

// A section: its stored key (`data-section`), its title-bar switch, its card's own test id, its title in English.
type Section = { key: string; fold: string; card: string; title: string };
const S = {
  profile: { key: "profile", fold: "settings-fold-profile", card: "settings-profile", title: "Team profile" },
  teamCode: { key: "teamCode", fold: "settings-fold-team-code", card: "settings-team-code-card", title: "Team code" },
  defaultWarehouse: {
    key: "defaultWarehouse",
    fold: "settings-fold-default-warehouse",
    card: "settings-default-warehouse",
    title: "Default Shipping Warehouse",
  },
  returnWarehouse: {
    key: "returnWarehouse",
    fold: "settings-fold-return-warehouse",
    card: "settings-return-warehouse",
    title: "Return Warehouse",
  },
  warehouseFee: { key: "warehouseFee", fold: "settings-fold-warehouse-fee", card: "settings-warehouse-fee", title: "Warehouse Fee" },
  hours: { key: "hours", fold: "settings-fold-hours", card: "settings-warehouse-hours", title: "Hours and location" },
  closures: { key: "closures", fold: "settings-fold-closures", card: "warehouse-closures", title: "Closures" },
  agents: { key: "agents", fold: "settings-fold-agents", card: "settings-agents", title: "AI Agents" },
} satisfies Record<string, Section>;

// The gates, as before #181: what a selling team's owner sees, and what a warehouse's owner sees.
const SELLING_SECTIONS: Section[] = [S.profile, S.teamCode, S.defaultWarehouse, S.returnWarehouse, S.agents];
const WAREHOUSE_SECTIONS: Section[] = [S.profile, S.warehouseFee, S.hours, S.closures, S.agents];

type Who = "selling" | "warehouse";
const USERNAME: Record<Who, string> = { selling: `e2efqp${SUFFIX}`, warehouse: `e2efqw${SUFFIX}` };
const ground = { team: {} as Record<Who, string> };

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (who: Who, name: string, teamCode: string, type: string, role: string) => {
    const made = await api(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID });
    ground.team[who] = String(made.team.id);
    await api(page, "user.v1.UserService/CreateUser", {
      teamId: ground.team[who],
      username: USERNAME[who],
      password: PASSWORD,
      name: `Fold Owner ${who} ${SUFFIX}`,
      role,
    });
  };
  await team("selling", `E2E Fold Seller ${SUFFIX}`, `FQP${SUFFIX}`, "TEAM_TYPE_SELLING", "ROLE_SELLING_OWNER");
  await team("warehouse", `E2E Fold Gudang ${SUFFIX}`, `FQW${SUFFIX}`, "TEAM_TYPE_WAREHOUSE", "ROLE_WAREHOUSE_OWNER");

  await page.close();
});

// The owner signed in, working in their team; `clear` empties the fold store first (a fold is kept per browser).
async function asOwner(page: Page, who: Who, clear = true) {
  await login(page, USERNAME[who], PASSWORD);
  await page.evaluate(
    ([teamKey, team, foldedKey, wipe]) => {
      window.sessionStorage.setItem(teamKey, team);
      if (wipe) window.localStorage.removeItem(foldedKey);
    },
    [TEAM_KEY, ground.team[who], FOLDED_KEY, clear] as const,
  );
}

// Every section's title bar drawn.
async function drawn(page: Page, sections: Section[]) {
  for (const s of sections) await expect(page.getByTestId(s.fold)).toBeVisible();
}

async function openSettings(page: Page, sections: Section[]) {
  await page.goto("/settings", { timeout: 60_000 });
  await drawn(page, sections);
}

async function reloadSettings(page: Page, sections: Section[]) {
  await page.reload({ timeout: 60_000 });
  await drawn(page, sections);
}

// The keys of every section on the page, sorted.
const sectionKeys = (page: Page) =>
  page.locator("[data-section]").evaluateAll((els) => els.map((e) => e.getAttribute("data-section") ?? "").sort());
const keysOf = (sections: Section[]) => sections.map((s) => s.key).sort();

// The fold store of this browser, as stored (null = nothing stored).
const storedFolds = (page: Page) => page.evaluate((k) => window.localStorage.getItem(k), FOLDED_KEY);

async function expectOpen(page: Page, s: Section) {
  const card = page.getByTestId(s.card);
  await expect(card, `${s.key} is a section`).toHaveAttribute("data-section", s.key);
  await expect(card, `${s.key} open`).toHaveAttribute("data-state", "open");
  await expect(card.getByTestId(s.fold), `${s.key}'s switch`).toHaveAttribute("aria-expanded", "true");
}

async function expectFolded(page: Page, s: Section) {
  const card = page.getByTestId(s.card);
  await expect(card, `${s.key} folded`).toHaveAttribute("data-state", "closed");
  await expect(card.getByTestId(s.fold), `${s.key}'s switch`).toHaveAttribute("aria-expanded", "false");
}

// The title bar (a-settings-section-carries-its-icon): the card's heading, its icon BEFORE the title, the chevron at its
// right end — open or folded.
async function expectTitleBar(page: Page, s: Section) {
  const card = page.getByTestId(s.card);
  const bar = card.getByTestId(s.fold);
  await expect(bar, `${s.key}'s title bar`).toBeVisible();
  await expect(bar).toHaveText(s.title);
  await expect(card.getByRole("heading", { name: s.title, exact: true }), `${s.key}'s heading`).toBeVisible();
  await expect(bar.locator("svg").first(), `${s.key}'s icon`).toBeVisible();

  const shape = await bar.evaluate((b) => {
    const kids = Array.from(b.children);
    const title = kids.findIndex((k) => (k.textContent ?? "").trim() !== "");
    return {
      first: kids[0]?.tagName.toLowerCase(),
      last: kids[kids.length - 1]?.tagName.toLowerCase(),
      titleAt: title,
      svgs: b.querySelectorAll("svg").length,
    };
  });
  expect(shape, `${s.key}'s title bar: icon · title · chevron`).toMatchObject({ first: "svg", last: "svg", svgs: 2 });
  expect(shape.titleAt, `${s.key}'s icon comes before its title`).toBeGreaterThan(0);
}

// The two weekly grids: side by side (one top, the second to the right of the first) or stacked (the second below).
async function gridsLayout(page: Page): Promise<string> {
  const grids = page.getByTestId("settings-warehouse-hours-grids");
  const op = await grids.getByTestId("operating-hours").boundingBox();
  const rc = await grids.getByTestId("receiving-hours").boundingBox();
  if (!op || !rc) return "not drawn";
  if (Math.abs(op.y - rc.y) <= 2 && rc.x >= op.x + op.width - 1) return "side by side";
  if (Math.abs(op.x - rc.x) <= 2 && rc.y >= op.y + op.height - 1) return "stacked";

  return `neither: operating ${JSON.stringify(op)} · receiving ${JSON.stringify(rc)}`;
}

test.describe.configure({ timeout: 120_000 });

test("a selling owner's Settings opens with every section open, each title bar its icon, its title and its chevron", async ({ page }) => {
  await asOwner(page, "selling");
  await openSettings(page, SELLING_SECTIONS);

  await test.step("the selling team's sections, and none of a warehouse's", async () => {
    expect(await sectionKeys(page)).toEqual(keysOf(SELLING_SECTIONS));
    for (const s of [S.warehouseFee, S.hours, S.closures]) {
      await expect(page.getByTestId(s.card), `no ${s.key} for a selling team`).toHaveCount(0);
      await expect(page.getByTestId(s.fold)).toHaveCount(0);
    }
  });

  await test.step("every section open on arrival, its switch aria-expanded, its title bar icon · title · chevron", async () => {
    for (const s of SELLING_SECTIONS) {
      await expectOpen(page, s);
      await expectTitleBar(page, s);
    }
    // Open: what each section holds is shown.
    await expect(page.getByTestId(S.profile.card).getByTestId("settings-team-name")).toBeVisible();
    await expect(page.getByTestId(S.profile.card).getByTestId("change-team-picture")).toBeVisible();
    await expect(page.getByTestId(S.teamCode.card).getByTestId("settings-team-code")).toBeVisible();
    await expect(page.getByTestId(S.defaultWarehouse.card).getByTestId("save-default-warehouse")).toBeVisible();
    await expect(page.getByTestId(S.returnWarehouse.card).getByTestId("save-return-warehouse")).toBeVisible();
  });
});

test("a folded section stays folded after a reload, the others open, until its title bar opens it again", async ({ page }) => {
  await asOwner(page, "selling");
  await openSettings(page, SELLING_SECTIONS);
  const others = SELLING_SECTIONS.filter((s) => s !== S.teamCode);
  const field = page.getByTestId(S.teamCode.card).getByTestId("settings-team-code");
  await expect(field).toBeVisible();

  await test.step("fold Kode tim from its title bar: that card is its title bar alone, the others stay open", async () => {
    await page.getByTestId(S.teamCode.fold).click();
    await expectFolded(page, S.teamCode);
    await expect(field).toBeHidden();
    await expect(page.getByTestId(S.teamCode.card).getByTestId("save-team-code")).toBeHidden();
    await expectTitleBar(page, S.teamCode);
    for (const s of others) await expectOpen(page, s);
    // Kept in this browser, under wh-settings-folded: the folded sections' keys.
    await expect.poll(async () => JSON.parse((await storedFolds(page)) ?? "[]")).toEqual([S.teamCode.key]);
  });

  await test.step("reload: Kode tim still folded, the others open", async () => {
    await reloadSettings(page, SELLING_SECTIONS);
    await expectFolded(page, S.teamCode);
    await expect(field).toBeHidden();
    for (const s of others) await expectOpen(page, s);
  });

  await test.step("its title bar again: Kode tim open, its field shown", async () => {
    await page.getByTestId(S.teamCode.fold).click();
    await expectOpen(page, S.teamCode);
    await expect(field).toBeVisible();
    for (const s of others) await expectOpen(page, s);
  });

  await test.step("reload: Kode tim still open", async () => {
    await reloadSettings(page, SELLING_SECTIONS);
    for (const s of SELLING_SECTIONS) await expectOpen(page, s);
    await expect(field).toBeVisible();
  });
});

test("a fold is kept in that browser only: another browser signed in as the same owner opens every section", async ({ page, browser }) => {
  await asOwner(page, "selling");
  await openSettings(page, SELLING_SECTIONS);

  await test.step("fold Gudang Pengiriman Default in this browser — still folded after a reload", async () => {
    await page.getByTestId(S.defaultWarehouse.fold).click();
    await expectFolded(page, S.defaultWarehouse);
    await reloadSettings(page, SELLING_SECTIONS);
    await expectFolded(page, S.defaultWarehouse);
  });

  await test.step("a new browser (its own storage), the same owner signed in: every section open", async () => {
    const other = await browser.newPage();
    await asOwner(other, "selling", false);
    expect(await storedFolds(other), "a new browser has no fold stored").toBeNull();
    await openSettings(other, SELLING_SECTIONS);
    for (const s of SELLING_SECTIONS) await expectOpen(other, s);
    await expect(other.getByTestId(S.defaultWarehouse.card).getByTestId("save-default-warehouse")).toBeVisible();
    await other.close();
  });

  await test.step("the first browser keeps its fold", async () => {
    await reloadSettings(page, SELLING_SECTIONS);
    await expectFolded(page, S.defaultWarehouse);
  });
});

test("a warehouse owner's Settings: full width, its sections open, Hari Tutup its own section, the hour grids side by side on 1440 and stacked on 1280", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await asOwner(page, "warehouse");
  await openSettings(page, WAREHOUSE_SECTIONS);
  // The hours form seeded from the profile — the location field replaces the spinner, the grids are drawn.
  await expect(page.getByTestId("settings-warehouse-location")).toBeVisible();
  await expect(page.getByTestId("settings-warehouse-hours-grids")).toBeVisible();

  await test.step("the warehouse's sections, every one open, and none of a selling team's", async () => {
    expect(await sectionKeys(page)).toEqual(keysOf(WAREHOUSE_SECTIONS));
    for (const s of WAREHOUSE_SECTIONS) {
      await expectOpen(page, s);
      await expectTitleBar(page, s);
    }
    for (const s of [S.teamCode, S.defaultWarehouse, S.returnWarehouse]) {
      await expect(page.getByTestId(s.card), `no ${s.key} for a warehouse`).toHaveCount(0);
    }
  });

  await test.step("Hari Tutup is a section of its own: warehouse-closures is that card, the editor inside without a second title", async () => {
    const closures = page.getByTestId("warehouse-closures");
    await expect(closures).toHaveCount(1);
    await expect(closures).toHaveAttribute("data-section", S.closures.key);
    await expect(closures.getByTestId(S.closures.fold)).toBeVisible();
    await expect(closures.getByTestId("closure-reason")).toBeVisible();
    await expect(closures.getByTestId("closure-add")).toBeVisible();
    await expect(closures.getByRole("heading")).toHaveCount(1);
    // Not inside Jam dan lokasi.
    await expect(page.getByTestId(S.hours.card).getByTestId("warehouse-closures")).toHaveCount(0);
  });

  await test.step("full width at 1440: Profil tim wider than the old 512px, the name field ~560px at most, Simpan at its own width at the right", async () => {
    const card = await page.getByTestId(S.profile.card).boundingBox();
    const name = await page.getByTestId("settings-team-name").boundingBox();
    const save = await page.getByTestId("save-team-name").boundingBox();
    expect(card && name && save, "Profil tim, its name field and its Simpan drawn").toBeTruthy();
    expect(card!.width, "Profil tim spans past the old 512px column").toBeGreaterThan(512);
    expect(name!.width, "the name field stays readable").toBeLessThanOrEqual(561);
    expect(save!.width, "Simpan at its own width").toBeLessThan(card!.width / 4);
    expect(card!.x + card!.width - (save!.x + save!.width), "Simpan at the card's right end").toBeLessThan(48);
  });

  await test.step("1440: the two weekly grids side by side", async () => {
    await expect.poll(() => gridsLayout(page)).toBe("side by side");
  });

  await test.step("1280: the two weekly grids one under the other", async () => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect.poll(() => gridsLayout(page)).toBe("stacked");
  });
});

test("regression: root's Edit warehouse keeps its Closures card of its own — not a Settings section, not folded", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await page.goto(`/teams/${ground.team.warehouse}`, { timeout: 60_000 });
  await expect(page.getByTestId("team-detail-page")).toBeVisible();
  await page.getByTestId("warehouse-detail-edit").click();
  await expect(page.getByTestId("warehouse-edit-page")).toBeVisible();

  const closures = page.getByTestId("warehouse-closures");
  await expect(closures).toHaveCount(1);
  await expect(closures).toBeVisible();
  await expect(closures.getByRole("heading", { name: "Closures", exact: true })).toBeVisible();
  await expect(closures.getByTestId("closure-reason")).toBeVisible();
  await expect(closures.getByTestId("closure-add")).toBeVisible();
  await expect(closures).not.toHaveAttribute("data-section");
  await expect(page.locator("[data-section]")).toHaveCount(0);
  await expect(page.locator('[data-testid^="settings-fold-"]')).toHaveCount(0);
});
