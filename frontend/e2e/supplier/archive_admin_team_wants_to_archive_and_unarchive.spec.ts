import { expect, test } from "@playwright/test";
import type { Page, Response } from "@playwright/test";
import { signInAs } from "../shared/metric_ground";
import {
  SUPPLIERS,
  STORES,
  archiveSupplier,
  ownSupplierIds,
  personIn,
  storeOf,
  supplierIn,
  teamOf,
} from "../shared/supplier_ground";

// admin:owner archives and unarchives a selling team's supplier and its store from the admin team's Suppliers page —
// docs/acceptances/supplier/archive.md, its admin team's `e2e` givens: 25 (archive supplier), 28 (unarchive supplier), 29
// (archive supplier store, from Manage Stores). The selling team's own givens are
// archive_selling_wants_to_archive_and_unarchive.spec.ts. One test.describe per given, its case in parentheses (the
// given's items joined by ` · `), one `test.step("then: …")` per then, the ONE role the given names
// (e2e-tests-one-role). Lower, revamp_dev's: 26, 30, 31 (`unittest`) and 27 (`frontend` — the confirm names the team:
// pages/admin-suppliers/stories/Archive.stories.tsx).
//
// The rules behind the thens (docs/business/supplier/context_decision.md):
//   the-admin-team-manages-every-teams-suppliers   the admin team writes a selling team's supplier and its stores, each
//                                                  write scoped to the team that KEEPS it — never the admin team's
//   a-supplier-and-its-store-can-be-archived       archive / unarchive on every supplier screen, the admin team's too
//   the-admin-team-suppliers-prototype-is-accepted the admin list's Archive is a page of its own behind an Archive
//                                                  button, listing each archived supplier with its team; Manage Stores
//                                                  folds a supplier's archived stores under its live ones
//
// Ground: ONE admin team with its Owner (beforeAll). Each test seeds its own `## seed`: Selling 1 keeping Supplier 1
// with Store 1 and Store 2, Selling 2 keeping Supplier 2 (the control row), every name carrying the test's TAG
// (`ZV<letter><SUFFIX>`) — the list holds EVERY selling team's suppliers, and a search for the tag finds the test's own.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-zv-supplier-pass-1";
const ADMIN_OWNER = `e2ezvown${SUFFIX}`;

const LIST = "/admin-suppliers";
const ARCHIVE = "/admin-suppliers/archived";

let adminTeam = "";

interface Ground {
  tag: string;
  selling1: { id: string; name: string };
  supplier1: { id: string; name: string };
  supplier2: { id: string; name: string };
  store1: { id: string; name: string };
  store2: { id: string; name: string };
}

/** The test's `## seed`: Selling 1 keeping Supplier 1 (Store 1, Store 2), Selling 2 keeping Supplier 2. */
async function ground(letter: string): Promise<Ground> {
  const tag = `ZV${letter}${SUFFIX}`;
  const selling1 = { id: await teamOf("TEAM_TYPE_SELLING", `Selling 1 ${tag}`, `${tag}1`), name: `Selling 1 ${tag}` };
  const s2 = await teamOf("TEAM_TYPE_SELLING", `Selling 2 ${tag}`, `${tag}2`);
  const supplier1 = { id: await supplierIn(selling1.id, `Supplier 1 ${tag}`), name: `Supplier 1 ${tag}` };
  const supplier2 = { id: await supplierIn(s2, `Supplier 2 ${tag}`), name: `Supplier 2 ${tag}` };
  const store1 = { id: await storeOf(selling1.id, supplier1.id, `Store 1 ${tag}`, "MARKETPLACE_SHOPEE"), name: `Store 1 ${tag}` };
  const store2 = { id: await storeOf(selling1.id, supplier1.id, `Store 2 ${tag}`, "MARKETPLACE_TOKOPEDIA"), name: `Store 2 ${tag}` };

  return { tag, selling1, supplier1, supplier2, store1, store2 };
}

test.describe.configure({ timeout: 180_000 });

test.beforeAll(async () => {
  adminTeam = await teamOf("TEAM_TYPE_ADMIN", `E2E ZV Admin ${SUFFIX}`, `ZVM${SUFFIX}`);
  await personIn(adminTeam, ADMIN_OWNER, PASSWORD, "ROLE_ADMIN_OWNER");
});

const row = (page: Page, supplierId: string) => page.getByTestId(`admin-supplier-row-${supplierId}`);
const answerOf = (page: Page, method: string) => page.waitForResponse((res) => res.url().endsWith(`/warehouse.${method}`));

/** A write's answer — it must be 200, scoped to the team that keeps the supplier (never the admin team). */
async function wrote(answer: Promise<Response>, teamId: string) {
  const res = await answer;
  expect(res.status(), `${res.url()} → ${await res.text()}`).toBe(200);
  expect(String((res.request().postDataJSON() as Record<string, unknown>).teamId), "scoped to the team that keeps it").toBe(teamId);
}

/** A row's ⋯, then one of its items. */
async function rowMenu(page: Page, supplierId: string, item: string) {
  await page.getByTestId(`admin-supplier-actions-${supplierId}`).click();
  const entry = page.getByTestId(`admin-supplier-${item}-${supplierId}`);
  await expect(entry).toBeVisible();
  await entry.click();
}

/** The page's search, given the test's tag — the address keeps it. */
async function search(page: Page, tag: string) {
  await page.getByTestId("admin-suppliers-search").fill(tag);
  await expect(page).toHaveURL(new RegExp(`[?&]q=${tag}`));
}

// ── given 25 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const C25 = "Supplier 1 kept by Selling 1 · Store 1 and Store 2";
test.describe(`admin:owner wants a selling team's supplier out of use for now (${C25})`, () => {
  test(`admin:owner archive supplier (${C25})`, async ({ page }) => {
    const g = await ground("A");
    await signInAs(page, ADMIN_OWNER, PASSWORD, adminTeam);
    await page.goto(`${LIST}?q=${g.tag}`);
    await expect(page.getByTestId("admin-suppliers-page")).toBeVisible();
    await expect(row(page, g.supplier1.id)).toContainText(g.supplier1.name);
    await expect(row(page, g.supplier2.id)).toContainText(g.supplier2.name);

    // THE WHEN — archive supplier: the row's ⋯ › Archive, confirmed.
    await rowMenu(page, g.supplier1.id, "archive");
    const ask = page.getByRole("alertdialog");
    await expect(ask, "the confirm names the supplier and the team that keeps it").toContainText(`${g.supplier1.name}" of ${g.selling1.name}`);
    const answer = answerOf(page, `${SUPPLIERS}/SupplierArchive`);
    await ask.getByTestId("confirm-action").click();
    await wrote(answer, g.selling1.id);

    await test.step("then: gone from the Suppliers list", async () => {
      await expect(row(page, g.supplier1.id)).toHaveCount(0);
      await expect(row(page, g.supplier2.id), "the control supplier the same search finds").toContainText(g.supplier2.name);
    });

    await test.step("then: listed on Supplier Archive with Selling 1", async () => {
      await page.getByTestId("admin-suppliers-open-archive").click();
      await expect(page).toHaveURL(new RegExp(`${ARCHIVE}(\\?|$)`));
      await expect(page.getByTestId("admin-suppliers-archive-page")).toBeVisible();
      await search(page, g.tag);
      await expect(row(page, g.supplier1.id)).toContainText(g.supplier1.name);
      await expect(page.getByTestId(`admin-supplier-row-${g.supplier1.id}-team`)).toContainText(g.selling1.name);
      await expect(row(page, g.supplier2.id), "a live supplier is not on the archive").toHaveCount(0);
    });

    await test.step("regression: moved to Selling 1's own Supplier Archive", async () => {
      expect(await ownSupplierIds(g.selling1.id)).not.toContain(g.supplier1.id);
      expect(await ownSupplierIds(g.selling1.id, true)).toContain(g.supplier1.id);
    });
  });
});

// ── given 28 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const C28 = "Supplier 1 archived, kept by Selling 1 · from Supplier Archive";
test.describe(`admin:owner wants a selling team's supplier back in use (${C28})`, () => {
  test(`admin:owner unarchive supplier (${C28})`, async ({ page }) => {
    const g = await ground("B");
    await archiveSupplier(g.selling1.id, g.supplier1.id);
    await signInAs(page, ADMIN_OWNER, PASSWORD, adminTeam);
    await page.goto(`${ARCHIVE}?q=${g.tag}`);
    await expect(page.getByTestId("admin-suppliers-archive-page")).toBeVisible();
    await expect(row(page, g.supplier1.id)).toContainText(g.supplier1.name);

    // THE WHEN — unarchive supplier: the row's ⋯ › Unarchive — no confirm.
    const answer = answerOf(page, `${SUPPLIERS}/SupplierUnarchive`);
    await rowMenu(page, g.supplier1.id, "unarchive");
    await wrote(answer, g.selling1.id);
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(row(page, g.supplier1.id), "off the archive").toHaveCount(0);

    await test.step("then: back in the Suppliers list", async () => {
      await page.getByTestId("admin-suppliers-archive-back").click();
      await expect(page.getByTestId("admin-suppliers-page")).toBeVisible();
      await search(page, g.tag);
      await expect(row(page, g.supplier1.id)).toContainText(g.supplier1.name);
      await expect(page.getByTestId(`admin-supplier-row-${g.supplier1.id}-team`)).toContainText(g.selling1.name);
      await expect(row(page, g.supplier2.id)).toContainText(g.supplier2.name);
    });
  });
});

// ── given 29 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const C29 = "Store 1 of Supplier 1 kept by Selling 1 · from Manage Stores";
test.describe(`admin:owner wants a selling team's supplier store out of use for now (${C29})`, () => {
  test(`admin:owner archive supplier store (${C29})`, async ({ page }) => {
    const g = await ground("C");
    await signInAs(page, ADMIN_OWNER, PASSWORD, adminTeam);
    await page.goto(`${LIST}?q=${g.tag}`);
    await expect(row(page, g.supplier1.id)).toContainText(g.supplier1.name);
    await rowMenu(page, g.supplier1.id, "stores");
    const dialog = page.getByTestId("admin-stores-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId(`admin-store-${g.store1.id}`)).toContainText(g.store1.name);
    await expect(dialog.getByTestId(`admin-store-${g.store2.id}`)).toContainText(g.store2.name);

    // THE WHEN — archive supplier store: Store 1's Archive in Manage Stores, confirmed.
    await dialog.getByTestId(`archive-channel-${g.store1.id}`).click();
    const ask = page.getByRole("alertdialog");
    await expect(ask).toContainText(g.store1.name);
    const answer = answerOf(page, `${STORES}/SupplierChannelArchive`);
    await ask.getByTestId("confirm-action").click();
    await wrote(answer, g.selling1.id);

    await test.step("then: listed under the archived stores in Manage Stores", async () => {
      await expect(dialog.getByTestId(`admin-store-${g.store1.id}`), "off the live stores").toHaveCount(0);
      await expect(dialog.getByTestId(`admin-store-${g.store2.id}`), "Store 2 stays live").toContainText(g.store2.name);
      const toggle = dialog.getByTestId("admin-stores-archived-toggle");
      await expect(toggle).toContainText("(1)");
      await toggle.click();
      await expect(dialog.getByTestId("admin-stores-archived-list").getByTestId(`archived-store-${g.store1.id}`)).toContainText(g.store1.name);
    });
  });
});
