import { expect, test } from "@playwright/test";
import type { Locator, Page, Response } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { asRoot, call, login, root, signInAs } from "../shared/metric_ground";
import { SUFFIX } from "../shared/restock_helpers";
import { listLanded, pickTeam } from "../shared/pickers";

// THE ROOT TEAM'S PRODUK PICKS A SELLING TEAM — end to end, on the real server and Postgres (backlog #179).
//
// The rules (docs/business/product/context_decision.md):
//   - the-root-team-picks-a-selling-team-to-manage-its-products / the-root-team-products-prototype-is-accepted: the root
//     team's menu gets *Produk* directly above *Inventaris*, for Root and the System Administrator; its page opens with
//     the *Tim penjual* picker (selling teams only) and a prompt; after a pick the *Bukan anggota tim ini — bertindak
//     sebagai Root.* strip carries the picker and under it the picked team's own Produk list, exactly as inside that
//     team; the pick rides the address (`/products?team=<id>`) and Arsip, a product page, Produk Baru, Ubah and every
//     back link keep it; a write lands in the picked team, its code composed under that team's code;
//   - a-root-edit-of-a-product-writes-a-riwayat-line: an edit by Root or the Administrator from outside the team writes
//     ONE *Produk diubah* line on the product's Riwayat Produk — each changed field old → new (the lock *Tidak dikunci →
//     Selalu dikunci*), *oleh <person>* and the green *oleh tim Root* badge; the team's own edits write NO line.
// Every word is read on Indonesian screens (the language is per browser, planted before the app reads it).
//
// The ground, all this spec's own (root seeds it through the API): a warehouse W (root its owner), two selling teams K
// and L owned by a warehouse hand — so Root and the Administrator hold NO role in either, and each of their writes there
// is an override — a category, products in K (one archived) and one in L; an Administrator of the root team.

const PASSWORD = "e2e-root-products-1";
const ROOT_TEAM = "1";
const OWNER = `e2eypown${SUFFIX}`;
const OWNER_NAME = `Owner RootProd ${SUFFIX}`;
const ADMIN = `e2eypadm${SUFFIX}`;
const ADMIN_NAME = `Admin RootProd ${SUFFIX}`;

type Key = "k" | "l";
const CODE = { k: `YPK${SUFFIX}`, l: `YPL${SUFFIX}`, w: `YPW${SUFFIX}` };
const TEAM_NAME = { k: `E2E RootProd Seller K ${SUFFIX}`, l: `E2E RootProd Seller L ${SUFFIX}`, w: `E2E RootProd WH ${SUFFIX}` };
const CATEGORY = `E2E RootProd Cat ${SUFFIX}`;

// The seeded products: the team they belong to, the code part as typed (the stored code is `<team code>-<part>`), a name.
const SEED = {
  seen: { team: "k", part: "YPSEEN", name: `E2E RootProd Seen ${SUFFIX}` },
  arc: { team: "k", part: "YPARC", name: `E2E RootProd Archived ${SUFFIX}` },
  edit: { team: "k", part: "YPEDIT", name: `E2E RootProd Edit ${SUFFIX}` },
  adm: { team: "k", part: "YPADM", name: `E2E RootProd Admin ${SUFFIX}` },
  one: { team: "l", part: "YPLONE", name: `E2E RootProd L One ${SUFFIX}` },
} as const satisfies Record<string, { team: Key; part: string; name: string }>;
type SeedKey = keyof typeof SEED;

const codeOf = (team: Key, part: string) => `${CODE[team]}-${part}`;
const seedCode = (key: SeedKey) => codeOf(SEED[key].team, SEED[key].part);

const ground = {
  warehouse: "",
  k: "",
  l: "",
  owner: "",
  admin: "",
  category: "",
  p: {} as Record<SeedKey, string>,
};

const PRODUCT_RPC = "/warehouse.product.v1.ProductService";
const ACTING_AS_ROOT = "Bukan anggota tim ini — bertindak sebagai Root.";
const ACTING_AS_ADMIN = "Bukan anggota tim ini — bertindak sebagai System Administrator.";
const PICK_PROMPT = "Pilih tim penjual untuk melihat dan mengelola produknya.";

type ProductLog = {
  id: string;
  kind?: string;
  actorId?: string;
  isOverride?: boolean;
  changes?: { field?: string; oldValue?: string; newValue?: string }[];
};

// ── helpers ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Indonesian screens — the language is per browser (localStorage), planted before every document the page opens. */
async function inIndonesian(page: Page) {
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem("warehouse.lang", "id");
    } catch {
      // a document with no storage of its own (about:blank)
    }
  });
}

/** Root, signed in, working in the ROOT team (team 1) — the active team is per tab, in sessionStorage. */
async function rootInRootTeam(page: Page) {
  await inIndonesian(page);
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ROOT_TEAM);
}

/** An address under the pick: `path` with `team=<id>` in its query. */
const scopedAt = (path: string, teamId: string) => new RegExp(`${path}\\?(.*&)?team=${teamId}(&|$)`);

/** The team id a write was SENT as, read off its request. */
const sentAs = (answer: Response) => (JSON.parse(answer.request().postData() ?? "{}") as { teamId?: string }).teamId;

const picker = (page: Page) => page.getByTestId("root-products-team-picker");

/** The root team's sidebar: Produk sits DIRECTLY above Inventaris in its operations section. */
async function produkAboveInventaris(page: Page) {
  const section = page.getByTestId("nav-section-nav.sectionOperations");
  await expect(section.locator('a[href="/products"]')).toHaveText("Produk");
  await expect(section.locator('a[href="/inventory"]')).toHaveText("Inventaris");
  const hrefs = await section.locator("a").evaluateAll((links) => links.map((a) => a.getAttribute("href") ?? ""));
  expect(hrefs.indexOf("/products"), `the operations menu: ${hrefs.join(" · ")}`).toBe(hrefs.indexOf("/inventory") - 1);
}

/** The pick page: the bar with the picker, the title and the prompt — no team's list, no acting-as strip. */
async function showsThePickPrompt(page: Page) {
  await expect(page.getByTestId("root-products-page")).toBeVisible();
  await expect(page.getByTestId("root-products-heading")).toHaveText("Produk");
  await expect(page.getByTestId("root-products-pick-team")).toHaveText(PICK_PROMPT);
  await expect(picker(page)).toBeVisible();
  await expect(page.getByTestId("root-products-acting-as")).toHaveCount(0);
  await expect(page.getByTestId("products-page")).toHaveCount(0);
}

/** The edit form saved — the ProductUpdate it sent, answered 200. */
async function saveEdit(page: Page): Promise<Response> {
  await expect(page.getByTestId("product-edit-save")).toBeEnabled();
  const [answer] = await Promise.all([
    page.waitForResponse((res) => res.url().endsWith(`${PRODUCT_RPC}/ProductUpdate`)),
    page.getByTestId("product-edit-save").click(),
  ]);
  expect(answer.status(), await answer.text()).toBe(200);

  return answer;
}

async function pickLock(cross: Locator, mode: "open" | "min" | "always") {
  const pill = cross.getByTestId(`product-edit-lock-mode-${mode}`);
  await pill.click();
  await expect(pill).toHaveAttribute("data-state", "checked");
}

/** The product's history lines, as its own team's Owner reads them. */
async function logsOf(productId: string): Promise<ProductLog[]> {
  const token = await login(OWNER, PASSWORD);
  const res = await call<{ logs?: ProductLog[] }>(token, "product.v1.ProductService/ProductLogList", {
    teamId: ground.k,
    productId,
    page: { page: 1, limit: 10 },
  });

  return res.logs ?? [];
}

/** The ids a team's product list answers for a search — read with `token` (the team's own, or root's). */
async function listed(token: string, teamId: string, q: string): Promise<string[]> {
  const res = await call<{ ids?: string[] }>(token, "product.v1.ProductService/ProductList", {
    teamId,
    filter: { q },
    dataRequest: ["PRODUCT_LIST_DATA_TYPE_GENERAL"],
    page: { page: 1, limit: 20 },
  });

  return (res.ids ?? []).map(String);
}

// ── the specs ─────────────────────────────────────────────────────────────────────────────────────────────────────────

test.describe("from the root team, Root and the Administrator manage a selling team's products", () => {
  test.describe.configure({ timeout: 150_000 });

  test.beforeAll(async () => {
    test.setTimeout(180_000);

    const team = async (name: string, teamCode: string, type: string, ownerUserId: string) =>
      String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId })).team.id);

    ground.warehouse = await team(TEAM_NAME.w, CODE.w, "TEAM_TYPE_WAREHOUSE", ROOT_USER_ID);

    // The selling teams' owner — made first, in W, so root holds no role in K or L (TeamCreate names an existing person).
    ground.owner = String(
      (
        await asRoot("user.v1.UserService/CreateUser", {
          teamId: ground.warehouse,
          username: OWNER,
          password: PASSWORD,
          name: OWNER_NAME,
          role: "ROLE_WAREHOUSE_STAFF",
        })
      ).user.id,
    );
    ground.k = await team(TEAM_NAME.k, CODE.k, "TEAM_TYPE_SELLING", ground.owner);
    ground.l = await team(TEAM_NAME.l, CODE.l, "TEAM_TYPE_SELLING", ground.owner);

    // The Administrator: a member of the root team only.
    ground.admin = String(
      (
        await asRoot("user.v1.UserService/CreateUser", {
          teamId: ROOT_TEAM,
          username: ADMIN,
          password: PASSWORD,
          name: ADMIN_NAME,
          role: "ROLE_ADMINISTRATOR",
        })
      ).user.id,
    );

    ground.category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: CATEGORY })).category.id);

    for (const key of Object.keys(SEED) as SeedKey[]) {
      const s = SEED[key];
      const teamId = ground[s.team];
      ground.p[key] = String(
        (
          await asRoot("product.v1.ProductService/ProductCreate", {
            teamId,
            productCodePart: s.part,
            name: s.name,
            categoryId: ground.category,
          })
        ).product.id,
      );
    }
    await asRoot("product.v1.ProductService/ProductArchive", { teamId: ground.k, productId: ground.p.arc });
  });

  test("Root on the root team: Produk sits directly above Inventaris, and /products asks for a selling team first", async ({ page }) => {
    await rootInRootTeam(page);
    await page.goto("/");
    await produkAboveInventaris(page);

    // Followed from the menu: the pick page — team 1 owns no catalogue (only-a-selling-team-owns-a-catalogue).
    await page.getByTestId("nav-section-nav.sectionOperations").locator('a[href="/products"]').click();
    await expect(page).toHaveURL(/\/products$/);
    await showsThePickPrompt(page);

    // Selling teams only: K and L are offered, the warehouse W is not.
    await listLanded(page.locator('[data-testid^="team-select-option-"]'));
    await expect(page.getByTestId(`team-select-option-${CODE.k}`)).toHaveCount(1);
    await expect(page.getByTestId(`team-select-option-${CODE.l}`)).toHaveCount(1);
    await expect(page.getByTestId(`team-select-option-${CODE.w}`)).toHaveCount(0);

    // A product's address with no pick shows the prompt too — nothing is read until a team is named.
    await page.goto(`/products/${ground.p.seen}`);
    await showsThePickPrompt(page);
    await expect(page.getByTestId("product-detail-page")).toHaveCount(0);
  });

  test("Root picks a selling team: its own list under the acting-as strip, the pick in the address, Arsip keeps it", async ({ page }) => {
    await rootInRootTeam(page);
    await page.goto("/products");
    await showsThePickPrompt(page);

    // K picked: in the address, the strip, K's own list — not L's.
    await pickTeam(page, picker(page), CODE.k);
    await expect(page).toHaveURL(scopedAt("/products", ground.k));
    await expect(page.getByTestId("root-products-acting-as")).toHaveText(ACTING_AS_ROOT);
    await expect(picker(page).getByTestId("team-select-selected")).toHaveText(TEAM_NAME.k);
    await expect(page.getByTestId("root-products-pick-team")).toHaveCount(0);
    await expect(page.getByTestId("products-page")).toBeVisible();
    await expect(page.getByTestId("products-page")).toContainText(TEAM_NAME.k);
    await expect(page.getByTestId(`product-row-${seedCode("seen")}`)).toBeVisible();
    await expect(page.getByTestId(`product-row-${seedCode("one")}`)).toHaveCount(0);
    // The archived one is in K's Arsip, not in its list.
    await expect(page.getByTestId(`product-row-${seedCode("arc")}`)).toHaveCount(0);

    // L picked instead: L's list, from the top.
    await pickTeam(page, picker(page), CODE.l);
    await expect(page).toHaveURL(scopedAt("/products", ground.l));
    await expect(page.getByTestId(`product-row-${seedCode("one")}`)).toBeVisible();
    await expect(page.getByTestId(`product-row-${seedCode("seen")}`)).toHaveCount(0);

    // A pasted address opens the same team: K again, by its address alone.
    await page.goto(`/products?team=${ground.k}`);
    await expect(page.getByTestId("root-products-acting-as")).toHaveText(ACTING_AS_ROOT);
    await expect(page.getByTestId(`product-row-${seedCode("seen")}`)).toBeVisible();

    // Arsip keeps the pick, and so does its way back.
    await page.getByTestId("open-archived-products").click();
    await expect(page).toHaveURL(scopedAt("/products/archived", ground.k));
    await expect(page.getByTestId("products-archive-page")).toBeVisible();
    await expect(page.getByTestId("root-products-acting-as")).toHaveText(ACTING_AS_ROOT);
    await expect(page.getByTestId(`product-row-${seedCode("arc")}`)).toBeVisible();
    await expect(page.getByTestId(`product-row-${seedCode("seen")}`)).toHaveCount(0);
    await page.getByTestId("products-archive-back").click();
    await expect(page).toHaveURL(scopedAt("/products", ground.k));
    await expect(page.getByTestId(`product-row-${seedCode("seen")}`)).toBeVisible();
  });

  test("Root, in the picked team: a product page, Ubah, Produk Baru and every way back keep ?team=", async ({ page }) => {
    const id = ground.p.seen;
    await rootInRootTeam(page);
    await page.goto(`/products?team=${ground.k}`);

    // A row opens the product's page under the same pick and strip.
    await page.getByTestId(`open-product-${seedCode("seen")}`).click();
    await expect(page).toHaveURL(scopedAt(`/products/${id}`, ground.k));
    await expect(page.getByTestId("product-detail-page")).toBeVisible();
    await expect(page.getByTestId("product-detail-name")).toHaveText(SEED.seen.name);
    await expect(page.getByTestId("root-products-acting-as")).toHaveText(ACTING_AS_ROOT);

    // Ubah — the form under the pick; its way back returns to the page it was opened from.
    await page.getByTestId("product-detail-edit").click();
    await expect(page).toHaveURL(scopedAt(`/products/${id}/edit`, ground.k));
    await expect(page.getByTestId("product-edit-name")).toHaveValue(SEED.seen.name);
    await expect(page.getByTestId("root-products-acting-as")).toHaveText(ACTING_AS_ROOT);
    await page.getByTestId("product-edit-back").click();
    await expect(page).toHaveURL(scopedAt(`/products/${id}`, ground.k));
    await expect(page.getByTestId("product-detail-name")).toHaveText(SEED.seen.name);

    // The page's way back: the same team's list.
    await page.getByTestId("product-detail-back").click();
    await expect(page).toHaveURL(scopedAt("/products", ground.k));
    await expect(page.getByTestId(`product-row-${seedCode("seen")}`)).toBeVisible();

    // Produk Baru — the form under the pick, the code composed under K's code; back to K's list.
    await page.getByTestId("open-create-product").click();
    await expect(page).toHaveURL(scopedAt("/products/new", ground.k));
    await expect(page.getByTestId("product-edit-page")).toBeVisible();
    await expect(page.getByTestId("product-edit-sku-prefix")).toHaveText(`${CODE.k}-`);
    await expect(page.getByTestId("root-products-acting-as")).toHaveText(ACTING_AS_ROOT);
    await page.getByTestId("product-edit-back").click();
    await expect(page).toHaveURL(scopedAt("/products", ground.k));
    await expect(page.getByTestId("products-page")).toBeVisible();
  });

  test("a product Root creates from the picked team lands in that team, its code under that team's code", async ({ page }) => {
    const part = "YPMADE";
    const name = `E2E RootProd Made ${SUFFIX}`;
    const code = codeOf("k", part);
    await rootInRootTeam(page);
    await page.goto(`/products?team=${ground.k}`);
    await expect(page.getByTestId("root-products-acting-as")).toHaveText(ACTING_AS_ROOT);

    await page.getByTestId("open-create-product").click();
    await expect(page).toHaveURL(scopedAt("/products/new", ground.k));
    await page.getByTestId("product-edit-sku").fill(part);
    await page.getByTestId("product-edit-name").fill(name);
    await page.getByTestId("category-select").click();
    await page.getByTestId(`category-node-${CATEGORY}`).click();
    await expect(page.getByTestId("product-edit-save")).toBeEnabled();
    const [answer] = await Promise.all([
      page.waitForResponse((res) => res.url().endsWith(`${PRODUCT_RPC}/ProductCreate`)),
      page.getByTestId("product-edit-save").click(),
    ]);
    expect(answer.status(), await answer.text()).toBe(200);
    expect(sentAs(answer), "ProductCreate sent as").toBe(ground.k);
    const made = ((await answer.json()) as { product: { id: string; productCode: string } }).product;
    expect(made.productCode).toBe(code);

    // Saved, back on K's list (the pick kept), the new row there.
    await expect(page).toHaveURL(scopedAt("/products", ground.k));
    await expect(page.getByTestId(`product-row-${code}`)).toBeVisible();
    await expect(page.getByTestId(`product-row-${code}`)).toContainText(name);

    // Read back: K's own Owner lists it; L does not hold it.
    const ownerToken = await login(OWNER, PASSWORD);
    expect(await listed(ownerToken, ground.k, code), "K's list, read by K's Owner").toEqual([String(made.id)]);
    expect(await listed(await root(), ground.l, code), "L's list").toEqual([]);
  });

  test("Root edits a team's product (name, lock): its Owner sees Produk diubah, old → new, oleh Root, oleh tim Root — the team's own edit adds no line", async ({
    page,
    browser,
  }) => {
    const id = ground.p.edit;
    const renamed = `E2E RootProd Edited ${SUFFIX}`;
    const ownRename = `E2E RootProd Owner Edit ${SUFFIX}`;
    const me = (await asRoot<{ user: { name?: string; username?: string } }>("user.v1.UserService/ProfileDetail", {})).user;
    const rootName = me.name || me.username || ROOT_USERNAME;
    // What the history held before (root's seeding CREATE is not pinned either way — not decided).
    const before = (await logsOf(id)).map((l) => l.id);

    // Root, from the root team, on K's product page: Ubah, a new name and Selalu dikunci, saved.
    await rootInRootTeam(page);
    await page.goto(`/products/${id}?team=${ground.k}`);
    await expect(page.getByTestId("product-detail-name")).toHaveText(SEED.edit.name);
    await expect(page.getByTestId("root-products-acting-as")).toHaveText(ACTING_AS_ROOT);
    await page.getByTestId("product-detail-edit").click();
    await expect(page).toHaveURL(scopedAt(`/products/${id}/edit`, ground.k));
    await expect(page.getByTestId("product-edit-name")).toHaveValue(SEED.edit.name);
    await page.getByTestId("product-edit-name").fill(renamed);
    await pickLock(page.getByTestId("product-edit-cross-card"), "always");
    expect(sentAs(await saveEdit(page)), "ProductUpdate sent as").toBe(ground.k);
    // Opened from the page, the save returns to it — the pick kept.
    await expect(page).toHaveURL(scopedAt(`/products/${id}`, ground.k));
    await expect(page.getByTestId("product-detail-name")).toHaveText(renamed);

    // ONE line more on the product's history: an update, by root, stamped as an override.
    const logs = await logsOf(id);
    const added = logs.filter((l) => !before.includes(l.id));
    expect(added, "the lines Root's edit added").toHaveLength(1);
    const log = added[0]!;
    expect(log.kind).toBe("PRODUCT_LOG_KIND_UPDATED");
    expect(String(log.actorId)).toBe(ROOT_USER_ID);
    expect(log.isOverride).toBe(true);
    const line = `product-history-line-${log.id}`;

    // K's Owner, on K's own product page: Riwayat Produk reads the line.
    const owner = await browser.newPage();
    await inIndonesian(owner);
    await signInAs(owner, OWNER, PASSWORD, ground.k);
    await owner.goto(`/products/${id}`);
    await expect(owner.getByTestId("product-detail-name")).toHaveText(renamed);
    await expect(owner.getByTestId("root-products-acting-as")).toHaveCount(0);
    const card = owner.getByTestId("pd-section-history");
    await expect(card.getByTestId("product-history")).toBeVisible();
    await expect(card.getByTestId(`${line}-title`)).toHaveText("Produk diubah");
    await expect(card.getByTestId(`${line}-changes`).locator(':scope > [data-testid^="product-history-line-"]')).toHaveCount(2);
    await expect(card.getByTestId(`${line}-change-name-old`)).toHaveText(SEED.edit.name);
    await expect(card.getByTestId(`${line}-change-name-new`)).toHaveText(renamed);
    await expect(card.getByTestId(`${line}-change-lock-old`)).toHaveText("Tidak dikunci");
    await expect(card.getByTestId(`${line}-change-lock-new`)).toHaveText("Selalu dikunci");
    await expect(card.getByTestId(`${line}-by`)).toContainText(`oleh ${rootName}`);
    await expect(card.getByTestId(`${line}-by`).getByTestId("root-team-badge")).toHaveText("oleh tim Root");

    // The team's own edit — its Owner renames it on the same page — writes NO line.
    await owner.getByTestId("product-detail-edit").click();
    await expect(owner).toHaveURL(new RegExp(`/products/${id}/edit$`));
    await owner.getByTestId("product-edit-name").fill(ownRename);
    expect(sentAs(await saveEdit(owner)), "the Owner's ProductUpdate sent as").toBe(ground.k);
    await expect(owner).toHaveURL(new RegExp(`/products/${id}$`));
    await expect(owner.getByTestId("product-detail-name")).toHaveText(ownRename);
    expect((await logsOf(id)).map((l) => l.id), "the history after the Owner's edit").toEqual(logs.map((l) => l.id));
    await owner.reload();
    await expect(owner.getByTestId("product-detail-name")).toHaveText(ownRename);
    await expect(card.locator('[data-testid^="product-history-line-"][data-testid$="-title"]')).toHaveCount(logs.length);
    await expect(card.getByTestId(`${line}-change-name-new`)).toHaveText(renamed);
    await owner.close();
  });

  test("the System Administrator, from the root team, picks the team and edits its product — badged by Root team", async ({ page }) => {
    const id = ground.p.adm;
    const renamed = `E2E RootProd Admin Edited ${SUFFIX}`;
    const before = (await logsOf(id)).map((l) => l.id);
    await inIndonesian(page);
    await signInAs(page, ADMIN, PASSWORD, ROOT_TEAM);
    await page.goto("/");
    await expect(page.getByTestId("current-user")).toHaveText(ADMIN);
    await produkAboveInventaris(page);

    await page.getByTestId("nav-section-nav.sectionOperations").locator('a[href="/products"]').click();
    await showsThePickPrompt(page);
    await pickTeam(page, picker(page), CODE.k);
    await expect(page).toHaveURL(scopedAt("/products", ground.k));
    await expect(page.getByTestId("root-products-acting-as")).toHaveText(ACTING_AS_ADMIN);

    await page.getByTestId(`open-product-${seedCode("adm")}`).click();
    await expect(page).toHaveURL(scopedAt(`/products/${id}`, ground.k));
    await page.getByTestId("product-detail-edit").click();
    await expect(page).toHaveURL(scopedAt(`/products/${id}/edit`, ground.k));
    await expect(page.getByTestId("product-edit-name")).toHaveValue(SEED.adm.name);
    await page.getByTestId("product-edit-name").fill(renamed);
    expect(sentAs(await saveEdit(page)), "ProductUpdate sent as").toBe(ground.k);
    await expect(page).toHaveURL(scopedAt(`/products/${id}`, ground.k));
    await expect(page.getByTestId("product-detail-name")).toHaveText(renamed);

    const added = (await logsOf(id)).filter((l) => !before.includes(l.id));
    expect(added, "the lines the Administrator's edit added").toHaveLength(1);
    expect(added[0]!.kind).toBe("PRODUCT_LOG_KIND_UPDATED");
    expect(String(added[0]!.actorId)).toBe(ground.admin);
    expect(added[0]!.isOverride).toBe(true);
    const line = `product-history-line-${added[0]!.id}`;

    // The line on the same page's Riwayat Produk: the name old → new, oleh the Administrator, the badge.
    const card = page.getByTestId("pd-section-history");
    await expect(card.getByTestId(`${line}-title`)).toHaveText("Produk diubah");
    await expect(card.getByTestId(`${line}-change-name-old`)).toHaveText(SEED.adm.name);
    await expect(card.getByTestId(`${line}-change-name-new`)).toHaveText(renamed);
    await expect(card.getByTestId(`${line}-by`)).toContainText(`oleh ${ADMIN_NAME}`);
    await expect(card.getByTestId(`${line}-by`).getByTestId("root-team-badge")).toHaveText("oleh tim Root");
  });
});
