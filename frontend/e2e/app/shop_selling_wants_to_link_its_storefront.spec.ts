import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { SUFFIX, api, login } from "../shared/restock_helpers";

// A SHOP HAS AN OPTIONAL URL (#206, docs/business/shop/context_decision.md#a-shop-has-an-optional-url): the form's
// *URL Toko* after Marketplace, refused under the field unless it is a full http(s) link; on /shops a ↗ beside the name,
// only when set, opening the store in a new tab and never the shop's page; on the shop's page Detail Toko's *URL Toko*
// line — the link without https://, a new tab, and a copy button; none reads —. An edit that empties it clears it.
//
// The ground: a selling team of its own, owned by a person of its own (made teamless, then named the team's Owner) — the
// owner makes the shop through the form.

const PASSWORD = "e2epassword1";
const TEAM_NAME = `E2E Shop Link ${SUFFIX}`;
const TEAM_CODE = `SUL${SUFFIX}`;
const OWNER = `e2esurlown${SUFFIX}`;
const SHOP_NAME = `E2E Linked Shop ${SUFFIX}`;
const CODE = `UL${SUFFIX}`;
const BAD_CODE = `UB${SUFFIX}`;
const LINK = `https://shopee.co.id/e2e-link-${SUFFIX}`;
const LINK_TEXT = `shopee.co.id/e2e-link-${SUFFIX}`;

test.describe.configure({ mode: "serial" });

// The owner, signed in — in their one team (picked, should they ever be in more).
async function asOwner(page: Page) {
  await login(page, OWNER, PASSWORD);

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

// The New Shop form, its required fields filled; the link left to the caller.
async function newShopForm(page: Page, name: string, code: string) {
  await page.getByTestId("open-create-shop").click();
  await page.getByTestId("shop-name").fill(name);
  await page.getByTestId("shop-code").fill(code);
  await page.getByTestId("marketplace-select").click();
  await page.getByRole("option", { name: "Shopee" }).click();
}

test("setup: a selling team of the owner's own", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  const owner = (await api(page, "user.v1.UserService/CreateUser", { teamId: 0, username: OWNER, password: PASSWORD, name: `Link Owner ${SUFFIX}` })).user.id;
  await api(page, "team.v1.TeamService/TeamCreate", { name: TEAM_NAME, teamCode: TEAM_CODE, type: "TEAM_TYPE_SELLING", ownerUserId: owner });
});

test("Create with a URL: the ↗ beside the name opens the store in a new tab, never the shop's page", async ({ page }) => {
  await asOwner(page);
  await page.goto("/shops");
  await newShopForm(page, SHOP_NAME, CODE);
  await page.getByTestId("shop-form-url").fill(LINK);
  await page.getByTestId("submit-shop").click();
  await expect(page.getByTestId(`shop-row-${CODE}`)).toBeVisible();

  const arrow = page.getByTestId(`shop-row-${CODE}`).getByTestId(`shop-url-${CODE}`);
  await expect(arrow).toHaveAttribute("href", LINK);
  await expect(arrow).toHaveAttribute("target", "_blank");
  // The name still reads the name alone.
  await expect(page.getByTestId(`open-shop-${CODE}`)).toHaveText(SHOP_NAME);

  // Clicked — the store's tab held back (its default prevented before the app sees the click, so nothing is followed):
  // the app's own handling still runs, and the row does not open the shop.
  await page.evaluate((testId) => {
    window.addEventListener(
      "click",
      (e) => {
        if ((e.target as Element | null)?.closest(`[data-testid="${testId}"]`)) e.preventDefault();
      },
      true,
    );
  }, `shop-url-${CODE}`);
  await arrow.click();
  await expect(page).toHaveURL(/\/shops(\?|$)/);
  await expect(page.getByTestId("shop-detail-page")).toHaveCount(0);
  await expect(page.getByTestId(`shop-row-${CODE}`)).toBeVisible();
});

test("The shop's page: Detail Toko's URL Toko is the link without https://, opening a new tab, with its copy button", async ({
  page,
}) => {
  await asOwner(page);
  await page.goto("/shops");
  await page.getByTestId(`open-shop-${CODE}`).click();
  await expect(page.getByTestId("shop-detail-page")).toBeVisible();

  const line = page.getByTestId("shop-detail-url");
  const link = line.getByTestId("shop-detail-url-link");
  await expect(link).toHaveText(LINK_TEXT);
  await expect(link).toHaveAttribute("href", LINK);
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(line.getByTestId("shop-detail-url-copy")).toBeVisible();
});

test("Edit and clear the URL: the ↗ is gone and URL Toko reads none", async ({ page }) => {
  await asOwner(page);
  await page.goto("/shops");
  const row = page.getByTestId(`shop-row-${CODE}`);
  await expect(row).toBeVisible();

  // #208: a right-click on the row opens nothing of ours; the ⋯ opens the row's menu — and never the shop.
  await row.click({ button: "right" });
  await expect(page.getByTestId(`shop-row-menu-${CODE}`)).toHaveCount(0);
  await page.getByTestId(`shop-actions-${CODE}`).click();
  await expect(page.getByTestId(`shop-row-menu-${CODE}`)).toBeVisible();
  await expect(page).toHaveURL(/\/shops(\?|$)/);
  await page.getByTestId(`edit-${CODE}`).click();

  await expect(page.getByTestId("shop-form-url")).toHaveValue(LINK);
  await page.getByTestId("shop-form-url").fill("");
  await page.getByTestId("submit-shop").click();
  await expect(page.getByTestId("shop-form-url")).toHaveCount(0);

  await expect(row).toBeVisible();
  await expect(page.getByTestId(`shop-url-${CODE}`)).toHaveCount(0);

  await page.getByTestId(`open-shop-${CODE}`).click();
  await expect(page.getByTestId("shop-detail-url")).toContainText("—");
  await expect(page.getByTestId("shop-detail-url-link")).toHaveCount(0);
  await expect(page.getByTestId("shop-detail-url-copy")).toHaveCount(0);
});

test("A bad link is refused under the field before sending", async ({ page }) => {
  await asOwner(page);
  await page.goto("/shops");
  await expect(page.getByTestId(`shop-row-${CODE}`)).toBeVisible();

  let sent = 0;
  page.on("request", (req) => {
    if (req.method() === "POST" && req.url().includes("ShopService/ShopCreate")) sent += 1;
  });

  await newShopForm(page, `E2E Bad Link ${SUFFIX}`, BAD_CODE);
  for (const bad of ["shopee.co.id/x", "ftp://x"]) {
    await page.getByTestId("shop-form-url").fill(bad);
    await expect(page.getByTestId("shop-form-url-error")).toHaveCount(0);
    await page.getByTestId("submit-shop").click();
    await expect(page.getByTestId("shop-form-url-error")).toHaveText("Enter the full link, starting with http:// or https://");
  }

  // The form stays open, nothing was sent, and no shop was made.
  await expect(page.getByTestId("submit-shop")).toBeVisible();
  expect(sent).toBe(0);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId(`shop-row-${BAD_CODE}`)).toHaveCount(0);
});
