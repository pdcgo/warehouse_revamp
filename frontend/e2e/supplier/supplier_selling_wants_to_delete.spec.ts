import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { asRoot, signInAs, today } from "../shared/metric_ground";

// selling:owner wants to stop buying from a supplier — docs/acceptances/supplier/manage.md, *delete supplier*, tests 9 and
// 14 (`e2e`). An acceptance has no test file of its own (docs/acceptances/guide.md): one test.describe per given, its case
// in parentheses VERBATIM, one `test.step("then: …")` per then — and an `e2e` test runs as the ONE role its given names
// (guide.md e2e-tests-one-role; selling:admin's tests left this file 12-02). The rest of delete is checked lower,
// revamp_dev's: test 10 (`frontend`, asks first — pages/suppliers/stories/Actions.stories.tsx) and `unittest`s 11–13 on
// both roles (its stores, past restocks, the Supplier Report) — all four stay below as steps of the same wire.
// Customer service's refusal is supplier_selling_wants_to_manage.spec.ts's #159/#160 regressions; that file keeps the
// older CRUD pass (its "Delete: the supplier leaves the list") as a regression.
// The seed's names are the case; the data keeps its own names, each in a team of its own: Supplier 1 = "PT Sumber
// Makmur O6<SUFFIX>" (test 9) / "PT Sumber Makmur O7<SUFFIX>" (test 14), Selling 1 = the KEEPER team, Selling 2 = the
// OTHER team, Warehouse 1 = the warehouse.
//
// The rules behind the thens (docs/business/supplier/context_decision.md):
//   a-deleted-supplier-is-kept-for-its-figures   a delete HIDES the supplier — gone from My Supplier, Discover and the
//                                                restock picker — while every past restock and the report keep its name
//   a-store-delete-is-soft-too                   a deleted supplier's stores hide with it
//   manage-and-discover-are-two-pages            My Supplier lists the team's own; Discover every team's
//
// Ground (root, from the test runner, once): a KEEPER selling team holding the owner, an OTHER selling team with an
// owner of its own (the "other teams" of the thens), a warehouse with a rack and a warehouse owner (who accepts test
// 14's restock), and:
//   test 9    "PT Sumber Makmur" with 2 stores, named on two ACCEPTED (past) restocks — one of the keeper's, one of the
//             other team's — so the Supplier Report holds its figures; beside it a CONTROL supplier the same searches
//             find (its name and its two stores' names start with the deleted one's), so every "gone" is read on a list
//             that answered and drew something
//   test 14   "PT Sumber Makmur" with a store, named on a restock still ONGOING
// The owner deletes through the app's two doors: test 9 from its row on My Supplier, test 14 from the supplier's own page.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-ud-supplier-pass-1";

// The givens' cases, verbatim from manage.md — the marking script finds the tests by them.
const C6 = "Supplier 1 with 2 stores · named on restocks of Selling 1 and of Selling 2";
const C7 = "Supplier 1 · named on a restock to Warehouse 1 still ongoing";

type Role = { given: string; role: string; key: string; letter: string };
// The ONE role tests 9 and 14's givens name (e2e-tests-one-role).
const ROLES: readonly Role[] = [{ given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "own", letter: "O" }];

const KEEPER_NAME = `E2E DelSup Keeper ${SUFFIX}`;
const OTHER_NAME = `E2E DelSup Other ${SUFFIX}`;
const OTHER_USER = `e2eudoth${SUFFIX}`;
const WH_USER = `e2eudwh${SUFFIX}`;
const user = (r: Role) => `e2eud${r.key}${SUFFIX}`;

// Test 9's names. The control's name and stores START with the deleted one's, so a search for
// the deleted one's name (or a store's) finds the control too.
const name6 = (r: Role) => `PT Sumber Makmur ${r.letter}6${SUFFIX}`;
const storeA = (r: Role) => `Toko Makmur Shopee ${r.letter}6${SUFFIX}`;
const storeB = (r: Role) => `Toko Makmur Tokopedia ${r.letter}6${SUFFIX}`;
const control6 = (r: Role) => `${name6(r)} Tetap`;
const name7 = (r: Role) => `PT Sumber Makmur ${r.letter}7${SUFFIX}`;
const store7 = (r: Role) => `Toko Makmur ${r.letter}7${SUFFIX}`;

type Product = { id: string; code: string; name: string };
type Restock = { id: string; productId: string };
type Ground = {
  keeper: string;
  other: string;
  warehouse: string;
  rack: string;
  category: string;
  keeperProduct: Product;
  otherProduct: Product;
  keeperAccount: string;
  otherAccount: string;
  // per role key
  s6: Record<string, { id: string; storeA: string; storeB: string }>;
  c6: Record<string, string>;
  keeperRestock: Record<string, Restock>;
  otherRestock: Record<string, Restock>;
  s7: Record<string, { id: string; store: string }>;
  ongoing: Record<string, Restock>;
};
const ground = { s6: {}, c6: {}, keeperRestock: {}, otherRestock: {}, s7: {}, ongoing: {} } as Ground;

const SUPPLIER_LIST = "/warehouse.supplier.v1.SupplierService/SupplierList";
const SUPPLIER_DELETE = "/warehouse.supplier.v1.SupplierService/SupplierDelete";
const SUPPLIER_DETAIL = "/warehouse.supplier.v1.SupplierService/SupplierDetail";
const RESTOCK_UPDATE = "/warehouse.inventory.v1.RestockRequestService/RestockRequestUpdate";
const RESTOCK_ACCEPT = "/warehouse.inventory.v1.RestockRequestService/RestockRequestAccept";
const PICKER = "restock-all-supplier-picker";

test.describe.configure({ timeout: 180_000 });

async function team(name: string, teamCode: string, type: string): Promise<string> {
  return String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
}

async function product(teamId: string, tag: string): Promise<Product> {
  const name = `Kaos DelSup ${tag} ${SUFFIX}`;
  const made = (
    await asRoot("product.v1.ProductService/ProductCreate", { teamId, productCodePart: `D${tag}${SUFFIX}`, name, categoryId: ground.category })
  ).product;

  return { id: String(made.id), code: made.productCode, name };
}

// The account that pays a team's restocks — any active account pays (any-active-account-pays); no then reads it.
async function account(teamId: string, tag: string): Promise<string> {
  const id = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E DelSup restocks ${tag} ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-UDS-${tag}-${SUFFIX}`,
        openingBalance: 10_000_000,
        openingOn: today(),
      })
    ).account.id,
  );

  return id;
}

async function supplier(name: string, contact: string): Promise<string> {
  return String((await asRoot("supplier.v1.SupplierService/SupplierCreate", { teamId: ground.keeper, name, contact })).supplier.id);
}

async function store(supplierId: string, name: string, channelType: string): Promise<string> {
  return String(
    (await asRoot("supplier.v1.SupplierChannelService/SupplierChannelCreate", { teamId: ground.keeper, supplierId, channelType, name })).channel
      .id,
  );
}

// One restock of `teamId`'s, its one line naming `supplierId` (and `supplierChannelId`, when given): 2 pcs for Rp 20.000.
// `parcel` adds the courier and the tracking number a person types on the form — its edit cannot be saved without them.
async function raise(
  teamId: string,
  accountId: string,
  p: Product,
  supplierId: string,
  supplierChannelId?: string,
  parcel?: { shipmentId: string; receipt: string },
) {
  const made = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId,
    warehouseId: ground.warehouse,
    financeAccountId: accountId,
    ...(parcel ?? {}),
    items: [{ productId: p.id, productCode: p.code, name: p.name, count: 2, total: 20_000, supplierId, ...(supplierChannelId ? { supplierChannelId } : {}) }],
  });

  return made.request as { id: string; items: { id: string; count: string }[] };
}

// …accepted in whole onto the warehouse's rack — a PAST restock that names the supplier.
async function pastRestock(teamId: string, accountId: string, p: Product, supplierId: string): Promise<Restock> {
  const request = await raise(teamId, accountId, p, supplierId);
  await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.warehouse,
    requestId: request.id,
    lines: request.items.map((i) => ({ itemId: i.id, receivedCount: i.count, placements: [{ placementId: ground.rack, quantity: i.count }] })),
  });

  return { id: String(request.id), productId: p.id };
}

test.beforeAll(async () => {
  test.setTimeout(240_000);

  // Team codes: "UD" + K(eeper) / X (other) / W(arehouse) + the 6-digit SUFFIX — no other spec's codes start "UD".
  ground.keeper = await team(KEEPER_NAME, `UDK${SUFFIX}`, "TEAM_TYPE_SELLING");
  ground.other = await team(OTHER_NAME, `UDX${SUFFIX}`, "TEAM_TYPE_SELLING");
  ground.warehouse = await team(`E2E DelSup Gudang ${SUFFIX}`, `UDW${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
  for (const r of ROLES) {
    await asRoot("user.v1.UserService/CreateUser", { teamId: ground.keeper, username: user(r), password: PASSWORD, name: user(r), role: r.role });
  }
  await asRoot("user.v1.UserService/CreateUser", { teamId: ground.other, username: OTHER_USER, password: PASSWORD, name: OTHER_USER, role: "ROLE_SELLING_OWNER" });
  await asRoot("user.v1.UserService/CreateUser", { teamId: ground.warehouse, username: WH_USER, password: PASSWORD, name: WH_USER, role: "ROLE_WAREHOUSE_OWNER" });

  const rackCode = `UDR${SUFFIX}`;
  ground.rack = String((await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: rackCode, name: rackCode })).rack.id);
  ground.category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E DelSup ${SUFFIX}` })).category.id);
  ground.keeperProduct = await product(ground.keeper, "K");
  ground.otherProduct = await product(ground.other, "X");
  ground.keeperAccount = await account(ground.keeper, "K");
  ground.otherAccount = await account(ground.other, "X");

  // The seeded jne courier, for test 14's ongoing restock.
  const channels = await asRoot("shipment.v1.ShipmentChannelService/ShipmentChannelList", {
    dataRequest: ["SHIPMENT_CHANNEL_LIST_DATA_TYPE_CHANNEL"],
    page: { page: 1, limit: 100 },
  });
  const couriers = (channels.items as { channel?: { mapData: Record<string, { code: string }> } }[]).find((i) => i.channel)?.channel?.mapData;
  const jne = Object.entries(couriers ?? {}).find(([, c]) => c.code === "jne")?.[0] ?? "";
  expect(jne, "the seeded jne courier").toBeTruthy();

  for (const r of ROLES) {
    // Test 9 — 2 stores, named on restocks of this team and of the other team.
    const s6 = await supplier(name6(r), `0812-${SUFFIX}-6${r.letter}`);
    ground.s6[r.key] = {
      id: s6,
      storeA: await store(s6, storeA(r), "MARKETPLACE_SHOPEE"),
      storeB: await store(s6, storeB(r), "MARKETPLACE_TOKOPEDIA"),
    };
    ground.keeperRestock[r.key] = await pastRestock(ground.keeper, ground.keeperAccount, ground.keeperProduct, s6);
    ground.otherRestock[r.key] = await pastRestock(ground.other, ground.otherAccount, ground.otherProduct, s6);

    // …and its control: found by the same searches, kept.
    const c6 = await supplier(control6(r), `0813-${SUFFIX}-6${r.letter}`);
    await store(c6, `${storeA(r)} Cabang`, "MARKETPLACE_SHOPEE");
    await store(c6, `${storeB(r)} Cabang`, "MARKETPLACE_TOKOPEDIA");
    ground.c6[r.key] = c6;

    // Test 14 — named (with its store) on a restock still ongoing.
    const s7 = await supplier(name7(r), `0814-${SUFFIX}-7${r.letter}`);
    const st7 = await store(s7, store7(r), "MARKETPLACE_SHOPEE");
    ground.s7[r.key] = { id: s7, store: st7 };
    const ongoing = await raise(ground.keeper, ground.keeperAccount, ground.keeperProduct, s7, st7, {
      shipmentId: jne,
      receipt: `E2E-UDS-${r.letter}7-${SUFFIX}`,
    });
    ground.ongoing[r.key] = { id: String(ongoing.id), productId: ground.keeperProduct.id };
  }
});

/** A second person, on a page of their own. */
async function asPerson(browser: Browser, username: string, teamId: string) {
  const page = await browser.newPage();
  await signInAs(page, username, PASSWORD, teamId);
  return page;
}

/** The supplier ids a SupplierList answer for `term` holds — the response is waited on from the moment this is called. */
function listedFor(page: Page, term: string) {
  return page
    .waitForResponse((res) => res.url().endsWith(SUPPLIER_LIST) && (res.request().postData() ?? "").includes(JSON.stringify(term)))
    .then(async (res) => {
      expect(res.status()).toBe(200);
      return ((await res.json()).ids ?? []).map(String) as string[];
    });
}

/** The restock form's "for every product" supplier popup, searched for `term`; the ids its search answered. Since #191
 * the popup has two tabs, My Supplier (scope OWN) and Other Supplier (scope OTHER_TEAMS), and a search reads BOTH —
 * the ids are the two answers together (the-supplier-popup-has-my-supplier-and-other-supplier-tabs). */
async function pickerSearch(page: Page, term: string) {
  await page.goto("/inventories/restock/new");
  await page.getByTestId(`${PICKER}-trigger`).click();
  await expect(page.getByTestId(`${PICKER}-dialog`)).toBeVisible();
  const listed = Promise.all(
    ["SUPPLIER_LIST_SCOPE_OWN", "SUPPLIER_LIST_SCOPE_OTHER_TEAMS"].map((scope) =>
      page
        .waitForResponse((res) => {
          const body = res.request().postData() ?? "";
          return res.url().endsWith(SUPPLIER_LIST) && body.includes(JSON.stringify(term)) && body.includes(scope);
        })
        .then(async (res) => {
          expect(res.status()).toBe(200);
          return ((await res.json()).ids ?? []).map(String) as string[];
        }),
    ),
  ).then((lists) => [...new Set(lists.flat())]);
  await page.getByTestId(`${PICKER}-search`).fill(term);

  return await listed;
}

/** The popup's tab that holds `who`'s view of a supplier: My Supplier for the team that keeps it, Other Supplier for
 * every other team (#191 — the term stays across tabs). */
async function pickerTab(who: Page, mine: boolean) {
  const tab = who.getByTestId(`${PICKER}-tab-${mine ? "mine" : "others"}`);
  await tab.click();
  await expect(tab).toHaveAttribute("aria-selected", "true");
}

/** Discover Supplier searched for `term`, as `page`'s team; the ids its search answered. */
async function discoverSearch(page: Page, term: string) {
  const listed = listedFor(page, term);
  await page.goto(`/inventories/suppliers/discover?q=${encodeURIComponent(term)}`);
  await expect(page.getByTestId("discover-suppliers-page")).toBeVisible();

  return await listed;
}

/** A restock's supplier cell on the team's restock list (All, its default tab), as the signed-in team reads it. */
async function restockListed(page: Page, restock: Restock) {
  await page.goto("/inventories/restock");
  await expect(page.getByTestId("restock-selling-page")).toBeVisible();
  await expect(page.getByTestId(`restock-row-${restock.id}`)).toBeVisible();

  return page.getByTestId(`restock-supplier-${restock.id}`);
}

/** The supplier's row on the Supplier Report, searched to its name (every team's restocks, the last month). */
async function reportRow(page: Page, name: string, id: string) {
  await page.goto(`/inventories/suppliers/report?q=${encodeURIComponent(name)}`);
  await expect(page.getByTestId("supplier-report-page")).toBeVisible();

  return page.getByTestId(`supplier-report-row-${id}`);
}

// Rank · Supplier · Kept by · Restocked … — the two past restocks: 2 + 2 units at Rp 10.000.
const RESTOCKED = /^4\s*Rp\s?40\.000$/;

// ── test 9 ────────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling:owner wants to stop buying from a supplier (${C6})`, () => {
  for (const r of ROLES) {
    test(`${r.given} delete supplier (${C6})`, async ({ page, browser }) => {
      const s = ground.s6[r.key]!;
      const control = ground.c6[r.key]!;
      const keeperRestock = ground.keeperRestock[r.key]!;
      const otherRestock = ground.otherRestock[r.key]!;
      await signInAs(page, user(r), PASSWORD, ground.keeper);

      // The given, read before the delete: its 2 stores are offered on create restock…
      const before = await pickerSearch(page, name6(r));
      expect(before).toContain(s.id);
      await page.getByTestId(`${PICKER}-supplier-${s.id}`).click();
      const stores = page.getByTestId(`${PICKER}-stores`).locator(`[data-testid^="${PICKER}-store-"]`);
      await expect(stores).toHaveCount(2);
      await expect(page.getByTestId(`${PICKER}-store-${s.storeA}`)).toContainText(storeA(r));
      await expect(page.getByTestId(`${PICKER}-store-${s.storeB}`)).toContainText(storeB(r));
      await page.getByTestId(`${PICKER}-cancel`).click();

      // …a past restock names it, and the Supplier Report holds its figures (a fold: wait until both accepts landed).
      await page.goto(`/inventories/restock/${keeperRestock.id}`);
      await expect(page.getByTestId(`restock-detail-supplier-${keeperRestock.productId}`)).toContainText(name6(r));
      await expect(async () => {
        const row = await reportRow(page, name6(r), s.id);
        await expect(row.locator(":scope > td").nth(3)).toHaveText(RESTOCKED, { timeout: 3_000 });
      }).toPass({ timeout: 60_000 });
      await expect(page.getByTestId(`supplier-report-row-${s.id}`).getByTestId("supplier-report-deleted")).toHaveCount(0);

      await test.step("then: asks first", async () => {
        let deletes = 0;
        page.on("request", (req) => {
          if (req.url().endsWith(SUPPLIER_DELETE)) deletes += 1;
        });
        await page.goto("/inventories/suppliers");
        await expect(page.getByTestId("suppliers-page")).toBeVisible();
        const row = page.getByTestId(`supplier-row-${s.id}`);
        await expect(row).toBeVisible();

        // Delete opens a question, and nothing is deleted while it stands… (Delete is an item of the row's ⋯, #208.)
        await page.getByTestId(`supplier-actions-${s.id}`).click();
        await page.getByTestId(`delete-supplier-${s.id}`).click();
        const ask = page.getByRole("alertdialog", { name: "Delete Supplier" });
        await expect(ask).toBeVisible();
        await expect(ask).toContainText(`Delete "${name6(r)}"?`);
        await expect(ask).toContainText("past restocks and its figures keep its name");
        expect(deletes).toBe(0);

        // …nor when it is answered Cancel…
        await ask.getByTestId("confirm-dismiss").click();
        await expect(ask).toHaveCount(0);
        await page.waitForTimeout(500);
        expect(deletes).toBe(0);
        await expect(row).toBeVisible();

        // …only once it is confirmed.
        await page.getByTestId(`supplier-actions-${s.id}`).click();
        await page.getByTestId(`delete-supplier-${s.id}`).click();
        await expect(ask).toBeVisible();
        const answered = page.waitForResponse((res) => res.url().endsWith(SUPPLIER_DELETE));
        await ask.getByTestId("confirm-action").click();
        const res = await answered;
        expect(res.status()).toBe(200);
        expect(res.request().postDataJSON().supplierId).toBe(s.id);
        expect(deletes).toBe(1);
      });

      const other = await asPerson(browser, OTHER_USER, ground.other);
      await test.step("then: gone from My Supplier, Discover Supplier and the supplier picker on create restock", async () => {
        // My Supplier — the list the delete refreshed, and a read again; the control is still there.
        await expect(page.getByTestId(`supplier-row-${s.id}`)).toHaveCount(0);
        await page.reload();
        await expect(page.getByTestId(`supplier-row-${control}`)).toBeVisible();
        await expect(page.getByTestId(`supplier-row-${s.id}`)).toHaveCount(0);

        // Discover Supplier, as the other team: its name finds the control, not the deleted one.
        const found = await discoverSearch(other, name6(r));
        expect(found).toContain(control);
        expect(found).not.toContain(s.id);
        await expect(other.getByTestId(`discover-supplier-row-${control}`)).toBeVisible();
        await expect(other.getByTestId(`discover-supplier-row-${s.id}`)).toHaveCount(0);

        // The supplier picker on create restock — this team's and the other team's.
        for (const who of [page, other]) {
          const listed = await pickerSearch(who, name6(r));
          expect(listed).toContain(control);
          expect(listed).not.toContain(s.id);
          await pickerTab(who, who === page);
          await expect(who.getByTestId(`${PICKER}-supplier-${control}`)).toBeVisible();
          await expect(who.getByTestId(`${PICKER}-supplier-${s.id}`)).toHaveCount(0);
        }
      });

      await test.step("then: its 2 stores can no longer be chosen on create restock either", async () => {
        // A search by either store's name reaches the control (through its own store of that name) and never the deleted
        // supplier — so neither store can be picked: a store is chosen under its supplier.
        for (const term of [storeA(r), storeB(r)]) {
          const listed = await pickerSearch(page, term);
          expect(listed, term).toContain(control);
          expect(listed, term).not.toContain(s.id);
          await expect(page.getByTestId(`${PICKER}-supplier-${control}`)).toBeVisible();
          await expect(page.getByTestId(`${PICKER}-supplier-${s.id}`)).toHaveCount(0);
          await expect(page.getByTestId(`${PICKER}-store-${s.storeA}`)).toHaveCount(0);
          await expect(page.getByTestId(`${PICKER}-store-${s.storeB}`)).toHaveCount(0);
        }
      });

      await test.step("then: past restocks of every team still show its name", async () => {
        // The keeper's own past restock — on the list and on its page.
        await expect(await restockListed(page, keeperRestock)).toContainText(name6(r));
        await page.goto(`/inventories/restock/${keeperRestock.id}`);
        await expect(page.getByTestId(`restock-detail-supplier-${keeperRestock.productId}`)).toContainText(name6(r));

        // The other team's past restock naming the same supplier.
        await expect(await restockListed(other, otherRestock)).toContainText(name6(r));
        await other.goto(`/inventories/restock/${otherRestock.id}`);
        await expect(other.getByTestId(`restock-detail-supplier-${otherRestock.productId}`)).toContainText(name6(r));
      });
      await other.close();

      await test.step("then: its figures still shown under its name on the Supplier Report", async () => {
        const row = await reportRow(page, name6(r), s.id);
        await expect(row).toBeVisible();
        await expect(row.getByTestId("supplier-report-name")).toHaveText(name6(r));
        await expect(row.getByTestId("supplier-report-deleted")).toHaveText("Deleted");
        await expect(row.locator(":scope > td").nth(3)).toHaveText(RESTOCKED);
      });
    });
  }
});

// ── test 14 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling:owner wants to stop buying from a supplier (${C7})`, () => {
  for (const r of ROLES) {
    test(`${r.given} delete supplier (${C7})`, async ({ page, browser }) => {
      const s = ground.s7[r.key]!;
      const restock = ground.ongoing[r.key]!;
      const line = () => page.getByTestId(`restock-detail-supplier-${restock.productId}`);
      await signInAs(page, user(r), PASSWORD, ground.keeper);

      // The given: the restock is still ongoing and its line names the supplier and its store.
      await page.goto(`/inventories/restock/${restock.id}`);
      await expect(page.getByTestId("restock-detail-status").getByTestId("restock-status-1")).toBeVisible();
      await expect(line()).toContainText(name7(r));
      await expect(line()).toContainText(store7(r));

      // The WHEN — from the supplier's own page: Delete beside its name, confirmed.
      await page.goto(`/inventories/suppliers/${s.id}`);
      await expect(page.getByTestId("supplier-detail-page")).toBeVisible();
      await page.getByTestId("supplier-detail-delete").click();
      const ask = page.getByRole("alertdialog", { name: "Delete Supplier" });
      await expect(ask).toBeVisible();
      const deleted = page.waitForResponse((res) => res.url().endsWith(SUPPLIER_DELETE));
      await ask.getByTestId("confirm-action").click();
      expect((await deleted).status()).toBe(200);
      await expect(page).toHaveURL(/\/inventories\/suppliers$/);
      await expect(page.getByTestId(`supplier-row-${s.id}`)).toHaveCount(0);

      await test.step("regression: the deleted supplier's own page says supplierNotFound's sentence, not the server's (#531)", async () => {
        // each-service-declares-its-refusals-as-one-error-oneof: SupplierDetail on a deleted id is NotFound with the
        // server's English as before, plus ONE SupplierServiceError detail whose case is `supplierNotFound`; the page
        // says the case's own sentence (serviceError.supplier.supplierNotFound).
        const [read] = await Promise.all([
          page.waitForResponse((res) => res.url().endsWith(SUPPLIER_DETAIL)),
          page.goto(`/inventories/suppliers/${s.id}`),
        ]);
        const body = (await read.json()) as { code?: string; message?: string; details?: { type?: string; debug?: unknown }[] };
        expect(read.status(), JSON.stringify(body)).toBe(404);
        expect(body.code).toBe("not_found");
        expect(body.message).toBe("supplier not found");
        const details = (body.details ?? []).filter((d) => d.type === "warehouse.supplier.v1.SupplierServiceError");
        expect(details, `one SupplierServiceError detail — ${JSON.stringify(body)}`).toHaveLength(1);
        expect(details[0]!.debug, "its case is supplierNotFound").toEqual({ supplierNotFound: {} });
        const error = page.getByTestId("supplier-detail-error");
        await expect(error).toHaveText("This supplier was not found — it may have been deleted.", { timeout: 15_000 });
        await expect(error).not.toContainText("supplier not found");
      });

      await test.step("then: the ongoing restock keeps it and can still be edited and accepted", async () => {
        // Keeps it — the line still names the supplier and its store.
        await page.goto(`/inventories/restock/${restock.id}`);
        await expect(page.getByTestId("restock-detail-status").getByTestId("restock-status-1")).toBeVisible();
        await expect(line()).toContainText(name7(r));
        await expect(line()).toContainText(store7(r));

        // Edited — the line's count 2 → 3, saved with the supplier and store it names.
        await page.getByTestId(`restock-action-edit-${restock.id}`).click();
        await expect(page.getByTestId("restock-edit-page")).toBeVisible();
        await expect(page.getByTestId("restock-all-supplier-shown")).toContainText(name7(r));
        await page.getByTestId("restock-qty-0").fill("3");
        await page.getByTestId("restock-total-price-0").fill("30000");
        await expect(page.getByTestId("restock-form-ready")).toBeVisible();
        const updated = page.waitForResponse((res) => res.url().endsWith(RESTOCK_UPDATE));
        await page.getByTestId("submit-restock").click();
        const res = await updated;
        expect(res.status(), await res.text()).toBe(200);
        const sent = res.request().postDataJSON().items?.[0] ?? {};
        expect(String(sent.supplierId)).toBe(s.id);
        expect(String(sent.supplierChannelId)).toBe(s.store);
        await expect(page).toHaveURL(new RegExp(`/inventories/restock/${restock.id}$`));
        await expect(line()).toContainText(name7(r));
        await expect(line()).toContainText(store7(r));

        // Accepted — the warehouse counts the 3 in onto its rack on the accept page.
        const wh = await asPerson(browser, WH_USER, ground.warehouse);
        await wh.goto(`/inventories/restock/${restock.id}/accept`);
        const pid = restock.productId;
        await expect(wh.getByTestId(`accept-line-${pid}`)).toBeVisible();
        await wh.getByTestId(`accept-all-arrived-${pid}`).click();
        const placement = wh.getByTestId(`accept-placement-${pid}-0`);
        await expect(placement.getByTestId(`rack-select-option-${ground.rack}`)).toBeAttached();
        await placement.getByTestId("rack-select").click();
        await placement.getByTestId(`rack-select-option-${ground.rack}`).click();
        const submit = wh.getByTestId("accept-submit");
        await expect(submit).toBeEnabled();
        const accepted = wh.waitForResponse((res) => res.url().endsWith(RESTOCK_ACCEPT));
        await submit.click();
        await wh.getByTestId("confirm-action").click();
        const acc = await accepted;
        expect(acc.status(), await acc.text()).toBe(200);
        await wh.close();

        // The selling team's restock now reads accepted, and still names the supplier and its store.
        await page.goto(`/inventories/restock/${restock.id}`);
        await expect(page.getByTestId("restock-detail-status").getByTestId("restock-status-2")).toBeVisible();
        await expect(line()).toContainText(name7(r));
        await expect(line()).toContainText(store7(r));
      });
    });
  }
});
