// Turning the wire types into the shapes the screens were designed against.
//
// The prototype's `model.ts` came FIRST (HARD RULE 6) and the proto was derived from it, so this
// adapter is deliberately thin — it exists to absorb the two places the wire and the screen genuinely
// differ, not to reshape the design.
//
//   1. the wire carries ENUMS, the screen carries string unions — the screen's are readable in a
//      switch and in a test failure, where `2` is not
//   2. the list RPC returns the guideline's map-slices keyed by id, and a table needs an ORDERED array

import {
  SettlementType as WireSettlementType,
  SourceType as WireSourceType,
  type OrderSettlement as WireOrderSettlement,
  type OrderSettlementListResponseItem,
  type SettlementEntry as WireSettlementEntry,
} from "../../gen/warehouse/settlement/v1/settlement_pb";
import type {
  OrderSettlement,
  SettlementEntry,
  SettlementType,
  SourceType,
} from "../../pages/order-settlement/model";
import { OrderSettlementListDataType, OrderSettlementListTab } from "../../gen/warehouse/settlement/v1/settlement_pb";
import type { SettlementTab } from "../../pages/order-settlement/settlementTab";

const settlementTypeOf: Record<number, SettlementType> = {
  [WireSettlementType.INITIAL_TOTAL]: "initial_total",
  [WireSettlementType.INITIAL_TOTAL_CANCEL]: "initial_total_cancel",
  [WireSettlementType.FUND]: "fund",
  [WireSettlementType.EXTERNAL_ADS_FEE]: "external_ads_fee",
  [WireSettlementType.AFFILIATE_FEE]: "affiliate_fee",
  [WireSettlementType.MARKETPLACE_ADJUSTMENT]: "marketplace_adjustment",
  [WireSettlementType.OTHER]: "other",
  [WireSettlementType.WITHDRAWAL]: "withdrawal",
  [WireSettlementType.SHIPMENT_ADJUSTMENT]: "shipment_adjustment",
  [WireSettlementType.LOGISTIC_REIMBURSEMENT]: "logistic_reimbursement",
  [WireSettlementType.PLATFORM_REIMBURSEMENT]: "platform_reimbursement",
  [WireSettlementType.MARKETPLACE_PROGRAM]: "marketplace_program",
  [WireSettlementType.DEDUCTION]: "deduction",
};

export const wireSettlementType: Record<SettlementType, WireSettlementType> = {
  initial_total: WireSettlementType.INITIAL_TOTAL,
  initial_total_cancel: WireSettlementType.INITIAL_TOTAL_CANCEL,
  fund: WireSettlementType.FUND,
  external_ads_fee: WireSettlementType.EXTERNAL_ADS_FEE,
  affiliate_fee: WireSettlementType.AFFILIATE_FEE,
  marketplace_adjustment: WireSettlementType.MARKETPLACE_ADJUSTMENT,
  other: WireSettlementType.OTHER,
  withdrawal: WireSettlementType.WITHDRAWAL,
  shipment_adjustment: WireSettlementType.SHIPMENT_ADJUSTMENT,
  logistic_reimbursement: WireSettlementType.LOGISTIC_REIMBURSEMENT,
  platform_reimbursement: WireSettlementType.PLATFORM_REIMBURSEMENT,
  marketplace_program: WireSettlementType.MARKETPLACE_PROGRAM,
  deduction: WireSettlementType.DEDUCTION,
};

const sourceTypeOf: Record<number, SourceType> = {
  [WireSourceType.IMPORTER]: "importer",
  [WireSourceType.MANUAL]: "manual",
  [WireSourceType.ORDER]: "order",
  // Synced from the extension — imported money, one transaction at a time: never a hand-typed entry
  // (the-extension-syncs-shopee-wallet-transactions). Its own value for its own badge, Ekstensi (the-source-is-a-badge).
  [WireSourceType.EXTENSION]: "extension",
  // One of the marketplace's deductions, posted by the order's placement (the-create-deductions-are-sourced-order-create-
  // deduction). Its own value for its own badge, *Rincian order* — read as `importer` until #498, so it drew *Impor*.
  [WireSourceType.ORDER_CREATE_DEDUCTION]: "order_create_deduction",
};

/** The slices a settlement list needs. */
export function settlementRowData(): OrderSettlementListDataType[] {
  return [OrderSettlementListDataType.SETTLEMENT];
}

// The list's tab row on the wire (the-settlement-list-prototype-is-accepted): *Semua* is the unset enum, so a request
// with no tab is every order. The server picks each tab's rows — the rule is `tabClause` in settlement_list.go.
const WIRE_TAB: Record<SettlementTab, OrderSettlementListTab> = {
  all: OrderSettlementListTab.UNSPECIFIED,
  awaiting: OrderSettlementListTab.AWAITING,
  minus: OrderSettlementListTab.MINUS,
  plus: OrderSettlementListTab.PLUS,
  unrecorded: OrderSettlementListTab.UNRECORDED,
};

export function wireSettlementTab(tab: SettlementTab): OrderSettlementListTab {
  return WIRE_TAB[tab];
}

export function entryFromWire(wire: WireSettlementEntry): SettlementEntry {
  return {
    id: String(wire.id),
    uniqueId: wire.uniqueId,
    settlementType: settlementTypeOf[wire.settlementType] ?? "other",
    change: wire.change,
    // The ORDER's running position (the-log-keeps-an-order-balance-and-a-shop-balance) — set on every order row, the
    // only rows this panel reads; unset only on a shop entry.
    balance: wire.orderBalance ?? 0,
    sourceType: sourceTypeOf[wire.sourceType] ?? "importer",
    // ⚠ The id, not a name. Resolving it needs user_service, and a ledger does not read another
    // service's tables (HARD RULE 3) — the screen looks it up where it already lists people.
    actorName: wire.actorName || String(wire.actorId),
    isOverride: wire.isOverride,
    occurredOn: wire.occurredOn,
    postedOn: wire.postedOn,
    reversesId: wire.reversesId === 0n ? undefined : String(wire.reversesId),
    note: wire.note || undefined,
  };
}

/**
 * ⚠ `orderRef`, `shopName`, `teamName` and `goods_cost` are NOT on the wire and cannot be — settlement
 * never learns the marketplace's reference, and the names and cost live in selling_service.
 *
 * So they are filled from what the CALLER already has. The panel is mounted on the order detail page,
 * which holds all four. The LIST (the-settlement-list-reads-each-orders-ref-and-shop) fills the ref and the shop's name
 * through `settlementListKnown` below — the ref asked of selling once per page, the name from the team's shop list — and
 * until the ref arrives (or when its read failed) a row shows the order id, as a row with nothing known does.
 */
export function settlementFromWire(
  wire: WireOrderSettlement,
  known: Partial<Pick<OrderSettlement, "orderRef" | "shopName" | "teamName" | "goodsCost">> = {},
  entries: SettlementEntry[] = [],
): OrderSettlement {
  return {
    orderId: wire.orderId,
    orderRef: known.orderRef ?? String(wire.orderId),
    shopId: wire.shopId,
    shopName: known.shopName ?? "",
    teamName: known.teamName ?? "",
    initialTotal: wire.initialTotal,
    deductionTotal: wire.deductionTotal,
    lastBalance: wire.lastBalance,
    goodsCost: known.goodsCost ?? 0,
    entries,
  };
}

/**
 * WHAT THE SETTLEMENT LIST KNOWS OF ITS PAGE'S ORDERS beyond settlement's rows
 * (the-settlement-list-reads-each-orders-ref-and-shop), read fresh on every load — never a copy settlement keeps:
 *
 *   refs        each order's marketplace ref, from selling's OrderRefsByIds for the page — `undefined` while that read
 *               runs or after it failed, and an order it did not answer stays unknown too
 *   shopNames   the team's shops by id — the lists the page's shop filter (ShopSelect) already reads
 */
export interface SettlementListNames {
  refs?: ReadonlyMap<bigint, string>;
  shopNames?: ReadonlyMap<bigint, string>;
}

/**
 * One list row's `known`, for `settlementFromWire`. A ref the read answered is the row's ref — TRIMMED, and "" for an
 * order with none, which the row then draws as the order list's own row does (`OrderRefNone`); an unknown ref is left
 * out, so the row keeps its order id. A shop missing from the team's list names nothing: its line stays empty.
 */
export function settlementListKnown(
  wire: Pick<WireOrderSettlement, "orderId" | "shopId">,
  names: SettlementListNames,
): Partial<Pick<OrderSettlement, "orderRef" | "shopName">> {
  const ref = names.refs?.get(wire.orderId);
  const shopName = names.shopNames?.get(wire.shopId);

  return {
    ...(ref === undefined ? {} : { orderRef: ref.trim() }),
    ...(shopName === undefined ? {} : { shopName }),
  };
}

/** The list's map-slice, back into the order `ids` established — each row named by what the list knows. */
export function settlementsFromList(
  items: OrderSettlementListResponseItem[],
  ids: bigint[],
  names: SettlementListNames = {},
): OrderSettlement[] {
  const byId = new Map<bigint, WireOrderSettlement>();

  for (const item of items) {
    if (item.d.case === "settlement") {
      for (const [id, row] of Object.entries(item.d.value.mapData)) {
        byId.set(BigInt(id), row);
      }
    }
  }

  // `ids` carries the SORT. Rebuilding from the map's own key order would silently discard the
  // ranking the list screen exists for.
  return ids.flatMap((id) => {
    const row = byId.get(id);

    return row ? [settlementFromWire(row, settlementListKnown(row, names))] : [];
  });
}
