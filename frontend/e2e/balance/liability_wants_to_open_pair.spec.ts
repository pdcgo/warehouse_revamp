import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";

// ── selling:owner opens a liability pair — the checks behind docs/acceptances/balance/position.md, table *pair* ─────
//
// Given 14 (`e2e` · selling:owner · when *open liability pair*), ONE sample role (guide.md e2e-tests-one-role): one
// test.describe, its case in parentheses, one test.step("then: …") per then. The WHEN: the pair page
// `/liability/:counterpartyId` — the Net position card with its two gross sides, over the All tab (the pair's ledger).
//
// Business: the-grain-is-the-team-pair, balance-manages-reports-and-takes-payments (docs/business/balance/
// context_decision.md) — one signed balance per pair, direction in WORDS ("You owe them" / "They owe you"), never a sign.
//
// The seed's words → this spec's data (root seeds it through the API in beforeAll; each name ends in the run SUFFIX):
//   Selling 1 = PS (`E2E LiabPair Seller`, its owner signs in) · Warehouse 1 = PA (`E2E LiabPair Gudang A`) — PS owes PA
//   Rp 300.000: the courier's charge at PA's door for PS's restock, *Restock Accepted* pushed to liability.
//
// Where each then is read: `net position Rp 300.000, "you owe them"` — `liability-detail-balance` "Rp 300.000" and its
// line `liability-detail-direction` "You owe them"; `payable Rp 300.000` — the Payable card's figure
// (`liability-detail-payable-card-value`), the Receivable card Rp 0 beside it.
//
// Removed — the cheaper test proves each (Go: backend/services/liability_service/liability_v1/
// position_acceptance_test.go › TestPositionAcceptance_*; stories: frontend/src/…): given 14's selling:admin,
// warehouse:owner and warehouse:admin tests (the reads per role: _0_WhoMayReadWhatIsOwed; the warehouse's pair: 15
// unittest _15_TheWarehousesPairOwesThem) · order fee · payment accepted = 16 unittest
// (_16_EachEntrySaysWhatWhoAndHowMuch) · order fee reversed after a cancel = 17 frontend (pages/liability-detail/stories/
// Ledger.stories.tsx › "17 · A reversed order fee is labelled"; the pair back at 0: liability_v1/order_fees_test.go ›
// TestReverseOrder_UndoesEveryFeeTheOrderCharged; the word Square: pages/liability-detail/
// LiabilityDetailPage.stories.tsx › ASquarePairOffersNoPayment) · receivable tab = 18 unittest
// (_18_TheReceivableTabListsOnlyWhatTheyOweUs; the Payable cut: liability_v1/log_list_test.go ›
// TestEntryList_AFilteredPageCarriesTheTrueRunningBalance) · 1–7 Nov = 19 unittest
// (_19_AWeeksEntriesUnderTheWholePairsNet).

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-liabpair-pass-1";
const OWE = 300_000;

// The one sample role (guide.md e2e-tests-one-role): PS's owner.
const OWNER = "so";

const user = (key: string) => `e2elp${key}${SUFFIX}`;
const personName = (key: string) => `LiabPair ${key} ${SUFFIX}`;
const rp = (n: number) => `Rp ${new Intl.NumberFormat("id-ID").format(n)}`;
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

interface Ground {
  // the owner's team, PS (Selling 1)
  team: string;
  name: string;
  // the warehouse it owes Rp 300.000, PA (Warehouse 1)
  owe: string;
  oweName: string;
}

const ground: Ground = { team: "", name: "", owe: "", oweName: "" };

// An RPC — the status and the JSON body, never thrown. Under the page's signed-in person, or under `token` when given
// (a named person acting with their own sign-in).
async function call(page: Page, method: string, body: unknown, token?: string) {
  return page.evaluate(
    async ([m, b, apiUrl, own]) => {
      const t =
        (own as string) ||
        window.sessionStorage.getItem("warehouse_revamp.token") ||
        window.localStorage.getItem("warehouse_revamp.token");

      const res = await fetch(`${apiUrl}/warehouse.${m as string}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) },
        body: JSON.stringify(b),
      });

      return { status: res.status, body: (await res.json().catch(() => ({}))) as Record<string, any> };
    },
    [method, body, API_URL, token ?? ""] as const,
  );
}

// A call that must succeed — its JSON body.
async function ok<T = any>(page: Page, method: string, body: unknown, token?: string): Promise<T> {
  const res = await call(page, method, body, token);
  expect(res.status, `${method}: ${JSON.stringify(res.body)}`).toBe(200);

  return res.body as T;
}

// The team's balance with ONE counterparty, by the server — positive: they owe the team; negative: the team owes.
async function balanceWith(page: Page, teamId: string, counterpartyId: string) {
  const res = await ok(page, "liability.v1.LiabilityService/LiabilityPositionList", {
    teamId,
    filter: { counterpartyId },
    page: { page: 1, limit: 50 },
  });
  const out: Record<string, Record<string, any>> = {};
  for (const item of (res.items ?? []) as { position?: { mapData?: Record<string, Record<string, any>> } }[]) {
    Object.assign(out, item.position?.mapData ?? {});
  }

  return Number(out[counterpartyId]?.balance ?? 0) + 0;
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

// The owner, signed in through the form, working in PS.
async function signInAsOwner(page: Page) {
  await signIn(page, user(OWNER), PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ground.team);
}

// The pair page, loaded on its All tab: the header names the counterparty and the ledger has drawn `entries` rows.
async function openPair(page: Page, counterparty: string, name: string, entries: number) {
  await page.goto(`/liability/${counterparty}`);
  await expect(page.getByTestId("liability-detail-page")).toBeVisible();
  await expect(page.getByTestId("liability-detail-header")).toContainText(name);
  await expect(page.getByTestId("liability-detail-tab-all")).toHaveAttribute("aria-selected", "true");
  await expect(rowsOf(page)).toHaveCount(entries);
}

// The All tab's entries, in the order drawn (newest first).
const rowsOf = (page: Page) => page.getByTestId("liability-detail-all").locator('[data-testid^="liability-detail-entry-"]');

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
      name: personName(key),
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
          name: `E2E LiabPair ${tag} BCA ${SUFFIX}`,
          holderName: "PT E2E",
          accountNumber: `E2E-LQP-${tag}-${SUFFIX}`,
          openingBalance: 1_000_000,
          openingOn: today(),
        })
      ).account.id,
    );
    await ok(page, "financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
      teamId,
      accountId: id,
      operational: true,
    });

    return id;
  };
  // A warehouse with its rack and a fee of 10% of the goods (no floor).
  const warehouse = async (name: string, code: string) => {
    const id = await team(name, code, "TEAM_TYPE_WAREHOUSE");
    const rack = String((await ok(page, "inventory.v1.RackService/RackCreate", { teamId: id, code: code.toLowerCase() })).rack.id);
    await ok(page, "warehouse.v1.WarehouseFeeService/WarehouseFeeSet", { teamId: id, feePercent: 10, minFee: 0 });

    return { id, rack };
  };
  const category = String((await ok(page, "category.v1.CategoryService/CategoryCreate", { name: `E2E LiabPair ${SUFFIX}` })).category.id);
  const productOf = async (teamId: string, codePart: string) => {
    const product = (
      await ok(page, "product.v1.ProductService/ProductCreate", {
        teamId,
        productCodePart: codePart,
        name: `E2E ${codePart}`,
        categoryId: category,
      })
    ).product;

    return { id: String(product.id), code: String(product.productCode) };
  };
  // A restock counted in at the warehouse's door; a courier's `cod` paid there is pushed to liability as *Restock
  // Accepted* (nothing is posted for 0).
  const restock = async (
    teamId: string,
    fromAccount: string,
    w: { id: string; rack: string },
    product: { id: string; code: string },
    count: number,
    total: number,
    cod: number,
  ) => {
    const created = await ok(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId,
      warehouseId: w.id,
      financeAccountId: fromAccount,
      items: [{ productId: product.id, productCode: product.code, name: `E2E ${product.code}`, count, total }],
    });
    const accepted = await ok(page, "inventory.v1.RestockRequestService/RestockRequestAccept", {
      teamId: w.id,
      requestId: created.request.id,
      ...(cod > 0 ? { warehouseAdditionalCost: cod, warehouseAdditionalCostNote: "courier asked at the door" } : {}),
      lines: (created.request.items as { id: string; count: string }[]).map((item) => ({
        itemId: item.id,
        receivedCount: item.count,
        placements: [{ placementId: w.rack, quantity: item.count }],
      })),
    });
    if (cod > 0) {
      const res = await request.post(`${API_URL}/event/liability-restock-accepted/push`, {
        data: pushRestockAccepted(accepted.request),
      });
      expect(res.status()).toBe(200);
    }
  };

  const S = ground;
  S.name = `E2E LiabPair Seller ${SUFFIX}`;
  S.team = await team(S.name, `LPS${SUFFIX}`, "TEAM_TYPE_SELLING");
  await member(S.team, OWNER, "ROLE_SELLING_OWNER");
  const sAccount = await account(S.team, "S");

  // Given 14 — PS owes warehouse PA the courier's Rp 300.000 at PA's door.
  S.oweName = `E2E LiabPair Gudang A ${SUFFIX}`;
  const pa = await warehouse(S.oweName, `LPA${SUFFIX}`);
  S.owe = pa.id;
  await restock(S.team, sAccount, pa, await productOf(S.team, `LPQ${SUFFIX}`), 2, 20_000, OWE);
  await expect.poll(() => balanceWith(page, S.team, S.owe), { timeout: 20_000 }).toBe(-OWE);

  await page.close();
});

test.describe("selling:owner wants to see what is owed (owes Warehouse 1 Rp 300.000)", () => {
  test("selling:owner open liability pair (owes Warehouse 1 Rp 300.000)", async ({ page }) => {
    const g = ground;
    await signInAsOwner(page);
    await openPair(page, g.owe, g.oweName, 1);

    await test.step('then: net position Rp 300.000, "you owe them"', async () => {
      await expect.soft(page.getByTestId("liability-detail-position")).toContainText("Net position");
      await expect.soft(page.getByTestId("liability-detail-balance")).toHaveText(rp(OWE));
      await expect.soft(page.getByTestId("liability-detail-direction")).toHaveText("You owe them");
    });

    await test.step("then: payable Rp 300.000", async () => {
      await expect.soft(page.getByTestId("liability-detail-payable-card")).toContainText("Payable");
      await expect.soft(page.getByTestId("liability-detail-payable-card-value")).toHaveText(rp(OWE));
      // Nothing runs the other way: the Receivable card beside it is Rp 0.
      await expect.soft(page.getByTestId("liability-detail-receivable-card-value")).toHaveText(rp(0));
    });
  });
});
