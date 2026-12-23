import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { SUFFIX } from "../shared/restock_helpers";
import { asRoot, signInAs, today } from "../shared/metric_ground";

// ── a shop's account is set from the SHOP's side, and is called Shop Account — #249 + #254 ──────────────────────────
//
// The acceptance rows came after the slice (docs/acceptances/financial_account/account.md *shop account from the shop
// side*, written 2026-12-04): its two e2e givens (50 Set Shop Account from the list, 51 Change Account on the shop's
// page) are the describes named as the givens below; givens 52–56 are `frontend` (stories), and every other check here
// is a step named `regression: …`. The rules:
//   docs/technical/frontend/shops_decision.md#the-withdrawal-account-is-set-from-the-shop-side (accepted 2026-12-04):
//     the Shops list's row ⋯ gains *Set Shop Account* (`shop-withdrawal-set-<code>`, right after the primary CS item;
//     the phone's row sheet too), the shop page's card gains *Link Account* (`shop-withdrawal-link`, none) / *Change
//     Account* (`shop-withdrawal-change`, beside *Open Account ›*, linked). All three open ONE centred dialog
//     `shop-account`, *Shop Account for {shop}*: the team's ACTIVE accounts (never `unknown`, never archived), the
//     first / moves / already line under the pick (`shop-account-current`), Save through FinancialAccountShopSet, the
//     toast *{shop} withdraws into {account} now*. No active account: the dialog says so (`shop-account-none`), links
//     Financial Accounts in a NEW tab, Save off. Who: owner and admin (canSetShopAccount); a CS keeps *Open Financial
//     Accounts ›* in the none state; a closed shop offers neither door.
//   …#a-shops-account-is-called-akun-toko (#254): the card, its nav line, the menu item and the dialog say Shop Account.
//   docs/business/financial_account/context_decision.md#a-shop-names-the-account-it-withdraws-into — one account per
//   shop: a move takes it off the old account.
//   docs/business/shop/context_decision.md#a-closed-shop-takes-no-new-account-link.
//
// GROUND (beforeAll, as root, from the test runner), the UI in English:
//   team A (selling, root its owner) — selling:owner, selling:admin, selling:cs (granted on NONE and LINKED);
//     accounts MAIN "BCA Utama" and PAYROLL "BCA Gaji" (active), OLD "BCA Lama" (opened at 0, archived) and an
//     `unknown` one (UNKNOWN_SHOP's withdrawal, pushed to financial_account's listener);
//     shops LIST (the owner links it from the list), CARD (the admin links it from the card, then moves it), NONE (never
//     linked), LINKED (→ MAIN), SHUT (closed, never linked), SHUT_LINKED (→ MAIN, then closed), UNKNOWN_SHOP.
//   team B (selling, root its owner) — its own selling:owner; NO active account: only an archived "BCA Tutup" and an
//     `unknown` one (from its second shop's withdrawal); BARE, the shop whose dialog has nothing to offer.
//
// Seeds: usernames `e2eht3…`, team codes `HTA` / `HTB`, shop codes `HT<letter>`, account numbers `58<SUFFIX><n>`.

const PASSWORD = "e2e-ht3-pass-1";

const USERS = {
  owner: { username: `e2eht3own${SUFFIX}`, role: "ROLE_SELLING_OWNER", name: `ShopAcct Owner ${SUFFIX}` },
  admin: { username: `e2eht3adm${SUFFIX}`, role: "ROLE_SELLING_ADMIN", name: `ShopAcct Admin ${SUFFIX}` },
  cs: { username: `e2eht3cs${SUFFIX}`, role: "ROLE_SELLING_CS", name: `ShopAcct CS ${SUFFIX}` },
  // Team B's owner — a team with no active account.
  bare: { username: `e2eht3bare${SUFFIX}`, role: "ROLE_SELLING_OWNER", name: `ShopAcct Bare ${SUFFIX}` },
} as const;
type Who = keyof typeof USERS;

const TEAM = { name: `E2E Akun Toko ${SUFFIX}`, code: `HTA${SUFFIX}` }; // at most 10 characters
const BARE_TEAM = { name: `E2E Akun Toko Kosong ${SUFFIX}`, code: `HTB${SUFFIX}` };

const SHOPS = {
  list: { name: `E2E Toko Daftar ${SUFFIX}`, code: `HTL${SUFFIX}` },
  card: { name: `E2E Toko Kartu ${SUFFIX}`, code: `HTC${SUFFIX}` },
  none: { name: `E2E Toko Belum ${SUFFIX}`, code: `HTN${SUFFIX}` },
  linked: { name: `E2E Toko Terhubung ${SUFFIX}`, code: `HTK${SUFFIX}` },
  shut: { name: `E2E Toko Tutup ${SUFFIX}`, code: `HTX${SUFFIX}` },
  shutLinked: { name: `E2E Toko Lama ${SUFFIX}`, code: `HTY${SUFFIX}` },
  unknown: { name: `E2E Toko Tanpa Akun ${SUFFIX}`, code: `HTU${SUFFIX}` },
  // account.md givens 50 / 51 — the acceptance's own Shop 1 (one each, so neither test leans on the other).
  g50: { name: `E2E Toko Satu ${SUFFIX}`, code: `HTS${SUFFIX}` },
  g51: { name: `E2E Toko Pindah ${SUFFIX}`, code: `HTP${SUFFIX}` },
} as const;
type ShopKey = keyof typeof SHOPS;

const BARE_SHOPS = {
  bare: { name: `E2E Toko Sepi ${SUFFIX}`, code: `HTE${SUFFIX}` },
  unknown: { name: `E2E Toko Sepi Lain ${SUFFIX}`, code: `HTV${SUFFIX}` },
} as const;

// Team A's accounts (names are per team; numbers app-wide — `58` starts no other spec's).
const MAIN = "BCA Utama";
const PAYROLL = "BCA Gaji";
const OLD = "BCA Lama";
const BARE_OLD = "BCA Tutup";
const number = (n: number) => `58${SUFFIX}${n}`;

// en.json — shops.withdrawal.*, financialAccounts.shops.*, financialAccounts.toast.shopSet, financialAccounts.select.empty.
const EN = {
  title: "Shop Account",
  none: "No shop account",
  set: "Set Shop Account",
  link: "Link Account",
  change: "Change Account",
  openAccount: "Open Account",
  openAccounts: "Open Financial Accounts",
  closedNone: "A closed shop takes no new account link — reopen it to link one.",
  noActive: "This team has no active account yet — open one in Financial Accounts, then choose it here.",
  noAccountToChoose: "No account to choose",
  closeStopsAccount: "No new shop account can be linked to it",
  dialogTitle: (shop: string) => `Shop Account for ${shop}`,
  first: (shop: string) => `${shop} names no account yet — its withdrawals start landing here.`,
  moves: (shop: string, from: string, to: string) => `${shop} withdraws into ${from} now — it moves to ${to}.`,
  already: (shop: string) => `${shop} already withdraws here.`,
  toast: (shop: string, account: string) => `${shop} withdraws into ${account} now`,
};

const ground = {
  team: "",
  bareTeam: "",
  shop: {} as Record<ShopKey, string>,
  bareShop: "",
  main: "",
  payroll: "",
  old: "",
  unknown: "",
  bareOld: "",
  bareUnknown: "",
};

test.describe.configure({ timeout: 120_000 });

// Settlement's withdrawal row, as the broker pushes it to financial_account's listener route
// (account_wants_to_point_a_shop_here.spec.ts's withdrawal): a shop that names no account gets an `unknown` one.
function withdrawal(eventId: string, teamId: string, shopId: string, change: number) {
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
      postedOn: today(),
      occurredOn: today(),
    },
  };

  return {
    message: {
      data: Buffer.from(JSON.stringify(event)).toString("base64"),
      attributes: { event_type: "warehouse.events.v1.SettlementLogPosted" },
      messageId: `${eventId}-${Date.now()}`,
    },
    subscription: "projects/warehouse-dev/subscriptions/financial-account-withdrawal",
  };
}

/** The accounts a shop withdraws into (FinancialAccountList {filter:{shopId}}, archived too), as root. */
async function accountsOfShop(teamId: string, shopId: string, types?: string[]): Promise<string[]> {
  const list = await asRoot<{ ids?: string[] }>("financial_account.v1.FinancialAccountService/FinancialAccountList", {
    teamId,
    filter: { shopId, includeArchived: true, ...(types ? { types } : {}) },
    dataRequest: ["FINANCIAL_ACCOUNT_LIST_DATA_TYPE_ACCOUNT"],
    page: { page: 1, limit: 10 },
  });

  return (list.ids ?? []).map(String);
}

/** A withdrawal from a shop that names no account: its `unknown` account, once the listener has made it. */
async function unknownAccountOf(teamId: string, shopId: string, eventId: string): Promise<string> {
  const res = await fetch(`${API_URL}/event/financial-account-withdrawal/push`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(withdrawal(eventId, teamId, shopId, -50_000)),
  });
  expect(res.status, `withdrawal push ${eventId}`).toBe(200);

  let id = "";
  await expect
    .poll(
      async () => {
        id = (await accountsOfShop(teamId, shopId, ["FINANCIAL_ACCOUNT_TYPE_UNKNOWN"]))[0] ?? "";
        return id;
      },
      { message: `the unknown account of shop ${shopId}`, timeout: 30_000 },
    )
    .not.toBe("");

  return id;
}

test.beforeAll(async () => {
  test.setTimeout(180_000);

  const makeTeam = async (name: string, teamCode: string) =>
    String(
      (
        await asRoot<{ team: { id: string } }>("team.v1.TeamService/TeamCreate", {
          type: "TEAM_TYPE_SELLING",
          name,
          teamCode,
          ownerUserId: ROOT_USER_ID,
        })
      ).team.id,
    );
  const makeUser = async (teamId: string, who: Who) =>
    String(
      (
        await asRoot<{ user: { id: string } }>("user.v1.UserService/CreateUser", {
          teamId,
          username: USERS[who].username,
          password: PASSWORD,
          name: USERS[who].name,
          role: USERS[who].role,
        })
      ).user.id,
    );
  const makeShop = async (teamId: string, shop: { name: string; code: string }) =>
    String(
      (
        await asRoot<{ shop: { id: string } }>("selling.v1.ShopService/ShopCreate", {
          teamId,
          name: shop.name,
          shopCode: shop.code,
          marketplace: "MARKETPLACE_SHOPEE",
        })
      ).shop.id,
    );
  // An active bank BCA, opened at Rp 0 (so it may be archived at once — an-account-is-archived-only-at-zero).
  const open = async (teamId: string, name: string, accountNumber: string) =>
    String(
      (
        await asRoot<{ account: { id: string } }>("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name,
          accountNumber,
          holderName: "PT Melati",
          openingBalance: 0,
          openingOn: today(),
        })
      ).account.id,
    );
  const archive = (teamId: string, accountId: string) =>
    asRoot("financial_account.v1.FinancialAccountService/FinancialAccountArchive", { teamId, accountId });
  const point = (teamId: string, shopId: string, accountId: string) =>
    asRoot("financial_account.v1.FinancialAccountService/FinancialAccountShopSet", { teamId, shopId, accountId });

  // ── team A ──
  const team = await makeTeam(TEAM.name, TEAM.code);
  ground.team = team;
  await makeUser(team, "owner");
  await makeUser(team, "admin");
  const cs = await makeUser(team, "cs");
  for (const key of Object.keys(SHOPS) as ShopKey[]) ground.shop[key] = await makeShop(team, SHOPS[key]);
  // The CS works NONE and LINKED — granted on them, as a shop's CS is.
  for (const key of ["none", "linked"] as const) {
    await asRoot("selling.v1.ShopService/ShopUserAdd", { teamId: team, shopId: ground.shop[key], userId: cs });
  }

  ground.main = await open(team, MAIN, number(1));
  ground.payroll = await open(team, PAYROLL, number(2));
  ground.old = await open(team, OLD, number(3));
  await archive(team, ground.old);
  ground.unknown = await unknownAccountOf(team, ground.shop.unknown, `e2e-ht3-unknown-a-${SUFFIX}`);

  // LINKED and SHUT_LINKED withdraw into MAIN; SHUT and SHUT_LINKED are then closed (a link made while open stays).
  await point(team, ground.shop.linked, ground.main);
  await point(team, ground.shop.shutLinked, ground.main);
  // account.md given 51: Shop 1 withdraws into Account 1 (MAIN) before the when.
  await point(team, ground.shop.g51, ground.main);
  for (const key of ["shut", "shutLinked"] as const) {
    await asRoot("selling.v1.ShopService/ShopClose", { teamId: team, shopId: ground.shop[key] });
  }

  // ── team B: no active account ──
  const bare = await makeTeam(BARE_TEAM.name, BARE_TEAM.code);
  ground.bareTeam = bare;
  await makeUser(bare, "bare");
  ground.bareShop = await makeShop(bare, BARE_SHOPS.bare);
  const bareOther = await makeShop(bare, BARE_SHOPS.unknown);
  ground.bareOld = await open(bare, BARE_OLD, number(4));
  await archive(bare, ground.bareOld);
  ground.bareUnknown = await unknownAccountOf(bare, bareOther, `e2e-ht3-unknown-b-${SUFFIX}`);
});

/** Signed in as `who`, working in their team. */
async function as(page: Page, who: Who) {
  await signInAs(page, USERS[who].username, PASSWORD, who === "bare" ? ground.bareTeam : ground.team);
}

/** The Shops list — the Open tab, or the Closed one. */
async function gotoShops(page: Page, status: "open" | "closed" = "open") {
  await page.goto(status === "closed" ? "/shops?status=closed" : "/shops");
  await expect(page.getByTestId("shops-page")).toBeVisible();
  await expect(page.getByTestId("shops-table")).toBeVisible();
}

/** A row's ⋯ clicked: its menu (desktop) or its bottom sheet (phone), open. */
async function openRowMenu(page: Page, code: string): Promise<Locator> {
  await page.getByTestId(`shop-actions-${code}`).click();
  const menu = page.getByTestId(`shop-row-menu-${code}`);
  await expect(menu).toBeVisible();

  return menu;
}

/** The shop's page, its Shop Account card read (not loading). */
async function gotoShop(page: Page, shopId: string): Promise<Locator> {
  await page.goto(`/shops/${shopId}`);
  await expect(page.getByTestId("shop-detail-page")).toBeVisible();
  const card = page.getByTestId("shop-withdrawal-card");
  await expect(card).toBeVisible();
  await expect(card.getByTestId("shop-withdrawal-loading")).toHaveCount(0);

  return card;
}

/** The dialog, by its title. */
const dialogOf = (page: Page, shop: string) => page.getByRole("dialog", { name: EN.dialogTitle(shop), exact: true });

/** The test ids of what `scope` holds that match `selector`, in reading order. */
const idsIn = (scope: Locator, selector: string) =>
  scope.locator(selector).evaluateAll((els) => els.map((el) => el.getAttribute("data-testid") ?? ""));

/** Opens the dialog's account picker and picks `accountId`. */
async function pick(page: Page, accountId: string) {
  const dialog = page.getByTestId("shop-account");
  await dialog.getByTestId("shop-account-select").click();
  await dialog.getByTestId(`shop-account-select-option-${accountId}`).click();
}

/** Save: FinancialAccountShopSet answers 200, the dialog closes, the toast says where the shop withdraws now. */
async function save(page: Page, toast: string) {
  // Watched from before the click — a toast is brief.
  const seen = page
    .getByText(toast, { exact: true })
    .first()
    .waitFor({ state: "visible", timeout: 20_000 })
    .then(
      () => true,
      () => false,
    );
  const answered = page.waitForResponse((res) => res.url().endsWith("FinancialAccountService/FinancialAccountShopSet"));
  await page.getByTestId("shop-account-save").click();
  const answer = await answered;
  expect(answer.status(), await answer.text()).toBe(200);
  await expect(page.getByTestId("shop-account")).toBeHidden();
  expect(await seen, `the toast "${toast}"`).toBe(true);
}

/** An account's page: its Linked shops card lists `shopKey` — or does not. */
async function accountPageLists(page: Page, accountId: string, name: string, shopKey: ShopKey, listed: boolean) {
  await page.goto(`/financial-accounts/${accountId}`);
  await expect(page.getByTestId("account-name-heading")).toHaveText(name);
  const shops = page.getByTestId("account-shops");
  await expect(shops).toBeVisible();
  const row = page.getByTestId(`account-shop-${accountId}-${ground.shop[shopKey]}`);
  // The card shows its first links and a "+N" (`account-links-more-<id>`) — the rest only in that button's dialog,
  // which lists every one (`account-links-shop-<shopId>`). MAIN holds six shops by the acceptance givens' turn.
  const more = page.getByTestId(`account-links-more-${accountId}`);
  await expect(shops.getByTestId(/^account-shop-/).first().or(page.getByTestId("account-shops-none"))).toBeVisible();
  if ((await more.count()) > 0) {
    await more.click();
    const all = page.getByTestId(`account-links-dialog-${accountId}`);
    await expect(all).toBeVisible();
    const inAll = all.getByTestId(`account-links-shop-${ground.shop[shopKey]}`);
    if (listed) {
      await expect(inAll).toBeVisible();
      await expect(all).toContainText(SHOPS[shopKey].name);
    } else {
      await expect(inAll).toHaveCount(0);
      await expect(all).not.toContainText(SHOPS[shopKey].name);
    }
    await page.keyboard.press("Escape");
    await expect(all).toBeHidden();

    return;
  }
  if (listed) {
    await expect(row).toBeVisible();
    await expect(shops).toContainText(SHOPS[shopKey].name);
  } else {
    await expect(row).toHaveCount(0);
    await expect(shops).not.toContainText(SHOPS[shopKey].name);
  }
}

test.describe("regression: the Shops list's row ⋯ sets the shop's account — Set Shop Account (#249 · #254)", () => {
  test("selling:owner — Set Shop Account sits after the primary CS item, opens Shop Account for <shop>, offers the active accounts only, and Save links the shop", async ({
    page,
  }) => {
    const shop = SHOPS.list;
    const shopId = ground.shop.list;
    expect(await accountsOfShop(ground.team, shopId), "LIST names no account before the when").toEqual([]);

    await as(page, "owner");
    await gotoShops(page);
    const menu = await openRowMenu(page, shop.code);

    await test.step("regression: the row's ⋯ holds Set Shop Account right after the primary CS item, before Close", async () => {
      expect(await idsIn(menu, '[role="menuitem"]')).toEqual([
        `edit-${shop.code}`,
        `shop-primary-change-${shop.code}`,
        `shop-withdrawal-set-${shop.code}`,
        `close-${shop.code}`,
      ]);
      await expect(menu.getByTestId(`shop-withdrawal-set-${shop.code}`)).toHaveText(EN.set);
    });

    await menu.getByTestId(`shop-withdrawal-set-${shop.code}`).click();
    const dialog = page.getByTestId("shop-account");

    await test.step("regression: it opens ONE centred dialog, Shop Account for <shop>", async () => {
      await expect(dialogOf(page, shop.name)).toBeVisible();
      await expect(dialog).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(1);
      await expect(menu).toBeHidden();
      // Centred across the page (a dialog, not a side sheet).
      const box = await dialog.boundingBox();
      const width = page.viewportSize()?.width ?? 0;
      expect(box, "the dialog's box").not.toBeNull();
      expect(Math.abs(box!.x + box!.width / 2 - width / 2), "the dialog's centre off the page's centre (px)").toBeLessThan(4);
      // Nothing picked yet: no line, Save off.
      await expect(dialog.getByTestId("shop-account-current")).toHaveCount(0);
      await expect(page.getByTestId("shop-account-save")).toBeDisabled();
    });

    await test.step("regression: the picker offers the team's active accounts only — never its unknown account, never an archived one", async () => {
      await dialog.getByTestId("shop-account-select").click();
      const options = dialog.locator('[data-testid^="shop-account-select-option-"]');
      await expect(options).toHaveCount(2);
      expect((await idsIn(dialog, '[data-testid^="shop-account-select-option-"]')).sort()).toEqual(
        [`shop-account-select-option-${ground.main}`, `shop-account-select-option-${ground.payroll}`].sort(),
      );
      await expect(dialog.getByTestId(`shop-account-select-option-${ground.main}`)).toContainText(MAIN);
      await expect(dialog.getByTestId(`shop-account-select-option-${ground.payroll}`)).toContainText(PAYROLL);
      await expect(dialog.getByTestId(`shop-account-select-option-${ground.unknown}`)).toHaveCount(0);
      await expect(dialog.getByTestId(`shop-account-select-option-${ground.old}`)).toHaveCount(0);
      await dialog.getByTestId(`shop-account-select-option-${ground.main}`).click();
    });

    await test.step("regression: under the pick, the first-link line", async () => {
      await expect(dialog.getByTestId("shop-account-current")).toHaveText(EN.first(shop.name));
      await expect(page.getByTestId("shop-account-save")).toBeEnabled();
    });

    await test.step("regression: Save — the toast says the shop withdraws into the account now", async () => {
      await save(page, EN.toast(shop.name, MAIN));
    });

    await test.step("regression: the link is real — FinancialAccountList by the shop answers the account, and its page lists the shop", async () => {
      expect(await accountsOfShop(ground.team, shopId)).toEqual([ground.main]);
      await accountPageLists(page, ground.main, MAIN, "list", true);
    });
  });
});

test.describe("regression: the shop page's Shop Account card sets the shop's account — Link Account / Change Account (#249 · #254)", () => {
  test("selling:admin — none → Link Account → linked; Change Account → already here / moves from the old account → the old account lists the shop no more", async ({
    page,
  }) => {
    const shop = SHOPS.card;
    const shopId = ground.shop.card;
    await as(page, "admin");
    const card = await gotoShop(page, shopId);
    const dialog = page.getByTestId("shop-account");

    await test.step("regression: the card and its nav line are called Shop Account; none says No shop account and offers Link Account", async () => {
      await expect(card.getByText(EN.title, { exact: true })).toBeVisible();
      await expect(page.getByTestId("section-nav-withdrawal")).toContainText(EN.title);
      await expect(card.getByTestId("shop-withdrawal-none")).toContainText(EN.none);
      await expect(card.getByTestId("shop-withdrawal-link")).toHaveText(EN.link);
      await expect(card.getByTestId("shop-withdrawal-open-accounts")).toHaveCount(0);
    });

    await test.step("regression: Link Account opens the same dialog — first link, Save, the card shows the account", async () => {
      await card.getByTestId("shop-withdrawal-link").click();
      await expect(dialogOf(page, shop.name)).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(1);
      await pick(page, ground.payroll);
      await expect(dialog.getByTestId("shop-account-current")).toHaveText(EN.first(shop.name));
      await save(page, EN.toast(shop.name, PAYROLL));
      await expect(card.getByTestId("shop-withdrawal-name")).toHaveText(PAYROLL);
      expect(await accountsOfShop(ground.team, shopId)).toEqual([ground.payroll]);
    });

    await test.step("regression: linked — the account with Open Account › and Change Account beside it", async () => {
      await expect(card.getByTestId("shop-withdrawal-account")).toBeVisible();
      await expect(card.getByTestId("shop-withdrawal-number")).toContainText(number(2));
      await expect(card.getByTestId("shop-withdrawal-open")).toHaveText(EN.openAccount);
      await expect(card.getByTestId("shop-withdrawal-change")).toHaveText(EN.change);
      await expect(card.getByTestId("shop-withdrawal-none")).toHaveCount(0);
    });

    await card.getByTestId("shop-withdrawal-change").click();
    await expect(dialogOf(page, shop.name)).toBeVisible();

    await test.step("regression: the account it withdraws into already — already withdraws here, Save off", async () => {
      await pick(page, ground.payroll);
      await expect(dialog.getByTestId("shop-account-current")).toHaveText(EN.already(shop.name));
      await expect(page.getByTestId("shop-account-save")).toBeDisabled();
    });

    await test.step("regression: another account — moves from the old account to the new one", async () => {
      await pick(page, ground.main);
      await expect(dialog.getByTestId("shop-account-current")).toHaveText(EN.moves(shop.name, PAYROLL, MAIN));
      await expect(page.getByTestId("shop-account-save")).toBeEnabled();
    });

    await test.step("regression: Save — the card shows the new account, and the shop names it alone (one account per shop)", async () => {
      await save(page, EN.toast(shop.name, MAIN));
      await expect(card.getByTestId("shop-withdrawal-name")).toHaveText(MAIN);
      expect(await accountsOfShop(ground.team, shopId)).toEqual([ground.main]);
    });

    await test.step("regression: Open Account › opens the new account, which lists the shop", async () => {
      await card.getByTestId("shop-withdrawal-open").click();
      await expect(page).toHaveURL(new RegExp(`/financial-accounts/${ground.main}$`));
      await expect(page.getByTestId("account-name-heading")).toHaveText(MAIN);
      await expect(page.getByTestId(`account-shop-${ground.main}-${shopId}`)).toBeVisible();
    });

    await test.step("regression: the old account no longer lists the shop", async () => {
      await accountPageLists(page, ground.payroll, PAYROLL, "card", false);
      await expect(page.getByTestId("account-shops-none")).toBeVisible();
    });
  });
});

// ── account.md — shop account from the shop side, the e2e givens (50, 51; the frontend ones are stories) ───────────
// Seed words → this spec's data: Shop 1 = G50 / G51 (one per given), Account 1 = MAIN "BCA Utama", Account 2 = PAYROLL
// "BCA Gaji". The when opens the Shops page from the sidebar (open menu Shops).

/** open menu Shops — the sidebar's Shops item. */
async function openMenuShops(page: Page) {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const link = page.locator('a[href="/shops"]').first();
  await expect(async () => {
    await link.click();
    await expect(page).toHaveURL(/\/shops$/, { timeout: 5_000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByTestId("shops-page")).toBeVisible();
  await expect(page.getByTestId("shops-table")).toBeVisible();
}

test.describe("selling:owner wants a shop's withdrawals to land in an account (Shop 1 names no account yet · Shop 1 pointed at Account 1)", () => {
  test("selling:owner open menu Shops, action: Set Shop Account (Shop 1 names no account yet · Shop 1 pointed at Account 1)", async ({
    page,
  }) => {
    const shop = SHOPS.g50;
    const shopId = ground.shop.g50;
    expect(await accountsOfShop(ground.team, shopId), "the given: Shop 1 names no account yet").toEqual([]);

    await as(page, "owner");
    await openMenuShops(page);
    const menu = await openRowMenu(page, shop.code);
    await menu.getByTestId(`shop-withdrawal-set-${shop.code}`).click();
    const dialog = page.getByTestId("shop-account");
    await expect(dialogOf(page, shop.name)).toBeVisible();
    // the given: Shop 1 pointed at Account 1.
    await pick(page, ground.main);

    await test.step("then: says Shop 1 names no account yet", async () => {
      await expect(dialog.getByTestId("shop-account-current")).toHaveText(EN.first(shop.name));
    });

    await test.step("then: Shop 1 's withdrawals land in Account 1 from now on", async () => {
      await save(page, EN.toast(shop.name, MAIN));
      expect(await accountsOfShop(ground.team, shopId)).toEqual([ground.main]);
    });

    await test.step("then: Shop 1 under Account 1 's linked shops", async () => {
      await accountPageLists(page, ground.main, MAIN, "g50", true);
    });
  });
});

test.describe("selling:owner wants a shop's withdrawals to land in an account (Shop 1 withdraws into Account 1 · Shop 1 pointed at Account 2)", () => {
  test("selling:owner open menu Shops, Shop 1, action: Change Account (Shop 1 withdraws into Account 1 · Shop 1 pointed at Account 2)", async ({
    page,
  }) => {
    const shop = SHOPS.g51;
    const shopId = ground.shop.g51;
    expect(await accountsOfShop(ground.team, shopId), "the given: Shop 1 withdraws into Account 1").toEqual([ground.main]);

    await as(page, "owner");
    await openMenuShops(page);
    // Shop 1 — its row opens its page.
    await page.getByTestId(`open-shop-${shop.code}`).click();
    await expect(page).toHaveURL(new RegExp(`/shops/${shopId}$`));
    const card = page.getByTestId("shop-withdrawal-card");
    await expect(card.getByTestId("shop-withdrawal-name")).toHaveText(MAIN);
    await card.getByTestId("shop-withdrawal-change").click();
    const dialog = page.getByTestId("shop-account");
    await expect(dialogOf(page, shop.name)).toBeVisible();
    // the given: Shop 1 pointed at Account 2.
    await pick(page, ground.payroll);

    await test.step("then: says Shop 1 moves from Account 1 to Account 2", async () => {
      // The line names both: "<shop> withdraws into <Account 1> now — it moves to <Account 2>."
      await expect(dialog.getByTestId("shop-account-current")).toHaveText(EN.moves(shop.name, MAIN, PAYROLL));
      await save(page, EN.toast(shop.name, PAYROLL));
    });

    await test.step("then: Shop 1 's page shows Account 2 under Shop Account", async () => {
      await page.reload();
      await expect(page.getByTestId("shop-detail-page")).toBeVisible();
      await expect(card).toBeVisible();
      await expect(card.getByText(EN.title, { exact: true })).toBeVisible();
      await expect(card.getByTestId("shop-withdrawal-name")).toHaveText(PAYROLL);
      expect(await accountsOfShop(ground.team, shopId)).toEqual([ground.payroll]);
    });

    await test.step("then: Shop 1 gone from Account 1 's linked shops", async () => {
      await accountPageLists(page, ground.main, MAIN, "g51", false);
    });
  });
});

test.describe("regression: a team with no active account — the dialog says so and links Financial Accounts in a new tab (#249)", () => {
  test("selling:owner — only an archived and an unknown account: the note, Open Financial Accounts in a new tab, Save off", async ({
    page,
  }) => {
    const shop = BARE_SHOPS.bare;
    // The given: the team holds an archived and an unknown account, and no active one.
    expect(ground.bareOld).not.toBe("");
    expect(ground.bareUnknown).not.toBe("");

    await as(page, "bare");
    const card = await gotoShop(page, ground.bareShop);
    await expect(card.getByTestId("shop-withdrawal-none")).toContainText(EN.none);
    await card.getByTestId("shop-withdrawal-link").click();
    await expect(dialogOf(page, shop.name)).toBeVisible();
    const dialog = page.getByTestId("shop-account");

    await test.step("regression: the dialog says the team has no active account, and nothing is offered", async () => {
      await expect(dialog.getByTestId("shop-account-none")).toBeVisible();
      await expect(dialog.getByTestId("shop-account-none-text")).toHaveText(EN.noActive);
      // a-picker-option-leads-with-its-kind: the account picker is a search field now — nothing to pick is its placeholder
      await expect(dialog.getByTestId("shop-account-select")).toHaveAttribute("placeholder", EN.noAccountToChoose);
      await expect(dialog.getByTestId("shop-account-current")).toHaveCount(0);
    });

    await test.step("regression: Save is off", async () => {
      await expect(page.getByTestId("shop-account-save")).toBeDisabled();
    });

    await test.step("regression: Open Financial Accounts opens the accounts page in a NEW tab, the dialog left open", async () => {
      const link = dialog.getByTestId("shop-account-open-accounts");
      await expect(link).toHaveText(EN.openAccounts);
      await expect(link).toHaveAttribute("target", "_blank");
      const opened = page.context().waitForEvent("page");
      await link.click();
      const tab = await opened;
      await tab.waitForLoadState();
      await expect(tab).toHaveURL(/\/financial-accounts$/);
      await expect.soft(tab.getByTestId("financial-accounts-page")).toBeVisible();
      await tab.close();
      await expect(page).toHaveURL(new RegExp(`/shops/${ground.bareShop}$`));
      await expect(dialogOf(page, shop.name)).toBeVisible();
    });
  });
});

test.describe("regression: who sets a shop's account — the owner and the admin, never a CS, never on a closed shop (#249)", () => {
  for (const who of ["owner", "admin"] as const) {
    test(`selling:${who} — the row's Set Shop Account, the card's Link Account (none) and Change Account (linked)`, async ({ page }) => {
      await as(page, who);
      await gotoShops(page);

      await test.step(`regression: selling:${who} gets Set Shop Account in the row's ⋯`, async () => {
        const menu = await openRowMenu(page, SHOPS.none.code);
        await expect(menu.getByTestId(`shop-withdrawal-set-${SHOPS.none.code}`)).toHaveText(EN.set);
        if (who === "owner") {
          // The close confirm's line, renamed with it (#254).
          await menu.getByTestId(`close-${SHOPS.none.code}`).click();
          await expect(page.getByTestId("close-shop-stops-account")).toHaveText(EN.closeStopsAccount);
          await page.getByTestId("confirm-dismiss").click();
          await expect(page.getByTestId("close-shop-explained")).toBeHidden();
        } else {
          await page.keyboard.press("Escape");
          await expect(menu).toBeHidden();
        }
      });

      await test.step(`regression: selling:${who} gets Link Account on a shop with no account`, async () => {
        const card = await gotoShop(page, ground.shop.none);
        await expect(card.getByTestId("shop-withdrawal-none")).toContainText(EN.none);
        await expect(card.getByTestId("shop-withdrawal-link")).toHaveText(EN.link);
        await expect(card.getByTestId("shop-withdrawal-open-accounts")).toHaveCount(0);
      });

      await test.step(`regression: selling:${who} gets Change Account beside Open Account › on a linked shop`, async () => {
        const card = await gotoShop(page, ground.shop.linked);
        await expect(card.getByTestId("shop-withdrawal-name")).toHaveText(MAIN);
        await expect(card.getByTestId("shop-withdrawal-open")).toHaveText(EN.openAccount);
        await expect(card.getByTestId("shop-withdrawal-change")).toHaveText(EN.change);
      });
    });
  }

  test("selling:cs — no Set Shop Account in the row's ⋯, no Link Account / Change Account on the card; Open Financial Accounts › stays in the none state", async ({
    page,
  }) => {
    await as(page, "cs");
    await gotoShops(page);

    await test.step("regression: the CS's row ⋯ holds no Set Shop Account", async () => {
      const menu = await openRowMenu(page, SHOPS.none.code);
      // The menu is drawn — its other items are there.
      await expect(menu.getByTestId(`shop-primary-change-${SHOPS.none.code}`)).toBeVisible();
      await expect(menu.getByTestId(`shop-withdrawal-set-${SHOPS.none.code}`)).toHaveCount(0);
      await expect(menu.getByRole("menuitem", { name: EN.set })).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();
    });

    await test.step("regression: none — No shop account with Open Financial Accounts ›, no Link Account", async () => {
      const card = await gotoShop(page, ground.shop.none);
      await expect(card.getByTestId("shop-withdrawal-none")).toContainText(EN.none);
      await expect(card.getByTestId("shop-withdrawal-open-accounts")).toHaveText(EN.openAccounts);
      await expect(card.getByTestId("shop-withdrawal-link")).toHaveCount(0);
    });

    await test.step("regression: linked — the account with Open Account ›, no Change Account", async () => {
      const card = await gotoShop(page, ground.shop.linked);
      await expect(card.getByTestId("shop-withdrawal-name")).toHaveText(MAIN);
      await expect(card.getByTestId("shop-withdrawal-open")).toHaveText(EN.openAccount);
      await expect(card.getByTestId("shop-withdrawal-change")).toHaveCount(0);
    });
  });

  test("selling:owner — a closed shop: no Set Shop Account in its row's ⋯, no Link Account / Change Account on its card", async ({ page }) => {
    await as(page, "owner");
    await gotoShops(page, "closed");

    await test.step("regression: a closed shop's row ⋯ holds no Set Shop Account", async () => {
      for (const key of ["shut", "shutLinked"] as const) {
        const code = SHOPS[key].code;
        await expect(page.getByTestId(`shop-closed-${code}`)).toBeVisible();
        const menu = await openRowMenu(page, code);
        expect(await idsIn(menu, '[role="menuitem"]')).toEqual([`shop-primary-change-${code}`, `reopen-${code}`]);
        await expect(menu.getByTestId(`shop-withdrawal-set-${code}`)).toHaveCount(0);
        await page.keyboard.press("Escape");
        await expect(menu).toBeHidden();
      }
    });

    await test.step("regression: a closed shop with no account — the card says it takes no new link, and offers none", async () => {
      const card = await gotoShop(page, ground.shop.shut);
      await expect(card.getByTestId("shop-withdrawal-none")).toContainText(EN.none);
      await expect(card.getByTestId("shop-withdrawal-closed")).toHaveText(EN.closedNone);
      await expect(card.getByTestId("shop-withdrawal-link")).toHaveCount(0);
      await expect(card.getByTestId("shop-withdrawal-open-accounts")).toHaveCount(0);
    });

    await test.step("regression: a closed shop linked while open — the account and Open Account ›, no Change Account", async () => {
      const card = await gotoShop(page, ground.shop.shutLinked);
      await expect(card.getByTestId("shop-withdrawal-name")).toHaveText(MAIN);
      await expect(card.getByTestId("shop-withdrawal-open")).toHaveText(EN.openAccount);
      await expect(card.getByTestId("shop-withdrawal-change")).toHaveCount(0);
    });
  });
});

test.describe("regression: a phone's row sheet holds Set Shop Account (#249)", () => {
  test("selling:owner on a phone (390 wide) — the row's sheet lists Set Shop Account after the primary CS item, and it opens the dialog", async ({
    page,
  }) => {
    const shop = SHOPS.none;
    await page.setViewportSize({ width: 390, height: 844 });
    await as(page, "owner");
    await gotoShops(page);
    const sheet = await openRowMenu(page, shop.code);

    await test.step("regression: the sheet lists Set Shop Account right after the primary CS item, before Close", async () => {
      expect(await idsIn(sheet, "button[data-testid]")).toEqual([
        `edit-${shop.code}`,
        `shop-primary-change-${shop.code}`,
        `shop-withdrawal-set-${shop.code}`,
        `close-${shop.code}`,
      ]);
      await expect(sheet.getByTestId(`shop-withdrawal-set-${shop.code}`)).toHaveText(EN.set);
    });

    await test.step("regression: it opens Shop Account for <shop>", async () => {
      await sheet.getByTestId(`shop-withdrawal-set-${shop.code}`).click();
      await expect(sheet).toBeHidden();
      await expect(dialogOf(page, shop.name)).toBeVisible();
      await expect(page.getByTestId("shop-account-save")).toBeDisabled();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("shop-account")).toBeHidden();
      // Closed without a save: still no account.
      expect(await accountsOfShop(ground.team, ground.shop.none)).toEqual([]);
    });
  });
});
