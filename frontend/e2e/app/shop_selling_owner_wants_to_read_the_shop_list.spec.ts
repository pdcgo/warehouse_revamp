import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";

// THE SHOP LIST, READ BY THE SELLING TEAM'S OWNER (docs/technical/frontend/shops_decision.md):
//
//   open-and-closed-shops-are-tabs              Open (the default) · Closed · All, each with its count under the
//                                               search and the filters; ?status= unchanged; the tab is not a filter
//                                               (not in the filter count, Clear filters keeps it); a tab change keeps
//                                               the filters
//   the-primary-cs-reads-the-same-everywhere    the badge is one word, Primary, on the access panel and in the list's
//                                               Change Primary CS dialog; the Close Shop dialog's none opens "No
//                                               primary CS — …"; the shop page's ☆ → Make Primary confirm stays busy
//                                               until the shop is read again, then closes on the moved badge
//                                               (🔄 2026-12-01) the list's CS utama cell is a person: avatar, name,
//                                               @username
//
// A SELLING TEAM OF ITS OWN, owned by a person of its own (made teamless first, then named the team's Owner, so the
// team is the only one they sign into), with two CS members and five shops — so the tabs' counts are this file's
// alone:
//
//   shop          marketplace  status  primary CS         search TERM
//   KOPI_ANI      Shopee       open    Ani (Budi granted) ✓
//   KOPI_NONE     Lazada       open    —                  ✓
//   KOPI_SHUT     Shopee       closed  —                  ✓
//   TEH_OPEN      Shopee       open    —
//   TEH_SHUT      Tokopedia    closed  —

const SUFFIX = Date.now().toString().slice(-6);
const TEAM_NAME = `E2E Shop Tabs ${SUFFIX}`;
const TEAM_CODE = `STB${SUFFIX}`;
const PASSWORD = "e2epassword1";
const OWNER = `e2estabown${SUFFIX}`;
const ANI = `e2estabani${SUFFIX}`;
const ANI_NAME = `Ani Tabs ${SUFFIX}`;
const BUDI = `e2estabbudi${SUFFIX}`;
const BUDI_NAME = `Budi Tabs ${SUFFIX}`;
// The search term: in the names of the three Kopi shops only.
const TERM = `Kopi${SUFFIX}`;

const SHOPS = {
  kopiAni: { name: `E2E ${TERM} Ani`, code: `KA${SUFFIX}`, marketplace: "MARKETPLACE_SHOPEE" },
  kopiNone: { name: `E2E ${TERM} Lazada`, code: `KL${SUFFIX}`, marketplace: "MARKETPLACE_LAZADA" },
  kopiShut: { name: `E2E ${TERM} Tutup`, code: `KT${SUFFIX}`, marketplace: "MARKETPLACE_SHOPEE" },
  tehOpen: { name: `E2E Teh ${SUFFIX} Buka`, code: `TB${SUFFIX}`, marketplace: "MARKETPLACE_SHOPEE" },
  tehShut: { name: `E2E Teh ${SUFFIX} Tutup`, code: `TT${SUFFIX}`, marketplace: "MARKETPLACE_TOKOPEDIA" },
} as const;
type ShopKey = keyof typeof SHOPS;

const NONE_SENTENCE = "No primary CS — choose one, or its last statements cannot be imported.";

// Made in the setup, read by the tests after it — the file runs serially, in one worker.
const state = { team: "", ani: "", budi: "", shop: {} as Record<ShopKey, string> };

// An RPC as the signed-in person — a seed that must succeed.
async function rpc<T = Record<string, any>>(page: Page, method: string, body: unknown): Promise<T> {
  return page.evaluate(
    async ([m, b, apiUrl]) => {
      const token =
        window.sessionStorage.getItem("warehouse_revamp.token") ??
        window.localStorage.getItem("warehouse_revamp.token");

      const res = await fetch(`${apiUrl}/warehouse.${m}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(b),
      });

      if (!res.ok) throw new Error(`${m}: ${res.status} ${await res.text()}`);

      return res.json();
    },
    [method, body, API_URL] as const,
  ) as Promise<T>;
}

// The owner, signed in — in their one team (picked, should they ever be in more).
async function asOwner(page: Page) {
  await signIn(page, OWNER, PASSWORD);

  try {
    await expect(page.getByTestId("team-switcher")).toContainText(TEAM_NAME, { timeout: 5000 });
    return;
  } catch {
    // not there yet — pick it
  }

  await page.getByTestId("team-switcher").click();
  await page.getByTestId("team-search-mine").click();
  await page.getByTestId("team-search").fill(TEAM_NAME);
  await page.getByTestId(/^team-option-/).first().click();
  await expect(page.getByTestId("team-switcher")).toContainText(TEAM_NAME);
}

const row = (page: Page, key: ShopKey) => page.getByTestId(`shop-row-${SHOPS[key].code}`);

// A row's Ubah / Ganti CS Utama / Tutup are items of its ⋯ (#208): open the ⋯, wait for its menu.
async function openRowMenu(page: Page, key: ShopKey) {
  await page.getByTestId(`shop-actions-${SHOPS[key].code}`).click();
  await expect(page.getByTestId(`shop-row-menu-${SHOPS[key].code}`)).toBeVisible();
}

// The rows on screen are exactly these shops.
async function rowsAre(page: Page, keys: ShopKey[]) {
  for (const key of keys) await expect(row(page, key)).toBeVisible();
  await expect(page.locator('[data-testid^="shop-row-"]')).toHaveCount(keys.length);
}

// Each tab's count: Open, Closed, All.
async function countsAre(page: Page, open: number, closed: number, all: number) {
  await expect(page.getByTestId("shops-tab-count-open")).toHaveText(String(open));
  await expect(page.getByTestId("shops-tab-count-closed")).toHaveText(String(closed));
  await expect(page.getByTestId("shops-tab-count-all")).toHaveText(String(all));
}

async function tabIs(page: Page, tab: "open" | "closed" | "all") {
  for (const other of ["open", "closed", "all"] as const) {
    await expect(page.getByTestId(`shops-tab-${other}`)).toHaveAttribute("aria-selected", String(other === tab));
  }
}

async function pickShopee(page: Page) {
  await page.getByTestId("shops-marketplace-select").click();
  await page.getByRole("option", { name: "Shopee" }).click();
}

test.describe.configure({ mode: "serial" });

test("setup: a selling team of the owner's own, two CS members and five shops", async ({ page }) => {
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);

  // TeamCreate names an EXISTING person as the Owner — made teamless first, so this team is their only one.
  const owner = (
    await rpc<{ user: { id: string } }>(page, "user.v1.UserService/CreateUser", {
      teamId: 0,
      username: OWNER,
      password: PASSWORD,
      name: `Tabs Owner ${SUFFIX}`,
    })
  ).user.id;

  state.team = (
    await rpc<{ team: { id: string } }>(page, "team.v1.TeamService/TeamCreate", {
      name: TEAM_NAME,
      teamCode: TEAM_CODE,
      type: "TEAM_TYPE_SELLING",
      ownerUserId: owner,
    })
  ).team.id;

  for (const [username, name, key] of [
    [ANI, ANI_NAME, "ani"],
    [BUDI, BUDI_NAME, "budi"],
  ] as const) {
    state[key] = (
      await rpc<{ user: { id: string } }>(page, "user.v1.UserService/CreateUser", {
        teamId: state.team,
        username,
        password: PASSWORD,
        name,
        role: "ROLE_SELLING_CS",
      })
    ).user.id;
  }

  for (const key of Object.keys(SHOPS) as ShopKey[]) {
    const { name, code, marketplace } = SHOPS[key];
    state.shop[key] = (
      await rpc<{ shop: { id: string } }>(page, "selling.v1.ShopService/ShopCreate", {
        teamId: state.team,
        name,
        shopCode: code,
        marketplace,
      })
    ).shop.id;
  }

  // Ani first — the first grant is the primary CS (the-primary-cs-is-a-flag-on-a-grant); Budi granted after her.
  for (const userId of [state.ani, state.budi]) {
    await rpc(page, "selling.v1.ShopService/ShopUserAdd", { teamId: state.team, shopId: state.shop.kopiAni, userId });
  }

  for (const key of ["kopiShut", "tehShut"] as const) {
    const closed = await rpc<{ shop: { status: string } }>(page, "selling.v1.ShopService/ShopClose", {
      teamId: state.team,
      shopId: state.shop[key],
    });
    expect(closed.shop.status).toBe("SHOP_STATUS_CLOSED");
  }
});

test("Tabs: Open is the default, and each tab counts its shops under the search and the filters", async ({ page }) => {
  await asOwner(page);
  await page.goto("/shops");

  // Open, by default — the whole team: 3 open, 2 closed, All = both.
  await tabIs(page, "open");
  await countsAre(page, 3, 2, 5);
  await rowsAre(page, ["kopiAni", "kopiNone", "tehOpen"]);
  await expect(page.locator('[data-testid^="shops-status-"]')).toHaveCount(0);

  // The search: the three Kopi shops — 2 open, 1 closed.
  await page.getByTestId("shop-search").fill(TERM);
  await countsAre(page, 2, 1, 3);
  await rowsAre(page, ["kopiAni", "kopiNone"]);

  // …and the marketplace: the Shopee ones among them — 1 open, 1 closed.
  await pickShopee(page);
  await countsAre(page, 1, 1, 2);
  await rowsAre(page, ["kopiAni"]);

  // The primary CS (Ani holds one Kopi shop, an open one) and "No primary CS" narrow the counts too.
  await page.goto(`/shops?q=${TERM}&cs=${state.ani}`);
  await countsAre(page, 1, 0, 1);
  await rowsAre(page, ["kopiAni"]);
  await page.goto(`/shops?q=${TERM}&nocs=1`);
  await countsAre(page, 1, 1, 2);
  await rowsAre(page, ["kopiNone"]);
});

test("Tabs: a tab change keeps the filters, and Clear filters keeps the tab", async ({ page }) => {
  await asOwner(page);
  await page.goto(`/shops?q=${TERM}`);
  await countsAre(page, 2, 1, 3);
  await pickShopee(page);
  await countsAre(page, 1, 1, 2);
  await expect(page).toHaveURL(/[?&]market=/);

  // Closed — the search and the marketplace stay, on the screen and in the address; so do the counts.
  await page.getByTestId("shops-tab-closed").click();
  await tabIs(page, "closed");
  await expect(page).toHaveURL(/[?&]status=closed(&|$)/);
  await expect(page).toHaveURL(new RegExp(`[?&]q=${TERM}(&|$)`));
  await expect(page).toHaveURL(/[?&]market=/);
  await expect(page.getByTestId("shop-search")).toHaveValue(TERM);
  await rowsAre(page, ["kopiShut"]);
  await expect(page.getByTestId(`shop-closed-${SHOPS.kopiShut.code}`)).toBeVisible();
  await countsAre(page, 1, 1, 2);

  // All — still narrowed: the open Shopee Kopi shop and the closed one.
  await page.getByTestId("shops-tab-all").click();
  await tabIs(page, "all");
  await rowsAre(page, ["kopiAni", "kopiShut"]);

  // Clear filters, on Closed: the search and the marketplace go, the tab stays.
  await page.getByTestId("shops-tab-closed").click();
  await tabIs(page, "closed");
  await expect(page.getByTestId("shops-filter")).toHaveAttribute("data-filtering", "true");
  await page.getByTestId("shops-filter-clear").click();
  await tabIs(page, "closed");
  await expect(page).toHaveURL(/[?&]status=closed(&|$)/);
  await expect(page).not.toHaveURL(/[?&](q|market)=/);
  await expect(page.getByTestId("shop-search")).toHaveValue("");
  await countsAre(page, 3, 2, 5);
  await rowsAre(page, ["kopiShut", "tehShut"]);
  // The tab alone is no filter: nothing left to clear.
  await expect(page.getByTestId("shops-filter-clear")).toHaveCount(0);
  await expect(page.getByTestId("shops-filter")).not.toHaveAttribute("data-filtering", "true");
});

test("Tabs: ?status=closed opens on Closed, ?status=all on All, and Open leaves the address", async ({ page }) => {
  await asOwner(page);

  await page.goto("/shops?status=closed");
  await tabIs(page, "closed");
  await countsAre(page, 3, 2, 5);
  await rowsAre(page, ["kopiShut", "tehShut"]);
  await expect(page.getByTestId("shops-filter-clear")).toHaveCount(0);

  await page.goto("/shops?status=all");
  await tabIs(page, "all");
  await rowsAre(page, ["kopiAni", "kopiNone", "kopiShut", "tehOpen", "tehShut"]);

  await page.getByTestId("shops-tab-open").click();
  await tabIs(page, "open");
  await expect(page).not.toHaveURL(/[?&]status=/);
  await rowsAre(page, ["kopiAni", "kopiNone", "tehOpen"]);

  // On a phone the Filter button counts the filters: the search is one, the Closed tab is none.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/shops?status=closed&q=${TERM}`);
  await tabIs(page, "closed");
  await rowsAre(page, ["kopiShut"]);
  await expect(page.getByTestId("shops-filter-count")).toHaveText("1");
});

test("CS utama: the cell draws the primary CS as a person — avatar, name, @username; none keeps its words", async ({
  page,
}) => {
  await asOwner(page);
  await page.goto(`/shops?q=${TERM}`);
  await rowsAre(page, ["kopiAni", "kopiNone"]);

  const person = page.getByTestId(`shop-primary-${SHOPS.kopiAni.code}`);
  await expect(person).toContainText(ANI_NAME);
  await expect(person).toContainText(`@${ANI}`);
  await expect(person.locator(".chakra-avatar__root")).toHaveCount(1);

  const none = page.getByTestId(`shop-primary-${SHOPS.kopiNone.code}`);
  await expect(none.getByTestId(`shop-no-primary-${SHOPS.kopiNone.code}`)).toHaveText("No primary CS");
  await expect(none.locator(".chakra-avatar__root")).toHaveCount(0);
  await expect(none).not.toContainText("@");
});

test("Close Shop: on a shop with no primary CS the dialog's none reads like every none", async ({ page }) => {
  await asOwner(page);
  await page.goto(`/shops?q=${TERM}`);
  await rowsAre(page, ["kopiAni", "kopiNone"]);

  // Close is an item of the row's ⋯ since #208 (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click).
  await openRowMenu(page, "kopiNone");
  await page.getByTestId(`close-${SHOPS.kopiNone.code}`).click();
  await expect(page.getByTestId("close-shop-explained")).toBeVisible();
  await expect(page.getByTestId("close-shop-no-primary")).toHaveText(NONE_SENTENCE);
  await page.getByTestId("confirm-dismiss").click();
  await expect(page.getByTestId("close-shop-explained")).toBeHidden();
  await expect(row(page, "kopiNone")).toBeVisible();

  // A shop with a primary CS has no such line.
  await openRowMenu(page, "kopiAni");
  await page.getByTestId(`close-${SHOPS.kopiAni.code}`).click();
  await expect(page.getByTestId("close-shop-explained")).toBeVisible();
  await expect(page.getByTestId("close-shop-no-primary")).toHaveCount(0);
  await page.getByTestId("confirm-dismiss").click();
  await expect(page.getByTestId("close-shop-explained")).toBeHidden();
});

test("Make Primary on the shop page: the confirm stays busy until the shop is read again, then closes on the moved Primary badge", async ({
  page,
}) => {
  await asOwner(page);
  await page.goto(`/shops/${state.shop.kopiAni}`);
  await expect(page.getByTestId("shop-users-section")).toBeVisible();
  await expect(page.getByTestId(`shop-user-primary-${ANI}`)).toHaveText("Primary");
  await expect(page.getByTestId(`shop-user-primary-${BUDI}`)).toHaveCount(0);

  // The shop's re-read after the save is held, so the moment between the write's answer and the read's is seen.
  let held = 0;
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/warehouse.selling.v1.ShopService/ShopDetail", async (route) => {
    if (route.request().method() === "POST") {
      held += 1;
      await gate;
    }
    await route.continue();
  });

  await page.getByTestId(`make-primary-${BUDI}`).click();
  const confirm = page.getByTestId("confirm-action");
  await expect(confirm).toHaveText("Make Primary");
  await confirm.click();

  // The write answered and the shop is being read again: the confirm is still open, its button busy, the badge unmoved.
  await expect.poll(() => held).toBeGreaterThan(0);
  await expect(confirm).toBeVisible();
  await expect(confirm).toBeDisabled();
  await expect(page.getByTestId(`shop-user-primary-${ANI}`)).toBeVisible();

  // The read answers: the confirm closes on the moved badge.
  release();
  await expect(confirm).toBeHidden();
  await expect(page.getByTestId(`shop-user-primary-${BUDI}`)).toHaveText("Primary");
  await expect(page.getByTestId(`shop-user-primary-${ANI}`)).toHaveCount(0);
  await page.unroute("**/warehouse.selling.v1.ShopService/ShopDetail");

  // The list draws the new primary as a person, and its Change Primary CS dialog badges him with the same word.
  await page.goto(`/shops?q=${TERM}`);
  const cell = page.getByTestId(`shop-primary-${SHOPS.kopiAni.code}`);
  await expect(cell).toContainText(BUDI_NAME);
  await expect(cell).toContainText(`@${BUDI}`);

  await page.getByTestId(`shop-actions-${SHOPS.kopiAni.code}`).click();
  await expect(page.getByTestId(`shop-row-menu-${SHOPS.kopiAni.code}`)).toBeVisible();
  await page.getByTestId(`shop-primary-change-${SHOPS.kopiAni.code}`).click();
  const dialog = page.getByTestId("primary-cs-dialog");
  await expect(dialog.getByTestId(`primary-cs-option-${BUDI}`)).toContainText("Primary");
  await expect(dialog.getByTestId(`primary-cs-option-${ANI}`)).toBeVisible();
  await expect(dialog.getByTestId(`primary-cs-option-${ANI}`)).not.toContainText("Primary");
  await expect(dialog).not.toContainText("Current");
});
