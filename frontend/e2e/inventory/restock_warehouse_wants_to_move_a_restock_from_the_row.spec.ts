import { expect, test } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, login, api } from "../shared/restock_helpers";

// warehouse:owner moves a restock from its Restok Masuk row (backlog #208,
// docs/technical/frontend/context_decision.md#a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click — its
// ✅ Built 2026-12-01 table): a desktop row carries at most ONE step button, every act sits in the ⋯ at its right end.
//
//   on the way → [Set Arrived]   the ⋯: Edit Tags · Catatan · Set Arrived · Accept
//   Tiba       → [Accept]        the ⋯: Edit Tags · Catatan · Accept · Print
//
// Edit Tags leads the ⋯ since #234 (context_decision.md#ubah-tag-is-in-every-tagged-lists-row-menu: first, before the
// door's moves, for every role but a monitor) — never the row's button; restock_wants_to_tag's #234 describe tests it.
// Catatan follows it in every status (restock_decision.md#the-warehouse-list-opens-the-notes-too).
// The step moves the restock on the list — the restock never opens; a right-click opens no menu of ours. One role, the
// owner: every warehouse role's Set Arrived is restock_warehouse_wants_to_receive's.
test.describe("warehouse:owner moves a restock from its Restok Masuk row", () => {
  test.describe.configure({ timeout: 90_000 });

  const PASSWORD = "e2e-acceptance-pass-1";
  const OWNER = `e2ermrown${SUFFIX}`;
  const ground = { warehouse: "", restock: "" };

  test.beforeAll(async ({ browser }) => {
    const page = await browser.newPage();
    await login(page, ROOT_USERNAME, ROOT_PASSWORD);

    const team = async (name: string, teamCode: string, type: string) =>
      String((await api(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
    const seller = await team(`E2E Rmr Seller ${SUFFIX}`, `RMK${SUFFIX}`, "TEAM_TYPE_SELLING");
    ground.warehouse = await team(`E2E Rmr Warehouse ${SUFFIX}`, `RMW${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
    await api(page, "user.v1.UserService/CreateUser", {
      teamId: ground.warehouse,
      username: OWNER,
      password: PASSWORD,
      name: `Rmr Owner ${SUFFIX}`,
      role: "ROLE_WAREHOUSE_OWNER",
    });

    const account = await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
      teamId: seller,
      type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
      provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
      name: `E2E Rmr BCA ${SUFFIX}`,
      holderName: "E2E",
      accountNumber: `93${SUFFIX}17`,
      openingBalance: 10_000_000,
      openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
    });

    const category = await api(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E Rmr Cat ${SUFFIX}` });
    const sku = `RMRP${SUFFIX}`;
    const product = await api(page, "product.v1.ProductService/ProductCreate", {
      teamId: seller,
      productCodePart: sku,
      name: `E2E ${sku}`,
      categoryId: category.category.id,
    });

    // GIVEN — a restock on its way to the warehouse.
    const created = await api(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: seller,
      warehouseId: ground.warehouse,
      financeAccountId: account.account.id,
      items: [{ productId: product.product.id, productCode: sku, name: `E2E ${sku}`, count: 2, total: 20_000 }],
    });
    ground.restock = String(created.request.id);
    await page.close();
  });

  test("the row's one step moves the restock: Set Arrived on the way (Accept in the ⋯), then Accept at Tiba — the restock never opens, a right-click opens nothing of ours", async ({
    page,
  }) => {
    const id = ground.restock;
    await login(page, OWNER, PASSWORD);
    await page.evaluate((team) => window.sessionStorage.setItem("warehouse_revamp.team", team), ground.warehouse);
    await page.goto("/inventories/restock?status=all");
    await expect(page.getByTestId("restock-inbound-page")).toBeVisible();
    const row = page.getByTestId(`restock-row-${id}`);
    await expect(row.getByTestId("restock-status-1")).toBeVisible();

    await test.step("regression: on the way, the row's one button is Set Arrived — Accept is not on the row", async () => {
      await expect(row.getByTestId(`restock-action-sign-${id}`)).toHaveText("Set Arrived");
      await expect(page.getByTestId(`restock-action-accept-${id}`)).toHaveCount(0);
    });

    await test.step("regression: a right-click on the row opens no menu of ours, nor the restock", async () => {
      await row.click({ button: "right" });
      await expect(page.getByTestId(`restock-row-menu-${id}`)).toHaveCount(0);
      await expect(page.getByRole("menu")).toHaveCount(0);
      await expect(page).toHaveURL(/\/inventories\/restock(\?|$)/);
    });

    await test.step("regression: Accept on an on-the-way row is in its ⋯, after Set Arrived's own item", async () => {
      await page.getByTestId(`restock-actions-${id}`).click();
      const menu = page.getByTestId(`restock-row-menu-${id}`);
      await expect(menu).toBeVisible();
      await expect(menu.getByTestId(`restock-row-menu-${id}-title`)).toHaveText(`Restock #${id}`);
      // Edit Tags first (#234), Catatan after it (the-warehouse-list-opens-the-notes-too), then the door's moves: Set
      // Arrived's own item, then Accept.
      const items = menu.locator('[data-testid^="restock-action-"]');
      await expect(items).toHaveCount(4);
      await expect(items.nth(0)).toHaveAttribute("data-testid", `restock-action-tags-${id}`);
      await expect(items.nth(1)).toHaveAttribute("data-testid", `restock-action-notes-${id}`);
      await expect(items.nth(2)).toHaveAttribute("data-testid", `restock-action-sign-${id}-menu`);
      await expect(items.nth(3)).toHaveAttribute("data-testid", `restock-action-accept-${id}`);
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();
    });

    await test.step("regression: Set Arrived moves it to Tiba on the list — the restock never opens", async () => {
      await row.getByTestId(`restock-action-sign-${id}`).click();
      await expect(page.getByRole("alertdialog", { name: `Set Arrived — Restock #${id}`, exact: true })).toBeVisible();
      await page.getByTestId("confirm-action").click();
      await expect(row.getByTestId("restock-status-4")).toBeVisible();
      await expect(page).toHaveURL(/\/inventories\/restock(\?|$)/);
      await expect(page.getByTestId("restock-detail-page")).toHaveCount(0);
    });

    await test.step("regression: at Tiba the row's one button is Accept — Set Arrived gone — and it opens the count", async () => {
      await expect(row.getByTestId(`restock-action-accept-${id}`)).toHaveText("Accept");
      await expect(page.getByTestId(`restock-action-sign-${id}`)).toHaveCount(0);
      await row.getByTestId(`restock-action-accept-${id}`).click();
      await expect(page).toHaveURL(new RegExp(`/inventories/restock/${id}/accept$`));
    });
  });
});
