import { expect, test } from "@playwright/test";
import type { Page, Request, Response, Worker } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL, UI_URL } from "../env";
import { asRoot, login, signInAs } from "../shared/metric_ground";
import { signIn } from "../session";

// THE LIVE PUSH IN THE BROWSER (#335 — Notifications P2c: the service worker, the permission, the profile's switch).
// docs/business/notification/context_decision.md, the-notifications-are-pushed-through-fcm — its ✅ #335 line and its
// ⚠ table (the build's defaults):
//   · the Notifications page's top row while push is off in this browser (#353 moved it there from the bell's panel,
//     notifications-open-from-a-menu-item-and-their-page) — never asked → *Turn on notifications* [Turn On]; the
//     browser's prompt only from that button or the profile's switch, never at sign-in; allowed → the device's token
//     registered (NotificationDeviceRegister) AND the person's switch turned ON (they asked for push, also when it was
//     off); blocked → the row's how-to, nothing registered;
//   · every open with push allowed registers this browser's token — once per page load and person;
//   · Profile's *Push notifications* switch = NotificationPushSettingGet / Set, the line under it says what THIS browser
//     can do; off → no "receives" line;
//   · a push (FCM's data message `{"data":{"push":"<NotificationPush protojson>"}}`) shows the list's sentence — the
//     acting team and what it did; the record line · the RECEIVING team — tagged per item, and an open window reads its
//     menu's Notifications count again (the bell's figure until #353);
//   · a tap → /notifications/open?push=<the push>: this tab's team → the item read, its record opened; another team of
//     the person's → the tab switches to it and goes on; an unreadable push → home;
//   · sign-out unregisters the token this browser registered (NotificationDeviceUnregister), so it gets no later push.
//
// dev and e2e run the FAKE sender (no Firebase keys): this browser's token is `fake-web-<uuid>`, kept in localStorage
// `warehouse.push.fakeToken` (planted here per test where the test needs to know it first), the one registered last in
// `warehouse.push.token`; what the server pushed is read at GET {API_URL}/dev/notification-pushes?token=… (#334's spec
// reads it the same way).
//
// ⚠ THE BROWSER: Playwright's default headless Chromium (the headless SHELL) answers Notification.permission "denied"
// whatever is granted, and a service worker's showNotification throws there — probed 2026-12-10. So this file runs on
// Playwright's full Chromium (`channel: "chromium"`, its new headless mode: "default" until granted, `grantPermissions`
// works, a pushed notification is shown and listed by getNotifications). The browser's own prompt has no UI in an e2e:
// the tests that press *Turn On* or the switch answer it through a stand-in for Notification.requestPermission
// (`answerThePrompt`); the tests where push is already allowed grant it for real.
//
// Its own teams and people (codes NO?<SUFFIX>, usernames e2enpo…), root's own team never touched. The UI is English.

test.use({ channel: "chromium" });

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-npo-pass-1";
const SVC = "notification.v1.NotificationService";
const REGISTER = `${SVC}/NotificationDeviceRegister`;
const UNREGISTER = `${SVC}/NotificationDeviceUnregister`;
const SETTING_SET = `${SVC}/NotificationPushSettingSet`;
const FAKE_TOKEN_KEY = "warehouse.push.fakeToken";
const PUSH_TOKEN_KEY = "warehouse.push.token";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;

interface Person {
  id: string;
  username: string;
  token: string;
}

type Key = "sOwner" | "aOwner" | "bOwner" | "aStaff" | "dual";

const ground = {
  seller: "",
  sellerName: `E2E NPushOpen Seller ${SUFFIX}`,
  whA: "",
  whAName: `E2E NPushOpen Gudang A ${SUFFIX}`,
  whB: "",
  whBName: `E2E NPushOpen Gudang B ${SUFFIX}`,
  product: "",
  productCode: "",
  account: "",
  people: {} as Record<Key, Person>,
  // Restocks S raised to A — each one a RESTOCK_CREATED for A's members.
  r1: "",
  r2: "",
  // The pushes (their protojson, as the fake recorded them) a tap opens.
  pushR1: "",
  pushR2: "",
  // A token of the person's still registered when the sign-out test runs: its control.
  liveToken: "",
};

/** A device token this file plants: a `fake-web-` token of this run, so the fake's record holds only its pushes. */
const planted = (n: number) => `fake-web-e2e-npo${n}-${SUFFIX}`;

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
  // A team code is at most 10 characters (NO + 1 + 6 digits).
  return id((await asRoot("team.v1.TeamService/TeamCreate", { type, name, teamCode, ownerUserId: owner })).team.id);
}

async function person(teamId: string, key: string, role: string): Promise<Person> {
  const username = `e2enpo${key}${SUFFIX}`; // lowercase letters and digits only
  const created = await asRoot("user.v1.UserService/CreateUser", {
    teamId,
    username,
    password: PASSWORD,
    name: `NPushOpen ${key} ${SUFFIX}`,
    role,
  });

  return { id: id(created.user.id), username, token: await login(username, PASSWORD) };
}

const pushOn = async (who: Person) => Boolean((await ok(who.token, `${SVC}/NotificationPushSettingGet`, {})).pushOn);
const setPush = (who: Person, on: boolean) => ok(who.token, SETTING_SET, { pushOn: on });
const unread = async (who: Person, teamId: string) =>
  Number((await ok(who.token, `${SVC}/NotificationUnreadCount`, { teamId })).count ?? 0);

/** S's owner raises a restock to A: its id. Every member of A gets a RESTOCK_CREATED. */
async function raiseRestockToA(): Promise<string> {
  const created = await ok(ground.people.sOwner.token, "inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground.seller,
    warehouseId: ground.whA,
    financeAccountId: ground.account,
    items: [{ productId: ground.product, productCode: ground.productCode, name: "Kaos Push", count: 2, total: 20000 }],
  });

  return id(created.request.id);
}

/** The server's id of `who`'s RESTOCK_CREATED item on restock `recordId` in A — waited for: the event lands it. */
async function itemInA(who: Person, recordId: string): Promise<string> {
  let found = "";
  await expect
    .poll(
      async () => {
        const res = await ok(who.token, `${SVC}/NotificationList`, { teamId: ground.whA, page: { page: 1, limit: 20 } });
        const item = ((res.items ?? []) as Json[]).find(
          (i) => i.kind === "NOTIFICATION_KIND_RESTOCK_CREATED" && id(i.recordId) === recordId,
        );
        found = item ? id(item.id) : "";

        return found;
      },
      { timeout: 30_000, message: `${who.username}: restock #${recordId} in A` },
    )
    .not.toBe("");

  return found;
}

/** Every push the fake recorded on `token`, oldest first — `raw` is the NotificationPush as protojson. */
async function pushes(token: string): Promise<{ raw: string; kind: string; recordId: string; teamId: string; teamName: string }[]> {
  const res = await fetch(`${API_URL}/dev/notification-pushes?token=${encodeURIComponent(token)}`);
  expect(res.status, `GET /dev/notification-pushes?token=${token}`).toBe(200);
  const body = (await res.json()) as { pushes: Json[] };

  return body.pushes.map((p) => {
    const push = p.push as Json;
    const n = (push.notification ?? {}) as Json;

    return {
      raw: JSON.stringify(push),
      kind: String(n.kind),
      recordId: id(n.recordId),
      teamId: id(push.teamId),
      teamName: String(push.teamName ?? ""),
    };
  });
}

/** The push the fake recorded on `token` for restock `recordId` — waited for. */
async function pushFor(token: string, recordId: string) {
  let found: Awaited<ReturnType<typeof pushes>>[number] | undefined;
  await expect
    .poll(
      async () => {
        found = (await pushes(token)).find((p) => p.kind === "NOTIFICATION_KIND_RESTOCK_CREATED" && p.recordId === recordId);

        return found !== undefined;
      },
      { timeout: 30_000, message: `a push for restock #${recordId} on ${token}` },
    )
    .toBe(true);

  return found!;
}

// ── the browser ────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The browser's own prompt, answered: a stand-in for Notification.permission (never asked until the prompt is answered)
 * and Notification.requestPermission — the prompt has no UI in an e2e. Counts the prompts shown in `__promptsShown`.
 */
async function answerThePrompt(page: Page, answer: "granted" | "denied") {
  await page.addInitScript((answer) => {
    let permission: NotificationPermission = "default";
    const w = window as unknown as { __promptsShown: number };
    w.__promptsShown = 0;
    Object.defineProperty(Notification, "permission", { configurable: true, get: () => permission });
    Notification.requestPermission = async () => {
      w.__promptsShown += 1;
      // The person reads the prompt for a moment.
      await new Promise((r) => setTimeout(r, 300));
      permission = answer;

      return permission;
    };
  }, answer);
}

/** Push already allowed in this browser, for real; `token` planted as this browser's fake token. */
async function allowed(page: Page, token: string) {
  await page.context().grantPermissions(["notifications"], { origin: UI_URL });
  await page.addInitScript(
    ([key, value]) => {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        // a document with no storage of its own
      }
    },
    [FAKE_TOKEN_KEY, token] as const,
  );
}

/** Every request to `method` this page sends from now on. */
function watch(page: Page, method: string): Request[] {
  const seen: Request[] = [];
  page.on("request", (req) => {
    if (req.url().endsWith(method)) seen.push(req);
  });

  return seen;
}

const answered = (page: Page, method: string) => page.waitForResponse((res: Response) => res.url().endsWith(method));

/** `who`, signed in to `teamId`, on the home page. */
async function home(page: Page, who: Person, teamId: string) {
  await signInAs(page, who.username, PASSWORD, teamId);
  await page.goto("/");
  await expect(page.getByTestId("current-user")).toHaveText(who.username);
}

/** The desktop sidebar's *Notifications* item (#353 — the bell's place): named as the menu names it. */
const menuItem = (page: Page) => page.getByTestId("sidebar").locator("nav").getByRole("link", { name: /^Notifications/ });

/** Its figure — the current team's unread, absent at zero. */
const menuCount = (page: Page) => page.getByTestId("nav-count-/notifications");

/** The team switcher to `teamId` — selected by test id: the switcher shows the current team's name AND the options. */
async function switchTo(page: Page, teamId: string, name: string) {
  await page.getByTestId("team-switcher").click();
  await page.getByTestId(`team-option-${teamId}`).click();
  await expect(page.getByTestId("team-switcher")).toContainText(name);
  await expect(menuItem(page)).toBeVisible();
}

/** The Notifications page, opened by the menu's item (#353 — the push row sits at its top): read — its rows or its empty state. */
async function openPage(page: Page) {
  await menuItem(page).click();
  await expect(page).toHaveURL(/\/notifications$/);
  const notifications = page.getByTestId("notifications-page");
  await expect(notifications).toBeVisible();
  // Read: the list, or its empty hint for a person with nothing yet.
  await expect(page.getByTestId("notifications-list").or(page.getByTestId("notifications-empty"))).toBeVisible();

  return notifications;
}

const prompt = (page: Page) => page.getByTestId("notification-push-prompt");
const pushSwitch = (page: Page) => page.getByTestId("profile-push-switch");
const switchInput = (page: Page) => pushSwitch(page).locator("input");
// On or off as DRAWN — the switch's own state (its root's data-state). Since #355 its hidden input says the same to a
// screen reader: a click the app does not follow (turned on while never asked, the prompt answered no) no longer
// leaves that input natively checked under a switch drawn off — so the tests read both.
const switchDrawn = pushSwitch;
const deviceLine = (page: Page) => page.getByTestId("profile-push-device");
const storage = (page: Page, key: string) => page.evaluate((k) => window.localStorage.getItem(k), key);

/** The app's service worker's registration id, through the DevTools protocol (its push is delivered by id). */
async function workerRegistration(page: Page) {
  await expect
    .poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration("/"))?.active?.state ?? ""), {
      timeout: 15_000,
      message: "the app's service worker active",
    })
    .toBe("activated");
  const cdp = await page.context().newCDPSession(page);
  const registrations: { registrationId: string; scopeURL: string; isDeleted: boolean }[] = [];
  cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => registrations.push(...e.registrations));
  await cdp.send("ServiceWorker.enable");
  await expect
    .poll(() => registrations.find((r) => r.scopeURL === `${UI_URL}/` && !r.isDeleted)?.registrationId ?? "", {
      timeout: 10_000,
      message: "the worker's registration at /",
    })
    .not.toBe("");

  return { cdp, registrationId: registrations.find((r) => r.scopeURL === `${UI_URL}/` && !r.isDeleted)!.registrationId };
}

/** One notification the worker asked the browser to show. */
interface Shown {
  title: string;
  body: string;
  tag: string;
  url: string;
}

/** The app's service worker, made to record every notification it shows (`__shown`) — its own call, as made. */
async function recordShown(page: Page): Promise<Worker> {
  const isApps = (w: Worker) => w.url().endsWith("/sw.js");
  const worker =
    page.context().serviceWorkers().find(isApps) ??
    (await page.context().waitForEvent("serviceworker", { predicate: isApps, timeout: 15_000 }));
  await worker.evaluate(() => {
    const g = self as unknown as { __shown?: unknown[]; registration: ServiceWorkerRegistration };
    if (g.__shown) return;
    g.__shown = [];
    const show = g.registration.showNotification.bind(g.registration);
    g.registration.showNotification = (title: string, options?: NotificationOptions) => {
      g.__shown!.push({
        title,
        body: options?.body ?? "",
        tag: options?.tag ?? "",
        url: String((options?.data as { url?: string } | undefined)?.url ?? ""),
      });

      return show(title, options);
    };
  });

  return worker;
}

const shownBy = (worker: Worker) =>
  worker.evaluate(() => ((self as unknown as { __shown?: unknown[] }).__shown ?? []) as Shown[]);

test.describe("the live push in this browser: the row, the switch, the worker, the tap, the sign-out (#335)", () => {
  test.describe.configure({ mode: "serial", timeout: 150_000 });

  test("Setup: a selling team S, warehouses A and B, A's staff, a person in A and B — S's product and paying account", async () => {
    // TeamCreate names an EXISTING person as the Owner, so the owners are made first in a scratch team of root's.
    const scratch = await team("TEAM_TYPE_SELLING", `E2E NPushOpen Scratch ${SUFFIX}`, `NOX${SUFFIX}`, ROOT_USER_ID);
    const sOwner = await person(scratch, "sown", "ROLE_SELLING_ADMIN");
    const aOwner = await person(scratch, "aown", "ROLE_SELLING_ADMIN");
    const bOwner = await person(scratch, "bown", "ROLE_SELLING_ADMIN");

    ground.seller = await team("TEAM_TYPE_SELLING", ground.sellerName, `NOS${SUFFIX}`, sOwner.id);
    ground.whA = await team("TEAM_TYPE_WAREHOUSE", ground.whAName, `NOA${SUFFIX}`, aOwner.id);
    ground.whB = await team("TEAM_TYPE_WAREHOUSE", ground.whBName, `NOB${SUFFIX}`, bOwner.id);

    // One person in BOTH warehouses, a member of each before anything happens: staff of A, then added to B.
    const dual = await person(ground.whA, "dual", "ROLE_WAREHOUSE_STAFF");
    await asRoot("user.v1.UserService/TeamUserUpdate", { teamId: ground.whB, add: { userId: dual.id, role: "ROLE_WAREHOUSE_STAFF" } });

    ground.people = { sOwner, aOwner, bOwner, aStaff: await person(ground.whA, "astf", "ROLE_WAREHOUSE_STAFF"), dual };

    const category = (await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E NPushOpen ${SUFFIX}` })).category.id;
    const product = (
      await asRoot("product.v1.ProductService/ProductCreate", {
        teamId: ground.seller,
        productCodePart: `NO${SUFFIX}`,
        name: "Kaos Push",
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
          name: `E2E npushopen restock ${SUFFIX}`,
          holderName: "E2E",
          accountNumber: `E2E-NPO-${SUFFIX}`,
          openingBalance: 0,
          openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
        })
      ).account.id,
    );
  });

  test("Never asked: the Notifications page's top row offers Turn On — the browser's prompt, allowed → the row goes, this browser's token registered for the person, and their switch turned ON (it was off); S's restock to A is then pushed to that token naming A", async ({ page }) => {
    const p = ground.people;
    // Off from another device: Turn On's yes turns it on again — they asked for push.
    await setPush(p.dual, false);
    expect(await pushOn(p.dual), "the switch before").toBe(false);

    await answerThePrompt(page, "granted");
    const registers = watch(page, REGISTER);
    await home(page, p.dual, ground.whA);

    // Never at sign-in: nothing asked, nothing registered by the open alone.
    const notifications = await openPage(page);
    await expect(prompt(page)).toHaveAttribute("data-state", "ask");
    await expect(prompt(page)).toContainText("Turn on notifications");
    await expect(prompt(page).getByTestId("notification-push-hint")).toHaveText("Hear about it on this device, even while the app is closed.");
    await expect(notifications.getByTestId("notification-push-ask")).toHaveText("Turn On");
    expect(await page.evaluate(() => (window as unknown as { __promptsShown: number }).__promptsShown), "prompts before the button").toBe(0);
    expect(registers, "registers before the button").toHaveLength(0);

    const registered = answered(page, REGISTER);
    const switched = answered(page, SETTING_SET);
    await notifications.getByTestId("notification-push-ask").click();
    const reg = await registered;
    expect(reg.status(), "NotificationDeviceRegister").toBe(200);
    const sent = reg.request().postDataJSON() as { token?: string; platform?: string };
    expect(sent.token ?? "", "the token registered").toMatch(/^fake-web-[0-9a-f-]{36}$/);
    expect(sent.platform, "a desktop browser").toBe("NOTIFICATION_DEVICE_PLATFORM_WEB");
    const set = await switched;
    expect(set.status(), "NotificationPushSettingSet").toBe(200);
    expect((set.request().postDataJSON() as { pushOn?: boolean }).pushOn, "the switch turned on").toBe(true);

    expect(await page.evaluate(() => (window as unknown as { __promptsShown: number }).__promptsShown), "the prompt shown once").toBe(1);
    await expect(prompt(page)).toHaveCount(0);
    expect(await storage(page, PUSH_TOKEN_KEY), "the token kept for sign-out").toBe(sent.token);
    expect(await storage(page, FAKE_TOKEN_KEY), "the browser's own fake token").toBe(sent.token);
    expect(await pushOn(p.dual), "the switch after").toBe(true);
    // Registered once — the button's own, not again by the open.
    expect(registers).toHaveLength(1);

    // The device is the person's: S's next restock to A is pushed to it, naming A.
    ground.r1 = await raiseRestockToA();
    const pushed = await pushFor(sent.token!, ground.r1);
    expect(pushed.teamId).toBe(ground.whA);
    expect(pushed.teamName).toBe(ground.whAName);
    ground.pushR1 = pushed.raw;
    ground.liveToken = sent.token!;
  });

  test("Never asked, the prompt answered no: the row turns to the how-to and nothing is registered; on Profile the switch is off but usable ('asks this browser'), turning it on asks — blocked → off and locked with the how-to", async ({ page }) => {
    const p = ground.people;
    await answerThePrompt(page, "denied");
    const registers = watch(page, REGISTER);
    const sets = watch(page, SETTING_SET);
    await home(page, p.aStaff, ground.whA);

    const notifications = await openPage(page);
    await expect(prompt(page)).toHaveAttribute("data-state", "ask");
    await notifications.getByTestId("notification-push-ask").click();
    await expect(prompt(page)).toHaveAttribute("data-state", "blocked");
    await expect(prompt(page)).toContainText("Notifications are blocked in this browser");
    await expect(prompt(page).getByTestId("notification-push-hint")).toHaveText("Click the lock beside the address → Notifications → Allow.");
    await expect(notifications.getByTestId("notification-push-ask")).toHaveCount(0);

    // Profile, a fresh load (never asked again): the switch off, usable, and the line says turning it on asks.
    await page.goto("/profile");
    await expect(page.getByTestId("profile-notifications")).toBeVisible();
    await expect(page.getByTestId("profile-notifications")).toContainText("Push notifications");
    await expect(switchDrawn(page)).toHaveAttribute("data-state", "unchecked");
    await expect(switchInput(page)).not.toBeChecked();
    await expect(switchInput(page)).toBeEnabled();
    await expect(deviceLine(page)).toHaveAttribute("data-state", "unasked");
    await expect(deviceLine(page)).toHaveText("Turning it on asks this browser for permission.");

    await pushSwitch(page).click();
    await expect(deviceLine(page)).toHaveAttribute("data-state", "blocked");
    await expect(deviceLine(page)).toHaveText("Click the lock beside the address → Notifications → Allow.");
    await expect(switchDrawn(page)).toHaveAttribute("data-state", "unchecked");
    // #355: the refused click left the input checked under a switch drawn off — now both say off.
    await expect(switchInput(page)).not.toBeChecked();
    await expect(switchInput(page)).toBeDisabled();
    expect(await page.evaluate(() => (window as unknown as { __promptsShown: number }).__promptsShown), "the profile's prompt").toBe(1);

    // Nothing registered, nothing set, no token kept.
    expect(registers, "NotificationDeviceRegister sent").toHaveLength(0);
    expect(sets, "NotificationPushSettingSet sent").toHaveLength(0);
    expect(await storage(page, PUSH_TOKEN_KEY)).toBeNull();
  });

  test("Allowed already: each open registers this browser once — not again on moving to Profile; the switch reads ON with 'receives', off sends Set(false) and the line goes, on sends Set(true)", async ({ page }) => {
    const p = ground.people;
    const token = planted(3);
    await allowed(page, token);
    const registers = watch(page, REGISTER);
    const firstRegister = answered(page, REGISTER);
    await home(page, p.dual, ground.whA);
    expect((await firstRegister).status()).toBe(200);
    expect((registers[0]!.postDataJSON() as { token?: string }).token).toBe(token);

    // Allowed: no row at the Notifications page's top — opening it by the menu is moving inside the app, not an open.
    await openPage(page);
    await expect(prompt(page)).toHaveCount(0);
    expect(registers, "registers after opening the Notifications page").toHaveLength(1);

    // A second open (a reload) registers again — it keeps the token's last-used fresh.
    const secondRegister = answered(page, REGISTER);
    await page.reload();
    expect((await secondRegister).status()).toBe(200);
    expect(registers).toHaveLength(2);

    // Moving inside the app is not an open.
    await page.getByTestId("user-menu").click();
    await page.getByTestId("user-menu-profile").click();
    await expect(page).toHaveURL(/\/profile$/);
    await expect(pushSwitch(page)).not.toHaveAttribute("data-loading", "");
    await expect(switchDrawn(page)).toHaveAttribute("data-state", "checked");
    await expect(switchInput(page)).toBeChecked();
    await expect(switchInput(page)).toBeEnabled();
    await expect(deviceLine(page)).toHaveAttribute("data-state", "allowed");
    await expect(deviceLine(page)).toHaveText("This browser receives push notifications.");
    expect(registers, "registers after moving to Profile").toHaveLength(2);

    // Off: the person's switch, on the server; no "receives" line while it is off.
    let set = answered(page, SETTING_SET);
    await pushSwitch(page).click();
    expect((await set).status()).toBe(200);
    expect(((await set).request().postDataJSON() as { pushOn?: boolean }).pushOn ?? false).toBe(false);
    await expect(switchDrawn(page)).toHaveAttribute("data-state", "unchecked");
    await expect(switchInput(page)).not.toBeChecked();
    await expect(deviceLine(page)).toHaveCount(0);
    expect(await pushOn(p.dual), "the server's switch after off").toBe(false);

    // On again.
    set = answered(page, SETTING_SET);
    await pushSwitch(page).click();
    expect((await set).status()).toBe(200);
    expect(((await set).request().postDataJSON() as { pushOn?: boolean }).pushOn).toBe(true);
    await expect(switchDrawn(page)).toHaveAttribute("data-state", "checked");
    await expect(switchInput(page)).toBeChecked();
    await expect(deviceLine(page)).toHaveAttribute("data-state", "allowed");
    expect(await pushOn(p.dual), "the server's switch after on").toBe(true);
    expect(registers, "registers at the end").toHaveLength(2);
  });

  test("A push on this browser: S's restock R2 to A is pushed to its token; delivered to the app's service worker it shows 'S sent a restock' · 'Restock #R2 · A', tagged for the item, its tap address the push's page — and the open page's Notifications count is read again", async ({ page }) => {
    const p = ground.people;
    const token = planted(4);
    await allowed(page, token);
    const registered = answered(page, REGISTER);
    await home(page, p.dual, ground.whA);
    expect((await registered).status()).toBe(200);
    const { cdp, registrationId } = await workerRegistration(page);

    // The count as the page read it: R1 only — the menu's Notifications figure (#353).
    await expect(menuCount(page)).toHaveText("1");

    ground.r2 = await raiseRestockToA();
    await itemInA(p.dual, ground.r2);
    const pushed = await pushFor(token, ground.r2);
    expect(pushed.teamName).toBe(ground.whAName);
    ground.pushR2 = pushed.raw;
    const notificationId = id((JSON.parse(pushed.raw) as Json).notification?.id);
    expect(notificationId, "the push's item id").not.toBe("0");

    // What the worker asks the browser to show, recorded in the worker itself (its own showNotification call, as made):
    // the browser's own list of shown notifications (getNotifications) stayed empty for 15 s in a full run on the e2e
    // PC (12-10) while the same check passed alone — the browser's display, not the app's call.
    // FCM's data message, delivered to the worker as the browser would — again (the worker found and its recording set
    // up anew) if nothing was shown in 5 s.
    const tag = `notification-${notificationId}`;
    let shown: Shown | undefined;
    await expect(async () => {
      const worker = await recordShown(page);
      await cdp.send("ServiceWorker.deliverPushMessage", {
        origin: UI_URL,
        registrationId,
        data: JSON.stringify({ data: { push: pushed.raw } }),
      });
      await expect
        .poll(
          async () => {
            shown = (await shownBy(worker)).find((s) => s.tag === tag);

            return shown !== undefined;
          },
          { timeout: 5_000, message: `the worker's notification ${tag}` },
        )
        .toBe(true);
    }).toPass({ timeout: 20_000 });
    expect(shown!.title).toBe(`${ground.sellerName} sent a restock`);
    expect(shown!.body).toBe(`Restock #${ground.r2} · ${ground.whAName}`);
    expect(shown!.url).toBe(`/notifications/open?push=${encodeURIComponent(pushed.raw)}`);

    // The open page heard of it: the menu's count read again, no reload, no focus.
    await expect(menuCount(page)).toHaveText("2", { timeout: 10_000 });
  });

  test("A tap: the push's page on team B → the tab switches to A, R2 read for this person and its restock opened; on A → R1 opened and read; an unreadable push → home", async ({ page }) => {
    const p = ground.people;
    expect(ground.pushR1, "R1's push (the Turn On test)").not.toBe("");
    expect(ground.pushR2, "R2's push (the worker test)").not.toBe("");
    expect(await unread(p.dual, ground.whA), "A's unread before").toBe(2);

    // On B, a push for A: the tab moves to A and goes on to the record. Signed in with no team planted (a planted team
    // would be planted again on the switch's reload), then into B through the switcher.
    await signIn(page, p.dual.username, PASSWORD);
    await switchTo(page, ground.whB, ground.whBName);
    await page.goto(`/notifications/open?push=${encodeURIComponent(ground.pushR2)}`);
    await expect(page).toHaveURL(new RegExp(`/inventories/restock/${ground.r2}(\\?|$)`), { timeout: 20_000 });
    await expect(page.getByTestId("team-switcher")).toContainText(ground.whAName);
    await expect.poll(() => unread(p.dual, ground.whA), { message: "R2 read" }).toBe(1);

    // On A, a push for A: the record opened in place of the page, the item read.
    await page.goto(`/notifications/open?push=${encodeURIComponent(ground.pushR1)}`);
    await expect(page).toHaveURL(new RegExp(`/inventories/restock/${ground.r1}(\\?|$)`), { timeout: 20_000 });
    await expect(page.getByTestId("team-switcher")).toContainText(ground.whAName);
    await expect.poll(() => unread(p.dual, ground.whA), { message: "R1 read" }).toBe(0);

    // Not a push: home.
    await page.goto(`/notifications/open?push=${encodeURIComponent("not a push")}`);
    await expect(page).toHaveURL(new RegExp(`^${UI_URL}/?$`), { timeout: 20_000 });
  });

  test("Sign-out unregisters this browser: NotificationDeviceUnregister with its token, the token forgotten — S's next restock to A reaches the person's other device, never this one", async ({ page }) => {
    const p = ground.people;
    const token = planted(6);
    await allowed(page, token);
    const registered = answered(page, REGISTER);
    await home(page, p.dual, ground.whA);
    expect((await registered).status()).toBe(200);
    expect(await storage(page, PUSH_TOKEN_KEY)).toBe(token);

    const unregistered = answered(page, UNREGISTER);
    await page.getByTestId("user-menu").click();
    await page.getByTestId("sign-out").click();
    const off = await unregistered;
    expect(off.status(), "NotificationDeviceUnregister").toBe(200);
    expect((off.request().postDataJSON() as { token?: string }).token).toBe(token);
    await expect(page).toHaveURL(/\/login$/);
    expect(await storage(page, PUSH_TOKEN_KEY)).toBeNull();

    // The next notification: the person's still-registered device gets it, this browser's token does not.
    const r3 = await raiseRestockToA();
    await pushFor(ground.liveToken, r3);
    expect((await pushes(token)).filter((x) => x.recordId === r3), "pushes on the signed-out token").toHaveLength(0);
  });
});
