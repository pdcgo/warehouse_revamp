import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";

// ── selling:owner opens what is owed — the checks behind docs/acceptances/balance/position.md, table *list* ─────────
//
// Given 1 (`e2e` · selling:owner · when *open menu Accounts ▸ Liability*), ONE sample role (guide.md
// e2e-tests-one-role): one test.describe, its case in parentheses, one test.step("then: …") per then. The WHEN is the
// side menu: `/`, the Kewajiban group, its Piutang & Hutang item → `/liability` (#448 moved the list out of Akun
// Keuangan into a group of its own; the acceptance row still words it *Accounts ▸ Liability*) — the summary cards over
// every counterparty, one
// row per counterparty: Payable, then Receivable). Two `regression:` tests follow, as the same owner.
//
// Business: balance-manages-reports-and-takes-payments (docs/business/balance/context_decision.md) — the list totals
// every counterparty (the cards are the server's), direction is two columns, never a sign.
//
// The seed's words → this spec's data (root seeds it through the API in beforeAll; each name ends in the run SUFFIX):
//   Selling 1 = S (`E2E LiabOpen Seller`, its owner signs in) · Warehouse 1 = A (`E2E LiabOpen Gudang A`) ·
//   Selling 2 = B (`E2E LiabOpen Toko Melati B`).
//   - S owes A Rp 300.000: S's lent product (25% markup) restocked at A — 10 units for Rp 500.000, the courier's
//     Rp 300.000 paid at A's door (landed Rp 80.000 a unit), *Restock Accepted* pushed to liability;
//   - B owes S Rp 100.000: B ordered ONE unit of S's lent product at A (the goods with markup);
//   - for the regressions only: B's payment of Rp 40.000 to S, recorded and pending (it moves nothing — the Awaiting
//     tile's 1), and a SQUARE pair — S owed warehouse E (`E2E LiabOpen Gudang E`) a courier's Rp 50.000, paid it in
//     full, E accepted (kept as ground: the list's default hides it, pinned by the stories since #196).
//
// Where each then is read: `total payable` / `total receivable` — the cards `liability-total-payable` / `-receivable`;
// `Warehouse 1 under payable, Selling 2 under receivable` — A's row: its name, the amount under Payable, a dash under
// Receivable; B's the other way round (the header's columns are Payable, then Receivable).
//
// Removed — the cheaper test proves each (Go: backend/services/liability_service/liability_v1/
// position_acceptance_test.go › TestPositionAcceptance_*; stories: frontend/src/…): given 1's selling:admin,
// warehouse:owner and warehouse:admin tests (the reads per role: _0_WhoMayReadWhatIsOwed; the warehouse's list: 2
// unittest _2_AWarehousesPayableAndReceivable) · oldest unsettled 30 days = 3 frontend (pages/liability-list/stories/
// Summary.stories.tsx › "3 · The oldest debt reads 30 days, in red") + 4 unittest (_4_TheOldestTileNamesItsTeam) ·
// 1 payment awaiting = 5 unittest (_5_AwaitingYourConfirmationOne) · warehouse asked us to pay = 6 frontend
// (Rows.stories.tsx › "6 · The creditor's ask is on its row") + 7 unittest (_7_TheWarehousesRowCarriesTheAsk) · a limit
// of Rp 0 = 8 frontend (Rows.stories.tsx › "8 · A zero limit marks the row frozen") · selling:cs / warehouse:staff
// cannot see = 9 frontend (layouts/desktop/Sidebar.stories.tsx › AWarehouseStaffSeesNoLiability +
// AMemberSeesTheAccountsAlone; server _0_WhoMayReadWhatIsOwed) · the filters search / team type / awaiting / unsettled
// only off = 10–13 unittest (_10_ASearchListsOnlyThatTeam, _11_TheTeamTypeListsOnlyWarehouses,
// _12_AwaitingOnlyListsThatTeam, _13_ASquareTeamIsListedAsSquare — filters have no e2e) and the step "team type selling
// lists the selling teams" (liability_v1/position_list_test.go › TestPositionList_TheKindFilterNarrowsBeforeThePage).

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-liabopen-pass-1";
const OWE_A = 300_000;
const B_OWES = 100_000;
// S's lent product: Rp 80.000 a unit + 25% markup → one unit ordered owes S Rp 100.000.
const UNIT_COST = 80_000;
const MARKUP_BPS = 2_500;
// B's pending payment — recorded, never accepted.
const PENDING = 40_000;
// The square pair: a courier's charge, paid in full and accepted.
const SQUARE = 50_000;
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

// The one sample role (guide.md e2e-tests-one-role): S's owner.
const OWNER = "so";

const user = (key: string) => `e2elq${key}${SUFFIX}`;
const rp = (n: number) => `Rp ${new Intl.NumberFormat("id-ID").format(n)}`;
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

interface Order {
  team: string;
  shop: string;
  warehouse: string;
  productId: string;
  productCode: string;
}

interface Ground {
  // the owner's team, S (Selling 1)
  team: string;
  name: string;
  // the warehouse it owes, A (Warehouse 1), and the selling team that owes it, B (Selling 2)
  a: string;
  aName: string;
  b: string;
  bName: string;
  // the square pair — paid in full and accepted
  sq: string;
  sqName: string;
}

const ground: Ground = { team: "", name: "", a: "", aName: "", b: "", bName: "", sq: "", sqName: "" };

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

// Every position of the answer, keyed by the counterparty.
function positionsOf(res: Record<string, any>): Record<string, Record<string, any>> {
  const out: Record<string, Record<string, any>> = {};
  for (const item of (res.items ?? []) as { position?: { mapData?: Record<string, Record<string, any>> } }[]) {
    Object.assign(out, item.position?.mapData ?? {});
  }

  return out;
}

// The team's balance with ONE counterparty, by the server — positive: they owe the team; negative: the team owes.
async function balanceWith(page: Page, teamId: string, counterpartyId: string) {
  const res = await ok(page, "liability.v1.LiabilityService/LiabilityPositionList", {
    teamId,
    filter: { counterpartyId },
    page: { page: 1, limit: 50 },
  });

  return Number(positionsOf(res)[counterpartyId]?.balance ?? 0) + 0;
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

// One unit of the order ground's product — `tag` makes its Order ID and its key its own.
const orderBody = (o: Order, tag: string) => ({
  idempotencyKey: `e2e-lq-${SUFFIX}-${tag}`,
  shipmentChannelId: "1",
  teamId: o.team,
  shopId: o.shop,
  warehouseId: o.warehouse,
  customerName: `E2E LiabOpen Buyer ${tag}`,
  platformTotal: 150_000,
  platformCreatedAtUnix: Math.floor(Date.now() / 1000),
  orderExternalRefId: `LQ${SUFFIX}${tag.toUpperCase()}`,
  items: [{ productId: o.productId, productCode: o.productCode, name: `E2E ${o.productCode}`, quantity: 1 }],
});

// The owner, signed in through the form, working in S.
async function signInAsOwner(page: Page) {
  await signIn(page, user(OWNER), PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ground.team);
}

// The list, loaded: its table is drawn (the positions answered) and both rows carry their team's name.
async function openList(page: Page, g: Ground) {
  await page.goto("/liability");
  await expect(page.getByTestId("liability-list-page")).toBeVisible();
  await expect(page.getByTestId("liability-table")).toBeVisible();
  await expect(page.getByTestId(`liability-row-${g.a}`)).toContainText(g.aName);
  await expect(page.getByTestId(`liability-row-${g.b}`)).toContainText(g.bName);
}

// The WHEN as position.md test 1 words it — open menu Accounts ▸ Liability. Since #448
// (docs/technical/frontend/liability_list_decision.md#liability-is-its-own-menu-of-three) that list is Kewajiban ▸
// Piutang & Hutang: the sidebar's own Kewajiban group (nav.liability), then its `/liability` item (the group's children
// stay mounted while it is shut, hidden — open it first); loaded as openList. The group's three children, in order,
// are read on the way: Pembayaran, Piutang & Hutang, Batas & Ketentuan — and the list is no longer a line of Akun
// Keuangan.
async function openListByMenu(page: Page, g: Ground) {
  await page.goto("/");
  const group = page.getByTestId("nav-group-toggle-nav.liability");
  const children = page.getByTestId("nav-group-nav.liability").locator("a[href]");
  await expect(children).toHaveCount(3);
  expect(await children.evaluateAll((as) => as.map((a) => a.getAttribute("href")))).toEqual([
    "/liability/payments",
    "/liability",
    "/liability/limits",
  ]);
  await expect(page.getByTestId("nav-group-nav.financialAccounts").locator('a[href="/liability"]')).toHaveCount(0);
  const item = page.getByTestId("nav-group-nav.liability").locator('a[href="/liability"]');
  await expect(item).toHaveCount(1);
  if (!(await item.isVisible())) await group.click();
  await item.click();
  await expect(page).toHaveURL(/\/liability/);
  await expect(page.getByTestId("liability-list-page")).toBeVisible();
  await expect(page.getByTestId("liability-table")).toBeVisible();
  await expect(page.getByTestId(`liability-row-${g.a}`)).toContainText(g.aName);
  await expect(page.getByTestId(`liability-row-${g.b}`)).toContainText(g.bName);
}

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async ({ browser, request }) => {
  test.setTimeout(480_000);
  const page = await browser.newPage();
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = async (name: string, teamCode: string, type: string) =>
    String((await ok(page, "team.v1.TeamService/TeamCreate", { name, teamCode, type, ownerUserId: ROOT_USER_ID })).team.id);
  const member = async (teamId: string, key: string, role: string) => {
    await ok(page, "user.v1.UserService/CreateUser", {
      teamId,
      username: user(key),
      password: PASSWORD,
      name: `LiabOpen ${key}`,
      role,
    });
  };
  const account = async (teamId: string, tag: string) => {
    const id = String(
      (
        await ok(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: `E2E LiabOpen ${tag} BCA ${SUFFIX}`,
          holderName: "PT E2E",
          accountNumber: `E2E-LQO-${tag}-${SUFFIX}`,
          openingBalance: 1_000_000,
          openingOn: today(),
        })
      ).account.id,
    );

    return id;
  };
  const rackOf = async (teamId: string, code: string) =>
    String((await ok(page, "inventory.v1.RackService/RackCreate", { teamId, code })).rack.id);
  const category = String((await ok(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E LiabOpen ${SUFFIX}` })).category.id);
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
  const shopOf = async (teamId: string, name: string, shopCode: string) =>
    String((await ok(page, "selling.v1.ShopService/ShopCreate", { teamId, name, shopCode, marketplace: "MARKETPLACE_SHOPEE" })).shop.id);
  // A restock counted in at the warehouse's door, the courier's `cod` paid there, *Restock Accepted* pushed to liability.
  const restock = async (
    teamId: string,
    fromAccount: string,
    warehouseId: string,
    rack: string,
    product: { id: string; code: string },
    count: number,
    total: number,
    cod: number,
    supplierId?: string,
  ) => {
    const created = await ok(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId,
      warehouseId,
      financeAccountId: fromAccount,
      items: [
        {
          productId: product.id,
          productCode: product.code,
          name: `E2E ${product.code}`,
          count,
          total,
          ...(supplierId ? { supplierId } : {}),
        },
      ],
    });
    const accepted = await ok(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
      teamId: warehouseId,
      requestId: created.request.id,
      warehouseAdditionalCost: cod,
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
  // The debtor pays the whole debt and the creditor accepts it — the pair is square again (its row stays, at Rp 0).
  const square = async (debtor: string, creditor: string, fromAccountId: string, toAccountId: string, note: string) => {
    const paid = await pending(debtor, creditor, fromAccountId, SQUARE, note);
    await ok(page, "liability.v1.LiabilityPaymentService/LiabilityPaymentConfirm", { teamId: creditor, paymentId: paid, toAccountId });
    await expect
      .poll(async () => {
        const res = await ok(page, "liability.v1.LiabilityService/LiabilityPositionList", {
          teamId: creditor,
          filter: { counterpartyId: debtor },
          page: { page: 1, limit: 50 },
        });
        const p = positionsOf(res)[debtor];

        return p ? Number(p.balance ?? 0) + 0 : "no pair";
      }, { timeout: 20_000 })
      .toBe(0);
  };

  // ── S owes warehouse A; selling team B owes S for one unit of S's lent product.
  const S = ground;
  S.name = `E2E LiabOpen Seller ${SUFFIX}`;
  S.team = await team(S.name, `LQS${SUFFIX}`, "TEAM_TYPE_SELLING");
  await member(S.team, OWNER, "ROLE_SELLING_OWNER");
  const sAccount = await account(S.team, "S");
  S.aName = `E2E LiabOpen Gudang A ${SUFFIX}`;
  S.a = await team(S.aName, `LQA${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
  const aRack = await rackOf(S.a, `lqa-${SUFFIX}`);
  await ok(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: S.a, feePercent: 10, minFee: 0 });

  const lent = await productOf(S.team, `LQP${SUFFIX}`, MARKUP_BPS);
  const supplier = String(
    (await ok(page, "supplier.v1.SupplierService/SupplierCreate", { teamId: S.team, name: `E2E LiabOpen Supplier ${SUFFIX}` }))
      .supplier.id,
  );
  // The courier's charge at the door is part of the goods' landed cost: Rp 500.000 + Rp 300.000 over 10 units is the
  // Rp 80.000 a unit the lent product is valued at.
  await restock(S.team, sAccount, S.a, aRack, lent, 10, 10 * UNIT_COST - OWE_A, OWE_A, supplier);
  await expect.poll(() => balanceWith(page, S.team, S.a), { timeout: 20_000 }).toBe(-OWE_A);

  S.bName = `E2E LiabOpen Toko Melati B ${SUFFIX}`;
  S.b = await team(S.bName, `LQB${SUFFIX}`, "TEAM_TYPE_SELLING");
  const bAccount = await account(S.b, "B");
  // A team with no return warehouse cannot order, and a borrowed line needs its return mapping.
  await ok(page, "selling.v1.TeamReturnConfigurationService/TeamReturnConfigurationSet", { teamId: S.b, warehouseId: S.a });
  const bOwn = await productOf(S.b, `LQM${SUFFIX}`);
  await ok(page, "selling.v1.TeamReturnConfigurationService/ProductReturnMapCreate", {
    teamId: S.b,
    sharedProductId: lent.id,
    ownProductId: bOwn.id,
  });
  const order: Order = {
    team: S.b,
    shop: await shopOf(S.b, `E2E LiabOpen Shop B ${SUFFIX}`, `LQT1${SUFFIX}`),
    warehouse: S.a,
    productId: lent.id,
    productCode: lent.code,
  };
  await ok(page, "selling.v1.OrderService/OrderCreate", orderBody(order, "b1"));
  // The product fee lands through the ledger's listener.
  await expect.poll(() => balanceWith(page, S.team, S.b), { timeout: 60_000 }).toBe(B_OWES);

  await pending(S.b, S.team, bAccount, PENDING, "part of the borrowed widget");

  // S's square pair: S owed warehouse E the courier at E's door, paid it in full, and E accepted it.
  S.sqName = `E2E LiabOpen Gudang E ${SUFFIX}`;
  S.sq = await team(S.sqName, `LQE${SUFFIX}`, "TEAM_TYPE_WAREHOUSE");
  const eRack = await rackOf(S.sq, `lqe-${SUFFIX}`);
  await ok(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: S.sq, feePercent: 10, minFee: 0 });
  const eAccount = await account(S.sq, "E");
  await restock(S.team, sAccount, S.sq, eRack, await productOf(S.team, `LQQ${SUFFIX}`), 2, 20_000, SQUARE);
  await expect.poll(() => balanceWith(page, S.team, S.sq), { timeout: 20_000 }).toBe(-SQUARE);
  await square(S.team, S.sq, sAccount, eAccount, "the courier at E, in full");

  await page.close();
});

test.describe("selling:owner wants to see what is owed (owes Warehouse 1 Rp 300.000 · Selling 2 owes us Rp 100.000)", () => {
  test("selling:owner open menu Accounts ▸ Liability (owes Warehouse 1 Rp 300.000 · Selling 2 owes us Rp 100.000)", async ({
    page,
  }) => {
    const g = ground;
    await signInAsOwner(page);
    await openListByMenu(page, g);

    await test.step("then: total payable Rp 300.000", async () => {
      await expect.soft(page.getByTestId("liability-total-payable-card")).toContainText("Total payable");
      await expect.soft(page.getByTestId("liability-total-payable")).toHaveText(rp(OWE_A));
    });

    await test.step("then: total receivable Rp 100.000", async () => {
      await expect.soft(page.getByTestId("liability-total-receivable-card")).toContainText("Total receivable");
      await expect.soft(page.getByTestId("liability-total-receivable")).toHaveText(rp(B_OWES));
    });

    await test.step("then: Warehouse 1 under payable, Selling 2 under receivable", async () => {
      const head = page.getByTestId("liability-table").locator("th");
      await expect.soft(head.nth(1)).toHaveText("Payable");
      await expect.soft(head.nth(2)).toHaveText("Receivable");

      const a = page.getByTestId(`liability-row-${g.a}`).locator("td");
      await expect.soft(a.nth(0)).toContainText(g.aName);
      await expect.soft(a.nth(1)).toHaveText(rp(OWE_A));
      await expect.soft(a.nth(2)).toHaveText("—");

      const b = page.getByTestId(`liability-row-${g.b}`).locator("td");
      await expect.soft(b.nth(0)).toContainText(g.bName);
      await expect.soft(b.nth(1)).toHaveText("—");
      await expect.soft(b.nth(2)).toHaveText(rp(B_OWES));
    });
  });
});

// Not an acceptance then: Go pins the row's awaiting count (TestPositionAcceptance_5_AwaitingYourConfirmationOne) and the
// stories now draw the row's "1 to accept" badge (#196: Rows.stories.tsx, desktop and phone) — what no story draws is the
// Awaiting tile's count over the real payments, so that stays checked here. B's payment of Rp 40.000 awaits S's
// confirmation; A has none.
test("regression: the Awaiting tile counts the one payment to accept", async ({ page }) => {
  await signInAsOwner(page);
  await openList(page, ground);

  await expect.soft(page.getByTestId("liability-awaiting-card")).toContainText("Awaiting your confirmation");
  await expect.soft(page.getByTestId("liability-awaiting-total")).toHaveText("1");
});

// The list's default — Unsettled only on, hiding the square pair — is pinned by the stories since #196 (Rows.stories.tsx:
// the desktop box ticked, every request asking unsettled only, the phone sheet's box ticked), so its browser test went.
