import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";
import { asRoot, call, root } from "../shared/metric_ground";

// A SUB-CATEGORY CANNOT LAND UNDER A DELETED PARENT (backlog #319) — the-category-page-is-a-tree (a category with
// sub-categories cannot be deleted) and a-category-holding-products-is-not-deleted, ⚠ my spec, the #318 pattern
// (docs/technical/frontend/categories_decision.md; finding 2 of audits/services/category_service/concurrency/
// CategoryDelete.md): CategoryCreate, and CategoryUpdate when it sends a parent (a move), hold the parent row while they
// write, and CategoryDelete takes that row FOR UPDATE before it counts its sub-categories — so a parent DELETED (before
// the call, or by a delete it waited for) is refused with FailedPrecondition *the parent category was deleted — pick
// another*; an id that never was a category stays InvalidArgument *parent category not found*. On Kategori
// (/categories, root's) the dialogs say the refusal (create-category-error / move-category-error), and the
// page re-reads the tree on a REFUSED save, so the deleted parent leaves the tree and the pickers.
//
// Since #526 (each-service-declares-its-refusals-as-one-error-oneof) every refusal also carries ONE CategoryServiceError
// detail — its case and facts are checked on the wire — and the dialogs say the CASE in the person's language
// (serviceError.category.parentDeleted, *The parent category was deleted — pick another.*), no longer the server's English
// sentence, which stays the error's message for the logs.
//
// No acceptance row covers category create / move (docs/acceptances/product has no category givens), so every check is a
// `regression:` step. The race itself (a create / move and a delete at the same second) is the Go raceaudit set in
// category_v1/parent_hold_race_test.go; this spec pins what root meets: a page read BEFORE the parent was deleted.
//
// The ground (root, from the test runner, once) — TOP-LEVEL categories, each this file's token "CatUnder" + SUFFIX:
//
//   INDUK    the row's ＋ Sub-kategori opened, then INDUK deleted     → Create refused, INDUK leaves the tree
//   TUJUAN   picked as PINDAH's new parent, then deleted              → Move refused, PINDAH stays top-level
//   PINDAH   the category moved on screen
//   HAPUS    deleted up front                                         → the wire: create / move under it refused
//   HIDUP    live — a create under it saves, and then holds its delete
//   GESER    the category moved over the wire
//
// ⚠ The suite shares ONE database: only this file's rows are read, by id or by their SUFFIXed names.

const SUFFIX = Date.now().toString().slice(-6);

const COUNTS = "/warehouse.product.v1.ProductService/ProductCategoryCounts";
const CREATE = "/warehouse.category.v1.CategoryService/CategoryCreate";
const UPDATE = "/warehouse.category.v1.CategoryService/CategoryUpdate";

const PARENT_DELETED = "the parent category was deleted — pick another";
// What the dialog says for that case (en, the e2e browser's language) — capitalised and ended, so it cannot be the
// server's sentence above.
const PARENT_DELETED_SAID = "The parent category was deleted — pick another.";
const DETAIL_TYPE = "warehouse.category.v1.CategoryServiceError";

const name = (part: string) => `E2E CatUnder ${part} ${SUFFIX}`;

const ground = {
  induk: "",
  tujuan: "",
  pindah: "",
  hapus: "",
  hidup: "",
  geser: "",
};

type Cat = { id: string; name: string; parentId?: string };

// The real contract as `token` — a refusal comes back as its status and body, never thrown.
async function raw(token: string, method: string, body: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(`${API_URL}/warehouse.${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

  return { status: res.status, body: (await res.json().catch(() => ({}))) as Record<string, unknown> };
}

// A refusal: its status, its code, the server's sentence (the message, for the logs), and ONE CategoryServiceError
// detail whose case (read from the detail's protojson `debug`) is exactly `refusal` — the case and its facts.
function expectRefused(
  res: { status: number; body: Record<string, unknown> },
  code: string,
  words: string,
  what: string,
  refusal: Record<string, unknown>,
) {
  expect(res.status, `${what}: ${JSON.stringify(res.body)}`).toBe(400);
  expect(res.body.code, what).toBe(code);
  expect(String(res.body.message), what).toContain(words);
  const details = ((res.body.details ?? []) as { type?: string; debug?: Record<string, unknown> }[]).filter(
    (d) => d.type === DETAIL_TYPE,
  );
  expect(details, `${what}: one CategoryServiceError detail — ${JSON.stringify(res.body)}`).toHaveLength(1);
  expect(details[0].debug, `${what}: its case and facts`).toEqual(refusal);
}

const category = async (part: string, parentId = "0") =>
  String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: name(part), parentId })).category.id);

// Every category as the server holds it now.
const categories = async () =>
  ((await asRoot("category.v1.CategoryService/CategoryList", {})).categories ?? []) as Cat[];

const parentOf = async (id: string) => String((await categories()).find((c) => String(c.id) === id)?.parentId ?? "0");

// Opens /categories and waits for the page's own reads — the tree and its counts.
async function openCategories(page: Page) {
  const answered = page.waitForResponse((r) => r.url().endsWith(COUNTS));
  await page.goto("/categories");
  expect((await answered).status(), "ProductCategoryCounts answered").toBe(200);
  await expect(page.getByTestId("categories-tree")).toBeVisible();
}

// A row's ⋯ › Pindahkan, to its dialog — `landed` checked first each round, so a slow dialog's retry never clicks the
// ⋯ behind the modal.
async function openMove(page: Page, id: string): Promise<Locator> {
  const dialog = page.getByTestId("move-category-dialog");
  const item = page.getByTestId(`move-cat-${id}`);
  await expect(async () => {
    if (await dialog.isVisible()) return;
    if (!(await item.isVisible())) await page.getByTestId(`category-actions-${id}`).click({ timeout: 2_000 });
    await item.click({ timeout: 2_000 });
    await expect(dialog).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });

  return dialog;
}

test.describe.configure({ timeout: 150_000 });

test.beforeAll(async () => {
  test.setTimeout(120_000);

  ground.induk = await category("Induk");
  ground.tujuan = await category("Tujuan");
  ground.pindah = await category("Pindah");
  ground.hapus = await category("Hapus");
  ground.hidup = await category("Hidup");
  ground.geser = await category("Geser");
});

test("root: ＋ Sub-kategori under a parent deleted since the page read is refused — the dialog says why, the parent leaves the tree", async ({
  page,
}) => {
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
  await openCategories(page);
  await expect(page.getByTestId(`category-row-${ground.induk}`)).toBeVisible();

  // Elsewhere, after the page read the tree: INDUK deleted (it holds nothing).
  await asRoot("category.v1.CategoryService/CategoryDelete", { categoryId: ground.induk });

  await test.step("regression: INDUK's ＋ Sub-kategori → Create — CategoryCreate refused (failed_precondition), create-category-error says the parent was deleted", async () => {
    await page.getByTestId(`add-child-${ground.induk}`).click();
    // Only the open dialog's controls: the header's own New Category dialog may sit mounted, hidden, beside it.
    const nameBox = page.getByTestId("new-category-name").filter({ visible: true });
    await expect(nameBox).toBeVisible();
    await nameBox.fill(name("Anak"));

    const answered = page.waitForResponse((r) => r.url().endsWith(CREATE));
    await page.getByTestId("submit-create-category").filter({ visible: true }).click();
    const res = await answered;
    expect(String(res.request().postDataJSON().parentId), "the dialog sent INDUK as the parent").toBe(ground.induk);
    expectRefused({ status: res.status(), body: await res.json() }, "failed_precondition", PARENT_DELETED, "CategoryCreate under INDUK", {
      parentDeleted: { parentId: ground.induk },
    });

    await expect(page.getByTestId("create-category-error")).toHaveText(PARENT_DELETED_SAID);
    await expect(page.getByTestId("create-category-error"), "the server's English is for the logs").not.toContainText(PARENT_DELETED);
  });

  await test.step("regression: the page re-read after the refusal — INDUK's row is gone from the tree", async () => {
    await expect(page.getByTestId(`category-row-${ground.induk}`)).toHaveCount(0, { timeout: 15_000 });
  });

  await test.step("regression: nothing was written — no category named Anak", async () => {
    expect((await categories()).filter((c) => c.name === name("Anak"))).toHaveLength(0);
  });
});

test("root: moving a category under a parent deleted since it was picked is refused — the dialog says why, it stays top-level", async ({
  page,
}) => {
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
  await openCategories(page);
  await expect(page.getByTestId(`category-row-${ground.tujuan}`)).toBeVisible();

  const dialog = await openMove(page, ground.pindah);
  await dialog.getByTestId("category-select").click();
  await page.getByTestId("category-search").filter({ visible: true }).fill(name("Tujuan"));
  await page.getByTestId(`category-node-${name("Tujuan")}`).filter({ visible: true }).click();
  await expect(dialog.getByTestId("category-select")).toContainText(name("Tujuan"));

  // Elsewhere, after TUJUAN was picked: TUJUAN deleted.
  await asRoot("category.v1.CategoryService/CategoryDelete", { categoryId: ground.tujuan });

  await test.step("regression: Pindahkan → CategoryUpdate refused (failed_precondition), move-category-error says the parent was deleted", async () => {
    await expect(page.getByTestId("submit-move-category")).toBeEnabled();
    const answered = page.waitForResponse((r) => r.url().endsWith(UPDATE));
    await page.getByTestId("submit-move-category").click();
    const res = await answered;
    const sent = res.request().postDataJSON();
    expect(String(sent.categoryId), "the move names PINDAH").toBe(ground.pindah);
    expect(String(sent.parentId), "under TUJUAN").toBe(ground.tujuan);
    expectRefused({ status: res.status(), body: await res.json() }, "failed_precondition", PARENT_DELETED, "CategoryUpdate PINDAH under TUJUAN", {
      parentDeleted: { parentId: ground.tujuan },
    });

    await expect(page.getByTestId("move-category-error")).toHaveText(PARENT_DELETED_SAID);
    await expect(page.getByTestId("move-category-error"), "the server's English is for the logs").not.toContainText(PARENT_DELETED);
  });

  await test.step("regression: the page re-read — TUJUAN's row is gone, PINDAH stays top-level", async () => {
    await expect(page.getByTestId(`category-row-${ground.tujuan}`)).toHaveCount(0, { timeout: 15_000 });
    expect(await parentOf(ground.pindah)).toBe("0");
  });
});

test("the wire: create / move under a deleted parent is refused, an unknown parent stays invalid_argument, a live parent saves and holds its delete", async () => {
  const token = await root();
  await asRoot("category.v1.CategoryService/CategoryDelete", { categoryId: ground.hapus });

  await test.step("regression: CategoryCreate under the deleted HAPUS — failed_precondition, nothing written", async () => {
    const refused = await raw(token, "category.v1.CategoryService/CategoryCreate", { name: name("Wire anak"), parentId: ground.hapus });
    expectRefused(refused, "failed_precondition", PARENT_DELETED, "CategoryCreate under HAPUS", { parentDeleted: { parentId: ground.hapus } });
    expect((await categories()).filter((c) => c.name === name("Wire anak"))).toHaveLength(0);
  });

  await test.step("regression: CategoryCreate under an id that never was a category — invalid_argument, parent category not found", async () => {
    const refused = await raw(token, "category.v1.CategoryService/CategoryCreate", { name: name("Wire yatim"), parentId: "987654321987" });
    expectRefused(refused, "invalid_argument", "parent category not found", "CategoryCreate under an unknown id", {
      parentNotFound: { parentId: "987654321987" },
    });
  });

  await test.step("regression: CategoryUpdate moving GESER under HAPUS — failed_precondition, it stays top-level; a rename of it still saves", async () => {
    const refused = await raw(token, "category.v1.CategoryService/CategoryUpdate", { categoryId: ground.geser, parentId: ground.hapus });
    expectRefused(refused, "failed_precondition", PARENT_DELETED, "CategoryUpdate GESER under HAPUS", { parentDeleted: { parentId: ground.hapus } });
    expect(await parentOf(ground.geser)).toBe("0");

    const renamed = await raw(token, "category.v1.CategoryService/CategoryUpdate", { categoryId: ground.geser, name: name("Geser baru") });
    expect(renamed.status, JSON.stringify(renamed.body)).toBe(200);
  });

  await test.step("regression: a create under the live HIDUP saves — and then HIDUP's delete is refused (it has sub-categories)", async () => {
    const child = await call(token, "category.v1.CategoryService/CategoryCreate", { name: name("Hidup anak"), parentId: ground.hidup });
    expect(String(child.category.parentId)).toBe(ground.hidup);

    const refused = await raw(token, "category.v1.CategoryService/CategoryDelete", { categoryId: ground.hidup });
    expectRefused(refused, "failed_precondition", "cannot delete a category that has sub-categories", "CategoryDelete on HIDUP", {
      hasChildren: { categoryId: ground.hidup, children: 1 },
    });
  });
});
