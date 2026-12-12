import { expect, test } from "@playwright/test";
import type { Browser, Locator, Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { asRoot, login, signInAs } from "../shared/metric_ground";
import { signIn } from "../session";

// THE NOTIFICATIONS MENU ITEM AND PAGE (#353 — the bell gone; over #333's live feed and #331's notification_service).
// docs/business/notification/context_decision.md:
//   · notifications-open-from-a-menu-item-and-their-page — *Notifications* right under Home in the desktop sidebar's
//     lead section (no heading), before the first section, the CURRENT team's unread at its right (nothing at zero;
//     collapsed to icons, a dot on its icon and the figure in its tooltip); it opens /notifications: the team's feed
//     newest first, chips All · Unread (Unread in the address as ?show=unread — the server's `unread_only`, the caller's
//     unread alone, its total the menu's figure, none for a non-member), Mark All as Read in the header, unread rows
//     tinted with a dot, a tap marks the row read and opens its record, an empty state per chip, the push row at the
//     page's top. The bell, its count and its panel are gone. On a phone the More sheet's *Notifications (N)* line
//     opens the same page (and is lit there), the dot on ☰ stays, the phone's own list sheet is gone;
//   · the-bell-is-a-teams-notification-feed — what it still rules: read/unread is per PERSON; the figure is read again
//     every 60 s and when the window regains focus (*freshness*); its ⚠ *live bell's details* table: the sentence and
//     the page per kind (a restock → /inventories/restock/<id>; a transfer → /inventories/transfer/<id>, ONE path for
//     both warehouses again since the-routes-are-back-under-inventories; the record line *Transfer #57 · with <the
//     other warehouse>*);
//   · the admin team MONITORS read-only — no figure, every row read, nothing unread, Mark All refused (so: disabled);
//   · push is live since #335 — the page's top row while THIS browser has no push (here: Playwright's headless Chromium
//     shell answers Notification.permission "denied", so the row is the blocked how-to; a headed run is never asked →
//     *Turn on notifications*), and Profile's Notifications section, its helper now naming the Notifications page.
//     What the row and the switch DO is app/notification_push_wants_to_reach_this_browser.spec.ts.
//
// The thens, per role, through real events (each act a real RPC by the acting team's own person, the event through the
// e2e's Pub/Sub emulator to notification_service — as app/notification_wants_to_read_the_team_feed makes them). The
// screen is read only after the API shows the item landed. Not here: a supplier's reshipping / a parcel and a confirmed
// team payment (later kinds); the `9+` figure (ten unread) and the pager's next page (more than a page of rows — 20 by
// default) — neither is cheap to reach from these few events.
//
// Its own teams and people (codes NB?<SUFFIX>, usernames e2enbel…), root's own team never touched. The UI is English.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-nbell-pass-1";
const SVC = "notification.v1.NotificationService";
const PHONE = { width: 390, height: 844 };
const ACCEPTED = "NOTIFICATION_KIND_RESTOCK_ACCEPTED";
const TRANSFER = "NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CREATED";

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

/** The Notifikasi page's *Belum dibaca* as the server answers it — NotificationList with `unread_only` (#353). */
const unreadOnly = (body: Json) => ({ ...body, page: { page: 1, limit: 20 }, unreadOnly: true });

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

/** The desktop sidebar's links (its `navigation` landmark). */
const sidebarNav = (page: Page) => page.getByTestId("sidebar").locator("nav");

/** The menu's *Notifications* item — named as the menu names it (en `nav.notifications`); its count is part of the name. */
const menuItem = (page: Page) => sidebarNav(page).getByRole("link", { name: /^Notifications/ });

/** The menu's figure — the current team's unread at the item's right, absent at zero. */
const menuCount = (page: Page) => menuItem(page).getByTestId("nav-count-/notifications");

/** The team switcher to `teamId` — selected by test id: the switcher shows the current team's name AND the options. */
async function switchTo(page: Page, teamId: string, name: string) {
  await page.getByTestId("team-switcher").click();
  await page.getByTestId(`team-option-${teamId}`).click();
  await expect(page.getByTestId("team-switcher")).toContainText(name);
  await expect(menuItem(page)).toBeVisible();
}

/** The push row while this browser has no push (#335): blocked in the headless shell, asked when headed. */
async function pushRowWhileNoPush(page: Page) {
  await expect(page.getByTestId("notifications-page").getByTestId("notification-push-prompt")).toHaveAttribute(
    "data-state",
    /^(blocked|ask)$/,
  );
}

/** The menu's *Notifications* item, clicked: /notifications, read — its rows, or the chip's empty state. */
async function openPage(page: Page): Promise<Locator> {
  await menuItem(page).click();
  await expect(page).toHaveURL(/\/notifications$/);
  const notifications = page.getByTestId("notifications-page");
  await expect(notifications).toBeVisible();
  await expect(page.getByTestId("notifications-heading")).toHaveText("Notifications");
  await expect(page.getByTestId("notifications-list").or(page.getByTestId("notifications-empty"))).toBeVisible();

  return notifications;
}

/** The page's rows, in the order drawn. */
const rowsOf = (page: Page) => page.getByTestId("notifications-list").locator('a[data-testid^="notification-row-"]');

/** The page's unread rows. */
const unreadRows = (page: Page) => page.getByTestId("notifications-list").locator("[data-unread]");

/** The top edge of `l` on the page. */
async function topOf(l: Locator): Promise<number> {
  const box = await l.boundingBox();
  expect(box, "drawn").not.toBeNull();

  return box!.y;
}

test.describe("the Notifications menu item and page: the current team's notifications, the bell gone (#353)", () => {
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

  test("A's staff: Notifications sits right under Home with 1, the bell gone — it opens /notifications: 'S sent a restock', Restock #R1, unread, the push row at the page's top (#335) — a tap opens the warehouse's restock and the figure goes", async ({ page }) => {
    const p = ground.people;
    const itemId = await itemOf(p.aStaff, ground.whA, "NOTIFICATION_KIND_RESTOCK_CREATED", ground.r1.id);
    expect(await unread(p.aStaff, ground.whA), "A's staff's count on the server").toBe(1);

    await home(page, p.aStaff, ground.whA);

    // The menu item: right under Home, in the lead section that has no heading, before the first section.
    const nav = sidebarNav(page);
    await expect(nav.locator('[data-testid^="nav-section-"]').first()).toHaveAttribute("data-testid", "nav-section-lead");
    const lead = page.getByTestId("nav-section-lead");
    await expect(lead).toHaveText(/^Home/);
    await expect(nav.getByRole("link").nth(0)).toHaveAttribute("href", "/");
    await expect(nav.getByRole("link").nth(1)).toHaveAttribute("href", "/notifications");
    await expect(lead.locator('a[href="/notifications"]')).toHaveCount(1);
    await expect(menuItem(page)).toHaveAttribute("href", "/notifications");
    // Its figure — this person's unread in this team; the bell beside the logo is gone, its figure and panel with it.
    await expect(menuCount(page)).toHaveText("1");
    await expect(page.getByTestId("notification-bell")).toHaveCount(0);
    await expect(page.getByTestId("notification-bell-count")).toHaveCount(0);

    const notifications = await openPage(page);
    await expect(menuItem(page)).toHaveAttribute("aria-current", "page");
    const row = notifications.getByTestId(`notification-row-${itemId}`);
    await expect(row).toHaveAttribute("data-unread", "");
    await expect(row.getByTestId("notification-row-text")).toHaveText(`${ground.sellerName} sent a restock`);
    await expect(row).toContainText(`Restock #${ground.r1.id}`);
    // Push is live since #335: its row at the page's top — above the chips and the list — while this browser has none.
    await pushRowWhileNoPush(page);
    const pushRow = notifications.getByTestId("notification-push-prompt");
    expect(await topOf(pushRow), "the push row above the chips").toBeLessThan(await topOf(page.getByTestId("notifications-show")));
    expect(await topOf(pushRow), "the push row above the list").toBeLessThan(await topOf(page.getByTestId("notifications-list")));

    await row.click();
    await expect(page).toHaveURL(new RegExp(`/inventories/restock/${ground.r1.id}(\\?|$)`));
    await expect(page.getByTestId("notifications-page")).toHaveCount(0);
    await expect(menuCount(page)).toHaveCount(0);
    expect(await unread(p.aStaff, ground.whA), "A's staff's count on the server").toBe(0);
  });

  test("A accepts R1: S's owner sees 1 on Notifications — 'A received your restock' — a tap opens S's restock and clears it for the owner only; S's admin still has it unread", async ({ page, browser }) => {
    const p = ground.people;
    await acceptRestock(ground.r1);
    const itemId = await itemOf(p.sOwner, ground.seller, ACCEPTED, ground.r1.id);

    await home(page, p.sOwner, ground.seller);
    await expect(menuCount(page)).toHaveText("1");
    const notifications = await openPage(page);
    const row = notifications.getByTestId(`notification-row-${itemId}`);
    await expect(row).toHaveAttribute("data-unread", "");
    await expect(row.getByTestId("notification-row-text")).toHaveText(`${ground.whAName} received your restock`);
    await expect(row).toContainText(`Restock #${ground.r1.id}`);
    await pushRowWhileNoPush(page);

    await row.click();
    await expect(page).toHaveURL(new RegExp(`/inventories/restock/${ground.r1.id}(\\?|$)`));
    await expect(page.getByTestId("notifications-page")).toHaveCount(0);
    await expect(menuCount(page)).toHaveCount(0);

    // Read/unread is per PERSON: S's admin, on another machine, still has it.
    const admin = await another(browser);
    await home(admin, p.sAdmin, ground.seller);
    await expect(menuCount(admin)).toHaveText("1");
    const adminPage = await openPage(admin);
    await expect(adminPage.getByTestId(`notification-row-${itemId}`)).toHaveAttribute("data-unread", "");
    await admin.context().close();
  });

  test("A accepts R2: S's owner, one read and one unread — All lists both, newest first; Unread (?show=unread, kept on a reload) lists the unread one alone, as many as the menu's figure and the server's unread-only total", async ({ page }) => {
    const p = ground.people;
    ground.r2 = await raiseRestock();
    await acceptRestock(ground.r2);
    const older = await itemOf(p.sOwner, ground.seller, ACCEPTED, ground.r1.id);
    const newer = await itemOf(p.sOwner, ground.seller, ACCEPTED, ground.r2.id);

    // The server: `unread_only` answers the caller's unread alone, and its total IS the unread count.
    const count = await unread(p.sOwner, ground.seller);
    expect(count, "S's owner's unread").toBe(1);
    const only = await ok(p.sOwner.token, `${SVC}/NotificationList`, unreadOnly({ teamId: ground.seller }));
    expect(((only.items ?? []) as Json[]).map((i) => id(i.id)), "unread-only's items").toEqual([newer]);
    expect(Number(only.pageInfo?.totalItems ?? 0), "unread-only's total = NotificationUnreadCount").toBe(count);

    await home(page, p.sOwner, ground.seller);
    await expect(menuCount(page)).toHaveText("1");
    await openPage(page);

    // All (the default): read and unread, newest first.
    await expect(page.getByTestId("notifications-show-all")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("notifications-show-unread")).toHaveAttribute("aria-pressed", "false");
    await expect(rowsOf(page)).toHaveCount(2);
    await expect(rowsOf(page).nth(0)).toHaveAttribute("data-testid", `notification-row-${newer}`);
    await expect(rowsOf(page).nth(0)).toHaveAttribute("data-unread", "");
    await expect(rowsOf(page).nth(1)).toHaveAttribute("data-testid", `notification-row-${older}`);
    await expect(unreadRows(page)).toHaveCount(1);

    // Unread: in the address, the caller's unread alone — as many rows as the menu's figure.
    await page.getByTestId("notifications-show-unread").click();
    await expect(page).toHaveURL(/\/notifications\?show=unread$/);
    await expect(page.getByTestId("notifications-show-unread")).toHaveAttribute("aria-pressed", "true");
    await expect(rowsOf(page)).toHaveCount(1);
    await expect(rowsOf(page).nth(0)).toHaveAttribute("data-testid", `notification-row-${newer}`);
    await expect(rowsOf(page).nth(0)).toHaveAttribute("data-unread", "");
    await expect(menuCount(page)).toHaveText(String(count));

    // The chip lives in the address: a reload keeps it.
    await page.reload();
    await expect(page.getByTestId("notifications-show-unread")).toHaveAttribute("aria-pressed", "true");
    await expect(rowsOf(page)).toHaveCount(1);

    // Back to All.
    await page.getByTestId("notifications-show-all").click();
    await expect(page).toHaveURL(/\/notifications$/);
    await expect(rowsOf(page)).toHaveCount(2);
  });

  test("S's admin with 2 unread: collapsed, a dot on Notifications and '2 unread' in its tooltip — Mark All as Read: no figure, every row plain, the button disabled, Unread's empty state leads back to All — S's cs still has its own 2", async ({ page, browser }) => {
    const p = ground.people;
    await itemOf(p.sAdmin, ground.seller, ACCEPTED, ground.r2.id);

    await home(page, p.sAdmin, ground.seller);
    await expect(menuCount(page)).toHaveText("2");

    // Collapsed to its icons: a dot on the item's icon, no figure — the figure in its tooltip.
    await page.getByTestId("sidebar-toggle").click();
    await expect(page.getByTestId("sidebar")).toHaveAttribute("data-collapsed", "");
    await expect(page.getByTestId("nav-dot-/notifications")).toBeVisible();
    await expect(page.getByTestId("nav-count-/notifications")).toHaveCount(0);
    // An Ark tooltip opens on pointer MOVES, so come in from outside the item in steps — once the rail has finished
    // narrowing (a 180 ms width transition: measured mid-way, the item's middle is off the rail).
    await expect
      .poll(async () => (await page.getByTestId("sidebar").boundingBox())?.width ?? 999, { message: "the rail at its 64 px" })
      .toBeLessThanOrEqual(64);
    const icon = sidebarNav(page).locator('a[href="/notifications"]');
    const box = (await icon.boundingBox())!;
    await page.mouse.move(box.x + box.width + 120, box.y + box.height / 2);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 });
    await expect(page.getByText("Notifications · 2 unread", { exact: true })).toBeVisible();
    await page.mouse.move(box.x + box.width + 300, box.y + 300);
    await page.getByTestId("sidebar-toggle").click();
    await expect(page.getByTestId("sidebar")).not.toHaveAttribute("data-collapsed", "");
    await expect(page.getByTestId("nav-dot-/notifications")).toHaveCount(0);
    await expect(menuCount(page)).toHaveText("2");

    await openPage(page);
    await expect(unreadRows(page)).toHaveCount(2);
    // Unread: both, as many as the figure.
    await page.getByTestId("notifications-show-unread").click();
    await expect(page).toHaveURL(/\/notifications\?show=unread$/);
    await expect(rowsOf(page)).toHaveCount(2);
    await page.getByTestId("notifications-show-all").click();
    await expect(page).toHaveURL(/\/notifications$/);

    const markAll = page.getByTestId("notifications-mark-all-read");
    await expect(markAll).toHaveText("Mark All as Read");
    await expect(markAll).toBeEnabled();
    await markAll.click();
    await expect(menuCount(page)).toHaveCount(0);
    await expect(rowsOf(page)).toHaveCount(2);
    await expect(unreadRows(page)).toHaveCount(0);
    await expect(markAll).toBeDisabled();
    expect(await unread(p.sAdmin, ground.seller), "S's admin's count on the server").toBe(0);

    // Unread with everything read: its empty state, and its way back to All.
    await page.getByTestId("notifications-show-unread").click();
    await expect(page).toHaveURL(/\/notifications\?show=unread$/);
    const empty = page.getByTestId("notifications-empty");
    await expect(empty).toContainText("All caught up");
    await expect(empty).toContainText("Nothing unread for this team.");
    await expect(page.getByTestId("notifications-list")).toHaveCount(0);
    await page.getByTestId("notifications-show-all-button").click();
    await expect(page).toHaveURL(/\/notifications$/);
    await expect(page.getByTestId("notifications-show-all")).toHaveAttribute("aria-pressed", "true");
    await expect(rowsOf(page)).toHaveCount(2);
    await expect(unreadRows(page)).toHaveCount(0);

    // Nobody else's: S's cs still has both.
    const cs = await another(browser);
    await home(cs, p.sCs, ground.seller);
    await expect(menuCount(cs)).toHaveText("2");
    await cs.context().close();
  });

  test("Phone: S's owner with 1 unread — a dot on ☰, the More sheet's Notifications line counts 1 and opens /notifications (the sheet closes, the line lit when it opens again), no list sheet — a tap on the row opens R2 and the dot goes", async ({ page }) => {
    const p = ground.people;
    const itemId = await itemOf(p.sOwner, ground.seller, ACCEPTED, ground.r2.id);

    await page.setViewportSize(PHONE);
    await signInAs(page, p.sOwner.username, PASSWORD, ground.seller);
    await page.goto("/");
    await expect(page.getByTestId("bottom-nav")).toBeVisible();
    // The phone shell has no bell: the ☰ carries a dot, never a figure.
    await expect(page.getByTestId("notification-bell")).toHaveCount(0);
    await expect(page.getByTestId("bottom-nav-more-dot")).toBeVisible();

    await page.getByTestId("bottom-nav-more").click();
    const sheet = page.getByTestId("menu-sheet");
    await expect(sheet).toBeVisible();
    const line = sheet.getByTestId("menu-sheet-notifications");
    await expect(line.getByTestId("menu-sheet-notifications-count")).toHaveText("1");
    await expect(line).not.toHaveAttribute("aria-current", "page");
    await line.click();

    // The same page as the desktop's menu item — the sheet closed, no list sheet of its own.
    await expect(page).toHaveURL(/\/notifications$/);
    await expect(sheet).toBeHidden();
    await expect(page.getByTestId("notification-sheet")).toHaveCount(0);
    const notifications = page.getByTestId("notifications-page");
    await expect(notifications).toBeVisible();
    // The push row at the page's top, and Mark All as Read as the header's ✓✓.
    await pushRowWhileNoPush(page);
    await expect(page.getByTestId("notifications-mark-all-read")).toHaveAttribute("aria-label", "Mark All as Read");
    await expect(page.getByTestId("notifications-mark-all-read")).toBeEnabled();

    // On the page, the sheet's line is lit.
    await page.getByTestId("bottom-nav-more").click();
    await expect(sheet).toBeVisible();
    await expect(sheet.getByTestId("menu-sheet-notifications")).toHaveAttribute("aria-current", "page");
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();

    const row = notifications.getByTestId(`notification-row-${itemId}`);
    await expect(row).toHaveAttribute("data-unread", "");
    await expect(row.getByTestId("notification-row-text")).toHaveText(`${ground.whAName} received your restock`);

    await row.click();
    await expect(page).toHaveURL(new RegExp(`/inventories/restock/${ground.r2.id}(\\?|$)`));
    await expect(page.getByTestId("bottom-nav-more-dot")).toHaveCount(0);
  });

  test("S's transfer A → B: B's owner, nothing yet (All's empty state), app left open, sees the figure when the window is shown again (no reload) — 'Transfer #T · with A' opens /inventories/transfer/T; A's owner's 'with B' opens the same /inventories/transfer/T", async ({ page, browser }) => {
    const p = ground.people;

    // B's owner is already in the app — nothing for B yet: no figure, and the page's All says so.
    await home(page, p.bOwner, ground.whB);
    await expect(menuItem(page)).toBeVisible();
    await expect(menuCount(page)).toHaveCount(0);
    await openPage(page);
    const empty = page.getByTestId("notifications-empty");
    await expect(empty).toContainText("No notifications yet");
    await expect(page.getByTestId("notifications-mark-all-read")).toBeDisabled();
    // Back home, inside the app — no reload.
    await sidebarNav(page).locator('a[href="/"]').click();
    await expect(page.getByTestId("notifications-page")).toHaveCount(0);

    const created = await ok(p.sOwner.token, "inventory.v1.WarehouseTransferService/WarehouseTransferCreate", {
      teamId: ground.seller,
      fromWarehouseId: ground.whA,
      toWarehouseId: ground.whB,
      lines: [{ productId: ground.product, count: "2" }],
    });
    ground.transfer = id(created.transfer.id);
    const bItem = await itemOf(p.bOwner, ground.whB, TRANSFER, ground.transfer);

    // Freshness: the count is read again when the window regains focus — the tab shown again, NO reload.
    await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
    await expect(menuCount(page)).toHaveText("1");

    let notifications = await openPage(page);
    let row = notifications.getByTestId(`notification-row-${bItem}`);
    await expect(row).toHaveAttribute("data-unread", "");
    await expect(row.getByTestId("notification-row-text")).toHaveText(`${ground.sellerName} sent a stock transfer`);
    await expect(row).toContainText(`Transfer #${ground.transfer} · with ${ground.whAName}`);
    await row.click();
    await expect(page).toHaveURL(new RegExp(`/inventories/transfer/${ground.transfer}(\\?|$)`));
    await expect(menuCount(page)).toHaveCount(0);

    // A — the warehouse the goods leave: its item names B, and opens the transfer's one path (the-routes-are-back-under-
    // inventories: the warehouse's page no longer moves itself to its side's path).
    const aItem = await itemOf(p.aOwner, ground.whA, TRANSFER, ground.transfer);
    const a = await another(browser);
    await home(a, p.aOwner, ground.whA);
    // A's owner never read anything: R1 sent, R2 sent, the transfer.
    await expect(menuCount(a)).toHaveText("3");
    notifications = await openPage(a);
    row = notifications.getByTestId(`notification-row-${aItem}`);
    await expect(row.getByTestId("notification-row-text")).toHaveText(`${ground.sellerName} sent a stock transfer`);
    await expect(row).toContainText(`Transfer #${ground.transfer} · with ${ground.whBName}`);
    await row.click();
    await expect(a).toHaveURL(new RegExp(`/inventories/transfer/${ground.transfer}(\\?|$)`));
    await expect(menuCount(a)).toHaveText("2");
    await a.context().close();
  });

  test("A person in A and B: each team's own figure and items — switching to B shows B's, never A's", async ({ page }) => {
    const p = ground.people;
    const aItem = await itemOf(p.dual, ground.whA, TRANSFER, ground.transfer);
    const bItem = await itemOf(p.dual, ground.whB, TRANSFER, ground.transfer);

    // Signed in on the login screen (a planted team would be planted again on the switch's reload), then into A:
    // R1 sent, R2 sent, the transfer — all unread for this person.
    await signIn(page, p.dual.username, PASSWORD);
    await switchTo(page, ground.whA, ground.whAName);
    await expect(menuCount(page)).toHaveText("3");
    let notifications = await openPage(page);
    await expect(notifications.getByTestId(`notification-row-${aItem}`)).toBeVisible();
    await expect(notifications.getByTestId(`notification-row-${bItem}`)).toHaveCount(0);

    // Switch to B (a full reload by design): B's own figure and item.
    await switchTo(page, ground.whB, ground.whBName);
    await expect(menuCount(page)).toHaveText("1");
    notifications = await openPage(page);
    await expect(notifications.getByTestId(`notification-row-${bItem}`)).toHaveAttribute("data-unread", "");
    await expect(notifications.getByTestId(`notification-row-${aItem}`)).toHaveCount(0);
  });

  test("The admin team's monitor in A: Notifications with no figure, every row read, Mark All as Read disabled, Unread empty — the server's unread-only answers it (and Root from outside A) none", async ({ page }) => {
    const p = ground.people;
    const aItem = await itemOf(p.monitor, ground.whA, TRANSFER, ground.transfer);

    // The server: a non-member reads every item as read — so Unread lists none: an empty answer, not a refusal.
    const readers: [string, (body: unknown) => Promise<Json>][] = [
      ["the admin team's monitor", (body) => ok(p.monitor.token, `${SVC}/NotificationList`, body)],
      ["Root, from outside A", (body) => asRoot(`${SVC}/NotificationList`, body)],
    ];
    for (const [who, list] of readers) {
      const all = ((await list({ teamId: ground.whA, page: { page: 1, limit: 20 } })).items ?? []) as Json[];
      expect(all.map((i) => id(i.id)), `${who}: the whole feed has the transfer`).toContain(aItem);
      expect(all.filter((i) => !i.read).map((i) => id(i.id)), `${who}: every item read`).toEqual([]);
      const only = await list(unreadOnly({ teamId: ground.whA }));
      expect((only.items ?? []) as Json[], `${who}: unread-only's items`).toEqual([]);
      expect(Number(only.pageInfo?.totalItems ?? 0), `${who}: unread-only's total`).toBe(0);
    }

    await signInAs(page, p.monitor.username, PASSWORD, ground.whA);
    await page.goto("/");
    await expect(page.getByTestId("current-user")).toHaveText(p.monitor.username);
    await expect(menuItem(page)).toBeVisible();
    await expect(menuCount(page)).toHaveCount(0);

    const notifications = await openPage(page);
    await expect(notifications.getByTestId(`notification-row-${aItem}`)).toBeVisible();
    await expect(unreadRows(page)).toHaveCount(0);
    await expect(page.getByTestId("notifications-mark-all-read")).toBeDisabled();

    await page.getByTestId("notifications-show-unread").click();
    await expect(page.getByTestId("notifications-empty")).toContainText("All caught up");
    await expect(page.getByTestId("notifications-list")).toHaveCount(0);
  });

  test("Profile: the Notifications section with its Push notifications switch — off while this browser has no push (#335), its helper naming the Notifications page (#353)", async ({ page }) => {
    const p = ground.people;
    await signInAs(page, p.sOwner.username, PASSWORD, ground.seller);
    await page.goto("/profile");
    await expect(page.getByTestId("profile-page")).toBeVisible();
    await expect(page.getByTestId("profile-username")).toBeVisible();
    await expect(page.getByTestId("profile-notifications")).toContainText("Push notifications");
    await expect(page.getByTestId("profile-notifications")).toContainText("The Notifications page still keeps everything.");
    await expect(page.getByTestId("profile-push-switch")).toHaveAttribute("data-state", "unchecked");
    await expect(page.getByTestId("profile-push-device")).toHaveAttribute("data-state", /^(blocked|unasked)$/);
  });
});
