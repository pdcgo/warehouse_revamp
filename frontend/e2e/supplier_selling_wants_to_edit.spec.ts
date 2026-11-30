import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { ROOT_USER_ID } from "./global-setup";
import { asRoot, signInAs, today } from "./metric_ground";

// selling owner · admin wants to keep a supplier's details right — docs/acceptances/supplier/manage.md, *edit supplier*,
// givens 4–5. An acceptance has no test file of its own (docs/acceptances/guide.md): one test.describe per given, its case
// in parentheses VERBATIM, a test per role the given names (selling:owner, selling:admin — a refused role gets no row;
// customer service's refusal is suppliers.spec.ts's #159/#160 regressions), one `test.step("then: …")` per then.
// suppliers.spec.ts keeps the older CRUD pass (its "Edit: rename and change the address") as a regression.
//
// The rules behind the thens (docs/business/supplier/context_decision.md, docs/business/inventory/restock_decision.md):
//   manage-and-discover-are-two-pages                     My Supplier lists the team's own; Discover every team's
//   a-line-connects-to-any-teams-supplier-from-a-popup    any team's restock line names any team's supplier — by its id,
//                                                         so a restock reads the supplier's name as it is NOW
//
// Ground (root, from the test runner, once): a KEEPER selling team holding the two roles' people, an OTHER selling team
// with an owner of its own (the "other teams" of the thens), a warehouse with a rack, and per role the suppliers the
// givens start from. Given 4's supplier is already named on two ACCEPTED (past) restocks — one of the keeper's, one of
// the other team's. The role edits through the app's two doors: given 4 from its row on My Supplier, given 5 from the
// supplier's own page; the save is the SupplierUpdate answer.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-ue-supplier-pass-1";

// The givens' cases, verbatim from manage.md — the marking script finds the tests by them.
const C4 = `name changed from "PT Sumber Makmur" to "PT Sumber Makmur Jaya" · already named on restocks`;
const C5 = "contact and address changed";

type Role = { given: string; role: string; key: string; letter: string };
const ROLES: readonly Role[] = [
  { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "own", letter: "O" },
  { given: "selling:admin", role: "ROLE_SELLING_ADMIN", key: "adm", letter: "A" },
];

const KEEPER_NAME = `E2E EditSup Keeper ${SUFFIX}`;
const OTHER_NAME = `E2E EditSup Other ${SUFFIX}`;
const OTHER_USER = `e2eueoth${SUFFIX}`;
const user = (r: Role) => `e2eue${r.key}${SUFFIX}`;

// Given 4: "PT Sumber Makmur" → "PT Sumber Makmur Jaya", each role's own copy. The old name is no part of the new one
// ("… Makmur O123456" vs "… Makmur Jaya O123456"), so "the old name is gone" is a real check.
const oldName = (r: Role) => `PT Sumber Makmur ${r.letter}${SUFFIX}`;
const newName = (r: Role) => `PT Sumber Makmur Jaya ${r.letter}${SUFFIX}`;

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
  s4: Record<string, string>;
  s5: Record<string, { id: string; name: string; contact: string; address: string }>;
  keeperRestock: Record<string, Restock>;
  otherRestock: Record<string, Restock>;
};
const ground = { s4: {}, s5: {}, keeperRestock: {}, otherRestock: {} } as Ground;

const SUPPLIER_UPDATE = "/warehouse.supplier.v1.SupplierService/SupplierUpdate";

test.describe.configure({ timeout: 120_000 });

async function team(name: string, teamCode: string, type: string): Promise<string> {
  return String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
}

async function product(teamId: string, tag: string): Promise<Product> {
  const name = `Kaos EditSup ${tag} ${SUFFIX}`;
  const made = (
    await asRoot("product.v1.ProductService/ProductCreate", { teamId, productCodePart: `U${tag}${SUFFIX}`, name, categoryId: ground.category })
  ).product;

  return { id: String(made.id), code: made.productCode, name };
}

// The account that pays a team's restocks — operational (a restock is paid only from one); no then reads it.
async function account(teamId: string, tag: string): Promise<string> {
  const id = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E EditSup restocks ${tag} ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-UES-${tag}-${SUFFIX}`,
        openingBalance: 10_000_000,
        openingOn: today(),
      })
    ).account.id,
  );
  await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", { teamId, accountId: id, operational: true });

  return id;
}

// One restock of `teamId`'s, its one line naming `supplierId`, accepted in whole onto the warehouse's rack — a PAST
// restock that names the supplier.
async function pastRestock(teamId: string, accountId: string, p: Product, supplierId: string): Promise<Restock> {
  const made = await asRoot("inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId,
    warehouseId: ground.warehouse,
    financeAccountId: accountId,
    items: [{ productId: p.id, productCode: p.code, name: p.name, count: 2, total: 20_000, supplierId }],
  });
  await asRoot("inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.warehouse,
    requestId: made.request.id,
    lines: (made.request.items as { id: string; count: string }[]).map((i) => ({
      itemId: i.id,
      receivedCount: i.count,
      placements: [{ placementId: ground.rack, quantity: i.count }],
    })),
  });

  return { id: String(made.request.id), productId: p.id };
}

test.beforeAll(async () => {
  test.setTimeout(240_000);

  // Team codes: "UE" + K(eeper) / X (other) / W(arehouse) + the 6-digit SUFFIX — no other spec's codes start "UE".
  ground.keeper = await team(KEEPER_NAME, `UEK${SUFFIX}`, "TEAM_TYPE_SELLING");
  ground.other = await team(OTHER_NAME, `UEX${SUFFIX}`, "TEAM_TYPE_SELLING");
  ground.warehouse = await team(`E2E EditSup Gudang ${SUFFIX}`, `UEW${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
  for (const r of ROLES) {
    await asRoot("user.v1.UserService/CreateUser", { teamId: ground.keeper, username: user(r), password: PASSWORD, name: user(r), role: r.role });
  }
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.other,
    username: OTHER_USER,
    password: PASSWORD,
    name: OTHER_USER,
    role: "ROLE_SELLING_OWNER",
  });

  const rackCode = `UER${SUFFIX}`;
  ground.rack = String((await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.warehouse, code: rackCode, name: rackCode })).rack.id);
  ground.category = String((await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E EditSup ${SUFFIX}` })).category.id);
  ground.keeperProduct = await product(ground.keeper, "K");
  ground.otherProduct = await product(ground.other, "X");
  ground.keeperAccount = await account(ground.keeper, "K");
  ground.otherAccount = await account(ground.other, "X");

  for (const r of ROLES) {
    // Given 4 — "PT Sumber Makmur", already named on restocks: one of the keeper's own, one of the other team's.
    const s4 = String(
      (
        await asRoot("supplier.v1.SupplierService/SupplierCreate", {
          teamId: ground.keeper,
          name: oldName(r),
          contact: `0812-${SUFFIX}-4${r.letter}`,
          address: `Jl. Pasar Lama 4${r.letter}, Blitar`,
        })
      ).supplier.id,
    );
    ground.s4[r.key] = s4;
    ground.keeperRestock[r.key] = await pastRestock(ground.keeper, ground.keeperAccount, ground.keeperProduct, s4);
    ground.otherRestock[r.key] = await pastRestock(ground.other, ground.otherAccount, ground.otherProduct, s4);

    // Given 5 — a supplier whose contact and address are about to change.
    const s5 = {
      name: `E2E EditSup Kontak ${r.letter}${SUFFIX}`,
      contact: `0813-${SUFFIX}-5${r.letter}`,
      address: `Jl. Kenanga 5${r.letter}, Kediri`,
    };
    const id5 = String((await asRoot("supplier.v1.SupplierService/SupplierCreate", { teamId: ground.keeper, ...s5 })).supplier.id);
    ground.s5[r.key] = { id: id5, ...s5 };
  }
});

/** A second person, on a page of their own. */
async function asOther(browser: Browser) {
  const page = await browser.newPage();
  await signInAs(page, OTHER_USER, PASSWORD, ground.other);
  return page;
}

/** Save the open supplier dialog; its SupplierUpdate answer, and the request the dialog sent. */
async function saveEdit(page: Page) {
  const answered = page.waitForResponse((res) => res.url().endsWith(SUPPLIER_UPDATE));
  await page.getByTestId("submit-supplier").click();
  const res = await answered;
  expect(res.status()).toBe(200);

  return { request: res.request().postDataJSON() as Record<string, unknown>, supplier: (await res.json()).supplier as Record<string, unknown> };
}

/** A restock's supplier cell on the team's restock list (All, its default tab), as the signed-in team reads it. */
async function restockListed(page: Page, restock: Restock) {
  await page.goto("/inventories/restock");
  await expect(page.getByTestId("restock-selling-page")).toBeVisible();
  await expect(page.getByTestId(`restock-row-${restock.id}`)).toBeVisible();

  return page.getByTestId(`restock-supplier-${restock.id}`);
}

// ── given 4 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling owner · admin wants to keep a supplier's details right (${C4})`, () => {
  for (const r of ROLES) {
    test(`${r.given} edit supplier (${C4})`, async ({ page, browser }) => {
      const id = ground.s4[r.key]!;
      const keeperRestock = ground.keeperRestock[r.key]!;
      const otherRestock = ground.otherRestock[r.key]!;
      await signInAs(page, user(r), PASSWORD, ground.keeper);

      // The given: before the edit, the past restock names the supplier by its OLD name.
      await page.goto(`/inventories/restock/${keeperRestock.id}`);
      await expect(page.getByTestId(`restock-detail-supplier-${keeperRestock.productId}`)).toContainText(oldName(r));

      // The WHEN — from the supplier's row on My Supplier: the dialog opens filled with the old name.
      await page.goto("/inventories/suppliers");
      await expect(page.getByTestId("suppliers-page")).toBeVisible();
      await page.getByTestId(`edit-supplier-${id}`).click();
      await expect(page.getByTestId("supplier-name")).toHaveValue(oldName(r));
      await page.getByTestId("supplier-name").fill(newName(r));
      const saved = await saveEdit(page);
      expect(saved.request.supplierId).toBe(id);
      expect(saved.supplier.name).toBe(newName(r));

      await test.step("then: the new name shown in My Supplier and on its page", async () => {
        const row = page.getByTestId(`supplier-row-${id}`);
        await expect(row).toContainText(newName(r));
        await expect(row).not.toContainText(oldName(r));
        // A read again, not only the list the save refreshed.
        await page.reload();
        await expect(page.getByTestId(`supplier-row-${id}`)).toContainText(newName(r));
        await expect(page.getByTestId(`supplier-row-${id}`)).not.toContainText(oldName(r));

        await page.goto(`/inventories/suppliers/${id}`);
        await expect(page.getByTestId("supplier-detail-page")).toBeVisible();
        await expect(page.getByTestId("supplier-detail-name")).toHaveText(newName(r));
      });

      const other = await asOther(browser);
      await test.step("then: other teams see the new name on Discover Supplier", async () => {
        await other.goto(`/inventories/suppliers/discover?q=${encodeURIComponent(newName(r))}`);
        await expect(other.getByTestId("discover-suppliers-page")).toBeVisible();
        const card = other.getByTestId(`discover-supplier-row-${id}`);
        await expect(card).toBeVisible();
        await expect(card).toContainText(newName(r));
        await expect(card).not.toContainText(oldName(r));
        await expect(card).toContainText(KEEPER_NAME);

        // Its page on Discover reads the new name too.
        await other.goto(`/inventories/suppliers/discover/${id}`);
        await expect(other.getByTestId("discover-detail-page")).toBeVisible();
        await expect(other.getByTestId("discover-detail-name")).toHaveText(newName(r));
      });

      await test.step("then: past restocks show the new name", async () => {
        // The keeper's own past restock — on the list and on its page.
        const own = await restockListed(page, keeperRestock);
        await expect(own).toContainText(newName(r));
        await expect(own).not.toContainText(oldName(r));
        await page.goto(`/inventories/restock/${keeperRestock.id}`);
        const ownLine = page.getByTestId(`restock-detail-supplier-${keeperRestock.productId}`);
        await expect(ownLine).toContainText(newName(r));
        await expect(ownLine).not.toContainText(oldName(r));

        // The other team's past restock naming the same supplier — renamed for them as well.
        const theirs = await restockListed(other, otherRestock);
        await expect(theirs).toContainText(newName(r));
        await expect(theirs).not.toContainText(oldName(r));
        await other.goto(`/inventories/restock/${otherRestock.id}`);
        const theirLine = other.getByTestId(`restock-detail-supplier-${otherRestock.productId}`);
        await expect(theirLine).toContainText(newName(r));
        await expect(theirLine).not.toContainText(oldName(r));
      });
      await other.close();
    });
  }
});

// ── given 5 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling owner · admin wants to keep a supplier's details right (${C5})`, () => {
  for (const r of ROLES) {
    test(`${r.given} edit supplier (${C5})`, async ({ page, browser }) => {
      const s = ground.s5[r.key]!;
      const contact = `0857-${SUFFIX}-9${r.letter}`;
      const address = `Jl. Melati Baru 9${r.letter}, Malang`;
      await signInAs(page, user(r), PASSWORD, ground.keeper);

      // The WHEN — from the supplier's own page: Edit beside its name, the dialog filled with what it has.
      await page.goto(`/inventories/suppliers/${s.id}`);
      await expect(page.getByTestId("supplier-detail-page")).toBeVisible();
      await expect(page.getByTestId("supplier-detail-contact")).toContainText(s.contact);
      await expect(page.getByTestId("supplier-detail-address")).toHaveText(s.address);
      await page.getByTestId("supplier-detail-edit").click();
      await expect(page.getByTestId("supplier-contact")).toHaveValue(s.contact);
      await expect(page.getByTestId("supplier-address")).toHaveValue(s.address);
      await page.getByTestId("supplier-contact").fill(contact);
      await page.getByTestId("supplier-address").fill(address);
      const saved = await saveEdit(page);
      expect(saved.supplier.contact).toBe(contact);
      expect(saved.supplier.address).toBe(address);
      // The name is left as it was.
      expect(saved.supplier.name).toBe(s.name);

      await test.step("then: the new contact and address on its page and on Discover Supplier", async () => {
        // Its page — read again after the save.
        await page.reload();
        await expect(page.getByTestId("supplier-detail-page")).toBeVisible();
        await expect(page.getByTestId("supplier-detail-name")).toHaveText(s.name);
        await expect(page.getByTestId("supplier-detail-contact")).toContainText(contact);
        await expect(page.getByTestId("supplier-detail-contact")).not.toContainText(s.contact);
        await expect(page.getByTestId("supplier-detail-address")).toHaveText(address);

        // Discover Supplier, as another team: the card, and the supplier's page there.
        const other = await asOther(browser);
        await other.goto(`/inventories/suppliers/discover?q=${encodeURIComponent(s.name)}`);
        await expect(other.getByTestId("discover-suppliers-page")).toBeVisible();
        await expect(other.getByTestId(`discover-supplier-row-${s.id}`)).toBeVisible();
        await expect(other.getByTestId(`discover-card-contact-${s.id}`)).toHaveText(contact);
        await expect(other.getByTestId(`discover-card-address-${s.id}`)).toHaveText(address);

        await other.goto(`/inventories/suppliers/discover/${s.id}`);
        await expect(other.getByTestId("discover-detail-page")).toBeVisible();
        await expect(other.getByTestId("discover-detail-contact")).toContainText(contact);
        await expect(other.getByTestId("discover-detail-contact")).not.toContainText(s.contact);
        await expect(other.getByTestId("discover-detail-address")).toHaveText(address);
        await other.close();
      });
    });
  }
});
