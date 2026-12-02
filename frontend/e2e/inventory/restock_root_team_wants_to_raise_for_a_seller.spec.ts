import { expect, test } from "@playwright/test";
import type { Page, Response } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { asRoot, call, login as loginToken, signInAs } from "../shared/metric_ground";
import { SUFFIX, tick } from "../shared/restock_helpers";
import { listLanded, pickTeam } from "../shared/pickers";

// FROM THE ROOT TEAM, THE RESTOCK FORM PICKS THE SELLING TEAM — end to end, on the real server and Postgres (backlog
// #199). The rule (docs/business/inventory/restock_decision.md, a-root-restock-picks-the-selling-team, with its ✅ Built
// paragraph):
//   - `/inventories/restock/new` on the ROOT team, for Root and the System Administrator: a *Tim penjual* picker
//     (`restock-form-team-picker`, selling teams only); until a team is picked a prompt (`restock-form-pick-team`) and no
//     form; once picked, that team's own form — its products, accounts… — with a help line (`restock-form-team-help`),
//     the pick in the address (`?team=<id>`). Another team picked starts the form again, empty;
//   - Root's restock is the picked team's, its trail's first row and its note stamped as an override (*by Root team*);
//   - with nothing to go back to, Back and Buat Restok land on that team's *Produk* (`/products?team=<id>`) — the root
//     team has no restock list; the account help links to `/financial-accounts?team=<id>`;
//   - *Restok* on a product page in the root team's *Produk* scope (#179, `/products/<id>?team=`) opens the form on that
//     team with the product on its first line; Back returns to that page;
//   - inside a selling team the form is unchanged (no picker).
// The pattern: order_root_team_wants_to_act_as_the_seller.spec.ts (the root team's *Pesanan Baru* picker).
//
// The ground, all this spec's own (root seeds it through the API): a warehouse W (root its owner); two selling teams K
// and L owned by a warehouse hand — so Root and the Administrator hold NO role in either, and Root's restock there is an
// override — each with one product of its own; K with an operational account, L with none; an Administrator of the root
// team.

const RPC = "inventory.v1.RestockRequestService";
const PASSWORD = "e2e-root-restock-1";
const ROOT_TEAM = "1";
const OWNER = `e2evgown${SUFFIX}`;
const ADMIN = `e2evgadm${SUFFIX}`;

const CODE = { k: `VGK${SUFFIX}`, l: `VGL${SUFFIX}`, w: `VGW${SUFFIX}` };
const TEAM_NAME = { k: `E2E RootRestock Seller K ${SUFFIX}`, l: `E2E RootRestock Seller L ${SUFFIX}`, w: `E2E RootRestock WH ${SUFFIX}` };

// `part` is the code as typed — the stored `productCode` carries the team's code in front of it.
type Product = { id: string; productCode: string; part: string };
type RestockLog = { id: string; actorUserId?: string; isOverride?: boolean };
type RestockNote = { id: string; side: string; note: string; createdByUserId?: string; isOverride?: boolean };
type RestockRead = {
  requestingTeamId: string;
  createdByUserId?: string;
  logs?: RestockLog[];
};

const ground = {
  warehouse: "",
  k: "",
  l: "",
  accountK: "",
  product: { k: { id: "", productCode: "", part: "" } as Product, l: { id: "", productCode: "", part: "" } as Product },
};

// Root, signed in, working in the ROOT team (team 1) — the active team is per tab, in sessionStorage.
async function rootInRootTeam(page: Page) {
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ROOT_TEAM);
}

// The team id a write was SENT as, read off its request.
const sentAs = (answer: Response) => (JSON.parse(answer.request().postData() ?? "{}") as { teamId?: string }).teamId;

// The create form's address with the pick in it.
const formOn = (team: string) => new RegExp(`/inventories/restock/new\\?(.*&)?team=${team}(&|$)`);

// The open form's product picker offers `present` and never `absent` — searched for by its code too, so a picker that
// lists other teams' products past its first page is caught — then closed again.
async function offers(page: Page, present: Product, absent: Product) {
  await page.getByTestId("restock-pick-products").click();
  const options = page.getByTestId("product-picker-list").locator('[data-testid^="product-picker-option-"]');
  await expect(page.getByTestId(`product-picker-option-${present.id}`)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId(`product-picker-option-${absent.id}`)).toHaveCount(0);

  // The team's own product shows; the other team's code finds nothing (the shown row lets go once the search answers).
  await page.getByTestId("product-picker-search").fill(absent.part);
  await expect(options).toHaveCount(0);
  await page.getByTestId("product-picker-search").fill(present.part);
  await expect(page.getByTestId(`product-picker-option-${present.id}`)).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.getByTestId("product-picker-list")).toBeHidden();
}

test.describe("from the root team, Root and the Administrator raise a restock for a selling team", () => {
  test.describe.configure({ timeout: 150_000 });

  test.beforeAll(async () => {
    test.setTimeout(180_000);

    const team = async (name: string, teamCode: string, type: string, ownerUserId: string) =>
      String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId })).team.id);

    ground.warehouse = await team(TEAM_NAME.w, CODE.w, "TEAM_TYPE_WAREHOUSE", ROOT_USER_ID);

    // The selling teams' owner — made first, in W, so root holds no role in K or L (TeamCreate names an existing person).
    const owner = String(
      (
        await asRoot("user.v1.UserService/CreateUser", {
          teamId: ground.warehouse,
          username: OWNER,
          password: PASSWORD,
          name: `Owner RootRestock ${SUFFIX}`,
          role: "ROLE_WAREHOUSE_STAFF",
        })
      ).user.id,
    );
    ground.k = await team(TEAM_NAME.k, CODE.k, "TEAM_TYPE_SELLING", owner);
    ground.l = await team(TEAM_NAME.l, CODE.l, "TEAM_TYPE_SELLING", owner);

    // The Administrator: a member of the root team only.
    await asRoot("user.v1.UserService/CreateUser", {
      teamId: ROOT_TEAM,
      username: ADMIN,
      password: PASSWORD,
      name: `Admin RootRestock ${SUFFIX}`,
      role: "ROLE_ADMINISTRATOR",
    });

    const category = (await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E RootRestock Cat ${SUFFIX}` })).category.id;

    // One product each, of the team's own.
    for (const key of ["k", "l"] as const) {
      const part = `VGP${key.toUpperCase()}${SUFFIX}`;
      const product = (
        await asRoot("product.v1.ProductService/ProductCreate", {
          teamId: ground[key],
          productCodePart: part,
          name: `E2E RootRestock Product ${key.toUpperCase()} ${SUFFIX}`,
          categoryId: category,
        })
      ).product as { id: string; productCode: string };
      ground.product[key] = { id: String(product.id), productCode: product.productCode, part };
    }

    // K pays from an operational account; L keeps none (its form's account box then links to L's accounts).
    ground.accountK = String(
      (
        await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId: ground.k,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E RootRestock BCA K ${SUFFIX}`,
          holderName: "E2E",
          accountNumber: `E2E-VG-K-${SUFFIX}`,
          openingBalance: 0,
          openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
        })
      ).account.id,
    );
    await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
      teamId: ground.k,
      accountId: ground.accountK,
      operational: true,
    });
  });

  test("the form asks the selling team first: a prompt and no form; K picked rides ?team= with K's products only, and L picked instead starts it again on L's", async ({
    page,
  }) => {
    const picker = page.getByTestId("restock-form-team-picker");
    await rootInRootTeam(page);

    // Nothing picked: the prompt and the picker, no form.
    await page.goto("/inventories/restock/new", { timeout: 60_000 });
    await expect(page.getByTestId("restock-form-pick-team")).toBeVisible({ timeout: 20_000 });
    await expect(picker).toBeVisible();
    await expect(page.getByTestId("restock-create-page")).toHaveCount(0);
    await expect(page.getByTestId("restock-pick-products")).toHaveCount(0);
    await expect(page.getByTestId("submit-restock")).toHaveCount(0);

    // Selling teams only: K and L are offered, the warehouse W is not.
    await listLanded(page.locator('[data-testid^="team-select-option-"]'));
    await expect(page.getByTestId(`team-select-option-${CODE.k}`)).toHaveCount(1);
    await expect(page.getByTestId(`team-select-option-${CODE.l}`)).toHaveCount(1);
    await expect(page.getByTestId(`team-select-option-${CODE.w}`)).toHaveCount(0);

    // K picked: in the address, the prompt gone, K's form with the help line — K's product on offer, not L's.
    await pickTeam(page, picker, CODE.k);
    await expect(page).toHaveURL(formOn(ground.k));
    await expect(page.getByTestId("restock-form-pick-team")).toHaveCount(0);
    await expect(page.getByTestId("restock-create-page")).toBeVisible();
    await expect(page.getByTestId("restock-form-team-help")).toBeVisible();
    await expect(picker).toBeVisible();
    await offers(page, ground.product.k, ground.product.l);
    await page.getByTestId("restock-note").fill("half typed for K");

    // L picked instead: the form starts again, empty, on L's products.
    await pickTeam(page, picker, CODE.l);
    await expect(page).toHaveURL(formOn(ground.l));
    await expect(page.getByTestId("restock-note")).toHaveValue("");
    await offers(page, ground.product.l, ground.product.k);

    // L keeps no account: the account box's link opens L's accounts, in the root team's money scope.
    await expect(page.getByTestId("restock-finance-account-open")).toHaveAttribute("href", `/financial-accounts?team=${ground.l}`);

    // Back, with nothing to go back to: L's Produk — the root team has no restock list.
    await page.getByTestId("restock-create-back").click();
    await expect(page).toHaveURL(new RegExp(`/products\\?team=${ground.l}$`));
  });

  test("Buat Restok raises it for K — sent as K, back on K's Produk — and K finds it on its own list, its first trail row and its note by Root team; inside K the form asks no team", async ({
    page,
    browser,
  }) => {
    const resi = `E2E-VG-R-${SUFFIX}`;
    const note = `E2E RootRestock note ${SUFFIX}`;
    const P = ground.product.k;
    await rootInRootTeam(page);

    // WHEN — the form on K (the pick in the address), one line of K's product, W, K's account, JNE, a resi and a note.
    await page.goto(`/inventories/restock/new?team=${ground.k}`, { timeout: 60_000 });
    await expect(page.getByTestId("restock-create-page")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("restock-form-pick-team")).toHaveCount(0);
    await page.getByTestId("restock-pick-products").click();
    await tick(page, P.part);
    await page.getByTestId("product-picker-confirm").click();
    await expect(page.getByTestId("restock-line-0")).toContainText(P.part);
    await page.getByTestId("restock-qty-0").fill("5");
    await page.getByTestId("restock-total-price-0").fill("50000");
    await pickTeam(page, page.getByTestId("restock-warehouse"), CODE.w);
    await page.getByTestId("restock-finance-account").click();
    await page.getByTestId(`restock-finance-account-option-${ground.accountK}`).click();
    await page.getByTestId("restock-courier").getByRole("combobox").click();
    await page.getByTestId("shipment-channel-option-jne").click();
    await page.getByTestId("restock-receipt").fill(resi);
    await page.getByTestId("restock-note").fill(note);
    await expect(page.getByTestId("restock-form-ready")).toBeVisible({ timeout: 15_000 });

    const [created] = await Promise.all([
      page.waitForResponse((res) => res.url().endsWith(`/warehouse.${RPC}/RestockRequestCreate`), { timeout: 30_000 }),
      page.getByTestId("submit-restock").click(),
    ]);
    expect(created.status(), await created.text()).toBe(200);
    expect(sentAs(created)).toBe(ground.k);
    const id = String(((await created.json()) as { request: { id: string } }).request.id);

    // Nothing to go back to: K's Produk.
    await expect(page).toHaveURL(new RegExp(`/products\\?team=${ground.k}$`), { timeout: 20_000 });

    // THEN — as K's own Owner reads it (K's token): K's restock, raised by root, the first trail row and the note
    // overrides.
    const token = await loginToken(OWNER, PASSWORD);
    const { request } = await call<{ request: RestockRead }>(token, `${RPC}/RestockRequestDetail`, { teamId: ground.k, requestId: id });
    expect(request.requestingTeamId).toBe(ground.k);
    expect(request.createdByUserId).toBe(ROOT_USER_ID);
    const first = [...(request.logs ?? [])].sort((a, b) => Number(a.id) - Number(b.id))[0];
    expect(first?.actorUserId).toBe(ROOT_USER_ID);
    expect(first?.isOverride).toBe(true);
    // The form's note is the restock's first note on its notes timeline (#210 —
    // a-restocks-notes-are-a-timeline-added-to-never-edited): the selling side, root's, an override.
    const { notes } = await call<{ notes?: RestockNote[] }>(token, `${RPC}/RestockRequestNoteList`, {
      teamId: ground.k,
      requestId: id,
      page: { page: 1, limit: 10 },
    });
    expect(notes ?? []).toHaveLength(1);
    const theNote = notes![0]!;
    expect(theNote).toMatchObject({ note, side: "RESTOCK_NOTE_SIDE_SELLING", createdByUserId: ROOT_USER_ID, isOverride: true });

    // …and on K's screens: the row on K's restock list, the page's first step and the note badged by Root team.
    const owner = await browser.newPage();
    try {
      await signInAs(owner, OWNER, PASSWORD, ground.k);
      // K's only restock, so on the list's first page whatever it filters by default (an ongoing one is listed).
      await owner.goto("/inventories/restock", { timeout: 60_000 });
      await expect(owner.getByTestId(`restock-row-${id}`)).toBeVisible({ timeout: 20_000 });

      await owner.goto(`/inventories/restock/${id}`, { timeout: 60_000 });
      await expect(owner.getByTestId("restock-detail-page")).toBeVisible({ timeout: 20_000 });
      await owner.getByTestId("section-nav-timeline").click();
      const steps = owner.getByTestId("restock-detail-timeline-section").locator("[data-testid^='restock-timeline-'][data-kind]");
      await expect(steps.first()).toHaveAttribute("data-kind", "created");
      await expect(steps.first().getByTestId("root-team-badge")).toHaveText("by Root team");
      // The note, read from the Catatan timeline: its words, the Selling side, its writer carrying the badge.
      const item = `restock-note-item-${theNote.id}`;
      await expect(owner.getByTestId(item)).toHaveAttribute("data-side", "selling");
      await expect(owner.getByTestId(`${item}-text`)).toHaveText(note);
      await expect(owner.getByTestId(`${item}-by`).getByTestId("root-team-badge")).toHaveText("by Root team");

      // Inside K nothing changed: the form at once, no team to pick.
      await owner.goto("/inventories/restock/new", { timeout: 60_000 });
      await expect(owner.getByTestId("restock-create-page")).toBeVisible({ timeout: 20_000 });
      await expect(owner.getByTestId("restock-pick-products")).toBeVisible();
      await expect(owner.getByTestId("restock-form-team-picker")).toHaveCount(0);
      await expect(owner.getByTestId("restock-form-pick-team")).toHaveCount(0);
      await expect(owner.getByTestId("restock-form-team-help")).toHaveCount(0);
    } finally {
      await owner.close();
    }
  });

  test("Restok on K's product page in the root team's Produk scope opens the form on K with the product on its first line; Back returns there, and another team picked drops the product", async ({
    page,
  }) => {
    const P = ground.product.k;
    const productPage = new RegExp(`/products/${P.id}\\?team=${ground.k}$`);
    await rootInRootTeam(page);

    // Restok → the warehouse and the quantity, on the page → the form.
    const restok = async () => {
      await expect(page.getByTestId("product-detail-page")).toBeVisible({ timeout: 20_000 });
      await page.getByTestId("product-detail-restock").click();
      const dialog = page.getByTestId("start-restock-dialog");
      await expect(dialog).toBeVisible();
      await dialog.getByTestId(`start-warehouse-${ground.warehouse}`).click();
      await dialog.getByTestId("start-quantity").fill("3");
      await expect(dialog.getByTestId("start-restock-continue")).toBeEnabled();
      await dialog.getByTestId("start-restock-continue").click();
      await expect(page).toHaveURL(formOn(ground.k));
    };

    await page.goto(`/products/${P.id}?team=${ground.k}`, { timeout: 60_000 });
    await restok();

    // The address carries the product, the warehouse, the quantity AND the pick; the form is K's, the product on line 1.
    const query = new URL(page.url()).searchParams;
    expect(query.get("product")).toBe(P.id);
    expect(query.get("warehouse")).toBe(ground.warehouse);
    expect(query.get("qty")).toBe("3");
    expect(query.get("team")).toBe(ground.k);
    await expect(page.getByTestId("restock-create-page")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("restock-form-pick-team")).toHaveCount(0);
    await expect(page.getByTestId("restock-line-0")).toContainText(P.part);
    await expect(page.getByTestId("restock-qty-0")).toHaveValue("3");
    await expect(page.getByTestId("restock-line-1")).toHaveCount(0);

    // Back returns to the scoped product page.
    await page.getByTestId("restock-create-back").click();
    await expect(page).toHaveURL(productPage);
    await expect(page.getByTestId("product-detail-page")).toBeVisible({ timeout: 20_000 });

    // Again — and L picked on the form: the pick alone in the address, K's product dropped; Back still returns to K's page.
    await restok();
    await expect(page.getByTestId("restock-line-0")).toContainText(P.part);
    await pickTeam(page, page.getByTestId("restock-form-team-picker"), CODE.l);
    await expect(page).toHaveURL(new RegExp(`/inventories/restock/new\\?team=${ground.l}$`));
    await expect(page.getByTestId("restock-no-products")).toBeVisible();
    await expect(page.getByTestId("restock-line-0")).toHaveCount(0);
    await page.getByTestId("restock-create-back").click();
    await expect(page).toHaveURL(productPage);
  });

  test("the Administrator, on the root team, gets the same: the prompt, then K's form with K's products only", async ({ page }) => {
    await signInAs(page, ADMIN, PASSWORD, ROOT_TEAM);

    await page.goto("/inventories/restock/new", { timeout: 60_000 });
    await expect(page.getByTestId("restock-form-pick-team")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("restock-create-page")).toHaveCount(0);

    await pickTeam(page, page.getByTestId("restock-form-team-picker"), CODE.k);
    await expect(page).toHaveURL(formOn(ground.k));
    await expect(page.getByTestId("restock-create-page")).toBeVisible();
    await expect(page.getByTestId("restock-form-team-help")).toBeVisible();
    await offers(page, ground.product.k, ground.product.l);
  });
});
