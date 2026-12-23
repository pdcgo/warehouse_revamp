import { expect, test } from "@playwright/test";
import type { Browser, Locator, Page, Request } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { SUFFIX, login, api, tick } from "../shared/restock_helpers";
import { pickTeam } from "../shared/pickers";

// selling wants to restock with nothing set up to pick from — docs/acceptances/inventory/restock.md givens 15–19 of
// *create restock* (#144). Split from restock_selling_wants_to_raise.spec.ts, the same WHEN's spec, to keep each file
// under the ~450 s a spec may take alone (the two together ran 321 s, and 549 s on a loaded machine). Self-contained:
// each given's describe seeds its own ground in beforeAll.

// ── #144 — THE FORM'S HELPERS POINT TO WHAT IS MISSING (create restock, givens 15–19) ───────────────────────────────────
//
// docs/acceptances/inventory/restock.md givens 15–19, behind restock_decision.md's
// the-supplier-popup-points-to-create-supplier-when-none-exists, the-account-box-points-to-the-accounts-page and
// a-helper-link-opens-a-new-tab, and the 🔄 on the-checks-run-products-warehouse-account-resi (a supplier is optional —
// given 15's *restock created without a supplier*). Every given and role is a selling team of its OWN — the account box
// and the supplier list are read per team — holding one product, with a warehouse of the given's own to restock into. The
// person signs in through the form and opens the restock form from the list's own door.
//
// THE POPUP'S TWO TABS (#191 — the-supplier-popup-has-my-supplier-and-other-supplier-tabs,
// the-my-supplier-tab-links-to-create-supplier-when-empty): My Supplier reads the team's own suppliers (SupplierList scope
// OWN), Other Supplier every other team's (scope OTHER_TEAMS). An EMPTY My Supplier (nothing typed) carries the Create
// Supplier helper whether or not other teams keep suppliers; Other Supplier never does. With none of its own while other
// teams keep some the popup opens on Other Supplier (given 16), with nothing anywhere on My Supplier (given 15).
//
// ⚠ GIVEN 15's EMPTINESS IS STUBBED. Each given's team is new, so My Supplier is empty for real; but Other Supplier lists
// every other team's suppliers and the run's database is shared: the global setup and the other specs of the batch make
// suppliers, so "no supplier in any team" cannot be made real. For the given's part the popup's OTHER_TEAMS read (and any
// EVERY_TEAM read) is answered EMPTY by `page.route` (the RPC's own JSON: no items, no ids, a page of 0) and let go before
// the person comes back to the form, so the supplier made in the new tab is read for real.
//
// BACK ON THE FORM (a-helper-link-opens-a-new-tab): the helper opens its page in a NEW TAB, and the popup's My Supplier
// reads again on `visibilitychange` while it is still empty — Other Supplier does not (api/rereadOnReturn.ts —
// TanStack's focusManager listens for it on window). `backOnTheForm` closes the tab and brings the form's page to the
// front; when headless Chromium sends no visibilitychange for that (the form's page never went hidden), it fires the
// event the browser would fire — at document, bubbling — and records which of the two it needed in the test's
// annotations.
//
// #247 — ANY ACTIVE ACCOUNT PAYS (docs/business/financial_account/context_decision.md#any-active-account-pays, owner
// 2026-12-04): the operational mark is dropped. Paid from offers every ACTIVE account of the team and the server takes
// any of them — an archived one, the team's `unknown` one and another team's are refused (FailedPrecondition "… is
// archived — it is not one of the team's active accounts", "… has no bank named yet — it is …"). The account box keeps
// only its no-account-at-all half: *No account yet — create one.* with the link for the owner and admin, *Ask your owner
// or admin…* with none for CS; its *none marked operational* half is gone (restock_decision.md#the-account-box-points-
// to-the-accounts-page 🔄). So no ground marks an account any more. restock.md given 33 (`Account 1` … `Account 4`,
// none operational) is a CONFLICT: each of its thens is its own selling:owner test.fail, dying in its then: step. What is
// built is checked under `regression: … (#247)` titles the marker cannot match: four accounts nobody marked all offered,
// no box, a restock raised from one; RestockRequestCreate over an active unmarked, an archived and the team's `unknown`
// account; CS with no account at all told to ask (given 35's "no operational account" now misleads).
const H_PASSWORD = "e2e-rs144-pass-1";
type HelpRole = { given: string; role: string; key: string; letter: string };
const H_OWNER: HelpRole = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "own", letter: "O" };
const H_CS: HelpRole = { given: "selling:cs", role: "ROLE_SELLING_CS", key: "cs", letter: "C" };

// The givens' cases (restock.md givens 28, 30, 31), as the marking script strips them (acceptance_mark.py case_of: the
// given's list items joined by " · ", a `<code>` tag read as a space — `<code>Selling 2</code>'s` → "Selling 2 's").
const C15 = "Product 1 · Warehouse 1 · Account 1 operational · no supplier in any team";
const C16 = "Product 1 · Warehouse 1 · Account 1 operational · other teams have suppliers: Supplier 1 is Selling 2 's · none of its own";
const C17 = "Product 1 · Warehouse 1 · no account";
// restock.md given 33's case as the marker strips it (acceptance_mark.py case_of: `<code>Account 4</code>,` → "Account 4 ,").
const C33 = "Product 1 · Warehouse 1 · Account 1 … Account 4 , none operational";
// The conflict's reason (the brief's test.fail wording).
const CONFLICT_247 =
  "conflict: any-active-account-pays — the operational mark is dropped (owner, 2026-12-04, #247): every active account is offered on the form and the account box shows only when the team has no account at all, so there is no mark to make and no link to follow; restock.md given 33's thens are the owner's / hfrada's to reword";

const SUPPLIER_LIST = "**/warehouse.supplier.v1.SupplierService/SupplierList";
const ACCOUNTS = "financial_account.v1.FinancialAccountService";
// The popup's tabs' scopes, as the SupplierList request names them.
const MINE_SCOPE = "SUPPLIER_LIST_SCOPE_OWN";
const OTHERS_SCOPE = "SUPPLIER_LIST_SCOPE_OTHER_TEAMS";

type HelpAccount = { id: string; name: string };
type HelpTeam = {
  team: string;
  name: string;
  user: string;
  product: string;
  productId: string;
  productCode: string;
  accounts: HelpAccount[];
};
type HelpGround = { whCode: string; whId: string; teams: Record<string, HelpTeam> };

// A team code is at most 10 characters: "VH", the given's letter (15 A … 19 E; D given 33's conflict, F and G the #247
// regressions), the role's letter (W the warehouse, V another team, S G's shop), the 6-digit SUFFIX — no other SUFFIX
// importer's codes start "VH".
const helpCode = (g: string, letter: string) => `VH${g}${letter}${SUFFIX}`;
const helpToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

// An account of `teamId`, opened today (Rp 1.000.000 unless `opening` says otherwise), with the caller's token — root's
// in a ground, the role's in the helper's tab.
async function helpAccount(page: Page, teamId: string, name: string, accountNumber: string, opening = 1_000_000): Promise<string> {
  const made = await api(page, `${ACCOUNTS}/FinancialAccountCreate`, {
    teamId,
    type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
    provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
    name,
    holderName: "E2E",
    accountNumber,
    openingBalance: opening,
    openingOn: helpToday(),
  });

  return String(made.account.id);
}

// The given's ground (root, once per given): its warehouse and, per role, a selling team with the role's person, one
// product and `accounts` active accounts — none of them marked (any-active-account-pays: nothing marks one any more).
async function helpGround(browser: Browser, g: string, roles: HelpRole[], accounts: number): Promise<HelpGround> {
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string) =>
    String((await api(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
  const whCode = helpCode(g, "W");
  const whId = await team(`E2E RS144 Warehouse ${g} ${SUFFIX}`, whCode, "TEAM_TYPE_WAREHOUSE");
  const category = await api(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E RS144 Cat ${g} ${SUFFIX}` });

  const teams: Record<string, HelpTeam> = {};
  for (const r of roles) {
    const name = `E2E RS144 Seller ${g}${r.letter} ${SUFFIX}`;
    const teamId = await team(name, helpCode(g, r.letter), "TEAM_TYPE_SELLING");
    const user = `e2ers144${g.toLowerCase()}${r.key}${SUFFIX}`;
    await api(page, "user.v1.UserService/CreateUser", { teamId, username: user, password: H_PASSWORD, name: user, role: r.role });

    const product = `VH${g}${r.letter}P${SUFFIX}`;
    const made = await api(page, "product.v1.ProductService/ProductCreate", {
      teamId,
      productCodePart: product,
      name: `E2E ${product}`,
      categoryId: category.category.id,
    });

    const owned: HelpAccount[] = [];
    for (let n = 1; n <= accounts; n++) {
      const accountName = `E2E RS144 ${g}${r.letter}${n} ${SUFFIX}`;
      const id = await helpAccount(page, teamId, accountName, `E2E-RS144-${g}${r.letter}${n}-${SUFFIX}`);
      owned.push({ id, name: accountName });
    }

    teams[r.key] = {
      team: teamId,
      name,
      user,
      product,
      productId: String(made.product.id),
      productCode: String(made.product.productCode),
      accounts: owned,
    };
  }

  await page.close();
  return { whCode, whId, teams };
}

// The role signs in (the form — remember me, so a new tab of the context is signed in too) and works in its own team.
async function helpSignIn(page: Page, t: HelpTeam) {
  await login(page, t.user, H_PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), t.team);
}

// A call that may be refused, with the signed-in tab's own token — its HTTP status and JSON, never a throw.
async function helpSend(page: Page, method: string, body: unknown): Promise<{ status: number; json: Record<string, any> }> {
  return page.evaluate(
    async ([m, b, apiUrl]) => {
      const token =
        window.sessionStorage.getItem("warehouse_revamp.token") ?? window.localStorage.getItem("warehouse_revamp.token");
      const res = await fetch(`${apiUrl}/warehouse.${m as string}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(b),
      });

      return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, any> };
    },
    [method, body, API_URL] as const,
  );
}

// Settlement's withdrawal row for a shop that names no account, as the broker pushes it to financial_account's listener
// route (account_wants_to_set_account.spec.ts's): the listener makes the team's `unknown` account and posts it there
// (a-shop-with-no-account-gets-an-unknown-one).
async function helpWithdrawal(page: Page, eventId: string, teamId: string, shopId: string, change: number) {
  const event = {
    eventId,
    occurredAt: new Date().toISOString(),
    aggregateId: `settlement-log:${eventId}`,
    settlementLogPosted: {
      teamId,
      shopId,
      settlementType: "SETTLEMENT_TYPE_WITHDRAWAL",
      sourceType: "SOURCE_TYPE_IMPORTER",
      change: String(change),
      postedOn: helpToday(),
      occurredOn: helpToday(),
    },
  };
  const res = await page.request.post(`${API_URL}/event/financial-account-withdrawal/push`, {
    data: {
      message: {
        // ASCII only (ids, digits, dates) — btoa is enough.
        data: btoa(JSON.stringify(event)),
        attributes: { event_type: "warehouse.events.v1.SettlementLogPosted" },
        messageId: `${eventId}-${Date.now()}`,
      },
      subscription: "projects/warehouse-dev/subscriptions/financial-account-withdrawal",
    },
  });
  expect(res.status(), `withdrawal push ${eventId}`).toBe(200);
}

// The form, from the list's own door, with the given's one product (3 pcs for Rp 30.000) and its warehouse.
async function helpForm(page: Page, t: HelpTeam, whCode: string) {
  await page.goto("/inventories/restock");
  await page.getByTestId("open-create-restock").or(page.getByTestId("open-create-restock-empty")).first().click();
  await expect(page).toHaveURL(/\/inventories\/restock\/new$/);

  await page.getByTestId("restock-pick-products").click();
  await tick(page, t.product);
  await page.getByTestId("product-picker-confirm").click();
  await page.getByTestId("restock-qty-0").fill("3");
  await page.getByTestId("restock-total-price-0").fill("30000");
  await pickTeam(page, page.getByTestId("restock-warehouse"), whCode);
}

// What the person typed on the form — read before the helper's tab and again after it.
async function helpTyped(page: Page) {
  return {
    lines: await page.getByTestId(/^restock-line-\d+$/).count(),
    qty: await page.getByTestId("restock-qty-0").inputValue(),
    total: await page.getByTestId("restock-total-price-0").inputValue(),
    warehouse: await page.getByTestId("restock-warehouse").locator("input").inputValue(),
  };
}

// A helper link: it opens its page in a NEW tab of the same context (noopener — no `popup` event), the form left where
// it was.
async function followHelper(page: Page, link: Locator, path: RegExp): Promise<Page> {
  await expect(link).toHaveAttribute("target", "_blank");
  const opened = page.context().waitForEvent("page");
  await link.click();
  const tab = await opened;
  await tab.waitForLoadState();
  await expect(tab).toHaveURL(path);
  await expect(page).toHaveURL(/\/inventories\/restock\/new$/);

  return tab;
}

// The person leaves the helper's tab and is back on the form: the picker's list is read again (`rpc`) — see the block's
// note for how the return is made.
async function backOnTheForm(page: Page, tab: Page, rpc: string): Promise<void> {
  const reread = (timeout: number) =>
    page
      .waitForRequest((req: Request) => req.method() === "POST" && req.url().endsWith(rpc), { timeout })
      .then(
        () => true,
        () => false,
      );

  const onReturn = reread(3_000);
  await tab.close();
  await page.bringToFront();
  let how = "on the tab's close and bringToFront alone";
  if (!(await onReturn)) {
    const onEvent = reread(10_000);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));
    expect(await onEvent, `${rpc} read again on return`).toBe(true);
    how = "only once visibilitychange was fired on the form's page (bringToFront sent none)";
  }
  test.info().annotations.push({ type: "re-read on return", description: `${rpc} — ${how}` });
  console.log(`[rs144] re-read on return — ${rpc} — ${how}`);
}

// The SupplierList reads `page` sends from now until `stop()`, by the scope each names — which of the popup's tabs a
// return read again.
function supplierReads(page: Page) {
  const scopes: string[] = [];
  const seen = (req: Request) => {
    if (req.method() === "POST" && req.url().endsWith("SupplierService/SupplierList")) {
      scopes.push(/SUPPLIER_LIST_SCOPE_[A-Z_]+/.exec(req.postData() ?? "")?.[0] ?? "no scope");
    }
  };
  page.on("request", seen);

  return { scopes, stop: () => page.off("request", seen) };
}

// A supplier of the role's team made while the helper's tab is open: through the suppliers page's own form, in that tab
// — CS may not make one (supplier manage: the owner and admin do), so for CS it is made meanwhile by somebody who may
// (root, for the spec). Its id.
async function makeSupplier(browser: Browser, tab: Page, r: HelpRole, t: HelpTeam, name: string): Promise<string> {
  await expect(tab.getByTestId("suppliers-page")).toBeVisible();
  if (r.key === "cs") {
    const root = await browser.newPage();
    await login(root, ROOT_USERNAME, ROOT_PASSWORD);
    const made = await api(root, "supplier.v1.SupplierService/SupplierCreate", { teamId: t.team, name });
    await root.close();

    return String(made.supplier.id);
  }

  await tab.getByTestId("open-create-supplier-empty").or(tab.getByTestId("open-create-supplier")).first().click();
  await tab.getByTestId("supplier-name").fill(name);
  const made = tab.waitForResponse((res) => res.url().endsWith("SupplierService/SupplierCreate"));
  await tab.getByTestId("submit-supplier").click();
  const res = await made;
  expect(res.status()).toBe(200);
  await expect(tab.locator('[data-testid^="supplier-row-"]', { hasText: name })).toBeVisible();

  return String((await res.json()).supplier.id);
}

// The popup `p` on My Supplier, the team keeping none and nothing typed: "Your team has no supplier yet." under a count of
// 0, and the Create Supplier helper — the suppliers page, in a new tab (the-my-supplier-tab-links-to-create-supplier-when-
// empty, a-helper-link-opens-a-new-tab).
async function mineLinksToCreateSupplier(page: Page, p: string) {
  await expect(page.getByTestId(`${p}-tab-mine`)).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId(`${p}-tab-mine-count`)).toHaveText("0");
  await expect(page.getByTestId(`${p}-search`)).toHaveAttribute("placeholder", "Search your team's suppliers");
  await expect(page.getByTestId(`${p}-empty`)).toHaveText("Your team has no supplier yet.");
  await expect(page.getByTestId(`${p}-create-supplier-help`)).toBeVisible();
  const link = page.getByTestId(`${p}-create-supplier`);
  await expect(link).toHaveText("Create Supplier");
  await expect(link).toHaveAttribute("href", "/inventories/suppliers");
  await expect(link).toHaveAttribute("target", "_blank");
}

// `restock-finance-account-open` — Open Financial Accounts, in a NEW tab, on the role's own team.
async function openAccountsTab(page: Page, t: HelpTeam): Promise<Page> {
  const link = page.getByTestId("restock-finance-account-open");
  await expect(link).toContainText("Open Financial Accounts");
  await expect(link).toHaveAttribute("href", "/financial-accounts");
  const tab = await followHelper(page, link, /\/financial-accounts$/);
  await expect(tab.getByTestId("financial-accounts-page")).toBeVisible();
  await expect(tab.getByTestId("team-switcher")).toContainText(t.name);

  return tab;
}

// CONFLICT ONLY (given 33): the accounts page's Mark Operational on the row's menu, as the role — LOOKED FOR with a soft
// expect only: #247 removed it (`account-mark-operational-<id>`, any-active-account-pays) and #248 the
// FinancialAccountOperationalSet RPC behind it, so the menu is closed again untouched.
async function markIfOffered(tab: Page, a: HelpAccount) {
  await expect(tab.getByTestId("financial-accounts-table")).toBeVisible();
  await tab.getByTestId(`account-actions-${a.id}`).click();
  const item = tab.getByTestId(`account-mark-operational-${a.id}`);
  await expect.soft(item, "the row menu's Mark Operational (removed by #247)").toBeVisible({ timeout: 3_000 });
  await tab.keyboard.press("Escape");
}

// Back on the form: `a` is offered — the only one, so pre-picked (the form's autoPickSingle) — `notOffered` are not, and
// the box's helper is gone.
async function accountOnReturn(page: Page, a: HelpAccount, notOffered: HelpAccount[]) {
  const select = page.getByTestId("restock-finance-account");
  // a-picker-option-leads-with-its-kind: the account picker is a search field now — the pick is its value
  await expect(select).toHaveValue(a.name);
  await expect(page.getByTestId("restock-finance-account-missing")).toHaveCount(0);
  await select.click();
  await expect(page.getByTestId(`restock-finance-account-option-${a.id}`)).toBeVisible();
  for (const o of notOffered) {
    await expect(page.getByTestId(`restock-finance-account-option-${o.id}`)).toHaveCount(0);
  }
  await page.keyboard.press("Escape");
}

// Given 15 — no supplier anywhere: both popups (the card's Choose Supplier, the product's) open on My Supplier and link to
// the suppliers page; the supplier made there is listed on My Supplier on the way back and picked, with the line as typed;
// and the restock is raised with no supplier at all. CS cannot create a supplier (supplier manage: the owner and admin
// do) — it is led to the page all the same (the decision's note), so for CS the supplier is made meanwhile by somebody who
// may (root, for the spec). Run as ONE sample role, selling:owner (decision e2e-tests-one-role, #445 realign: who may act
// is the Go acceptance tests' job) — makeSupplier's CS road stays, unused here.
test.describe(`selling:all wants to restock (${C15})`, () => {
  test.describe.configure({ timeout: 120_000 });
  const ROLES = [H_OWNER];
  let ground: HelpGround;

  test.beforeAll(async ({ browser }) => {
    ground = await helpGround(browser, "A", ROLES, 1);
  });

  for (const r of ROLES) {
    test(`${r.given} create restock (${C15})`, async ({ page, browser }) => {
      const t = ground.teams[r.key]!;
      const supplierName = `E2E RS144 New Supplier ${r.key} ${SUFFIX}`;
      await helpSignIn(page, t);

      // THE GIVEN — no supplier in any team: the team's own list is empty for real (a new team); the popup's
      // other-teams read (and any every-team read) answered empty (see the block's note); any other supplier read goes
      // through.
      let held = 0;
      await page.route(SUPPLIER_LIST, async (route) => {
        const req = route.request();
        if (req.method() !== "POST" || !/SUPPLIER_LIST_SCOPE_(OTHER_TEAMS|EVERY_TEAM)/.test(req.postData() ?? "")) {
          await route.continue();
          return;
        }
        held += 1;
        await route.fulfill({
          status: 200,
          headers: { "access-control-allow-origin": req.headers()["origin"] ?? "*", vary: "Origin" },
          contentType: "application/json",
          body: JSON.stringify({ items: [], ids: [], pageInfo: { currentPage: 1, totalPage: 0, totalItems: "0" } }),
        });
      });

      await helpForm(page, t, ground.whCode);
      // Its one account (any active one pays — nothing marked), pre-picked.
      // a-picker-option-leads-with-its-kind: the account picker is a search field now — the pick is its value
      await expect(page.getByTestId("restock-finance-account")).toHaveValue(t.accounts[0]!.name);

      await test.step("then: supplier popup links to Create Supplier", async () => {
        // The product's popup, then the card's — the card's stays open for the next then. Nothing anywhere: each opens
        // on My Supplier, "Your team has no supplier yet." and the link (the-supplier-popup-has-my-supplier-and-other-
        // supplier-tabs, the-my-supplier-tab-links-to-create-supplier-when-empty).
        for (const p of ["restock-line-0-picker", "restock-all-supplier-picker"]) {
          await page.getByTestId(`${p}-trigger`).click();
          await expect(page.getByTestId(`${p}-dialog`)).toBeVisible();
          await expect(page.getByTestId(`${p}-tabs`)).toBeVisible();
          await mineLinksToCreateSupplier(page, p);
          await expect(page.getByTestId(`${p}-tab-others-count`)).toHaveText("0");
          if (p === "restock-line-0-picker") {
            await page.getByTestId(`${p}-cancel`).click();
            await expect(page.getByTestId(`${p}-dialog`)).toBeHidden();
          }
        }
        expect(held, "the popup's other-teams read was the stub's").toBeGreaterThan(0);
      });

      await test.step("regression: Other Supplier, empty too, never shows the helper", async () => {
        // The card's popup: Other Supplier says no other team has one, and links nowhere; My Supplier, back, still does.
        const p = "restock-all-supplier-picker";
        await page.getByTestId(`${p}-tab-others`).click();
        await expect(page.getByTestId(`${p}-tab-others`)).toHaveAttribute("aria-selected", "true");
        await expect(page.getByTestId(`${p}-search`)).toHaveAttribute("placeholder", "Search other teams' suppliers");
        await expect(page.getByTestId(`${p}-empty`)).toHaveText("No other team has a supplier yet.");
        await expect(page.getByTestId(`${p}-create-supplier-help`)).toHaveCount(0);
        await expect(page.getByTestId(`${p}-create-supplier`)).toHaveCount(0);
        await page.getByTestId(`${p}-tab-mine`).click();
        await mineLinksToCreateSupplier(page, p);
      });

      const returned = { scopes: [] as string[] };
      await test.step("then: back on the form, new supplier can be picked, lines kept", async () => {
        const before = await helpTyped(page);
        const tab = await followHelper(
          page,
          page.getByTestId("restock-all-supplier-picker-create-supplier"),
          /\/inventories\/suppliers$/,
        );
        const supplierId = await makeSupplier(browser, tab, r, t, supplierName);

        // The given let go: the popup's next read is the server's.
        await page.unroute(SUPPLIER_LIST);
        const reads = supplierReads(page);
        await backOnTheForm(page, tab, "SupplierService/SupplierList");

        // The card's popup, still open, has read My Supplier again with nothing typed: the new supplier listed there, no
        // helper.
        const p = "restock-all-supplier-picker";
        await expect(page.getByTestId(`${p}-tab-mine`)).toHaveAttribute("aria-selected", "true");
        await expect(page.getByTestId(`${p}-supplier-${supplierId}`)).toBeVisible();
        await expect(page.getByTestId(`${p}-suppliers`)).toBeVisible();
        await expect(page.getByTestId(`${p}-tab-mine-count`)).toHaveText("1");
        await expect(page.getByTestId(`${p}-empty`)).toHaveCount(0);
        await expect(page.getByTestId(`${p}-create-supplier-help`)).toHaveCount(0);
        reads.stop();
        returned.scopes = reads.scopes;

        // The new one, picked — it keeps no store, so "no store" is chosen for it and Connect is live.
        await page.getByTestId(`${p}-search`).fill(supplierName);
        await page.getByTestId(`${p}-supplier-${supplierId}`).click();
        await page.getByTestId(`${p}-confirm`).click();
        await expect(page.getByTestId("restock-all-supplier-shown")).toContainText(supplierName);
        await expect(page.getByTestId("restock-line-0-supplier-shown")).toContainText(supplierName);

        // …and the form as it was typed.
        expect(await helpTyped(page)).toEqual(before);
        await expect(page.getByTestId("restock-line-0")).toContainText(t.product);
      });

      await test.step("regression: on return only My Supplier reads again", async () => {
        // the-my-supplier-tab-links-to-create-supplier-when-empty, *on return*: the trip adds nothing on Other Supplier.
        expect(returned.scopes, "a My Supplier read on return").toContain(MINE_SCOPE);
        expect(returned.scopes, "no Other Supplier read on return").not.toContain(OTHERS_SCOPE);
      });

      await test.step("then: restock created without a supplier", async () => {
        // The supplier taken off again: the product names none.
        await page.getByTestId("restock-all-supplier-clear").click();
        await expect(page.getByTestId("restock-all-supplier-none")).toHaveText("Not chosen yet");
        await expect(page.getByTestId("restock-line-0-supplier-shown")).toHaveText("Not chosen yet");

        await page.getByTestId("restock-courier").getByRole("combobox").click();
        await page.getByTestId("shipment-channel-option-jne").click();
        await page.getByTestId("restock-receipt").fill(`E2E-RS144-A${r.letter}-${SUFFIX}`);

        // Ready as it stands — nothing asks for a supplier.
        await expect(page.getByTestId("restock-form-ready")).toBeVisible();
        const created = page.waitForResponse((res) => res.url().endsWith("RestockRequestService/RestockRequestCreate"));
        await page.getByTestId("submit-restock").click();
        const res = await created;
        expect(res.status()).toBe(200);
        const sent = res.request().postDataJSON() as { items: { supplierId?: string }[] };
        expect(sent.items).toHaveLength(1);
        expect(String(sent.items[0]!.supplierId ?? "0")).toBe("0");
        const restockId = String((await res.json()).request.id);
        await expect(page).toHaveURL(/\/inventories\/restock$/);

        // Read back as the role: its one line, no supplier…
        const detail = (
          await api(page, "inventory.v1.RestockRequestService/RestockRequestDetail", { teamId: t.team, requestId: restockId })
        ).request as { items: { productId: string; supplierId?: string }[] };
        expect(detail.items).toHaveLength(1);
        expect(String(detail.items[0]!.productId)).toBe(t.productId);
        expect(String(detail.items[0]!.supplierId ?? "0")).toBe("0");

        // …and on the restock's own page: connected to no supplier.
        await page.goto(`/inventories/restock/${restockId}`);
        await page.getByTestId("section-nav-products").click();
        // restock.lineSupplier.none reworded with hfrada's da22e44b (story *LineSupplier › Not Connected*: "Said as the
        // thing to do, not as a state (owner, 2026-12-21)") — the same fact, no supplier on the line.
        await expect(page.getByTestId(`restock-detail-supplier-${t.productId}`)).toHaveText("Supplier not set");
      });
    });
  }
});

// Given 16 — another team's supplier, none of the team's own: both popups open on Other Supplier and list it there under
// the team that keeps it, with no helper on that tab (the-supplier-popup-has-my-supplier-and-other-supplier-tabs,
// *opens on*). The owner's later word moved the helper onto an empty My Supplier, whether or not other teams keep
// suppliers (the-my-supplier-tab-links-to-create-supplier-when-empty): one click away, it links to Create Supplier — the
// regression step, which follows it. Run as ONE sample role, selling:owner (decision e2e-tests-one-role, #445 realign).
test.describe(`selling:all wants to restock (${C16})`, () => {
  test.describe.configure({ timeout: 120_000 });
  const ROLES = [H_OWNER];
  let ground: HelpGround;
  const other = { team: "", name: `E2E RS144 Other Team ${SUFFIX}`, supplier: "", supplierName: `E2E RS144 Other Supplier ${SUFFIX}` };

  test.beforeAll(async ({ browser }) => {
    ground = await helpGround(browser, "B", ROLES, 1);

    const page = await browser.newPage();
    await login(page, ROOT_USERNAME, ROOT_PASSWORD);
    other.team = String(
      (
        await api(page, "team.v1.TeamService/TeamCreate", {
          name: other.name,
          teamCode: helpCode("B", "V"),
          type: "TEAM_TYPE_SELLING",
          ownerUserId: ROOT_USER_ID,
        })
      ).team.id,
    );
    other.supplier = String(
      (await api(page, "supplier.v1.SupplierService/SupplierCreate", { teamId: other.team, name: other.supplierName })).supplier.id,
    );
    await page.close();
  });

  for (const r of ROLES) {
    test(`${r.given} create restock (${C16})`, async ({ page, browser }) => {
      const t = ground.teams[r.key]!;
      await helpSignIn(page, t);
      await helpForm(page, t, ground.whCode);

      await test.step("then: no helper, other teams' suppliers listed", async () => {
        for (const p of ["restock-all-supplier-picker", "restock-line-0-picker"]) {
          await page.getByTestId(`${p}-trigger`).click();
          // None of its own while other teams keep some: it opens on Other Supplier.
          await expect(page.getByTestId(`${p}-tab-others`)).toHaveAttribute("aria-selected", "true");
          await expect(page.getByTestId(`${p}-tab-mine`)).toHaveAttribute("aria-selected", "false");
          await expect(page.getByTestId(`${p}-tab-mine-count`)).toHaveText("0");
          await expect(page.getByTestId(`${p}-search`)).toHaveAttribute("placeholder", "Search other teams' suppliers");
          // Nothing typed: other teams' suppliers, page one — none of them the team's own (no "Your team" badge, on
          // any row, since the tabs) — and no helper.
          const list = page.getByTestId(`${p}-suppliers`);
          await expect(list).toBeVisible();
          await expect(list.locator(`[data-testid^="${p}-supplier-"]:not([data-testid$="-stores"])`).first()).toBeVisible();
          await expect(list).not.toContainText("Your team");
          await expect(page.getByTestId(`${p}-empty`)).toHaveCount(0);
          await expect(page.getByTestId(`${p}-create-supplier-help`)).toHaveCount(0);

          // The other team's supplier, found by its name, under the team that keeps it.
          await page.getByTestId(`${p}-search`).fill(other.supplierName);
          const row = page.getByTestId(`${p}-supplier-${other.supplier}`);
          await expect(row).toBeVisible();
          await expect(row).toContainText(other.supplierName);
          await expect(row).toContainText(other.name);
          await expect(page.getByTestId(`${p}-tab-others-count`)).toHaveText("1");
          await expect(page.getByTestId(`${p}-create-supplier-help`)).toHaveCount(0);

          await page.getByTestId(`${p}-cancel`).click();
          await expect(page.getByTestId(`${p}-dialog`)).toBeHidden();
        }
      });

      await test.step("regression: the empty My Supplier tab links to Create Supplier, the supplier made there listed on it", async () => {
        const p = "restock-all-supplier-picker";
        await page.getByTestId(`${p}-trigger`).click();
        await expect(page.getByTestId(`${p}-tab-others`)).toHaveAttribute("aria-selected", "true");

        // A term typed is not "empty": on My Supplier the term is kept, nothing matches, and there is no link.
        await page.getByTestId(`${p}-search`).fill(other.supplierName);
        await expect(page.getByTestId(`${p}-tab-others-count`)).toHaveText("1");
        await page.getByTestId(`${p}-tab-mine`).click();
        await expect(page.getByTestId(`${p}-tab-mine`)).toHaveAttribute("aria-selected", "true");
        await expect(page.getByTestId(`${p}-search`)).toHaveValue(other.supplierName);
        await expect(page.getByTestId(`${p}-empty`)).toHaveText("No supplier matches this search.");
        await expect(page.getByTestId(`${p}-create-supplier-help`)).toHaveCount(0);

        // Nothing typed: "Your team has no supplier yet." and the link, while other teams keep suppliers.
        await page.getByTestId(`${p}-search`).fill("");
        await mineLinksToCreateSupplier(page, p);
        await expect(page.getByTestId(`${p}-tab-others-count`)).toHaveText(/^[1-9]\d*$/);

        // Followed: the supplier made in the new tab is listed on My Supplier on return; Other Supplier is not read
        // again.
        const tab = await followHelper(page, page.getByTestId(`${p}-create-supplier`), /\/inventories\/suppliers$/);
        const supplierId = await makeSupplier(browser, tab, r, t, `E2E RS144 Own Supplier B${r.letter} ${SUFFIX}`);
        const reads = supplierReads(page);
        await backOnTheForm(page, tab, "SupplierService/SupplierList");
        await expect(page.getByTestId(`${p}-tab-mine`)).toHaveAttribute("aria-selected", "true");
        await expect(page.getByTestId(`${p}-supplier-${supplierId}`)).toBeVisible();
        await expect(page.getByTestId(`${p}-tab-mine-count`)).toHaveText("1");
        await expect(page.getByTestId(`${p}-empty`)).toHaveCount(0);
        await expect(page.getByTestId(`${p}-create-supplier-help`)).toHaveCount(0);
        reads.stop();
        expect(reads.scopes, "a My Supplier read on return").toContain(MINE_SCOPE);
        expect(reads.scopes, "no Other Supplier read on return").not.toContain(OTHERS_SCOPE);

        await page.getByTestId(`${p}-cancel`).click();
        await expect(page.getByTestId(`${p}-dialog`)).toBeHidden();
      });
    });
  }
});

// Given 17 (restock.md 31 · e2e; 32 · frontend) — no account at all: the box says to create one and links to Financial
// Accounts in a new tab; the account made there (the role's own token) is offered on the way back as it is — nothing to
// mark since #247 — the line kept. Row 32's then still reads *create one and mark it operational*; the box now stops at
// *create one*, so its check is a `regression:` step (a frontend row — not the tester's to mark). Run as ONE sample role,
// selling:owner (decision e2e-tests-one-role, #445 realign).
test.describe(`selling owner · admin wants to restock (${C17})`, () => {
  test.describe.configure({ timeout: 120_000 });
  const ROLES = [H_OWNER];
  let ground: HelpGround;

  test.beforeAll(async ({ browser }) => {
    ground = await helpGround(browser, "C", ROLES, 0);
  });

  for (const r of ROLES) {
    test(`${r.given} create restock (${C17})`, async ({ page }) => {
      const t = ground.teams[r.key]!;
      await helpSignIn(page, t);
      await helpForm(page, t, ground.whCode);
      let tab: Page | undefined;

      await test.step("regression: account box says create one — no mark asked (#247)", async () => {
        // a-picker-option-leads-with-its-kind: the account picker is a search field now — nothing to pick is its placeholder
        await expect(page.getByTestId("restock-finance-account")).toHaveAttribute("placeholder", "No account yet");
        await expect(page.getByTestId("restock-finance-account-missing")).toHaveAttribute("data-case", "none");
        await expect(page.getByTestId("restock-finance-account-missing-text")).toHaveText("No account yet — create one.");
      });

      await test.step("then: link opens Financial Accounts", async () => {
        tab = await openAccountsTab(page, t);
      });

      await test.step("then: back on the form, new account can be picked, lines kept", async () => {
        const before = await helpTyped(page);
        const made: HelpAccount = { id: "", name: `E2E RS144 C${r.letter} New ${SUFFIX}` };
        made.id = await helpAccount(tab!, t.team, made.name, `E2E-RS144-C${r.letter}N-${SUFFIX}`);
        // On the accounts page as it was made — nothing marks it (any-active-account-pays).
        await tab!.reload();
        await expect(tab!.getByTestId(`account-row-${made.id}`)).toBeVisible();

        await backOnTheForm(page, tab!, `${ACCOUNTS}/FinancialAccountList`);
        await accountOnReturn(page, made, []);
        expect(await helpTyped(page)).toEqual(before);
        await expect(page.getByTestId("restock-line-0")).toContainText(t.product);
      });
    });
  }
});

// Given 33 (restock.md · e2e · selling:owner) — `Account 1` … `Account 4`, none operational. A CONFLICT with
// any-active-account-pays (#247): nothing is marked any more, every active account is offered, and the account box —
// with its link — shows only when the team has no account at all. Each then is its own selling:owner test: its ground
// (four accounts, nobody marked) and its when (create restock: the form, the line typed, the warehouse picked) proven
// first, then test.fail, then the then as written — it dies in its then: step. Given 34 (its frontend twin, *account box
// says mark one operational*) is dropped: no such box exists with accounts to pick. What is built is the next describe.
test.describe(`selling:owner wants to restock (${C33})`, () => {
  test.describe.configure({ timeout: 120_000 });
  let ground: HelpGround;

  test.beforeAll(async ({ browser }) => {
    ground = await helpGround(browser, "D", [H_OWNER], 4);
  });

  // The when, as the owner: the form with the given's line typed and the warehouse picked.
  async function whenCreateRestock(page: Page): Promise<HelpTeam> {
    const t = ground.teams[H_OWNER.key]!;
    expect(t.accounts, "the given's four accounts").toHaveLength(4);
    await helpSignIn(page, t);
    await helpForm(page, t, ground.whCode);
    await expect(page.getByTestId("restock-line-0")).toContainText(t.product);

    return t;
  }

  test(`${H_OWNER.given} create restock (${C33}) · conflict: link opens Financial Accounts`, async ({ page }) => {
    const t = await whenCreateRestock(page);
    test.fail(true, CONFLICT_247);

    await test.step("then: link opens Financial Accounts", async () => {
      await openAccountsTab(page, t);
    });
  });

  test(`${H_OWNER.given} create restock (${C33}) · conflict: account marked operational can be picked`, async ({ page }) => {
    const t = await whenCreateRestock(page);
    const [marked, ...unmarked] = t.accounts;
    test.fail(true, CONFLICT_247);

    await test.step("then: back on the form, account marked operational can be picked, lines kept", async () => {
      const before = await helpTyped(page);
      // The road the then took, looked for SOFTLY and followed only where found: the box's link to Financial Accounts,
      // Mark Operational on Account 1's row menu there, back on the form.
      const link = page.getByTestId("restock-finance-account-open");
      await expect.soft(link, "the account box's link (since #247 only with no account at all)").toBeVisible({ timeout: 3_000 });
      if ((await link.count()) > 0) {
        const tab = await followHelper(page, link, /\/financial-accounts$/);
        await markIfOffered(tab, marked!);
        await backOnTheForm(page, tab, `${ACCOUNTS}/FinancialAccountList`);
      }

      // The then as written: the account marked operational — the one, so pre-picked — can be picked, the three left
      // unmarked are not offered, the line as typed.
      await accountOnReturn(page, marked!, unmarked);
      expect(await helpTyped(page)).toEqual(before);
      await expect(page.getByTestId("restock-line-0")).toContainText(t.product);
    });
  });
});

// What #247 built in given 33's place — no given case in the titles, so the marker cannot match: four accounts nobody
// marked are all offered on the form and no account box shows — for the owner and for CS alike (CS used to be told to
// ask) — and a restock raised from one of them is accepted, naming it.
test.describe("regression: four accounts nobody marked — all offered, no account box, a restock raised from one (#247)", () => {
  test.describe.configure({ timeout: 120_000 });
  const ROLES = [H_OWNER, H_CS];
  let ground: HelpGround;

  test.beforeAll(async ({ browser }) => {
    ground = await helpGround(browser, "F", ROLES, 4);
  });

  for (const r of ROLES) {
    test(`regression: ${r.given} raises a restock from one of four accounts nobody marked (#247)`, async ({ page }) => {
      const t = ground.teams[r.key]!;
      const paying = t.accounts[2]!;
      await helpSignIn(page, t);
      await helpForm(page, t, ground.whCode);
      const select = page.getByTestId("restock-finance-account");

      await test.step("regression: with 4 accounts nobody marked, the form offers all four and no account box shows (#247)", async () => {
        await select.click();
        for (const a of t.accounts) {
          await expect(page.getByTestId(`restock-finance-account-option-${a.id}`)).toContainText(a.name);
        }
        await expect(page.locator('[data-testid^="restock-finance-account-option-"]')).toHaveCount(4);
        await page.keyboard.press("Escape");
        // Nothing said missing, nothing to follow — and four is a choice, so none pre-picked.
        await expect(page.getByTestId("restock-finance-account-missing")).toHaveCount(0);
        await expect(page.getByTestId("restock-finance-account-open")).toHaveCount(0);
        // a-picker-option-leads-with-its-kind: a search field now — not the nothing-to-pick placeholder, and no value
        await expect(select).not.toHaveAttribute("placeholder", "No account yet");
        for (const a of t.accounts) await expect(select).not.toHaveValue(a.name);
        await expect(select).toHaveValue("");
      });

      await test.step("regression: a restock raised from one of them is accepted (#247)", async () => {
        await select.click();
        await page.getByTestId(`restock-finance-account-option-${paying.id}`).click();
        // a-picker-option-leads-with-its-kind: the account picker is a search field now — the pick is its value
        await expect(select).toHaveValue(paying.name);
        await page.getByTestId("restock-receipt").fill(`E2E-RS144-F${r.letter}-${SUFFIX}`);
        // The courier last, retried until the form reads ready: under a full run's load the option click can land and
        // leave the field empty (gate 20261222-230357, w5: the ready line said *Not filled in: courier*) — the
        // reshipping forms' steadying (restock_selling_wants_to_resolve).
        await expect(async () => {
          await page.getByTestId("restock-courier").getByRole("combobox").click();
          await page.getByTestId("shipment-channel-option-jne").click({ timeout: 3_000 });
          await expect(page.getByTestId("restock-form-ready")).toBeVisible({ timeout: 5_000 });
        }).toPass({ timeout: 30_000 });

        await expect(page.getByTestId("restock-form-ready")).toBeVisible();
        const created = page.waitForResponse((res) => res.url().endsWith("RestockRequestService/RestockRequestCreate"));
        await page.getByTestId("submit-restock").click();
        const res = await created;
        expect(res.status(), await res.text()).toBe(200);
        expect(String((res.request().postDataJSON() as { financeAccountId?: string }).financeAccountId)).toBe(paying.id);
        const restockId = String((await res.json()).request.id);
        await expect(page).toHaveURL(/\/inventories\/restock$/);

        // Read back as the role: the restock names the account that paid.
        const detail = (
          await api(page, "inventory.v1.RestockRequestService/RestockRequestDetail", { teamId: t.team, requestId: restockId })
        ).request as { financeAccountId?: string };
        expect(String(detail.financeAccountId)).toBe(paying.id);
      });
    });
  }
});

// Given 35 (restock.md · frontend · selling:cs) reads *no operational account*. Since #247 an unmarked account pays, so CS
// is told to ask only when the team has NO account at all: the given's words mislead now, and its two checks are kept
// under `regression:` titles the marker cannot match, on a team with no account (making an account is admin and up).
test.describe("regression: CS of a team with no account at all is told to ask the owner or admin, with no link (#247)", () => {
  test.describe.configure({ timeout: 120_000 });
  const ROLES = [H_CS];
  let ground: HelpGround;

  test.beforeAll(async ({ browser }) => {
    ground = await helpGround(browser, "E", ROLES, 0);
  });

  for (const r of ROLES) {
    test(`regression: ${r.given} opens the restock form with no account at all (#247)`, async ({ page }) => {
      const t = ground.teams[r.key]!;
      await helpSignIn(page, t);
      await helpForm(page, t, ground.whCode);

      await test.step("regression: account box says ask owner or admin (#247)", async () => {
        // a-picker-option-leads-with-its-kind: the account picker is a search field now — nothing to pick is its placeholder
        await expect(page.getByTestId("restock-finance-account")).toHaveAttribute("placeholder", "No account yet");
        await expect(page.getByTestId("restock-finance-account-missing")).toHaveAttribute("data-case", "ask");
        await expect(page.getByTestId("restock-finance-account-missing-text")).toHaveText(
          "Ask your owner or admin to set up an account.",
        );
      });

      await test.step("regression: no link to Financial Accounts (#247)", async () => {
        const box = page.getByTestId("restock-finance-account-missing");
        await expect(box).toBeVisible();
        await expect(page.getByTestId("restock-finance-account-open")).toHaveCount(0);
        await expect(box.locator("a")).toHaveCount(0);
      });
    });
  }
});

// RestockRequestCreate's own rule (inventory_v1/paying_accounts.go checkActive — any-active-account-pays): any ACTIVE
// account of the team pays, one nobody marked included; an ARCHIVED one and the team's `unknown` one — the listener's,
// made by a withdrawal from a shop that names no account (a-shop-with-no-account-gets-an-unknown-one) — are refused,
// FailedPrecondition naming the account. Sent with the owner's own token: the form never offers either.
test.describe("regression: RestockRequestCreate takes any active account, refuses an archived one and the team's unknown one (#247)", () => {
  test.describe.configure({ timeout: 120_000 });
  let ground: HelpGround;
  const money = { archived: "", archivedName: `E2E RS144 GO Archived ${SUFFIX}`, shop: "", unknown: "" };

  test.beforeAll(async ({ browser }) => {
    ground = await helpGround(browser, "G", [H_OWNER], 1);
    const t = ground.teams[H_OWNER.key]!;
    const page = await browser.newPage();
    await login(page, ROOT_USERNAME, ROOT_PASSWORD);

    // An archived account: opened at Rp 0 (an account is archived only at zero), then archived.
    money.archived = await helpAccount(page, t.team, money.archivedName, `E2E-RS144-GOX-${SUFFIX}`, 0);
    await api(page, `${ACCOUNTS}/FinancialAccountArchive`, { teamId: t.team, accountId: money.archived });

    // The team's unknown account: its shop, naming no account, withdraws Rp 50.000 — the listener makes it.
    money.shop = String(
      (
        await api(page, "selling.v1.ShopService/ShopCreate", {
          teamId: t.team,
          name: `E2E RS144 Shop G ${SUFFIX}`,
          shopCode: helpCode("G", "S"),
          marketplace: "MARKETPLACE_TIKTOK",
        })
      ).shop.id,
    );
    await helpWithdrawal(page, `e2e-rs144-g-${SUFFIX}`, t.team, money.shop, -50_000);
    await expect
      .poll(
        async () => {
          const list = (await api(page, `${ACCOUNTS}/FinancialAccountList`, {
            teamId: t.team,
            filter: { types: ["FINANCIAL_ACCOUNT_TYPE_UNKNOWN"] },
            dataRequest: ["FINANCIAL_ACCOUNT_LIST_DATA_TYPE_ACCOUNT"],
            page: { page: 1, limit: 10 },
          })) as { ids?: string[] };
          money.unknown = String(list.ids?.[0] ?? "");

          return money.unknown;
        },
        { message: "the withdrawal's unknown account", timeout: 30_000 },
      )
      .not.toBe("");

    await page.close();
  });

  test("regression: RestockRequestCreate as selling:owner — an active account nobody marked pays, an archived one and the unknown one are refused (#247)", async ({
    page,
  }) => {
    const t = ground.teams[H_OWNER.key]!;
    await helpSignIn(page, t);
    const create = (financeAccountId: string) =>
      helpSend(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
        teamId: t.team,
        warehouseId: ground.whId,
        financeAccountId,
        items: [{ productId: t.productId, productCode: t.productCode, name: `E2E ${t.product}`, count: 3, total: 30_000 }],
      });
    const ACTIVE_ONLY = "it is not one of the team's active accounts";

    await test.step("regression: an active account nobody marked pays — 200 (#247)", async () => {
      const paying = t.accounts[0]!;
      const res = await create(paying.id);
      expect(res.status, JSON.stringify(res.json)).toBe(200);
      const detail = (
        await api(page, "inventory.v1.RestockRequestService/RestockRequestDetail", {
          teamId: t.team,
          requestId: String(res.json.request.id),
        })
      ).request as { financeAccountId?: string };
      expect(String(detail.financeAccountId)).toBe(paying.id);
    });

    await test.step("regression: an archived account is refused — failed_precondition (#247)", async () => {
      const res = await create(money.archived);
      expect(res.status, JSON.stringify(res.json)).not.toBe(200);
      expect(res.json.code).toBe("failed_precondition");
      expect(String(res.json.message)).toContain(`${money.archivedName} is archived — ${ACTIVE_ONLY}`);
    });

    await test.step("regression: the team's unknown account is refused — failed_precondition (#247)", async () => {
      const res = await create(money.unknown);
      expect(res.status, JSON.stringify(res.json)).not.toBe(200);
      expect(res.json.code).toBe("failed_precondition");
      expect(String(res.json.message)).toContain(`Unknown — shop #${money.shop} has no bank named yet — ${ACTIVE_ONLY}`);
    });
  });
});
