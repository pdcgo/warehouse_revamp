import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { SUFFIX, api, login } from "../shared/restock_helpers";

// THE SHOP'S PAGE HAS THE ORDER PAGE'S SECTION NAV (#214,
// docs/technical/frontend/shops_decision.md#the-shop-page-has-the-order-pages-section-nav): beside the two panels, Detail
// Toko · Akun Penarikan · Akses · Aktivitas — a click brings its card into view; the *Aktivitas Toko* card's Buka buttons
// open Pesanan, Entri Toko and Impor Laporan narrowed to the shop (`?shop=<id>`), a row only where the person's menu
// offers that page — a CS has no Entri Toko.
//
// The ground: a selling team of its own (its owner made teamless, then named the Owner), a CS of the team, one shop.

const PASSWORD = "e2epassword1";
const TEAM_NAME = `E2E Shop Activity ${SUFFIX}`;
const TEAM_CODE = `SAV${SUFFIX}`;
const OWNER = `e2esactown${SUFFIX}`;
const CS = `e2esactcs${SUFFIX}`;
const CODE = `AV${SUFFIX}`;

const ground = { shop: "" };

test.describe.configure({ mode: "serial" });

// A person of the team, signed in — in this team (picked, should they ever be in more).
async function as(page: Page, username: string) {
  await login(page, username, PASSWORD);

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

async function openShop(page: Page) {
  await page.goto(`/shops/${ground.shop}`);
  await expect(page.getByTestId("shop-detail-page")).toBeVisible();
  await expect(page.getByTestId("shop-activity-card")).toBeVisible();
}

test("setup: a selling team of the owner's own, a CS, one shop", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  const owner = (await api(page, "user.v1.UserService/CreateUser", { teamId: 0, username: OWNER, password: PASSWORD, name: `Activity Owner ${SUFFIX}` })).user.id;
  const team = (await api(page, "team.v1.TeamService/TeamCreate", { name: TEAM_NAME, teamCode: TEAM_CODE, type: "TEAM_TYPE_SELLING", ownerUserId: owner })).team.id;
  const cs = (await api(page, "user.v1.UserService/CreateUser", { teamId: team, username: CS, password: PASSWORD, name: `Activity CS ${SUFFIX}`, role: "ROLE_SELLING_CS" })).user.id;
  ground.shop = (await api(page, "selling.v1.ShopService/ShopCreate", { teamId: team, name: `E2E Activity Shop ${SUFFIX}`, shopCode: CODE, marketplace: "MARKETPLACE_SHOPEE" })).shop.id;
  // The CS works this shop — granted on it, as a shop's CS is.
  await api(page, "selling.v1.ShopService/ShopUserAdd", { teamId: team, shopId: ground.shop, userId: cs });
});

test("The section nav: Detail Toko · Akun Penarikan · Akses · Aktivitas, and Aktivitas brings its card into view", async ({
  page,
}) => {
  // A short screen, so Aktivitas Toko starts below the fold.
  await page.setViewportSize({ width: 1280, height: 500 });
  await as(page, OWNER);
  await openShop(page);

  const nav = page.getByTestId("section-nav");
  await expect(nav).toBeVisible();
  const items = await nav.locator("[data-section]").evaluateAll((els) => els.map((el) => el.getAttribute("data-testid")));
  expect(items).toEqual(["section-nav-details", "section-nav-withdrawal", "section-nav-access", "section-nav-activity"]);

  const card = page.locator("#shop-section-activity");
  await expect(card).toHaveAttribute("data-testid", "shop-activity-card");
  await expect(card).not.toBeInViewport();
  await page.getByTestId("section-nav-activity").click();
  await expect(card).toBeInViewport();
  await expect(page.getByTestId("section-nav-activity")).toHaveAttribute("aria-current", "location");
});

test("Aktivitas Toko: Pesanan, Entri Toko and Impor Laporan open their page narrowed to the shop", async ({ page }) => {
  await as(page, OWNER);

  for (const [key, path] of [
    ["orders", "/outbound/orders"],
    ["entries", "/settlement/shop-entries"],
    ["imports", "/settlement/imports"],
  ] as const) {
    await openShop(page);
    await page.getByTestId(`shop-activity-${key}`).click();
    await expect
      .poll(() => {
        const url = new URL(page.url());
        return `${url.pathname}?shop=${url.searchParams.get("shop")}`;
      }, { message: `${key} opens ${path}?shop=<id>` })
      .toBe(`${path}?shop=${ground.shop}`);
  }
});

test("A CS's Aktivitas Toko: Pesanan and Impor Laporan, no Entri Toko", async ({ page }) => {
  await as(page, CS);
  await openShop(page);

  await expect(page.getByTestId("shop-activity-row-orders")).toBeVisible();
  await expect(page.getByTestId("shop-activity-row-imports")).toBeVisible();
  await expect(page.getByTestId("shop-activity-row-entries")).toHaveCount(0);
  await expect(page.getByTestId("section-nav-activity")).toBeVisible();
});
