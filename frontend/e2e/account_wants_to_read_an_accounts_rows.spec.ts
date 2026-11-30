import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "./global-setup";
import { API_URL } from "./env";
import { SUFFIX, api, login } from "./restock_helpers";
import { importThroughDialog } from "./settlement_import_helpers";
import { SHOPEE_WITHDRAWAL, shopeeStatement } from "./settlement_statements";

// selling:all · warehouse:all wants to read an account's rows — the check behind
// docs/acceptances/financial_account/account.md, section *account*, when *open account* (givens 28, 30, 31) and *filter
// account rows* (given 29). One test per role
// of each team type (selling owner/admin/cs, warehouse owner/admin/staff), each signed in as a person of that role,
// opening the account from its row on the Akun list (/financial-accounts → /financial-accounts/<id>).
// (Numbered 20 and 21 until hfrada's renumbering, aa6e65f6, 11-24 — the code keeps the old numbers in its keys.)
//
//   28 (bank BCA · opening Rp 500.000 · expense Rp 100.000 · withdrawal Rp 1.000.000)
//      then: each row with its type, amount and balance after: Rp 500.000, Rp 400.000, Rp 1.400.000 — the statement
//            (account-log-table) holds exactly those three rows, newest first (the-log-says-balance-after):
//            Withdrawal +Rp 1.000.000 → Rp 1.400.000 · Expense −Rp 100.000 → Rp 400.000 · Opening balance
//            +Rp 500.000 → Rp 500.000; the page's balance reads Rp 1.400.000
//   29 (bank BCA · opening, 2 expenses, 1 withdrawal · type: expense) — when *filter account rows*: on the account's
//      page, Expense picked in the statement's type filter (account-log-type-filter → account-log-type-option-1)
//      then: only the 2 expense rows — the statement narrows from four rows to the two Expense rows, newest first
//            (−Rp 50.000, −Rp 100.000); the read that answers carries the filter (`changeTypes` = [EXPENSE]), so the
//            server narrowed, not the screen. The account's withdrawal sits BETWEEN the two expenses, so the filter
//            drops a row in the middle of the statement as well as at its foot (the opening).
//   30 (bank BCA · transfer created by hand · withdrawal created from import settlement) — BCA's opening, a transfer out
//      of it typed by the side's owner, then a withdrawal into it from a settlement import (one-way-in-per-type: a
//      transfer only by hand, a withdrawal only from the broker)
//      then: the transfer row says by hand, with who made it — its way line (account-log-way-<id>) reads
//            "by hand · <the owner's name>", with no Root team badge (the owner is a member, no override)
//      then: the withdrawal row says automatic — its way line reads "automatic — from where it happened"
//   31 (bank BCA · transfer created today · money moved yesterday) — BCA opened two days back, then the owner's transfer
//      out of it typed today with yesterday (Jakarta) as the day the money moved (the-log-keeps-the-day-the-money-moved)
//      then: the row dated yesterday, saying it was recorded today — the transfer row's date cell reads yesterday and its
//            account-log-recorded-<id> line "recorded <today>", each day written as the page writes it
//            (formatUnixDate: the app's language, Jakarta's calendar)
// Each row is found by its id in the role's own FinancialAccountLogList read.
//
// Givens 30 and 31's transfers are the side's OWNER's (FinancialAccountTransfer under the owner's own token — a person
// of known name; the selling cs, the warehouse admin and the warehouse staff move no money:
// seeing-is-team-wide-moving-is-admin-and-up, the-warehouse-admin-equals-the-owner-except-money), BCA → the side's
// ShopeePay Baris, so every role reads the same owner's name.
//
// The selling team's rows come through their real doors: the opening from FinancialAccountCreate, the expense from
// ExpenseCreate paid from the account (made operational first — an-expense-must-name-the-account-that-paid), the
// withdrawal from settlement's withdrawal row for a shop that names the account (FinancialAccountShopSet), pushed to the
// listener's route as Pub/Sub would deliver it. Given 30's withdrawal is a real import: a Shopee statement with one
// completed Penarikan Dana, imported through Penyelesaian › Impor (importThroughDialog) by the selling owner, granted the
// shop Kenanga that withdraws into given 30's BCA — the importer posts the withdrawal and the broker carries it to the
// account (finance_metric_shows_each_change.spec.ts, given 5, is the pattern).
//
// ⚠ A WAREHOUSE team records no expense (Pengeluaran is the selling team's — capital-joins-the-types; ExpenseCreate is
// selling owner/admin only) and owns no shop, so no withdrawal can land in its accounts. As in
// account_wants_to_open_accounts.spec.ts (given 3), the warehouse's case is seeded at the listeners, so the screen those
// roles would read is the one checked:
//   - the expense: expense_service's ExpenseCreated pushed to the expense listener's route, naming the account (the
//     listener posts by the account it names; no expense record is made);
//   - the withdrawal: from a shop id no shop has, pointed at BCA through Set Account's *Move balance* (the one door a
//     warehouse has to name where a shop withdraws — FinancialAccountShopSet refuses a shop id it cannot find). The
//     unknown account the first withdrawal makes is brought back to Rp 0 by its reversal BEFORE the move, so the move
//     posts no Transfer into BCA and BCA keeps exactly the given's three rows.
//   - given 30's withdrawal *from import settlement*: the same door — a warehouse imports no settlement either, so its
//     withdrawal is the event an import produces (SettlementLogPosted, SOURCE_TYPE_IMPORTER), pushed from a third orphan
//     shop id pointed at given 30's BCA. The import itself is not driven for the warehouse.
// Named in the report for the owner.
//
// The ground (root, once): one team per side (reading changes nothing, so the side's three roles share it), a person
// of every role in it, and the team's bank BCA with its three rows, each landed before the next is sent.

const PASSWORD = "e2e-acct-rows-pass-1";
type Side = "selling" | "warehouse";
const SIDES: Side[] = ["selling", "warehouse"];
const ROLES: Record<Side, { given: string; role: string; key: string }[]> = {
  selling: [
    { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "sown" },
    { given: "selling:admin", role: "ROLE_SELLING_ADMIN", key: "sadm" },
    { given: "selling:cs", role: "ROLE_SELLING_CS", key: "scs" },
  ],
  warehouse: [
    { given: "warehouse:owner", role: "ROLE_WAREHOUSE_OWNER", key: "wown" },
    { given: "warehouse:admin", role: "ROLE_WAREHOUSE_ADMIN", key: "wadm" },
    { given: "warehouse:staff", role: "ROLE_WAREHOUSE_STAFF", key: "wstf" },
  ],
};

// The given's case text, verbatim from account.md — the marking script finds the tests by it.
const C20 = "bank BCA · opening Rp 500.000 · expense Rp 100.000 · withdrawal Rp 1.000.000";

const C21 = "bank BCA · opening, 2 expenses, 1 withdrawal · type: expense";

const C30 = "bank BCA · transfer created by hand · withdrawal created from import settlement";

const C31 = "bank BCA · transfer created today · money moved yesterday";

const OPENING = 500_000;
const EXPENSE = 100_000;
const WITHDRAWAL = 1_000_000;

// Given 29's account, in the order its rows land: the opening, an expense, the withdrawal, the second expense.
const OPENING21 = 500_000;
const EXPENSES21 = [100_000, 50_000];
const WITHDRAWAL21 = 1_000_000;
// FINANCIAL_ACCOUNT_CHANGE_TYPE_EXPENSE — the type filter's option id is the enum's number.
const EXPENSE_TYPE = 1;

// A username is lowercase letters and digits only.
const username = (key: string) => `e2eacrows${key}${SUFFIX}`;
const teamName = (s: Side) => `E2E Akun Baris ${s} ${SUFFIX}`;
// At most 10 characters: "FR", the side's letter, the 6-digit SUFFIX.
const tag = (s: Side) => (s === "selling" ? "S" : "W");
const teamCode = (s: Side) => `FR${tag(s)}${SUFFIX}`;
const bcaName = (s: Side) => `E2E BCA Baris ${tag(s)} ${SUFFIX}`;
const MELATI = `E2E Melati Baris ${SUFFIX}`;
// The warehouse's shop: a shop id no shop has (the ⚠ above).
const ORPHAN_SHOP = String(40_000_000 + Number(SUFFIX.slice(-5)) * 10 + 1);
// The warehouse's expense: an expense id no expense has.
const ORPHAN_EXPENSE = String(40_000_000 + Number(SUFFIX.slice(-5)) * 10 + 2);
// Given 29: its own account, its own shop (Mawar), and for the warehouse its own orphan shop and expense ids.
const bca21Name = (s: Side) => `E2E BCA Jenis ${tag(s)} ${SUFFIX}`;
const MAWAR = `E2E Mawar Jenis ${SUFFIX}`;
const ORPHAN_SHOP21 = String(40_000_000 + Number(SUFFIX.slice(-5)) * 10 + 3);
const ORPHAN_EXPENSES21 = [4, 5].map((k) => String(40_000_000 + Number(SUFFIX.slice(-5)) * 10 + k));
// Givens 30 and 31: each its own BCA, and the side's ShopeePay both givens' transfers go to; given 30's shop (Kenanga)
// and, for the warehouse, its own orphan shop id.
const OPENING30 = 500_000;
const TRANSFER30 = 200_000;
const WITHDRAWAL30 = 1_000_000;
const OPENING31 = 500_000;
const TRANSFER31 = 100_000;
const bca30Name = (s: Side) => `E2E BCA Cara ${tag(s)} ${SUFFIX}`;
const bca31Name = (s: Side) => `E2E BCA Kemarin ${tag(s)} ${SUFFIX}`;
const spName = (s: Side) => `E2E ShopeePay Baris ${tag(s)} ${SUFFIX}`;
const KENANGA = `E2E Kenanga Cara ${SUFFIX}`;
const ORPHAN_SHOP30 = String(40_000_000 + Number(SUFFIX.slice(-5)) * 10 + 6);
// A person's display name — the one a hand row names ("by hand · <name>").
const personName = (given: string) => `Akun Baris ${given} ${SUFFIX}`;
// Who types givens 30 and 31's transfers: the side's owner (the header's note on who moves money).
const ownerOf = (s: Side) => ROLES[s][0];
const TRANSFER_RPC = "financial_account.v1.FinancialAccountService/FinancialAccountTransfer";
const TYPE = {
  opening: "FINANCIAL_ACCOUNT_CHANGE_TYPE_OPENING_BALANCE",
  transfer: "FINANCIAL_ACCOUNT_CHANGE_TYPE_TRANSFER",
  withdrawal: "FINANCIAL_ACCOUNT_CHANGE_TYPE_WITHDRAWAL",
} as const;

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
// The business's day (Jakarta), `n` days from today.
const dayFrom = (n: number) => new Date(Date.now() + n * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
const jakartaDay = (stamp?: string) => (stamp ? new Date(stamp).toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }) : "");

// Rupiah as the app prints it: "Rp 1.400.000", "−Rp 100.000".
const rp = (n: number) => `${n < 0 ? "−" : ""}Rp ${Math.abs(n).toLocaleString("id-ID")}`;

const ground = {
  team: {} as Record<Side, string>,
  bca: {} as Record<Side, string>,
  bca21: {} as Record<Side, string>,
  bca30: {} as Record<Side, string>,
  bca31: {} as Record<Side, string>,
  // the role's key → its user id
  users: {} as Record<string, string>,
};

// A Pub/Sub push as the broker delivers it to a listener's route.
function pushBody(eventType: string, subscription: string, event: Record<string, unknown>) {
  return {
    message: {
      data: Buffer.from(JSON.stringify(event)).toString("base64"),
      attributes: { event_type: `warehouse.events.v1.${eventType}` },
      messageId: `${String(event.eventId)}-${Date.now()}`,
    },
    subscription: `projects/warehouse-dev/subscriptions/${subscription}`,
  };
}

// Settlement's withdrawal row (account_wants_to_open_accounts.spec.ts's withdrawal): negative there, money arriving here.
async function pushWithdrawal(page: Page, eventId: string, teamId: string, shopId: string, change: number) {
  const res = await page.request.post(`${API_URL}/event/financial-account-withdrawal/push`, {
    data: pushBody("SettlementLogPosted", "financial-account-withdrawal", {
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
    }),
  });
  expect(res.status(), `withdrawal push ${eventId}`).toBe(200);
}

// expense_service's ExpenseCreated, as the broker pushes it to financial_account's expense listener (the warehouse's
// expense — the ⚠ above).
async function pushExpense(
  page: Page,
  eventId: string,
  teamId: string,
  accountId: string,
  amount: number,
  expenseId = ORPHAN_EXPENSE,
) {
  const res = await page.request.post(`${API_URL}/event/financial-account-expense-created/push`, {
    data: pushBody("ExpenseCreated", "financial-account-expense-created", {
      eventId,
      occurredAt: new Date().toISOString(),
      aggregateId: `expense:${expenseId}`,
      expenseCreated: {
        expenseId,
        teamId,
        kind: "EXPENSE_KIND_PAYROLL",
        type: "EXPENSE_TYPE_BASIC_SALARY",
        financeAccountId: accountId,
        amount,
        occurredOn: today(),
        actorId: String(ROOT_USER_ID),
      },
    }),
  });
  expect(res.status(), `expense push ${eventId}`).toBe(200);
}

type LogRow = { id: string; changeType?: string; change?: number; balanceAfter?: number; occurredAt?: string; createdAt?: string };

// Every row of an account's statement, newest first, asked with the signed-in user's token.
async function rowsOf(page: Page, teamId: string, accountId: string): Promise<LogRow[]> {
  const res = (await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountLogList", {
    teamId,
    filter: { accountId },
    dataRequest: ["FINANCIAL_ACCOUNT_LOG_LIST_DATA_TYPE_LOG"],
    page: { page: 1, limit: 50 },
  })) as { ids?: string[]; items?: { log?: { mapData?: Record<string, LogRow> } }[] };
  // The rows come keyed by id (a JS object orders integer keys ascending): put them back in the statement's order,
  // newest entry first (the ids run with entry order).
  const rows: LogRow[] = [];
  for (const item of res.items ?? []) rows.push(...Object.values(item.log?.mapData ?? {}));

  return rows.sort((a, b) => (BigInt(b.id) > BigInt(a.id) ? 1 : BigInt(b.id) < BigInt(a.id) ? -1 : 0));
}

// Waits until the account's statement holds `n` rows — each seed lands before the next is sent, so the rows keep the
// given's order.
async function rowsLanded(page: Page, teamId: string, accountId: string, n: number) {
  await expect.poll(async () => (await rowsOf(page, teamId, accountId)).length, { timeout: 30_000 }).toBe(n);
}

// The warehouse's one door to a withdrawal into `accountId` (the ⚠ above): Rp 1 from the orphan shop id makes its
// unknown account, its reversal brings that account back to Rp 0, and Set Account's Move balance then points the shop
// at `accountId` with nothing to move. `moved` holds the unknown accounts an earlier call already moved, so a second
// call never picks one of them.
async function pointOrphanShop(page: Page, teamId: string, shop: string, accountId: string, key: string, moved: Set<string>) {
  await pushWithdrawal(page, `e2e-acct-rows-w-first-${key}-${SUFFIX}`, teamId, shop, -1);
  let unknown = "";
  await expect
    .poll(
      async () => {
        const list = (await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountList", {
          teamId,
          filter: { types: ["FINANCIAL_ACCOUNT_TYPE_UNKNOWN"] },
          dataRequest: ["FINANCIAL_ACCOUNT_LIST_DATA_TYPE_ACCOUNT"],
          page: { page: 1, limit: 10 },
        })) as { ids?: string[] };
        unknown = (list.ids ?? []).map(String).find((id) => !moved.has(id)) ?? "";

        return unknown;
      },
      { timeout: 30_000 },
    )
    .not.toBe("");
  moved.add(unknown);
  await pushWithdrawal(page, `e2e-acct-rows-w-reversal-${key}-${SUFFIX}`, teamId, shop, 1);
  await rowsLanded(page, teamId, unknown, 2);
  await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountIdentify", {
    teamId,
    accountId: unknown,
    moveIntoAccountId: accountId,
  });
}

// A member's own token (AuthService/Login) — givens 30 and 31's transfers are typed under the side's owner's.
async function tokenOf(who: string): Promise<string> {
  const res = await fetch(`${API_URL}/warehouse.user.v1.AuthService/Login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: who, password: PASSWORD }),
  });
  expect(res.status, `login ${who}`).toBe(200);

  return ((await res.json()) as { token: string }).token;
}

// An RPC under a member's token, from the runner.
async function asMember(token: string, method: string, body: unknown) {
  const res = await fetch(`${API_URL}/warehouse.${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  expect(res.status, `${method}: ${text}`).toBe(200);

  return JSON.parse(text) as Record<string, unknown>;
}

// An account of the team's (root), opened on `on` at `opening`.
async function openAccount(
  page: Page,
  teamId: string,
  kind: "bank" | "wallet",
  name: string,
  accountNumber: string,
  opening: number,
  on: string,
): Promise<string> {
  const made = await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
    teamId,
    ...(kind === "bank"
      ? { type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT", provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA" }
      : { type: "FINANCIAL_ACCOUNT_TYPE_WALLET", provider: "FINANCIAL_ACCOUNT_PROVIDER_SHOPEEPAY" }),
    name,
    accountNumber,
    holderName: "E2E",
    openingBalance: opening,
    openingOn: on,
  });

  return String(made.account.id);
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(480_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  for (const s of SIDES) {
    // The unknown accounts this side's orphan shops made and moved (the warehouse only).
    const moved = new Set<string>();
    const team = await api(page, "team.v1.TeamService/TeamCreate", {
      name: teamName(s),
      teamCode: teamCode(s),
      type: s === "selling" ? "TEAM_TYPE_SELLING" : "TEAM_TYPE_WAREHOUSE",
      ownerUserId: ROOT_USER_ID,
    });
    const teamId = String(team.team.id);
    ground.team[s] = teamId;

    for (const r of ROLES[s]) {
      const made = await api(page, "user.v1.UserService/CreateUser", {
        teamId,
        username: username(r.key),
        password: PASSWORD,
        name: personName(r.given),
        role: r.role,
      });
      ground.users[r.key] = String(made.user.id);
    }

    // The opening: Rp 500.000.
    const bca = String(
      (
        await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: bcaName(s),
          accountNumber: `E2E-AROWS-${tag(s)}-${SUFFIX}`,
          holderName: "E2E",
          openingBalance: OPENING,
          openingOn: today(),
        })
      ).account.id,
    );
    ground.bca[s] = bca;
    await rowsLanded(page, teamId, bca, 1);

    // The expense: Rp 100.000 out of BCA.
    if (s === "selling") {
      await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
        teamId,
        accountId: bca,
        operational: true,
      });
      await api(page, "expense.v1.ExpenseService/ExpenseCreate", {
        teamId,
        kind: "EXPENSE_KIND_PAYROLL",
        type: "EXPENSE_TYPE_BASIC_SALARY",
        amount: EXPENSE,
        note: `e2e account rows ${SUFFIX}`,
        financeAccountId: bca,
        occurredAt: today(),
      });
    } else {
      await pushExpense(page, `e2e-acct-rows-expense-${SUFFIX}`, teamId, bca, EXPENSE);
    }
    await rowsLanded(page, teamId, bca, 2);

    // The withdrawal: Rp 1.000.000 into BCA, from a shop that withdraws there.
    let shop = "";
    if (s === "selling") {
      shop = String(
        (
          await api(page, "selling.v1.ShopService/ShopCreate", {
            teamId,
            name: MELATI,
            shopCode: `FRM${SUFFIX}`,
            marketplace: "MARKETPLACE_SHOPEE",
          })
        ).shop.id,
      );
      await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountShopSet", {
        teamId,
        accountId: bca,
        shopId: shop,
      });
    } else {
      // The ⚠ above: the orphan shop id, pointed at BCA through Set Account's Move balance.
      shop = ORPHAN_SHOP;
      await pointOrphanShop(page, teamId, shop, bca, "20", moved);
    }
    await pushWithdrawal(page, `e2e-acct-rows-w-${tag(s)}-${SUFFIX}`, teamId, shop, -WITHDRAWAL);
    await rowsLanded(page, teamId, bca, 3);

    // The ground, as the given has it: exactly three rows — no Transfer slipped in.
    const rows = await rowsOf(page, teamId, bca);
    expect(rows.map((r) => r.changeType)).toEqual([
      "FINANCIAL_ACCOUNT_CHANGE_TYPE_WITHDRAWAL",
      "FINANCIAL_ACCOUNT_CHANGE_TYPE_EXPENSE",
      "FINANCIAL_ACCOUNT_CHANGE_TYPE_OPENING_BALANCE",
    ]);

    // Given 29's account: its opening, an expense, the withdrawal, the second expense — each landed before the next.
    const bca21 = String(
      (
        await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name: bca21Name(s),
          accountNumber: `E2E-AROWS21-${tag(s)}-${SUFFIX}`,
          holderName: "E2E",
          openingBalance: OPENING21,
          openingOn: today(),
        })
      ).account.id,
    );
    ground.bca21[s] = bca21;
    await rowsLanded(page, teamId, bca21, 1);
    if (s === "selling") {
      await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
        teamId,
        accountId: bca21,
        operational: true,
      });
    }
    const expense21 = async (i: number) => {
      if (s === "selling") {
        await api(page, "expense.v1.ExpenseService/ExpenseCreate", {
          teamId,
          kind: "EXPENSE_KIND_PAYROLL",
          type: "EXPENSE_TYPE_BASIC_SALARY",
          amount: EXPENSES21[i],
          note: `e2e account rows filter ${i + 1} ${SUFFIX}`,
          financeAccountId: bca21,
          occurredAt: today(),
        });
      } else {
        await pushExpense(page, `e2e-acct-rows21-expense-${i}-${SUFFIX}`, teamId, bca21, EXPENSES21[i], ORPHAN_EXPENSES21[i]);
      }
    };
    await expense21(0);
    await rowsLanded(page, teamId, bca21, 2);

    let shop21 = "";
    if (s === "selling") {
      shop21 = String(
        (
          await api(page, "selling.v1.ShopService/ShopCreate", {
            teamId,
            name: MAWAR,
            shopCode: `FRN${SUFFIX}`,
            marketplace: "MARKETPLACE_SHOPEE",
          })
        ).shop.id,
      );
      await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountShopSet", {
        teamId,
        accountId: bca21,
        shopId: shop21,
      });
    } else {
      shop21 = ORPHAN_SHOP21;
      await pointOrphanShop(page, teamId, shop21, bca21, "21", moved);
    }
    await pushWithdrawal(page, `e2e-acct-rows21-w-${tag(s)}-${SUFFIX}`, teamId, shop21, -WITHDRAWAL21);
    await rowsLanded(page, teamId, bca21, 3);

    await expense21(1);
    await rowsLanded(page, teamId, bca21, 4);

    // The ground, as the given has it: opening, 2 expenses, 1 withdrawal — and nothing else.
    const rows21 = await rowsOf(page, teamId, bca21);
    expect(rows21.map((r) => r.changeType)).toEqual([
      "FINANCIAL_ACCOUNT_CHANGE_TYPE_EXPENSE",
      "FINANCIAL_ACCOUNT_CHANGE_TYPE_WITHDRAWAL",
      "FINANCIAL_ACCOUNT_CHANGE_TYPE_EXPENSE",
      "FINANCIAL_ACCOUNT_CHANGE_TYPE_OPENING_BALANCE",
    ]);

    // Givens 30 and 31: the side's ShopeePay both transfers go to, and the owner's token they are typed with.
    const sp = await openAccount(page, teamId, "wallet", spName(s), `E2E-AROWSSP-${tag(s)}-${SUFFIX}`, 0, today());
    const owner = await tokenOf(username(ownerOf(s).key));

    // Given 30's account: its opening, the owner's transfer out of it by hand, then the withdrawal from an import.
    const bca30 = await openAccount(page, teamId, "bank", bca30Name(s), `E2E-AROWS30-${tag(s)}-${SUFFIX}`, OPENING30, today());
    ground.bca30[s] = bca30;
    await rowsLanded(page, teamId, bca30, 1);
    await asMember(owner, TRANSFER_RPC, {
      teamId,
      fromAccountId: bca30,
      toAccountId: sp,
      amount: TRANSFER30,
      occurredOn: today(),
      note: `e2e account rows by hand ${SUFFIX}`,
    });
    await rowsLanded(page, teamId, bca30, 2);
    if (s === "selling") {
      // Kenanga withdraws into BCA; the owner, granted the shop, imports its statement on Penyelesaian › Impor.
      const kenanga = String(
        (
          await api(page, "selling.v1.ShopService/ShopCreate", {
            teamId,
            name: KENANGA,
            shopCode: `FRK${SUFFIX}`,
            marketplace: "MARKETPLACE_SHOPEE",
          })
        ).shop.id,
      );
      // Root first (the first grant is the shop's primary CS), then the owner who imports.
      await api(page, "selling.v1.ShopService/ShopUserAdd", { teamId, shopId: kenanga, userId: ROOT_USER_ID });
      await api(page, "selling.v1.ShopService/ShopUserAdd", { teamId, shopId: kenanga, userId: ground.users[ownerOf(s).key] });
      await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountShopSet", {
        teamId,
        accountId: bca30,
        shopId: kenanga,
      });
      const importer = await browser.newPage();
      await login(importer, username(ownerOf(s).key), PASSWORD);
      await importer.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamId);
      await importer.waitForLoadState("networkidle");
      const dialog = await importThroughDialog(
        importer,
        kenanga,
        shopeeStatement([{ kind: SHOPEE_WITHDRAWAL, description: `Penarikan Dana E2E Akun Baris ${SUFFIX}`, amount: -WITHDRAWAL30 }]),
      );
      await expect(dialog.getByTestId("import-summary")).toBeVisible({ timeout: 45_000 });
      await expect(dialog.getByTestId("tally-posted-value")).toHaveText("1");
      await importer.close();
    } else {
      // The ⚠ above: the event an import produces, from given 30's orphan shop id pointed at BCA.
      await pointOrphanShop(page, teamId, ORPHAN_SHOP30, bca30, "30", moved);
      await pushWithdrawal(page, `e2e-acct-rows30-w-${SUFFIX}`, teamId, ORPHAN_SHOP30, -WITHDRAWAL30);
    }
    await rowsLanded(page, teamId, bca30, 3);
    expect((await rowsOf(page, teamId, bca30)).map((r) => r.changeType)).toEqual([TYPE.withdrawal, TYPE.transfer, TYPE.opening]);

    // Given 31's account: opened two days back, then the owner's transfer out of it — typed today, the money moved
    // yesterday.
    const bca31 = await openAccount(page, teamId, "bank", bca31Name(s), `E2E-AROWS31-${tag(s)}-${SUFFIX}`, OPENING31, dayFrom(-2));
    ground.bca31[s] = bca31;
    await rowsLanded(page, teamId, bca31, 1);
    await asMember(owner, TRANSFER_RPC, {
      teamId,
      fromAccountId: bca31,
      toAccountId: sp,
      amount: TRANSFER31,
      occurredOn: dayFrom(-1),
      note: `e2e account rows yesterday ${SUFFIX}`,
    });
    await rowsLanded(page, teamId, bca31, 2);
    // The ground, as the given has it: the transfer's money moved yesterday, its row written today (Jakarta days).
    const [moved31] = (await rowsOf(page, teamId, bca31)).filter((r) => r.changeType === TYPE.transfer);
    expect(jakartaDay(moved31?.occurredAt), "given 31's transfer: the day the money moved").toBe(dayFrom(-1));
    expect(jakartaDay(moved31?.createdAt), "given 31's transfer: the day it was recorded").toBe(today());
  }

  await page.close();
});

// The statement's rows, as the desktop table draws them: Date · Type · Description · Change · Balance.
const logRows = (page: Page) => page.getByTestId("account-log-table").locator('[data-testid^="account-log-row-"]');

// The three rows the given names, newest first: [type, change, balance after].
const EXPECTED: [string, string, string][] = [
  ["Withdrawal", `+${rp(WITHDRAWAL)}`, rp(OPENING - EXPENSE + WITHDRAWAL)],
  ["Expense", rp(-EXPENSE), rp(OPENING - EXPENSE)],
  ["Opening balance", `+${rp(OPENING)}`, rp(OPENING)],
];

test.describe(`acct wants to read an account's rows (${C20})`, () => {
  for (const s of SIDES) {
    for (const r of ROLES[s]) {
      test(`${r.given} open account (${C20})`, async ({ page }) => {
        const bca = ground.bca[s];

        // The role signs in and works in its side's team (the active team is per tab, in sessionStorage).
        await login(page, username(r.key), PASSWORD);
        await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ground.team[s]);
        await page.goto("/financial-accounts");
        await expect(page.getByTestId("financial-accounts-page")).toBeVisible();
        await expect(page.getByTestId("team-switcher")).toContainText(teamName(s));

        // The given on the list: bank BCA at Rp 1.400.000.
        await expect(page.getByTestId(`account-row-${bca}`)).toContainText(bcaName(s));
        await expect(page.getByTestId(`account-balance-${bca}`)).toHaveText(rp(OPENING - EXPENSE + WITHDRAWAL));

        // The WHEN: open the account from its row.
        await page.getByTestId(`account-row-${bca}`).click();
        await expect(page).toHaveURL(new RegExp(`/financial-accounts/${bca}$`));
        await expect(page.getByTestId("account-name-heading")).toHaveText(bcaName(s));

        await test.step("then: each row with its type, amount and balance after: Rp 500.000, Rp 400.000, Rp 1.400.000", async () => {
          await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(OPENING - EXPENSE + WITHDRAWAL));
          await expect(logRows(page)).toHaveCount(EXPECTED.length);
          for (const [i, [type, change, balance]] of EXPECTED.entries()) {
            const cells = logRows(page).nth(i).locator("td");
            await expect(cells.nth(1), `row ${i + 1}'s type`).toHaveText(type);
            await expect(cells.nth(3), `row ${i + 1}'s amount`).toHaveText(change);
            await expect(cells.nth(4), `row ${i + 1}'s balance after`).toHaveText(balance);
          }
        });
      });
    }
  }
});

// Given 29's two expense rows as the filtered statement draws them, newest first: [type, change].
const EXPECTED21: [string, string][] = [...EXPENSES21].reverse().map((amount) => ["Expense", rp(-amount)]);

test.describe(`acct wants to read an account's rows (${C21})`, () => {
  for (const s of SIDES) {
    for (const r of ROLES[s]) {
      test(`${r.given} filter account rows (${C21})`, async ({ page }) => {
        const bca = ground.bca21[s];

        await login(page, username(r.key), PASSWORD);
        await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ground.team[s]);
        await page.goto("/financial-accounts");
        await expect(page.getByTestId("financial-accounts-page")).toBeVisible();
        await expect(page.getByTestId("team-switcher")).toContainText(teamName(s));

        // The given on the account's page: bank BCA, its four rows (opening, 2 expenses, 1 withdrawal), every type.
        await page.getByTestId(`account-row-${bca}`).click();
        await expect(page).toHaveURL(new RegExp(`/financial-accounts/${bca}$`));
        await expect(page.getByTestId("account-name-heading")).toHaveText(bca21Name(s));
        await expect(logRows(page)).toHaveCount(4);
        await expect(logRows(page).nth(1).locator("td").nth(1)).toHaveText("Withdrawal");

        // The WHEN: Expense picked in the statement's type filter. The read that answers must carry the filter.
        const narrowed = page.waitForResponse(
          (res) =>
            res.url().endsWith("FinancialAccountService/FinancialAccountLogList") &&
            (res.request().postData() ?? "").includes(`"changeTypes":["FINANCIAL_ACCOUNT_CHANGE_TYPE_EXPENSE"]`),
        );
        await page.getByTestId("account-log-type-filter").click();
        await page.getByTestId(`account-log-type-option-${EXPENSE_TYPE}`).click();
        await page.keyboard.press("Escape");
        expect((await narrowed).status()).toBe(200);
        await expect(page.getByTestId(`account-log-type-chip-${EXPENSE_TYPE}`)).toHaveText("Expense");

        await test.step("then: only the 2 expense rows", async () => {
          await expect(logRows(page)).toHaveCount(EXPECTED21.length);
          for (const [i, [type, change]] of EXPECTED21.entries()) {
            const cells = logRows(page).nth(i).locator("td");
            await expect(cells.nth(1), `row ${i + 1}'s type`).toHaveText(type);
            await expect(cells.nth(3), `row ${i + 1}'s amount`).toHaveText(change);
          }
        });
      });
    }
  }
});

// The role signs in and works in its side's team (the active team is per tab, in sessionStorage), on the Akun list.
async function onAkunAs(page: Page, s: Side, key: string) {
  await login(page, username(key), PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ground.team[s]);
  await page.goto("/financial-accounts");
  await expect(page.getByTestId("financial-accounts-page")).toBeVisible();
  await expect(page.getByTestId("team-switcher")).toContainText(teamName(s));
}

/** A statement row's cells: Date · Type · Description · Change · Balance. */
const cellsOf = (page: Page, logId: string) => page.getByTestId(`account-log-row-${logId}`).locator("td");

test.describe(`acct wants to read an account's rows (${C30})`, () => {
  for (const s of SIDES) {
    for (const r of ROLES[s]) {
      test(`${r.given} open account (${C30})`, async ({ page }) => {
        const bca = ground.bca30[s];
        await onAkunAs(page, s, r.key);

        // The given's two rows, by id from the role's own read of the statement.
        const rows = await rowsOf(page, ground.team[s], bca);
        const transfer = rows.find((row) => row.changeType === TYPE.transfer);
        const withdrawal = rows.find((row) => row.changeType === TYPE.withdrawal);
        expect(transfer, "BCA's transfer row").toBeDefined();
        expect(withdrawal, "BCA's withdrawal row").toBeDefined();

        // The WHEN: open the account from its row.
        await page.getByTestId(`account-row-${bca}`).click();
        await expect(page).toHaveURL(new RegExp(`/financial-accounts/${bca}$`));
        await expect(page.getByTestId("account-name-heading")).toHaveText(bca30Name(s));
        await expect(logRows(page)).toHaveCount(3);

        await test.step("then: the transfer row says by hand, with who made it", async () => {
          await expect(cellsOf(page, transfer!.id).nth(1), "its type").toHaveText("Transfer");
          await expect(cellsOf(page, transfer!.id).nth(3), "its amount").toHaveText(rp(-TRANSFER30));
          const way = page.getByTestId(`account-log-way-${transfer!.id}`);
          await expect(way, "by hand, and the owner who typed it").toHaveText(`by hand · ${personName(ownerOf(s).given)}`);
          // A member typed it inside the team — no override, so no Root team badge beside the name.
          await expect(way.getByTestId("root-team-badge")).toHaveCount(0);
        });

        await test.step("then: the withdrawal row says automatic", async () => {
          await expect(cellsOf(page, withdrawal!.id).nth(1), "its type").toHaveText("Withdrawal");
          await expect(cellsOf(page, withdrawal!.id).nth(3), "its amount").toHaveText(`+${rp(WITHDRAWAL30)}`);
          await expect(page.getByTestId(`account-log-way-${withdrawal!.id}`)).toHaveText("automatic — from where it happened");
        });
      });
    }
  }
});

test.describe(`acct wants to read an account's rows (${C31})`, () => {
  for (const s of SIDES) {
    for (const r of ROLES[s]) {
      test(`${r.given} open account (${C31})`, async ({ page }) => {
        const bca = ground.bca31[s];
        await onAkunAs(page, s, r.key);

        // The given's transfer row, by id from the role's own read of the statement.
        const transfer = (await rowsOf(page, ground.team[s], bca)).find((row) => row.changeType === TYPE.transfer);
        expect(transfer, "BCA's transfer row").toBeDefined();

        // The WHEN: open the account from its row.
        await page.getByTestId(`account-row-${bca}`).click();
        await expect(page).toHaveURL(new RegExp(`/financial-accounts/${bca}$`));
        await expect(page.getByTestId("account-name-heading")).toHaveText(bca31Name(s));
        await expect(logRows(page)).toHaveCount(2);

        await test.step("then: the row dated yesterday, saying it was recorded today", async () => {
          // A day as the page writes it (formatUnixDate): the app's language, Jakarta's calendar.
          const [yesterdayLabel, todayLabel] = await page.evaluate(() => {
            const label = (at: Date) =>
              at.toLocaleDateString(document.documentElement.lang || undefined, {
                day: "numeric",
                month: "short",
                year: "numeric",
                timeZone: "Asia/Jakarta",
              });

            return [label(new Date(Date.now() - 86_400_000)), label(new Date())];
          });
          await expect(cellsOf(page, transfer!.id).nth(1), "its type").toHaveText("Transfer");
          await expect(cellsOf(page, transfer!.id).nth(3), "its amount").toHaveText(rp(-TRANSFER31));
          await expect(cellsOf(page, transfer!.id).nth(0).locator("p").first(), "the day the money moved").toHaveText(yesterdayLabel);
          await expect(page.getByTestId(`account-log-recorded-${transfer!.id}`), "the day it was recorded").toHaveText(
            `recorded ${todayLabel}`,
          );
        });
      });
    }
  }
});
