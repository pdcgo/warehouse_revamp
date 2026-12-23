import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";
import { openPayments, paymentRows } from "../shared/payments_page";

// ── make payment — the e2e check behind docs/acceptances/balance/payment.md ────────────────────────────────────────────
//
// payment.md · 1 · selling:owner · make payment — `wants to pay a debt (owes Warehouse 1 Rp 50.000 · pays Rp 50.000 ·
// 1 proof · Account 1 operational)`: ONE test, as the selling team's Owner, one test.step("then: …") per then. Its steps
// for payment 3's thens of the same case (`liability balance unchanged until confirmed`, `operational account balance
// unchanged until confirmed`) stay. The rows' statuses are the owner's, set by hand — never by this file.
//
// Case words → seeded data (names made unique by the run SUFFIX): `Warehouse 1` = W, `E2E PayMake WH …` (PYW…, its Owner
// reads the creditor's side) · the payer = selling team `E2E PayMake AO …` (PYAO…, its Owner pays) · `Account 1` = that
// team's operational `E2E PayMake AO BCA …` · owes Rp 50.000 = a courier's charge at the door (a restock accepted,
// *Restock Accepted* pushed to liability as the broker would) · pays Rp 50.000.
//
// Removed — proved by cheaper tests: 4 `… · warehouse tell to make payment` — unittest
// backend/services/liability_service/liability_v1/payment_acceptance_test.go › TestPaymentAcceptance_4_RecordClearsTheTell;
// 5–6 `owes nothing to the warehouse` — frontend/src/pages/liability-detail/stories/Payments.stories.tsx ›
// "5 · Owing nothing offers no payment" + _6_OwesNothingIsRefusedInWords; 7 `no proof` — Payments › "7 · No proof, no
// payment" (server: _0_APaymentWithNoProofIsRefused); 8 `amount more than debt` — _8_MoreThanTheDebtIsRecordedAsPending;
// 9–10 warehouse:owner · warehouse:admin `owes 1 selling team · after overpayment` — Payments › "9 · A warehouse pays a
// selling team" + _10_TheSellingTeamSeesTheWarehousesPayment; 11 `owes 1 cross team · product fee` —
// _11_ACrossTeamPaymentIsPendingForIt; who may pay (selling:admin too) — _0_WhoMayActOnAPayment.
//
// The WHEN, as the person does it: the payer's /liability/<W> page → Make Payment → amount, Paid from (the one
// operational account, pre-picked), a note, Attach Proof → Make Payment.
//
// Where each then is read:
// - `payment recorded as pending` — the payer's My Payment on Pembayaran, filtered by W (#458: the team page lists no
//   payment): the new row reads Pending with its amount; the server lists it RECORDED, from the operational account,
//   with one document. Recorded, the app is already there — on Pending, filtered by W (a `regression:` step).
// - `liability balance unchanged until confirmed` — the pair balance on BOTH sides and the payer's total, as before.
// - `operational account balance unchanged until confirmed` — the paying account's balance, read before and after.
// - `warehouse sees pending payment with proof` — W's Owner on Pembayaran's Other Team Payment, filtered by the payer:
//   the row reads Pending and offers Accept, and its proof opens — the download URL W is given serves the very bytes
//   the payer attached.
// - `warehouse sees payment awaiting confirmation on liability` — W's /liability list: the payer's row reads "1 to
//   accept", and the Awaiting tile and the server's count are one more than before.
// At the test's end W accepts it, and only then do the pair balance and the paying account move.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-paymake-pass-1";
// What the payer owes W, and pays: the courier's charge at the door.
const DEBT = 50_000;
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const user = (tag: string) => `e2epy${tag}${SUFFIX}`;
const rp = (n: number) => `Rp ${new Intl.NumberFormat("id-ID").format(n)}`;

interface Payer {
  team: string;
  name: string;
  account: string;
  accountName: string;
  // the person who pays: the team's Owner
  user: string;
}

const ground = {
  wh: "",
  whName: `E2E PayMake WH ${SUFFIX}`,
  whAccount: "",
  payer: {} as Payer,
};

// An RPC as the signed-in person — the status and the JSON body, never thrown.
async function call(page: Page, method: string, body: unknown) {
  return page.evaluate(
    async ([m, b, apiUrl]) => {
      const token =
        window.sessionStorage.getItem("warehouse_revamp.token") ?? window.localStorage.getItem("warehouse_revamp.token");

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

// A call that must succeed — its JSON body.
async function ok<T = any>(page: Page, method: string, body: unknown): Promise<T> {
  const res = await call(page, method, body);
  expect(res.status, `${method}: ${JSON.stringify(res.body)}`).toBe(200);

  return res.body as T;
}

// Work in the given team: the active team is per tab, in sessionStorage (TeamContext).
async function useTeam(page: Page, teamId: string) {
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamId);
}

// Somebody else on a page of their own, signed in through the form, working in their team.
async function pageOf(browser: Browser, username: string, teamId: string) {
  const p = await browser.newPage();
  await signIn(p, username, PASSWORD);
  await useTeam(p, teamId);

  return p;
}

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

// The account's balance as its team reads it — proto3 JSON leaves a zero out.
async function accountBalance(page: Page, teamId: string, accountId: string) {
  const res = await ok(page, "financial_account.v1.FinancialAccountService/FinancialAccountOverview", {
    teamId,
    filter: { accountIds: [accountId] },
    metricRequest: ["FINANCIAL_ACCOUNT_METRIC_DATA_TYPE_BALANCE"],
  });

  return Number(res.items?.[0]?.balance?.mapData?.[accountId]?.balance ?? 0);
}

// What a team owes in total, by the server. `+ 0` because a magnitude of nothing comes back as -0 (the negated sum of
// no negative balance), and toBe(0) tells -0 from 0.
async function totalPayable(page: Page, teamId: string) {
  const res = await ok(page, "liability.v1.LiabilityService/LiabilityPositionList", { teamId, page: { page: 1, limit: 50 } });

  return Number(res.totalPayable ?? 0) + 0;
}

// Every payment the team has not yet confirmed, across its counterparties (the nav badge's number).
async function awaitingOf(page: Page, teamId: string) {
  const res = await ok(page, "liability.v1.LiabilityService/LiabilityPositionList", { teamId, page: { page: 1, limit: 50 } });

  return Number(res.awaitingConfirmation ?? 0);
}

// The payments `payer` recorded to `creditor`, as the server lists them to the payer.
async function paymentsOf(page: Page, payer: string, creditor: string): Promise<Record<string, any>[]> {
  const res = await ok(page, "liability.v1.LiabilityPaymentService/LiabilityPaymentList", {
    teamId: payer,
    filter: { counterpartyId: creditor },
    page: { page: 1, limit: 50 },
  });
  const map = (res.items as { payment?: { mapData: Record<string, Record<string, any>> } }[]).find((it) => it.payment)
    ?.payment?.mapData;

  return Object.values(map ?? {}).filter((p) => String(p.payerTeamId) === payer);
}

// *Restock Accepted* as the broker pushes it to liability's listener — built from the restock the server returned.
function pushRestockAccepted(restock: Record<string, string | number>) {
  const acceptedAt = new Date(Number(restock.acceptedAtUnix) * 1000);
  const event = {
    eventId: `restock-accepted:${restock.id}`,
    occurredAt: acceptedAt.toISOString(),
    aggregateId: `restock:${restock.id}`,
    restockAccepted: {
      restockId: restock.id,
      teamId: restock.requestingTeamId,
      warehouseId: restock.warehouseId,
      acceptedOn: acceptedAt.toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
      acceptedAtUnix: restock.acceptedAtUnix,
      warehouseAdditionalCost: restock.warehouseAdditionalCost,
      warehouseAdditionalCostNote: restock.warehouseAdditionalCostNote,
      actorId: restock.acceptedByUserId,
    },
  };

  return {
    message: {
      data: Buffer.from(JSON.stringify(event)).toString("base64"),
      attributes: { event_type: "warehouse.events.v1.RestockAccepted" },
      messageId: `${event.eventId}-${Date.now()}`,
    },
    subscription: "projects/warehouse-dev/subscriptions/liability-restock-accepted",
  };
}

// *Liability Payment Accepted* as the broker pushes it to the financial accounts — the money leaving the payer's account.
function pushPaymentAccepted(payment: Record<string, string>) {
  const event = {
    eventId: `liability-payment-accepted:${payment.id}`,
    occurredAt: new Date(Number(payment.confirmedAtUnix) * 1000).toISOString(),
    aggregateId: `liability-payment:${payment.id}`,
    liabilityPaymentAccepted: {
      paymentId: payment.id,
      payerTeamId: payment.payerTeamId,
      creditorTeamId: payment.creditorTeamId,
      amount: payment.amount,
      fromAccountId: payment.fromAccountId,
      toAccountId: payment.toAccountId,
      actorId: payment.confirmedBy,
    },
  };

  return {
    message: {
      data: Buffer.from(JSON.stringify(event)).toString("base64"),
      attributes: { event_type: "warehouse.events.v1.LiabilityPaymentAccepted" },
      messageId: `${event.eventId}-${Date.now()}`,
    },
    subscription: "projects/warehouse-dev/subscriptions/financial-account-team-payment",
  };
}

// The pair page, loaded: its balance has rendered.
async function openPair(page: Page, counterpartyId: string) {
  await page.goto(`/liability/${counterpartyId}`);
  await expect(page.getByTestId("liability-detail-tab-all")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("liability-detail-balance")).toBeVisible();
}

// The payer's view of its own payments with the creditor: Pembayaran ▸ My Payment, filtered by that team. Since #458
// (the-team-page-links-its-payments-to-pembayaran) the team page lists no payment — shared/payments_page.ts.
async function openMine(page: Page, counterpartyId: string) {
  return openPayments(page, "mine", counterpartyId);
}

// The creditor's view of the payer's payments: Pembayaran ▸ Other Team Payment, filtered by the payer.
async function openTheirs(page: Page, counterpartyId: string) {
  return openPayments(page, "other", counterpartyId);
}

// THE WHEN — Make Payment on the open pair page: the amount, Paid from (the team's one operational account, pre-picked),
// a note, the proof attached. Returns the payment the server then lists, the one that was not there before.
async function makePayment(page: Page, payer: Payer, creditor: string, amount: number, note: string) {
  const before = new Set((await paymentsOf(page, payer.team, creditor)).map((p) => String(p.id)));

  await page.getByTestId("liability-detail-make-payment").click();
  await page.getByTestId("record-amount").fill(String(amount));
  // a-picker-option-leads-with-its-kind: the account picker is a search field now — the pick is its value
  await expect(page.getByTestId("record-from-account")).toHaveValue(payer.accountName);
  await page.getByTestId("record-note").fill(note);
  await page.getByTestId("record-proof-input").setInputFiles({
    name: "transfer.png",
    mimeType: "image/png",
    buffer: Buffer.from(PNG, "base64"),
  });
  await expect(page.getByTestId("record-proof-list")).toBeVisible();
  await expect(page.getByTestId("record-submit")).toBeEnabled();
  await page.getByTestId("record-submit").click();
  await expect(page.getByTestId("record-submit")).toBeHidden();

  let made: Record<string, any> | undefined;
  await expect
    .poll(async () => {
      made = (await paymentsOf(page, payer.team, creditor)).find((p) => !before.has(String(p.id)));

      return made !== undefined;
    })
    .toBe(true);

  return made!;
}

// `payment recorded as pending`, read on the payer's side: My Payment (Pembayaran, by W), and the server's record.
async function recordedAsPending(page: Page, payer: Payer, creditor: string, paid: Record<string, any>, amount: number) {
  expect.soft(paid.status).toBe("LIABILITY_PAYMENT_STATUS_RECORDED");
  expect.soft(Number(paid.amount)).toBe(amount);
  expect.soft(String(paid.fromAccountId)).toBe(payer.account);
  expect.soft((paid.documentIds as string[] | undefined) ?? []).toHaveLength(1);

  const mine = await openMine(page, creditor);
  await expect.soft(mine.getByTestId(`liability-payments-status-${paid.id}`)).toHaveText("Pending");
  await expect.soft(mine.getByTestId(`liability-payments-row-${paid.id}`)).toContainText(rp(amount));
}

// `<creditor> sees pending payment with proof` — on the creditor's Pembayaran, Other Team Payment by the payer: Pending,
// Accept offered, and the proof opens to the bytes the payer attached.
async function creditorSeesPendingWithProof(reader: Page, payerTeam: string, paymentId: string) {
  const theirs = await openTheirs(reader, payerTeam);
  await expect.soft(theirs.getByTestId(`liability-payments-status-${paymentId}`)).toHaveText("Pending");
  // Accept offered — in the row's ⋯ (#448: the row carries its acts; the step button only from 1440).
  await theirs.getByTestId(`liability-payments-actions-${paymentId}`).click();
  await expect.soft(reader.getByTestId(`liability-payments-accept-${paymentId}`)).toBeVisible();
  await reader.keyboard.press("Escape");

  const links = theirs.getByTestId(`liability-payments-row-${paymentId}`).locator('[data-testid^="liability-detail-proof-"]');
  await expect(links).toHaveCount(1);

  // The proof opens in a new tab: catch the URL it is given rather than open one (headless has no tab to look at).
  await reader.evaluate(() => {
    const w = window as unknown as { __opened: string[] };
    w.__opened = [];
    window.open = ((url?: string | URL) => {
      w.__opened.push(String(url));

      return null;
    }) as typeof window.open;
  });
  await links.first().click();
  await expect.poll(() => reader.evaluate(() => (window as unknown as { __opened: string[] }).__opened.length)).toBe(1);

  const url = await reader.evaluate(() => (window as unknown as { __opened: string[] }).__opened[0]!);
  const res = await reader.request.get(new URL(url, API_URL).toString());
  expect.soft(res.status()).toBe(200);
  expect.soft(Buffer.compare(await res.body(), Buffer.from(PNG, "base64"))).toBe(0);
}

test.describe.configure({ timeout: 180_000 });

test.beforeAll(async ({ browser, request }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string) =>
    String((await ok(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
  const member = async (teamId: string, username: string, role: string) =>
    ok(page, "user.v1.UserService/CreateUser", { teamId, username, password: PASSWORD, name: `PayMake ${username}`, role });
  const account = async (teamId: string, tag: string) => {
    const name = `E2E PayMake ${tag} BCA ${SUFFIX}`;
    const id = String(
      (
        await ok(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name,
          holderName: "PT E2E",
          accountNumber: `E2E-PYM-${tag}-${SUFFIX}`,
          openingBalance: 1_000_000,
          openingOn: today(),
        })
      ).account.id,
    );

    return { id, name };
  };

  // ── W, its Owner and its operational account.
  ground.wh = await team(ground.whName, `PYW${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
  await member(ground.wh, user("who"), "ROLE_WAREHOUSE_OWNER");
  ground.whAccount = (await account(ground.wh, "W")).id;

  const rack = String((await ok(page, "inventory.v1.RackService/RackCreate", { teamId: ground.wh, code: `py-${SUFFIX}` })).rack.id);
  const category = String((await ok(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E PayMake ${SUFFIX}` })).category.id);

  // ── the payer: a selling team, its Owner and its operational account.
  const name = `E2E PayMake AO ${SUFFIX}`;
  const payer = await team(name, `PYAO${SUFFIX}`, "TEAM_TYPE_SELLING");
  await member(payer, user("aown"), "ROLE_SELLING_OWNER");
  const acc = await account(payer, "AO");
  ground.payer = { team: payer, name, account: acc.id, accountName: acc.name, user: user("aown") };

  // ── what it owes W: the courier's Rp 50.000 at the door — a restock counted in, *Restock Accepted* pushed to liability.
  const product = (
    await ok(page, "product.v1.ProductService/ProductCreate", {
      teamId: payer,
      productCodePart: `PYAOP${SUFFIX}`,
      name: "Widget",
      categoryId: category,
    })
  ).product;
  const created = await ok(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: payer,
    warehouseId: ground.wh,
    financeAccountId: acc.id,
    items: [{ productId: product.id, productCode: product.productCode, name: "Widget", count: 2, total: 20_000 }],
  });
  const accepted = await ok(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: ground.wh,
    requestId: created.request.id,
    warehouseAdditionalCost: DEBT,
    warehouseAdditionalCostNote: "courier asked at the door",
    lines: (created.request.items as { id: string; count: string }[]).map((item) => ({
      itemId: item.id,
      receivedCount: item.count,
      placements: [{ placementId: rack, quantity: item.count }],
    })),
  });

  // Balance posts the courier's charge from *Restock Accepted* — once, however often it arrives.
  const res = await request.post(`${API_URL}/event/liability-restock-accepted/push`, {
    data: pushRestockAccepted(accepted.request),
  });
  expect(res.status()).toBe(200);
  await expect.poll(() => totalPayable(page, payer), { timeout: 20_000 }).toBe(DEBT);

  await page.close();
});

test.describe(
  "selling:owner wants to pay a debt (owes Warehouse 1 Rp 50.000 · pays Rp 50.000 · 1 proof · Account 1 operational)",
  () => {
    test("selling:owner make payment (owes Warehouse 1 Rp 50.000 · pays Rp 50.000 · 1 proof · Account 1 operational)", async ({
      page,
      browser,
      request,
    }) => {
      const t = ground.payer;
      await signIn(page, t.user, PASSWORD);
      await useTeam(page, t.team);
      const wh = await pageOf(browser, user("who"), ground.wh);

      const accountBefore = await accountBalance(page, t.team, t.account);
      const awaitingBefore = await awaitingOf(wh, ground.wh);

      // THE GIVEN, on the payer's page: it owes W Rp 50.000.
      await openPair(page, ground.wh);
      await expect(page.getByTestId("liability-detail-balance")).toHaveText(rp(DEBT));
      await expect(page.getByTestId("liability-detail-direction")).toHaveText("You owe them");

      const paid = await makePayment(page, t, ground.wh, DEBT, "transfer BCA, the courier's charge");

      // regression (#458, the-team-page-links-its-payments-to-pembayaran — owner: *"when after make payment, navigate to
      // my payment"*, and *"A"*: the links land on Menunggu): recorded on the team page, the app goes to Pembayaran ▸ My
      // Payment on the Pending (Menunggu) status tab, filtered by W — the new payment on top, waiting.
      await test.step("regression: after Make Payment the app is on Pembayaran, My Payment · Pending · that team, the new payment on top (#458)", async () => {
        await expect(page).toHaveURL(new RegExp(`/liability/payments\\?tab=mine&status=waiting&team=${ground.wh}$`));
        await expect.soft(page.getByTestId("liability-payments-tab-mine")).toHaveAttribute("aria-selected", "true");
        const statusTabs = page.getByTestId("liability-payments-mine-status-tabs");
        await expect.soft(statusTabs.getByTestId("liability-payments-status-waiting")).toHaveAttribute("aria-selected", "true");
        await expect.soft(statusTabs.getByTestId("liability-payments-status-waiting")).toHaveText("Pending");
        await expect.soft(page.getByTestId("liability-payments-filter-team").getByTestId("team-select-selected")).toContainText(ground.whName);
        const rows = paymentRows(page.getByTestId("liability-payments-mine"));
        await expect(rows.first()).toHaveAttribute("data-testid", `liability-payments-row-${paid.id}`);
        await expect.soft(rows).toHaveCount(1);
        await expect.soft(page.getByTestId(`liability-payments-status-${paid.id}`)).toHaveText("Pending");
      });

      const accountWhilePending = await accountBalance(page, t.team, t.account);

      await test.step("then: payment recorded as pending", async () => {
        await recordedAsPending(page, t, ground.wh, paid, DEBT);
      });

      await test.step("then: liability balance unchanged until confirmed", async () => {
        await openPair(page, ground.wh);
        await expect.soft(page.getByTestId("liability-detail-balance")).toHaveText(rp(DEBT));
        await expect.soft(page.getByTestId("liability-detail-direction")).toHaveText("You owe them");
        expect.soft(await totalPayable(page, t.team)).toBe(DEBT);

        // …and on the creditor's side of the pair.
        await openPair(wh, t.team);
        await expect.soft(wh.getByTestId("liability-detail-balance")).toHaveText(rp(DEBT));
        await expect.soft(wh.getByTestId("liability-detail-direction")).toHaveText("They owe you");
      });

      await test.step("then: operational account balance unchanged until confirmed", async () => {
        expect.soft(accountWhilePending).toBe(accountBefore);
        expect.soft(await accountBalance(page, t.team, t.account)).toBe(accountBefore);
      });

      await test.step("then: warehouse sees pending payment with proof", async () => {
        await creditorSeesPendingWithProof(wh, t.team, String(paid.id));
      });

      await test.step("then: warehouse sees payment awaiting confirmation on liability", async () => {
        const awaitingAfter = await awaitingOf(wh, ground.wh);
        expect.soft(awaitingAfter).toBe(awaitingBefore + 1);

        await wh.goto(`/liability?awaiting=true&q=${encodeURIComponent(t.name)}`);
        await expect.soft(wh.getByTestId(`liability-row-${t.team}`)).toContainText("1 to accept");
        await expect.soft(wh.getByTestId("liability-awaiting-total")).toHaveText(String(awaitingAfter));
      });

      // UNTIL CONFIRMED — the warehouse accepts it, and only now do the pair and the account move.
      await test.step("the warehouse accepts: the balance and the account move only now", async () => {
        const confirmed = await ok(wh, "liability.v1.LiabilityPaymentService/LiabilityPaymentConfirm", {
          teamId: ground.wh,
          paymentId: paid.id,
          toAccountId: ground.whAccount,
        });
        expect(confirmed.payment.status).toBe("LIABILITY_PAYMENT_STATUS_CONFIRMED");
        expect.soft(await totalPayable(page, t.team)).toBe(0);

        const res = await request.post(`${API_URL}/event/financial-account-team-payment/push`, {
          data: pushPaymentAccepted(confirmed.payment),
        });
        expect(res.status()).toBe(200);
        await expect.poll(() => accountBalance(page, t.team, t.account)).toBe(accountBefore - DEBT);
      });

      await wh.close();
    });
  },
);
