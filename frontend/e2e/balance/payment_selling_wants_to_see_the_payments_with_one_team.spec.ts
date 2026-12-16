import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";
import { pickTeam } from "../shared/pickers";
import { paymentRows } from "../shared/payments_page";

// ── selling:owner lists its payments with ONE team — the checks behind docs/acceptances/balance/payment.md 33 and 35 ──
//
// payment.md · 33 · `e2e` · selling:owner · *list payments filtered by team `Warehouse 1`* and 35 · `e2e` · selling:owner ·
// *list payments filtered by status `Menunggu` and team `Warehouse 1`* — `wants to see the payments with one team`:
// ONE sample role (guide.md e2e-tests-one-role), one test.describe per given + when, its case in parentheses, one
// test.step("then: …") per then. 34 is `unittest` (backend/services/liability_service/liability_v1/payment_list_test.go).
//
// Business: the-team-page-links-its-payments-to-pembayaran (docs/technical/balance/team_balance_design_decision.md,
// owner 2026-12-15, #458) — Kewajiban ▸ Pembayaran gains a TEAM filter (the shared TeamSelect over this team's pairs,
// `?team=`, LiabilityPaymentListFilter.counterparty_id), kept across the outer tabs and the status tabs; and the 🔄 *a
// fifth status tab, Menunggu* (docs/technical/frontend/liability_list_decision.md#each-payment-tab-splits-by-status):
// Semua · Menunggu · Diterima · Ditolak · Dibatalkan — Menunggu is a payment still RECORDED (en: *Pending*).
//
// The seed's words → this spec's data (root seeds it through the API in beforeAll; every name ends in the run SUFFIX):
//   Warehouse 1 = W1 (`E2E PayTeam Gudang 1`, PTW…) · Selling 2 = S2 (`E2E PayTeam Toko 2`, PTT…) · Selling 1 = one
//   seller team PER GIVEN (teams of their own): A (given 33, PTSA…) and B (given 35, PTSB…), each with its Owner and its
//   operational account (`Account 1`).
//   - What each seller owes: a courier's charge at W1's door (A Rp 50.000, B Rp 70.000 — a restock accepted, *Restock
//     Accepted* pushed to liability) and W1's fee on the order below; and S2's PRODUCT FEE of Rp 24.000 — the seller
//     ordered ONE unit of S2's lent product, stocked at W1 at Rp 20.000 a unit, + its 20% markup.
//   - Given 33's payments (A): pending to W1 Rp 50.000 · pending to S2 Rp 24.000 (each with its proof).
//   - Given 35's payments (B): accepted to W1 Rp 20.000 (W1 accepted it into its account) · pending to W1 Rp 50.000 ·
//     pending to S2 Rp 24.000.
//
// The WHEN, as the person does it: Kewajiban ▸ Pembayaran (it opens on My Payment — nothing waits for these sellers to
// accept) → the team filter → W1 (and for 35 the *Pending* status tab first). Where each then is read: the list's rows —
// exactly W1's payments (35: W1's still pending), each row naming W1; the LiabilityPaymentList request that answered
// carries the filter (proof the SERVER narrowed, not the screen).

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-payteam-pass-1";
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

// S2's lent product: Rp 20.000 a unit at W1 + 20% markup → one unit ordered owes S2 Rp 24.000.
const UNIT_COST = 20_000;
const MARKUP_BPS = 2_000;
const PRODUCT_FEE = 24_000;
const PENDING_W1 = 50_000;
const ACCEPTED_W1 = 20_000;

const user = (key: string) => `e2eptm${key}${SUFFIX}`;
const rp = (n: number) => `Rp ${new Intl.NumberFormat("id-ID").format(n)}`;
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

interface Seller {
  team: string;
  owner: string;
  // the payments it made, by what they are
  toW1: string;
  toS2: string;
  acceptedW1: string;
}

const ground = {
  w1: "",
  w1Name: `E2E PayTeam Gudang 1 ${SUFFIX}`,
  w1Code: `PTW${SUFFIX}`,
  s2: "",
  s2Name: `E2E PayTeam Toko 2 ${SUFFIX}`,
  s2Code: `PTT${SUFFIX}`,
  a: {} as Seller,
  b: {} as Seller,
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

// The team's balance with ONE counterparty, by the server — positive: they owe the team; negative: the team owes.
async function balanceWith(page: Page, teamId: string, counterpartyId: string) {
  const res = await ok(page, "liability.v1.LiabilityService/LiabilityPositionList", {
    teamId,
    filter: { counterpartyId, unsettledOnly: false },
    page: { page: 1, limit: 50 },
  });
  let balance = 0;
  for (const item of (res.items ?? []) as { position?: { mapData?: Record<string, Record<string, any>> } }[]) {
    const p = item.position?.mapData?.[counterpartyId];
    if (p) balance = Number(p.balance ?? 0);
  }

  return balance + 0;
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

// The owner of `seller`, signed in through the form, working in its team.
async function signInAsOwnerOf(page: Page, seller: Seller) {
  await signIn(page, seller.owner, PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), seller.team);
}

// Kewajiban ▸ Pembayaran from the side menu: the Kewajiban group, its Pembayaran item (#448). Nothing waits for the
// seller to accept, so it opens on My Payment, every status, every team — its rows drawn.
async function openPaymentsByMenu(page: Page) {
  await page.goto("/");
  const group = page.getByTestId("nav-group-toggle-nav.liability");
  const item = page.getByTestId("nav-group-nav.liability").locator('a[href="/liability/payments"]');
  await expect(item).toHaveCount(1);
  if (!(await item.isVisible())) await group.click();
  await item.click();
  await expect(page).toHaveURL(/\/liability\/payments(\?|$)/);
  await expect(page.getByTestId("liability-payments-page")).toBeVisible();
  await expect(page.getByTestId("liability-payments-tab-mine")).toHaveAttribute("aria-selected", "true");
}

// A LiabilityPaymentList answer whose request asks for `counterpartyId` (and `status`, when given) — the server's own
// narrowing, waited for before the rows are counted.
function listAnswered(page: Page, counterpartyId: string, status?: string) {
  return page.waitForResponse(
    (r) =>
      r.url().endsWith("/warehouse.liability.v1.LiabilityPaymentService/LiabilityPaymentList") &&
      (r.request().postData() ?? "").includes(`"counterpartyId":"${counterpartyId}"`) &&
      (status === undefined || (r.request().postData() ?? "").includes(`"status":"${status}"`)),
  );
}

// THE WHEN's team pick — the filter's TeamSelect opens on a click (it reads this team's pairs only then), W1 picked by
// its code; the address carries it.
async function filterByTeam(page: Page, code: string, teamId: string) {
  const field = page.getByTestId("liability-payments-filter-team");
  await field.locator("input").click();
  await pickTeam(page, field, code);
  await expect(page).toHaveURL(new RegExp(`[?&]team=${teamId}(&|$)`));
  await expect(field.getByTestId("team-select-selected")).toContainText(ground.w1Name);
}

// The ids of the rows the list draws, in order.
async function rowIds(list: Locator) {
  return paymentRows(list).evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")!.replace("liability-payments-row-", "")));
}

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async ({ browser, request }) => {
  test.setTimeout(480_000);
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
          name: `E2E PayTeam ${tag} BCA ${SUFFIX}`,
          holderName: "PT E2E",
          accountNumber: `E2E-PTM-${tag}-${SUFFIX}`,
          openingBalance: 1_000_000,
          openingOn: today(),
        })
      ).account.id,
    );
  const category = String((await ok(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E PayTeam ${SUFFIX}` })).category.id);
  const productOf = async (teamId: string, codePart: string, markupBps?: number) => {
    const product = (
      await ok(page, "product.v1.ProductService/ProductCreate", {
        teamId,
        productCodePart: codePart,
        name: `E2E ${codePart}`,
        categoryId: category,
        ...(markupBps ? { crossMarkupBps: markupBps } : {}),
      })
    ).product;

    return { id: String(product.id), code: String(product.productCode) };
  };
  // A restock counted in at W1, a courier's `cod` paid at its door; *Restock Accepted* pushed to liability for it.
  const restock = async (teamId: string, fromAccount: string, product: { id: string; code: string }, count: number, total: number, cod: number) => {
    const created = await ok(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId,
      warehouseId: ground.w1,
      financeAccountId: fromAccount,
      items: [{ productId: product.id, productCode: product.code, name: `E2E ${product.code}`, count, total }],
    });
    const accepted = await ok(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
      teamId: ground.w1,
      requestId: created.request.id,
      warehouseAdditionalCost: cod,
      warehouseAdditionalCostNote: "courier asked at the door",
      lines: (created.request.items as { id: string; count: string }[]).map((item) => ({
        itemId: item.id,
        receivedCount: item.count,
        placements: [{ placementId: rack, quantity: item.count }],
      })),
    });
    if (cod > 0) {
      const res = await request.post(`${API_URL}/event/liability-restock-accepted/push`, { data: pushRestockAccepted(accepted.request) });
      expect(res.status()).toBe(200);
    }
  };
  // A payment recorded and left pending — from the payer's account, its proof shared with the creditor.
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

  // ── W1, its fee and its account; S2's lent product stocked at W1 at Rp 20.000 a unit (no courier at the door).
  ground.w1 = await team(ground.w1Name, ground.w1Code, "TEAM_TYPE_WAREHOUSE");
  const rack = String((await ok(page, "inventory.v1.RackService/RackCreate", { teamId: ground.w1, code: `ptw-${SUFFIX}` })).rack.id);
  await ok(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: ground.w1, feePercent: 10, minFee: 0 });
  const w1Account = await account(ground.w1, "W1");
  ground.s2 = await team(ground.s2Name, ground.s2Code, "TEAM_TYPE_SELLING");
  const s2Account = await account(ground.s2, "S2");
  const lent = await productOf(ground.s2, `PTL${SUFFIX}`, MARKUP_BPS);
  await restock(ground.s2, s2Account, lent, 10, 10 * UNIT_COST, 0);

  // ── one seller per given: its owner, its account; one unit of S2's product ordered at W1 (S2's product fee), and a
  // courier's charge at W1's door — then its payments.
  const seller = async (tag: string, cod: number): Promise<Seller & { account: string }> => {
    const name = `E2E PayTeam Seller ${tag} ${SUFFIX}`;
    const id = await team(name, `PTS${tag}${SUFFIX}`, "TEAM_TYPE_SELLING");
    await ok(page, "user.v1.UserService/CreateUser", {
      teamId: id,
      username: user(`o${tag.toLowerCase()}`),
      password: PASSWORD,
      name: `PayTeam owner ${tag}`,
      role: "ROLE_SELLING_OWNER",
    });
    const acc = await account(id, `S${tag}`);
    const own = await productOf(id, `PTO${tag}${SUFFIX}`);
    // A team with no return warehouse cannot order, and a borrowed line needs its return mapping.
    await ok(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", { teamId: id, warehouseId: ground.w1 });
    await ok(page, "selling.v1.TeamReturnConfigurationService/ProductReturnMapCreate", {
      teamId: id,
      sharedProductId: lent.id,
      ownProductId: own.id,
    });
    const shop = String(
      (
        await ok(page, "selling.v1.ShopService/ShopCreate", {
          teamId: id,
          name: `E2E PayTeam Shop ${tag} ${SUFFIX}`,
          shopCode: `PTH${tag}${SUFFIX}`,
          marketplace: "MARKETPLACE_SHOPEE",
        })
      ).shop.id,
    );
    await ok(page, "selling.v1.OrderService/OrderCreate", {
      idempotencyKey: `e2e-ptm-${SUFFIX}-${tag}`,
      shipmentChannelId: "1",
      teamId: id,
      shopId: shop,
      warehouseId: ground.w1,
      customerName: `E2E PayTeam Buyer ${tag}`,
      platformTotal: 150_000,
      platformCreatedAtUnix: Math.floor(Date.now() / 1000),
      orderExternalRefId: `PTM${SUFFIX}${tag}`,
      items: [{ productId: lent.id, productCode: lent.code, name: `E2E ${lent.code}`, quantity: 1 }],
    });
    // The product fee lands through the ledger's listener: the seller owes S2 Rp 24.000.
    await expect.poll(() => balanceWith(page, id, ground.s2), { timeout: 60_000 }).toBe(-PRODUCT_FEE);
    // The courier's charge at W1's door — on top of W1's fee on the order.
    await restock(id, acc, own, 2, 20_000, cod);
    await expect.poll(() => balanceWith(page, id, ground.w1), { timeout: 30_000 }).toBeLessThanOrEqual(-cod);

    return { team: id, owner: user(`o${tag.toLowerCase()}`), account: acc, toW1: "", toS2: "", acceptedW1: "" };
  };

  // Given 33 — A: pending to W1 Rp 50.000 · pending to S2 Rp 24.000.
  const a = await seller("A", PENDING_W1);
  a.toW1 = await pending(a.team, ground.w1, a.account, PENDING_W1, "transfer BCA to the warehouse");
  a.toS2 = await pending(a.team, ground.s2, a.account, PRODUCT_FEE, "transfer BCA, the borrowed widget");
  ground.a = a;

  // Given 35 — B: accepted to W1 Rp 20.000 · pending to W1 Rp 50.000 · pending to S2 Rp 24.000.
  const b = await seller("B", PENDING_W1 + ACCEPTED_W1);
  b.acceptedW1 = await pending(b.team, ground.w1, b.account, ACCEPTED_W1, "transfer BCA, the first part");
  const confirmed = await ok(page, "liability.v1.LiabilityPaymentService/LiabilityPaymentConfirm", {
    teamId: ground.w1,
    paymentId: b.acceptedW1,
    toAccountId: w1Account,
  });
  expect(confirmed.payment.status).toBe("LIABILITY_PAYMENT_STATUS_CONFIRMED");
  b.toW1 = await pending(b.team, ground.w1, b.account, PENDING_W1, "transfer BCA, the rest");
  b.toS2 = await pending(b.team, ground.s2, b.account, PRODUCT_FEE, "transfer BCA, the borrowed widget");
  ground.b = b;

  await page.close();
});

test.describe(
  "selling:owner wants to see the payments with one team (pending payment to Warehouse 1 Rp 50.000 · pending payment to Selling 2 product fee Rp 24.000)",
  () => {
    test("selling:owner list payments filtered by team Warehouse 1 (pending payment to Warehouse 1 Rp 50.000 · pending payment to Selling 2 product fee Rp 24.000)", async ({
      page,
    }) => {
      const s = ground.a;
      await signInAsOwnerOf(page, s);
      await openPaymentsByMenu(page);
      const mine = page.getByTestId("liability-payments-mine");

      // THE GIVEN, as the list shows it with no team picked: both pending payments, W1's and S2's.
      await expect(paymentRows(mine)).toHaveCount(2);
      await expect.soft(mine.getByTestId(`liability-payments-team-${s.toW1}`)).toHaveText(ground.w1Name);
      await expect.soft(mine.getByTestId(`liability-payments-team-${s.toS2}`)).toHaveText(ground.s2Name);

      await test.step("regression: the team filter offers exactly the teams this team deals with — W1 and S2 (#458)", async () => {
        const field = page.getByTestId("liability-payments-filter-team");
        await expect.soft(field.getByTestId("team-select-selected")).toHaveCount(0);
        await field.locator("input").click();
        const options = page.locator('[data-testid^="team-select-option-"]');
        await expect(options.first()).toBeAttached();
        expect
          .soft((await options.evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")))).sort())
          .toEqual([`team-select-option-${ground.s2Code}`, `team-select-option-${ground.w1Code}`].sort());
        await page.keyboard.press("Escape");
      });

      // WHEN — the team filter → W1.
      const answered = listAnswered(page, ground.w1);
      await filterByTeam(page, ground.w1Code, ground.w1);
      expect((await answered).status()).toBe(200);

      await test.step("then: only that team's payments listed", async () => {
        await expect(paymentRows(mine)).toHaveCount(1);
        expect.soft(await rowIds(mine)).toEqual([s.toW1]);
        await expect.soft(mine.getByTestId(`liability-payments-team-${s.toW1}`)).toHaveText(ground.w1Name);
        await expect.soft(mine.getByTestId(`liability-payments-row-${s.toW1}`)).toContainText(rp(PENDING_W1));
        await expect.soft(mine.getByTestId(`liability-payments-row-${s.toS2}`)).toHaveCount(0);
      });

      await test.step("regression: the filter stays on a reload, and clearing it lists both again (#458)", async () => {
        await page.reload();
        await expect(page.getByTestId("liability-payments-filter-team").getByTestId("team-select-selected")).toContainText(ground.w1Name);
        await expect(paymentRows(mine)).toHaveCount(1);
        // W1 has paid this team nothing: its Other Team Payment, still on W1, is empty.
        await page.getByTestId("liability-payments-tab-other").click();
        await expect(page).toHaveURL(new RegExp(`[?&]team=${ground.w1}(&|$)`));
        await expect.soft(page.getByTestId("liability-payments-other").getByTestId("liability-payments-empty")).toBeVisible();
        await page.getByTestId("liability-payments-tab-mine").click();
        await page.getByTestId("liability-payments-filter-team").locator('[data-part="clear-trigger"]').click();
        await expect(page).not.toHaveURL(/[?&]team=/);
        await expect(paymentRows(mine)).toHaveCount(2);
      });
    });
  },
);

test.describe(
  "selling:owner wants to see the payments with one team (pending payment to Warehouse 1 Rp 50.000 · accepted payment to Warehouse 1 Rp 20.000 · pending payment to Selling 2 product fee Rp 24.000)",
  () => {
    test("selling:owner list payments filtered by status Menunggu and team Warehouse 1 (pending payment to Warehouse 1 Rp 50.000 · accepted payment to Warehouse 1 Rp 20.000 · pending payment to Selling 2 product fee Rp 24.000)", async ({
      page,
    }) => {
      const s = ground.b;
      await signInAsOwnerOf(page, s);
      await openPaymentsByMenu(page);
      const mine = page.getByTestId("liability-payments-mine");
      const statusTabs = page.getByTestId("liability-payments-mine-status-tabs");

      // THE GIVEN, as the list shows it on Semua with no team: all three.
      await expect(paymentRows(mine)).toHaveCount(3);
      await expect.soft(mine.getByTestId(`liability-payments-status-${s.acceptedW1}`)).toHaveText("Accepted");

      // WHEN — the status tab Menunggu (en: Pending), then the team filter → W1.
      await expect(statusTabs.getByTestId("liability-payments-status-waiting")).toHaveText("Pending");
      await statusTabs.getByTestId("liability-payments-status-waiting").click();
      await expect(page).toHaveURL(/[?&]status=waiting(&|$)/);
      const answered = listAnswered(page, ground.w1, "LIABILITY_PAYMENT_STATUS_RECORDED");
      await filterByTeam(page, ground.w1Code, ground.w1);
      expect((await answered).status()).toBe(200);

      await test.step("then: only that team's waiting payments listed", async () => {
        await expect(statusTabs.getByTestId("liability-payments-status-waiting")).toHaveAttribute("aria-selected", "true");
        await expect(paymentRows(mine)).toHaveCount(1);
        expect.soft(await rowIds(mine)).toEqual([s.toW1]);
        await expect.soft(mine.getByTestId(`liability-payments-status-${s.toW1}`)).toHaveText("Pending");
        await expect.soft(mine.getByTestId(`liability-payments-team-${s.toW1}`)).toHaveText(ground.w1Name);
        // Neither W1's accepted payment nor S2's pending one.
        await expect.soft(mine.getByTestId(`liability-payments-row-${s.acceptedW1}`)).toHaveCount(0);
        await expect.soft(mine.getByTestId(`liability-payments-row-${s.toS2}`)).toHaveCount(0);
      });

      await test.step("regression: the team stays across the status tabs — Accepted lists W1's accepted one, Semua both of W1's (#458)", async () => {
        await statusTabs.getByTestId("liability-payments-status-accepted").click();
        await expect(page).toHaveURL(/[?&]status=accepted(&|$)/);
        await expect(page).toHaveURL(new RegExp(`[?&]team=${ground.w1}(&|$)`));
        await expect(paymentRows(mine)).toHaveCount(1);
        expect.soft(await rowIds(mine)).toEqual([s.acceptedW1]);
        await statusTabs.getByTestId("liability-payments-status-all").click();
        await expect(page).not.toHaveURL(/[?&]status=/);
        await expect(paymentRows(mine)).toHaveCount(2);
        expect.soft((await rowIds(mine)).sort()).toEqual([s.toW1, s.acceptedW1].sort());
      });
    });
  },
);
