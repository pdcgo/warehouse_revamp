import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";

// A CATEGORY THAT STILL HOLDS PRODUCTS IS NOT DELETED (backlog #317) — a-category-holding-products-is-not-deleted
// (owner A, 2026-12-08, docs/technical/frontend/categories_decision.md): on Kategori (/categories, Root and the
// Administrator), a row's ⋯ › Hapus is OFF while live products are filed on the category, with "This category still
// holds N products" under it (delete-blocked-<id>, data-reason="products"); sub-categories win the hint when a node has
// both (data-reason="children", the-category-page-is-a-tree). ⚠ my spec, built: the server refuses too —
// CategoryDelete answers FailedPrecondition while a live product is filed (category_service asks product_service), so a
// product filed since the page read meets the refusal as a toast, and the page re-reads after a REFUSED delete
// (useDeleteCategory onSettled), so Hapus is then off with the reason. Archived products do not hold it.
//
// No acceptance row covers a category delete yet, so every check is a `regression:` step — the marker reads none.
// The stories (Pages/Categories/Categories/Actions) pin the drawing on stubs; this spec pins the real path: the page's
// own ProductCategoryCounts read, product_service's answer to category_service, and the refusal on the wire.
//
// The ground (root, once): a selling team of its own and four TOP-LEVEL categories (top-level rows show with the tree
// shut, the-category-tree-arrives-shut) —
//
//   LIVE   one live product                                     → Hapus off, "still holds 1 product"; the server refuses
//   ARCH   one ARCHIVED product only                            → Hapus on; it deletes
//   BOTH   one sub-category AND one live product filed on it    → Hapus off, the sub-categories' hint
//   LATE   nothing when the page reads — a product filed after  → Hapus on, the confirm meets the refusal, then off
//
// ⚠ The suite shares ONE database: other specs file products on categories of their own, so only THIS test's rows are
// read, by id.

const SUFFIX = Date.now().toString().slice(-6);

const COUNTS = "/warehouse.product.v1.ProductService/ProductCategoryCounts";
const DELETE = "/warehouse.category.v1.CategoryService/CategoryDelete";

const name = (part: string) => `E2E CatDel ${part} ${SUFFIX}`;

const ground = {
  team: "",
  live: "",
  arch: "",
  both: "",
  bothChild: "",
  late: "",
};

// The real contract under the signed-in token — a refusal comes back as its status and body, never thrown.
async function call(page: Page, method: string, body: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  return page.evaluate(
    async ([m, b, apiUrl]) => {
      const token =
        window.sessionStorage.getItem("warehouse_revamp.token") ??
        window.localStorage.getItem("warehouse_revamp.token");

      const res = await fetch(`${apiUrl}/warehouse.${m as string}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(b),
      });

      return { status: res.status, body: (await res.json().catch(() => ({}))) as Record<string, unknown> };
    },
    [method, body, API_URL] as const,
  );
}

// The same, for a seed: anything but 200 fails here, by name.
async function api<T = Record<string, unknown>>(page: Page, method: string, body: unknown): Promise<T> {
  const res = await call(page, method, body);
  if (res.status !== 200) throw new Error(`${method}: ${res.status} ${JSON.stringify(res.body)}`);

  return res.body as T;
}

const category = async (page: Page, part: string, parentId = "0") =>
  String(
    (
      await api<{ category: { id: string } }>(page, "category.v1.CategoryService/CategoryCreate", {
        name: name(part),
        parentId,
      })
    ).category.id,
  );

const product = async (page: Page, part: string, categoryId: string) =>
  String(
    (
      await api<{ product: { id: string } }>(page, "product.v1.ProductService/ProductCreate", {
        teamId: ground.team,
        productCodePart: `${part}${SUFFIX}`,
        name: `E2E CatDel ${part}`,
        categoryId,
      })
    ).product.id,
  );

// Opens /categories and waits for the page's own ProductCategoryCounts read — the figure Hapus is judged by.
async function openCategories(page: Page) {
  const answered = page.waitForResponse((r) => r.url().endsWith(COUNTS));
  await page.goto("/categories");
  expect((await answered).status(), "ProductCategoryCounts answered").toBe(200);
  await expect(page.getByTestId("categories-tree")).toBeVisible();
}

// Opens a row's ⋯ and hands back its Hapus item (the menu portals). Retried: a menu click can be swallowed under load.
async function openActions(page: Page, id: string): Promise<Locator> {
  const item = page.getByTestId(`delete-cat-${id}`);
  await expect(async () => {
    if (!(await item.isVisible())) await page.getByTestId(`category-actions-${id}`).click({ timeout: 2_000 });
    await expect(item).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });

  return item;
}

async function closeActions(page: Page, id: string) {
  await page.keyboard.press("Escape");
  await expect(page.getByTestId(`delete-cat-${id}`)).toBeHidden();
}

// Hapus on an enabled item, to the confirm — `landed` (the alertdialog) checked first each round, so a slow dialog's
// retry never clicks the ⋯ behind the modal.
async function pickDelete(page: Page, id: string): Promise<Locator> {
  const confirm = page.getByRole("alertdialog", { name: "Delete Category" });
  const item = page.getByTestId(`delete-cat-${id}`);
  await expect(async () => {
    if (await confirm.isVisible()) return;
    if (!(await item.isVisible())) await page.getByTestId(`category-actions-${id}`).click({ timeout: 2_000 });
    await item.click({ timeout: 2_000 });
    await expect(confirm).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });

  return confirm;
}

// Hapus OFF: the menu never selects it — aria-disabled, and the reason under it.
async function expectHapusOff(item: Locator, id: string, reason: "products" | "children", hint: string) {
  await expect(item).toHaveAttribute("aria-disabled", "true");
  await expect(item).toHaveAttribute("data-disabled");
  const blocked = item.page().getByTestId(`delete-blocked-${id}`);
  await expect(blocked).toHaveText(hint);
  await expect(blocked).toHaveAttribute("data-reason", reason);
}

test.describe.configure({ mode: "serial", timeout: 120_000 });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);

  ground.team = String(
    (
      await api<{ team: { id: string } }>(page, "team.v1.TeamService/TeamCreate", {
        name: `E2E CatDel Seller ${SUFFIX}`,
        teamCode: `KDL${SUFFIX}`,
        type: "TEAM_TYPE_SELLING",
        ownerUserId: ROOT_USER_ID,
      })
    ).team.id,
  );

  ground.live = await category(page, "Hidup");
  ground.arch = await category(page, "Arsip");
  ground.both = await category(page, "Induk");
  ground.bothChild = await category(page, "Anak", ground.both);
  ground.late = await category(page, "Nanti");

  await product(page, "CDL", ground.live);
  const archived = await product(page, "CDA", ground.arch);
  await api(page, "product.v1.ProductService/ProductArchive", { teamId: ground.team, productId: archived });
  await product(page, "CDB", ground.both);

  await page.close();
});

test("root: a category holding a live product keeps Hapus off with its count, and the server refuses it too", async ({
  page,
}) => {
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
  await openCategories(page);

  await test.step("regression: LIVE (one live product) — Hapus off, \"This category still holds 1 product\" (data-reason products)", async () => {
    const item = await openActions(page, ground.live);
    await expectHapusOff(item, ground.live, "products", "This category still holds 1 product");
    await closeActions(page, ground.live);
  });

  await test.step("regression: BOTH (a sub-category and a live product) — the sub-categories win the hint", async () => {
    const item = await openActions(page, ground.both);
    await expectHapusOff(item, ground.both, "children", "Delete its sub-categories first");
    await closeActions(page, ground.both);
  });

  await test.step("regression: CategoryDelete on LIVE answers failed_precondition — still holds products (1); it stays", async () => {
    const refused = await call(page, "category.v1.CategoryService/CategoryDelete", { categoryId: ground.live });
    expect(refused.status, JSON.stringify(refused.body)).toBe(400);
    expect(refused.body.code).toBe("failed_precondition");
    expect(String(refused.body.message)).toContain("cannot delete a category that still holds products (1)");
    // The refusal's case (#526): CategoryServiceError.hasProducts, naming the category and its one live product.
    const typed = ((refused.body.details ?? []) as { type?: string; debug?: unknown }[]).filter(
      (d) => d.type === "warehouse.category.v1.CategoryServiceError",
    );
    expect(typed, JSON.stringify(refused.body)).toHaveLength(1);
    expect(typed[0].debug).toEqual({ hasProducts: { categoryId: ground.live, products: 1 } });

    await openCategories(page);
    await expect(page.getByTestId(`category-row-${ground.live}`)).toBeVisible();
  });

  await test.step("regression: ARCH (its only product archived) — Hapus on, no hint, and it deletes", async () => {
    const item = await openActions(page, ground.arch);
    await expect(item).not.toHaveAttribute("aria-disabled", "true");
    await expect(page.getByTestId(`delete-blocked-${ground.arch}`)).toHaveCount(0);

    const confirm = await pickDelete(page, ground.arch);
    const answered = page.waitForResponse((r) => r.url().endsWith(DELETE));
    await confirm.getByTestId("confirm-action").click();
    expect((await answered).status(), "CategoryDelete on ARCH").toBe(200);

    await expect(page.getByTestId(`category-row-${ground.arch}`)).toHaveCount(0, { timeout: 15_000 });
    await expect.soft(page.getByText(`Category "${name("Arsip")}" deleted`)).toBeVisible({ timeout: 10_000 });
  });
});

test("root: a product filed since the page read meets the refusal as a toast, then Hapus is off with the count", async ({
  page,
}) => {
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
  await openCategories(page);

  await test.step("regression: LATE holds nothing when the page reads — Hapus on, no hint", async () => {
    const item = await openActions(page, ground.late);
    await expect(item).not.toHaveAttribute("aria-disabled", "true");
    await expect(page.getByTestId(`delete-blocked-${ground.late}`)).toHaveCount(0);
    await closeActions(page, ground.late);
  });

  // Elsewhere, after the page's read: a product filed on LATE.
  await product(page, "CDN", ground.late);

  await test.step("regression: Hapus → confirm meets the server's refusal — Delete failed, said in the person's words, the category stays", async () => {
    const confirm = await pickDelete(page, ground.late);
    const answered = page.waitForResponse((r) => r.url().endsWith(DELETE));
    await confirm.getByTestId("confirm-action").click();
    const res = await answered;
    expect(res.status(), "CategoryDelete on LATE is refused").toBe(400);
    const body = (await res.json()) as { message?: string; details?: { type?: string; debug?: unknown }[] };
    expect(String(body.message)).toContain("still holds products (1)");
    expect(
      (body.details ?? []).filter((d) => d.type === "warehouse.category.v1.CategoryServiceError").map((d) => d.debug),
      "the typed case the toast is said from",
    ).toEqual([{ hasProducts: { categoryId: ground.late, products: 1 } }]);

    // The error toast — its title, and the CASE said from serviceError.category.hasProducts (en, one product), never the
    // server's English (each-service-declares-its-refusals-as-one-error-oneof, #526). Soft: a toast can be missed under load.
    await expect.soft(page.getByText("Delete failed")).toBeVisible({ timeout: 10_000 });
    await expect
      .soft(page.getByText("This category still holds 1 product — file it under another category first.", { exact: true }))
      .toBeVisible({ timeout: 10_000 });
    await expect.soft(page.getByText(/cannot delete a category that still holds products/), "the server's English is for the logs").toHaveCount(0);
    await expect(page.getByTestId(`category-row-${ground.late}`)).toBeVisible();
  });

  await test.step("regression: the page re-read after the refusal — LATE's Hapus is off, \"This category still holds 1 product\"", async () => {
    await expect(async () => {
      const item = await openActions(page, ground.late);
      await expect(item).toHaveAttribute("aria-disabled", "true", { timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await expectHapusOff(page.getByTestId(`delete-cat-${ground.late}`), ground.late, "products", "This category still holds 1 product");
    await closeActions(page, ground.late);
  });
});
