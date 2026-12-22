import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";
import { paymentRows } from "../shared/payments_page";

// ── warehouse:owner sees what waits on a team — the checks behind docs/acceptances/balance/payment.md 36 ──────────────
//
// payment.md · 36 · `e2e` · warehouse:owner · *open team page `Selling 1`* — `wants to see what waits on a team
// (Selling 1 owes us Rp 100.000 · 2 pending payments from Selling 1, Rp 50.000 and Rp 20.000)`: ONE sample role
// (guide.md e2e-tests-one-role), one test.describe, its case in parentheses — `Selling 1 , Rp 50.000` with the space the
// row's `<code>Selling 1</code>,` strips to, as acceptance_mark.py matches it — one test.step("then: …") per then. 37 is
// `unittest` (backend/services/liability_service/liability_v1/position_list_waiting_test.go).
//
// Business: the-team-page-links-its-payments-to-pembayaran (docs/technical/balance/team_balance_design_decision.md,
// owner 2026-12-15, #458) — the team page lists no payment; two stat cards say what still waits on the pair, each way,
// count + total from the server (LiabilityPositionList's WAITING slice): *My payments waiting* (this team's, still
// pending) and *Waiting for your accept* (the other team's to this one). Each links to Kewajiban ▸ Pembayaran on its tab,
// the *Pending* (Menunggu) status tab, filtered by the team (the 🔄 *the links land on Menunggu*, owner "A"):
// `/liability/payments?tab=<mine|other>&status=waiting&team=<id>`.
//
// The seed's words → this spec's data (root seeds it through the API in beforeAll; every name ends in the run SUFFIX):
//   our team = Warehouse 1 = W (`E2E PayWait Gudang`, PWW…, its Owner reads it) · Selling 1 = S (`E2E PayWait Seller`,
//   PWS…). S owes W Rp 100.000 — a courier's charge at W's door (a restock accepted, *Restock Accepted* pushed to
//   liability); S's two pending payments to W, Rp 50.000 and Rp 20.000, each with its proof.
//
// The WHEN, as the person does it: Kewajiban ▸ Piutang & Hutang → S's row → S's team page. Where each then is read: the
// cards `liability-detail-waiting-theirs` / `-mine` — the figure (`-value`) and the count line (`-count`); their *View*
// links (`-link`) — the address they open, its tab, status tab and team filter, and the rows there.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-paywait-pass-1";
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const DEBT = 100_000;
const FIRST = 50_000;
const SECOND = 20_000;

const OWNER = `e2epwwo${SUFFIX}`;
const rp = (n: number) => `Rp ${new Intl.NumberFormat("id-ID").format(n)}`;
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

const ground = {
  wh: "",
  whName: `E2E PayWait Gudang ${SUFFIX}`,
  whAccount: "",
  seller: "",
  sellerName: `E2E PayWait Seller ${SUFFIX}`,
  // S's two pending payments to W
  first: "",
  second: "",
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

      return { status: res.status, body: (await res.json().catch(() => ({}))) as Record<string, any> };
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

// What a team owes in total, by the server. `+ 0`: a magnitude of nothing comes back as -0.
async function totalPayable(page: Page, teamId: string) {
  const res = await ok(page, "liability.v1.LiabilityService/LiabilityPositionList", { teamId, page: { page: 1, limit: 50 } });

  return Number(res.totalPayable ?? 0) + 0;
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

// W's owner, signed in through the form, working in W.
async function signInAsOwner(page: Page) {
  await signIn(page, OWNER, PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ground.wh);
}

// THE WHEN — open S's team page as the person does: Piutang & Hutang (/liability), S's row → its page, its cards drawn.
async function openTeamPage(page: Page) {
  await page.goto("/liability");
  await expect(page.getByTestId("liability-list-page")).toBeVisible();
  const row = page.getByTestId(`liability-row-${ground.seller}`);
  await expect(row).toContainText(ground.sellerName);
  await row.click();
  await expect(page).toHaveURL(new RegExp(`/liability/${ground.seller}(\\?|$)`));
  await expect(page.getByTestId("liability-detail-page")).toBeVisible();
  await expect(page.getByTestId("liability-detail-balance")).toHaveText(rp(DEBT));
  await expect(page.getByTestId("liability-detail-waiting")).toBeVisible();
}

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async ({ browser, request }) => {
  test.setTimeout(240_000);
  const page = await browser.newPage();
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string) =>
    String((await ok(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
  const account = async (teamId: string, tag: string) =>
    String(
      (
        await ok(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E PayWait ${tag} BCA ${SUFFIX}`,
          holderName: "PT E2E",
          accountNumber: `E2E-PWW-${tag}-${SUFFIX}`,
          openingBalance: 1_000_000,
          openingOn: today(),
        })
      ).account.id,
    );
  const pending = async (amount: number, note: string, fromAccountId: string) => {
    const proof = await uploadProof(page, ground.seller, ground.wh);
    const recorded = await ok(page, "liability.v1.LiabilityPaymentService/LiabilityPaymentRecord", {
      teamId: ground.seller,
      creditorTeamId: ground.wh,
      amount: String(amount),
      note,
      documentIds: [proof],
      fromAccountId,
    });
    expect(recorded.payment.status).toBe("LIABILITY_PAYMENT_STATUS_RECORDED");

    return String(recorded.payment.id);
  };

  // ── W, its Owner, its account.
  ground.wh = await team(ground.whName, `PWW${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
  await ok(page, "user.v1.UserService/CreateUser", {
    teamId: ground.wh,
    username: OWNER,
    password: PASSWORD,
    name: "PayWait owner",
    role: "ROLE_WAREHOUSE_OWNER",
  });
  ground.whAccount = await account(ground.wh, "W");
  const rack = String((await ok(page, "inventory.v1.RackService/RackCreate", { teamId: ground.wh, code: `pww-${SUFFIX}` })).rack.id);
  const category = String((await ok(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E PayWait ${SUFFIX}` })).category.id);

  // ── S and its account; what it owes W: the courier's Rp 100.000 at W's door.
  ground.seller = await team(ground.sellerName, `PWS${SUFFIX}`, "TEAM_TYPE_SELLING");
  const sAccount = await account(ground.seller, "S");
  const product = (
    await ok(page, "product.v1.ProductService/ProductCreate", {
      teamId: ground.seller,
      productCodePart: `PWP${SUFFIX}`,
      name: "Widget",
      categoryId: category,
    })
  ).product;
  const created = await ok(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
    teamId: ground.seller,
    warehouseId: ground.wh,
    financeAccountId: sAccount,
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
  const res = await request.post(`${API_URL}/event/liability-restock-accepted/push`, { data: pushRestockAccepted(accepted.request) });
  expect(res.status()).toBe(200);
  await expect.poll(() => totalPayable(page, ground.seller), { timeout: 20_000 }).toBe(DEBT);

  // ── S's two pending payments to W.
  ground.first = await pending(FIRST, "transfer BCA, the first half", sAccount);
  ground.second = await pending(SECOND, "transfer BCA, a part more", sAccount);

  await page.close();
});

test.describe(
  "warehouse:owner wants to see what waits on a team (Selling 1 owes us Rp 100.000 · 2 pending payments from Selling 1 , Rp 50.000 and Rp 20.000)",
  () => {
    test("warehouse:owner open team page Selling 1 (Selling 1 owes us Rp 100.000 · 2 pending payments from Selling 1 , Rp 50.000 and Rp 20.000)", async ({
      page,
    }) => {
      await signInAsOwner(page);
      await openTeamPage(page);
      const theirs = page.getByTestId("liability-detail-waiting-theirs");
      const mine = page.getByTestId("liability-detail-waiting-mine");

      await test.step("then: payments waiting for our accept: 2 · Rp 70.000", async () => {
        await expect.soft(theirs).toContainText("Waiting for your accept");
        await expect.soft(page.getByTestId("liability-detail-waiting-theirs-value")).toHaveText(rp(FIRST + SECOND));
        await expect.soft(page.getByTestId("liability-detail-waiting-theirs-count")).toHaveText("2 payments");
      });

      await test.step("then: our payments waiting: 0 · Rp 0", async () => {
        await expect.soft(mine).toContainText("My payments waiting");
        await expect.soft(page.getByTestId("liability-detail-waiting-mine-value")).toHaveText("Rp 0");
        await expect.soft(page.getByTestId("liability-detail-waiting-mine-count")).toHaveText("0 payments");
      });

      await test.step("then: each card opens payments filtered by the team, waiting", async () => {
        // Waiting for your accept → Other Team Payment · Pending · S: S's two payments, both waiting.
        await page.getByTestId("liability-detail-waiting-theirs-link").click();
        await expect(page).toHaveURL(new RegExp(`/liability/payments\\?tab=other&status=waiting&team=${ground.seller}$`));
        await expect.soft(page.getByTestId("liability-payments-tab-other")).toHaveAttribute("aria-selected", "true");
        await expect
          .soft(page.getByTestId("liability-payments-other-status-tabs").getByTestId("liability-payments-status-waiting"))
          .toHaveAttribute("aria-selected", "true");
        await expect.soft(page.getByTestId("liability-payments-filter-team").getByTestId("team-select-selected")).toContainText(ground.sellerName);
        const other = page.getByTestId("liability-payments-other");
        await expect(paymentRows(other)).toHaveCount(2);
        for (const id of [ground.first, ground.second]) {
          await expect.soft(other.getByTestId(`liability-payments-status-${id}`)).toHaveText("Pending");
          await expect.soft(other.getByTestId(`liability-payments-team-${id}`)).toHaveText(ground.sellerName);
        }

        // My payments waiting → My Payment · Pending · S: W has paid S nothing — the tab's own empty line.
        await page.goBack();
        await expect(page.getByTestId("liability-detail-waiting-mine-link")).toBeVisible();
        await page.getByTestId("liability-detail-waiting-mine-link").click();
        await expect(page).toHaveURL(new RegExp(`/liability/payments\\?tab=mine&status=waiting&team=${ground.seller}$`));
        await expect.soft(page.getByTestId("liability-payments-tab-mine")).toHaveAttribute("aria-selected", "true");
        await expect
          .soft(page.getByTestId("liability-payments-mine-status-tabs").getByTestId("liability-payments-status-waiting"))
          .toHaveAttribute("aria-selected", "true");
        await expect.soft(page.getByTestId("liability-payments-filter-team").getByTestId("team-select-selected")).toContainText(ground.sellerName);
        const own = page.getByTestId("liability-payments-mine");
        await expect.soft(own.getByTestId("liability-payments-empty")).toBeVisible();
        await expect.soft(paymentRows(own)).toHaveCount(0);
      });
    });
  },
);

// Not an acceptance then of the e2e row (37's *an accepted payment not counted* is unittest): the cards are the server's
// live figures, so once W accepts the Rp 20.000 the page reads one payment, Rp 50.000 — and S's own page reads the other
// side of the same pair: its Rp 50.000 waiting on W, nothing waiting for S.
test("regression: an accepted payment leaves the cards — 1 · Rp 50.000 waits for W; S reads it as its own, waiting (#458)", async ({
  page,
  browser,
}) => {
  const root = await browser.newPage();
  await signIn(root, ROOT_USERNAME, ROOT_PASSWORD);
  const confirmed = await ok(root, "liability.v1.LiabilityPaymentService/LiabilityPaymentConfirm", {
    teamId: ground.wh,
    paymentId: ground.second,
    toAccountId: ground.whAccount,
  });
  expect(confirmed.payment.status).toBe("LIABILITY_PAYMENT_STATUS_CONFIRMED");

  await signInAsOwner(page);
  await page.goto(`/liability/${ground.seller}`);
  await expect(page.getByTestId("liability-detail-balance")).toHaveText(rp(DEBT - SECOND));
  await expect.soft(page.getByTestId("liability-detail-waiting-theirs-value")).toHaveText(rp(FIRST));
  await expect.soft(page.getByTestId("liability-detail-waiting-theirs-count")).toHaveText("1 payment");
  await expect.soft(page.getByTestId("liability-detail-waiting-mine-value")).toHaveText("Rp 0");

  // S's side, read by root working in S: its payment of Rp 50.000 waits on W; nothing waits for S to accept.
  await root.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ground.seller);
  await root.goto(`/liability/${ground.wh}`);
  await expect(root.getByTestId("liability-detail-balance")).toHaveText(rp(DEBT - SECOND));
  await expect.soft(root.getByTestId("liability-detail-waiting-mine-value")).toHaveText(rp(FIRST));
  await expect.soft(root.getByTestId("liability-detail-waiting-mine-count")).toHaveText("1 payment");
  await expect.soft(root.getByTestId("liability-detail-waiting-theirs-value")).toHaveText("Rp 0");
  await expect.soft(root.getByTestId("liability-detail-waiting-theirs-count")).toHaveText("0 payments");
  await root.close();
});
