// expense_service's ExpenseService (list, record, adjust) as Storybook's stub. The server is
// backend/services/expense_service/expense_v1/; this plays the same rules so the expenses screen is proven against them:
//   an-expense-is-never-edited                  a row never changes once written — record adds one, adjust adds one.
//   every-correction-is-a-signed-adjustment      a correction is a NEW row, signed, never 0, on an expense — never on
//                                                another adjustment (FailedPrecondition), never past 0 (FailedPrecondition).
//   an-adjustment-counts-on-the-day-it-fixes     the adjustment copies the expense's team, shop, kind and DAY.
//   the totals are the whole filtered period, not the page; a kind with nothing is absent.
//   the list is newest occurred_at first, id breaking the tie (expenseOrderClause).
//   who may: ROOT, ADMINISTRATOR, SELLING_OWNER, SELLING_ADMIN, WAREHOUSE_OWNER, WAREHOUSE_ADMIN read and write
//   (a-warehouse-records-its-expenses); the admin team's monitor reads (NO_SIDE_EFFECTS); anyone else — a selling CS,
//   warehouse staff — is PermissionDenied. A missing row, or another team's, is NotFound.
//   the request validation the interceptor runs (expense.proto): kind set, amount > 0, a YYYY-MM-DD day, note ≤ 500,
//                                                and finance_account_id > 0 (an-expense-must-name-the-account-that-paid);
//                                                STOCK_LOSS is refused — stock loss is recorded by inventory, not typed.
//   expense-types-sit-under-groups              a TYPE is required; it decides the group (sent as the kind, which
//                                                must then be the type's group). The list filters by a group or one
//                                                type; the totals are signed by the type's direction — money in minus —
//                                                with Biaya · Uang masuk · Modal beside the total, per type and the
//                                                group's rows from before the types (expense_v1/expense_types.go).
//   an-expense-names-a-shop-only-for-ads         the Iklan marketplace TYPE may name its shop (optional since 2026-11-30 —
//                                                0 is ads for no single shop), and only it — a shop on any other type is
//                                                InvalidArgument. Rows already stored keep whatever shop.
//   a-warehouse-records-its-expenses            a WAREHOUSE team (fixtures' `teams`) records Gaji, Operasional and
//                                                Lainnya: an Iklan type, Prive or Setoran modal is InvalidArgument,
//                                                in the server's words (expense_create.go's sellingTypesRule), asked
//                                                first. The ROOT team (1, not in `teams`) the same, in the rule's own
//                                                words (the-root-team-manages-its-own-and-every-teams-money): Iklan and
//                                                the capital pair are a selling team's alone.
//   an-expense-must-name-the-account-that-paid  the account is any of the team's ACTIVE ones, for every type
//                                                (any-active-account-pays), asked of the financial account stub
//                                                (activeAccountRefusal) — else FailedPrecondition, naming it.
//                                                STOCK_LOSS names none.
//   a-correction-follows-the-expenses-account   an adjustment copies its expense's account; an old expense has none.
//
// ExpenseDaily stays in stubTransport.ts, on its own day series — the daily statement's figures are reviewed artefacts.
//
// WRITEABLE: a story that records or cancels changes what its next step reads. preview.tsx resets it in `beforeEach`.

import { Code, ConnectError, type ServiceImpl } from "@connectrpc/connect";

import {
  ExpenseKind,
  ExpenseListDataType,
  ExpenseOrigin,
  type ExpenseService,
  ExpenseType,
} from "../src/gen/warehouse/expense/v1/expense_pb";
import { typeDef } from "../src/features/expense/expenseTypes";
import { Role } from "../src/gen/warehouse/role_base/v1/role_pb";
import { TeamType } from "../src/gen/warehouse/team/v1/team_pb";
import { type ExpenseFixture, FIRST_NEW_EXPENSE_ID, expenseFixtures } from "./expenseFixtures";
import { activeAccountRefusal, onCapitalRecordedForStory } from "./financialAccountStub";
import { teams } from "./fixtures";
import { expenseRefusal } from "./refusalStub";
import { sessionScenario } from "./sessionScenario";
import { SELF_ID } from "./userStub";

let rows: ExpenseFixture[] = [];
let nextId = FIRST_NEW_EXPENSE_ID;

/** The root team — head office; TeamAccessList offers it to Root and the Administrator, the fixtures' `teams` never. */
const ROOT_TEAM_ID = 1n;

/** What the last write carried — a story pins what the form SENT, not only what the list shows after. */
export const expenseScenario = {
  lastCreate: undefined as
    | undefined
    | {
        teamId: bigint;
        kind: ExpenseKind;
        type: ExpenseType;
        amount: number;
        occurredAt: string;
        shopId: bigint;
        note: string;
        financeAccountId: bigint;
      },
  lastAdjust: undefined as undefined | { teamId: bigint; expenseId: bigint; amount: number; note: string },
  /** How many times ExpenseList was asked — a read-only story pins that the screen still reads. */
  listCalls: 0,
  /**
   * EVERY ExpenseList request, in order, as the server received it — a story pins what the page SENT: each filter's
   * field, `skipTotals` while a phone's statistics are shut, and the pages Ekspor walked. An unset proto3 field is the
   * message's default here (`financeAccountId` 0n, `search` ""), never absent.
   */
  listRequests: [] as ExpenseListSent[],
  /** Set by a story: the ExpenseList read of THIS page (1-based) fails once as a server fault — Ekspor's error toast. */
  faultListPage: 0,
  /** Set by a story: the next ExpenseAdjust fails as a server FAULT (Unavailable, a Go error's text) — not a refusal. */
  faultNextAdjust: false,
};

/** One ExpenseList request as the stub received it (expenseScenario.listRequests). */
export interface ExpenseListSent {
  teamId: bigint;
  from: string;
  to: string;
  kind: ExpenseKind;
  type: ExpenseType;
  shopId: bigint;
  financeAccountId: bigint;
  search: string;
  page: number;
  limit: number;
  skipTotals: boolean;
}

/** A STORY'S CHECK: the ExpenseList requests sent since the story began (the page's reads and Ekspor's walk). */
export const expenseListRequests = (): readonly ExpenseListSent[] => expenseScenario.listRequests;

/**
 * A STORY'S SETUP: more rows on the book, as the server stored them — the typed month the expense-types stories read
 * (features/expense/expenseTypesStoryKit.tsx). `resetExpenseStub` (preview's beforeEach) drops them.
 */
export function addExpensesForStory(extra: readonly ExpenseFixture[]) {
  rows.push(...structuredClone([...extra]));
}

/** A STORY'S CHECK: how many rows a team holds on Biaya (adjustments included) — what the server would list. */
export function expenseCountForStory(teamId: bigint): number {
  return rows.filter((r) => r.teamId === teamId).length;
}

export function resetExpenseStub() {
  rows = structuredClone(expenseFixtures);
  nextId = FIRST_NEW_EXPENSE_ID;
  expenseScenario.lastCreate = undefined;
  expenseScenario.lastAdjust = undefined;
  expenseScenario.listCalls = 0;
  expenseScenario.listRequests = [];
  expenseScenario.faultListPage = 0;
  expenseScenario.faultNextAdjust = false;
}

resetExpenseStub();

/**
 * CAPITAL'S SECOND DOOR — expense_service's listener (expense_v1/capital_from_account.go), played: a SELLING team's Setor /
 * Tarik Modal on the account page is ONE Biaya row — Setoran modal (in) / Prive (out), origin ACCOUNT_PAGE, the account
 * row's amount, day, note and who, linked to it (once per row). A warehouse team's is dropped. Nothing posts back.
 */
onCapitalRecordedForStory((act) => {
  if (teams.find((team) => team.id === act.teamId)?.type !== TeamType.SELLING) return;
  if (rows.some((r) => r.accountLogId === act.logId)) return;

  const def = typeDef(act.change < 0 ? ExpenseType.PRIVE : ExpenseType.CAPITAL_DEPOSIT)!;
  rows.push({
    id: nextId++,
    teamId: act.teamId,
    shopId: 0n,
    kind: def.group,
    type: def.id,
    amount: Math.abs(act.change),
    occurredAt: act.occurredOn,
    note: act.note,
    createdBy: act.actorId,
    createdAtUnix: now(),
    adjustsExpenseId: 0n,
    financeAccountId: act.accountId,
    origin: ExpenseOrigin.ACCOUNT_PAGE,
    accountLogId: act.logId,
  });
});

/**
 * SOMEBODY ELSE corrects an expense, behind the screen's back — called from a story's play() between opening a dialog
 * and pressing save, so the screen's figure is stale and the server's floor is what refuses. Writes the adjustment row
 * directly (no role check): it is the other person's request, not this one's.
 */
export function someoneElseAdjusts(expenseId: bigint, amount: number, note = "Corrected by a colleague") {
  const expense = rows.find((r) => r.id === expenseId)!;
  rows.push({
    ...expense,
    id: nextId++,
    amount,
    note,
    createdBy: 99n,
    createdAtUnix: now(),
    adjustsExpenseId: expense.id,
  });
}

/**
 * For a story: who recorded each row, by expense id — the fixtures' creators are opaque ids nobody resolves — and which
 * rows Root or the System Administrator recorded from outside the team, served as `is_override` (the "by Root team"
 * badge, an-override-shows-a-platform-badge).
 */
export function expenseByForStory(createdBy: Record<string, bigint>, overrides: readonly bigint[] = []) {
  for (const r of rows) {
    const who = createdBy[r.id.toString()];
    if (who !== undefined) r.createdBy = who;
    r.isOverride = overrides.includes(r.id);
  }
}

const now = () => BigInt(Math.floor(Date.now() / 1000));

const WRITERS = new Set<Role>([
  Role.ROOT,
  Role.ADMINISTRATOR,
  Role.SELLING_OWNER,
  Role.SELLING_ADMIN,
  Role.WAREHOUSE_OWNER,
  Role.WAREHOUSE_ADMIN,
]);
const isMonitor = () => sessionScenario.role === Role.ADMIN_OWNER || sessionScenario.role === Role.ADMIN_ADMINISTRATOR;

function mayRead() {
  if (!WRITERS.has(sessionScenario.role) && !isMonitor()) {
    throw new ConnectError("expenses are read by the team's Owner and Admin", Code.PermissionDenied);
  }
}

function mayWrite() {
  if (!WRITERS.has(sessionScenario.role)) {
    throw new ConnectError("expenses are recorded by the team's Owner and Admin", Code.PermissionDenied);
  }
}

const invalid = (msg: string) => new ConnectError(msg, Code.InvalidArgument);

/**
 * The paying account's refusal as expense_service sends it (paying_accounts.go): activeAccountRefusal's sentence — the
 * server's own words — and its case, read off that sentence's three shapes: another team's or no account, an archived
 * one, the `unknown` one with no bank named yet (the case carries its name).
 */
function payingAccountRefusal(teamId: bigint, accountId: bigint): ConnectError | null {
  const sentence = activeAccountRefusal(teamId, accountId);
  if (sentence === null) return null;

  const archived = sentence.indexOf(" is archived — ");
  if (archived > 0) {
    return expenseRefusal(sentence, Code.FailedPrecondition, {
      case: "accountArchived",
      value: { accountId, accountName: sentence.slice(0, archived) },
    });
  }

  const noBank = sentence.indexOf(" has no bank named yet — ");
  if (noBank > 0) {
    return expenseRefusal(sentence, Code.FailedPrecondition, {
      case: "accountHasNoBank",
      value: { accountId, accountName: sentence.slice(0, noBank) },
    });
  }

  return expenseRefusal(sentence, Code.FailedPrecondition, { case: "accountNotFound", value: {} });
}

/** What an expense counts for after every adjustment of it; 0 on an adjustment. */
function netOf(r: ExpenseFixture): number {
  if (r.adjustsExpenseId !== 0n) return 0;

  return rows.filter((a) => a.adjustsExpenseId === r.id).reduce((sum, a) => sum + a.amount, r.amount);
}

function wire(r: ExpenseFixture) {
  // `accountLogId` is the stub's own link, never served.
  const { accountLogId: _link, ...served } = r;

  return { ...served, type: r.type ?? ExpenseType.UNSPECIFIED, origin: r.origin ?? ExpenseOrigin.UNSPECIFIED, netAmount: netOf(r) };
}

/** A row's figure signed by its type's direction — money in minus (expense_list.go's signedAmountSQL). */
const signedOf = (r: ExpenseFixture): number => (typeDef(r.type)?.direction === "in" ? -r.amount : r.amount);

/** The totals the server sends: by group, by type, the group's untyped rows, and the card's three figures. */
function totalsOf(matched: ExpenseFixture[]) {
  const byKind: Record<number, number> = {};
  const byType: Record<number, number> = {};
  const byKindUntyped: Record<number, number> = {};
  let spending = 0;
  let moneyIn = 0;
  let capital = 0;

  for (const r of matched) {
    const signed = signedOf(r);
    byKind[r.kind] = (byKind[r.kind] ?? 0) + signed;
    const def = typeDef(r.type);
    if (!def) {
      byKindUntyped[r.kind] = (byKindUntyped[r.kind] ?? 0) + signed;
      spending += r.amount;
      continue;
    }

    byType[def.id] = (byType[def.id] ?? 0) + signed;
    if (def.capital) capital += signed;
    else if (def.direction === "in") moneyIn += r.amount;
    else spending += r.amount;
  }

  return { total: spending - moneyIn + capital, byKind, byType, byKindUntyped, spending, moneyIn, capital };
}

export const expenseService: Partial<ServiceImpl<typeof ExpenseService>> = {
  expenseList: (req) => {
    expenseScenario.listCalls++;
    expenseScenario.listRequests.push({
      teamId: req.teamId,
      from: req.filter?.from ?? "",
      to: req.filter?.to ?? "",
      kind: req.filter?.kind ?? ExpenseKind.UNSPECIFIED,
      type: req.filter?.type ?? ExpenseType.UNSPECIFIED,
      shopId: req.filter?.shopId ?? 0n,
      financeAccountId: req.filter?.financeAccountId ?? 0n,
      search: req.filter?.search ?? "",
      page: req.page?.page ?? 0,
      limit: req.page?.limit ?? 0,
      skipTotals: req.skipTotals === true,
    });
    mayRead();
    if (req.teamId === 0n) throw invalid("team_id: value must be greater than 0");
    if (!req.page) throw invalid("page: value is required");
    if (expenseScenario.faultListPage !== 0 && req.page.page === expenseScenario.faultListPage) {
      expenseScenario.faultListPage = 0;
      throw new ConnectError("expense_service: dial tcp 127.0.0.1:5433: connect: connection refused", Code.Unavailable);
    }

    const from = req.filter?.from ?? "";
    const to = req.filter?.to ?? "";
    const kind = req.filter?.kind ?? ExpenseKind.UNSPECIFIED;
    const type = req.filter?.type ?? ExpenseType.UNSPECIFIED;
    const shopId = req.filter?.shopId ?? 0n;
    const accountId = req.filter?.financeAccountId ?? 0n;
    const words = (req.filter?.search ?? "").trim().toLocaleLowerCase("id");

    // The team and the period — the scope every read starts from (expense_list.go's teamPeriod).
    const scoped = rows
      .filter((r) => r.teamId === req.teamId)
      .filter((r) => (from === "" || r.occurredAt >= from) && (to === "" || r.occurredAt <= to));
    // WORDS IN THE NOTE — an expense and its corrections MATCH TOGETHER: the words in the expense's note or any
    // correction's bring the expense and every correction of it (expenseOfRow), case-insensitive, within the period.
    const familyOf = (r: ExpenseFixture) => (r.adjustsExpenseId === 0n ? r.id : r.adjustsExpenseId);
    const found = new Set(scoped.filter((r) => r.note.toLocaleLowerCase("id").includes(words)).map(familyOf));

    // THE STRIP'S ROWS — every filter BUT Jenis (filteredBy(…, false)): the cards keep every group's figure while one is
    // chosen. The account that paid: a correction carries its expense's; an old expense (0) only with none picked.
    const base = scoped
      .filter((r) => shopId === 0n || r.shopId === shopId)
      .filter((r) => accountId === 0n || r.financeAccountId === accountId)
      .filter((r) => words === "" || found.has(familyOf(r)));
    const matched = base
      .filter((r) => kind === ExpenseKind.UNSPECIFIED || r.kind === kind)
      .filter((r) => type === ExpenseType.UNSPECIFIED || r.type === type)
      // occurred_at DESC, id DESC — an adjustment sits just above the expense it corrects.
      .sort((a, b) => (a.occurredAt === b.occurredAt ? (a.id > b.id ? -1 : 1) : a.occurredAt > b.occurredAt ? -1 : 1));

    // The WHOLE period, adjustments included (each carries its expense's kind and type) — never the page; Jenis aside
    // (stripTotals). None at all on `skip_totals` — a phone's shut statistics, Ekspor's walk.
    const totals = req.skipTotals ? undefined : totalsOf(base);

    const limit = req.page.limit || 20;
    const current = req.page.page || 1;
    const window = matched.slice((current - 1) * limit, current * limit);
    const wanted = req.dataRequest.length === 0 ? [ExpenseListDataType.EXPENSE] : req.dataRequest;

    return {
      items: wanted.includes(ExpenseListDataType.EXPENSE)
        ? [
            {
              d: {
                case: "expense" as const,
                value: { mapData: Object.fromEntries(window.map((r) => [r.id.toString(), wire(r)])) },
              },
            },
          ]
        : [],
      ids: window.map((r) => r.id),
      pageInfo: { currentPage: current, totalPage: Math.max(1, Math.ceil(matched.length / limit)), totalItems: BigInt(matched.length) },
      totals,
    };
  },

  expenseCreate: (req) => {
    mayWrite();
    // The request validation (expense.proto) — what the interceptor answers before the service runs.
    if (req.teamId === 0n) throw invalid("team_id: value must be greater than 0");
    if (req.kind === ExpenseKind.STOCK_LOSS) throw invalid("kind: stock loss is recorded by inventory, not typed");
    if (!(req.amount > 0)) throw invalid("amount: value must be greater than 0");
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(req.occurredAt)) {
      throw expenseRefusal("a date must be YYYY-MM-DD", Code.InvalidArgument, { case: "badDate", value: {} });
    }
    if ([...req.note].length > 500) throw invalid("note: value length must be at most 500 characters");
    if (req.financeAccountId === 0n) throw invalid("finance_account_id: value must be greater than 0");
    // The service's own rules (expense_create.go): the type and its group, what a warehouse may record, the
    // marketplace-ads-only shop (optional there), then the account that paid — any active one, for every type. Each
    // refuses as the service does (refusals.go): its code, its English sentence, its case.
    const def = typeDef(req.type);
    if (!def) throw expenseRefusal("type: an expense names its type", Code.InvalidArgument, { case: "noType", value: {} });
    if (req.kind !== ExpenseKind.UNSPECIFIED && req.kind !== def.group) {
      throw expenseRefusal("kind: the type sits under another group", Code.InvalidArgument, {
        case: "typeNotInGroup",
        value: {},
      });
    }
    if (teams.find((team) => team.id === req.teamId)?.type === TeamType.WAREHOUSE) {
      if (def.group === ExpenseKind.ADS) {
        throw expenseRefusal("a warehouse records no ads expense — it sells nothing and has no shops", Code.InvalidArgument, {
          case: "warehouseRecordsNoAds",
          value: {},
        });
      }
      if (def.capital) {
        throw expenseRefusal(
          "a warehouse records Prive and Setoran modal on its account page, as Setor / Tarik Modal — not on Biaya",
          Code.InvalidArgument,
          { case: "warehouseCapitalOnAccountPage", value: {} },
        );
      }
    } else if (req.teamId === ROOT_TEAM_ID) {
      if (def.group === ExpenseKind.ADS) {
        throw expenseRefusal(
          "only a selling team records an ads expense — this team sells nothing and has no shops",
          Code.InvalidArgument,
          { case: "onlySellingRecordsAds", value: {} },
        );
      }
      if (def.capital) {
        throw expenseRefusal(
          "only a selling team records Prive and Setoran modal on Biaya — this team's Setor / Tarik Modal stays on its account page",
          Code.InvalidArgument,
          { case: "onlySellingRecordsCapital", value: {} },
        );
      }
    }
    if (!def.namesShop && req.shopId !== 0n) {
      throw expenseRefusal("only an ads expense names a shop", Code.InvalidArgument, { case: "shopIsForAdsOnly", value: {} });
    }
    const refused = payingAccountRefusal(req.teamId, req.financeAccountId);
    if (refused !== null) throw refused;

    expenseScenario.lastCreate = {
      teamId: req.teamId,
      kind: req.kind,
      type: req.type,
      amount: req.amount,
      occurredAt: req.occurredAt,
      shopId: req.shopId,
      note: req.note,
      financeAccountId: req.financeAccountId,
    };

    const r: ExpenseFixture = {
      id: nextId++,
      teamId: req.teamId,
      shopId: req.shopId,
      kind: def.group,
      type: def.id,
      amount: req.amount,
      occurredAt: req.occurredAt,
      note: req.note,
      createdBy: SELF_ID,
      createdAtUnix: now(),
      adjustsExpenseId: 0n,
      financeAccountId: req.financeAccountId,
    };
    rows.push(r);

    // A new expense has no adjustments yet: it counts for its own amount.
    return { expense: wire(r) };
  },

  expenseAdjust: (req) => {
    if (expenseScenario.faultNextAdjust) {
      expenseScenario.faultNextAdjust = false;
      throw new ConnectError("expense_service: dial tcp 127.0.0.1:5433: connect: connection refused", Code.Unavailable);
    }
    mayWrite();
    if (req.teamId === 0n) throw invalid("team_id: value must be greater than 0");
    if (req.expenseId === 0n) throw invalid("expense_id: value must be greater than 0");
    if (req.amount === 0) {
      throw expenseRefusal("a correction of 0 corrects nothing", Code.InvalidArgument, { case: "zeroCorrection", value: {} });
    }
    if ([...req.note].length > 500) throw invalid("note: value length must be at most 500 characters");

    expenseScenario.lastAdjust = { teamId: req.teamId, expenseId: req.expenseId, amount: req.amount, note: req.note };

    // The team clause IS the scope check — another team's expense is NotFound, never PermissionDenied.
    const expense = rows.find((r) => r.id === req.expenseId && r.teamId === req.teamId);
    if (!expense) throw expenseRefusal("cost not found", Code.NotFound, { case: "expenseNotFound", value: {} });
    if (expense.adjustsExpenseId !== 0n) {
      throw expenseRefusal("an adjustment corrects an expense, never another adjustment", Code.FailedPrecondition, {
        case: "adjustsAnAdjustment",
        value: { expenseId: expense.id },
      });
    }
    if (netOf(expense) + req.amount < 0) {
      // The case carries what the expense counts for now — the most a correction can take off.
      throw expenseRefusal("the correction would take the expense below 0", Code.FailedPrecondition, {
        case: "belowZero",
        value: { expenseId: expense.id, counted: netOf(expense) },
      });
    }

    const adjustment: ExpenseFixture = {
      ...expense,
      id: nextId++,
      amount: req.amount,
      note: req.note,
      createdBy: SELF_ID,
      createdAtUnix: now(),
      adjustsExpenseId: expense.id,
    };
    rows.push(adjustment);

    return { adjustment: wire(adjustment), expense: wire(expense) };
  },
};
