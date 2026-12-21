// THE SETTLEMENT LIST'S PAGE as Storybook's stub (the-settlement-list-reads-each-orders-ref-and-shop) — the two reads the
// live route makes, each answering by the server's own rules, from the shared order fixtures (fixtures.ts `orders`):
//
//   settlement's OrderSettlementList   the accounts of the ASKING team's orders (settlement_list.go: `team_id = ?`) —
//                                      every fixture order whose account opened (`settlementOpenedAtUnix`), its shop, its
//                                      marketplace selling price as `initial_total` (0 = none recorded) and, with no payout
//                                      in these fixtures, a balance of minus that price. Narrowed by shop, by an id
//                                      substring, by the last-moved window (the day the order was placed — its account's
//                                      one entry) and by the tab, sorted as the server sorts, paged and summed.
//   selling's OrderRefsByIds           1–200 unique ids above 0 (InvalidArgument otherwise); the asked orders OF THE TEAM,
//                                      in the asked order, each with its marketplace ref ("" for one with none); another
//                                      team's order, or no such order, is absent. Nothing but the ref.
//
// A story that needs the ref read slow or failing spies on the client (`holdRpc`, `spyOn`), never on this stub.

import { Code, ConnectError } from "@connectrpc/connect";

import type { OrderRefsByIdsRequest } from "../src/gen/warehouse/selling/v1/order_pb";
import {
  OrderSettlementListTab,
  OrderSettlementSort,
  type OrderSettlementListRequest,
} from "../src/gen/warehouse/settlement/v1/settlement_pb";
import { CommonSortType } from "../src/gen/warehouse/common/v1/list_pb";
import { orders } from "./fixtures";

const MAX_REF_IDS = 200;

/** The Jakarta day of a unix second, `yyyy-mm-dd` — the day an account's entry is posted on. */
function jakartaDay(unix: bigint): string {
  return new Date(Number(unix) * 1000).toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
}

/** One fixture order's settlement account, as settlement holds it. */
interface StubAccount {
  orderId: bigint;
  teamId: bigint;
  shopId: bigint;
  initialTotal: number;
  lastBalance: number;
  createdByUserId: bigint;
  /** When it last moved — its one entry's day. */
  movedOn: string;
}

function accountsOf(teamId: bigint): StubAccount[] {
  return orders
    .filter((order) => order.teamId === teamId && order.settlementOpenedAtUnix > 0n)
    .map((order) => {
      const sale = order.platformTotal ?? 0;

      return {
        orderId: order.id,
        teamId: order.teamId,
        shopId: order.shopId,
        initialTotal: sale,
        lastBalance: -sale,
        createdByUserId: order.createdByUserId,
        movedOn: jakartaDay(order.createdAtUnix),
      };
    });
}

/** The tab an account sits in besides Semua (settlement_list.go `tabClause`) — no fixture account has a payout. */
function inTab(account: StubAccount, tab: OrderSettlementListTab): boolean {
  const recorded = account.initialTotal !== 0;

  switch (tab) {
    case OrderSettlementListTab.UNRECORDED:
      return !recorded;
    case OrderSettlementListTab.AWAITING:
      return recorded;
    case OrderSettlementListTab.MINUS:
    case OrderSettlementListTab.PLUS:
      return false;
    default:
      return true;
  }
}

const MEASURE: Partial<Record<OrderSettlementSort, (a: StubAccount) => number>> = {
  [OrderSettlementSort.INITIAL_TOTAL]: (a) => a.initialTotal,
  [OrderSettlementSort.RECEIVED]: (a) => a.lastBalance + a.initialTotal,
  [OrderSettlementSort.LOSS]: (a) => -a.lastBalance,
};

const cmp = (a: bigint | number, b: bigint | number) => (a < b ? -1 : a > b ? 1 : 0);

export function orderSettlementList(req: OrderSettlementListRequest) {
  const filter = req.filter;
  const q = (filter?.q ?? "").trim();
  const by = req.sort?.sort ?? OrderSettlementSort.LOSS;
  const dir = req.sort?.sortType === CommonSortType.ASC ? 1 : -1;
  const measure = MEASURE[by];

  const rows = accountsOf(req.teamId)
    .filter((a) => !filter?.shopId || a.shopId === filter.shopId)
    .filter((a) => q === "" || a.orderId.toString().includes(q))
    .filter((a) => !filter?.from || a.movedOn >= filter.from)
    .filter((a) => !filter?.to || a.movedOn <= filter.to)
    .filter((a) => inTab(a, filter?.tab ?? OrderSettlementListTab.UNSPECIFIED))
    .sort((a, b) => {
      // An unrecorded sale last under a money measure, whichever way; ties on the order id, the same way.
      if (measure) {
        const unA = a.initialTotal === 0;
        const unB = b.initialTotal === 0;
        if (unA !== unB) return unA ? 1 : -1;

        const byMeasure = cmp(measure(a), measure(b)) * dir;
        if (byMeasure !== 0) return byMeasure;
      }

      return cmp(a.orderId, b.orderId) * dir;
    });

  const limit = Number(req.page?.limit ?? 20) || 20;
  const current = Number(req.page?.page ?? 1) || 1;
  const window = rows.slice((current - 1) * limit, current * limit);

  const mapData: Record<string, Omit<StubAccount, "movedOn">> = {};
  for (const { movedOn: _movedOn, ...account } of window) {
    mapData[account.orderId.toString()] = account;
  }

  const recorded = rows.filter((a) => a.initialTotal !== 0);

  return {
    items: [{ d: { case: "settlement" as const, value: { mapData } } }],
    ids: window.map((a) => a.orderId),
    pageInfo: {
      currentPage: current,
      totalPage: Math.max(1, Math.ceil(rows.length / limit)),
      totalItems: BigInt(rows.length),
    },
    // The sums leave an unrecorded sale out, and count it apart (the-settlement-list-summary-is-the-order-lists-cards).
    totalInitialTotal: recorded.reduce((sum, a) => sum + a.initialTotal, 0),
    totalLastBalance: recorded.reduce((sum, a) => sum + a.lastBalance, 0),
    // No fixture order carries the marketplace's breakdown, so no account holds a create deduction.
    totalDeductionTotal: 0,
    totalUnrecorded: BigInt(rows.length - recorded.length),
  };
}

export function orderRefsByIds(req: OrderRefsByIdsRequest) {
  if (req.orderIds.length < 1 || req.orderIds.length > MAX_REF_IDS) {
    throw new ConnectError(`order_ids: 1 to ${MAX_REF_IDS} orders`, Code.InvalidArgument);
  }

  if (new Set(req.orderIds).size !== req.orderIds.length || req.orderIds.some((id) => id <= 0n)) {
    throw new ConnectError("order_ids: each id once, and above 0", Code.InvalidArgument);
  }

  const refs = req.orderIds.flatMap((orderId) => {
    const order = orders.find((o) => o.id === orderId && o.teamId === req.teamId);

    return order ? [{ orderId, orderExternalRefId: order.orderExternalRefId ?? "" }] : [];
  });

  return { refs };
}
