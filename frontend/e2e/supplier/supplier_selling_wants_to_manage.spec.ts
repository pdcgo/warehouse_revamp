import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";
import { asRoot, call as callAs, login as loginAs, signInAs } from "../shared/metric_ground";

// Supplier management — the CRUD pass of docs/business/supplier (manage-and-discover-are-two-pages: this is
// the MANAGE page). Create / edit / delete, in the decided shape: a name, a contact, an address and a
// description, with no code (the-supplier-has-no-code) and no city or province
// (no-province-or-city) — against supplier_service, which holds exactly those fields. Delete is soft
// (a-deleted-supplier-is-kept-for-its-figures): the supplier leaves the list, kept for past restocks.
//
// Only a selling team has suppliers (only-a-selling-team-has-suppliers), so the spec makes one — Root as
// its Owner — and works from it. The root team gets no New Supplier.

const SUFFIX = Date.now().toString().slice(-6);
const TEAM_NAME = `E2E Supplier Team ${SUFFIX}`;
const TEAM_CODE = `ST${SUFFIX}`.slice(0, 10);
const NAME = `E2E Supplier ${SUFFIX}`;

async function login(page: Page, username: string, password: string) {
  await signIn(page, username, password);
}

async function call(page: Page, method: string, body: unknown) {
  return page.evaluate(
    async ([m, b, apiUrl]) => {
      const token =
        window.sessionStorage.getItem("warehouse_revamp.token") ??
        window.localStorage.getItem("warehouse_revamp.token");

      const res = await fetch(`${apiUrl}/warehouse.${m as string}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(b),
      });

      return { status: res.status, body: await res.json() };
    },
    [method, body, API_URL] as const,
  );
}

async function useSellingTeam(page: Page) {
  await page.getByTestId("team-switcher").click();
  // Search is per section (the-workspace-searches-one-section) — root owns this team, so it is under My teams.
  await page.getByTestId("team-search-mine").click();
  await page.getByTestId("team-search").fill(TEAM_NAME);
  await page.getByTestId(/^team-option-/).first().click();
  await expect(page.getByTestId("team-switcher")).toContainText(TEAM_NAME);
}

async function gotoSuppliers(page: Page) {
  await page.goto("/inventories/suppliers");
  // The PAGE, not the table: an empty list says so in a sentence, and draws no table (the-suppliers-list-follows-the-screen-rules).
  await expect(page.getByTestId("suppliers-page")).toBeVisible();
}

// A row is keyed by the supplier's id, which the spec does not know — so it is found by its name.
const row = (page: Page, name: string) => page.locator('[data-testid^="supplier-row-"]', { hasText: name });

test.describe.configure({ mode: "serial" });

test("setup: a selling team to keep suppliers in", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = await call(page, "team.v1.TeamService/TeamCreate", {
    name: TEAM_NAME,
    teamCode: TEAM_CODE,
    type: "TEAM_TYPE_SELLING",
    ownerUserId: ROOT_USER_ID,
  });
  expect(team.status).toBe(200);
});

test("Create: a new supplier appears; only the name is required, and there is no code", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await useSellingTeam(page);
  await gotoSuppliers(page);

  await page.getByTestId("open-create-supplier").click();

  // Name is the one required field — Create stays disabled until it is filled.
  await expect(page.getByTestId("submit-supplier")).toBeDisabled();
  await expect(page.getByTestId("supplier-code")).toHaveCount(0);
  await expect(page.getByTestId("supplier-city")).toHaveCount(0);

  await page.getByTestId("supplier-name").fill(NAME);
  await page.getByTestId("supplier-contact").fill("0812-3456-7890");
  await page.getByTestId("supplier-address").fill("Jl. Merdeka 1, Bandung");
  await page.getByTestId("supplier-description").fill("created by e2e");

  await expect(page.getByTestId("submit-supplier")).toBeEnabled();
  await page.getByTestId("submit-supplier").click();

  await expect(row(page, NAME)).toBeVisible();
  await expect(row(page, NAME)).toContainText("Jl. Merdeka 1, Bandung");
});

test("Edit: rename and change the address; both persist", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await useSellingTeam(page);
  await gotoSuppliers(page);

  // Edit is an item of the row's ⋯ (#208) — the ⋯ in the row, the item in its menu.
  await row(page, NAME).getByTestId(/^supplier-actions-/).click();
  await page.getByTestId(/^edit-supplier-/).click();

  // Pre-filled from the row.
  await expect(page.getByTestId("supplier-name")).toHaveValue(NAME);

  await page.getByTestId("supplier-name").fill(`${NAME} renamed`);
  await page.getByTestId("supplier-address").fill("Jl. Sudirman 5, Jakarta");
  await page.getByTestId("submit-supplier").click();

  await expect(row(page, `${NAME} renamed`)).toContainText("Jl. Sudirman 5, Jakarta");
});

test("Delete: the supplier leaves the list", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await useSellingTeam(page);
  await gotoSuppliers(page);

  await row(page, NAME).getByTestId(/^supplier-actions-/).click();
  await page.getByTestId(/^delete-supplier-/).click();
  // Soft, and the dialog says so — past restocks and the figures keep its name.
  await expect(page.getByText(/past restocks and its figures keep its name/)).toBeVisible();
  await page.getByTestId("confirm-action").click();

  await expect(row(page, NAME)).toHaveCount(0);
});

// #159 — customer service READS the suppliers and keeps none: SupplierCreate / Update / Delete take Root, the
// Administrator, the selling Owner and Admin (supplier.proto), and docs/acceptances/supplier/manage.md gives creating,
// editing and deleting a supplier to selling:owner · selling:admin alone — a refused role gets no row there, so this is
// its regression. The page offered the CS New Supplier, Edit and Delete, which the server then refused.
test("regression (#159): customer service sees the suppliers with no New Supplier, Edit or Delete, and the server refuses its create", async ({
  page,
}) => {
  const team = String(
    (
      await asRoot("team.v1.TeamService/TeamCreate", {
        name: `E2E Supplier CS ${SUFFIX}`,
        teamCode: `SUPC${SUFFIX}`,
        type: "TEAM_TYPE_SELLING",
        ownerUserId: ROOT_USER_ID,
      })
    ).team.id,
  );
  const supplier = String(
    (await asRoot("supplier.v1.SupplierService/SupplierCreate", { teamId: team, name: `E2E Supplier CS kept ${SUFFIX}` })).supplier.id,
  );
  const username = `e2esupcs${SUFFIX}`;
  const password = "e2e-supplier-cs-pass-1";
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: team,
    username,
    password,
    name: `Supplier CS ${SUFFIX}`,
    role: "ROLE_SELLING_CS",
  });

  await signInAs(page, username, password, team);
  await gotoSuppliers(page);
  // The list reads for the CS — its supplier is on it …
  await expect(page.getByTestId(`supplier-row-${supplier}`)).toBeVisible();
  // … with nothing to write: no New Supplier, no ⋯ on its row and so no Edit or Delete (#208: they are its items).
  await expect(page.getByTestId("open-create-supplier")).toHaveCount(0);
  await expect(page.getByTestId("open-create-supplier-empty")).toHaveCount(0);
  await expect(page.getByTestId(`supplier-actions-${supplier}`)).toHaveCount(0);
  await expect(page.getByTestId(`edit-supplier-${supplier}`)).toHaveCount(0);
  await expect(page.getByTestId(`delete-supplier-${supplier}`)).toHaveCount(0);

  // The server, under the CS's own token: SupplierCreate is refused, and nothing was made.
  const token = await loginAs(username, password);
  const refused = await callAs(token, "supplier.v1.SupplierService/SupplierCreate", {
    teamId: team,
    name: `E2E Supplier CS refused ${SUFFIX}`,
  }).then(
    () => "created",
    (e: Error) => e.message,
  );
  expect(refused).toMatch(/permission_denied/);
  await page.reload();
  await expect(page.getByTestId(`supplier-row-${supplier}`)).toBeVisible();
  await expect(page.locator('[data-testid^="supplier-row-"]', { hasText: "refused" })).toHaveCount(0);
});

// #160 — the supplier's own PAGE offers the CS none of the writes either: no Edit / Delete beside the name, no Add Store
// (an empty store list too), no store's Edit / Delete. SupplierUpdate / Delete and SupplierChannelCreate / Update /
// Delete take the selling Owner and Admin alone (supplier.proto, supplier_channel.proto; docs/acceptances/supplier/
// manage.md gives the writes to selling:owner · selling:admin, the-supplier-lists-only-its-online-stores: "the selling
// Owner and Admin write, the whole team reads"). The CS still reads the supplier, its stores with their Sold / Ready,
// the tab's Export, the warehouse chips and the Statistics tab. An Admin of the same team, on the same page, keeps
// every write — the positive control, so the absences above are not a page that drew nothing.
test("regression (#160): on a supplier's page customer service reads the stores with no Edit, Delete or Add Store — the admin keeps them", async ({
  page,
  browser,
}) => {
  const NAME_160 = `E2E Supplier Page ${SUFFIX}`;
  const team = String(
    (
      await asRoot("team.v1.TeamService/TeamCreate", {
        name: `E2E Supplier Page Team ${SUFFIX}`,
        teamCode: `SUPD${SUFFIX}`,
        type: "TEAM_TYPE_SELLING",
        ownerUserId: ROOT_USER_ID,
      })
    ).team.id,
  );
  const supplier = String((await asRoot("supplier.v1.SupplierService/SupplierCreate", { teamId: team, name: NAME_160 })).supplier.id);
  const bare = String(
    (await asRoot("supplier.v1.SupplierService/SupplierCreate", { teamId: team, name: `E2E Supplier Page bare ${SUFFIX}` })).supplier.id,
  );
  const store = String(
    (
      await asRoot("supplier.v1.SupplierChannelService/SupplierChannelCreate", {
        teamId: team,
        supplierId: supplier,
        channelType: "MARKETPLACE_SHOPEE",
        name: `E2E Toko Page ${SUFFIX}`,
      })
    ).channel.id,
  );
  const cs = { username: `e2esupdcs${SUFFIX}`, password: "e2e-supplier-page-cs-1" };
  const admin = { username: `e2esupdad${SUFFIX}`, password: "e2e-supplier-page-ad-1" };
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: team,
    username: cs.username,
    password: cs.password,
    name: `Supplier Page CS ${SUFFIX}`,
    role: "ROLE_SELLING_CS",
  });
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: team,
    username: admin.username,
    password: admin.password,
    name: `Supplier Page Admin ${SUFFIX}`,
    role: "ROLE_SELLING_ADMIN",
  });

  // The CS on the supplier's page — everything to read is there …
  await signInAs(page, cs.username, cs.password, team);
  await page.goto(`/inventories/suppliers/${supplier}`);
  await expect(page.getByTestId("supplier-detail-name")).toHaveText(NAME_160);
  await expect(page.getByTestId(`channel-row-${store}`)).toBeVisible();
  await expect(page.getByTestId(`channel-sold-${store}`)).toBeVisible();
  await expect(page.getByTestId(`channel-ready-${store}`)).toBeVisible();
  await expect(page.getByTestId("channels-export")).toBeVisible();
  await expect(page.getByTestId("supplier-warehouses")).toBeVisible();
  // … and nothing to write: no Edit / Delete by the name, no Add Store, no store's Edit / Delete.
  await expect(page.getByTestId("supplier-detail-edit")).toHaveCount(0);
  await expect(page.getByTestId("supplier-detail-delete")).toHaveCount(0);
  await expect(page.getByTestId("add-channel")).toHaveCount(0);
  await expect(page.getByTestId(`edit-channel-${store}`)).toHaveCount(0);
  await expect(page.getByTestId(`delete-channel-${store}`)).toHaveCount(0);
  // The Statistics tab still opens for it.
  await page.getByTestId("supplier-tab-statistics").click();
  await expect(page.getByTestId("supplier-tab-statistics")).toHaveAttribute("aria-selected", "true");

  // A supplier with no store yet: the empty list offers the CS no Add Store either.
  await page.goto(`/inventories/suppliers/${bare}`);
  await expect(page.getByTestId("supplier-detail-name")).toHaveText(`E2E Supplier Page bare ${SUFFIX}`);
  await expect(page.getByTestId("channels-empty")).toBeVisible();
  await expect(page.getByTestId("add-channel-empty")).toHaveCount(0);
  await expect(page.getByTestId("add-channel")).toHaveCount(0);

  // The server, under the CS's own token: a store's create is refused, and the page still lists only the one store.
  const csToken = await loginAs(cs.username, cs.password);
  const refused = await callAs(csToken, "supplier.v1.SupplierChannelService/SupplierChannelCreate", {
    teamId: team,
    supplierId: supplier,
    channelType: "MARKETPLACE_TOKOPEDIA",
    name: `E2E Toko Page refused ${SUFFIX}`,
  }).then(
    () => "created",
    (e: Error) => e.message,
  );
  expect(refused).toMatch(/permission_denied/);
  await page.goto(`/inventories/suppliers/${supplier}`);
  await expect(page.getByTestId(`channel-row-${store}`)).toBeVisible();
  await expect(page.locator('[data-testid^="channel-row-"]')).toHaveCount(1);

  // The positive control — the Admin of the same team, on the same two pages, keeps every write.
  const adminPage = await browser.newPage();
  await signInAs(adminPage, admin.username, admin.password, team);
  await adminPage.goto(`/inventories/suppliers/${supplier}`);
  await expect(adminPage.getByTestId(`channel-row-${store}`)).toBeVisible();
  await expect(adminPage.getByTestId("supplier-detail-edit")).toBeVisible();
  await expect(adminPage.getByTestId("supplier-detail-delete")).toBeVisible();
  await expect(adminPage.getByTestId("add-channel")).toBeVisible();
  await expect(adminPage.getByTestId(`edit-channel-${store}`)).toBeVisible();
  await expect(adminPage.getByTestId(`delete-channel-${store}`)).toBeVisible();
  await adminPage.goto(`/inventories/suppliers/${bare}`);
  await expect(adminPage.getByTestId("add-channel-empty")).toBeVisible();
  await adminPage.close();
});
