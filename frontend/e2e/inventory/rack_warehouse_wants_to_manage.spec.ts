import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { signIn } from "../session";

// #129 — Rack management (the physical places inside a warehouse): create / edit / delete.
//
// The Racks menu lives in the Inventories sub-menu and only shows for a WAREHOUSE team, but root
// holds ROLE_ROOT so the rack RPCs are authorised in the root team. We reach the page by its route
// directly — the menu gate is UX only.

const SUFFIX = Date.now().toString().slice(-6);
// Typed as a person might, saved trimmed and lowercase (rack-codes-are-saved-lowercase) — every row, heading and
// action below is found by the code AS SAVED, so a code stored as typed fails here.
const TYPED = ` R${SUFFIX} `;
const CODE = TYPED.trim().toLowerCase();
const NAME = `E2E Rack ${SUFFIX}`;

async function login(page: Page, username: string, password: string) {
  await signIn(page, username, password);
}

async function gotoRacks(page: Page) {
  await page.goto("/inventories/racks");
  // Loaded: the table, or — a warehouse with no racks yet — the hint that says so (an-empty-list-shows-a-hint).
  await expect(page.getByTestId("racks-table").or(page.getByTestId("racks-empty"))).toBeVisible();
}

test.describe.configure({ mode: "serial" });

test("Create: a new rack appears; the code is required", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await gotoRacks(page);

  await page.getByTestId("open-create-rack").click();

  // The code is the rack's identity — Create stays disabled until it is filled. Name and
  // description are optional.
  await expect(page.getByTestId("submit-rack")).toBeDisabled();

  await page.getByTestId("rack-code").fill(TYPED);

  await expect(page.getByTestId("submit-rack")).toBeEnabled();

  await page.getByTestId("rack-name").fill(NAME);
  await page.getByTestId("rack-description").fill("created by e2e");
  await page.getByTestId("submit-rack").click();

  await expect(page.getByTestId(`rack-row-${CODE}`)).toBeVisible();
  await expect(page.getByTestId(`rack-row-${CODE}`)).toContainText(NAME);
  await expect(page.getByTestId(`rack-row-${CODE}`)).toContainText("created by e2e");
});

test("Edit: rename and change the description; both persist", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await gotoRacks(page);

  // Edit is an item of the row's ⋯ (#208).
  await page.getByTestId(`rack-actions-${CODE}`).click();
  await page.getByTestId(`edit-rack-${CODE}`).click();

  // Pre-filled from the row.
  await expect(page.getByTestId("rack-name")).toHaveValue(NAME);

  await page.getByTestId("rack-name").fill(`${NAME} renamed`);
  await page.getByTestId("rack-description").fill("edited by e2e");
  await page.getByTestId("submit-rack").click();

  await expect(page.getByTestId(`rack-row-${CODE}`)).toContainText(`${NAME} renamed`);
  await expect(page.getByTestId(`rack-row-${CODE}`)).toContainText("edited by e2e");
});

// #197 — the rack detail LAYOUT: the name and two header tiles across the top, then vertical tabs
// down the left with their content beside them.
//
// The rack created above is EMPTY, and that is the case worth pinning here: a shelf with nothing on
// it must read as "0 units, never counted" rather than as a broken header or an epoch date. The
// numbers with real goods behind them are covered by the Go tests, which can seed a restock without
// driving six screens to do it.
test("Detail: the header tiles and the three sections under a nav (a-rack-page-is-one-page-of-sections)", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await gotoRacks(page);

  await page.getByTestId(`rack-row-${CODE}`).click();
  await expect(page.getByTestId("rack-detail-page")).toBeVisible();

  // The CODE is the heading — it is what is painted on the shelf, and how a person finds it.
  await expect(page.getByTestId("rack-detail-code")).toHaveText(CODE);

  // An empty shelf is worth nothing and has never been counted. Neither may render as a guess.
  await expect(page.getByTestId("rack-summary-count")).toContainText("0");
  // a-rack-page-leads-with-its-goods (the figures — … the last count): the card is titled *Last stock-take*, so the never
  // counted shelf's figure under it reads *Never*.
  await expect(page.getByTestId("rack-summary-counted")).toContainText("Last stock-take");
  await expect(page.getByTestId("rack-summary-last-counted")).toHaveText("Never");

  // Products leads — it is what somebody standing at the shelf came for — and every section is on the one page; the
  // nav jumps to each.
  await expect(page.getByTestId("rack-products-panel")).toBeVisible();
  await expect(page.getByTestId("rack-detail-empty")).toBeVisible();

  await page.getByTestId("section-nav-info").click();
  await expect(page.getByTestId("rack-info-code")).toHaveText(CODE);

  // Riwayat — every movement, and the Penempatan lens over the same ledger.
  await page.getByTestId("section-nav-history").click();
  await expect(page.getByTestId("rack-history-empty")).toBeVisible();
  await page.getByTestId("rack-history-filter-placement").click();
  await expect(page.getByTestId("rack-history-empty")).toBeVisible();
});

test("Delete: the rack is gone", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await gotoRacks(page);

  await page.getByTestId(`rack-actions-${CODE}`).click();
  await page.getByTestId(`delete-rack-${CODE}`).click();
  await page.getByTestId("confirm-action").click();

  await expect(page.getByTestId(`rack-row-${CODE}`)).toBeHidden();
});
