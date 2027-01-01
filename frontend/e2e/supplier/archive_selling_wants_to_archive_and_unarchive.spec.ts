import { expect, test } from "@playwright/test";
import type { Page, Response } from "@playwright/test";
import { signInAs } from "../shared/metric_ground";
import {
  SUPPLIERS,
  STORES,
  archiveStore,
  archiveSupplier,
  ownSupplierIds,
  pastRestock,
  personIn,
  storeOf,
  supplierAsKept,
  supplierIn,
  teamOf,
  warehouseWithRack,
} from "../shared/supplier_ground";

// selling:owner archives and unarchives its supplier and a supplier's store — docs/acceptances/supplier/archive.md, its
// selling team's `e2e` givens: 1 (archive supplier), 11 (unarchive supplier), 15 (archive supplier store), 20 (unarchive
// supplier store), 23 (delete supplier, an archived one). The admin team's givens (25, 28, 29) are
// archive_admin_team_wants_to_archive_and_unarchive.spec.ts. An acceptance has no test file of its own
// (docs/acceptances/guide.md): one test.describe per given, its case in parentheses (the given's items joined by ` · `),
// one `test.step("then: …")` per then, and an `e2e` given runs as its ONE role (e2e-tests-one-role). The rest is lower,
// revamp_dev's: the `unittest` RPC givens (2–4, 7–10, 12, 13, 16–18, 21, 24) — and #571's server-side checks in
// supplier_selling_wants_to_archive_a_supplier_and_its_stores.spec.ts — and the `frontend` givens (5, 6, 14, 19, 22 —
// pages/suppliers/stories/Archive.stories.tsx, pages/supplier-detail/stories/{Archive,StoreArchive}.stories.tsx).
//
// The rules behind the thens (docs/business/supplier/context_decision.md):
//   a-supplier-and-its-store-can-be-archived       an archived supplier leaves My Supplier and waits on Supplier Archive,
//                                                  a page of its own behind an Archive button; unarchived it comes back
//                                                  with exactly the stores that were live; an archived store leaves the
//                                                  Stores tab's live stores and sits in the fold under them; delete stays
//                                                  as it is
//   the-admin-team-suppliers-prototype-is-accepted Archive confirms, unarchive does not (a toast); a store's Archive is a
//                                                  labelled button between Edit and Delete
//
// Ground: each test seeds its own `## seed` in a team of its own — Selling 1 (its Owner signs in) keeping Supplier 1 with
// Store 1 and Store 2 — every name carrying the test's TAG (`ZA<letter><SUFFIX>`). "Named on a past restock" is a
// restock of Selling 1 naming it, raised, arrived and accepted in Warehouse 1 (its figures reach the Supplier Report).

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-za-supplier-pass-1";

const MY_SUPPLIER = "/inventories/suppliers";
const ARCHIVE = "/inventories/suppliers/archived";

interface Ground {
  tag: string;
  owner: string;
  selling1: string;
  supplier1: { id: string; name: string };
  store1: { id: string; name: string };
  store2: { id: string; name: string };
}

/** The test's `## seed`: Selling 1 and its Owner, Supplier 1 with Store 1 and Store 2. */
async function ground(letter: string): Promise<Ground> {
  const tag = `ZA${letter}${SUFFIX}`;
  const selling1 = await teamOf("TEAM_TYPE_SELLING", `Selling 1 ${tag}`, `${tag}1`);
  const owner = `e2eza${letter.toLowerCase()}own${SUFFIX}`;
  await personIn(selling1, owner, PASSWORD, "ROLE_SELLING_OWNER");
  const supplier1 = { id: await supplierIn(selling1, `Supplier 1 ${tag}`), name: `Supplier 1 ${tag}` };
  const store1 = { id: await storeOf(selling1, supplier1.id, `Store 1 ${tag}`, "MARKETPLACE_SHOPEE"), name: `Store 1 ${tag}` };
  const store2 = { id: await storeOf(selling1, supplier1.id, `Store 2 ${tag}`, "MARKETPLACE_TOKOPEDIA"), name: `Store 2 ${tag}` };

  return { tag, owner, selling1, supplier1, store1, store2 };
}

/** A past restock of Selling 1 naming Supplier 1 (and `storeId`), accepted in Warehouse 1. */
async function namedOnAPastRestock(g: Ground, storeId?: string) {
  const at = await warehouseWithRack(`Warehouse 1 ${g.tag}`, `${g.tag}W`);
  await pastRestock(at, g.selling1, `${g.tag}P`, g.supplier1.id, storeId);
}

test.describe.configure({ timeout: 180_000 });

const myRow = (page: Page, supplierId: string) => page.getByTestId(`supplier-row-${supplierId}`);
const answerOf = (page: Page, method: string) => page.waitForResponse((res) => res.url().endsWith(`/warehouse.${method}`));

/** A write's answer — it must be 200, scoped to the team that keeps the supplier. */
async function wrote(answer: Promise<Response>, teamId: string) {
  const res = await answer;
  expect(res.status(), `${res.url()} → ${await res.text()}`).toBe(200);
  expect(String((res.request().postDataJSON() as Record<string, unknown>).teamId)).toBe(teamId);
}

/** A row's ⋯ on My Supplier or its Archive, then one of its items. */
async function rowMenu(page: Page, supplierId: string, item: string) {
  await page.getByTestId(`supplier-actions-${supplierId}`).click();
  const entry = page.getByTestId(`${item}-supplier-${supplierId}`);
  await expect(entry).toBeVisible();
  await entry.click();
}

/** The supplier's page, opened from its My Supplier row — on its Stores tab. */
async function openSupplierPage(page: Page, g: Ground) {
  await page.goto(MY_SUPPLIER);
  await myRow(page, g.supplier1.id).getByText(g.supplier1.name).click();
  await expect(page).toHaveURL(new RegExp(`/inventories/suppliers/${g.supplier1.id}(\\?|$)`));
  await expect(page.getByTestId("supplier-detail-name")).toHaveText(g.supplier1.name);
  await expect(page.getByTestId("supplier-tab-channels")).toHaveAttribute("aria-selected", "true");
}

// ── given 1 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const C1 = "Supplier 1 with Store 1 and Store 2 · named on a past restock of Selling 1 · its figures on the Supplier Report";
test.describe(`selling:owner wants to stop buying from a supplier for now (${C1})`, () => {
  test(`selling:owner archive supplier (${C1})`, async ({ page }) => {
    const g = await ground("A");
    await namedOnAPastRestock(g, g.store1.id);
    await signInAs(page, g.owner, PASSWORD, g.selling1);
    await page.goto(MY_SUPPLIER);
    await expect(page.getByTestId("suppliers-page")).toBeVisible();
    await expect(myRow(page, g.supplier1.id)).toContainText(g.supplier1.name);

    // THE WHEN — archive supplier: the row's ⋯ › Archive, confirmed.
    await rowMenu(page, g.supplier1.id, "archive");
    const ask = page.getByRole("alertdialog");
    await expect(ask).toContainText(g.supplier1.name);
    const answer = answerOf(page, `${SUPPLIERS}/SupplierArchive`);
    await ask.getByTestId("confirm-action").click();
    await wrote(answer, g.selling1);

    await test.step("then: gone from My Supplier", async () => {
      await expect(myRow(page, g.supplier1.id)).toHaveCount(0);
      // Its only supplier gone: the list says it has none — read again, not left as it was.
      await expect(page.getByTestId("suppliers-empty")).toBeVisible();
    });

    await test.step("then: listed on Supplier Archive", async () => {
      await page.getByTestId("open-archived-suppliers").click();
      await expect(page).toHaveURL(new RegExp(`${ARCHIVE}(\\?|$)`));
      await expect(page.getByTestId("suppliers-archive-page")).toBeVisible();
      await expect(myRow(page, g.supplier1.id)).toContainText(g.supplier1.name);
    });

    await test.step("regression: the past restock still names it — its page reads it, archived", async () => {
      const kept = await supplierAsKept(g.selling1, g.supplier1.id);
      expect(kept.name).toBe(g.supplier1.name);
      expect(kept.archived).toBe(true);
    });
  });
});

// ── given 11 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const C11 = "Supplier 1 archived · Store 1 live · Store 2 archived before it · from Supplier Archive";
test.describe(`selling:owner wants to buy from an archived supplier again (${C11})`, () => {
  test(`selling:owner unarchive supplier (${C11})`, async ({ page }) => {
    const g = await ground("B");
    await archiveStore(g.selling1, g.store2.id);
    await archiveSupplier(g.selling1, g.supplier1.id);
    await signInAs(page, g.owner, PASSWORD, g.selling1);
    await page.goto(ARCHIVE);
    await expect(page.getByTestId("suppliers-archive-page")).toBeVisible();
    await expect(myRow(page, g.supplier1.id)).toContainText(g.supplier1.name);

    // THE WHEN — unarchive supplier: the row's ⋯ › Unarchive — no confirm.
    const answer = answerOf(page, `${SUPPLIERS}/SupplierUnarchive`);
    await rowMenu(page, g.supplier1.id, "unarchive");
    await wrote(answer, g.selling1);
    await expect(page.getByRole("alertdialog")).toHaveCount(0);

    await test.step("then: back in My Supplier", async () => {
      await page.getByTestId("suppliers-archive-back").click();
      await expect(page.getByTestId("suppliers-page")).toBeVisible();
      await expect(myRow(page, g.supplier1.id)).toContainText(g.supplier1.name);
    });

    await test.step("then: gone from Supplier Archive", async () => {
      await page.getByTestId("open-archived-suppliers").click();
      await expect(page.getByTestId("suppliers-archive-page")).toBeVisible();
      await expect(page.getByTestId("suppliers-archive-empty")).toBeVisible();
      await expect(myRow(page, g.supplier1.id)).toHaveCount(0);
    });

    await test.step("regression: it came back with exactly the stores that were live — Store 1 live, Store 2 still in the fold", async () => {
      await openSupplierPage(page, g);
      await expect(page.getByTestId(`channel-row-${g.store1.id}`)).toContainText(g.store1.name);
      await expect(page.getByTestId(`channel-row-${g.store2.id}`)).toHaveCount(0);
      await expect(page.getByTestId("archived-stores-toggle")).toContainText("(1)");
    });
  });
});

// ── given 15 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const C15 = "Supplier 1 with Store 1 and Store 2 · Store 1 named on a past restock line";
test.describe(`selling:owner wants to stop buying from one of a supplier's stores (${C15})`, () => {
  test(`selling:owner archive supplier store (${C15})`, async ({ page }) => {
    const g = await ground("C");
    await namedOnAPastRestock(g, g.store1.id);
    await signInAs(page, g.owner, PASSWORD, g.selling1);
    await openSupplierPage(page, g);
    await expect(page.getByTestId(`channel-row-${g.store1.id}`)).toContainText(g.store1.name);
    await expect(page.getByTestId("archived-stores"), "no fold while no store is archived").toHaveCount(0);

    // THE WHEN — archive supplier store: Store 1's Archive, confirmed.
    await page.getByTestId(`archive-channel-${g.store1.id}`).click();
    const ask = page.getByRole("alertdialog");
    await expect(ask).toContainText(g.store1.name);
    const answer = answerOf(page, `${STORES}/SupplierChannelArchive`);
    await ask.getByTestId("confirm-action").click();
    await wrote(answer, g.selling1);

    await test.step("then: gone from the Stores tab's live stores", async () => {
      await expect(page.getByTestId(`channel-row-${g.store1.id}`)).toHaveCount(0);
      await expect(page.getByTestId(`channel-row-${g.store2.id}`), "Store 2 stays live").toContainText(g.store2.name);
    });

    await test.step("then: listed under its archived stores", async () => {
      const toggle = page.getByTestId("archived-stores-toggle");
      await expect(toggle).toContainText("(1)");
      await expect(page.getByTestId("archived-stores-list"), "the fold is closed until opened").toHaveCount(0);
      await toggle.click();
      await expect(page.getByTestId(`archived-store-${g.store1.id}`)).toContainText(g.store1.name);
      await expect(page.getByTestId(`archived-store-${g.store1.id}-badge`)).toBeVisible();
      await expect(page.getByTestId(`archived-store-${g.store2.id}`)).toHaveCount(0);
    });
  });
});

// ── given 20 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const C20 = "Store 1 archived · Supplier 1 live";
test.describe(`selling:owner wants to buy from an archived store again (${C20})`, () => {
  test(`selling:owner unarchive supplier store (${C20})`, async ({ page }) => {
    const g = await ground("D");
    await archiveStore(g.selling1, g.store1.id);
    await signInAs(page, g.owner, PASSWORD, g.selling1);
    await openSupplierPage(page, g);
    await expect(page.getByTestId(`channel-row-${g.store1.id}`)).toHaveCount(0);
    await page.getByTestId("archived-stores-toggle").click();
    await expect(page.getByTestId(`archived-store-${g.store1.id}`)).toContainText(g.store1.name);

    // THE WHEN — unarchive supplier store: its Unarchive in the fold — no confirm.
    const answer = answerOf(page, `${STORES}/SupplierChannelUnarchive`);
    await page.getByTestId(`unarchive-store-${g.store1.id}`).click();
    await wrote(answer, g.selling1);

    await test.step("then: back among the Stores tab's live stores", async () => {
      await expect(page.getByTestId(`channel-row-${g.store1.id}`)).toContainText(g.store1.name);
      await expect(page.getByTestId(`channel-row-${g.store2.id}`)).toContainText(g.store2.name);
      // Its only archived store back: the fold goes.
      await expect(page.getByTestId("archived-stores")).toHaveCount(0);
    });
  });
});

// ── given 23 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const C23 = "Supplier 1 archived";
test.describe(`selling:owner wants to remove an archived supplier (${C23})`, () => {
  test(`selling:owner delete supplier (${C23})`, async ({ page }) => {
    const g = await ground("E");
    await archiveSupplier(g.selling1, g.supplier1.id);
    await signInAs(page, g.owner, PASSWORD, g.selling1);
    await page.goto(ARCHIVE);
    await expect(page.getByTestId("suppliers-archive-page")).toBeVisible();
    await expect(myRow(page, g.supplier1.id)).toContainText(g.supplier1.name);

    // THE WHEN — delete supplier: the row's ⋯ › Delete, confirmed.
    await rowMenu(page, g.supplier1.id, "delete");
    const ask = page.getByRole("alertdialog");
    await expect(ask).toContainText(g.supplier1.name);
    const answer = answerOf(page, `${SUPPLIERS}/SupplierDelete`);
    await ask.getByTestId("confirm-action").click();
    await wrote(answer, g.selling1);

    await test.step("then: gone from Supplier Archive", async () => {
      await expect(myRow(page, g.supplier1.id)).toHaveCount(0);
      await expect(page.getByTestId("suppliers-archive-empty")).toBeVisible();
    });

    await test.step("regression: not back in My Supplier either — deleted, not unarchived", async () => {
      expect(await ownSupplierIds(g.selling1)).not.toContain(g.supplier1.id);
      expect(await ownSupplierIds(g.selling1, true)).not.toContain(g.supplier1.id);
    });
  });
});
