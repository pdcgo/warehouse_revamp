import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { asRoot, login, signInAs } from "../shared/metric_ground";
import { signIn } from "../session";

// THE LIVE BELL (#333 — Notifications P2b, the screens over #331's notification_service). docs/business/notification/
// context_decision.md:
//   · the-bell-is-a-teams-notification-feed — the CURRENT team's unread figure on the desktop sidebar's bell and on the
//     phone's ☰ (a dot) + the More sheet's *Notifications (N)* line; the latest 20 in the bell's panel / the phone's
//     sheet; a tap on an UNREAD item marks it read FOR THIS PERSON and opens its record; Mark All as Read; read/unread
//     is per person; the figure is read again every 60 s and when the window regains focus (*freshness*); its ⚠ *live
//     bell's details* table: the sentence and the page per kind (a restock → /inbound/restock/<id>; a transfer →
//     /inbound/transfer/<id>, which moves a sending warehouse to /outbound/transfer/<id>; the record line *Transfer #57
//     · with <the other warehouse>*);
//   · the admin team MONITORS read-only — the bell with no figure, every row read, Mark All refused (so: disabled);
//   · push is live since #335 — the bell's top row while THIS browser has no push (here: Playwright's headless Chromium
//     shell answers Notification.permission "denied", so the row is the blocked how-to; a headed run is never asked →
//     *Turn on notifications*), and Profile's Notifications section. What the row and the switch DO is
//     app/notification_push_wants_to_reach_this_browser.spec.ts.
//
// The hand-off's thens, per role, through real events (each act a real RPC by the acting team's own person, the event
// through the e2e's Pub/Sub emulator to notification_service — as app/notification_wants_to_read_the_team_feed makes
// them). The screen is read only after the API shows the item landed. Not here yet: a supplier's reshipping / a parcel
// (the hand-off's then 11) and a confirmed team payment (then 12) — a later pass.
//
// Its own teams and people (codes NB?<SUFFIX>, usernames e2enbel…), root's own team never touched. The UI is English.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-nbell-pass-1";
const SVC = "notification.v1.NotificationService";
const PHONE = { width: 390, height: 844 };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

interface Person {
  id: string;
  username: string;
  token: string;
}

type Key = "sOwner" | "sAdmin" | "sCs" | "aOwner" | "aStaff" | "dual" | "bOwner" | "monitor";

const ground = {
  seller: "",
  sellerName: `E2E NBell Seller ${SUFFIX}`,
  whA: "",
  whAName: `E2E NBell Gudang A ${SUFFIX}`,
  whB: "",
  whBName: `E2E NBell Gudang B ${SUFFIX}`,
  rackA: "",
  product: "",
  productCode: "",
  account: "",
  r1: { id: "", item: "" },
  r2: { id: "", item: "" },
  transfer: "",
  people: {} as Record<Key, Person>,
};

/** An RPC that must be answered, as `token`: its JSON body. */
async function ok(token: string, method: string, body: unknown): Promise<Json> {
  const res = await fetch(`${API_URL}/warehouse.${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  expect(res.status, `${method} ${JSON.stringify(body)} → ${text}`).toBe(200);

  return (text === "" ? {} : JSON.parse(text)) as Json;
}

const id = (v: unknown) => String(v ?? "0");

async function team(type: string, name: string, teamCode: string, owner: string): Promise<string> {
  // A team code is at most 10 characters (NB + 1 + 6 digits).
  return id((await asRoot("team.v1.TeamService/TeamCreate", { type, name, teamCode, ownerUserId: owner })).team.id);
}

async function person(teamId: string, key: string, role: string): Promise<Person> {
  const username = `e2enbel${key}${SUFFIX}`; // lowercase letters and digits only
  const created = await asRoot("user.v1.UserService/CreateUser", {
    teamId,
    username,
    password: PASSWORD,
    name: `NBell ${key} ${SUFFIX}`,
    role,
  });

  return { id: id(created.user.id), username, token: await login(username, PASSWORD) };
}

/** The server's id of `who`'s item of `kind` on `recordId` in `teamId` — waited for: the event's push lands it. */
async function itemOf(who: Person, teamId: string, kind: string, recordId: string): Promise<string> {
  let found = "";
  await expect
    .poll(
      async () => {
        const res = await ok(who.token, `${SVC}/NotificationList`, { teamId, page: { page: 1, limit: 20 } });
        const item = ((res.items ?? []) as Json[]).find((i) => i.kind === kind && id(i.recordId) === recordId);
        found = item ? id(item.id) : "";

        return found;
      },
      { timeout: 30_000, message: `${who.username}: ${kind} #${recordId} in team ${teamId}` },
    )
    .not.toBe("");

  return found;
}

const unread = async (who: Person, teamId: string) =>
  Number((await ok(who.token, `${SVC}/NotificationUnreadCount`, { teamId })).count ?? 0);

async function raiseRestock(): Promise<{ id: string; item: string }> {
  const created = await ok(ground.people.sOwner.token, "inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground.seller,
    warehouseId: ground.whA,
    financeAccountId: ground.account,
    items: [{ productId: ground.product, productCode: ground.productCode, name: "Kaos Bell", count: 3, total: 30000 }],
  });

  return { id: id(created.request.id), item: id(created.request.items[0].id) };
}

async function acceptRestock(r: { id: string; item: string }) {
  await ok(ground.people.aStaff.token, "inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.whA,
    requestId: r.id,
    lines: [{ itemId: r.item, receivedCount: 3, placements: [{ placementId: ground.rackA, quantity: 3 }] }],
  });
}

// ── the screen ────────────────────────────────────────────────────────────────────────────────────────────────────

/** `who`, signed in to `teamId`, on the home page (desktop unless the viewport was sized first). */
async function home(page: Page, who: Person, teamId: string) {
  await signInAs(page, who.username, PASSWORD, teamId);
  await page.goto("/");
  await expect(page.getByTestId("current-user")).toHaveText(who.username);
}

/** A fresh browser of its own — another person on another machine. */
async function another(browser: Browser): Promise<Page> {
  const context = await browser.newContext();

  return context.newPage();
}

/** The team switcher to `teamId` — selected by test id: the switcher shows the current team's name AND the options. */
async function switchTo(page: Page, teamId: string, name: string) {
  await page.getByTestId("team-switcher").click();
  await page.getByTestId(`team-option-${teamId}`).click();
  await expect(page.getByTestId("team-switcher")).toContainText(name);
  await expect(page.getByTestId("notification-bell")).toBeVisible();
}

const bellCount = (page: Page) => page.getByTestId("notification-bell-count");

/** The push row above the list while this browser has no push (#335): blocked in the headless shell, asked when headed. */
async function pushRowWhileNoPush(page: Page) {
  await expect(page.getByTestId("notification-push-prompt")).toHaveAttribute("data-state", /^(blocked|ask)$/);
}

async function openBell(page: Page) {
  await page.getByTestId("notification-bell").click();
  const panel = page.getByTestId("notification-panel");
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId("notification-list")).toBeVisible();

  return panel;
}

test.describe("the live bell: the current team's notifications on the shell (#333)", () => {
  test.describe.configure({ mode: "serial", timeout: 150_000 });

  test("Setup: a selling team S, warehouses A and B, their people, a person in both A and B, the admin team's monitor — S raises restock R1 to A", async () => {
    // TeamCreate names an EXISTING person as the Owner, so the three owners are made first in a scratch team of root's.
    const scratch = await team("TEAM_TYPE_SELLING", `E2E NBell Scratch ${SUFFIX}`, `NBX${SUFFIX}`, ROOT_USER_ID);
    const sOwner = await person(scratch, "sown", "ROLE_SELLING_ADMIN");
    const aOwner = await person(scratch, "aown", "ROLE_SELLING_ADMIN");
    const bOwner = await person(scratch, "bown", "ROLE_SELLING_ADMIN");

    ground.seller = await team("TEAM_TYPE_SELLING", ground.sellerName, `NBS${SUFFIX}`, sOwner.id);
    ground.whA = await team("TEAM_TYPE_WAREHOUSE", ground.whAName, `NBA${SUFFIX}`, aOwner.id);
    ground.whB = await team("TEAM_TYPE_WAREHOUSE", ground.whBName, `NBB${SUFFIX}`, bOwner.id);
    const adminTeam = await team("TEAM_TYPE_ADMIN", `E2E NBell Admin Team ${SUFFIX}`, `NBM${SUFFIX}`, ROOT_USER_ID);

    // One person in BOTH warehouses, a member of each BEFORE anything happens (an item older than a membership reads
    // as read): staff of A, then added to B.
    const dual = await person(ground.whA, "dual", "ROLE_WAREHOUSE_STAFF");
    await asRoot("user.v1.UserService/TeamUserUpdate", { teamId: ground.whB, add: { userId: dual.id, role: "ROLE_WAREHOUSE_STAFF" } });

    ground.people = {
      sOwner,
      sAdmin: await person(ground.seller, "sadm", "ROLE_SELLING_ADMIN"),
      sCs: await person(ground.seller, "scs", "ROLE_SELLING_CS"),
      aOwner,
      aStaff: await person(ground.whA, "astf", "ROLE_WAREHOUSE_STAFF"),
      dual,
      bOwner,
      monitor: await person(adminTeam, "mon", "ROLE_ADMIN_OWNER"),
    };

    ground.rackA = id((await asRoot("inventory.v1.RackService/RackCreate", { teamId: ground.whA, code: `nb-a-${SUFFIX}` })).rack.id);
    const category = (await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E NBell ${SUFFIX}` })).category.id;
    const product = (
      await asRoot("product.v1.ProductService/ProductCreate", {
        teamId: ground.seller,
        productCodePart: `NB${SUFFIX}`,
        name: "Kaos Bell",
        categoryId: category,
      })
    ).product;
    ground.product = id(product.id);
    ground.productCode = String(product.productCode);
    ground.account = id(
      (
        await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId: ground.seller,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E nbell restock ${SUFFIX}`,
          holderName: "E2E",
          accountNumber: `E2E-NBL-${SUFFIX}`,
          openingBalance: 0,
          openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
        })
      ).account.id,
    );

    ground.r1 = await raiseRestock();
    await itemOf(ground.people.aStaff, ground.whA, "NOTIFICATION_KIND_RESTOCK_CREATED", ground.r1.id);
  });

  test("A's staff: the bell shows 1 — 'S sent a restock', Restock #R1, unread, the push row above it (#335) — a tap opens the warehouse's restock and the figure goes", async ({ page }) => {
    const p = ground.people;
    const itemId = await itemOf(p.aStaff, ground.whA, "NOTIFICATION_KIND_RESTOCK_CREATED", ground.r1.id);

    await home(page, p.aStaff, ground.whA);
    await expect(bellCount(page)).toHaveText("1");

    const panel = await openBell(page);
    const row = panel.getByTestId(`notification-row-${itemId}`);
    await expect(row).toHaveAttribute("data-unread", "");
    await expect(row.getByTestId("notification-row-text")).toHaveText(`${ground.sellerName} sent a restock`);
    await expect(row).toContainText(`Restock #${ground.r1.id}`);
    // Push is live since #335: the row above the list while this browser has none.
    await pushRowWhileNoPush(page);

    await row.click();
    await expect(page).toHaveURL(new RegExp(`/inbound/restock/${ground.r1.id}(\\?|$)`));
    await expect(page.getByTestId("notification-panel")).toHaveCount(0);
    await expect(bellCount(page)).toHaveCount(0);
    expect(await unread(p.aStaff, ground.whA), "A's staff's count on the server").toBe(0);
  });

  test("A accepts R1: S's owner sees 1 — 'A received your restock' — a tap opens S's restock and clears it for the owner only; S's admin still has it unread", async ({ page, browser }) => {
    const p = ground.people;
    await acceptRestock(ground.r1);
    const itemId = await itemOf(p.sOwner, ground.seller, "NOTIFICATION_KIND_RESTOCK_ACCEPTED", ground.r1.id);

    await home(page, p.sOwner, ground.seller);
    await expect(bellCount(page)).toHaveText("1");
    const panel = await openBell(page);
    const row = panel.getByTestId(`notification-row-${itemId}`);
    await expect(row).toHaveAttribute("data-unread", "");
    await expect(row.getByTestId("notification-row-text")).toHaveText(`${ground.whAName} received your restock`);
    await expect(row).toContainText(`Restock #${ground.r1.id}`);
    await pushRowWhileNoPush(page);

    await row.click();
    await expect(page).toHaveURL(new RegExp(`/inbound/restock/${ground.r1.id}(\\?|$)`));
    await expect(page.getByTestId("notification-panel")).toHaveCount(0);
    await expect(bellCount(page)).toHaveCount(0);

    // Read/unread is per PERSON: S's admin, on another machine, still has it.
    const admin = await another(browser);
    await home(admin, p.sAdmin, ground.seller);
    await expect(bellCount(admin)).toHaveText("1");
    const adminPanel = await openBell(admin);
    await expect(adminPanel.getByTestId(`notification-row-${itemId}`)).toHaveAttribute("data-unread", "");
    await admin.context().close();
  });

  test("S's admin with 2 unread marks all read: no figure, every row plain, the button disabled — S's cs still has its own 2", async ({ page, browser }) => {
    const p = ground.people;
    ground.r2 = await raiseRestock();
    await acceptRestock(ground.r2);
    await itemOf(p.sAdmin, ground.seller, "NOTIFICATION_KIND_RESTOCK_ACCEPTED", ground.r2.id);

    await home(page, p.sAdmin, ground.seller);
    await expect(bellCount(page)).toHaveText("2");
    const panel = await openBell(page);
    await expect(panel.locator("[data-unread]")).toHaveCount(2);

    const markAll = panel.getByTestId("notification-mark-all-read");
    await expect(markAll).toBeEnabled();
    await markAll.click();
    await expect(bellCount(page)).toHaveCount(0);
    await expect(panel.locator("[data-unread]")).toHaveCount(0);
    await expect(markAll).toBeDisabled();
    expect(await unread(p.sAdmin, ground.seller), "S's admin's count on the server").toBe(0);

    // Nobody else's: S's cs still has both.
    const cs = await another(browser);
    await home(cs, p.sCs, ground.seller);
    await expect(bellCount(cs)).toHaveText("2");
    await cs.context().close();
  });

  test("Phone: S's owner with 1 unread — a dot on ☰, the More sheet's Notifications line counts 1, its sheet lists it, a tap opens R2 and the dot goes", async ({ page }) => {
    const p = ground.people;
    const itemId = await itemOf(p.sOwner, ground.seller, "NOTIFICATION_KIND_RESTOCK_ACCEPTED", ground.r2.id);

    await page.setViewportSize(PHONE);
    await signInAs(page, p.sOwner.username, PASSWORD, ground.seller);
    await page.goto("/");
    await expect(page.getByTestId("bottom-nav")).toBeVisible();
    // The phone shell has no bell: the ☰ carries a dot, never a figure.
    await expect(page.getByTestId("notification-bell")).toHaveCount(0);
    await expect(page.getByTestId("bottom-nav-more-dot")).toBeVisible();

    await page.getByTestId("bottom-nav-more").click();
    await expect(page.getByTestId("menu-sheet")).toBeVisible();
    await expect(page.getByTestId("menu-sheet-notifications-count")).toHaveText("1");
    await page.getByTestId("menu-sheet-notifications").click();

    const sheet = page.getByTestId("notification-sheet");
    await expect(sheet).toBeVisible();
    const row = sheet.getByTestId(`notification-row-${itemId}`);
    await expect(row).toHaveAttribute("data-unread", "");
    await expect(row.getByTestId("notification-row-text")).toHaveText(`${ground.whAName} received your restock`);
    // The phone's sheet carries the same push row at its top.
    await expect(sheet.getByTestId("notification-push-prompt")).toHaveAttribute("data-state", /^(blocked|ask)$/);

    await row.click();
    await expect(page).toHaveURL(new RegExp(`/inbound/restock/${ground.r2.id}(\\?|$)`));
    await expect(page.getByTestId("notification-sheet")).toHaveCount(0);
    await expect(page.getByTestId("bottom-nav-more-dot")).toHaveCount(0);
  });

  test("S's transfer A → B: B's owner, page left open, sees the figure when the window is shown again (no reload) — 'Transfer #T · with A' opens /inbound/transfer/T; A's owner's 'with B' opens /outbound/transfer/T", async ({ page, browser }) => {
    const p = ground.people;

    // B's owner is already on a page — nothing for B yet.
    await home(page, p.bOwner, ground.whB);
    await expect(page.getByTestId("notification-bell")).toBeVisible();
    await expect(bellCount(page)).toHaveCount(0);

    const created = await ok(p.sOwner.token, "inventory.v1.WarehouseTransferService/WarehouseTransferCreate", {
      teamId: ground.seller,
      fromWarehouseId: ground.whA,
      toWarehouseId: ground.whB,
      lines: [{ productId: ground.product, count: "2" }],
    });
    ground.transfer = id(created.transfer.id);
    const bItem = await itemOf(p.bOwner, ground.whB, "NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CREATED", ground.transfer);

    // Freshness: the count is read again when the window regains focus — the tab shown again, NO reload.
    await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
    await expect(bellCount(page)).toHaveText("1");

    let panel = await openBell(page);
    let row = panel.getByTestId(`notification-row-${bItem}`);
    await expect(row).toHaveAttribute("data-unread", "");
    await expect(row.getByTestId("notification-row-text")).toHaveText(`${ground.sellerName} sent a stock transfer`);
    await expect(row).toContainText(`Transfer #${ground.transfer} · with ${ground.whAName}`);
    await row.click();
    await expect(page).toHaveURL(new RegExp(`/inbound/transfer/${ground.transfer}(\\?|$)`));
    await expect(bellCount(page)).toHaveCount(0);

    // A — the warehouse the goods leave: its item names B, and its page moves itself to A's outgoing side.
    const aItem = await itemOf(p.aOwner, ground.whA, "NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CREATED", ground.transfer);
    const a = await another(browser);
    await home(a, p.aOwner, ground.whA);
    // A's owner never read anything: R1 sent, R2 sent, the transfer.
    await expect(bellCount(a)).toHaveText("3");
    panel = await openBell(a);
    row = panel.getByTestId(`notification-row-${aItem}`);
    await expect(row.getByTestId("notification-row-text")).toHaveText(`${ground.sellerName} sent a stock transfer`);
    await expect(row).toContainText(`Transfer #${ground.transfer} · with ${ground.whBName}`);
    await row.click();
    await expect(a).toHaveURL(new RegExp(`/outbound/transfer/${ground.transfer}(\\?|$)`));
    await expect(bellCount(a)).toHaveText("2");
    await a.context().close();
  });

  test("A person in A and B: each team's own figure and items — switching to B shows B's, never A's", async ({ page }) => {
    const p = ground.people;
    const aItem = await itemOf(p.dual, ground.whA, "NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CREATED", ground.transfer);
    const bItem = await itemOf(p.dual, ground.whB, "NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CREATED", ground.transfer);

    // Signed in on the login screen (a planted team would be planted again on the switch's reload), then into A:
    // R1 sent, R2 sent, the transfer — all unread for this person.
    await signIn(page, p.dual.username, PASSWORD);
    await switchTo(page, ground.whA, ground.whAName);
    await expect(bellCount(page)).toHaveText("3");
    let panel = await openBell(page);
    await expect(panel.getByTestId(`notification-row-${aItem}`)).toBeVisible();
    await expect(panel.getByTestId(`notification-row-${bItem}`)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("notification-panel")).toHaveCount(0);

    // Switch to B (a full reload by design): B's own figure and item.
    await switchTo(page, ground.whB, ground.whBName);
    await expect(bellCount(page)).toHaveText("1");
    panel = await openBell(page);
    await expect(panel.getByTestId(`notification-row-${bItem}`)).toHaveAttribute("data-unread", "");
    await expect(panel.getByTestId(`notification-row-${aItem}`)).toHaveCount(0);
  });

  test("The admin team's monitor in A: the bell with no figure, every row read, Mark All as Read disabled", async ({ page }) => {
    const p = ground.people;
    const aItem = await itemOf(p.monitor, ground.whA, "NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CREATED", ground.transfer);

    await signInAs(page, p.monitor.username, PASSWORD, ground.whA);
    await page.goto("/");
    await expect(page.getByTestId("current-user")).toHaveText(p.monitor.username);
    await expect(page.getByTestId("notification-bell")).toBeVisible();
    await expect(bellCount(page)).toHaveCount(0);

    const panel = await openBell(page);
    await expect(panel.getByTestId(`notification-row-${aItem}`)).toBeVisible();
    await expect(panel.locator("[data-unread]")).toHaveCount(0);
    await expect(panel.getByTestId("notification-mark-all-read")).toBeDisabled();
  });

  test("Profile: the Notifications section with its Push notifications switch — off while this browser has no push (#335)", async ({ page }) => {
    const p = ground.people;
    await signInAs(page, p.sOwner.username, PASSWORD, ground.seller);
    await page.goto("/profile");
    await expect(page.getByTestId("profile-page")).toBeVisible();
    await expect(page.getByTestId("profile-username")).toBeVisible();
    await expect(page.getByTestId("profile-notifications")).toContainText("Push notifications");
    await expect(page.getByTestId("profile-push-switch")).toHaveAttribute("data-state", "unchecked");
    await expect(page.getByTestId("profile-push-device")).toHaveAttribute("data-state", /^(blocked|unasked)$/);
  });
});
