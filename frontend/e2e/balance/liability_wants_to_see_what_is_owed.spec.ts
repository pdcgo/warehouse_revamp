import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";
import { openPayments } from "../shared/payments_page";

// #185 — the Liability screens: the position list and one counterparty's history.
//
// THE FIRST THING THE OWNER CAN LOOK AT, and it reads REAL COD obligations (#184) rather than seeded
// ledger rows: the spec creates a restock request and accepts it with a fee paid at the door, which
// is the only way a debt exists in this system today. If the screen is wrong, it is wrong while
// there are two tables and one writer.
//
// The debtor is A SELLING TEAM OF THIS SPEC'S OWN, owned by root (it used to be root's team 1): the list's header tile
// totals the debtor's WHOLE payable side, so the debtor must be a team only this spec writes to — in root's team it also
// counted whatever an earlier spec (in name order, on the one shared database) had left root's team owing. Root owns
// both teams, so it acts in each as a member, and the pages are reached by their routes.

const SUFFIX = Date.now().toString().slice(-6);
const SKU = `SET${SUFFIX}`;
const COD_FEE = 25000;

async function login(page: Page, username: string, password: string) {
  await signIn(page, username, password);

  // Work in the debtor, the spec's own team: the active team is per tab, in sessionStorage (TeamContext) — the next
  // page load opens in it.
  if (debtor !== "") {
    await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), debtor);
  }
}

// call makes a Connect JSON call with the logged-in token, and fails loudly on a non-200 — a fixture
// that half-worked would produce an empty screen and a confusing assertion.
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

// uploadProof runs the WHOLE four-step proof flow the payer performs before recording a payment
// (a-payment-must-carry-proof):
//
//   RequestUpload → PUT the bytes → ConfirmUpload → ShareDocument
//
// ⚠ THE SHARE IS THE STEP THAT MATTERS and the reason this is a helper rather than three inline
// lines. `GetDownloadUrl` scopes every read to the owning team, so without the fourth call the
// CREDITOR — the one person who has to look at the slip — gets NotFound on it. The payer grants it
// themselves, in their own scope, which is what keeps document_service from ever having to trust
// another service's word about who may read a file.
async function uploadProof(page: Page, ownerTeam: string, shareWith: string, filename: string) {
  const requested = await call(page, "document.v1.DocumentService/RequestUpload", {
    teamId: ownerTeam,
    filename,
    contentType: "image/png",
    sizeBytes: "70",
    resourceType: "DOCUMENT_RESOURCE_TYPE_PAYMENT_PROOF",
  });
  expect(requested.status).toBe(200);

  // The bytes go to the signed URL, with the headers echoed exactly as the response gave them.
  const put = await page.evaluate(
    async ([url, method, headers]) => {
      // A one-pixel PNG — the store validates the content type, and a thumbnail attempt on garbage
      // logs a warning that reads like a failure.
      const png = Uint8Array.from(atob(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      ), (c) => c.charCodeAt(0));

      const res = await fetch(url as string, {
        method: method as string,
        headers: headers as Record<string, string>,
        body: png,
      });

      return res.status;
    },
    [requested.body.uploadUrl, requested.body.method, requested.body.headers ?? {}] as const,
  );
  expect(put).toBeLessThan(300);

  const confirmed = await call(page, "document.v1.DocumentService/ConfirmUpload", {
    uploadToken: requested.body.uploadToken,
  });
  expect(confirmed.status).toBe(200);

  const shared = await call(page, "document.v1.DocumentService/ShareDocument", {
    teamId: ownerTeam,
    documentId: confirmed.body.document.id,
    withTeamId: shareWith,
  });
  expect(shared.status).toBe(200);

  return confirmed.body.document.id as string;
}

// *Restock Accepted* as the broker pushes it to liability's listener (balance-posts-the-couriers-debt-from-the-event).
// The e2e broker has no push subscriptions, so the route, the decode, the claim and the posting are what is
// exercised — built from the restock the server returned, never from what this spec sent. The restock is the
// server's protojson: every 64-bit field a string, money a number.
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

// A COD restock, accepted — the one obligation this system creates today. The spec's own selling team (root its owner)
// plays the requesting team — the debtor; a team cannot owe itself, so the warehouse is a separate id. Set by the first
// test, read by every test after it (the file is serial).
let debtor = "";

// Shared across the two SERIAL tests below: the second reads the same debt from the other side, so
// it needs the id the first one created.
let warehouseId = "";

test.describe.configure({ mode: "serial" });

test("Liability: a COD acceptance creates the debt every test below reads (#185)", async ({
  page,
  request,
}) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  // The debtor: a selling team of the spec's own, so the totals read below are this spec's alone.
  const seller = await call(page, "team.v1.TeamService/TeamCreate", {
    name: `E2E Debtor ${SUFFIX}`,
    teamCode: `DB${SUFFIX}`,
    type: "TEAM_TYPE_SELLING",
    ownerUserId: ROOT_USER_ID,
  });
  expect(seller.status).toBe(200);
  debtor = String(seller.body.team.id);

  // A warehouse team for the goods to arrive at — the debt is between two DIFFERENT teams, since a
  // team cannot owe itself.
  const wh = await call(page, "team.v1.TeamService/TeamCreate", {
    name: `E2E Settle WH ${SUFFIX}`,
    teamCode: `SW${SUFFIX}`.slice(0, 10),
    type: "TEAM_TYPE_WAREHOUSE",
    ownerUserId: ROOT_USER_ID,
  });
  expect(wh.status).toBe(200);

  warehouseId = String(wh.body.team.id);

  // What a restock needs before it can be raised and counted in: a shelf for the good units
  // (there-is-no-unplaced-pile), one of the debtor's own products (a-restock-carries-only-the-teams-own-products), and
  // the account that paid (a-restock-must-name-the-account-that-paid).
  const rack = await call(page, "inventory.v1.RackService/RackCreate", {
    teamId: warehouseId,
    code: "e2e-cod",
    name: "E2E COD shelf",
  });
  expect(rack.status).toBe(200);

  const category = await call(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E Settle ${SUFFIX}` });
  expect(category.status).toBe(200);

  const product = await call(page, "product.v1.ProductService/ProductCreate", {
    teamId: debtor,
    productCodePart: SKU,
    name: "Widget",
    categoryId: category.body.category.id,
  });
  expect(product.status).toBe(200);

  // Opened at 0 — nothing but the restock below moves it.
  const paidFrom = await openAccount(page, debtor, `E2E COD ${SUFFIX}`, `E2E-COD-${SUFFIX}`, 0);
  // The restock is paid from an active account — any-active-account-pays: no mark needed.
  const created = await call(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: debtor,
    warehouseId,
    financeAccountId: paidFrom,
    items: [{ productId: product.body.product.id, productCode: SKU, name: "Widget", count: 10, total: 500000 }],
  });
  expect(created.status).toBe(200);

  const raised = created.body.request;

  // The warehouse counts the box in, paying the courier at the door — one charge, its note required
  // (the-courier-is-paid-once-per-restock).
  const accepted = await call(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: warehouseId,
    requestId: String(raised.id),
    warehouseAdditionalCost: COD_FEE,
    warehouseAdditionalCostNote: "courier asked at the door",
    lines: raised.items.map((item: { id: string; count: string }) => ({
      itemId: item.id,
      receivedCount: item.count,
      placements: [{ placementId: rack.body.rack.id, quantity: item.count }],
    })),
  });
  expect(accepted.status).toBe(200);

  // THIS is what creates the obligation: liability posts the courier's charge from *Restock Accepted*, after the
  // accept committed (balance-posts-the-couriers-debt-from-the-event) — once, however often the event arrives.
  const route = `${API_URL}/event/liability-restock-accepted/push`;
  for (let i = 0; i < 2; i++) {
    const res = await request.post(route, { data: pushRestockAccepted(accepted.body.request) });
    expect(res.status()).toBe(200);
  }

  // ⚠ NO SCREEN ASSERTION HERE ANY MORE. This test used to read the debt off `/settlement`, which is
  // deleted — the word now means the MARKETPLACE PAYOUT, and this ledger reads at `/liability`. What
  // it still does is the part the later tests cannot do for themselves: CREATE the obligation. A COD
  // acceptance is the only way a debt exists in this system today, so every assertion below depends
  // on this having run, which is what `mode: "serial"` is for.
  expect(warehouseId).not.toBe("");
});

// THE SAME DEBT FROM THE OTHER SIDE. One signed number, one query, one convention — neither team has
// to know which way round the pair was stored.
//
// ⚠ RETARGETED from the deleted `/settlement` page rather than deleted with it. The rule is unchanged,
// but the redesign shows direction as TWO COLUMNS instead of a sentence, so what read `"They owe you"`
// is now "the amount sits in RECEIVABLE and PAYABLE is a dash". Nothing else in this file reads the
// ledger from the creditor's side.
test("Liability: the warehouse sees the same debt as money owed TO it (#185)", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  await page.goto("/liability");
  await expect(page.getByTestId("liability-list-page")).toBeVisible();

  // Root holds a role in every team, so the switcher is how the other side is reached. Selected by
  // TESTID, not by text: the switcher shows the current team AND the option list, so the name is on
  // screen twice. The name is typed first: each type group pages on its own, 12 a page (#572), and in a
  // full run root owns far more than 12 warehouses — unsearched, this one can sit on a later page.
  await page.getByTestId("team-switcher").click();
  await page.getByTestId("team-search").fill(`E2E Settle WH ${SUFFIX}`);
  await page.getByTestId(`team-option-${warehouseId}`).click();

  await page.goto("/liability");
  await expect(page.getByTestId("liability-table")).toBeVisible();

  // The debtor owes THIS team, so from here the money is RECEIVABLE — the second of the two money cells.
  const cells = page.getByTestId(`liability-row-${debtor}`).locator("td");
  await expect(cells.nth(1)).toHaveText("—");
  await expect(cells.nth(2)).toHaveText("Rp 25.000");

  // ⛔ THE CREDITOR IS NOT OFFERED MAKE PAYMENT (the-debtor-claims-the-creditor-decides): on its pair with the debtor it is
  // owed, so the page offers no payment of its own — the server would refuse one (see the payment test below).
  await page.getByTestId(`liability-row-${debtor}`).click();
  await expect(page.getByTestId("liability-detail-balance")).toHaveText("Rp 25.000");
  await expect(page.getByTestId("liability-detail-direction")).toHaveText("They owe you");
  await expect(page.getByTestId("liability-detail-all")).toContainText("Courier at a restock");
  await expect(page.getByTestId("liability-detail-make-payment")).toHaveCount(0);
});

// #221 — the Chakra redesign at /liability. Same real debt as above (root owes the warehouse), but the
// direction is TWO COLUMNS now, never a sign: the amount lands in Payable, and the age is its own cell.
// Reuses the serial seed's warehouseId.
test("Liability redesign: the position reads in two columns on /liability (#221)", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  await page.goto("/liability");
  await expect(page.getByTestId("liability-list-page")).toBeVisible();
  await expect(page.getByTestId("liability-table")).toBeVisible();

  const row = page.getByTestId(`liability-row-${warehouseId}`);
  await expect(row).toBeVisible();
  // Root OWES the warehouse, so the amount is in the Payable column — no minus sign anywhere.
  await expect(row).toContainText("Rp 25.000");
  await expect(row).not.toContainText("-");
  await expect(page.getByTestId(`liability-age-${warehouseId}`)).toBeVisible();

  // The header tile totals the payable side.
  await expect(page.getByTestId("liability-total-payable")).toContainText("Rp 25.000");
});

// #222 — the counterparty detail, redesigned. Clicking a /liability row opens the relationship's
// history: the net position in words, the ledger split by direction with its TYPED cause, and the
// Make-Payment form. Reuses the serial seed (root owes the warehouse a COD fee).
test("Liability redesign: the counterparty detail opens with the ledger and its typed cause (#222)", async ({
  page,
}) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  await page.goto("/liability");
  await page.getByTestId(`liability-row-${warehouseId}`).click();

  await expect(page.getByTestId("liability-detail-page")).toBeVisible();
  // Net position — the figure, and its direction in words under it, never a sign.
  await expect(page.getByTestId("liability-detail-balance")).toHaveText("Rp 25.000");
  await expect(page.getByTestId("liability-detail-direction")).toHaveText("You owe them");

  // ALL IS FIRST AND THE DEFAULT (the-team-balance-screens-are-accepted): the whole running ledger, the debt in it.
  await expect(page.getByTestId("liability-detail-tab-all")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("liability-detail-all")).toContainText("Courier at a restock");

  // the-debtor-sees-the-limits-set-on-it — root OWES the warehouse, so its page shows the limit the warehouse set on
  // it: none, which is unlimited. Read through the real LiabilityCreditByIds, past the real interceptor.
  // #458 (the credit limit is a stat card): the limit is the card's figure.
  await expect(page.getByTestId("limit-on-you-value")).toHaveText("Unlimited");

  // The Payable tab carries the debt, named by its typed cause + the restock id (not a free-text note).
  await page.getByTestId("liability-detail-tab-payable").click();
  await expect(page.getByTestId("liability-detail-payable")).toContainText("Courier at a restock");

  // Make Payment opens the two-phase form (recording alone moves nothing until they confirm).
  await page.getByTestId("liability-detail-make-payment").click();
  await expect(page.getByTestId("record-amount")).toBeVisible();
});

// ⛔ BACKLOG #34 — THE FILTERS ARE THE SERVER'S. The search and a date range used to narrow only the rows the screen had
// loaded (20 pairs, 50 entries), so a team past page 1 read as "no team found" and a range reaching past page 1 showed
// what page 1 held. Against the real server: the search box sends `q` and finds the warehouse by its name and by its
// code; a range on the pair page is sent as Jakarta days and narrows the ledger — the balance stays the pair's.
test("Liability filters: a search finds a team and a date range narrows the ledger (#34)", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  await page.goto("/liability");
  await expect(page.getByTestId("liability-table")).toBeVisible();

  const search = page.getByTestId("liability-search");
  for (const term of [`settle wh ${SUFFIX}`, `SW${SUFFIX}`.slice(0, 10).toLowerCase()]) {
    const asked = page.waitForRequest(
      (r) => r.url().includes("LiabilityPositionList") && (r.postData() ?? "").includes(`"q":"${term}"`),
    );
    await search.fill(term);
    await asked;
    await expect(page.getByTestId(`liability-row-${warehouseId}`)).toBeVisible();
    await expect(page.getByTestId("liability-table").locator('[data-testid^="liability-row-"]')).toHaveCount(1);
  }

  await search.fill(`nobody-${SUFFIX}`);
  await expect(page.getByTestId("liability-empty")).toBeVisible();
  await expect(page.getByTestId(`liability-row-${warehouseId}`)).toHaveCount(0);

  // A window that holds nothing of this pair — the year before it existed: the ledger is empty, the balance is not.
  const ranged = page.waitForRequest(
    (r) => r.url().includes("LiabilityLogList") && (r.postData() ?? "").includes('"from":"2020-01-01"'),
  );
  await page.goto(`/liability/${warehouseId}?range=2020-01-01..2020-12-31`);
  await ranged;
  await expect(page.getByTestId("liability-ledger-empty")).toBeVisible();
  await expect(page.getByTestId("liability-detail-balance")).toHaveText("Rp 25.000");

  // Today holds the courier's charge, posted in this run.
  await page.goto(`/liability/${warehouseId}?range=1d`);
  await expect(page.getByTestId("liability-detail-all")).toContainText("Courier at a restock");
  await page.getByTestId("liability-detail-tab-receivable").click();
  await expect(page.getByTestId("liability-ledger-empty")).toBeVisible();
});

// a-team-payment-posts-on-accept: each side names its OWN account — the payer the one the transfer left, the
// creditor the one it landed in. Opened through the real contract, so liability's check is asked of the real
// financial accounts, under the caller's token.
async function openAccount(page: Page, teamId: string, name: string, accountNumber: string, opening: number) {
  const res = await call(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
    teamId,
    type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
    provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
    name,
    holderName: "E2E",
    accountNumber,
    openingBalance: opening,
    // The day the opening figure was true — today, in the system's calendar.
    openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
  });
  expect(res.status).toBe(200);

  return String(res.body.account.id);
}

async function accountBalance(page: Page, teamId: string, accountId: string) {
  const res = await call(page, "financial_account.v1.FinancialAccountService/FinancialAccountOverview", {
    teamId,
    filter: { accountIds: [accountId] },
    metricRequest: ["FINANCIAL_ACCOUNT_METRIC_DATA_TYPE_BALANCE"],
  });
  expect(res.status).toBe(200);

  // proto3 JSON leaves a zero out, so an absent balance IS zero.
  return Number(res.body.items?.[0]?.balance?.mapData?.[accountId]?.balance ?? 0);
}

// liability's acceptance, as the broker pushes it to the accounts' listener. The e2e broker has no push
// subscriptions, so the route, the decode, the claim and both legs are what is exercised — built from the
// payment the server returned, never from what this spec sent.
// The payment is the server's protojson — every 64-bit field a string.
function pushAccepted(payment: Record<string, string>) {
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

// §Payment Flow, end to end — the diagram in `balance_context.md`:
//
//   Team A sees what it owes → creates a Payment WITH PROOF → Team B checks manually
//     → correct?  yes → Accept    no → Reject
//
// ⚠ THE REJECT ARM IS THE ONE THAT DID NOT EXIST. Before it, a creditor facing a claim that never
// landed could only leave it pending forever, or CONFIRM and then REVERSE — two real ledger movements
// for money that never moved.
test("Liability: a payment is claimed with proof, refused, then paid again and accepted", async ({
  page,
  request,
}) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  // The payer's account opens at the 5.000 it is about to pay, so the debtor's accounts end where they began.
  const paidFrom = await openAccount(page, debtor, `E2E Payer ${SUFFIX}`, `66${SUFFIX}01`, 5000);
  const receivedInto = await openAccount(page, warehouseId, `E2E Creditor ${SUFFIX}`, `66${SUFFIX}02`, 0);

  // The debt the earlier tests created runs the other way: the warehouse is owed by the debtor. So the debtor
  // is the PAYER here and the warehouse is the CREDITOR — which is also why every act below is scoped
  // to whichever of the two is entitled to it.
  const proofId = await uploadProof(page, debtor, warehouseId, "transfer.png");

  // ⚠ A PAYMENT WITHOUT PROOF IS REFUSED BY THE CONTRACT (a-payment-must-carry-proof), so the
  // negative case is worth asserting before the happy one: the creditor's check is a MANUAL look at a
  // document, and a claim with nothing attached asks them to accept on the payer's word.
  const noProof = await call(page, "liability.v1.LiabilityPaymentService/LiabilityPaymentRecord", {
    teamId: debtor,
    creditorTeamId: warehouseId,
    amount: "5000",
    note: "no slip attached",
    documentIds: [],
    fromAccountId: paidFrom,
  });
  expect(noProof.status).toBe(400);

  // ⚠ THE PAYER CANNOT NAME THE CREDITOR'S ACCOUNT as the one the money left — liability asks the accounts, and
  // the creditor's is not one of the debtor's.
  const notMine = await call(page, "liability.v1.LiabilityPaymentService/LiabilityPaymentRecord", {
    teamId: debtor,
    creditorTeamId: warehouseId,
    amount: "5000",
    note: "from somebody else's bank",
    documentIds: [proofId],
    fromAccountId: receivedInto,
  });
  expect(notMine.status).toBe(400);

  // ⛔ AND THE CREDITOR CANNOT RECORD ONE AT ALL (the-debtor-claims-the-creditor-decides): the warehouse is OWED on this
  // pair, so its claim — its own live account, a slip — is refused as FailedPrecondition, before anything is written.
  const creditorPays = await call(page, "liability.v1.LiabilityPaymentService/LiabilityPaymentRecord", {
    teamId: warehouseId,
    creditorTeamId: debtor,
    amount: "5000",
    note: "the creditor paying the debtor",
    documentIds: [proofId],
    fromAccountId: receivedInto,
  });
  expect(creditorPays.status).toBe(400);
  expect(creditorPays.body.code).toBe("failed_precondition");
  expect(creditorPays.body.message).toContain("only the team that owes records a payment");

  // A claim the creditor will refuse.
  const claimed = await call(page, "liability.v1.LiabilityPaymentService/LiabilityPaymentRecord", {
    teamId: debtor,
    creditorTeamId: warehouseId,
    amount: "5000",
    note: "transfer BCA",
    documentIds: [proofId],
    fromAccountId: paidFrom,
  });
  expect(claimed.status).toBe(200);
  expect(claimed.body.payment.status).toBe("LIABILITY_PAYMENT_STATUS_RECORDED");

  const before = await call(page, "liability.v1.LiabilityService/LiabilityPositionList", {
    teamId: debtor,
    page: { page: 1, limit: 50 },
  });
  expect(before.status).toBe(200);

  // ⚠ RECORDING MOVED NOTHING. One side asserting a transfer is not evidence that it landed.
  const owedBefore = before.body.totalPayable;

  const rejected = await call(page, "liability.v1.LiabilityPaymentService/LiabilityPaymentReject", {
    teamId: warehouseId,
    paymentId: claimed.body.payment.id,
    reason: "no transfer of this amount reached our account",
  });
  expect(rejected.status).toBe(200);
  expect(rejected.body.payment.status).toBe("LIABILITY_PAYMENT_STATUS_REJECTED");
  // The payer has to be able to READ why, or they cannot tell whether to re-send the slip or the money.
  expect(rejected.body.payment.reason).toContain("reached our account");

  const afterReject = await call(page, "liability.v1.LiabilityService/LiabilityPositionList", {
    teamId: debtor,
    page: { page: 1, limit: 50 },
  });
  // ⛔ THE WHOLE POINT: a rejection posts NOTHING, so the debt is exactly what it was.
  expect(afterReject.body.totalPayable).toBe(owedBefore);

  // Rejection is TERMINAL — the payer records a new claim rather than amending this one.
  const reconfirm = await call(page, "liability.v1.LiabilityPaymentService/LiabilityPaymentConfirm", {
    teamId: warehouseId,
    paymentId: claimed.body.payment.id,
    toAccountId: receivedInto,
  });
  expect(reconfirm.status).toBe(400);

  // The money really does arrive the second time.
  const proofId2 = await uploadProof(page, debtor, warehouseId, "transfer-2.png");

  const second = await call(page, "liability.v1.LiabilityPaymentService/LiabilityPaymentRecord", {
    teamId: debtor,
    creditorTeamId: warehouseId,
    amount: "5000",
    note: "transfer BCA, again",
    documentIds: [proofId2],
    fromAccountId: paidFrom,
  });
  expect(second.status).toBe(200);

  // ⚠ NOR CAN THE CREDITOR LAND IT IN THE PAYER'S ACCOUNT — and the refused accept leaves the claim waiting.
  const intoTheirs = await call(page, "liability.v1.LiabilityPaymentService/LiabilityPaymentConfirm", {
    teamId: warehouseId,
    paymentId: second.body.payment.id,
    toAccountId: paidFrom,
  });
  expect(intoTheirs.status).toBe(400);

  const confirmed = await call(page, "liability.v1.LiabilityPaymentService/LiabilityPaymentConfirm", {
    teamId: warehouseId,
    paymentId: second.body.payment.id,
    toAccountId: receivedInto,
  });
  expect(confirmed.status).toBe(200);
  expect(confirmed.body.payment.status).toBe("LIABILITY_PAYMENT_STATUS_CONFIRMED");
  expect(confirmed.body.payment.fromAccountId).toBe(paidFrom);
  expect(confirmed.body.payment.toAccountId).toBe(receivedInto);

  // ✅ THIS one posted. The debt fell by exactly the amount paid.
  const afterConfirm = await call(page, "liability.v1.LiabilityService/LiabilityPositionList", {
    teamId: debtor,
    page: { page: 1, limit: 50 },
  });
  expect(Number(afterConfirm.body.totalPayable)).toBe(Number(owedBefore) - 5000);

  // ✅ AND THE ACCOUNTS HEAR IT: out of the payer's, into the creditor's — ONCE, however often it arrives.
  const route = `${API_URL}/event/financial-account-team-payment/push`;
  for (let i = 0; i < 2; i++) {
    const res = await request.post(route, { data: pushAccepted(confirmed.body.payment) });
    expect(res.status()).toBe(200);
  }

  expect(await accountBalance(page, debtor, paidFrom)).toBe(0);
  expect(await accountBalance(page, warehouseId, receivedInto)).toBe(5000);

  // ✅ THE ALL TAB SHOWS THE PAYMENT IN THE RUNNING LEDGER (the-team-balance-screens-are-accepted) — the accepted 5.000,
  // in its place after the 25.000 courier charge, with the balance it left: the debtor now owes 20.000. The Receivable cut,
  // which splits by sign, would carry it alone with no debt beside it.
  await page.goto(`/liability/${warehouseId}`);
  await expect(page.getByTestId("liability-detail-tab-all")).toHaveAttribute("aria-selected", "true");
  const paymentRow = page
    .getByTestId("liability-detail-all")
    .locator('[data-testid^="liability-detail-entry-"]', { hasText: `Payment #${confirmed.body.payment.id}` });
  await expect(paymentRow).toHaveCount(1);
  await expect(paymentRow).toContainText("+Rp 5.000");
  await expect(paymentRow.locator('[data-testid^="liability-detail-balance-after-"]')).toHaveText("−Rp 20.000");
  await expect(page.getByTestId("liability-detail-all")).toContainText("Courier at a restock");

  // ✅ AND EACH ROW NAMES WHO RECORDED IT (the-team-balance-recorded-by-is-accepted, every-entry-names-who-posted-it):
  // the payment's ledger row names the person whose accept moved the money, its payment row the person who claimed it —
  // both root here, who owns both teams, so neither carries the "by Root team" badge (root is a member, not outside).
  const ledger = await call(page, "liability.v1.LiabilityService/LiabilityLogList", {
    teamId: debtor,
    filter: { counterpartyId: warehouseId },
    page: { page: 1, limit: 50 },
  });
  expect(ledger.status).toBe(200);
  const logs = Object.values(
    (ledger.body.items as { log?: { mapData: Record<string, Record<string, unknown>> } }[]).find((it) => it.log)!.log!
      .mapData,
  );
  const paymentLog = logs.find((l) => l.sourceType === "LIABILITY_SOURCE_TYPE_PAYMENT" && l.sourceId === confirmed.body.payment.id)!;
  expect(paymentLog.actorId).toBe(ROOT_USER_ID);
  expect(paymentLog.isOverride ?? false).toBe(false);

  const paymentEntryBy = page.getByTestId(`liability-detail-by-${paymentLog.id}`);
  await expect(paymentEntryBy).toHaveText("Root");
  await expect(paymentEntryBy.getByTestId("root-team-badge")).toHaveCount(0);

  // The payment's own row — on Pembayaran, by the warehouse (#458: the team page lists no payment).
  const paymentBy = (await openPayments(page, "mine", warehouseId)).getByTestId(`liability-payments-by-${confirmed.body.payment.id}`);
  await expect(paymentBy).toHaveText("Root");
  await expect(paymentBy.getByTestId("root-team-badge")).toHaveCount(0);
  expect(confirmed.body.payment.recordedBy).toBe(ROOT_USER_ID);
});
