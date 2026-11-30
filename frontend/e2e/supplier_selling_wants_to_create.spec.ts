import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { ROOT_USER_ID } from "./global-setup";
import { asRoot, signInAs } from "./metric_ground";

// selling owner · admin wants to buy from a new supplier — docs/acceptances/supplier/manage.md, *create supplier*,
// givens 1–3. An acceptance has no test file of its own (docs/acceptances/guide.md): one test.describe per given, its case
// in parentheses VERBATIM, a test per role the given names (selling:owner, selling:admin — a refused role gets no row;
// customer service's refusal is suppliers.spec.ts's #159 regression), one `test.step("then: …")` per then.
// suppliers.spec.ts keeps the older CRUD pass as a regression.
//
// The rules behind the thens (docs/business/supplier/context_decision.md, docs/business/inventory/restock_decision.md):
//   manage-and-discover-are-two-pages                     My Supplier lists the team's own; Discover every team's
//   a-line-connects-to-any-teams-supplier-from-a-popup    a restock's picker searches EVERY team's suppliers, each row
//                                                         naming the team that keeps it
//   a-line-may-name-a-supplier-without-a-channel          "No store — bought offline" is a real choice, pre-chosen
//                                                         when the supplier has no store at all
//
// Ground (root, from the test runner, once): a KEEPER selling team holding the two roles' people, and an OTHER selling
// team with an owner of its own — the "other teams" of the thens. Each role creates its suppliers on My Supplier through
// the New Supplier dialog, as a person does; the id comes from the SupplierCreate answer.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-nv-supplier-pass-1";

// The givens' cases, verbatim from manage.md — the marking script finds the tests by them.
const C1 = `name "PT Sumber Makmur" · contact · address`;
const C2 = "a name only · no contact, address or description";
const C3 = "no store yet";

type Role = { given: string; role: string; key: string; letter: string };
const ROLES: readonly Role[] = [
  { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "own", letter: "O" },
  { given: "selling:admin", role: "ROLE_SELLING_ADMIN", key: "adm", letter: "A" },
];

const KEEPER_NAME = `E2E NewSup Keeper ${SUFFIX}`;
const OTHER_NAME = `E2E NewSup Other ${SUFFIX}`;
const OTHER_USER = `e2envoth${SUFFIX}`;
const user = (r: Role) => `e2env${r.key}${SUFFIX}`;

type Ground = { keeper: string; other: string; withStore: { id: string; name: string } };
let ground: Ground;

const SUPPLIER_CREATE = "/warehouse.supplier.v1.SupplierService/SupplierCreate";

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  // Team codes: "NV" + K(eeper) / X (other) + the 6-digit SUFFIX — no other spec's codes start "NV".
  const team = async (name: string, teamCode: string) =>
    String((await asRoot("team.v1.TeamService/TeamCreate", { name, teamCode, type: "TEAM_TYPE_SELLING", ownerUserId: ROOT_USER_ID })).team.id);
  const keeper = await team(KEEPER_NAME, `NVK${SUFFIX}`);
  const other = await team(OTHER_NAME, `NVX${SUFFIX}`);

  for (const r of ROLES) {
    await asRoot("user.v1.UserService/CreateUser", { teamId: keeper, username: user(r), password: PASSWORD, name: user(r), role: r.role });
  }
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: other,
    username: OTHER_USER,
    password: PASSWORD,
    name: OTHER_USER,
    role: "ROLE_SELLING_OWNER",
  });

  // The positive control of given 3: a supplier of the keeper's WITH a store — its pick waits for a store choice.
  const withStoreName = `E2E NewSup With Store ${SUFFIX}`;
  const withStore = String((await asRoot("supplier.v1.SupplierService/SupplierCreate", { teamId: keeper, name: withStoreName })).supplier.id);
  await asRoot("supplier.v1.SupplierChannelService/SupplierChannelCreate", {
    teamId: keeper,
    supplierId: withStore,
    channelType: "MARKETPLACE_SHOPEE",
    name: `E2E NewSup Toko ${SUFFIX}`,
  });

  ground = { keeper, other, withStore: { id: withStore, name: withStoreName } };
});

/** New Supplier on My Supplier, as the signed-in role; the new supplier's id from the SupplierCreate answer. */
async function createOnMySupplier(page: Page, f: { name: string; contact?: string; address?: string }) {
  await page.goto("/inventories/suppliers");
  await expect(page.getByTestId("suppliers-page")).toBeVisible();
  await page.getByTestId("open-create-supplier").click();
  await page.getByTestId("supplier-name").fill(f.name);
  if (f.contact) await page.getByTestId("supplier-contact").fill(f.contact);
  if (f.address) await page.getByTestId("supplier-address").fill(f.address);

  const answered = page.waitForResponse((res) => res.url().endsWith(SUPPLIER_CREATE));
  await page.getByTestId("submit-supplier").click();
  const res = await answered;
  expect(res.status()).toBe(200);
  const body = await res.json();

  return { id: String(body.supplier.id), request: res.request().postDataJSON() as Record<string, unknown>, supplier: body.supplier };
}

/** The restock form's "for every product" supplier popup, searched for `name`; the row of supplier `id` in it. */
async function openRestockPicker(page: Page, name: string, id: string) {
  await page.goto("/inventories/restock/new");
  const p = "restock-all-supplier-picker";
  await page.getByTestId(`${p}-trigger`).click();
  await expect(page.getByTestId(`${p}-dialog`)).toBeVisible();
  await page.getByTestId(`${p}-search`).fill(name);
  const row = page.getByTestId(`${p}-supplier-${id}`);
  await expect(row).toBeVisible();

  return { p, row };
}

/** A second person, on a page of their own. */
async function asOther(browser: Browser) {
  const page = await browser.newPage();
  await signInAs(page, OTHER_USER, PASSWORD, ground.other);
  return page;
}

// ── given 1 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling owner · admin wants to buy from a new supplier (${C1})`, () => {
  for (const r of ROLES) {
    test(`${r.given} create supplier (${C1})`, async ({ page, browser }) => {
      const name = `PT Sumber Makmur ${r.letter}${SUFFIX}`;
      const contact = `0812-${SUFFIX}-${r.letter === "O" ? "1" : "2"}`;
      const address = `Jl. Pasar Baru ${r.letter === "O" ? 12 : 14}, Blitar`;
      await signInAs(page, user(r), PASSWORD, ground.keeper);
      let id = "";

      await test.step("then: shown in My Supplier", async () => {
        id = (await createOnMySupplier(page, { name, contact, address })).id;
        const row = page.getByTestId(`supplier-row-${id}`);
        await expect(row).toBeVisible();
        await expect(row).toContainText(name);
        await expect(row).toContainText(address);
        await expect(page.getByTestId(`supplier-contact-${id}`)).toHaveText(contact);
        // A read again, not only the list the save refreshed.
        await page.reload();
        await expect(page.getByTestId(`supplier-row-${id}`)).toContainText(name);
      });

      const other = await asOther(browser);
      await test.step("then: other teams find it in Discover Supplier", async () => {
        await other.goto(`/inventories/suppliers/discover?q=${encodeURIComponent(name)}`);
        await expect(other.getByTestId("discover-suppliers-page")).toBeVisible();
        const card = other.getByTestId(`discover-supplier-row-${id}`);
        await expect(card).toBeVisible();
        await expect(card).toContainText(name);
        // Named with the team that keeps it, and in full (another-team-sees-everything-of-a-supplier).
        await expect(card).toContainText(KEEPER_NAME);
        await expect(other.getByTestId(`discover-card-address-${id}`)).toHaveText(address);
        await expect(other.getByTestId(`discover-card-contact-${id}`)).toHaveText(contact);
      });

      await test.step("then: can be chosen for a restock by this team and by other teams, named with the team that keeps it", async () => {
        // This team: its row names the keeper — its own team, marked so.
        const own = await openRestockPicker(page, name, id);
        await expect(own.row).toContainText(name);
        await expect(own.row).toContainText(KEEPER_NAME);
        await expect(own.row).toContainText("Your team");
        await own.row.click();
        await expect(page.getByTestId(`${own.p}-picked`)).toContainText(KEEPER_NAME);
        await expect(page.getByTestId(`${own.p}-confirm`)).toBeEnabled();
        await page.getByTestId(`${own.p}-confirm`).click();
        await expect(page.getByTestId("restock-all-supplier-shown")).toContainText(name);

        // Another team: the same supplier, named with the team that keeps it — not "Your team".
        const theirs = await openRestockPicker(other, name, id);
        await expect(theirs.row).toContainText(name);
        await expect(theirs.row).toContainText(KEEPER_NAME);
        await expect(theirs.row).not.toContainText("Your team");
        await theirs.row.click();
        await expect(other.getByTestId(`${theirs.p}-picked`)).toContainText(KEEPER_NAME);
        await expect(other.getByTestId(`${theirs.p}-confirm`)).toBeEnabled();
        await other.getByTestId(`${theirs.p}-confirm`).click();
        await expect(other.getByTestId("restock-all-supplier-shown")).toContainText(name);
      });
      await other.close();
    });
  }
});

// ── given 2 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling owner · admin wants to buy from a new supplier (${C2})`, () => {
  for (const r of ROLES) {
    test(`${r.given} create supplier (${C2})`, async ({ page }) => {
      const name = `E2E NewSup Name Only ${r.letter}${SUFFIX}`;
      await signInAs(page, user(r), PASSWORD, ground.keeper);

      await test.step("then: created, shown in My Supplier with its name only", async () => {
        const made = await createOnMySupplier(page, { name });
        // Created with nothing but the name: the request carries no contact, address or description (proto3 JSON leaves
        // an empty string out), and neither does the supplier the server answers with.
        for (const field of ["contact", "address", "description"]) {
          expect(made.request[field] ?? "", `request ${field}`).toBe("");
          expect(made.supplier[field] ?? "", `answer ${field}`).toBe("");
        }

        await page.reload();
        const row = page.getByTestId(`supplier-row-${made.id}`);
        await expect(row).toBeVisible();
        const cells = row.locator(":scope > td");
        // Supplier · Contact · Stores … — the name, and a dash wherever it has nothing.
        await expect(cells.nth(0)).toContainText(name);
        await expect(cells.nth(0)).toContainText("—");
        await expect(page.getByTestId(`supplier-contact-${made.id}`)).toHaveText("—");
        await expect(cells.nth(2)).toHaveText("—");
      });
    });
  }
});

// ── given 3 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe(`selling owner · admin wants to buy from a new supplier (${C3})`, () => {
  for (const r of ROLES) {
    test(`${r.given} create supplier (${C3})`, async ({ page }) => {
      const name = `E2E NewSup No Store ${r.letter}${SUFFIX}`;
      await signInAs(page, user(r), PASSWORD, ground.keeper);
      const made = await createOnMySupplier(page, { name, contact: "0813-0000-0003" });
      await expect(page.getByTestId(`supplier-row-${made.id}`)).toBeVisible();

      await test.step('then: on a restock it can be chosen with "no store, bought offline" already picked', async () => {
        const { p, row } = await openRestockPicker(page, ground.withStore.name, ground.withStore.id);

        // The control first — a supplier WITH a store waits for a choice: nothing picked, Connect disabled.
        await row.click();
        await expect(page.getByTestId(`${p}-stores`).locator('[data-testid^="' + p + '-store-"]')).toHaveCount(1);
        await expect(page.getByTestId(`${p}-no-store`)).toHaveAttribute("data-state", "unchecked");
        await expect(page.getByTestId(`${p}-confirm`)).toBeDisabled();

        // The new supplier, which has no store yet: "No store — bought offline" is picked for the person.
        await page.getByTestId(`${p}-search`).fill(name);
        const fresh = page.getByTestId(`${p}-supplier-${made.id}`);
        await expect(fresh).toBeVisible();
        await expect(fresh).toContainText("No online store");
        await fresh.click();
        await expect(page.getByTestId(`${p}-picked`)).toContainText(name);
        await expect(page.getByTestId(`${p}-stores`).locator('[data-testid^="' + p + '-store-"]')).toHaveCount(0);
        await expect(page.getByTestId(`${p}-no-store`)).toContainText("No store — bought offline");
        await expect(page.getByTestId(`${p}-no-store`)).toHaveAttribute("data-state", "checked");
        await expect(page.getByTestId(`${p}-confirm`)).toBeEnabled();
        await page.getByTestId(`${p}-confirm`).click();

        const shown = page.getByTestId("restock-all-supplier-shown");
        await expect(shown).toContainText(name);
        await expect(shown).toContainText("No store — bought offline");
      });
    });
  }
});
