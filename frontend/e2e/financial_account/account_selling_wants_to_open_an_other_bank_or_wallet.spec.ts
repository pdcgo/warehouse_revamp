import { expect, test } from "@playwright/test";
import type { Locator, Page, Response } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { SUFFIX, api, login } from "../shared/restock_helpers";

// regression (#306, no acceptance row): a bank or a wallet outside the list is a bank or a wallet account like any
// other — docs/business/financial_account/context_decision.md#bank-and-wallet-offer-other (the owner's own instruction,
// 2026-12-08). Each picked provider list ENDS with its other provider: a bank account offers BCA · BNI · Jago · Other
// bank (Bank lain), a digital wallet ShopeePay · Other wallet (Dompet lain); a new wallet still opens on ShopeePay; once
// an other provider is picked the name's example says which bank or wallet (Mandiri / GoPay); the server takes Bank
// lain only with a bank account and Dompet lain only with a wallet (the existing providers still save in any pair); and
// Set Account's *Complete details* offers the same lists, so an unknown account can become a Bank lain one.
//
// No given in docs/acceptances lists the provider choices (the decision's own *acceptance* row), so every describe here
// is `regression: …` — the marking script cannot match it.
//
// The ground (root, once): per test a selling team of its own and its selling owner; test 4's team also has a shop
// that names no account and its Rp 300.000 withdrawal, which the listener posts to an unknown account.

const PASSWORD = "e2e-acct-other-pass-1";

type Seat = 1 | 2 | 3 | 4;
const SEATS = [1, 2, 3, 4] as const;

// A username is lowercase letters and digits only; a team code (and test 4's shop code) at most 10 characters:
// "OBK", the seat's digit, the 6-digit SUFFIX.
const SEAT = Object.fromEntries(
  SEATS.map((s) => [
    s,
    {
      username: `e2eaccoth${s}own${SUFFIX}`,
      team: `E2E Akun Lain ${s} ${SUFFIX}`,
      code: `OBK${s}${SUFFIX}`,
    },
  ]),
) as Record<Seat, { username: string; team: string; code: string }>;

const SHOP = `E2E Melati Lain ${SUFFIX}`;

// Account numbers are recorded once app-wide (a-real-account-is-recorded-once): ten digits, "57", the SUFFIX, then
// the account's two — no other spec's numbers start "57".
const NUM = {
  bank: `57${SUFFIX}01`,
  wallet: `57${SUFFIX}02`,
  walletAsBank: `57${SUFFIX}03`,
  bankAsWallet: `57${SUFFIX}04`,
  walletBca: `57${SUFFIX}05`,
  identified: `57${SUFFIX}06`,
};

// FinancialAccountProvider on the options' test ids: BCA 2 · BNI 3 · Jago 4 · ShopeePay 5 · Other bank 7 · Other wallet 8.
const OTHER_BANK = 7;
const OTHER_WALLET = 8;

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

// Rupiah as the app prints it: "Rp 300.000".
const rp = (n: number) => `Rp ${n.toLocaleString("id-ID")}`;

type Ground = { team: string; shop?: string; unknown?: string };
const ground = {} as Record<Seat, Ground>;

// Settlement's withdrawal row, as the broker pushes it to financial_account's listener route
// (account_wants_to_set_account.spec.ts's withdrawal).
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

// The team's account ids, asked with the signed-in user's own token.
async function listIds(page: Page, teamId: string, filter: Record<string, unknown>): Promise<string[]> {
  const list = (await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountList", {
    teamId,
    filter,
    dataRequest: ["FINANCIAL_ACCOUNT_LIST_DATA_TYPE_ACCOUNT"],
    page: { page: 1, limit: 20 },
  })) as { ids?: string[] };

  return (list.ids ?? []).map(String);
}

// The real contract with the signed-in user's token, answering instead of throwing — for a refusal.
async function send(page: Page, method: string, body: unknown): Promise<{ status: number; json: { code?: string; message?: string } }> {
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

      return { status: res.status, json: await res.json().catch(() => ({})) };
    },
    [method, body, API_URL] as const,
  );
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  for (const s of SEATS) {
    const seat = SEAT[s];
    const team = await api(page, "team.v1.TeamService/TeamCreate", {
      name: seat.team,
      teamCode: seat.code,
      type: "TEAM_TYPE_SELLING",
      ownerUserId: ROOT_USER_ID,
    });
    const teamId = String(team.team.id);
    await api(page, "user.v1.UserService/CreateUser", {
      teamId,
      username: seat.username,
      password: PASSWORD,
      name: `Akun Lain ${s} selling:owner ${SUFFIX}`,
      role: "ROLE_SELLING_OWNER",
    });
    ground[s] = { team: teamId };
  }

  // Seat 4: a shop naming no account, and its Rp 300.000 withdrawal — the listener makes the unknown account.
  const shop = String(
    (
      await api(page, "selling.v1.ShopService/ShopCreate", {
        teamId: ground[4].team,
        name: SHOP,
        shopCode: SEAT[4].code,
        marketplace: "MARKETPLACE_TIKTOK",
      })
    ).shop.id,
  );
  const eventId = `e2e-acct-other-${SUFFIX}`;
  const res = await page.request.post(`${API_URL}/event/financial-account-withdrawal/push`, {
    data: withdrawal(eventId, ground[4].team, shop, -300_000),
  });
  expect(res.status(), `withdrawal push ${eventId}`).toBe(200);
  let unknown = "";
  await expect
    .poll(
      async () => {
        unknown = (await listIds(page, ground[4].team, { types: ["FINANCIAL_ACCOUNT_TYPE_UNKNOWN"] }))[0] ?? "";

        return unknown;
      },
      { timeout: 30_000 },
    )
    .not.toBe("");
  ground[4] = { ...ground[4], shop, unknown };

  await page.close();
});

// The owner signs in, works in the seat's team (the active team is per tab, in sessionStorage — TeamContext), and opens
// the Akun list through the side menu's Accounts group (its children stay mounted while it is shut — open it first).
async function openMenuAccounts(page: Page, s: Seat) {
  await login(page, SEAT[s].username, PASSWORD);
  await page.evaluate((team) => window.sessionStorage.setItem("warehouse_revamp.team", team), ground[s].team);
  await page.goto("/");
  await expect(page.getByTestId("team-switcher")).toContainText(SEAT[s].team);

  const group = page.getByTestId("nav-group-toggle-nav.financialAccounts");
  const item = page.getByTestId("nav-group-nav.financialAccounts").locator('a[href="/financial-accounts"]');
  await expect(item).toHaveCount(1);
  // Under load the first click can land while the home page is still settling: retry until the address moves.
  await page.waitForLoadState("networkidle");
  await expect(async () => {
    if (!(await item.isVisible())) await group.click();
    await item.click();
    await expect(page).toHaveURL(/\/financial-accounts$/, { timeout: 5_000 });
  }).toPass({ timeout: 30_000 });

  await expect(page.getByTestId("financial-accounts-page")).toBeVisible();
  await expect(
    page.getByTestId("financial-accounts-table").or(page.getByTestId("financial-accounts-empty")).first(),
  ).toBeVisible();
}

// A provider picked from a Chakra Select — open, click the option, and retry while the trigger does not say it yet (a
// click swallowed under load leaves the box as it was; raise's *Paid from* pick is the pattern).
async function pickProvider(trigger: Locator, option: Locator, label: string) {
  await expect(async () => {
    if ((await trigger.innerText()).includes(label)) return;
    if (!(await option.isVisible())) await trigger.click({ timeout: 2_000 });
    await option.click({ timeout: 2_000 });
    await expect(trigger).toContainText(label, { timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

// The provider list, in its order, as drawn in the open picker.
async function optionsOf(trigger: Locator, scope: Locator, testId: string, last: number): Promise<Locator> {
  const options = scope.locator(`[data-testid^="${testId}-option-"]`);
  await expect(async () => {
    if (!(await scope.getByTestId(`${testId}-option-${last}`).isVisible())) await trigger.click({ timeout: 2_000 });
    await expect(scope.getByTestId(`${testId}-option-${last}`)).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });

  return options;
}

const createAnswer = (page: Page) =>
  page.waitForResponse((r: Response) => r.url().endsWith("FinancialAccountService/FinancialAccountCreate"));

type Created = { account: { id: string; type: string; provider: string } };

// The account's own page, opened from its row: its name, its provider badge beside it, its type and number under it.
async function openAccountPage(page: Page, id: string, name: string) {
  await page.getByTestId(`account-row-${id}`).getByText(name, { exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/financial-accounts/${id}(\\?|$)`));
  await expect(page.getByTestId("account-name-heading")).toHaveText(name);
}

test.describe("regression: selling owner opens a bank or a wallet outside the list (#306 bank-and-wallet-offer-other)", () => {
  test.describe.configure({ timeout: 150_000 });

  test("selling:owner New Account — a bank account ends its list with Other bank (Bank lain)", async ({ page }) => {
    const name = "Mandiri Operasional";
    await openMenuAccounts(page, 1);

    await page.getByTestId("open-create-account").click();
    const form = page.getByTestId("account-form");
    await expect(form).toBeVisible();
    await form.getByTestId("account-type-2").click(); // Bank account
    const nameField = form.getByTestId("account-name");
    await expect.soft(nameField).toHaveAttribute("placeholder", "e.g. BCA Operasional");

    const trigger = form.getByTestId("account-provider");
    await test.step("the bank list is BCA · BNI · Jago · Other bank — the other provider last", async () => {
      const options = await optionsOf(trigger, form, "account-provider", OTHER_BANK);
      await expect(options).toHaveText(["BCA", "BNI", "Jago", "Other bank"]);
    });

    await pickProvider(trigger, form.getByTestId(`account-provider-option-${OTHER_BANK}`), "Other bank");
    await test.step("the name's example says which bank — Mandiri", async () => {
      await expect(nameField).toHaveAttribute("placeholder", "e.g. Mandiri Operasional");
    });

    await nameField.fill(name);
    await form.getByTestId("account-number").fill(NUM.bank);
    await form.getByTestId("account-holder").fill("PT Melati");
    await form.getByTestId("account-opening").fill("250000");
    const answered = createAnswer(page);
    await form.getByTestId("account-form-save").click();
    const answer = await answered;
    expect(answer.status(), "FinancialAccountCreate takes Bank lain with a bank account").toBe(200);
    const { account } = (await answer.json()) as Created;
    const id = String(account.id);
    await expect(form).toBeHidden();

    await test.step("saved as an ordinary bank account, provider Other bank", async () => {
      expect(account.type).toBe("FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT");
      expect(account.provider).toBe("FINANCIAL_ACCOUNT_PROVIDER_OTHER_BANK");
      const row = page.getByTestId(`account-row-${id}`);
      await expect(row).toContainText(name);
      await expect(row).toContainText("Other bank");
      await expect(page.getByTestId(`account-number-${id}`)).toHaveText(NUM.bank);
      await expect(page.getByTestId(`account-balance-${id}`)).toHaveText(rp(250_000));
      // A real account, never Lainnya: no *No account set yet* warning.
      await expect(page.getByTestId(`account-not-set-${id}`)).toHaveCount(0);
    });

    await test.step("its page: Other bank beside the name, a bank account with its number, no unknown notice", async () => {
      await openAccountPage(page, id, name);
      const head = page.getByTestId("account-name-heading").locator("..");
      await expect(head).toContainText("Other bank");
      await expect(page.getByTestId("account-identity")).toContainText("Bank account");
      await expect(page.getByTestId("account-identity")).toContainText(NUM.bank);
      await expect(page.getByTestId("account-unknown-explained")).toHaveCount(0);
    });

    await test.step("in Indonesian the badge reads Bank lain", async () => {
      await page.evaluate(() => window.localStorage.setItem("warehouse.lang", "id"));
      await page.reload();
      await expect(page.getByTestId("account-name-heading")).toHaveText(name);
      await expect(page.getByTestId("account-name-heading").locator("..")).toContainText("Bank lain");
      await expect(page.getByTestId("account-identity")).toContainText("Rekening bank");
    });
  });

  test("selling:owner New Account — a digital wallet opens on ShopeePay and ends its list with Other wallet (Dompet lain)", async ({
    page,
  }) => {
    const name = "GoPay Operasional";
    await openMenuAccounts(page, 2);

    await page.getByTestId("open-create-account").click();
    const form = page.getByTestId("account-form");
    await expect(form).toBeVisible();
    await form.getByTestId("account-type-1").click(); // Digital wallet

    const trigger = form.getByTestId("account-provider");
    const nameField = form.getByTestId("account-name");
    await test.step("a new wallet still opens on ShopeePay", async () => {
      await expect(trigger).toContainText("ShopeePay");
      await expect(nameField).toHaveAttribute("placeholder", "e.g. BCA Operasional");
    });

    await test.step("the wallet list is ShopeePay · Other wallet — the other provider last", async () => {
      const options = await optionsOf(trigger, form, "account-provider", OTHER_WALLET);
      await expect(options).toHaveText(["ShopeePay", "Other wallet"]);
    });

    await pickProvider(trigger, form.getByTestId(`account-provider-option-${OTHER_WALLET}`), "Other wallet");
    await test.step("the name's example says which wallet — GoPay", async () => {
      await expect(nameField).toHaveAttribute("placeholder", "e.g. GoPay Operasional");
    });

    await nameField.fill(name);
    await form.getByTestId("account-number").fill(NUM.wallet);
    await form.getByTestId("account-opening").fill("75000");
    const answered = createAnswer(page);
    await form.getByTestId("account-form-save").click();
    const answer = await answered;
    expect(answer.status(), "FinancialAccountCreate takes Dompet lain with a wallet").toBe(200);
    const { account } = (await answer.json()) as Created;
    const id = String(account.id);
    await expect(form).toBeHidden();

    await test.step("saved as an ordinary wallet, provider Other wallet", async () => {
      expect(account.type).toBe("FINANCIAL_ACCOUNT_TYPE_WALLET");
      expect(account.provider).toBe("FINANCIAL_ACCOUNT_PROVIDER_OTHER_WALLET");
      const row = page.getByTestId(`account-row-${id}`);
      await expect(row).toContainText(name);
      await expect(row).toContainText("Other wallet");
      await expect(page.getByTestId(`account-number-${id}`)).toHaveText(NUM.wallet);
      await expect(page.getByTestId(`account-balance-${id}`)).toHaveText(rp(75_000));
      await expect(page.getByTestId(`account-not-set-${id}`)).toHaveCount(0);
    });

    await test.step("in Indonesian the list's badge reads Dompet lain", async () => {
      await page.evaluate(() => window.localStorage.setItem("warehouse.lang", "id"));
      await page.reload();
      const row = page.getByTestId(`account-row-${id}`);
      await expect(row).toContainText(name);
      await expect(row).toContainText("Dompet lain");
    });
  });

  test("selling:owner — the server takes Bank lain only with a bank account and Dompet lain only with a wallet", async ({
    page,
  }) => {
    await openMenuAccounts(page, 3);
    const teamId = ground[3].team;
    const create = (type: string, provider: string, name: string, accountNumber: string) =>
      send(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId,
        type: `FINANCIAL_ACCOUNT_TYPE_${type}`,
        provider: `FINANCIAL_ACCOUNT_PROVIDER_${provider}`,
        name,
        accountNumber,
        openingBalance: 0,
        openingOn: today(),
      });

    await test.step("an existing provider still saves in any pair (a wallet named BCA) — the control", async () => {
      const ok = await create("WALLET", "BCA", "Wallet BCA", NUM.walletBca);
      expect(ok.status, JSON.stringify(ok.json)).toBe(200);
    });

    for (const [type, provider, name, number] of [
      ["WALLET", "OTHER_BANK", "Wallet as Bank lain", NUM.walletAsBank],
      ["BANK_ACCOUNT", "OTHER_WALLET", "Bank as Dompet lain", NUM.bankAsWallet],
      ["CASH", "OTHER_BANK", "Kas as Bank lain", ""],
    ] as const) {
      await test.step(`refused: type ${type} with provider ${provider}`, async () => {
        const refused = await create(type, provider, name, number);
        expect(refused.status, JSON.stringify(refused.json)).toBe(400);
        expect(refused.json.code).toBe("invalid_argument");
        expect(refused.json.message ?? "").toContain("Bank lain goes only with a bank account");
      });
    }

    await test.step("the team holds only the control account", async () => {
      expect(await listIds(page, teamId, {})).toHaveLength(1);
    });
  });

  test("selling:owner Set Account — Complete details offers Other bank, and the unknown account becomes it", async ({
    page,
  }) => {
    const name = "Mandiri TikTok";
    const u = ground[4].unknown!;
    await openMenuAccounts(page, 4);

    // The given on screen: the unknown account named by its shop, Rp 300.000, *No account set yet*.
    const row = page.getByTestId(`account-row-${u}`);
    await expect(row).toContainText(SHOP);
    await expect(page.getByTestId(`account-balance-${u}`)).toHaveText(rp(300_000));
    await expect(page.getByTestId(`account-not-set-${u}`)).toBeVisible();

    await page.getByTestId(`account-actions-${u}`).click();
    await page.getByTestId(`account-identify-${u}`).click();
    const dialog = page.getByTestId("identify");
    await expect(dialog).toBeVisible();
    await page.getByTestId("identify-fill").click();
    await dialog.getByTestId("identify-type-2").click(); // Bank account

    const trigger = dialog.getByTestId("identify-provider");
    await test.step("the fill-in's bank list ends with Other bank", async () => {
      const options = await optionsOf(trigger, dialog, "identify-provider", OTHER_BANK);
      await expect(options).toHaveText(["BCA", "BNI", "Jago", "Other bank"]);
    });

    await pickProvider(trigger, dialog.getByTestId(`identify-provider-option-${OTHER_BANK}`), "Other bank");
    const nameField = dialog.getByTestId("identify-name");
    await test.step("the name's example says which bank — Mandiri TikTok", async () => {
      await expect(nameField).toHaveAttribute("placeholder", "e.g. Mandiri TikTok");
    });

    await dialog.getByTestId("identify-number").fill(NUM.identified);
    await dialog.getByTestId("identify-holder").fill("PT Melati");
    await nameField.fill(name);
    await expect(page.getByTestId("identify-save")).toBeEnabled();
    const answered = page.waitForResponse((r: Response) =>
      r.url().endsWith("FinancialAccountService/FinancialAccountIdentify"),
    );
    await page.getByTestId("identify-save").click();
    expect((await answered).status(), "FinancialAccountIdentify takes Bank lain with a bank account").toBe(200);
    await expect(dialog).toBeHidden();

    await test.step("the same account is now Mandiri TikTok, Other bank, its Rp 300.000 kept", async () => {
      await page.goto("/financial-accounts");
      await expect(page.getByTestId("financial-accounts-table")).toBeVisible();
      const same = page.getByTestId(`account-row-${u}`);
      await expect(same).toContainText(name);
      await expect(same).toContainText("Other bank");
      await expect(page.getByTestId(`account-number-${u}`)).toHaveText(NUM.identified);
      await expect(page.getByTestId(`account-balance-${u}`)).toHaveText(rp(300_000));
      await expect(page.getByTestId(`account-not-set-${u}`)).toHaveCount(0);
      expect(await listIds(page, ground[4].team, { types: ["FINANCIAL_ACCOUNT_TYPE_UNKNOWN"] })).toHaveLength(0);
    });
  });
});
