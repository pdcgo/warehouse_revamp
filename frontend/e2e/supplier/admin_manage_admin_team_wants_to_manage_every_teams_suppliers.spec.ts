import { expect, test } from "@playwright/test";
import type { Locator, Page, Response } from "@playwright/test";
import { signInAs } from "../shared/metric_ground";
import { pickTeam } from "../shared/pickers";
import {
  SUPPLIERS,
  STORES,
  id,
  ownSupplierIds,
  pastRestock,
  personIn,
  storeOf,
  supplierAsKept,
  supplierIn,
  teamOf,
  warehouseWithRack,
} from "../shared/supplier_ground";

// admin:owner manages every selling team's suppliers from the admin team's Suppliers page — docs/acceptances/supplier/
// admin_manage.md, its `e2e` givens: 1 (open menu Suppliers), 7 (edit supplier), 10 (create supplier), 13 (delete
// supplier), 17 (create supplier store), 20 (edit supplier store), 22 (delete supplier store). An acceptance has no test
// file of its own (docs/acceptances/guide.md): one test.describe per given, its case in parentheses (the given's items
// joined by ` · `), one `test.step("then: …")` per then, and an `e2e` given runs as its ONE role (e2e-tests-one-role).
// The given's other whens are lower, revamp_dev's: the `unittest` RPC givens (2–4, 8, 11, 14, 15, 18, 21, 23–27) and the
// `frontend` givens (5, 6, 9, 12, 16, 19 — pages/admin-suppliers/stories/*).
//
// The rules behind the thens (docs/business/supplier/context_decision.md):
//   the-admin-team-manages-every-teams-suppliers   the admin team's Owner and Admin (and the root team's Root and
//                                                  Administrator) add, edit, delete a selling team's supplier and its
//                                                  stores — every write scoped to the team that KEEPS it, which keeps it
//                                                  (an edit never moves it, an add names the team first)
//   the-admin-team-suppliers-prototype-is-accepted the page as drawn: a Suppliers line right after Inventory, the list
//                                                  with its Team column, a row's ⋯ Edit · Manage Stores · Archive ·
//                                                  Delete, Manage Stores a dialog with each store's labelled actions and
//                                                  Add Store at its foot
//
// Ground: ONE admin team with its Owner (beforeAll) — the admin team is the reader, not the subject. Each test seeds its
// own `## seed`: Selling 1 keeping Supplier 1 with Store 1, Selling 2 keeping Supplier 2 (the control row every "gone"
// is read against), every name carrying the test's TAG (`ZM<letter><SUFFIX>`) — the list holds EVERY selling team's
// suppliers, and a search for the tag finds exactly the test's own.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-zm-supplier-pass-1";
const ADMIN_OWNER = `e2ezmown${SUFFIX}`;

const LIST = "/admin-suppliers";

let adminTeam = "";

interface Ground {
  tag: string;
  selling1: { id: string; name: string; code: string };
  selling2: { id: string; name: string; code: string };
  supplier1: { id: string; name: string };
  supplier2: { id: string; name: string };
  store1: { id: string; name: string };
}

/** The test's `## seed`: Selling 1 keeping Supplier 1 (with Store 1), Selling 2 keeping Supplier 2. */
async function ground(letter: string): Promise<Ground> {
  const tag = `ZM${letter}${SUFFIX}`;
  const selling1 = { name: `Selling 1 ${tag}`, code: `${tag}1` };
  const selling2 = { name: `Selling 2 ${tag}`, code: `${tag}2` };
  const s1 = await teamOf("TEAM_TYPE_SELLING", selling1.name, selling1.code);
  const s2 = await teamOf("TEAM_TYPE_SELLING", selling2.name, selling2.code);
  const supplier1 = { id: await supplierIn(s1, `Supplier 1 ${tag}`), name: `Supplier 1 ${tag}` };
  const supplier2 = { id: await supplierIn(s2, `Supplier 2 ${tag}`), name: `Supplier 2 ${tag}` };
  const store1 = { id: await storeOf(s1, supplier1.id, `Store 1 ${tag}`), name: `Store 1 ${tag}` };

  return { tag, selling1: { ...selling1, id: s1 }, selling2: { ...selling2, id: s2 }, supplier1, supplier2, store1 };
}

test.describe.configure({ timeout: 180_000 });

test.beforeAll(async () => {
  adminTeam = await teamOf("TEAM_TYPE_ADMIN", `E2E ZM Admin ${SUFFIX}`, `ZMM${SUFFIX}`);
  await personIn(adminTeam, ADMIN_OWNER, PASSWORD, "ROLE_ADMIN_OWNER");
});

const row = (page: Page, supplierId: string) => page.getByTestId(`admin-supplier-row-${supplierId}`);
/** The list's rows — the table's body rows (the search narrows them to this test's suppliers). */
const rowsOf = (page: Page) => page.getByTestId("admin-suppliers-table").locator("tbody tr");

/** The admin team's list, searched for the test's tag — exactly the test's own suppliers. */
async function openList(page: Page, g: Ground) {
  await page.goto(`${LIST}?q=${encodeURIComponent(g.tag)}`);
  await expect(page.getByTestId("admin-suppliers-page")).toBeVisible();
  await expect(row(page, g.supplier2.id)).toBeVisible();
}

/** A row's ⋯, then one of its items. */
async function rowMenu(page: Page, supplierId: string, item: string) {
  await page.getByTestId(`admin-supplier-actions-${supplierId}`).click();
  const entry = page.getByTestId(`admin-supplier-${item}-${supplierId}`);
  await expect(entry).toBeVisible();
  await entry.click();
}

/** A write's answer — it must be 200 and sent scoped to `teamId` (the team that keeps the supplier, never the admin team). */
async function wrote(answer: Promise<Response>, teamId: string): Promise<Record<string, unknown>> {
  const res = await answer;
  expect(res.status(), `${res.url()} → ${await res.text()}`).toBe(200);
  const sent = res.request().postDataJSON() as Record<string, unknown>;
  expect(String(sent.teamId), "the write is scoped to the team that keeps the supplier").toBe(teamId);

  return (await res.json()) as Record<string, unknown>;
}

const answerOf = (page: Page, method: string) => page.waitForResponse((res) => res.url().endsWith(`/warehouse.${method}`));

/** Manage Stores of `supplierId`, from its row's ⋯ — the dialog. */
async function openManageStores(page: Page, supplierId: string): Promise<Locator> {
  await rowMenu(page, supplierId, "stores");
  const dialog = page.getByTestId("admin-stores-dialog");
  await expect(dialog).toBeVisible();

  return dialog;
}

/** A link of the menu, followed as a person does — retried until the address moves (a click can land mid-load). */
async function follow(page: Page, link: Locator, landed: RegExp) {
  await expect(link).toHaveCount(1);
  await page.waitForLoadState("networkidle");
  await expect(async () => {
    await link.click();
    await expect(page).toHaveURL(landed, { timeout: 5_000 });
  }).toPass({ timeout: 30_000 });
}

// ── given 1 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const C1 = "Supplier 1 kept by Selling 1 · Supplier 2 kept by Selling 2 · Supplier 1 opened from the list";
test.describe(`admin:owner wants to look after every selling team's suppliers (${C1})`, () => {
  test(`admin:owner open menu Suppliers (${C1})`, async ({ page }) => {
    const g = await ground("A");
    await signInAs(page, ADMIN_OWNER, PASSWORD, adminTeam);
    await page.goto("/");
    const sidebar = page.getByTestId("sidebar");
    await expect(sidebar).toBeVisible();

    await test.step("then: Suppliers line in the menu right after Inventory", async () => {
      await expect(sidebar.locator('a[href="/inventory"]')).toHaveText("Inventory");
      // The very next line — a sibling right after Inventory's, nothing between them.
      const next = sidebar.locator(`a[href="/inventory"] + a[href="${LIST}"]`);
      await expect(next).toHaveCount(1);
      await expect(next).toHaveText("Suppliers");
      await expect(sidebar.locator(`a[href="${LIST}"]`), "one Suppliers line").toHaveCount(1);
    });

    // THE WHEN — open menu Suppliers.
    await follow(page, sidebar.locator(`a[href="${LIST}"]`), /\/admin-suppliers(\?|$)/);
    await expect(page.getByTestId("admin-suppliers-page")).toBeVisible();
    await expect(sidebar.locator(`a[href="${LIST}"]`)).toHaveAttribute("aria-current", "page");

    await test.step("then: Supplier 1 and Supplier 2 listed, each with the team that keeps it", async () => {
      // Every selling team's suppliers are on this list — the tag narrows it to this test's two.
      await page.getByTestId("admin-suppliers-search").fill(g.tag);
      await expect(page).toHaveURL(new RegExp(`[?&]q=${g.tag}`));
      await expect(row(page, g.supplier1.id)).toContainText(g.supplier1.name);
      await expect(row(page, g.supplier2.id)).toContainText(g.supplier2.name);
      await expect(rowsOf(page)).toHaveCount(2);
      // The Team column: each supplier with the team that keeps it (TeamItem — its initials, its name, its type).
      await expect(page.getByTestId(`admin-supplier-row-${g.supplier1.id}-team`)).toContainText(g.selling1.name);
      await expect(page.getByTestId(`admin-supplier-row-${g.supplier2.id}-team`)).toContainText(g.selling2.name);
      await expect(page.getByTestId(`admin-supplier-row-${g.supplier1.id}-team`)).not.toContainText(g.selling2.name);
    });

    await test.step("then: Supplier 1 's page names Selling 1 as the team that keeps it", async () => {
      await row(page, g.supplier1.id).getByText(g.supplier1.name).click();
      await expect(page).toHaveURL(new RegExp(`/admin-suppliers/${g.supplier1.id}\\?team=${g.selling1.id}$`));
      await expect(page.getByTestId("admin-supplier-page")).toBeVisible();
      await expect(page.getByTestId("admin-supplier-page-name")).toHaveText(g.supplier1.name);
      await expect(page.getByTestId("admin-supplier-page-team")).toContainText(g.selling1.name);
      // Its Stores tab reads it as the team that keeps it — Store 1 there.
      await expect(page.getByTestId(`channel-row-${g.store1.id}`)).toContainText(g.store1.name);
    });
  });
});

// ── given 7 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const C7 = "Supplier 1 kept by Selling 1 · name changed";
test.describe(`admin:owner wants to keep a selling team's supplier right (${C7})`, () => {
  test(`admin:owner edit supplier (${C7})`, async ({ page }) => {
    const g = await ground("B");
    const renamed = `Supplier 1 renamed ${g.tag}`;
    await signInAs(page, ADMIN_OWNER, PASSWORD, adminTeam);
    await openList(page, g);

    // THE WHEN — edit supplier: the row's ⋯ › Edit, the name changed, Save.
    await rowMenu(page, g.supplier1.id, "edit");
    const form = page.getByTestId("admin-supplier-form");
    await expect(form).toBeVisible();
    await expect(form.getByTestId("admin-supplier-form-team-kept"), "the form names the team that keeps it").toContainText(g.selling1.name);
    await expect(form.getByTestId("admin-supplier-form-name")).toHaveValue(g.supplier1.name);
    await form.getByTestId("admin-supplier-form-name").fill(renamed);
    const answer = answerOf(page, `${SUPPLIERS}/SupplierUpdate`);
    await form.getByTestId("admin-supplier-form-submit").click();
    await wrote(answer, g.selling1.id);
    await expect(form).toBeHidden();

    await test.step("then: new name shown in the list, still with Selling 1", async () => {
      await expect(row(page, g.supplier1.id)).toContainText(renamed);
      await expect(page.getByTestId(`admin-supplier-row-${g.supplier1.id}-team`)).toContainText(g.selling1.name);
      await expect(row(page, g.supplier2.id)).toContainText(g.supplier2.name);
    });

    await test.step("regression: the supplier is still Selling 1's, under its new name (SupplierDetail as Selling 1)", async () => {
      const kept = await supplierAsKept(g.selling1.id, g.supplier1.id);
      expect(kept.name).toBe(renamed);
      expect(id(kept.teamId)).toBe(g.selling1.id);
    });
  });
});

// ── given 10 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const C10 = "selling team: Selling 2 · name: Supplier 3";
test.describe(`admin:owner wants a selling team to buy from a new supplier (${C10})`, () => {
  test(`admin:owner create supplier (${C10})`, async ({ page }) => {
    const g = await ground("C");
    const name = `Supplier 3 ${g.tag}`;
    await signInAs(page, ADMIN_OWNER, PASSWORD, adminTeam);
    await openList(page, g);

    // THE WHEN — create supplier: Add Supplier, Selling 2 picked first, the name, Add.
    await page.getByTestId("admin-supplier-add").click();
    const form = page.getByTestId("admin-supplier-form");
    await expect(form).toBeVisible();
    await expect(form.getByTestId("admin-supplier-form-submit"), "off until a team and a name").toBeDisabled();
    await pickTeam(page, form.getByTestId("admin-supplier-form-team"), g.selling2.code);
    await form.getByTestId("admin-supplier-form-name").fill(name);
    const answer = answerOf(page, `${SUPPLIERS}/SupplierCreate`);
    await form.getByTestId("admin-supplier-form-submit").click();
    const body = await wrote(answer, g.selling2.id);
    const created = body.supplier as Record<string, unknown>;
    const supplier3 = id(created.id);
    expect(id(created.teamId), "kept by Selling 2, not the admin team").toBe(g.selling2.id);
    await expect(form).toBeHidden();

    await test.step("then: Supplier 3 shown in the list with Selling 2", async () => {
      await expect(row(page, supplier3)).toContainText(name);
      await expect(page.getByTestId(`admin-supplier-row-${supplier3}-team`)).toContainText(g.selling2.name);
      await expect(rowsOf(page)).toHaveCount(3);
    });

    await test.step("regression: Selling 2 finds it among its own suppliers", async () => {
      expect(await ownSupplierIds(g.selling2.id)).toContain(supplier3);
    });
  });
});

// ── given 13 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const C13 = "Supplier 1 kept by Selling 1 · named on past restocks of Selling 1";
test.describe(`admin:owner wants a selling team to stop buying from a supplier (${C13})`, () => {
  test(`admin:owner delete supplier (${C13})`, async ({ page }) => {
    const g = await ground("D");
    const at = await warehouseWithRack(`Warehouse 1 ${g.tag}`, `${g.tag}W`);
    await pastRestock(at, g.selling1.id, `${g.tag}P`, g.supplier1.id, g.store1.id);
    await signInAs(page, ADMIN_OWNER, PASSWORD, adminTeam);
    await openList(page, g);
    await expect(row(page, g.supplier1.id)).toBeVisible();

    // THE WHEN — delete supplier: the row's ⋯ › Delete, confirmed.
    await rowMenu(page, g.supplier1.id, "delete");
    await expect(page.getByRole("alertdialog")).toContainText(g.selling1.name);
    const answer = answerOf(page, `${SUPPLIERS}/SupplierDelete`);
    await page.getByTestId("confirm-action").click();
    await wrote(answer, g.selling1.id);

    await test.step("then: gone from the list", async () => {
      await expect(row(page, g.supplier1.id)).toHaveCount(0);
      await expect(row(page, g.supplier2.id), "the control supplier the same search finds").toContainText(g.supplier2.name);
      await expect(rowsOf(page)).toHaveCount(1);
    });

    await test.step("regression: gone from Selling 1's own list too", async () => {
      expect(await ownSupplierIds(g.selling1.id)).not.toContain(g.supplier1.id);
    });
  });
});

// ── given 17 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const C17 = "Supplier 1 kept by Selling 1 · from Manage Stores · new store: Store 2";
test.describe(`admin:owner wants a selling team's supplier to list a new store (${C17})`, () => {
  test(`admin:owner create supplier store (${C17})`, async ({ page }) => {
    const g = await ground("E");
    const name = `Store 2 ${g.tag}`;
    await signInAs(page, ADMIN_OWNER, PASSWORD, adminTeam);
    await openList(page, g);
    const dialog = await openManageStores(page, g.supplier1.id);
    await expect(dialog.getByTestId("admin-stores-of")).toContainText(g.selling1.name);
    await expect(dialog.getByTestId(`admin-store-${g.store1.id}`)).toContainText(g.store1.name);

    // THE WHEN — create supplier store: Add Store at Manage Stores' foot, a marketplace and a name, Save.
    await dialog.getByTestId("admin-stores-add").click();
    await expect(page.getByTestId("submit-channel")).toBeDisabled();
    await page.getByTestId("channel-type").getByTestId("marketplace-select").click();
    await page.getByRole("option", { name: "Shopee" }).click();
    await page.getByTestId("channel-name").fill(name);
    const answer = answerOf(page, `${STORES}/SupplierChannelCreate`);
    await page.getByTestId("submit-channel").click();
    const body = await wrote(answer, g.selling1.id);
    const store2 = id((body.channel as Record<string, unknown>).id);
    await expect(page.getByTestId("submit-channel")).toBeHidden();

    await test.step("then: Store 2 shown in Manage Stores", async () => {
      await expect(dialog.getByTestId(`admin-store-${store2}`)).toContainText(name);
      await expect(dialog.getByTestId(`admin-store-${g.store1.id}`)).toContainText(g.store1.name);
      await expect(dialog.getByTestId("admin-stores-list").locator('[data-testid^="admin-store-"]')).toHaveCount(2);
    });
  });
});

// ── given 20 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const C20 = "Store 1 of Supplier 1 kept by Selling 1 · from Manage Stores · name changed";
test.describe(`admin:owner wants a selling team's supplier store right (${C20})`, () => {
  test(`admin:owner edit supplier store (${C20})`, async ({ page }) => {
    const g = await ground("F");
    const renamed = `Store 1 renamed ${g.tag}`;
    await signInAs(page, ADMIN_OWNER, PASSWORD, adminTeam);
    await openList(page, g);
    const dialog = await openManageStores(page, g.supplier1.id);
    await expect(dialog.getByTestId(`admin-store-${g.store1.id}`)).toContainText(g.store1.name);

    // THE WHEN — edit supplier store: its Edit, the name changed, Save.
    await dialog.getByTestId(`edit-channel-${g.store1.id}`).click();
    await expect(page.getByTestId("channel-name")).toHaveValue(g.store1.name);
    await page.getByTestId("channel-name").fill(renamed);
    const answer = answerOf(page, `${STORES}/SupplierChannelUpdate`);
    await page.getByTestId("submit-channel").click();
    await wrote(answer, g.selling1.id);
    await expect(page.getByTestId("submit-channel")).toBeHidden();

    await test.step("then: new name shown in Manage Stores", async () => {
      await expect(dialog.getByTestId(`admin-store-${g.store1.id}`)).toContainText(renamed);
      await expect(dialog.getByTestId(`admin-store-${g.store1.id}`)).not.toContainText(g.store1.name);
    });
  });
});

// ── given 22 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const C22 = "Store 1 of Supplier 1 kept by Selling 1 · from Manage Stores";
test.describe(`admin:owner wants a store off a selling team's supplier (${C22})`, () => {
  test(`admin:owner delete supplier store (${C22})`, async ({ page }) => {
    const g = await ground("G");
    await signInAs(page, ADMIN_OWNER, PASSWORD, adminTeam);
    await openList(page, g);
    const dialog = await openManageStores(page, g.supplier1.id);
    await expect(dialog.getByTestId(`admin-store-${g.store1.id}`)).toContainText(g.store1.name);

    // THE WHEN — delete supplier store: its Delete, confirmed.
    await dialog.getByTestId(`delete-channel-${g.store1.id}`).click();
    const answer = answerOf(page, `${STORES}/SupplierChannelDelete`);
    await page.getByTestId("confirm-action").click();
    await wrote(answer, g.selling1.id);

    await test.step("then: gone from Manage Stores", async () => {
      await expect(dialog.getByTestId(`admin-store-${g.store1.id}`)).toHaveCount(0);
      // Its only store gone: the dialog says it has none — the list was read again, not left as it was.
      await expect(dialog.getByTestId("admin-stores-none")).toBeVisible();
    });
  });
});
