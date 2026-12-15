import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";
import { openPayments } from "../shared/payments_page";

// ── cancel payment — the e2e check behind docs/acceptances/balance/payment.md ──────────────────────────────────────────
//
// payment.md · 24 · selling:owner · cancel payment — `wants to take back a wrong payment (owes Warehouse 1 Rp 50.000 ·
// pending payment Rp 5.000, wrong amount · paid from Account 1 operational)`: ONE test, as the selling team's Owner, one
// test.step("then: …") per then. Its steps for payment 25's thens of the same case (`liability balance unchanged`,
// `operational account balance unchanged`, `selling team can make a new payment`) stay. The rows' statuses are the
// owner's, set by hand — never by this file. A Setup test seeds the ground first (the file runs serially).
//
// a-pending-payment-is-cancelled-by-its-selling-team (docs/business/balance/context_decision.md): a payment still PENDING
// can be taken back by the paying team. It moved no money while it waited, so cancelling moves none; it leaves the
// creditor's confirm list, stays in the history as Cancelled, and the team may pay again.
//
// Case words → seeded data (names made unique by the run SUFFIX): `Warehouse 1` = `E2E PayCancel WH …` (PCW…, its Owner
// reads the creditor's side) · the payer = selling team `E2E PayCancel owner …` (PCO…, its Owner cancels) · `Account 1` =
// that team's operational `E2E PayCancel owner BCA …` · owes Rp 50.000 = a courier's charge at the door (a restock
// accepted, *Restock Accepted* pushed to liability as the broker would) · the wrong payment = Rp 5.000, with its proof.
//
// Removed — proved by cheaper tests: 2 make payment `payment can be cancelled until accepted` — frontend
// frontend/src/pages/liability-detail/stories/Payments.stories.tsx › "2 · An accepted payment cannot be cancelled" +
// frontend/src/pages/liability-detail/LiabilityDetailPage.stories.tsx › ThePayerCancelsAPendingPayment; who may cancel
// (selling:admin too — never the CS nor the creditor) — unittest backend/services/liability_service/liability_v1/
// payment_acceptance_test.go › TestPaymentAcceptance_0_WhoMayActOnAPayment + LiabilityDetailPage.stories.tsx ›
// TheCreditorIsNeverOfferedCancel.
//
// Where each then is read:
// - `payment cancelled` — the payer's My Payment on Pembayaran, filtered by the warehouse (#458): the row's Cancel (Batalkan) asks first, then the row
//   reads Cancelled and offers nothing; the server's list says CANCELLED.
// - `warehouse no longer sees it to confirm` — the warehouse Owner on the same pair: before, the row offers Accept; after,
//   it reads Cancelled with no Accept or Reject, and the awaiting count (the /liability tile) is one less. An accept sent
//   anyway is refused.
// - `liability balance unchanged` — the payer's pair page balance, Rp 50.000 before and after (and the server's total).
// - `operational account balance unchanged` — the paying account's balance, read before the wrong payment and after
//   the cancel.
// - `selling team can make a new payment` — the payer's own Make Payment form, proof attached: a new Pending row beside
//   the Cancelled one.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-paycancel-pass-1";
// What the selling team owes the warehouse: the courier's charge at the door.
const DEBT = 50_000;
// The wrong payment — a zero short.
const WRONG = 5_000;
const WH_OWNER = `e2epcwh${SUFFIX}`;
// The selling team's Owner — the one role the given names.
const OWNER = `e2epcowner${SUFFIX}`;
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

// Made in the setup, read by the test after it — the file runs serially, in one worker.
const state = {
  warehouse: "",
  warehouseAccount: "",
  // the Owner's selling team, its operational account, and the wrong payment it takes back
  payer: { seller: "", account: "", wrong: "" },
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

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

async function openAccount(page: Page, teamId: string, name: string, accountNumber: string) {
  const res = await ok(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
    teamId,
    type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
    provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
    name,
    holderName: "PT E2E",
    accountNumber,
    openingBalance: 1_000_000,
    openingOn: today(),
  });

  return String(res.account.id);
}

// The account's balance as its team reads it — proto3 JSON leaves a zero out.
async function accountBalance(page: Page, teamId: string, accountId: string) {
  const res = await ok(page, "financial_account.v1.FinancialAccountService/FinancialAccountOverview", {
    teamId,
    filter: { accountIds: [accountId] },
    metricRequest: ["FINANCIAL_ACCOUNT_METRIC_DATA_TYPE_BALANCE"],
  });

  return Number(res.items?.[0]?.balance?.mapData?.[accountId]?.balance ?? 0);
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

// What a team owes in total, by the server.
async function totalPayable(page: Page, teamId: string) {
  const res = await ok(page, "liability.v1.LiabilityService/LiabilityPositionList", { teamId, page: { page: 1, limit: 50 } });

  return Number(res.totalPayable ?? 0);
}

// Every payment the warehouse has not yet confirmed, across its counterparties (the nav badge's number).
async function awaitingOf(page: Page) {
  const res = await ok(page, "liability.v1.LiabilityService/LiabilityPositionList", {
    teamId: state.warehouse,
    page: { page: 1, limit: 50 },
  });

  return Number(res.awaitingConfirmation ?? 0);
}

// The seller's payments to the warehouse, as the server lists them.
async function paymentsOf(page: Page, seller: string): Promise<Record<string, any>[]> {
  const res = await ok(page, "liability.v1.LiabilityPaymentService/LiabilityPaymentList", {
    teamId: seller,
    filter: { counterpartyId: state.warehouse },
    page: { page: 1, limit: 50 },
  });
  const map = (res.items as { payment?: { mapData: Record<string, Record<string, any>> } }[]).find((it) => it.payment)
    ?.payment?.mapData;

  return Object.values(map ?? {});
}

// The warehouse Owner, on a page of its own, signed in through the form.
async function warehousePage(browser: import("@playwright/test").Browser) {
  const wh = await browser.newPage();
  await signIn(wh, WH_OWNER, PASSWORD);
  await useTeam(wh, state.warehouse);

  return wh;
}

// The creditor's view of the seller's payments: Pembayaran ▸ Other Team Payment, filtered by the seller. Since #458
// (the-team-page-links-its-payments-to-pembayaran) the team page lists no payment — shared/payments_page.ts.
async function openTheirPayments(wh: Page, seller: string) {
  return openPayments(wh, "other", seller);
}

// The payer's view: Pembayaran ▸ My Payment, filtered by the warehouse.
async function openMyPayments(page: Page) {
  return openPayments(page, "mine", state.warehouse);
}

// The payer's page for the warehouse — the pair's balance, and its Make Payment.
async function openMyPair(page: Page) {
  await page.goto(`/liability/${state.warehouse}`);
  await expect(page.getByTestId("liability-detail-tab-all")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("liability-detail-balance")).toBeVisible();
}

test.describe.configure({ mode: "serial" });

test("Setup: a warehouse with its Owner, and a selling team owing it a courier's Rp 50.000", async ({ page, request }) => {
  test.setTimeout(120_000);
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);

  state.warehouse = String(
    (
      await ok(page, "team.v1.TeamService/TeamCreate", {
        name: `E2E PayCancel WH ${SUFFIX}`,
        teamCode: `PCW${SUFFIX}`,
        type: "TEAM_TYPE_WAREHOUSE",
        ownerUserId: ROOT_USER_ID,
      })
    ).team.id,
  );
  await ok(page, "user.v1.UserService/CreateUser", {
    teamId: state.warehouse,
    username: WH_OWNER,
    password: PASSWORD,
    name: `PayCancel WH Owner ${SUFFIX}`,
    role: "ROLE_WAREHOUSE_OWNER",
  });
  state.warehouseAccount = await openAccount(page, state.warehouse, `E2E PayCancel WH BCA ${SUFFIX}`, `81${SUFFIX}00`);

  const rack = (await ok(page, "inventory.v1.RackService/RackCreate", { teamId: state.warehouse, code: `pc-${SUFFIX}` })).rack
    .id;
  const category = (await ok(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E PayCancel ${SUFFIX}` })).category
    .id;

  const seller = String(
    (
      await ok(page, "team.v1.TeamService/TeamCreate", {
        name: `E2E PayCancel owner ${SUFFIX}`,
        teamCode: `PCO${SUFFIX}`,
        type: "TEAM_TYPE_SELLING",
        ownerUserId: ROOT_USER_ID,
      })
    ).team.id,
  );
  await ok(page, "user.v1.UserService/CreateUser", {
    teamId: seller,
    username: OWNER,
    password: PASSWORD,
    name: `PayCancel owner ${SUFFIX}`,
    role: "ROLE_SELLING_OWNER",
  });

  const account = await openAccount(page, seller, `E2E PayCancel owner BCA ${SUFFIX}`, `81${SUFFIX}1`);

  const product = (
    await ok(page, "product.v1.ProductService/ProductCreate", {
      teamId: seller,
      productCodePart: `PCOP${SUFFIX}`,
      name: "Widget",
      categoryId: category,
    })
  ).product;
  const created = await ok(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: seller,
    warehouseId: state.warehouse,
    financeAccountId: account,
    items: [{ productId: product.id, productCode: product.productCode, name: "Widget", count: 2, total: 20_000 }],
  });
  const accepted = await ok(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
    teamId: state.warehouse,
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
  await expect.poll(() => totalPayable(page, seller), { timeout: 20_000 }).toBe(DEBT);

  state.payer = { seller, account, wrong: "" };
});

test.describe(
  "selling:owner wants to take back a wrong payment (owes Warehouse 1 Rp 50.000 · pending payment Rp 5.000, wrong amount · paid from Account 1 operational)",
  () => {
    test("selling:owner cancel payment (owes Warehouse 1 Rp 50.000 · pending payment Rp 5.000, wrong amount · paid from Account 1 operational)", async ({
      page,
      browser,
    }) => {
      test.setTimeout(150_000);
      const t = state.payer;
      await signIn(page, OWNER, PASSWORD);
      await useTeam(page, t.seller);

      const accountBefore = await accountBalance(page, t.seller, t.account);

      // THE GIVEN: a pending payment of the wrong amount, recorded by the Owner with its proof, from the operational account.
      const proof = await uploadProof(page, t.seller, state.warehouse);
      const recorded = await ok(page, "liability.v1.LiabilityPaymentService/LiabilityPaymentRecord", {
        teamId: t.seller,
        creditorTeamId: state.warehouse,
        amount: String(WRONG),
        note: "typed a zero short",
        documentIds: [proof],
        fromAccountId: t.account,
      });
      expect(recorded.payment.status).toBe("LIABILITY_PAYMENT_STATUS_RECORDED");
      t.wrong = String(recorded.payment.id);

      // Before: the warehouse is waiting on it, and its row's ⋯ offers Accept (#448: the row carries its acts — the step
      // button only from 1440, so the run's 1280 viewport reads the ⋯ alone).
      const wh = await warehousePage(browser);
      const awaitingBefore = await awaitingOf(wh);
      const theirs = await openTheirPayments(wh, t.seller);
      await theirs.getByTestId(`liability-payments-actions-${t.wrong}`).click();
      await expect(wh.getByTestId(`liability-payments-accept-${t.wrong}`)).toBeVisible();
      await wh.keyboard.press("Escape");

      // Before, on the payer's side: the debt stands at Rp 50.000 and the claim is Pending with its Cancel.
      await openMyPair(page);
      await expect(page.getByTestId("liability-detail-balance")).toHaveText("Rp 50.000");
      const mine = await openMyPayments(page);
      await expect(mine.getByTestId(`liability-payments-status-${t.wrong}`)).toHaveText("Pending");

      await test.step("then: payment cancelled", async () => {
        await mine.getByTestId(`liability-payments-actions-${t.wrong}`).click();
        await page.getByTestId(`liability-payments-cancel-${t.wrong}`).click();
        const dialog = page.getByRole("alertdialog");
        await expect(dialog).toContainText("Cancel Payment");
        await dialog.getByTestId("confirm-action").click();
        await expect(dialog).toBeHidden();

        await expect.soft(mine.getByTestId(`liability-payments-status-${t.wrong}`)).toHaveText("Cancelled");
        // Nothing left to take back: the row draws no ⋯.
        await expect.soft(mine.getByTestId(`liability-payments-actions-${t.wrong}`)).toHaveCount(0);
        // It stays in the history, and the server says so.
        const listed = (await paymentsOf(page, t.seller)).find((p) => String(p.id) === t.wrong);
        expect.soft(listed?.status).toBe("LIABILITY_PAYMENT_STATUS_CANCELLED");
      });

      await test.step("then: warehouse no longer sees it to confirm", async () => {
        const after = await openTheirPayments(wh, t.seller);
        await expect.soft(after.getByTestId(`liability-payments-status-${t.wrong}`)).toHaveText("Cancelled");
        await expect.soft(after.getByTestId(`liability-payments-step-${t.wrong}`)).toHaveCount(0);
        await expect.soft(after.getByTestId(`liability-payments-actions-${t.wrong}`)).toHaveCount(0);

        // One fewer waiting for it — on the server and on the /liability tile.
        const awaitingAfter = await awaitingOf(wh);
        expect.soft(awaitingAfter).toBe(awaitingBefore - 1);
        await wh.goto("/liability");
        await expect.soft(wh.getByTestId("liability-awaiting-total")).toHaveText(String(awaitingAfter));

        // An accept sent anyway is refused.
        const accept = await call(wh, "liability.v1.LiabilityPaymentService/LiabilityPaymentConfirm", {
          teamId: state.warehouse,
          paymentId: t.wrong,
          toAccountId: state.warehouseAccount,
        });
        expect.soft(accept.status).toBe(400);
      });

      await test.step("then: liability balance unchanged", async () => {
        await openMyPair(page);
        await expect.soft(page.getByTestId("liability-detail-balance")).toHaveText("Rp 50.000");
        await expect.soft(page.getByTestId("liability-detail-direction")).toHaveText("You owe them");
        expect.soft(await totalPayable(page, t.seller)).toBe(DEBT);
      });

      await test.step("then: operational account balance unchanged", async () => {
        expect.soft(await accountBalance(page, t.seller, t.account)).toBe(accountBefore);
      });

      await test.step("then: selling team can make a new payment", async () => {
        await page.getByTestId("liability-detail-make-payment").click();
        await page.getByTestId("record-amount").fill(String(DEBT));
        await page.getByTestId("record-proof-input").setInputFiles({
          name: "transfer-again.png",
          mimeType: "image/png",
          buffer: Buffer.from(PNG, "base64"),
        });
        await expect(page.getByTestId("record-proof-list")).toBeVisible();
        await expect(page.getByTestId("record-submit")).toBeEnabled();
        await page.getByTestId("record-submit").click();
        await expect(page.getByTestId("record-submit")).toBeHidden();

        // A new claim waits — the cancelled one stays beside it.
        await expect
          .poll(async () => (await paymentsOf(page, t.seller)).filter((p) => p.status === "LIABILITY_PAYMENT_STATUS_RECORDED").length)
          .toBe(1);
        const again = (await paymentsOf(page, t.seller)).find((p) => p.status === "LIABILITY_PAYMENT_STATUS_RECORDED")!;
        expect.soft(Number(again.amount)).toBe(DEBT);

        const mineAfter = await openMyPayments(page);
        await expect.soft(mineAfter.getByTestId(`liability-payments-status-${again.id}`)).toHaveText("Pending");
        await expect.soft(mineAfter.getByTestId(`liability-payments-status-${t.wrong}`)).toHaveText("Cancelled");
      });

      await wh.close();
    });
  },
);
