import { expect, test } from "@playwright/test";
import type { Browser, Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";
import { openPayments } from "../shared/payments_page";

// ── confirm payment — the check behind docs/acceptances/balance/payment.md, given 12 ───────────────────────────────────
//
// Given 12 (e2e · warehouse:owner · confirm payment): Selling 1 owes us Rp 50.000, its pending payment of Rp 50.000
// (the whole debt) is accepted into Account 1, our operational account. Realigned to ONE sample role
// (docs/acceptances/guide.md, e2e-tests-one-role): one test.describe per given + when, its case in parentheses, one
// test.step("then: …") per then. Given 13's four thens (the same case — integration
// backend/cmd/app_development/payment_acceptance_test.go › TestPaymentAcceptance_13_TheAcceptMovesBothAccountsAndTheMetric)
// are still read as steps inside it.
//
// The doc's case words → this spec's data (each made unique by SUFFIX): Warehouse 1 ("us") = W `E2E PayConfirm WH`
// (PQW…, its warehouse:owner `e2epqwho…`) · Selling 1 = team q `E2E PayConfirm QO` (PQQO…, its selling:owner `e2epqqo…`,
// paying from its own operational `E2E PayConfirm QO BCA`) · Account 1 = W's operational `E2E PayConfirm W BCA`.
//
// Removed, each ✅ by a cheaper test (unittest = backend/services/liability_service/liability_v1/payment_acceptance_test.go,
// integration = backend/cmd/app_development/payment_acceptance_test.go, both TestPaymentAcceptance_…): given 12 as
// warehouse:admin (who may accept: unittest _0_WhoMayActOnAPayment) · 14 less than debt (unittest
// _14_APartPaymentLeavesTheRest) · 15 more than debt (unittest _15_AnOverpaymentFlipsThePair) · 16 at credit limit
// (integration _16_TheAcceptLetsTheNextOrderThrough) · 17 accepted by 2 people at once (unittest _17_TwoAcceptsAcceptOnce)
// · 18 from warehouse (unittest _18_ASellingCreditorAcceptsTheWarehousesPayment) · 19 from another selling team
// (unittest _19_ASellingCreditorAcceptsACrossTeamPayment).
//
// Business rules (docs/business/balance/context_decision.md):
// - the-debtor-claims-the-creditor-decides — the team that is OWED accepts; accepting posts both mirrored entries, so
//   the pair moves now and only now. The CREDITOR is the scope of the confirm.
// - a-payment-always-moves-money (and financial_account's a-team-payment-posts-on-accept) — the accept names the account
//   the money landed in; *Liability Payment Accepted* posts a `team_payment` row on BOTH accounts: the payer's goes down,
//   the creditor's goes up.
//
// The WHEN, as the person does it: W's Pembayaran, Other Team Payment filtered by Selling 1 (#458: the team page lists no payment) → the pending row's ⋯ → Accept
// Payment, into W's one operational account (pre-picked). Since #448 the row carries its acts (one table with Kewajiban ▸
// Pembayaran, features/liability/PaymentRows.tsx): the step button only from 1440 (the run's 1280 viewport reads the ⋯
// alone), and a row with nothing left to do draws no ⋯. The payment itself is recorded beforehand (the
// case's "pending"), through the API.
//
// GROUND (beforeAll, as root, through the API): W with its warehouse:owner and its operational account; team q with its
// selling:owner and its operational account, owing W a courier's Rp 50.000 — a restock accepted with the courier paid
// at the door, *Restock Accepted* pushed to liability as the broker would — and its pending payment of Rp 50.000.
//
// Where each then is read:
// - `payment accepted` — W's Other Team Payment: the row reads Accepted and offers no Accept / Reject any more; the server
//   lists it CONFIRMED, into W's account, by the owner; the payer's My Payment reads Accepted too.
// - `liability balance decreases by payment` — the pair balance on W's page (and the payer's), before and after, and
//   the server's position.
// - `selling team's account decreases by payment` / `warehouse's operational account increases by payment` — each
//   account's balance before and after (the accept's event pushed as the broker would).
// - `payment recorded in liability history` — the pair's ledger (All) on both sides: one `Payment #<id>` entry of the
//   amount, the balance after it Rp 0.
// - `payment recorded in both accounts' history` — each account's own page: one `Team payment #<id>` row, to W on the
//   payer's account and from the payer on W's.
// - `recorded in finance analytic metric` — Analytic › Finance › Account changes by account, this week, each team its
//   own (every-team-reads-its-own-finance): the owner reads W's account's Team payment up by the payment (read before
//   and after), the payer reads its own account's −the payment.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-payconf-pass-1";
// What a paying team owes W: the courier's charge at the door.
const DEBT = 50_000;
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const user = (tag: string) => `e2epq${tag}${SUFFIX}`;
const rp = (n: number) => `Rp ${new Intl.NumberFormat("id-ID").format(n)}`;

interface Payer {
  team: string;
  name: string;
  account: string;
  accountName: string;
  // the paying team's person: the one who reads its side
  user: string;
}

const ground = {
  wh: "",
  whName: `E2E PayConfirm WH ${SUFFIX}`,
  whAccount: "",
  whAccountName: "",
  // username → user id
  userIds: {} as Record<string, string>,
  // Selling 1 (team q), and its pending payment of the whole debt
  selling: undefined as Payer | undefined,
  payment: "",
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

// Somebody on a page of their own, signed in through the form, working in their team.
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

// What a team owes in total, by the server. `+ 0` because a magnitude of nothing comes back as -0.
async function totalPayable(page: Page, teamId: string) {
  const res = await ok(page, "liability.v1.LiabilityService/LiabilityPositionList", { teamId, page: { page: 1, limit: 50 } });

  return Number(res.totalPayable ?? 0) + 0;
}

// The team's balance with ONE counterparty, by the server — positive: they owe the team; negative: the team owes.
async function balanceWith(page: Page, teamId: string, counterpartyId: string) {
  const res = await ok(page, "liability.v1.LiabilityService/LiabilityPositionList", {
    teamId,
    filter: { counterpartyId },
    page: { page: 1, limit: 50 },
  });
  const map = (res.items as { position?: { mapData: Record<string, Record<string, any>> } }[] | undefined)?.find(
    (it) => it.position,
  )?.position?.mapData;

  return Number(map?.[counterpartyId]?.balance ?? 0) + 0;
}

// One payment of the pair, as `teamId` lists it.
async function paymentOn(page: Page, teamId: string, counterpartyId: string, id: string): Promise<Record<string, any>> {
  const res = await ok(page, "liability.v1.LiabilityPaymentService/LiabilityPaymentList", {
    teamId,
    filter: { counterpartyId },
    page: { page: 1, limit: 50 },
  });
  const map = (res.items as { payment?: { mapData: Record<string, Record<string, any>> } }[]).find((it) => it.payment)
    ?.payment?.mapData;
  const found = Object.values(map ?? {}).find((p) => String(p.id) === id);
  expect(found, `payment ${id} on team ${teamId}'s list with ${counterpartyId}`).toBeTruthy();

  return found!;
}

// The payer's proof, uploaded and shared with the creditor (a-payment-must-carry-proof).
async function uploadProof(page: Page, ownerTeam: string, shareWith: string) {
  const requested = await ok(page, "document.v1.DocumentService/RequestUpload", {
    teamId: ownerTeam,
    filename: "transfer.png",
    contentType: "image/png",
    sizeBytes: "70",
    resourceType: "DOCUMENT_RESOURCE_TYPE_PAYMENT_PROOF",
  });

  const put = await page.evaluate(
    async ([url, method, headers, png]) => {
      const bytes = Uint8Array.from(atob(png as string), (c) => c.charCodeAt(0));
      const res = await fetch(url as string, { method: method as string, headers: headers as Record<string, string>, body: bytes });

      return res.status;
    },
    [requested.uploadUrl, requested.method, requested.headers ?? {}, PNG] as const,
  );
  expect(put).toBeLessThan(300);

  const confirmed = await ok(page, "document.v1.DocumentService/ConfirmUpload", { uploadToken: requested.uploadToken });
  await ok(page, "document.v1.DocumentService/ShareDocument", {
    teamId: ownerTeam,
    documentId: confirmed.document.id,
    withTeamId: shareWith,
  });

  return String(confirmed.document.id);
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

// *Liability Payment Accepted* as the broker pushes it to the financial accounts — the money leaving the payer's
// account and landing in the creditor's. Its event id is liability's own, so a second delivery posts nothing.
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

// The accepted payment's two account rows, posted as the broker would deliver the accept.
async function postToAccounts(page: Page, payment: Record<string, string>) {
  const res = await page.request.post(`${API_URL}/event/financial-account-team-payment/push`, {
    data: pushPaymentAccepted(payment),
  });
  expect(res.status()).toBe(200);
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

// The pair balance as the page shows it — the figure and which way it runs.
async function pairReads(page: Page, amount: number, direction: "They owe you" | "You owe them" | "Square") {
  await expect.soft(page.getByTestId("liability-detail-balance")).toHaveText(rp(amount));
  await expect.soft(page.getByTestId("liability-detail-direction")).toHaveText(direction);
}

const isConfirm = (url: string) => url.endsWith("/warehouse.liability.v1.LiabilityPaymentService/LiabilityPaymentConfirm");

// Up to the press: Other Team Payment → Accept on the pending row → the dialog, its account (the team's one operational
// account) pre-picked. Returns Accept Payment, ready.
async function openAccept(page: Page, payerTeam: string, paymentId: string, accountName: string) {
  const theirs = await openTheirs(page, payerTeam);
  await expect(theirs.getByTestId(`liability-payments-status-${paymentId}`)).toHaveText("Pending");
  await theirs.getByTestId(`liability-payments-actions-${paymentId}`).click();
  await page.getByTestId(`liability-payments-accept-${paymentId}`).click();

  // a-picker-option-leads-with-its-kind: the account picker is a search field now — the pick is its value
  await expect(page.getByTestId("liability-detail-confirm-account")).toHaveValue(accountName);
  const submit = page.getByTestId("liability-detail-confirm-submit");
  await expect(submit).toBeEnabled();

  return submit;
}

// THE WHEN — the creditor accepts the pending payment into its operational account. Returns the payment as the server
// then lists it; its account rows are posted as the broker would deliver the accept.
async function accept(page: Page, creditorTeam: string, payerTeam: string, paymentId: string, accountName: string) {
  const submit = await openAccept(page, payerTeam, paymentId, accountName);
  const answer = page.waitForResponse((r) => isConfirm(r.url()));
  await submit.click();
  expect((await answer).status()).toBe(200);
  await expect(submit).toBeHidden();

  const paid = await paymentOn(page, creditorTeam, payerTeam, paymentId);
  await postToAccounts(page, paid);

  return paid;
}

// `payment accepted`, on the creditor's Other Team Payment and the server's record.
async function acceptedOnTheirs(page: Page, payerTeam: string, paid: Record<string, any>, into: string, by: string) {
  expect.soft(paid.status).toBe("LIABILITY_PAYMENT_STATUS_CONFIRMED");
  expect.soft(String(paid.toAccountId)).toBe(into);
  expect.soft(String(paid.confirmedBy)).toBe(ground.userIds[by]);

  const theirs = await openTheirs(page, payerTeam);
  await expect.soft(theirs.getByTestId(`liability-payments-status-${paid.id}`)).toHaveText("Accepted");
  // Nothing left to decide: no step, and no ⋯ at all (Accept / Reject lived there).
  await expect.soft(theirs.getByTestId(`liability-payments-step-${paid.id}`)).toHaveCount(0);
  await expect.soft(theirs.getByTestId(`liability-payments-actions-${paid.id}`)).toHaveCount(0);
}

// …and on the payer's My Payment.
async function acceptedOnMine(page: Page, creditorTeam: string, paymentId: string) {
  const mine = await openMine(page, creditorTeam);
  await expect.soft(mine.getByTestId(`liability-payments-status-${paymentId}`)).toHaveText("Accepted");
  await expect.soft(mine.getByTestId(`liability-payments-actions-${paymentId}`)).toHaveCount(0);
}

// The payment's entry on a pair's ledger (All).
async function ledgerEntry(page: Page, counterpartyId: string, paymentId: string): Promise<Locator> {
  await openPair(page, counterpartyId);

  return page
    .getByTestId("liability-detail-all")
    .locator('[data-testid^="liability-detail-entry-"]', { hasText: new RegExp(`Payment #${paymentId}(?!\\d)`) });
}

// The payment's row on an account's own page.
async function accountRow(page: Page, accountId: string, text: string): Promise<Locator> {
  await page.goto(`/financial-accounts/${accountId}`);
  await expect(page.getByTestId("financial-account-page")).toBeVisible();

  return page.getByTestId("account-log-table").locator('[data-testid^="account-log-row-"]', { hasText: new RegExp(`${text}(?!\\d)`) });
}

// Analytic › Finance › Account changes, by account, filtered to the one account, this week — the signed-in team's own
// (every-team-reads-its-own-finance). Its Team payment cell is signed: money in positive, money OUT NEGATIVE (−Rp …).
const FINANCE = "metrics/financial_accounts";
const signed = (text: string) => (/^\s*[−-]/.test(text) ? -1 : 1) * Number(text.replace(/[^0-9]/g, "") || 0) + 0;

async function financeTeamPayment(page: Page, accountId: string): Promise<number> {
  await page.goto(`/analytic?g=account&m=${FINANCE}&r=7d&acc=${accountId}`);
  const cell = page.getByTestId(`analytic-cell-${accountId}-team_payment`);
  await expect(cell).toBeVisible();

  return signed(await cell.innerText());
}

// …re-read until the accept's posting lands on the figure.
async function financeTeamPaymentReads(page: Page, accountId: string, expected: number) {
  await expect(async () => {
    expect(await financeTeamPayment(page, accountId)).toBe(expected);
  }).toPass({ timeout: 30_000 });
}

test.describe.configure({ timeout: 180_000 });

test.beforeAll(async ({ browser, request }) => {
  test.setTimeout(180_000);
  const page = await browser.newPage();
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string) =>
    String((await ok(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
  const member = async (teamId: string, username: string, role: string) => {
    const created = await ok(page, "user.v1.UserService/CreateUser", {
      teamId,
      username,
      password: PASSWORD,
      name: `PayConfirm ${username}`,
      role,
    });
    ground.userIds[username] = String(created.user.id);
  };
  const account = async (teamId: string, tag: string) => {
    const name = `E2E PayConfirm ${tag} BCA ${SUFFIX}`;
    const id = String(
      (
        await ok(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name,
          holderName: "PT E2E",
          accountNumber: `E2E-PYC-${tag}-${SUFFIX}`,
          openingBalance: 1_000_000,
          openingOn: today(),
        })
      ).account.id,
    );

    return { id, name };
  };

  // ── W (Warehouse 1), its warehouse:owner, its operational account (Account 1).
  ground.wh = await team(ground.whName, `PQW${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
  await member(ground.wh, user("who"), "ROLE_WAREHOUSE_OWNER");
  const wa = await account(ground.wh, "W");
  ground.whAccount = wa.id;
  ground.whAccountName = wa.name;

  const rack = String((await ok(page, "inventory.v1.RackService/RackCreate", { teamId: ground.wh, code: `pq-${SUFFIX}` })).rack.id);
  const category = String((await ok(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E PayConfirm ${SUFFIX}` })).category.id);

  // A selling team with its person and its operational account.
  const payer = async (letter: string, code: string, role: string): Promise<Payer> => {
    const name = `E2E PayConfirm ${letter.toUpperCase()}${code} ${SUFFIX}`;
    const id = await team(name, `PQ${letter.toUpperCase()}${code}${SUFFIX}`, "TEAM_TYPE_SELLING");
    const username = user(`${letter}${code.toLowerCase()}`);
    await member(id, username, role);
    const acc = await account(id, `${letter.toUpperCase()}${code}`);

    return { team: id, name, account: acc.id, accountName: acc.name, user: username };
  };

  // The courier's Rp 50.000 at the door: a restock counted in, *Restock Accepted* pushed to liability.
  const owesWarehouse = async (p: Payer, code: string) => {
    const product = (
      await ok(page, "product.v1.ProductService/ProductCreate", {
        teamId: p.team,
        productCodePart: `PQ${code}P${SUFFIX}`,
        name: "Widget",
        categoryId: category,
      })
    ).product;
    const created = await ok(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId: p.team,
      warehouseId: ground.wh,
      financeAccountId: p.account,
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
    await expect.poll(() => totalPayable(page, p.team), { timeout: 20_000 }).toBe(DEBT);
  };

  // A payment recorded and left pending — from the payer's operational account, its proof shared with the creditor.
  const pending = async (payerTeam: string, creditor: string, fromAccountId: string, amount: number, note: string) => {
    const proof = await uploadProof(page, payerTeam, creditor);
    const recorded = await ok(page, "liability.v1.LiabilityPaymentService/LiabilityPaymentRecord", {
      teamId: payerTeam,
      creditorTeamId: creditor,
      amount: String(amount),
      note,
      documentIds: [proof],
      fromAccountId,
    });
    expect(recorded.payment.status).toBe("LIABILITY_PAYMENT_STATUS_RECORDED");

    return String(recorded.payment.id);
  };

  // ── Selling 1 (team q) owes W Rp 50.000, and its payment of the whole Rp 50.000 is pending.
  const q = await payer("q", "O", "ROLE_SELLING_OWNER");
  ground.selling = q;
  await owesWarehouse(q, "QO");
  ground.payment = await pending(q.team, ground.wh, q.account, DEBT, "transfer BCA, q");

  await page.close();
});

test.describe("warehouse:owner wants to accept a payment (Selling 1 owes us Rp 50.000 · pending payment Rp 50.000, amount equals debt · into Account 1 operational)", () => {
  test("warehouse:owner confirm payment (Selling 1 owes us Rp 50.000 · pending payment Rp 50.000, amount equals debt · into Account 1 operational)", async ({ page, browser }) => {
    const t = ground.selling!;
    const paymentId = ground.payment;
    await signIn(page, user("who"), PASSWORD);
    await useTeam(page, ground.wh);
    const seller = await pageOf(browser, t.user, t.team);

    // THE GIVEN, on W's page: the team owes Rp 50.000 and its payment of it is pending.
    await openPair(page, t.team);
    await expect(page.getByTestId("liability-detail-balance")).toHaveText(rp(DEBT));
    await expect(page.getByTestId("liability-detail-direction")).toHaveText("They owe you");
    const whBefore = await accountBalance(page, ground.wh, ground.whAccount);
    const sellerBefore = await accountBalance(seller, t.team, t.account);
    // W's Team payment this week before the accept — the then reads the difference; the payer's own account has
    // moved by no payment yet.
    const whFinanceBefore = await financeTeamPayment(page, ground.whAccount);
    expect(await financeTeamPayment(seller, t.account)).toBe(0);

    const paid = await accept(page, ground.wh, t.team, paymentId, ground.whAccountName);

    await test.step("then: payment accepted", async () => {
      await acceptedOnTheirs(page, t.team, paid, ground.whAccount, user("who"));
      await acceptedOnMine(seller, ground.wh, paymentId);
    });

    await test.step("then: liability balance decreases by payment", async () => {
      await openPair(page, t.team);
      await pairReads(page, 0, "Square");
      expect.soft(await balanceWith(page, ground.wh, t.team)).toBe(0);

      // …and on the payer's side of the pair.
      await openPair(seller, ground.wh);
      await pairReads(seller, 0, "Square");
      expect.soft(await totalPayable(seller, t.team)).toBe(0);
    });

    await test.step("then: selling team's account decreases by payment", async () => {
      await expect.poll(() => accountBalance(seller, t.team, t.account)).toBe(sellerBefore - DEBT);
    });

    await test.step("then: warehouse's operational account increases by payment", async () => {
      await expect.poll(() => accountBalance(page, ground.wh, ground.whAccount)).toBe(whBefore + DEBT);
    });

    await test.step("then: payment recorded in liability history", async () => {
      const onW = await ledgerEntry(page, t.team, paymentId);
      await expect.soft(onW).toHaveCount(1);
      await expect.soft(onW).toContainText(rp(DEBT));
      await expect.soft(onW.locator('[data-testid^="liability-detail-balance-after-"]')).toContainText(rp(0));

      const onSeller = await ledgerEntry(seller, ground.wh, paymentId);
      await expect.soft(onSeller).toHaveCount(1);
      await expect.soft(onSeller).toContainText(rp(DEBT));
      await expect.soft(onSeller.locator('[data-testid^="liability-detail-balance-after-"]')).toContainText(rp(0));
    });

    await test.step("then: payment recorded in both accounts' history", async () => {
      const out = await accountRow(seller, t.account, `Team payment #${paymentId} to team #${ground.wh}`);
      await expect.soft(out).toHaveCount(1);
      await expect.soft(out).toContainText("Team payment");
      await expect.soft(out).toContainText(rp(DEBT));

      const into = await accountRow(page, ground.whAccount, `Team payment #${paymentId} from team #${t.team}`);
      await expect.soft(into).toHaveCount(1);
      await expect.soft(into).toContainText("Team payment");
      await expect.soft(into).toContainText(rp(DEBT));
    });

    await test.step("then: recorded in finance analytic metric", async () => {
      // The warehouse role on Analytic › Finance › Account changes: W's operational account's Team payment up by it…
      await financeTeamPaymentReads(page, ground.whAccount, whFinanceBefore + DEBT);
      await expect.soft(page.getByTestId(`analytic-cell-${ground.whAccount}-team_payment`)).toHaveText(rp(whFinanceBefore + DEBT));

      // …and the paying team's own Finance: its account's Team payment out by it, money out negative.
      await financeTeamPaymentReads(seller, t.account, -DEBT);
      await expect.soft(seller.getByTestId(`analytic-cell-${t.account}-team_payment`)).toHaveText(new RegExp(`^[−-]${rp(DEBT).replace(/\./g, "\\.")}$`));
    });

    await seller.close();
  });
});
