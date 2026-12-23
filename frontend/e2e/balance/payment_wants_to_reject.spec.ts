import { expect, test } from "@playwright/test";
import type { Browser, Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";
import { openPayments } from "../shared/payments_page";

// ── reject payment — the check behind docs/acceptances/balance/payment.md, given 20 ────────────────────────────────────
//
// Given 20 (e2e · warehouse:owner · reject payment): Selling 1 owes us Rp 50.000, its pending payment says Rp 50.000 but
// only Rp 45.000 was transferred, so we refuse it with the reason "only Rp 45.000 reached our account". Realigned to ONE
// sample role (docs/acceptances/guide.md, e2e-tests-one-role): one test.describe per given + when, its case in
// parentheses, one test.step("then: …") per then. The same case's lower thens are still read as steps inside it:
// given 21's `reason shown to selling team` (frontend — frontend/src/pages/liability-detail/stories/Payments.stories.tsx
// › "21 · The reject reason reaches the payer") and given 22's `liability balance unchanged` / `selling team's account
// unchanged` (unittest — backend/services/liability_service/liability_v1/payment_acceptance_test.go ›
// TestPaymentAcceptance_22_ARejectMovesNothing).
//
// The doc's case words → this spec's data (each made unique by SUFFIX): Warehouse 1 ("us") = W `E2E PayReject WH` (PJW…,
// its warehouse:owner `e2epjwho…`, its operational `E2E PayReject W BCA`) · Selling 1 = team j `E2E PayReject JO`
// (PJJO…, its selling:owner `e2epjjo…`, paying from its own operational `E2E PayReject JO BCA`).
//
// Removed, each ✅ by a cheaper test (unittest = backend/services/liability_service/liability_v1/payment_acceptance_test.go):
// given 20 as warehouse:admin (who may reject: unittest TestPaymentAcceptance_0_WhoMayActOnAPayment) · 23 a selling
// creditor refusing another selling team's unreadable proof, both selling roles (unittest
// TestPaymentAcceptance_23_ASellingCreditorRejectsWithAReason).
//
// Business rules (docs/business/balance/context_decision.md):
// - the-debtor-claims-the-creditor-decides — the team that is OWED decides; `reject` is terminal and posts NOTHING: no
//   ledger entry, no account row, and the pair balance is what it was. The CREDITOR is the scope of the reject.
// - a rejected claim is history, not a deletion — the row stays, marked rejected, with the creditor's reason, which
//   the payer must be able to read; a rejected payment is not reopened — the payer records a NEW one.
//
// The WHEN, as the person does it: W's Pembayaran, Other Team Payment filtered by Selling 1 (#458: the team page lists no payment) → the pending row's ⋯ → Reject (#448:
// the row carries its acts, one table with Kewajiban ▸ Pembayaran) → the
// reason typed (required) → Reject Payment. The payment itself is recorded beforehand (the case's "pending"), through
// the API.
//
// GROUND (beforeAll, as root, through the API): W with its warehouse:owner and its operational account; team j with its
// selling:owner and its operational account, owing W a courier's Rp 50.000 — a restock accepted with the courier paid
// at the door, *Restock Accepted* pushed to liability as the broker would — and its pending payment of Rp 50.000, while
// (the case) only Rp 45.000 reached W.
//
// Where each then is read:
// - `payment rejected` — W's Other Team Payment: the row reads Rejected and offers no Accept / Reject any more; the server
//   lists it REJECTED with the reason, never confirmed by anybody and into no account; the payer's My Payment reads
//   Rejected too, with no Cancel.
// - `reason shown to selling team` — the payer's own My Payment: the row carries the reason W typed, word for word.
// - `liability balance unchanged` — the pair balance on W's page and the payer's, before and after, the server's
//   position, and no `Payment #<id>` entry on either side's ledger.
// - `selling team's account unchanged` — the payer's account balance before and after, and no `Team payment #<id>` row
//   on it (W's account did not move either).
// - `selling team can make a new payment` — the payer's page still offers Make Payment; a new payment of the debt,
//   made through it with its proof, is recorded as pending beside the rejected one, and W sees it to accept.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-payrej-pass-1";
// What a paying team owes W: the courier's charge at the door — and what its claim says it paid.
const DEBT = 50_000;
// W's reason — what the payer must be able to read, word for word.
const WRONG_AMOUNT = "only Rp 45.000 reached our account";
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const user = (tag: string) => `e2epj${tag}${SUFFIX}`;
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
  whName: `E2E PayReject WH ${SUFFIX}`,
  whAccount: "",
  // Selling 1 (team j), and its pending payment of Rp 50.000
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

// What `debtor` owes `creditor` right now, as the order form and the create's check read it.
async function debtTo(page: Page, debtor: string, creditor: string): Promise<number> {
  const res = await ok(page, "liability.v1.LiabilityService/LiabilityCreditByIds", {
    teamId: debtor,
    filter: { ids: [creditor] },
    dataRequest: ["LIABILITY_CREDIT_BY_IDS_DATA_TYPE_CREDIT"],
  });
  for (const item of res.items?.[creditor]?.items ?? []) {
    const credit = item.credit?.mapData?.[creditor];
    if (credit) return Number(credit.debt ?? 0);
  }

  return 0;
}

// Every payment of the pair, as `teamId` lists it.
async function paymentsOn(page: Page, teamId: string, counterpartyId: string): Promise<Record<string, any>[]> {
  const res = await ok(page, "liability.v1.LiabilityPaymentService/LiabilityPaymentList", {
    teamId,
    filter: { counterpartyId },
    page: { page: 1, limit: 50 },
  });
  const map = (res.items as { payment?: { mapData: Record<string, Record<string, any>> } }[]).find((it) => it.payment)
    ?.payment?.mapData;

  return Object.values(map ?? {});
}

// One payment of the pair, as `teamId` lists it.
async function paymentOn(page: Page, teamId: string, counterpartyId: string, id: string): Promise<Record<string, any>> {
  const found = (await paymentsOn(page, teamId, counterpartyId)).find((p) => String(p.id) === id);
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

const isReject = (url: string) => url.endsWith("/warehouse.liability.v1.LiabilityPaymentService/LiabilityPaymentReject");

// THE WHEN — the creditor refuses the pending payment: Other Team Payment → Reject → the reason → Reject Payment. Returns the
// payment as the server then lists it.
async function reject(page: Page, creditorTeam: string, payerTeam: string, paymentId: string, reason: string) {
  const theirs = await openTheirs(page, payerTeam);
  await expect(theirs.getByTestId(`liability-payments-status-${paymentId}`)).toHaveText("Pending");
  await theirs.getByTestId(`liability-payments-actions-${paymentId}`).click();
  await page.getByTestId(`liability-payments-reject-${paymentId}`).click();

  // The reason is required: Reject Payment waits for it.
  const submit = page.getByTestId("liability-detail-reject-submit");
  await expect(submit).toBeDisabled();
  await page.getByTestId("liability-detail-reject-reason").fill(reason);
  await expect(submit).toBeEnabled();

  const answer = page.waitForResponse((r) => isReject(r.url()));
  await submit.click();
  expect((await answer).status()).toBe(200);
  await expect(submit).toBeHidden();

  return paymentOn(page, creditorTeam, payerTeam, paymentId);
}

// `payment rejected`, on the creditor's Other Team Payment and the server's record: refused with the reason, accepted by
// nobody, into no account.
async function rejectedOnTheirs(page: Page, payerTeam: string, refused: Record<string, any>, reason: string) {
  expect.soft(refused.status).toBe("LIABILITY_PAYMENT_STATUS_REJECTED");
  expect.soft(refused.reason).toBe(reason);
  expect.soft(Number(refused.confirmedBy ?? 0)).toBe(0);
  expect.soft(Number(refused.toAccountId ?? 0)).toBe(0);

  const theirs = await openTheirs(page, payerTeam);
  await expect.soft(theirs.getByTestId(`liability-payments-status-${refused.id}`)).toHaveText("Rejected");
  // Nothing left to decide: no step, and no ⋯ at all (Accept / Reject lived there).
  await expect.soft(theirs.getByTestId(`liability-payments-step-${refused.id}`)).toHaveCount(0);
  await expect.soft(theirs.getByTestId(`liability-payments-actions-${refused.id}`)).toHaveCount(0);
}

// …and on the payer's My Payment: Rejected, nothing left to take back.
async function rejectedOnMine(page: Page, creditorTeam: string, paymentId: string) {
  const mine = await openMine(page, creditorTeam);
  await expect.soft(mine.getByTestId(`liability-payments-status-${paymentId}`)).toHaveText("Rejected");
  await expect.soft(mine.getByTestId(`liability-payments-actions-${paymentId}`)).toHaveCount(0);
}

// `reason shown to …` — the payer's own My Payment carries the creditor's words.
async function reasonOnMine(page: Page, creditorTeam: string, paymentId: string, reason: string) {
  const mine = await openMine(page, creditorTeam);
  await expect.soft(mine.getByTestId(`liability-payments-reason-${paymentId}`)).toHaveText(reason);
}

// The payment's entries on a pair's ledger (All).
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

// Make Payment on the payer's open pair page: the amount, Paid from (the team's one operational account, pre-picked),
// a note, the proof attached. Returns the payment the server then lists, the one that was not there before.
async function makePayment(page: Page, payer: Payer, creditor: string, amount: number, note: string) {
  const mine = async () => (await paymentsOn(page, payer.team, creditor)).filter((p) => String(p.payerTeamId) === payer.team);
  const before = new Set((await mine()).map((p) => String(p.id)));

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
      made = (await mine()).find((p) => !before.has(String(p.id)));

      return made !== undefined;
    })
    .toBe(true);

  return made!;
}

test.describe.configure({ timeout: 180_000 });

test.beforeAll(async ({ browser, request }) => {
  test.setTimeout(180_000);
  const page = await browser.newPage();
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string) =>
    String((await ok(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
  const member = async (teamId: string, username: string, role: string) => {
    await ok(page, "user.v1.UserService/CreateUser", {
      teamId,
      username,
      password: PASSWORD,
      name: `PayReject ${username}`,
      role,
    });
  };
  const account = async (teamId: string, tag: string) => {
    const name = `E2E PayReject ${tag} BCA ${SUFFIX}`;
    const id = String(
      (
        await ok(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name,
          holderName: "PT E2E",
          accountNumber: `E2E-PYJ-${tag}-${SUFFIX}`,
          openingBalance: 1_000_000,
          openingOn: today(),
        })
      ).account.id,
    );

    return { id, name };
  };

  // A selling team with its person and its operational account.
  const payer = async (letter: string, code: string, role: string): Promise<Payer> => {
    const name = `E2E PayReject ${letter.toUpperCase()}${code} ${SUFFIX}`;
    const id = await team(name, `PJ${letter.toUpperCase()}${code}${SUFFIX}`, "TEAM_TYPE_SELLING");
    const username = user(`${letter}${code.toLowerCase()}`);
    await member(id, username, role);
    const acc = await account(id, `${letter.toUpperCase()}${code}`);

    return { team: id, name, account: acc.id, accountName: acc.name, user: username };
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

  // ── W (Warehouse 1), its warehouse:owner, its operational account.
  ground.wh = await team(ground.whName, `PJW${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
  await member(ground.wh, user("who"), "ROLE_WAREHOUSE_OWNER");
  ground.whAccount = (await account(ground.wh, "W")).id;
  const rack = String((await ok(page, "inventory.v1.RackService/RackCreate", { teamId: ground.wh, code: `pj-${SUFFIX}` })).rack.id);
  const category = String((await ok(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E PayReject ${SUFFIX}` })).category.id);

  // ── Selling 1 (team j) owes W the courier's Rp 50.000 at the door — a restock counted in, *Restock Accepted* pushed
  // to liability — and its claim of Rp 50.000 is pending, while only Rp 45.000 reached W.
  const p = await payer("j", "O", "ROLE_SELLING_OWNER");
  ground.selling = p;

  const product = (
    await ok(page, "product.v1.ProductService/ProductCreate", {
      teamId: p.team,
      productCodePart: `PJJOP${SUFFIX}`,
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
  const res = await request.post(`${API_URL}/event/liability-restock-accepted/push`, {
    data: pushRestockAccepted(accepted.request),
  });
  expect(res.status()).toBe(200);
  await expect.poll(() => totalPayable(page, p.team), { timeout: 20_000 }).toBe(DEBT);

  ground.payment = await pending(p.team, ground.wh, p.account, DEBT, "transfer BCA, the whole Rp 50.000");

  await page.close();
});

test.describe('warehouse:owner wants to refuse a wrong payment (Selling 1 owes us Rp 50.000 · pending payment Rp 50.000, only Rp 45.000 transferred · reason "only Rp 45.000 reached our account")', () => {
  test('warehouse:owner reject payment (Selling 1 owes us Rp 50.000 · pending payment Rp 50.000, only Rp 45.000 transferred · reason "only Rp 45.000 reached our account")', async ({ page, browser }) => {
    const t = ground.selling!;
    const paymentId = ground.payment;
    await signIn(page, user("who"), PASSWORD);
    await useTeam(page, ground.wh);
    const seller = await pageOf(browser, t.user, t.team);

    // THE GIVEN, on W's page: the team owes Rp 50.000 and its claim of Rp 50.000 is pending — only Rp 45.000 arrived.
    await openPair(page, t.team);
    await expect(page.getByTestId("liability-detail-balance")).toHaveText(rp(DEBT));
    await expect(page.getByTestId("liability-detail-direction")).toHaveText("They owe you");
    const whBefore = await accountBalance(page, ground.wh, ground.whAccount);
    const sellerBefore = await accountBalance(seller, t.team, t.account);

    const refused = await reject(page, ground.wh, t.team, paymentId, WRONG_AMOUNT);

    await test.step("then: payment rejected", async () => {
      await rejectedOnTheirs(page, t.team, refused, WRONG_AMOUNT);
      await rejectedOnMine(seller, ground.wh, paymentId);
    });

    await test.step("then: reason shown to selling team", async () => {
      await reasonOnMine(seller, ground.wh, paymentId, WRONG_AMOUNT);
    });

    await test.step("then: liability balance unchanged", async () => {
      await openPair(page, t.team);
      await pairReads(page, DEBT, "They owe you");
      expect.soft(await balanceWith(page, ground.wh, t.team)).toBe(DEBT);
      await expect.soft(await ledgerEntry(page, t.team, paymentId)).toHaveCount(0);

      // …and on the payer's side of the pair.
      await openPair(seller, ground.wh);
      await pairReads(seller, DEBT, "You owe them");
      expect.soft(await totalPayable(seller, t.team)).toBe(DEBT);
      expect.soft(await debtTo(seller, t.team, ground.wh)).toBe(DEBT);
      await expect.soft(await ledgerEntry(seller, ground.wh, paymentId)).toHaveCount(0);
    });

    await test.step("then: selling team's account unchanged", async () => {
      expect.soft(await accountBalance(seller, t.team, t.account)).toBe(sellerBefore);
      await expect.soft(await accountRow(seller, t.account, `Team payment #${paymentId}`)).toHaveCount(0);
      // Nothing landed on W's side either: the money never moved.
      expect.soft(await accountBalance(page, ground.wh, ground.whAccount)).toBe(whBefore);
    });

    await test.step("then: selling team can make a new payment", async () => {
      // Still the debtor of the whole Rp 50.000, so still offered Make Payment — a new claim, not the old one reopened.
      await openPair(seller, ground.wh);
      await expect(seller.getByTestId("liability-detail-make-payment")).toBeVisible();
      const again = await makePayment(seller, t, ground.wh, DEBT, "transfer BCA, sent again in full");
      expect.soft(String(again.id)).not.toBe(paymentId);
      expect.soft(again.status).toBe("LIABILITY_PAYMENT_STATUS_RECORDED");
      expect.soft(Number(again.amount)).toBe(DEBT);

      // The payer's My Payment: the new claim pending beside the rejected one, which stays.
      const mine = await openMine(seller, ground.wh);
      await expect.soft(mine.getByTestId(`liability-payments-status-${again.id}`)).toHaveText("Pending");
      await expect.soft(mine.getByTestId(`liability-payments-status-${paymentId}`)).toHaveText("Rejected");

      // W sees the new one to decide on: on the pair's page, its ⋯ holds Accept and Reject (#448: the row's acts).
      const theirs = await openTheirs(page, t.team);
      await expect.soft(theirs.getByTestId(`liability-payments-status-${again.id}`)).toHaveText("Pending");
      await theirs.getByTestId(`liability-payments-actions-${again.id}`).click();
      await expect.soft(page.getByTestId(`liability-payments-accept-${again.id}`)).toBeVisible();
      await expect.soft(page.getByTestId(`liability-payments-reject-${again.id}`)).toBeVisible();
      await page.keyboard.press("Escape");

      // regression (#448, liability-is-its-own-menu-of-three): …and on Kewajiban ▸ Pembayaran, the payments with every
      // team. It opens on Other Team Payment while something waits for W, the Team column names the payer, the new
      // claim carries its Accept / Reject, and the refused one stays beside it with W's reason and no act left.
      await page.goto("/liability/payments");
      await expect(page.getByTestId("liability-payments-page")).toBeVisible();
      await expect.soft(page.getByTestId("liability-payments-tab-other")).toHaveAttribute("aria-selected", "true");
      await expect.soft(page.getByTestId("liability-payments-tab-other-count")).toHaveText("1");
      const other = page.getByTestId("liability-payments-other");
      await expect(other.getByTestId(`liability-payments-row-${again.id}`)).toBeVisible();
      await expect.soft(other.getByTestId(`liability-payments-team-${again.id}`)).toHaveText(t.name);
      await expect.soft(other.getByTestId(`liability-payments-status-${again.id}`)).toHaveText("Pending");
      await expect.soft(other.getByTestId(`liability-payments-status-${paymentId}`)).toHaveText("Rejected");
      await expect.soft(other.getByTestId(`liability-payments-reason-${paymentId}`)).toHaveText(WRONG_AMOUNT);
      await expect.soft(other.getByTestId(`liability-payments-actions-${paymentId}`)).toHaveCount(0);
      await other.getByTestId(`liability-payments-actions-${again.id}`).click();
      await expect.soft(page.getByTestId(`liability-payments-accept-${again.id}`)).toBeVisible();
      await expect.soft(page.getByTestId(`liability-payments-reject-${again.id}`)).toBeVisible();
      await page.keyboard.press("Escape");
      // My Payment: W paid nobody.
      await page.getByTestId("liability-payments-tab-mine").click();
      await expect.soft(page.getByTestId("liability-payments-mine").getByTestId("liability-payments-empty")).toBeVisible();
    });

    // #452 (docs/technical/frontend/liability_list_decision.md): Pembayaran goes live — the status tabs on the server's
    // filter (each-payment-tab-splits-by-status), a payment's detail in a popup with the decider's stamp and the payer's
    // account (a-payment-opens-in-a-popup), and Buat Pembayaran over the teams this team owes, in a modal whose team
    // field is the shared TeamSelect (the-liability-popups-pick-a-team-with-team-select).
    await test.step("regression: W owes nobody — its My Payment offers Create Payment off, saying why (#452)", async () => {
      await expect.soft(page.getByTestId("liability-payments-add")).toBeDisabled();
      await expect.soft(page.getByTestId("liability-payments-add-none")).toBeVisible();
    });

    // A Pembayaran row (its ⋯ menu carries `liability-payments-row-menu-<id>`, so it is left out).
    const rowsOf = (list: Locator) =>
      list.locator('[data-testid^="liability-payments-row-"]:not([data-testid^="liability-payments-row-menu-"])');

    await test.step("regression: Other Team Payment's status tabs ask the server for one status — Rejected lists only the refused claim (#452)", async () => {
      await page.getByTestId("liability-payments-tab-other").click();
      const other = page.getByTestId("liability-payments-other");
      const tabs = page.getByTestId("liability-payments-other-status-tabs");
      await expect(tabs.getByTestId("liability-payments-status-all")).toHaveAttribute("aria-selected", "true");
      await tabs.getByTestId("liability-payments-status-rejected").click();
      await expect(page).toHaveURL(/[?&]status=rejected(&|$)/);
      await expect(other.getByTestId(`liability-payments-row-${paymentId}`)).toBeVisible();
      await expect.soft(rowsOf(other)).toHaveCount(1);
      // Accepted: nothing of S's was accepted yet — the tab's own empty line.
      await tabs.getByTestId("liability-payments-status-accepted").click();
      await expect(page).toHaveURL(/[?&]status=accepted(&|$)/);
      await expect.soft(other.getByTestId("liability-payments-empty")).toBeVisible();
      await expect.soft(rowsOf(other)).toHaveCount(0);
      // Semua again (no `status` in the address): both claims — the refused one and the new one still waiting.
      await tabs.getByTestId("liability-payments-status-all").click();
      await expect(page).not.toHaveURL(/[?&]status=/);
      await expect(rowsOf(other)).toHaveCount(2);
      await expect.soft(other.getByTestId(`liability-payments-row-${paymentId}`)).toBeVisible();
    });

    await test.step("regression: the refused claim opens in a popup — its reason, who refused it, and the payer's account by name (#452)", async () => {
      const other = page.getByTestId("liability-payments-other");
      // The row's status cell is no link and no act: a click there is the row's own click.
      await other.getByTestId(`liability-payments-status-${paymentId}`).click();
      const popup = page.getByTestId("payment-detail-body");
      await expect(popup).toBeVisible();
      await expect.soft(popup.getByTestId("payment-detail-amount")).toHaveText(rp(DEBT));
      await expect.soft(popup.getByTestId("payment-detail-status")).toHaveText("Rejected");
      await expect.soft(popup.getByTestId("payment-detail-route")).toContainText(t.name);
      await expect.soft(popup.getByTestId("payment-detail-route")).toContainText(ground.whName);
      await expect.soft(popup.getByTestId("payment-detail-reason")).toContainText(WRONG_AMOUNT);
      // The decider's stamp (decided_by, new): W's owner, in its own team — no "by Root team" mark.
      await expect.soft(popup.getByTestId("payment-detail-step-decided-by")).toContainText(`PayReject ${user("who")}`);
      await expect.soft(popup.getByTestId("payment-detail-step-decided-by")).not.toContainText("Root team");
      // The creditor reads the PAYER's account — its name and number — through the list's new fields.
      await expect.soft(popup.getByTestId("payment-detail-from-account")).toContainText(t.accountName);
      await expect.soft(popup.getByTestId("payment-detail-from-account")).toContainText(" · E2E-PYJ-");
      await page.getByTestId("payment-detail-close").click();
      await expect(popup).toBeHidden();
    });

    await test.step("regression: S's Create Payment on Pembayaran offers exactly the team it owes, with what it owes (#452)", async () => {
      await seller.goto("/liability/payments");
      await expect(seller.getByTestId("liability-payments-page")).toBeVisible();
      await seller.getByTestId("liability-payments-tab-mine").click();
      const add = seller.getByTestId("liability-payments-add");
      await expect(add).toBeEnabled();
      await add.click();
      const dialog = seller.getByTestId("record-payment-dialog");
      await expect(dialog).toBeVisible();
      await expect(dialog.getByTestId("record-team")).toBeVisible();
      // The owed-only read (LiabilityPositionList owed_only): W alone — S owes nobody else.
      await expect.soft(dialog.locator('[data-testid^="team-select-option-"]')).toHaveCount(1);
      await expect.soft(dialog.getByTestId(`team-select-option-PJW${SUFFIX}`)).toBeAttached();
      await expect.soft(dialog.getByTestId(`record-team-owed-${ground.wh}`)).toContainText(rp(DEBT));
      await seller.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    });

    await seller.close();
  });
});
