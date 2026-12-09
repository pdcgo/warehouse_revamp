import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { SUFFIX, login, api } from "../shared/restock_helpers";
import { API_URL } from "../env";

// ── selling:owner wants to clear drafts — the checks behind docs/acceptances/inventory/order.md (## draft) ──────────
//
// ONE given, as ONE role (e2e-tests-one-role): doc 35 (e2e) — (multi drafts selected) / delete draft order, as
// selling:owner: three drafts, two of them ticked, deleted together → `every selected draft removed`.
// Removed — proven by a cheaper test: doc 34 (1 draft, unittest ✅) → A › TestInventoryOrderAcceptance_34_ADeletedDraftLeavesTheDrafts
// (A = backend/services/selling_service/selling_v1/order_acceptance_test.go); and the selling:admin / selling:cs runs
// (who else may act is proven by the Go acceptance tests).
// Seed words → this file's data: Selling 1 = the "E2E Dd Seller" team; its owner is the "Dd selling:owner m" person.
//
// Nothing expires a draft, so deleting is the only way the list is ever cleared (OrderDraftDelete, "several at once").
// "Removed" is read on three layers: the row leaves the list, it stays gone after a reload (the server's list, not the
// screen's memory), and the draft itself answers not_found to its own author (OrderDraftDetail).
//
// ⚠ A draft is its author's (OrderDraftList / OrderDraftDetail narrow to author_user_id) and there is no "New Draft"
// button — every draft comes in from a third-party app pushing with a person's own login. So the owner pushes its
// drafts with ITS OWN token, and its list holds exactly the given's drafts.
test.describe.configure({ timeout: 120_000 });

const PASSWORD = "e2e-acceptance-pass-1";
const OWNER = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "own" } as const;
const SERVICE = "selling.v1.OrderDraftService";
const TEAM_NAME = `E2E Dd Seller ${SUFFIX}`;

// g = which given the person is for: m (multi drafts selected).
const username = (key: string, g: string) => `e2edd${key}${g}${SUFFIX}`;
const ref = (key: string, g: string, n: number) => `E2E-DD-${key}${g}-${n}-${SUFFIX}`;

const ground = {
  team: "",
  // The pushed drafts' ids, by `${key}${g}`.
  drafts: {} as Record<string, string[]>,
};

async function push(page: Page, key: string, g: string, count: number) {
  const ids: string[] = [];
  for (let n = 1; n <= count; n++) {
    const res = await api(page, `${SERVICE}/OrderDraftPush`, {
      teamId: ground.team,
      source: "e2e-scraper",
      externalId: ref(key, g, n),
      customerName: "Budi",
      items: [{ externalSku: "MP-1", externalName: "Kaos Polos Hitam L", quantity: 1, unitPrice: "50000" }],
    });
    ids.push(String(res.draft.id));
  }
  ground.drafts[`${key}${g}`] = ids;
}

// The draft as its author asks for it — the HTTP status only (200 = still there, 404 = not_found).
async function detailStatus(page: Page, draftId: string) {
  return page.evaluate(
    async ([teamId, id, apiUrl]) => {
      const token =
        window.sessionStorage.getItem("warehouse_revamp.token") ??
        window.localStorage.getItem("warehouse_revamp.token");
      const res = await fetch(`${apiUrl}/warehouse.selling.v1.OrderDraftService/OrderDraftDetail`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ teamId, draftId: id }),
      });
      return res.status;
    },
    [ground.team, draftId, API_URL] as const,
  );
}

async function signIn(page: Page, user: string) {
  await login(page, user, PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ground.team);
}

async function openDrafts(page: Page) {
  await page.goto("/outbound/order-drafts");
  await expect(page.getByTestId("team-switcher")).toContainText(TEAM_NAME);
  await expect(page.getByTestId("order-drafts-table")).toBeVisible();
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  const root = await browser.newPage();
  await login(root, ROOT_USERNAME, ROOT_PASSWORD);

  ground.team = String(
    (
      await api(root, "team.v1.TeamService/TeamCreate", {
        name: TEAM_NAME,
        teamCode: `DDR${SUFFIX}`,
        type: "TEAM_TYPE_SELLING",
        ownerUserId: ROOT_USER_ID,
      })
    ).team.id,
  );
  await api(root, "user.v1.UserService/CreateUser", {
    teamId: ground.team,
    username: username(OWNER.key, "m"),
    password: PASSWORD,
    name: `Dd ${OWNER.given} m ${SUFFIX}`,
    role: OWNER.role,
  });
  await root.close();

  // GIVEN — the owner pushes its three drafts with its own login, the way the app does.
  const page = await browser.newPage();
  await login(page, username(OWNER.key, "m"), PASSWORD);
  await push(page, OWNER.key, "m", 3);
  await page.close();
});

test.describe("selling:owner wants to clear drafts (multi drafts selected)", () => {
  test(`${OWNER.given} delete draft order (multi drafts selected)`, async ({ page }) => {
    const ids = ground.drafts[`${OWNER.key}m`];
    const [a, b, kept] = ids;
    const row = (id: string) => page.getByTestId(`draft-row-${id}`);
    const rows = page.locator('[data-testid^="draft-row-"]');

    // GIVEN — the owner's three drafts on its list; two of them ticked, the third left alone.
    await signIn(page, username(OWNER.key, "m"));
    await openDrafts(page);
    for (const id of ids) await expect(row(id)).toBeVisible();
    await expect(rows).toHaveCount(3);
    await page.getByTestId(`select-draft-${a}`).click();
    await page.getByTestId(`select-draft-${b}`).click();
    const bulk = page.getByTestId("delete-selected-drafts");
    await expect(bulk).toHaveText(/Delete 2$/);

    // WHEN — the owner deletes the selection, and confirms.
    await bulk.click();
    await expect(page.getByText("Delete Order Drafts")).toBeVisible();
    await expect(page.getByText(/^Delete 2 draft\(s\)\?/)).toBeVisible();
    await page.getByTestId("confirm-action").click();

    await test.step("then: every selected draft removed", async () => {
      await expect.soft(page.getByText("2 draft(s) deleted")).toBeVisible();
      // Both ticked drafts leave the list; the unticked one stays — only the selection was deleted.
      await expect.soft(row(a)).toHaveCount(0);
      await expect.soft(row(b)).toHaveCount(0);
      await expect.soft(row(kept)).toBeVisible();
      await expect.soft(row(kept)).toContainText(ref(OWNER.key, "m", 3));
      await expect.soft(rows).toHaveCount(1);
      await expect.soft(page.getByTestId("draft-summary-total-value")).toHaveText("1");
      // The selection is spent: no Delete button is left offering the deleted drafts again.
      await expect.soft(bulk).toHaveCount(0);
      // Still so after a reload — the server's list.
      await page.reload();
      await expect(row(kept)).toBeVisible();
      await expect.soft(rows).toHaveCount(1);
      await expect.soft(page.getByText(ref(OWNER.key, "m", 1))).toHaveCount(0);
      await expect.soft(page.getByText(ref(OWNER.key, "m", 2))).toHaveCount(0);
      // And on the server: each deleted draft answers not_found to its author, the kept one is still there.
      expect.soft(await detailStatus(page, a)).toBe(404);
      expect.soft(await detailStatus(page, b)).toBe(404);
      expect.soft(await detailStatus(page, kept)).toBe(200);
    });
  });
});
