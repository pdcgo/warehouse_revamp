// The Connect transport Storybook runs against — an IN-PROCESS fake, no network, no Go server.
//
// ⚠ This module REPLACES `src/transport.ts` when Storybook (or the story test run) builds the app.
// The swap is done by stubTransportPlugin.ts, and it works because `src/transport.ts` has exactly
// ONE importer — `src/api/clients.ts`. Every one of the ~106 modules that reads a client therefore
// gets the fake without knowing it, and no component needs a Storybook-only prop or provider.
//
// Stubbing at the TRANSPORT is deliberate, rather than mocking each hook:
//
//   - the component under test runs its REAL query hook, its real adapter and its real loading and
//     error states, so a story exercises the same code path production does;
//   - the columnar list envelope (`items`/`ids`) is built here once, so a change to that contract
//     breaks the fixtures loudly instead of silently diverging from the server;
//   - a method nobody stubbed throws `unimplemented`, which surfaces in the story as a visible error
//     rather than an empty dropdown that looks like a styling bug.

import { Code, ConnectError, createRouterTransport } from "@connectrpc/connect";
import { expenseRefusal, liabilityRefusal } from "./refusalStub";

import { CategoryService } from "../src/gen/warehouse/category/v1/category_pb";
import { DocumentResourceType, DocumentService } from "../src/gen/warehouse/document/v1/document_pb";
import { ExpenseKind, ExpenseService } from "../src/gen/warehouse/expense/v1/expense_pb";
import { InventoryService } from "../src/gen/warehouse/inventory/v1/inventory_pb";
import { RackService } from "../src/gen/warehouse/inventory/v1/rack_pb";
import { ProductService, ProductStatus } from "../src/gen/warehouse/product/v1/product_pb";
import { BundleService } from "../src/gen/warehouse/product/v1/bundle_pb";
import { productsNow } from "./productScenario";
import { bundleService } from "./bundleStub";
import { sellingRefusal } from "./refusalStub";
import { SupplierService } from "../src/gen/warehouse/supplier/v1/supplier_pb";
import { SupplierChannelService } from "../src/gen/warehouse/supplier/v1/supplier_channel_pb";
import { SupplierAnalyticService } from "../src/gen/warehouse/supplier/v1/supplier_analytic_pb";
import { OrderAnalyticService } from "../src/gen/warehouse/selling/v1/order_analytic_pb";
import { RegionLevel, RegionService } from "../src/gen/warehouse/region/v1/region_pb";
import {
  LiabilityCreditState,
  LiabilityLogDirection,
  LiabilityPaymentService,
  LiabilityPaymentSide,
  LiabilityService,
  LiabilitySourceType,
  LiabilityTermsService,
} from "../src/gen/warehouse/liability/v1/liability_pb";
import {
  liabilityListCalls,
  liabilityPairScenario,
  liabilityPaymentScenario,
  resetLiabilityListCalls,
} from "./liabilityScenario";
import { firstDayOfBucket, resetStatementCalls, statementAsks, statementCalls } from "./statementScenario";
import { financialAccounts } from "./financialAccountFixtures";
import { GroupType } from "../src/gen/warehouse/analytic_base/v1/analytic_pb";
import { OrderDraftService } from "../src/gen/warehouse/selling/v1/order_draft_pb";
import type { OrderDraft } from "../src/gen/warehouse/selling/v1/order_draft_pb";
import { draftGaps } from "../src/features/orderDrafts/draftReadiness";
import {
  OrderDateField,
  OrderImportLogLevel,
  OrderLabelReason,
  OrderService,
  OrderStatus,
  OrderTimelineFrom,
} from "../src/gen/warehouse/selling/v1/order_pb";
import { ShopService } from "../src/gen/warehouse/selling/v1/selling_pb";
import { ShipmentChannelService } from "../src/gen/warehouse/shipment/v1/shipment_pb";
import { ReceiptCheckResult, ReceiptService } from "../src/gen/warehouse/shipment/v1/receipt_pb";
import { ShipmentTrackingService } from "../src/gen/warehouse/shipment/v1/tracking_pb";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { TeamRowSort, TeamService, TeamType } from "../src/gen/warehouse/team/v1/team_pb";
import { Role } from "../src/gen/warehouse/role_base/v1/role_pb";
import { AuthService, UserService } from "../src/gen/warehouse/user/v1/user_pb";
import { CommonSortType } from "../src/gen/warehouse/common/v1/list_pb";
import { SettlementAnalyticService } from "../src/gen/warehouse/settlement/v1/settlement_analytic_pb";
import {
  SettlementService,
  SettlementWriteService,
  SettlementType as WireSettlementType,
  SourceType as WireSourceType,
} from "../src/gen/warehouse/settlement/v1/settlement_pb";
import { shopEntrySettlementPost, shopSettlementEntryList } from "./shopEntriesStub";
import * as settlementFixtures from "../src/pages/order-settlement/fixtures";
import { settlementScenario } from "./settlementScenario";
import {
  EXTENSION_SYNC_IMPORT,
  EXTENSION_SYNC_LINES,
  resetSettlementImportScenario,
  settlementImportScenario,
} from "./settlementImportScenario";
import {
  ADMIN_TEAM,
  labelScanScenario,
  orderExportScenario,
  orderImportScenario,
  orderCreateScenario,
  orderKeyScenario,
  orderStatScenario,
  orderDraftListScenario,
  receiptCheckScenario,
  receiptUpdateScenario,
  orderLabelScenario,
  returnAcceptScenario,
  sessionScenario,
  statusChangeScenario,
  takeRefusalScenario,
  teamCreateScenario,
} from "./sessionScenario";
import { OrderTransactionRefusalReason } from "../src/gen/warehouse/inventory/v1/order_transaction_pb";
import { inventoryRefusal } from "./refusalStub";
import { userStub } from "./userStub";
import { FinancialAccountService } from "../src/gen/warehouse/financial_account/v1/financial_account_pb";
import { FinancialAccountAnalyticService } from "../src/gen/warehouse/financial_account/v1/financial_account_analytic_pb";
import { FinancialReportService } from "../src/gen/warehouse/financial_report/v1/financial_report_pb";
import { financialReportService } from "./financialReportStub";
import { financialAccountAnalyticService, financialAccountService } from "./financialAccountStub";
import { supplierAnalyticService, supplierChannelService, supplierService } from "./supplierStub";
import { orderAnalyticService } from "./orderAnalyticStub";
import { InventoryAnalyticService } from "../src/gen/warehouse/inventory/v1/inventory_analytic_pb";
import { inventoryAnalyticService } from "./inventoryAnalyticStub";
import { ExpenseAnalyticService } from "../src/gen/warehouse/expense/v1/expense_analytic_pb";
import { expenseAnalyticService } from "./expenseAnalyticStub";
import { LiabilityAnalyticService } from "../src/gen/warehouse/liability/v1/liability_analytic_pb";
import { liabilityAnalyticService } from "./liabilityAnalyticStub";
import { settlementAnalyticService } from "./settlementAnalyticStub";
import { documentRefusal, settlementRefusal, shipmentRefusal } from "./refusalStub";
import { shopService } from "./shopStub";
import { categoryService } from "./categoryStub";
import {
  discoverStockByIds,
  discoverStockHistory,
  orderActivityStat,
  orderProductActivityByIds,
  ownerBatchList,
  ownerCostLayerList,
  ownerStockHistory,
  ownerStockSample,
  ownerStockStat,
  productDailyMoves,
  productService,
  productSupplierGoods,
  shelfSample,
} from "./productStub";
import { restockRequestService } from "./restockStub";
import { resetUploadScenario, uploadScenario } from "./uploadScenario";
import { batchStubService } from "./batchStub";
import { batchRevalue } from "./batchPriceStub";
import { RestockRequestService } from "../src/gen/warehouse/inventory/v1/restock_request_pb";
import { warehouseTransferService } from "./warehouseTransferStub";
import { customShipmentPickLocations, customShipmentService } from "./customShipmentStub";
import { CustomShipmentService } from "../src/gen/warehouse/inventory/v1/custom_shipment_pb";
import { opnameService } from "./opnameStub";
import { OpnameService } from "../src/gen/warehouse/inventory/v1/opname_pb";
import { batchList, foundOrderNotesOf, foundRequestService, stockAdjust } from "./foundRequestStub";
import { expenseService } from "./expenseStub";
import { warehouseProductSearch } from "./warehouseProductSearchStub";
import { warehouseStockList } from "./warehouseStockListStub";
import { productReprintList, productReprintRecord } from "./productReprintStub";
import { productTagService } from "./productTagStub";
import { productCodeService } from "./productCodeStub";
import { teamCodeService } from "./teamCodeStub";
import { teamMarkService } from "./teamMarkStub";
import { FoundRequestService } from "../src/gen/warehouse/inventory/v1/found_request_pb";
import { rackAdjusted, rackService } from "./rackStub";
import { returnConfigurationService } from "./returnConfigurationStub";
import { orderReturnAccept, orderStatusChange, readsOrder, returnLabelsOf, scenarioStatus } from "./returnAcceptStub";
// Cetak ulang label's two stamps and the server's rule over them (a-changed-label-asks-the-warehouse-to-reprint).
import {
  labelPrintedAtOf,
  reprintLabelOf,
  reprintLabelScenario,
  resetReprintLabels,
  stampChanged,
  stampPrinted,
} from "./reprintLabelScenario";
import {
  carriesAnyTag,
  createTag as createOrderTag,
  deleteTag as deleteOrderTag,
  listTags,
  manageTags,
  orderTagScenario,
  refuseUnlessRole as refuseOrderTagRole,
  renameTag as renameOrderTag,
  resetOrderTagScenario,
  setTag as setOrderTag,
  tagsOnWire,
} from "./orderTagScenario";
import { OrderTagType } from "../src/gen/warehouse/selling/v1/order_tag_pb";
import { orderShopUpdate, resetOrderShopFixes, shopFixNotesOf, shopOf } from "./orderShopStub";
import { orderPickLines, stockPickLocations as stockPickLocationsOf } from "./bulkPickStub";
import { orderPrintByIds } from "./orderPrintStub";
import { orderRefsByIds, orderSettlementList } from "./settlementListStub";
import { orderByExternalRefs, orderDraftByExternalRefs } from "./duplicateRefStub";
import { recordTrackingLinkSave, resetTrackingLinkScenario, storyLinkOf } from "./trackingLinkStub";
import {
  checkedBiteshipCode,
  resetTrackingScenario,
  seededBiteshipCodes,
  storyTrackingAnswer,
} from "./shipmentTrackingStub";
import { trackingLinkProblem } from "../src/features/shipment/trackingLink";
import { orderAnswerInterceptor, refuseOrderCreateIfScripted } from "./orderAnswerStub";
import { warehouseFeeService } from "./warehouseFeeStub";
import { warehouseInfoService } from "./warehouseInfoStub";
import { AppService } from "../src/gen/warehouse/app/v1/app_pb";
import { appService, recordAppFile, recordAppIcon } from "./appStub";
import { agentService } from "./agentStub";
import { NotificationService } from "../src/gen/warehouse/notification/v1/notification_pb";
import { notificationService } from "./notificationStub";
import { supplierGoods } from "./supplierGoodsStub";
import { AgentService } from "../src/gen/warehouse/user/v1/agent_pb";
import { WarehouseFeeService } from "../src/gen/warehouse/warehouse/v1/warehouse_fee_pb";
import { WarehouseInfoService } from "../src/gen/warehouse/warehouse/v1/warehouse_info_pb";
import { TeamReturnConfigurationService } from "../src/gen/warehouse/selling/v1/return_configuration_pb";
import { WarehouseTransferService } from "../src/gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { Marketplace } from "../src/gen/warehouse/marketplace/v1/marketplace_pb";
import { SettlementType as ImportSettlementType } from "../src/gen/warehouse/settlement/v1/settlement_pb";
import {
  LogLevel,
  SettlementImporterService,
  UploadedFileLineOutcome,
  UploadedFileLineReason,
  UploadedFileStatus,
} from "../src/gen/warehouse/settlement_importer/v1/settlement_importer_pb";

// The prototype's string unions, back to the wire enums. Same mapping as src/features/settlement,
// kept here rather than imported so the stub never depends on app code it is meant to replace.
const stubSettlementType: Record<string, WireSettlementType> = {
  initial_total: WireSettlementType.INITIAL_TOTAL,
  initial_total_cancel: WireSettlementType.INITIAL_TOTAL_CANCEL,
  fund: WireSettlementType.FUND,
  external_ads_fee: WireSettlementType.EXTERNAL_ADS_FEE,
  affiliate_fee: WireSettlementType.AFFILIATE_FEE,
  marketplace_adjustment: WireSettlementType.MARKETPLACE_ADJUSTMENT,
  other: WireSettlementType.OTHER,
  deduction: WireSettlementType.DEDUCTION,
};

const stubSourceType: Record<string, WireSourceType> = {
  importer: WireSourceType.IMPORTER,
  manual: WireSourceType.MANUAL,
  order: WireSourceType.ORDER,
};

import {
  settlementImportLines,
  settlementImports,
  shipmentChannels,
  dayKey,
  drawFrom,
  expenseDays,
  orderDetailFor,
  orderDraftDetailFor,
  orderDraftItems,
  orderDrafts,
  regionMatchFor,
  STATUS_OFFSET,
  orders,
  productCosts,
  products,
  regionTree,
  regions,
  liabilityDays,
  shops,
  liabilityCredits,
  liabilityEntries,
  liabilityPayments,
  liabilityPositions,
  liabilityPaymentRequests,
  liabilityTerms,
  liabilityTermsChanges,
  receiptLabel,
  teams,
  type FixtureTeam,
  users,
  warehouseStock,
} from "./fixtures";

// ── The list envelope ───────────────────────────────────────────────────────────────────────────
//
// Every governed List RPC answers in the guideline's COLUMNAR shape: one slice per requested data
// type, each a map keyed by id, plus a separate `ids` array carrying the ORDER. Rebuilding it here
// (rather than returning a flat array) is what makes the adapters under features/*/adapt.ts run for
// real in a story.
type Row = { id: bigint };

function columnar<C extends string, R extends Row>(slice: C, rows: R[]) {
  const mapData: Record<string, R> = {};
  for (const row of rows) {
    mapData[row.id.toString()] = row;
  }

  return {
    items: [{ d: { case: slice, value: { mapData } } }],
    ids: rows.map((r) => r.id),
    pageInfo: { currentPage: 1, totalPage: 1, totalItems: BigInt(rows.length) },
  };
}

// The same envelope, PAGED — it honours the request's page rather than claiming one page of
// everything. A screen's pager reads `totalItems`, so a stub that always answers "1 of 1" would make
// every pagination rule untestable and, worse, make a page-turn look like it worked.
type PageReq = { page?: bigint; limit?: bigint } | undefined;

function pagedColumnar<C extends string, R extends Row>(slice: C, rows: R[], page: PageReq) {
  const limit = Number(page?.limit ?? 20n) || 20;
  const current = Number(page?.page ?? 1n) || 1;
  const window = rows.slice((current - 1) * limit, current * limit);

  const mapData: Record<string, R> = {};
  for (const row of window) {
    mapData[row.id.toString()] = row;
  }

  return {
    items: [{ d: { case: slice, value: { mapData } } }],
    ids: window.map((r) => r.id),
    pageInfo: {
      currentPage: current,
      totalPage: Math.max(1, Math.ceil(rows.length / limit)),
      // The WHOLE filtered set, not the window — that is what the pager counts.
      totalItems: BigInt(rows.length),
    },
  };
}

// The same envelope for a slice keyed by something OTHER than `id`.
//
// ⚠ The liability POSITION and TERMS slices are keyed by `counterparty_id`, and `0` is a real key
// there — the creditor's default row. So this cannot reuse `pagedColumnar`, which assumes `row.id`,
// and it must not treat a 0 key as missing.
function pagedColumnarBy<C extends string, R>(
  slice: C,
  rows: R[],
  keyOf: (row: R) => bigint,
  page: PageReq,
) {
  const limit = Number(page?.limit ?? 20n) || 20;
  const current = Number(page?.page ?? 1n) || 1;
  const window = rows.slice((current - 1) * limit, current * limit);

  const mapData: Record<string, R> = {};
  for (const row of window) {
    mapData[keyOf(row).toString()] = row;
  }

  return {
    items: [{ d: { case: slice, value: { mapData } } }],
    ids: window.map(keyOf),
    pageInfo: {
      currentPage: current,
      totalPage: Math.max(1, Math.ceil(rows.length / limit)),
      totalItems: BigInt(rows.length),
    },
  };
}

// The terms table is WRITEABLE in the stub, so a story can set a limit and see the row change — the
// whole point of the screen is the write, and echoing the request back would test the dialog without
// testing that anything landed.
//
// ⚠ MODULE STATE SURVIVES BETWEEN STORIES in one browser tab, so preview.tsx resets it in
// `beforeEach`. Without that, a story that freezes a team decides what every later story renders.
type StubTerms = (typeof liabilityTerms)[number];
let termsTable: StubTerms[] = [...liabilityTerms];

// The payments the stub serves — WRITEABLE, because recording, accepting and rejecting one change it.
// Reset per story.
let paymentsTable = liabilityPayments.map((p) => ({ ...p }));
let nextPaymentId = 700n;

// The positions — WRITEABLE too, because ACCEPTING a payment moves one. Signed from team 11's side,
// like the fixture. Reset with the payments, since only a payment's acceptance writes it.
let positionsTable = liabilityPositions.map((p) => ({ ...p }));

// The open payment requests — WRITEABLE: Request Payment adds or replaces one, and a payment recorded by the debtor
// clears it, as the server does. Reset with the payments.
let paymentRequestsTable = liabilityPaymentRequests.map((r) => ({ ...r }));

// The positions as TEAM `teamId` sees them. The table is signed from team 11's side; any other team sees its one pair
// with 11, mirrored — so a debtor's story reads what it owes Gudang Pusat. Each row carries the pair's open request.
// THE PAIR LEDGER FROM THE ASKING TEAM'S SIDE. The fixture is Gudang Pusat's (11) legs; a debtor reading its pair with
// 11 gets the MIRRORED legs — every amount and running balance with the sign turned, as the server's two mirrored rows
// are — so the debtor's Payable tab carries what it owes instead of drawing empty.
function ledgerFor(teamId: bigint, counterpartyId: bigint) {
  if (teamId !== 11n && counterpartyId === 11n) {
    return liabilityEntries
      .filter((e) => e.counterpartyId === teamId)
      .map((e) => ({ ...e, teamId, counterpartyId: 11n, amount: -e.amount, balanceAfter: -e.balanceAfter }));
  }

  // A pair without Gudang Pusat has no ledger in the fixtures — never another pair's legs (Kenanga reading Melati is
  // square: nothing ever moved between them).
  if (teamId !== 11n) {
    return [];
  }

  return liabilityEntries.filter((e) => e.counterpartyId === counterpartyId);
}

function positionsFor(teamId: bigint) {
  // A story's own pairs for this team when it set them (liabilityPairScenario) — else Gudang Pusat's, or their mirror.
  const own = liabilityPairScenario.positionsOf[teamId.toString()];
  const rows = own
    ? own.map((p) => ({ ...p }))
    : teamId === 11n
      ? positionsTable
      : positionsTable
          .filter((p) => p.counterpartyId === teamId)
          .map((p) => ({ ...p, counterpartyId: 11n, balance: -p.balance, awaitingConfirmation: 0 }));

  return rows.map((p) => ({
    ...p,
    paymentRequest: paymentRequestsTable.find(
      (r) =>
        (r.creditorTeamId === teamId && r.debtorTeamId === p.counterpartyId) ||
        (r.debtorTeamId === teamId && r.creditorTeamId === p.counterpartyId),
    ),
  }));
}

// The shipment channel table — WRITEABLE, because create, edit, delete and restore are the screen. The
// rows carry real timestamps so the Updated column moves when a write lands. Reset per story.
//
// THE TRACKING LINK (`tracking_url`): a seeded row carries none of its own (`trackingUrl` undefined) and is served the
// link its story gave it (`trackingLinksForStory`, trackingLinkStub.ts — none by default); a Create or Update writes the
// row's own, "" included, under the server's rule (shipment_v1 tracking_url.go — the same `trackingLinkProblem`).
type StubChannel = (typeof shipmentChannels)[number] & {
  createdAt: ReturnType<typeof timestampFromDate>;
  updatedAt: ReturnType<typeof timestampFromDate>;
  trackingUrl?: string;
  // The code Biteship knows the courier by — seeded as shipment 00004 does (shipmentTrackingStub.ts), written by Create
  // and Update under the server's rule; "" = not tracked.
  biteshipCourierCode: string;
};
const channelSeedDate = new Date("2026-09-01T09:00:00+07:00");
const seedChannels = (): StubChannel[] =>
  shipmentChannels.map((c) => ({
    ...c,
    createdAt: timestampFromDate(channelSeedDate),
    updatedAt: timestampFromDate(channelSeedDate),
    biteshipCourierCode: seededBiteshipCodes[c.code] ?? "",
  }));
let channelTable: StubChannel[] = seedChannels();

export function resetShipmentChannels() {
  channelTable = seedChannels();
  resetTrackingLinkScenario();
  // …and the tracking a story gave its resis (shipmentTrackingStub.ts): off again — the pages read as before tracking.
  resetTrackingScenario();
}

/** A channel as the server answers it — with its tracking link (its own once written, else its story's). */
function servedChannel(row: StubChannel): StubChannel {
  return { ...row, trackingUrl: row.trackingUrl ?? storyLinkOf(row.id) };
}

// The server's refusals of a link, word for word (shipment_v1 tracking_url.go) — the form refuses the same first.
const trackingRefusal = {
  notHttps: "the tracking link must start with https://",
  noResi: "the tracking link must hold {resi} where the resi goes",
  notAUrl: "the tracking link is not a web address",
} as const;

// …each reason its own ShipmentServiceError case, as the server sends it.
const trackingRefusalCase = {
  notHttps: "trackingUrlNotHttps",
  noResi: "trackingUrlNoResi",
  notAUrl: "trackingUrlNotWebAddress",
} as const;

function checkedTrackingUrl(raw: string): string {
  const link = raw.trim();
  const problem = trackingLinkProblem(link);
  if (problem !== null) {
    throw shipmentRefusal(trackingRefusal[problem], Code.InvalidArgument, { case: trackingRefusalCase[problem], value: {} });
  }
  return link;
}

// THE NOTES WRITTEN IN A STORY (a-note-is-a-timeline-row) — WRITEABLE, because Add Note is the screen. Kept beside
// the fixtures rather than in them: `orderDetailFor` rebuilds an order on every read, and `orderDetail` appends the
// rows written here to its timeline, so the refetch after a write shows the new note. Reset per story, or a note
// added in one story would be in every later one.
type StubNoteLog = { id: bigint; status: OrderStatus; note: string; from: OrderTimelineFrom; actorId: bigint; createdAtUnix: bigint };
let writtenNotes = new Map<string, StubNoteLog[]>();
let nextNoteLogId = 9_000n;

export function resetOrderNotes() {
  writtenNotes = new Map();
  nextNoteLogId = 9_000n;
  // …and the shops a story fixed, with their note rows (orderShopStub.ts).
  resetOrderShopFixes();
  // …and Cetak ulang label's prints and changes (reprintLabelScenario.ts), which a print or an Edit Resi writes.
  resetReprintLabels();
  // …and the order tags a story made, renamed, deleted, put on or took off (orderTagScenario.ts).
  resetOrderTagScenario();
}

// AN ORDER'S TWO SIDES — the selling team that placed it and the warehouse that ships it — are the ones that tag it
// (the-order-tags-prototype-is-accepted); any other caller, a return warehouse that does not ship it included, is
/** selling_service's order_not_found, as the server refuses a missing order (or one that is not the caller's). */
const orderNotFound = () => sellingRefusal("order not found", Code.NotFound, { case: "orderNotFound", value: {} });

// NotFound, as the server's `id = ? AND (team_id = ? OR warehouse_id = ?)`.
function onOrderSide(teamId: bigint, orderId: bigint) {
  const order = orderDetailFor(orderId);
  if (!order || (order.teamId !== teamId && order.warehouseId !== teamId)) {
    throw orderNotFound();
  }
}

function channelById(id: bigint): StubChannel {
  const row = channelTable.find((c) => c.id === id);
  if (!row) throw shipmentRefusal(`shipment channel ${id} not found`, Code.NotFound, { case: "channelNotFound", value: {} });
  return row;
}

// THE TAKE'S REFUSAL, as selling passes it through (takeRefusalScenario): FailedPrecondition with the take's own message
// and InventoryServiceError's order_transaction_refused case — the shape the order form decodes to name the reason and
// the lines.
// THE ORDER'S KEY, checked FIRST as the server checks it (the-order-refuses-a-used-key; ⚠ #10 Q9/Q10 defaults): required
// and never `order:…` (InvalidArgument), and a key an order already holds is refused AlreadyExists as inventory's
// order_transaction_refused KEY_USED (a-used-key-reads-as-inventorys-refusal) — before the take. Every key sent is
// recorded (orderKeyScenario.sent).
function refuseOrderKeyIfUsed(key: string) {
  orderKeyScenario.sent.push(key);

  if (key === "") {
    throw new ConnectError("idempotency_key: value length must be at least 1 characters", Code.InvalidArgument);
  }

  if (key.startsWith("order:")) {
    throw sellingRefusal('an idempotency key must not start with "order:" — that shape is reserved', Code.InvalidArgument, {
      case: "orderKeyReserved",
      value: {},
    });
  }

  if (orderKeyScenario.used.includes(key)) {
    throw inventoryRefusal(
      "this idempotency key is already used by another order — submit again to send a new one",
      Code.AlreadyExists,
      { case: "orderTransactionRefused", value: { reason: OrderTransactionRefusalReason.KEY_USED, lines: [] } },
    );
  }
}

function refuseTakeIfScripted() {
  const refusal = takeRefusalScenario.refusal;
  if (!refusal) return;

  const reason = `ORDER_TRANSACTION_REFUSAL_REASON_${OrderTransactionRefusalReason[refusal.reason]}`;

  throw inventoryRefusal(`order transaction refused: ${reason}`, Code.FailedPrecondition, {
    case: "orderTransactionRefused",
    value: { reason: refusal.reason, lines: refusal.lines },
  });
}

// THE ORDER IMPORT'S STREAM, as the server writes it (order_import.go): the reading, the count, one line per order —
// WARN for one not applied — and the tally on the last. The same log for either platform; the request is kept.
async function* orderImportLog(platform: "shopee" | "tiktok", req: { teamId: bigint; shopId: bigint; fileContent: Uint8Array }) {
  orderImportScenario.last = { platform, teamId: req.teamId, shopId: req.shopId, bytes: req.fileContent.length };

  const info = OrderImportLogLevel.INFO;

  yield { level: info, message: "reading Melati Official's order export", step: 0, count: 0 };
  yield { level: info, message: "4 orders in the file", step: 0, count: 4 };
  yield { level: info, message: "moving 1 orders to completed", step: 0, count: 4 };
  yield { level: info, message: "2610201E5F6G7H: shipped → completed (Selesai)", step: 1, count: 4 };
  yield { level: info, message: "2610212N1P2Q3R: shipping → shipped (Sedang Dikirim)", step: 2, count: 4 };
  yield { level: info, message: "2610201A2B3C4D: already completed (Selesai)", step: 3, count: 4 };
  yield { level: OrderImportLogLevel.WARN, message: "2610223W7X8Y9Z: cancelled on the platform (Batal)", step: 4, count: 4 };
  yield {
    level: info,
    message: "done — 2 moved, 1 already there, 1 not applied",
    step: 4,
    count: 4,
    tally: { moved: 2, alreadyThere: 1, notApplied: 1 },
  };
}

export function resetLiabilityTerms() {
  termsTable = [...liabilityTerms];
}

// ONE CREDITOR'S STANDING TOWARD ONE DEBTOR, as LiabilityCreditByIds reads it (the-debtor-sees-the-limits-set-on-it).
//
// Gudang Pusat (11) is read off the WRITEABLE terms and positions — the pair row, else its default row, else unlimited,
// as the server's precedence goes — so a story that changes 11's terms sees the debtor's side change with it. Every
// other creditor is `liabilityCredits`. Nothing found is unlimited and owed nothing, as the server answers a pair that
// never traded.
function creditStanding(debtor: bigint, creditor: bigint): { creditLimit?: number; debt: number } {
  if (creditor === 11n) {
    const terms =
      termsTable.find((x) => x.teamId === creditor && x.counterpartyId === debtor) ??
      termsTable.find((x) => x.teamId === creditor && x.counterpartyId === 0n);
    // Signed from 11's side: positive = the debtor owes 11. Being owed is not debt.
    const balance = positionsTable.find((p) => p.counterpartyId === debtor)?.balance ?? 0;

    return { creditLimit: terms?.creditLimit, debt: balance > 0 ? balance : 0 };
  }

  const row = liabilityCredits.find((c) => c.debtorTeamId === debtor && c.creditorTeamId === creditor);

  return { creditLimit: row?.creditLimit, debt: row?.debt ?? 0 };
}

// The server's state, at its thresholds: AT_LIMIT on `debt >= limit` (the create's refusal), NEAR from 80%.
function creditStateOf(limit: number | undefined, debt: number): LiabilityCreditState {
  if (limit === undefined) return LiabilityCreditState.OK;
  if (debt >= limit) return LiabilityCreditState.AT_LIMIT;
  if (debt * 5 >= limit * 4) return LiabilityCreditState.NEAR;
  return LiabilityCreditState.OK;
}


// THE TEAM BALANCE LISTS' FILTERS, AS THE SERVER APPLIES THEM — before the page (backlog #34). Each request is recorded
// in liabilityScenario.ts so a story's play() can assert the screen SENT the filter rather than narrowing what loaded.
// A unix instant's JAKARTA day, `yyyy-mm-dd` (the-liability-day-is-the-jakarta-day) — what a list's from / to compare.
function jakartaDayOf(unix: bigint): string {
  return new Date((Number(unix) + 7 * 3600) * 1000).toISOString().slice(0, 10);
}

// Inside an inclusive `from` / `to` of Jakarta days; "" leaves that end open.
function inLiabilityPeriod(unix: bigint, filter: { from?: string; to?: string } | undefined): boolean {
  const day = jakartaDayOf(unix);
  if (filter?.from && day < filter.from) return false;
  if (filter?.to && day > filter.to) return false;
  return true;
}

// ⚠ SAME REASON, AND A DEEP COPY. `liabilityPaymentReject` writes `status` and `reason` onto the row
// itself, so a shallow spread of the array would still hand the next story the mutated object — and
// a claim another story already refused would render as terminal, making "there is a Reject button"
// depend on which story ran first.
// A story's payment statuses (liabilityPaymentScenario), applied on the first payment call after its `beforeEach` set
// them and then emptied — so a creditor's story can open on a claim its payer already cancelled.
function applyPaymentScenario() {
  for (const [id, status] of Object.entries(liabilityPaymentScenario.statusOf)) {
    const row = paymentsTable.find((p) => p.id === BigInt(id));
    if (row) {
      row.status = status;
    }
  }
  liabilityPaymentScenario.statusOf = {};
  // A story's payments between OTHER pairs (Kewajiban ▸ Pembayaran's every-team list), added once and then emptied.
  for (const extra of liabilityPaymentScenario.extra) {
    if (!paymentsTable.some((p) => p.id === extra.id)) {
      paymentsTable.push({ ...extra, documentIds: [...extra.documentIds] });
    }
  }
  liabilityPaymentScenario.extra = [];
}

export function resetLiabilityPayments() {
  paymentsTable = liabilityPayments.map((p) => ({ ...p }));
  nextPaymentId = 700n;
  positionsTable = liabilityPositions.map((p) => ({ ...p }));
  paymentRequestsTable = liabilityPaymentRequests.map((r) => ({ ...r }));
  resetLiabilityListCalls();
  resetStatementCalls();
}

// *PAID FROM* BY NAME AND NUMBER — as LiabilityPaymentList fills them from financial_account_service (the creditor cannot
// read the payer's accounts itself): the fixture account `from_account_id` names, or empty when it is 0 or not found. A
// story's row that names its own (an account the fixtures do not hold) keeps it.
function withPaidFrom<P extends { fromAccountId: bigint; fromAccountName?: string; fromAccountNumber?: string }>(p: P): P {
  if (p.fromAccountName !== undefined) {
    return p;
  }
  const account = p.fromAccountId > 0n ? financialAccounts.find((a) => a.id === p.fromAccountId) : undefined;

  return { ...p, fromAccountName: account?.name ?? "", fromAccountNumber: account?.accountNumber ?? "" };
}

// WHO DECIDED IT, AND WHEN — every decision stamps it (accept, reject, cancel); the stub's person is #1, as for a record.
function stampDecision(row: { decidedBy?: bigint; decidedAtUnix?: bigint; decidedIsOverride?: boolean }) {
  row.decidedBy = 1n;
  row.decidedAtUnix = BigInt(Math.floor(Date.now() / 1000));
  row.decidedIsOverride = false;
}

// ── The settlement importer — a statement in, rows posted, the import streamed ─────────────────────
//
// The file list and each file's rows are WRITEABLE: an import started in a story adds its row and its
// lines, so the list and the file's page show what the dialog just did. Reset per story.
type StubImport = (typeof settlementImports)[number];
type StubImportLine = (typeof settlementImportLines)[number];

const seedImports = (): StubImport[] => settlementImports.map((f) => ({ ...f, tally: { ...f.tally } }));
let importsTable: StubImport[] = seedImports();
let importLinesTable: StubImportLine[] = [...settlementImportLines];
let nextImportId = 950n;
let nextImportLineId = 99_000n;


export function resetSettlementImports() {
  importsTable = seedImports();
  importLinesTable = [...settlementImportLines];
  nextImportId = 950n;
  nextImportLineId = 99_000n;
  resetSettlementImportScenario();
}

// With `settlementImportScenario.extensionSync`, the team's list also holds one EXTENSION sync, newest first, and its
// lines (the-extension-syncs-shopee-wallet-transactions) — read at call time, so a story's beforeEach can turn it on.
const importsNow = (): StubImport[] =>
  settlementImportScenario.extensionSync ? [{ ...EXTENSION_SYNC_IMPORT, tally: { ...EXTENSION_SYNC_IMPORT.tally } }, ...importsTable] : importsTable;
const importLinesNow = (): StubImportLine[] =>
  settlementImportScenario.extensionSync ? [...EXTENSION_SYNC_LINES, ...importLinesTable] : importLinesTable;

type ImportMessage = { level: LogLevel; message: string; step?: number; count?: number; file?: StubImport };

type StubRow = {
  sheet: string;
  orderRef: string;
  platformType: string;
  settlementType: ImportSettlementType;
  /** A double since settlement_importer 00004 (every-ledger-moves-to-double-rounded-when-frozen). */
  change: number;
  outcome: UploadedFileLineOutcome;
  reason: UploadedFileLineReason;
  level: LogLevel;
  text: string;
};

const posted = (sheet: string, orderRef: string, platformType: string, change: number, type = ImportSettlementType.FUND): StubRow => ({
  sheet,
  orderRef,
  platformType,
  settlementType: type,
  change,
  outcome: UploadedFileLineOutcome.POSTED,
  reason: UploadedFileLineReason.UNSPECIFIED,
  level: LogLevel.INFO,
  text: `${platformType} ${orderRef} — posted`,
});

// The rows a stub statement yields. One is a type nobody mapped (held), one names an order that does
// not exist (posted to the shop), one must not post (skipped); TikTok's first order carries an affiliate
// commission, which posts as its own row (tiktok-affiliate-commission-posts-as-affiliate-fee).
function stubImportRows(platform: Marketplace): StubRow[] {
  if (platform === Marketplace.TIKTOK) {
    const sheet = "Order details";
    return [
      posted(sheet, "577005550001", "Order", 185_000),
      { ...posted(sheet, "577005550001", "Affiliate commission", -9_250, ImportSettlementType.AFFILIATE_FEE), text: "577005550001 — its affiliate commission, posted as its own row" },
      posted(sheet, "577005550002", "Order", 92_000),
      { sheet, orderRef: "577005550003", platformType: "Seller shipping fee compensation", settlementType: ImportSettlementType.UNSPECIFIED, change: 8_000, outcome: UploadedFileLineOutcome.HELD, reason: UploadedFileLineReason.UNMAPPED_TYPE, level: LogLevel.WARN, text: "type “Seller shipping fee compensation” is not mapped — held" },
      posted(sheet, "577005550004", "Order", 143_500),
      posted(sheet, "577005550005", "Order", 61_000),
      { ...posted(sheet, "577009990000", "Order", 77_000), reason: UploadedFileLineReason.NO_ORDER, level: LogLevel.WARN, text: "no order 577009990000 — posted to the shop" },
      posted(sheet, "577005550006", "Order", 210_000),
      posted(sheet, "577005550007", "Order", 49_900),
      { sheet: "Withdrawal records", orderRef: "", platformType: "Earnings", settlementType: ImportSettlementType.UNSPECIFIED, change: 1_020_400, outcome: UploadedFileLineOutcome.SKIPPED, reason: UploadedFileLineReason.REPEATS_ORDER_DETAILS, level: LogLevel.INFO, text: "Earnings repeat the order rows — skipped" },
      posted(sheet, "577005550008", "Order", 118_000),
      posted(sheet, "577005550009", "Order", 95_000),
    ];
  }

  const sheet = "Rincian Transaksi";
  const income = "Penghasilan dari Pesanan";
  return [
    posted(sheet, "240928AAAA", income, 185_000),
    posted(sheet, "240928BBBB", income, 92_000),
    posted(sheet, "240928CCCC", income, 143_500),
    { sheet, orderRef: "", platformType: "Biaya Program Baru", settlementType: ImportSettlementType.UNSPECIFIED, change: -15_000, outcome: UploadedFileLineOutcome.HELD, reason: UploadedFileLineReason.UNMAPPED_TYPE, level: LogLevel.WARN, text: "type “Biaya Program Baru” is not mapped — held" },
    posted(sheet, "240928DDDD", income, 61_000),
    posted(sheet, "240928EEEE", income, 210_000),
    { ...posted(sheet, "240928WXYZ", income, 77_000), reason: UploadedFileLineReason.NO_ORDER, level: LogLevel.WARN, text: "no order 240928WXYZ — posted to the shop" },
    posted(sheet, "240928FFFF", income, 49_900),
    posted(sheet, "240928GGGG", income, 118_000),
    { sheet, orderRef: "", platformType: "Penarikan Dana", settlementType: ImportSettlementType.UNSPECIFIED, change: -2_500_000, outcome: UploadedFileLineOutcome.SKIPPED, reason: UploadedFileLineReason.FAILED_WITHDRAWAL, level: LogLevel.INFO, text: "a withdrawal that did not succeed — skipped" },
    posted(sheet, "240928HHHH", income, 95_000),
    posted(sheet, "240928IIII", income, 72_500),
  ];
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const snapshot = (f: StubImport): StubImport => ({ ...f, tally: { ...f.tally } });

// ONE import. It runs as its own task and the stream only WATCHES it: when the client goes away the
// generator is abandoned, but the task carries on and the row finishes — the decided behaviour
// (an-import-finishes-whether-anyone-watches), so a story can close the dialog and find the row still going.
function stubImport(
  req: { teamId: bigint; shopId: bigint; fileContent: Uint8Array },
  platform: Marketplace,
): AsyncIterable<ImportMessage> {
  const queue: ImportMessage[] = [];
  let finished = false;
  let wake: (() => void) | null = null;
  const push = (m: ImportMessage) => {
    queue.push(m);
    wake?.();
  };
  const finish = () => {
    finished = true;
    wake?.();
  };

  void (async () => {
    // THE SHOP CHECK — before anything is stored (the-shop-is-checked-before-the-file-is-stored).
    const shop = shops.find((x) => x.id === req.shopId && x.teamId === req.teamId);
    if (!shop) {
      push({ level: LogLevel.ERROR, message: "This shop is not in your team — nothing was stored" });
      return finish();
    }
    if (shop.marketplace !== platform) {
      push({ level: LogLevel.ERROR, message: `${shop.name} is not a ${platform === Marketplace.TIKTOK ? "TikTok" : "Shopee"} shop — nothing was stored` });
      return finish();
    }
    if (settlementImportScenario.noPrimaryCs.has(shop.id)) {
      push({ level: LogLevel.ERROR, message: `${shop.name} has no primary CS — choose a primary CS first` });
      return finish();
    }
    push({ level: LogLevel.INFO, message: `Shop checked — ${shop.name}` });

    const now = timestampFromDate(new Date());
    const id = nextImportId++;
    const file: StubImport = {
      id,
      teamId: req.teamId,
      shopId: shop.id,
      platform,
      documentId: `doc-${id}`,
      contentSha256: "5e1a".repeat(16),
      periodFrom: "",
      periodTo: "",
      status: UploadedFileStatus.RUNNING,
      failure: "",
      tally: { total: 0, posted: 0, existing: 0, held: 0, skipped: 0, postedToShop: 0 },
      createdByUserId: 61n,
      createdAt: now,
      updatedAt: now,
      finishedAt: undefined,
    };
    importsTable = [file, ...importsTable];
    push({ level: LogLevel.INFO, message: `File stored — ${req.fileContent.length.toLocaleString()} bytes`, file: snapshot(file) });
    await sleep(settlementImportScenario.stepMs);

    file.periodFrom = "2026-09-28";
    file.periodTo = "2026-09-28";

    if (settlementImportScenario.wrongShopFile) {
      file.status = UploadedFileStatus.FAILED;
      file.failure = "3 of this file's orders belong to Melati Store — the whole file is refused, nothing was posted";
      file.finishedAt = timestampFromDate(new Date());
      push({ level: LogLevel.ERROR, message: file.failure, file: snapshot(file) });
      return finish();
    }

    const rows = stubImportRows(platform);
    file.tally.total = rows.length;
    push({ level: LogLevel.INFO, message: `Read ${rows.length} rows, 2026-09-28`, count: rows.length, file: snapshot(file) });

    for (const [i, row] of rows.entries()) {
      await sleep(settlementImportScenario.stepMs);

      if (row.outcome === UploadedFileLineOutcome.POSTED) file.tally.posted += 1;
      if (row.outcome === UploadedFileLineOutcome.HELD) file.tally.held += 1;
      if (row.outcome === UploadedFileLineOutcome.SKIPPED) file.tally.skipped += 1;
      if (row.reason === UploadedFileLineReason.NO_ORDER || row.reason === UploadedFileLineReason.SEVERAL_ORDERS) file.tally.postedToShop += 1;
      file.updatedAt = timestampFromDate(new Date());

      // The file's page lists only the rows worth a look — held, skipped, posted to the shop.
      if (row.outcome !== UploadedFileLineOutcome.POSTED || row.reason === UploadedFileLineReason.NO_ORDER || row.reason === UploadedFileLineReason.SEVERAL_ORDERS) {
        importLinesTable.push({
          id: nextImportLineId++,
          uploadedFileId: id,
          sheet: row.sheet,
          orderRef: row.orderRef,
          platformType: row.platformType,
          description: row.platformType,
          settlementType: row.settlementType,
          change: row.change,
          occurredOn: "2026-09-28",
          orderId: 0n,
          outcome: row.outcome,
          reason: row.reason,
          detail: "",
          settlementLogId: 0n,
        });
      }

      push({ level: row.level, message: `Row ${i + 1}: ${row.text}`, step: i + 1, count: rows.length, file: snapshot(file) });
    }

    file.status = UploadedFileStatus.DONE;
    file.finishedAt = timestampFromDate(new Date());
    push({
      level: LogLevel.INFO,
      message: `Done — ${file.tally.posted} posted, ${file.tally.held} held, ${file.tally.skipped} skipped`,
      step: rows.length,
      count: rows.length,
      file: snapshot(file),
    });
    finish();
  })();

  return (async function* () {
    for (;;) {
      if (queue.length > 0) {
        yield queue.shift()!;
        continue;
      }
      if (finished) return;
      await new Promise<void>((resolve) => {
        wake = resolve;
      });
      wake = null;
    }
  })();
}

// ── UPLOADS ──────────────────────────────────────────────────────────────────────────────────────
//
// document_service's two-phase upload — RequestUpload → PUT the bytes to a signed URL → ConfirmUpload
// — end to end, IN-PROCESS. Every attachment in the app goes this way (an order's receipt, a product
// image, a payment proof, a profile or team picture), and without it every one of them ended in a
// toast reading "[unimplemented] … RequestUpload is not implemented".
//
// The middle step is a real `fetch` PUT, which a router transport never sees, so `stubUploads()` (run
// per story from preview.tsx) wraps `window.fetch` for ONE made-up origin and lets everything else
// through. The PUT's body becomes an object URL, so a public image (product, profile, team) comes back
// showing the very picture that was picked, and a private one (receipt, proof) opens it.
const STUB_UPLOAD_ORIGIN = "https://storybook-upload.invalid";

// The answers a story can ask ReceiptCheck for, by the marker's name.
const RECEIPT_STUB_RESULTS: Record<string, ReceiptCheckResult> = {
  unknown_label: ReceiptCheckResult.UNKNOWN_LABEL,
  multiple_labels: ReceiptCheckResult.MULTIPLE_LABELS,
  not_shipping_label: ReceiptCheckResult.NOT_SHIPPING_LABEL,
  unreadable: ReceiptCheckResult.UNREADABLE,
};

interface PendingUpload {
  teamId: bigint;
  resourceType: DocumentResourceType;
  filename: string;
  mimeType: string;
  sizeBytes: bigint;
  // Set by the PUT; a confirm without one is an upload whose bytes never arrived.
  objectUrl?: string;
}

const pendingUploads = new Map<string, PendingUpload>();
// documentId → the object URL its bytes live at, for GetDownloadUrl.
const uploadedDocs = new Map<string, string>();
let uploadSeq = 0;

// The resource types a real Document carries a PUBLIC url for (document.proto). A receipt or a proof is
// private: it has no public url and is opened through GetDownloadUrl instead.
const PUBLIC_DOCUMENTS = new Set([
  DocumentResourceType.PROFILE_PICTURE,
  DocumentResourceType.PRODUCT_IMAGE,
  DocumentResourceType.APP_ICON,
]);

export function stubUploads() {
  for (const url of [...uploadedDocs.values(), ...[...pendingUploads.values()].map((p) => p.objectUrl)]) {
    if (url) URL.revokeObjectURL(url);
  }
  pendingUploads.clear();
  uploadedDocs.clear();
  uploadSeq = 0;
  resetUploadScenario();
  // useDocumentUpload's PUT goes through XHR (for its progress) — the same made-up origin, played below.
  stubXhrUploads();

  // Wrapped ONCE and kept: re-wrapping per story would nest a wrapper around a wrapper each time.
  const w = window as unknown as { __storybookRealFetch?: typeof fetch };
  if (w.__storybookRealFetch) return;

  const real = window.fetch.bind(window);
  w.__storybookRealFetch = real;

  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith(STUB_UPLOAD_ORIGIN + "/")) {
      return real(input, init);
    }

    const pending = pendingUploads.get(url.slice(STUB_UPLOAD_ORIGIN.length + 1));
    if (!pending) {
      return new Response(null, { status: 404, statusText: "Unknown upload token" });
    }

    // A story holding the uploads (uploadScenario.ts): the bytes are still on their way until it lets them through.
    if (uploadScenario.gate) await uploadScenario.gate;

    pending.objectUrl = URL.createObjectURL(init?.body instanceof Blob ? init.body : new Blob([]));
    return new Response(null, { status: 200 });
  }) as typeof fetch;
}

// THE SAME PUT THROUGH XHR (features/documents/useDocumentUpload.ts sends it so — `fetch` reports no upload progress).
// Wrapped ONCE, like fetch: a PUT to the made-up origin reports 40% at once, waits while a story holds the uploads
// (uploadScenario.gate — the uploading state a picture keeps), then 100% and a 200; every other XHR goes through as is.
function stubXhrUploads() {
  const proto = XMLHttpRequest.prototype as XMLHttpRequest & { __storybookStubbed?: boolean };
  if (proto.__storybookStubbed) return;
  proto.__storybookStubbed = true;

  const realOpen = proto.open as (this: XMLHttpRequest, ...args: unknown[]) => void;
  const realSend = proto.send;
  const urls = new WeakMap<XMLHttpRequest, string>();

  proto.open = function (this: XMLHttpRequest, ...args: unknown[]) {
    urls.set(this, String(args[1]));
    realOpen.apply(this, args);
  } as typeof proto.open;

  proto.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
    const url = urls.get(this) ?? "";
    if (!url.startsWith(STUB_UPLOAD_ORIGIN + "/")) return realSend.call(this, body);

    const xhr = this;
    const total = body instanceof Blob ? body.size : 0;
    const progress = (loaded: number) =>
      xhr.upload.dispatchEvent(new ProgressEvent("progress", { lengthComputable: total > 0, loaded, total }));
    const finish = (status: number) => {
      Object.defineProperty(xhr, "status", { configurable: true, value: status });
      Object.defineProperty(xhr, "readyState", { configurable: true, value: 4 });
      xhr.dispatchEvent(new ProgressEvent("load"));
      xhr.dispatchEvent(new ProgressEvent("loadend"));
    };

    void (async () => {
      await Promise.resolve();
      const pending = pendingUploads.get(url.slice(STUB_UPLOAD_ORIGIN.length + 1));
      if (!pending) return finish(404);

      progress(total * 0.4);
      if (uploadScenario.gate) await uploadScenario.gate;
      pending.objectUrl = URL.createObjectURL(body instanceof Blob ? body : new Blob([]));
      progress(total);
      finish(200);
    })();
  };
}

// ByIds answers a map of id → the same slice list, so an anti-join can look one id up directly.
function byIds<C extends string, R extends Row>(slice: C, rows: R[], wanted: bigint[]) {
  const items: Record<string, { items: { d: { case: C; value: { mapData: Record<string, R> } } }[] }> = {};

  for (const id of wanted) {
    const row = rows.find((r) => r.id === id);
    if (!row) continue; // an unknown id is simply ABSENT — never a null row (see the adapters).

    items[id.toString()] = {
      items: [{ d: { case: slice, value: { mapData: { [id.toString()]: row } } } }],
    };
  }

  return { items };
}

// The server-side searches (`filter.q`) match on the fields a person would actually type.
const match = (q: string | undefined, ...fields: string[]) => {
  const needle = (q ?? "").trim().toLowerCase();
  if (!needle) return true;

  return fields.some((f) => f.toLowerCase().includes(needle));
};

// The one warehouse the fixtures describe. Named rather than repeated as `11n`, because stock, HPP
// and the team's default all have to agree about WHICH BUILDING they are talking about — three
// literals is three chances for them to drift apart and for a story to fail with an empty table.
const WAREHOUSE_ID = teams[0]!.id;

// ── The order list's scope and filters, shared by OrderList and OrderStat ───────────────────────
//
// ONE function for both, mirroring the server's one query builder. The stat sits directly above the
// table, so if the two narrowed differently the tab counts would describe a different population
// than the rows under them — and nothing on screen would explain the gap.
type OrderScopeFilter =
  | {
      search?: string;
      shopId?: bigint;
      createdFromUnix?: bigint;
      createdToUnix?: bigint;
      createdByUserId?: bigint;
      // The warehouse's three (the-filter-gains-seller-marketplace-and-courier).
      sellerTeamId?: bigint;
      marketplace?: Marketplace;
      shipmentChannelId?: bigint;
      // The seller list's warehouse filter.
      warehouseId?: bigint;
      // Which date the window reads (the-date-filter-switches-created-or-platform).
      dateField?: OrderDateField;
      // Only orders whose settlement account never opened (a-missing-account-is-found-by-its-opened-at).
      settlementNotOpened?: boolean;
      // Perlu cetak ulang — only the orders marked Cetak ulang label (the-reprint-label-prototype-is-accepted).
      reprintLabel?: boolean;
      // Only orders carrying ANY of these order tags (the-order-tags-prototype-is-accepted).
      tagIds?: bigint[];
    }
  | undefined;

// The status each status date reads (the-order-list-filters-by-seven-dates).
const ENTERED_STATUS: Partial<Record<OrderDateField, OrderStatus>> = {
  [OrderDateField.ENTERED_PROCESSED]: OrderStatus.PROCESSED,
  [OrderDateField.ENTERED_PACKED]: OrderStatus.PACKED,
  [OrderDateField.ENTERED_SHIPPING]: OrderStatus.SHIPPING,
  [OrderDateField.ENTERED_COMPLETED]: OrderStatus.COMPLETED,
  [OrderDateField.ENTERED_RETURN]: OrderStatus.RETURN,
};

// How far along the line each status is — an order further along went through every earlier step.
const LINE_RANK: Partial<Record<OrderStatus, number>> = {
  [OrderStatus.PROCESSED]: 1,
  [OrderStatus.PICKED]: 2,
  [OrderStatus.PACKED]: 3,
  [OrderStatus.SHIPPING]: 4,
  [OrderStatus.SHIPPED]: 5,
  [OrderStatus.PROBLEM]: 6,
  [OrderStatus.LOST]: 6,
  [OrderStatus.COMPLETED]: 7,
  [OrderStatus.RETURN]: 8,
  [OrderStatus.RETURN_COMPLETED]: 9,
};

// WHEN THE ORDER FIRST ENTERED `status` — the server reads its first timeline row into it. A fixture's timeline is its
// detail's rows, and most carry only the placement, so: a row into it if there is one; the order's own status date
// while it holds that status; and for a step it has passed, its placement plus that step's offset. 0 = never entered.
function enteredAt(o: (typeof orders)[number], status: OrderStatus): bigint {
  const rows = (orderDetailFor(o.id)?.timelineLogs ?? []).filter((l) => l.status === status);
  if (rows.length > 0) {
    return rows.reduce((min, l) => (l.createdAtUnix < min ? l.createdAtUnix : min), rows[0]!.createdAtUnix);
  }

  if (o.status === status) return o.statusAtUnix;

  const passed =
    status === OrderStatus.RETURN
      ? o.status === OrderStatus.RETURN_COMPLETED
      : status !== OrderStatus.COMPLETED && (LINE_RANK[o.status] ?? 0) > (LINE_RANK[status] ?? 99);

  // A return already accepted waited before that, never after: a story reads a fixture of any status as accepted, and its
  // own status date is often earlier than the six days a return takes.
  if (passed && status === OrderStatus.RETURN && o.statusAtUnix < o.createdAtUnix + BigInt(STATUS_OFFSET[status] ?? 0)) {
    return (o.createdAtUnix + o.statusAtUnix) / 2n;
  }

  return passed ? o.createdAtUnix + BigInt(STATUS_OFFSET[status] ?? 0) : 0n;
}

// The moment the date window is measured against — the order's creation, the buyer's order on the storefront, or the
// first entry into a status. An order with no such date has nothing to fall inside the window, as on the server.
function windowDate(o: (typeof orders)[number], filter: OrderScopeFilter): bigint {
  const status = filter?.dateField === undefined ? undefined : ENTERED_STATUS[filter.dateField];
  if (status !== undefined) return enteredAt(o, status);

  return filter?.dateField === OrderDateField.PLATFORM_CREATED ? o.platformCreatedAtUnix : o.createdAtUnix;
}

// Free text over the customer's NAME, their PHONE, the marketplace REF, the TRACKING NUMBER and — only
// when the term is ALL DIGITS — the order id, matched WHOLE. Substring-matching the id would make "1"
// select every order, which is neither what the server does nor what somebody quoting an order number means.
function matchOrder(q: string | undefined, o: (typeof orders)[number]): boolean {
  const needle = (q ?? "").trim().toLowerCase();
  if (!needle) return true;

  if (/^\d+$/.test(needle) && o.id.toString() === needle) return true;

  return [o.customerName, o.customerPhone, o.orderExternalRefId ?? "", o.receiptCode].some((f) =>
    f.toLowerCase().includes(needle),
  );
}

// Whether the margin can be taken over this order — the server's `orderMeasurable`: a known cost, a recorded
// marketplace figure and a frozen fee, all three.
function measurable(o: (typeof orders)[number]): boolean {
  return (o.goodsCost ?? 0) > 0 && (o.platformTotal ?? 0) > 0 && o.warehouseFee !== undefined;
}

// The order's units, summed from its lines — what the server's correlated sum reads.
function unitsOf(id: bigint): bigint {
  return BigInt((orderDetailFor(id)?.items ?? []).reduce((n, it) => n + it.quantity, 0));
}

function visibleOrders(teamId: bigint, filter: OrderScopeFilter) {
  return orders
    // The return accept's scenario (returnAcceptStub.ts): a story reads some orders in `return`, then accepted.
    .map(scenarioStatus)
    // The shop a story fixed it to (orderShopStub.ts) — the list's row reads it, and its shop filter matches it, as the
    // server's `orders.shop_id` (an-orders-shop-is-fixed-from-the-list-row); the fixture's otherwise.
    .map((o) => ({ ...o, shopId: shopOf(o) }))
    // A label a story gave to several orders (labelScanScenario) — their tracking number, as the server would read it.
    .map((o) => {
      const shared = labelScanScenario.receiptOf[o.id.toString()];
      return shared === undefined ? o : { ...o, receiptCode: shared };
    })
    // EITHER SIDE — see OrderList below.
    // Its two ends — and its team's configured return warehouse, for a return only (readsOrder, as orderReaders does).
    .filter((o) => readsOrder(o, teamId))
    .filter((o) => matchOrder(filter?.search, o))
    .filter((o) => !filter?.shopId || o.shopId === filter.shopId)
    // 0 on a side is an OPEN end, so {0,0} means every date.
    .filter((o) => !filter?.createdFromUnix || (windowDate(o, filter) > 0n && windowDate(o, filter) >= filter.createdFromUnix))
    .filter((o) => !filter?.createdToUnix || (windowDate(o, filter) > 0n && windowDate(o, filter) <= filter.createdToUnix))
    // Who typed it in; 0 is anybody, and an unrecorded creator (0) is nobody's.
    .filter((o) => !filter?.createdByUserId || o.createdByUserId === filter.createdByUserId)
    // The seller team, the marketplace its shop is on, the courier — as the server's scopedOrders applies them.
    .filter((o) => !filter?.sellerTeamId || o.teamId === filter.sellerTeamId)
    .filter((o) => !filter?.marketplace || shops.find((s) => s.id === o.shopId)?.marketplace === filter.marketplace)
    .filter((o) => !filter?.shipmentChannelId || o.shipmentChannelId === filter.shipmentChannelId)
    .filter((o) => !filter?.warehouseId || o.warehouseId === filter.warehouseId)
    // settlement_opened_at IS NULL, as scopedOrders reads it.
    .filter((o) => !filter?.settlementNotOpened || o.settlementOpenedAtUnix === 0n)
    // Perlu cetak ulang, as scopedOrders reads it — printed, changed after, still in the building (reprintLabelOf).
    .filter((o) => !filter?.reprintLabel || reprintLabelOf(o.id, o.status))
    // The Tag filter, ANY of the picked — inside the one scope, so the rows, the tab counts, the Statistik and Ekspor
    // narrow alike (orderTagScenario.ts).
    .filter((o) => carriesAnyTag(o.id, filter?.tagIds))
    // Newest first, which is the order the list promises.
    .sort((a, b) => (a.id < b.id ? 1 : -1));
}

// ── The daily statement, from three services at once ────────────────────────────────────────────
//
// The statement is the one screen here that subtracts one service from another (revenue or
// liability, minus expenses), so all three Daily RPCs are stubbed together and share this period
// filter. They are the sparse series the client's date spine is built to fill.
//
// A plain string compare is the whole period test — a `yyyy-mm-dd` sorts lexically, which is why the
// contract uses it — and both ends are INCLUSIVE, as the filter says.
const inPeriod = (date: string, filter: { from?: string; to?: string } | undefined) =>
  (!filter?.from || date >= filter.from) && (!filter?.to || date <= filter.to);

// THE SPAN THE GRAIN UNLOCKS, refused as the server refuses it (backend/pkgs/san_period `CheckSpan`): 366 days, 60
// months, 20 years, counted in the grain's own buckets with both ends' buckets included — so a story that sends a range
// too long for its grain sees the server's InvalidArgument, not rows the real API would never return. Counted here from
// the labels' calendar fields, independently of the screen's own check (lib/period `spanBuckets`).
function refuseLongSpan(
  filter: { from?: string; to?: string } | undefined,
  groupBy: GroupType,
  refuse: (sentence: string, maxBuckets: number) => ConnectError = (sentence) =>
    new ConnectError(sentence, Code.InvalidArgument),
) {
  const [fy, fm] = (filter?.from ?? "").split("-").map(Number);
  const [ty, tm] = (filter?.to ?? "").split("-").map(Number);
  if (!fy || !ty) return;

  const [noun, adjective, max, buckets] =
    groupBy === GroupType.YEARLY
      ? ["year", "yearly", 20, ty - fy + 1]
      : groupBy === GroupType.MONTHLY
        ? ["month", "monthly", 60, (ty - fy) * 12 + (tm! - fm!) + 1]
        : [
            "day",
            "daily",
            366,
            Math.round((Date.parse(`${filter!.to}T00:00:00Z`) - Date.parse(`${filter!.from}T00:00:00Z`)) / 86_400_000) + 1,
          ];

  if (buckets > max) {
    throw refuse(`the period is longer than its grain allows: a ${adjective} series covers at most ${max} ${noun}s`, max);
  }
}

// The days one team has in a series, resolved to real dates and ASCENDING — the order every Daily
// response promises, and the order the screen's running total depends on.
function periodDays<T extends { teamId: bigint; ago: number }>(
  rows: T[],
  teamId: bigint,
  filter: { from?: string; to?: string } | undefined,
) {
  return rows
    .filter((r) => r.teamId === teamId)
    .map((r) => ({ ...r, date: dayKey(r.ago) }))
    .filter((r) => inPeriod(r.date, filter))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

// THE SERVER GROUPS (periods-are-grouped-on-the-server): the day items of a Daily RPC folded into one item per bucket
// of the request's grain, keyed by the bucket's FIRST day — ascending, as the days were. At the daily grain (or unset)
// every day is its own bucket and the items come back as they went in.
function intoBuckets<T extends { date: string; entries: bigint }>(
  days: T[],
  groupBy: GroupType,
  merge: (into: T, day: T) => void,
): T[] {
  const out: T[] = [];

  for (const day of days) {
    const at = firstDayOfBucket(day.date, groupBy);
    const last = out[out.length - 1];

    if (last && last.date === at) merge(last, day);
    else out.push({ ...day, date: at });
  }

  return out;
}

// Sum a per-key money map into an accumulator — how every by-kind / by-source total is built.
function addInto(total: Record<number, number>, part: Record<number, number>) {
  for (const [k, v] of Object.entries(part)) {
    total[Number(k)] = (total[Number(k)] ?? 0) + v;
  }
}

const sumMap = (m: Record<number, number>) => Object.values(m).reduce((a, b) => a + b, 0);

// Every team TeamList knows — the fixtures, and the teams a story adds (sessionScenario.extraTeams: a person in two
// dozen teams, Root over a hundred).
function everyTeam(): FixtureTeam[] {
  return [
    ...teams,
    ...sessionScenario.extraTeams.map((t) => ({
      ...t,
      teamCode: "",
      description: "",
      deleted: false,
      imageUrl: "",
      priorityProduct: false,
      research: false,
    })),
  ];
}

export const transport = createRouterTransport(({ service }) => {
  service(TeamService, {
    teamList: (req) => {
      const found = everyTeam().filter(
          (t) =>
            // WHICH TEAMS CARRY THE PRIORITY-PRODUCT FEATURE. The product picker asks this first and
            // then narrows a ProductDiscover by the ids — so a stub that ignored the filter would
            // hand back every team and make the Priority tab indistinguishable from Other.
            (!req.filter?.priorityProductOnly || t.priorityProduct) &&
            // THE RESEARCH TEAMS, as team_service narrows them (`research = true` when set) — how Discover's Riset chip
            // learns which teams are research teams (a-research-team-marks-its-research-products).
            (!req.filter?.researchOnly || t.research) &&
            // THE TYPE FILTER, as team_service applies it (`type = ?` when set). A stub that ignored it
            // handed the order form's WAREHOUSE picker every selling team too — a bug that existed only
            // here, and so read as a real one to anybody reviewing the form in Storybook.
            (!req.filter?.teamType || t.type === req.filter.teamType) &&
            match(req.filter?.q, t.name, t.teamCode),
      );
      // BY NAME when asked (TeamRowSort.NAME — team_service's `name ASC`), as the team switcher's groups read it
      // (the-workspace-is-a-window-in-the-middle); any other ask keeps the fixtures' order, as before. Paged as the server
      // pages it — the switcher's *Tampilkan Lebih Banyak* reads page 2.
      const byName = req.sort?.s.case === "team" && req.sort.s.value === TeamRowSort.NAME;
      const rows = byName
        ? [...found].sort((a, b) =>
            req.sort!.sortType === CommonSortType.DESC ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name),
          )
        : found;

      return pagedColumnar("team", rows, req.page);
    },
    // ⚠ The ids live under `filter`, NOT at the top level — both ByIds RPCs read `filter.ids`, and
    // the guideline's ByIds shape is what puts them there. Reaching for `req.ids` yields `undefined`
    // and the helper throws on iterating it; that stayed invisible while no story called a ByIds.
    teamByIds: (req) => byIds("team", everyTeam(), req.filter?.ids ?? []),
    // The team's SETTINGS, which is where the order form reads its default warehouse from (#145).
    // Every fixture team names the warehouse team as its default, so the form opens pre-filled —
    // the state the page is actually in for the people using it, rather than an empty select
    // nobody ever really sees.
    // Records what the Create Team form sent — the Owner it names (the-create-team-form-names-the-first-owner).
    teamCreate: (req) => {
      teamCreateScenario.last = { name: req.name, ownerUserId: req.ownerUserId };

      return {
        team: { id: 99n, type: req.type, name: req.name, teamCode: req.teamCode, description: req.description, deleted: false, imageUrl: "" },
      };
    },
    teamDetail: (req) => ({
      team: {
        ...teams.find((t) => t.id === req.teamId),
        info: { teamId: req.teamId, defaultWarehouseId: WAREHOUSE_ID },
      },
    }),
    // THE TEAM CODE EDIT (#150) — the preview the confirm opens on, and the write (teamCodeStub.ts).
    teamCodePreview: (req) => teamCodeService.teamCodePreview(req),
    teamCodeUpdate: (req) => teamCodeService.teamCodeUpdate(req),
    // THE TEAM MARKS (#343) — Prioritas and Riset on a selling team, writing the fixture team (teamMarkStub.ts).
    teamPrioritySet: (req) => teamMarkService.teamPrioritySet(req),
    teamResearchSet: (req) => teamMarkService.teamResearchSet(req),
  });

  service(AuthService, {
    // Only ever called when a token is present, which the `signedIn` decorator plants. Stories that
    // do not opt in never reach this.
    checkAccess: () => ({
      identity: { identityId: users[0]!.id, username: users[0]!.username, agent: "storybook" },
      token: "",
    }),
    // The login page's Sign in: any username and password is the signed-in fixture user — a story pins where signing in
    // GOES (back to `state.from`), not which passwords are right; that is the server's.
    login: () => ({
      token: "storybook-token",
      identity: { identityId: users[0]!.id, username: users[0]!.username, agent: "storybook" },
    }),
    logout: () => ({}),
  });

  service(UserService, {
    // The caller's memberships — what TeamProvider loads, and therefore what `useTeam().current`
    // resolves to. The warehouse team is first so it becomes the default selection.
    teamAccessList: () => {
      // Every fixture team, unless a story narrows it (sessionScenario.memberOf) — then those teams, plus the
      // root team for Root or the Administrator, whose reach comes from there.
      const mine =
        sessionScenario.memberOf === null
          ? everyTeam()
          : everyTeam().filter((t) => sessionScenario.memberOf!.includes(t.id));
      const platform = sessionScenario.role === Role.ROOT || sessionScenario.role === Role.ADMINISTRATOR;
      // A story may rename one (sessionScenario.teamNames) — a long name, to see how it is cut.
      const rows = mine.map((t) => ({
        teamId: t.id,
        teamName: sessionScenario.teamNames[t.id.toString()] ?? t.name,
        teamType: t.type,
      }));

      if (sessionScenario.memberOf !== null && platform) {
        rows.unshift({ teamId: 1n, teamName: "Root", teamType: TeamType.ROOT });
      }

      // …and the admin team, for its two roles — they exist only there (asAdminTeam).
      const adminTeam = sessionScenario.role === Role.ADMIN_OWNER || sessionScenario.role === Role.ADMIN_ADMINISTRATOR;

      if (sessionScenario.memberOf !== null && adminTeam) {
        rows.unshift({ teamId: ADMIN_TEAM.id, teamName: ADMIN_TEAM.name, teamType: TeamType.ADMIN });
      }

      return {
        items: [
          {
            d: {
              case: "teamAccess" as const,
              value: {
                mapData: Object.fromEntries(
                  rows.map((t) => [
                    t.teamId.toString(),
                    {
                      teamId: t.teamId,
                      // WAREHOUSE_ADMIN unless a story stands as someone else (sessionScenario.ts).
                      role: sessionScenario.role,
                      teamName: t.teamName,
                      teamType: t.teamType,
                      imageUrl: "",
                    },
                  ]),
                ),
              },
            },
          },
        ],
        ids: rows.map((t) => t.teamId),
        pageInfo: { currentPage: 1, totalPage: 1, totalItems: BigInt(rows.length) },
      };
    },
    // Everything else — the member list, the search, the membership writes, the history — is the
    // writeable stub in userStub.ts, which plays the user decisions (docs/business/user).
    ...userStub,
  });

  // selling_service's shops — shopStub.ts, writeable: a team's own shops, soft deletes, the primary CS on a grant.
  service(ShopService, shopService);

  // inventory_service's restocks — restockStub.ts plays the decided restock rules (restock_decision.md).
  service(RestockRequestService, restockRequestService);
  // The warehouse transfer — warehouseTransferStub.ts plays the same rules the server keeps (warehouse_transfer_decision.md).
  service(WarehouseTransferService, warehouseTransferService);
  // Custom shipments (*Kirim Paket*, backlog #88) — customShipmentStub.ts plays the server's rules through the real proto.
  service(CustomShipmentService, customShipmentService);
  // The stock count — a prototype: opnameStub.ts plays the decided opname rules (opname_decision.md).
  service(OpnameService, opnameService);
  // A found at the shelf waiting for the warehouse Owner or Admin (an-adjust-found-waits-for-the-owner-or-admin):
  // foundRequestStub.ts plays the server's rules.
  service(FoundRequestService, foundRequestService);
  // Bundles — a prototype: bundleStub.ts plays the decided bundle rules (product_bundle_decision.md).
  service(BundleService, bundleService);

  // supplier_service — supplierStub.ts plays its decided rules: reads cross teams, writes do not, deletes are soft.
  service(SupplierService, supplierService);
  service(SupplierChannelService, supplierChannelService);
  // Its figures — supplierFigureFixtures.ts, read as the folded table is (the-figures-screens-are-accepted).
  service(SupplierAnalyticService, supplierAnalyticService);
  // The order metrics — orderAnalyticStub.ts answers them from the analytic samples, through the real wire path.
  service(OrderAnalyticService, orderAnalyticService);
  // Lost stock — inventoryAnalyticStub.ts answers it from the analytic sample's lost facts, scoped as the server scopes.
  service(InventoryAnalyticService, inventoryAnalyticService);
  // Ads expense and Expenses — expenseAnalyticStub.ts answers them from the analytic sample's expense facts, each team
  // reading its own and root every team's, the headline following the table's group.
  service(ExpenseAnalyticService, expenseAnalyticService);
  // Hutang & Piutang (the-hutang-piutang-prototype-is-accepted): liabilityAnalyticStub.ts answers from its own made-up
  // pairs, split per pair at each edge, a team reading its own and root every team's (analytic-gains-a-hutang-and-piutang-category).
  service(LiabilityAnalyticService, liabilityAnalyticService);

  // The rack registry (scoped by the warehouse, as the server is), Rack detail's reads and the two prototype writes —
  // rackStub.ts plays them, writeable, with the placement decisions.
  service(RackService, rackService);
  service(TeamReturnConfigurationService, returnConfigurationService);
  service(WarehouseFeeService, warehouseFeeService);
  service(WarehouseInfoService, warehouseInfoService);
  // The apps Root publishes and the teams download — appStub.ts answers as app_service does, writeable.
  service(AppService, appService);
  // The AI agents — agentStub.ts plays the decided connect rules (docs/business/mcp/context_decision.md), writeable.
  service(AgentService, agentService);
  // The team's notification feed — the live bell's reads and marks; notificationStub.ts plays them, writeable, for one
  // person (empty unless a story seeds it).
  service(NotificationService, notificationService);

  // The global taxonomy — categoryStub.ts plays its rules, writeable: a parent must exist, a name once per parent, a
  // delete is soft and refused while the category has sub-categories.
  service(CategoryService, categoryService);

  // The courier catalogue, served with the rules shipment_service owns — so a story that passes here is
  // asserting on the decisions, not on a permissive echo. ShippingSelect and ShippingBadge read it too.
  service(ShipmentChannelService, {
    shipmentChannelList: (req) => {
      const rows = channelTable
        .filter((c) => req.filter?.includeDeleted || !c.isDeleted)
        .filter((c) => match(req.filter?.q, c.code, c.name));

      return pagedColumnar("channel", rows.map(servedChannel), req.page as PageReq);
    },
    // Deleted channels ARE returned (a-deleted-channel-still-resolves-by-id) — with their link.
    shipmentChannelByIds: (req) => byIds("channel", channelTable.map(servedChannel), req.filter?.ids ?? []),
    shipmentChannelCreate: (req) => {
      const trackingUrl = checkedTrackingUrl(req.trackingUrl);
      const biteshipCourierCode = checkedBiteshipCode(req.biteshipCourierCode ?? "");
      const existing = channelTable.find((c) => c.code === req.code);
      if (existing) {
        // a-deleted-code-is-restored-not-recreated — the message says which way out.
        throw existing.isDeleted
          ? shipmentRefusal(`code "${req.code}" belongs to a deleted channel — restore it instead`, Code.AlreadyExists, {
              case: "codeOfDeletedChannel",
              value: { code: req.code },
            })
          : shipmentRefusal(`code "${req.code}" already exists`, Code.AlreadyExists, { case: "codeExists", value: { code: req.code } });
      }

      const now = timestampFromDate(new Date());
      const row: StubChannel = {
        id: channelTable.reduce((max, c) => (c.id > max ? c.id : max), 0n) + 1n,
        code: req.code,
        name: req.name,
        desc: req.desc,
        isDeleted: false,
        createdAt: now,
        updatedAt: now,
        trackingUrl,
        biteshipCourierCode,
      };
      channelTable = [...channelTable, row];
      recordTrackingLinkSave(row.id, trackingUrl);

      return { channel: row };
    },
    // Every editable field is written as sent — an empty link clears it; the Biteship code only when it is SENT (absent
    // leaves it, "" clears it), as the server does.
    shipmentChannelUpdate: (req) => {
      const trackingUrl = checkedTrackingUrl(req.trackingUrl);
      const row = channelById(req.channelId);
      const biteshipCourierCode =
        req.biteshipCourierCode === undefined ? row.biteshipCourierCode : checkedBiteshipCode(req.biteshipCourierCode);
      Object.assign(row, {
        name: req.name,
        desc: req.desc,
        trackingUrl,
        biteshipCourierCode,
        updatedAt: timestampFromDate(new Date()),
      });
      recordTrackingLinkSave(row.id, trackingUrl);
      return { channel: servedChannel(row) };
    },
    shipmentChannelDelete: (req) => {
      const row = channelById(req.channelId);
      Object.assign(row, { isDeleted: true, updatedAt: timestampFromDate(new Date()) });
      return { channel: servedChannel(row) };
    },
    shipmentChannelRestore: (req) => {
      const row = channelById(req.channelId);
      Object.assign(row, { isDeleted: false, updatedAt: timestampFromDate(new Date()) });
      return { channel: servedChannel(row) };
    },
  });

  // A RESI'S TRACKING (an-orders-tracking-is-read-through-biteship) — the channel looked up as the server does (an id
  // that never existed is NotFound, a deleted one still answers), then the story's answer (shipmentTrackingStub.ts):
  // NOT_CONFIGURED unless the story turned tracking on.
  service(ShipmentTrackingService, {
    shipmentTrackingGet: (req) => {
      const row = channelById(req.shipmentChannelId);
      return storyTrackingAnswer(row.id, row.biteshipCourierCode, req.resi);
    },
  });

  // THE LABEL READER, without the reader. The Go package cannot run here, so a story NAMES the answer
  // it wants by writing `stub-result:<name>` into its fake PDF (see `receiptLabelFile`); a file with no
  // marker is a label that reads. What is kept from the real service is the shape of every answer: a
  // RESULT in a successful response, never an error (a-label-outcome-is-a-result-not-an-error), and
  // every field "" unless the result is READ.
  service(ReceiptService, {
    receiptCheck: (req) => {
      const head = new TextDecoder().decode(req.fileContent.subarray(0, 512));
      if (!head.startsWith("%PDF-")) {
        return { result: ReceiptCheckResult.UNREADABLE };
      }

      const named = /stub-result:([a-z_]+)/.exec(head)?.[1] ?? "";

      // …except the ONE error the handler has of its own: two checks already running, the next refused at once
      // (an-attached-file-is-up-to-15-mb-and-two-checks-run-at-once). It is about the server, never the file.
      if (named === "busy") {
        receiptCheckScenario.refused += 1;
        throw shipmentRefusal("two label checks are already running", Code.ResourceExhausted, { case: "checksBusy", value: { running: 2 } });
      }

      const result = RECEIPT_STUB_RESULTS[named] ?? ReceiptCheckResult.READ;

      return result === ReceiptCheckResult.READ ? { result, ...receiptLabel } : { result };
    },
  });

  service(RegionService, {
    // The cascade: each level asks for its parent's children, so the empty parentCode is the top.
    regionList: (req) => ({
      regions: regionTree.filter((r) => r.parentCode === req.parentCode),
    }),
    regionSearchByKodePos: (req) => ({
      results: regions.filter((r) => r.kodePos.startsWith(req.kodePos)).slice(0, req.limit || 10),
    }),
    // The name typeahead, narrowed to one level — "find the kecamatan called X".
    //
    // ⚠ A HIT STOPS AT ITS OWN LEVEL. The real service returns an ancestry filled from provinsi DOWN
    // TO the hit and empty below it, so a kecamatan hit carries no desa and no kode pos — which is
    // exactly the case AddressPicker's derivation exists for. A stub that helpfully returned the
    // desa's postcode would make that code path untestable and the picker look like it worked.
    regionSearch: (req) => {
      const q = req.q.toLowerCase();
      const level = req.level;

      const matches = regions.filter((r) =>
        level === RegionLevel.KECAMATAN
          ? r.kecamatanName.toLowerCase().includes(q)
          : level === RegionLevel.KABUPATEN
            ? r.kabupatenName.toLowerCase().includes(q)
            : level === RegionLevel.PROVINSI
              ? r.provinsiName.toLowerCase().includes(q)
              : r.desaName.toLowerCase().includes(q),
      );

      if (level !== RegionLevel.KECAMATAN) {
        return { results: matches.slice(0, req.limit || 10) };
      }

      // One row per kecamatan: the fixtures hold an ancestry per DESA, and two desa of the same
      // kecamatan would otherwise come back as two identical-looking hits.
      const byKecamatan = new Map<string, (typeof regions)[number]>();
      for (const r of matches) {
        if (!byKecamatan.has(r.kecamatanCode)) {
          byKecamatan.set(r.kecamatanCode, { ...r, desaCode: "", desaName: "", kodePos: "" });
        }
      }

      return { results: [...byKecamatan.values()].slice(0, req.limit || 10) };
    },
    // Hydration: a consumer may hold a saved address as CODES ONLY, and one resolve back-fills every
    // label. Matching on the DESA code is enough for the fixtures, which is the deepest level.
    regionResolve: (req) => ({
      ancestry: regions.find((r) => r.desaCode === req.code),
    }),
    // FOUR NAMES IN, THE ONE PLACE OUT — RegionMatch, as region_service answers it, over the fixture tree (fixtures.ts
    // `regionMatchFor`, the rule OrderDraftDetail's `region_match` already uses here): the one place, else no match with
    // `matches` 0 (the fixture rule does not tell none from several — no story asks for the count).
    regionMatch: (req) => {
      const match = regionMatchFor({
        provinsiName: req.provinsiName,
        kabupatenName: req.kabupatenName,
        kecamatanName: req.kecamatanName,
        desaName: req.desaName,
        kodePos: req.kodePos,
      });
      if (!match) {
        return { matches: 0 };
      }

      const { addressLine: _line, ...ancestry } = match;

      return { match: ancestry, matches: 1 };
    },
  });

  // The catalogue — productStub.ts, writeable, with the server's rules: a team lists its own, a SKU once among the
  // live, archive is soft, restore can collide. Discovery and by-ids read the same rows. THE PRODUCT TAGS (#148) —
  // productTagStub.ts over productTagScenario.ts: the eleven tag RPCs, on the server's rules.
  // THE PRODUCT'S HISTORY (#150) — the Riwayat Produk card's ProductLogList (teamCodeStub.ts). THE CODES THAT STILL
  // FIND A PRODUCT (#152) — the pick pages' ProductCodesByIds (productCodeStub.ts).
  service(ProductService, {
    ...productService,
    ...productTagService,
    ...productCodeService,
    productLogList: (req) => teamCodeService.productLogList(req),
  });

  service(InventoryService, {
    // A supplier's goods — the supplier pages' Terjual / Siap / Gudang terkait (supplierGoodsStub.ts).
    supplierGoods: (req) => supplierGoods(req),
    // The owner's side of a catalogue — the product screens' stat row and the detail page's Price, Batch and Stock
    // history tabs. Figured for team 15 only (productStub.ts); every other team reads nothing.
    ownerStockStat: (req) => ownerStockStat(req),
    ownerCostLayerList: (req) => ownerCostLayerList(req),
    ownerBatchList: (req) => ownerBatchList(req),
    ownerStockHistory: (req) => ownerStockHistory(req),
    // The warehouse's batches — the Batch list and a batch's page (batchStub.ts).
    ...batchStubService,
    // Koreksi Harga — the owning team corrects a batch's price; the batch stubs read it back (batchPriceStub.ts).
    batchRevalue: (req) => batchRevalue(req),
    // What the warehouse HOLDS, paged — the catalogue the order form's picker browses. Note the
    // shape: a flat `items` array of {product_id, available}, NOT the columnar envelope the governed
    // List RPCs use. Inventory answers with the figure the list was built from, so there is no second
    // read to disagree with it.
    //
    // ⚠ PER WAREHOUSE, as stockAvailability below: the fixture shelf is Gudang Pusat's (WAREHOUSE_ID), team 15's catalogue
    // answers from its batches, and any other building holds nothing else — so a picker follows the warehouse it was
    // given, and a line's "available" agrees with the row it was picked from.
    stockedProductList: (req) => {
      const wanted = req.filter?.productIds ?? [];
      const warehouseId = req.filter?.warehouseId ?? 0n;
      const shelfOf = (id: bigint) =>
        shelfSample(id, warehouseId) ?? (warehouseId === WAREHOUSE_ID ? (warehouseStock[id.toString()] ?? 0n) : 0n);
      // An EMPTY id list is "no narrowing", not "nothing matches" — the picker says the latter by
      // never calling. Getting this backwards makes the dialog open empty on first paint.
      const rows = products
        .filter((p) => shelfOf(p.id) > 0n)
        .filter((p) => wanted.length === 0 || wanted.some((id) => id === p.id));

      const limit = Number(req.page?.limit ?? 10n) || 10;
      const page = Number(req.page?.page ?? 1n) || 1;
      const window = rows.slice((page - 1) * limit, page * limit);

      return {
        items: window.map((p) => ({ productId: p.id, available: shelfOf(p.id) })),
        ids: window.map((p) => p.id),
        pageInfo: {
          currentPage: page,
          totalPage: Math.max(1, Math.ceil(rows.length / limit)),
          totalItems: BigInt(rows.length),
        },
      };
    },

    // ⚠ ONE ENTRY PER PRODUCT ASKED ABOUT, including the ones with nothing. The proto is explicit
    // that this RPC does NOT use the "absent means zero" convention: a screen deciding whether it may
    // promise goods to a buyer must not have to infer a zero from a gap, because a partial answer
    // looks identical. Filtering the zeros out here would make the stub kinder than the server.
    //
    // ⚠ PER WAREHOUSE. The fixture stock is one building's (WAREHOUSE_ID), so any other warehouse
    // answers zeros. Answering every warehouse with the same shelf made a screen that lists several
    // warehouses side by side (the discover detail) show one stock as if it were held twice.
    // Team 15's catalogue answers from its batches (productStub.ts), in both warehouses; every other product keeps the
    // fixture shelf rule — only WAREHOUSE_ID holds it.
    stockAvailability: (req) => ({
      items: req.productIds.map((id) => ({
        productId: id,
        available:
          shelfSample(id, req.warehouseId) ??
          (req.warehouseId === WAREHOUSE_ID ? (warehouseStock[id.toString()] ?? 0n) : 0n),
      })),
    }),

    // DISCOVER'S CARD FIGURES — every product on the page, whoever owns it: ready, on its way, the every-warehouse total
    // and the cross price, never the cost (productStub.ts `discoverStockSample`).
    discoverStockByIds: (req) => discoverStockByIds(req),

    // ANY TEAM'S STOCK HISTORY of a product — the owner's ledger's units, never its money or person
    // (stock-history-is-everyones; productStub.ts `discoverStockHistory`).
    discoverStockHistory: (req) => discoverStockHistory(req),

    // PEMASOK — who supplies a product, any team's, per supplier and store in the lens; the last cost to the owning team
    // alone (the-supplier-tab-names-the-store; productStub.ts `productSupplierGoods`).
    productSupplierGoods: (req) => productSupplierGoods(req),

    // KELUAR MASUK HARIAN — a product's last fourteen days, any team's, in the lens: each change type's net, Masuk,
    // Keluar and Sisa walked back from today's stock (the-warehouse-zone-is-tabs; productStub.ts `productDailyMoves`).
    productDailyMoves: (req) => productDailyMoves(req),

    // The SELLING side's own-stock read — what this team owns at a warehouse, plus what it has on
    // order elsewhere. Two lenses over one message, so `filter.warehouseId` decides which one the
    // caller gets: set = that building's READY, 0 = every warehouse's ONGOING.
    //
    // The catalogue pickers call this twice per page (once per lens); the stocked ones never call it,
    // because their READY arrives with the list.
    ownerStockByIds: (req) => ({
      items: Object.fromEntries(
        (req.filter?.productIds ?? []).map((id) => {
          const key = id.toString();

          // TEAM 15'S CATALOGUE answers from its batches (productStub.ts) — the product screens' figures, in the
          // warehouse lens. Every other product keeps the shelf rule below.
          const sample = ownerStockSample(id, req.teamId, req.filter?.warehouseId);
          if (sample) {
            return [key, { items: [{ d: { case: "stock" as const, value: { mapData: { [key]: sample } } } }] }];
          }

          // ⚠ OWNERSHIP, not presence. This RPC establishes ownership through
          // `restock_requests.requesting_team_id`, so it can only answer about goods the CALLER
          // brought in — another team's product reads 0 even when the warehouse plainly holds some.
          //
          // The stub honours that rather than answering with the shelf figure, because it is the one
          // thing a picker built on this read gets wrong in a way nobody notices: "0 ready, 0 on the
          // way" on screen says "we have none" when the truth is "not mine to know".
          const mine = products.find((p) => p.id === id)?.teamId === req.teamId;
          const ready = mine && req.filter?.warehouseId ? (warehouseStock[key] ?? 0n) : 0n;

          return [
            key,
            {
              items: [
                {
                  d: {
                    case: "stock" as const,
                    value: {
                      mapData: {
                        [key]: {
                          readyQty: ready,
                          readyValue: Number(ready) * (productCosts[key] ?? 0),
                          // A fixed ONGOING on one product, so the "already on order" figure has
                          // something to render — it is what stops the same restock being placed
                          // twice, and an all-zero fixture would never show it. Same ownership rule.
                          ongoingQty: mine && key === "72" ? 6n : 0n,
                          ongoingValueEst: 0,
                          costMin: productCosts[key] ?? 0,
                          costMax: productCosts[key] ?? 0,
                          costKnown: (productCosts[key] ?? 0) > 0,
                          oldestBatchUnix: 0n,
                          lastRestockUnix: 0n,
                        },
                      },
                    },
                  },
                },
              ],
            },
          ];
        }),
      ),
    }),

    // The HPP per product, in the by-ids map shape: outer key is the product id, and the `cost` slice
    // repeats that id inside its own mapData — which is what features/inventory/adapt.ts reads.
    stockCost: (req) => ({
      items: Object.fromEntries(
        (req.filter?.ids ?? []).map((id) => [
          id.toString(),
          {
            items: [
              {
                d: {
                  case: "cost" as const,
                  value: {
                    mapData: {
                      // 0 = UNKNOWN, never free. Product 73 carries one on purpose.
                      [id.toString()]: { productId: id, unitCost: productCosts[id.toString()] ?? 0 },
                    },
                  },
                },
              },
            ],
          },
        ]),
      ),
    }),

    // WHAT A TAKE WOULD DRAW (an-order-is-costed-at-what-leaves-the-shelf) — the order form's per-line cost: the
    // fixture warehouse's batches oldest first (`productBatches`), through the same `drawFrom` the stories use. One item
    // per line asked, in product id order, as the server answers.
    //
    // ⚠ PER WAREHOUSE, like stockAvailability: any other warehouse holds nothing, so it draws nothing. And the take's
    // own refusal of another team's LOCKED product reads as nothing available to the caller.
    stockTakeQuote: (req) => ({
      items: [...req.lines]
        .sort((a, b) => (a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0))
        .map((line) => {
          const product = products.find((p) => p.id === line.productId);
          const refused = !product || (product.crossLocked && product.teamId !== req.teamId);
          const draw =
            req.warehouseId === WAREHOUSE_ID && !refused
              ? drawFrom(line.productId.toString(), line.quantity)
              : drawFrom("none", line.quantity);

          return {
            productId: line.productId,
            ownerTeamId: product?.teamId ?? 0n,
            quantity: line.quantity,
            available: draw.available,
            enough: draw.total !== undefined,
            totalCost: draw.total,
            unitCost: draw.unitCost,
            batches: draw.batches.map((b) => ({
              quantity: b.quantity,
              unitCost: b.unitCost,
              total: Number(b.quantity) * b.unitCost,
            })),
          };
        }),
    }),

    // The shelves an order's goods were drawn from, read by the take's TRANSACTION id — the order's `transactionId`
    // (the-placement-page-reads-racks-by-transaction-id). A transaction no fixture order holds answers EMPTY, as the
    // server would — "nothing was drawn" is a real answer, not an error. Many takes at once for the bulk pick list
    // (the-bulk-pick-list-prototype-is-accepted) — bulkPickStub.ts. A custom shipment's sample take answers its own racks
    // (customShipmentStub.ts) — the warehouse's pick page reads them by the parcel's transaction, as an order's.
    stockPickLocations: (req) => customShipmentPickLocations(req) ?? stockPickLocationsOf(req),

    // The Adjust dialog (features/inventory/AdjustStockDialog): its write, and the batches Damaged and Lost pick from.
    // FOUND is refused here, as on the server — the dialog reports it through FoundRequestCreate (foundRequestStub.ts).
    // A post that passes lands on the rack stub's shelf too, so a rack page reads it again lowered (rackStub.ts, #364).
    stockAdjust: (req) => {
      const answer = stockAdjust(req);
      rackAdjusted(req);
      return answer;
    },
    // ONE BatchList, TWO READERS: the Adjust dialog asks for ONE PRODUCT's batches (foundRequestStub.ts's register); the
    // Batch list asks for a warehouse's batches, never by product (batchStub.ts). Both registered under one key, the
    // later silently answered the Batch list too.
    batchList: (req, ctx) =>
      req.filter?.productId ? batchList(req) : batchStubService.batchList!(req, ctx),

    // THE WAREHOUSE'S PRODUCT PICKER (a-warehouse-picks-only-what-it-has-held) — Report Found, a count's product plan and
    // its found. ONLY what has had a batch in this warehouse comes back, read off the found and count stubs' registers, and
    // a selling role is refused as the policy refuses it (warehouseProductSearchStub.ts).
    warehouseProductSearch: (req) => warehouseProductSearch(req),

    // THE WAREHOUSE'S PRODUCT LIST (a-warehouses-product-list-is-its-links) — every product of this warehouse, any team's,
    // at 0 too, archived flagged, with its on hand; drawn from the same held registers as the picker above
    // (warehouseStockListStub.ts — the server reads the warehouse's links).
    warehouseStockList: (req) => warehouseStockList(req),

    // CETAK ULANG KODE (backlog #151) — the products still waiting for this warehouse's new labels, one label per shelf
    // spot, and the recorded print that clears this warehouse's wait and takes the tag off after the last
    // (productReprintStub.ts).
    productReprintList: (req) => productReprintList(req),
    productReprintRecord: (req) => productReprintRecord(req),
  });

  service(OrderService, {
    // When each product last sold, and the catalogue's headline — selling's half of the product screens. Figured for
    // team 15 only (productStub.ts).
    orderProductActivityByIds: (req) => orderProductActivityByIds(req),
    orderActivityStat: (req) => orderActivityStat(req),

    // ── THE ORDER TAGS (#100) — orderTagScenario.ts plays the rules; an order is tagged from EITHER side (onOrderSide). ──
    // A READ — the orders' one list, every team's.
    orderTagList: (req) => listTags(req.q, req.page),
    orderTagManageList: (req) => {
      refuseOrderTagRole(true);
      return manageTags(req.q, req.page);
    },
    orderTagCreate: (req) => {
      refuseOrderTagRole(false);
      return createOrderTag(req.name, OrderTagType.CUSTOM);
    },
    orderTagSystemCreate: (req) => {
      refuseOrderTagRole(true);
      return createOrderTag(req.name, OrderTagType.SYSTEM);
    },
    orderTagRename: (req) => {
      refuseOrderTagRole(true);
      return renameOrderTag(req.tagId, req.name);
    },
    orderTagDelete: (req) => {
      refuseOrderTagRole(true);
      return deleteOrderTag(req.tagId);
    },
    orderTagAdd: (req) => {
      refuseOrderTagRole(false);
      onOrderSide(req.teamId, req.orderId);
      return setOrderTag(req.orderId, req.tagId, false, true);
    },
    orderTagRemove: (req) => {
      refuseOrderTagRole(false);
      onOrderSide(req.teamId, req.orderId);
      return setOrderTag(req.orderId, req.tagId, false, false);
    },
    orderSystemTagAdd: (req) => {
      refuseOrderTagRole(true);
      onOrderSide(req.teamId, req.orderId);
      return setOrderTag(req.orderId, req.tagId, true, true);
    },
    orderSystemTagRemove: (req) => {
      refuseOrderTagRole(true);
      onOrderSide(req.teamId, req.orderId);
      return setOrderTag(req.orderId, req.tagId, true, false);
    },
    // The order form's duplicate marketplace-ref warning reads it (duplicateRefStub.ts) — every status, every shop of
    // the caller's team, as the handler answers; the form keeps the live orders of its own shop.
    orderByExternalRefs: (req) => orderByExternalRefs(req),
    // The write the order form exists to make. It answers with an id so the page can navigate to the
    // order it just placed — which is also what tells the unsaved-work blocker to stand down.
    //
    // The draft page's Promote is this same call with `orderDraftId` (a-draft-becomes-an-order-through-order-create),
    // and answers with the promoted order's id, 902 — what a draft story asserts the page navigates to.
    orderCreate: (req) => {
      // A scripted answer first (orderAnswerStub.ts): the server's own Internal, sent as a real Connect error.
      refuseOrderCreateIfScripted();
      refuseOrderKeyIfUsed(req.idempotencyKey);
      refuseTakeIfScripted();
      // Placed: the order now holds its key (the-order-stores-its-idempotency-key).
      orderKeyScenario.used.push(req.idempotencyKey);
      orderCreateScenario.teams.push(req.teamId);
      return { order: { id: req.orderDraftId > 0n ? 902n : 900n, idempotencyKey: req.idempotencyKey } };
    },

    // ⚠ THE TWO-SIDED READ (#151), and it is the reason the order list has two versions at all.
    // `team_id` means "the team you hold a role in", NOT "the team whose orders you get": the handler
    // matches it against EITHER side, so a selling team sees what it placed and a warehouse sees what
    // ships from it. Stubbing this as `o.teamId === req.teamId` would make the warehouse's list a
    // permanently empty table — and empty reads as "no work today" rather than as a broken stub.
    orderList: (req) => {
      // Every search asked — a label scan is one (lookupLabel), and a story shows it reached the server.
      if (req.filter?.search) labelScanScenario.searches.push(req.filter.search);

      return pagedColumnar(
        "order",
        visibleOrders(req.teamId, req.filter)
          .filter(
            // UNSPECIFIED is the ABSENCE of a status filter (the "All Status" tab), never a status an
            // order can hold — so it must not be compared against one.
            (o) => !req.filter?.status || o.status === req.filter.status,
          )
          // ANY of several — the warehouse's Retur tab (the-warehouse-list-has-a-returns-tab); empty is no filter.
          .filter((o) => !req.filter?.statuses?.length || req.filter.statuses.includes(o.status))
          // The row's unit count, summed from the order's lines as the server's query does — and, when the date filter
          // reads a status, the first entry into it.
          .map((o) => {
            const entered = req.filter?.dateField === undefined ? undefined : ENTERED_STATUS[req.filter.dateField];

            return {
              ...o,
              itemQuantity: unitsOf(o.id),
              dateEnteredAtUnix: entered === undefined ? 0n : enteredAt(o, entered),
              // Cetak ulang label, as the server's row carries it (a-changed-label-asks-the-warehouse-to-reprint).
              reprintLabel: reprintLabelOf(o.id, o.status),
              labelPrintedAtUnix: labelPrintedAtOf(o.id),
              // The order's tags, as the server's row carries them (orderTagScenario.ts).
              tags: tagsOnWire(o.id),
              // A label a story lends the order (orderLabelScenario.labelled) rides on its row, as the server's list
              // carries the order's `receipt` — so the row's ⋯ Print Label is on for it.
              ...(orderLabelScenario.labelled.includes(o.id)
                ? { receipt: { documentId: `doc-${o.id}`, filename: `resi-${o.id}.pdf`, mimeType: "application/pdf" } }
                : {}),
            };
          }),
        req.page,
      );
    },

    // THE DETAIL READ, and it is a DIFFERENT MESSAGE from a list row — `items` and `events` are
    // populated here and nowhere else (order.proto). That is why it cannot be served by finding the
    // row in `orders` and handing it back: the whole detail page is built from the two tables a list
    // row does not carry, so a stub returning the summary would render an order with no lines and no
    // history and look, on screen, exactly like a bug in the page.
    //
    // ⚠ `team_id` IS THE TWO-SIDED SCOPE HERE TOO, not an owner check. A warehouse opens an order it
    // did not place, every day — refusing that would make the picking crew unable to read the job
    // they are picking.
    orderDetail: (req) => {
      const order = orderDetailFor(req.orderId);
      if (!order) throw orderNotFound();

      if (!readsOrder(scenarioStatus(order), req.teamId)) {
        throw orderNotFound();
      }

      // Every row, the notes a story wrote included — the server returns them in one `timeline_logs`.
      const read = scenarioStatus(order);

      return {
        order: {
          // The status a return-accept story reads the order in (returnAcceptStub.ts); the fixture's otherwise.
          ...read,
          // The shop a story fixed it to (orderShopStub.ts); the fixture's otherwise.
          shopId: shopOf(read),
          // Cetak ulang label — the pick page's line, the seller's Edit Resi line (reprintLabelScenario.ts).
          reprintLabel: reprintLabelOf(read.id, read.status),
          labelPrintedAtUnix: labelPrintedAtOf(read.id),
          // The order's tags (orderTagScenario.ts).
          tags: tagsOnWire(read.id),
          // …and the note a found naming this lost order wrote (a-found-lost-parcel-is-a-found-stock-in, foundRequestStub).
          timelineLogs: [
            ...order.timelineLogs,
            ...(writtenNotes.get(order.id.toString()) ?? []),
            ...foundOrderNotesOf(order.id),
            // …and the note each fix of its shop wrote (an-orders-shop-is-fixed-and-counted-on-the-day).
            ...shopFixNotesOf(order.id),
            // …and the moves a story kept or seeded, each with its forced mark (statusChangeScenario).
            ...(statusChangeScenario.logs[order.id.toString()] ?? []),
          ],
        },
        // While it is a return, the code each borrowed line comes back as (a-returned-borrowed-unit-is-relabelled-at-the-accept).
        returnLabels: returnLabelsOf(read),
      };
    },

    // THE LABELS A WAREHOUSE PRINTS (a-warehouse-prints-the-labels-of-orders-it-ships): an order shipping from the asking
    // warehouse — or any order, for the root team — with a label is included; another warehouse's order, or no such
    // order, is NOT_SHIPPED_HERE; one with no label is NO_LABEL. ONE id links that order's own file; SEVERAL read the
    // files (an `unreadable` one is UNREADABLE) and link one merged PDF. 1 to 50 ids, as the contract caps it.
    // THE BULK PICK LIST'S ORDERS (the-bulk-pick-list-prototype-is-accepted) — bulkPickStub.ts.
    orderPickLines: (req) => orderPickLines(req),
    // THE PRINT PAGE'S ORDERS (the-print-page-and-the-courier-count-prototype-is-accepted) — orderPrintStub.ts.
    orderPrintByIds: (req) => orderPrintByIds(req),
    // THE SETTLEMENT LIST'S REFS (the-settlement-list-reads-each-orders-ref-and-shop) — settlementListStub.ts.
    orderRefsByIds: (req) => orderRefsByIds(req),

    orderLabels: (req) => {
      orderLabelScenario.last = { teamId: req.teamId, orderIds: [...req.orderIds] };
      if (req.recordPrint) orderLabelScenario.printed = { teamId: req.teamId, orderIds: [...req.orderIds] };
      // The unboxing warning is the server's to stamp — the stub only records that it was asked.
      orderLabelScenario.unboxing = req.unboxingWarning;
      if (req.orderIds.length < 1 || req.orderIds.length > 50) {
        throw new ConnectError("order_ids: 1 to 50 orders", Code.InvalidArgument);
      }

      // Several are merged — and so is ONE with the unboxing warning, whose page must carry the line.
      const several = req.orderIds.length > 1 || req.unboxingWarning;

      const results = req.orderIds.map((orderId) => {
        const order = orderDetailFor(orderId);
        const shipsHere = order !== undefined && (req.teamId === 1n || order.warehouseId === req.teamId);
        const document =
          order?.receipt?.documentId ?? (orderLabelScenario.labelled.includes(orderId) ? `doc-${orderId}` : undefined);
        const reason =
          orderLabelScenario.refusal ??
          (!shipsHere
            ? OrderLabelReason.NOT_SHIPPED_HERE
            : !document
              ? OrderLabelReason.NO_LABEL
              : several && orderLabelScenario.unreadable.includes(orderId)
                ? OrderLabelReason.UNREADABLE
                : undefined);

        return { orderId, included: reason === undefined, reason: reason ?? OrderLabelReason.UNSPECIFIED, document };
      });

      const included = results.filter((r) => r.included);
      // THE PRINT PAGE'S PRINT IS RECORDED (record_print): every included order's label is printed now, which clears its
      // Cetak ulang label; the order page's viewer asks without it and records nothing.
      if (req.recordPrint) {
        if (included.length > 0) stampPrinted(included.map((r) => r.orderId));
      } else {
        reprintLabelScenario.viewed.push([...req.orderIds]);
      }
      // ONE id links that document's file — a file the story lent (`files`, the print page's previews draw it), else
      // the `example.invalid` link a viewer only opens.
      const url =
        included.length === 0
          ? ""
          : several
            ? `https://example.invalid/labels/merged-${included.map((r) => r.orderId).join("-")}.pdf`
            : (orderLabelScenario.files[included[0]!.document!] ?? `https://example.invalid/label/${included[0]!.document}`);

      return {
        url,
        expiresAtUnix: url ? BigInt(Math.floor(Date.now() / 1000) + 900) : 0n,
        results: results.map(({ orderId, included, reason }) => ({ orderId, included, reason })),
      };
    },

    // ADD A NOTE (a-note-is-a-timeline-row): a row with NO status, from the side `team_id` is on — the order's team
    // writes `selling`, its warehouse `warehouse`, anybody else reads NotFound, as the server answers. 1 to 500
    // characters after trimming. The writer is the signed-in user (`users[0]`, as AuthService's identity says).
    orderNoteCreate: (req) => {
      const order = orderDetailFor(req.orderId);
      const from =
        order?.teamId === req.teamId
          ? OrderTimelineFrom.SELLING
          : order?.warehouseId === req.teamId
            ? OrderTimelineFrom.WAREHOUSE
            : undefined;

      if (!order || from === undefined) throw orderNotFound();

      const note = req.note.trim();
      if (note.length < 1 || note.length > 500) {
        throw new ConnectError("note must be 1 to 500 characters", Code.InvalidArgument);
      }

      const log: StubNoteLog = {
        id: nextNoteLogId++,
        status: OrderStatus.UNSPECIFIED,
        note,
        from,
        actorId: users[0]!.id,
        createdAtUnix: BigInt(Math.floor(Date.now() / 1000)),
      };
      const key = order.id.toString();
      writtenNotes.set(key, [...(writtenNotes.get(key) ?? []), log]);

      return { log };
    },

    // EDIT RESI (the-seller-edits-the-resi-until-handover): the order's selling team only, everybody else NotFound, as
    // the server answers. STATELESS like the moves — what was asked is kept for the story to read, and the order
    // comes back as it was.
    orderReceiptUpdate: (req) => {
      const order = orderDetailFor(req.orderId);
      if (!order || order.teamId !== req.teamId) throw orderNotFound();

      receiptUpdateScenario.last = { orderId: req.orderId, receiptCode: req.receiptCode, documentId: req.receipt?.documentId };

      // THE CHANGE IS STAMPED, as the server stamps `receipt_changed_at` — only when the number or the file differs.
      const codeChanged = req.receiptCode !== undefined && req.receiptCode !== order.receiptCode;
      const fileChanged = req.receipt !== undefined && (req.receipt.documentId ?? "") !== (order.receipt?.documentId ?? "");
      if (codeChanged || fileChanged) stampChanged(order.id);

      return { order };
    },

    // UBAH TOKO (an-orders-shop-is-fixed-and-counted-on-the-day) — orderShopStub.ts: the selling team only, from the
    // order's handover on, a shop of the same team and marketplace the story's writer may write; the order reads in it after.
    orderShopUpdate: (req) => orderShopUpdate(req),

    // Every plain move (one-status-change-for-every-plain-move). STATELESS on purpose: the page reads the
    // new status back through the invalidation, and a stub that remembered a move would leak it into the
    // next story. So a story asserts the move was ACCEPTED (the toast), not that the badge moved.
    //
    // One result per order, like the server: an order at either end of the caller's scope moves, any
    // other is refused — and a refusal never fails the call. The who-may-make-which-move table is the
    // server's and is not copied here.
    // THE LIST AS A FILE (one-export-is-the-list-as-a-file): progress, then a link. The link is an empty data: URL, so
    // the download a story triggers goes nowhere. What was asked is kept for the story to read.
    orderExport: async function* (req) {
      const rows = visibleOrders(req.teamId, req.filter)
        .filter((o) => !req.filter?.status || o.status === req.filter.status)
        .filter((o) => req.orderIds.length === 0 || req.orderIds.includes(o.id));
      const total = BigInt(rows.length);

      orderExportScenario.last = { view: req.view, status: req.filter?.status ?? 0, orderIds: req.orderIds, rows: rows.length };

      yield { message: "exporting orders", done: 0n, total };
      yield {
        message: "the file is ready",
        done: total,
        total,
        downloadUrl: "data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,",
        filename: "orders.xlsx",
      };
    },
    // THE ORDER IMPORT (the-order-import-is-one-rpc-per-platform): one fixed log — two moves, one already there, one not
    // applied — so the dialog's step 3 runs its real hook. What was asked is kept for the story to read.
    shopeeOrderImport: (req) => orderImportLog("shopee", req),
    tiktokOrderImport: (req) => orderImportLog("tiktok", req),
    // THE RETURN ACCEPT (the-accept-is-the-status-return-completed) — returnAcceptStub.ts: the order's warehouse only, from
    // `return` only, a charge with its note; the labels are the story's.
    orderReturnAccept: (req) => orderReturnAccept(req),
    // returnAcceptStub.ts: a move into `return` follows orderMoves and is kept, so a forced return is then accepted.
    orderStatusChange: (req) => {
      statusChangeScenario.calls.push({
        teamId: req.teamId,
        orderIds: [...req.orderIds],
        to: req.to,
        // Paksa Dikemas — recorded only when sent, so a plain move's record is as it always was.
        ...(req.forced ? { forced: true as const } : {}),
      });
      const wasPending = new Set(req.orderIds.filter((id) => scenarioStatus(orderDetailFor(id) ?? { id, teamId: 0n, status: OrderStatus.UNSPECIFIED }).status === OrderStatus.PENDING));
      const answer = orderStatusChange(req);

      // A story that follows its moved rows (statusChangeScenario.keep): each move stands — the order reads in its new
      // status — and its history row (by ani, 61, the signed-in crew) joins the timeline with its forced mark.
      if (statusChangeScenario.keep) {
        for (const result of answer.results) {
          if (!result.moved) continue;

          const id = result.orderId.toString();
          // Past the confirm, the confirm's own row first — as the server writes it.
          const confirms = wasPending.has(result.orderId) && (req.to === OrderStatus.PICKED || req.to === OrderStatus.PACKED);
          returnAcceptScenario.statusOf = { ...returnAcceptScenario.statusOf, [id]: req.to };
          statusChangeScenario.logs = {
            ...statusChangeScenario.logs,
            [id]: [
              ...(statusChangeScenario.logs[id] ?? []),
              ...(confirms ? [OrderStatus.PROCESSED, req.to] : [req.to]).map((status, i) => ({
                id: 900n + BigInt(2 * statusChangeScenario.calls.length + i),
                status,
                from: 1,
                actorId: 61n,
                createdAtUnix: BigInt(Math.floor(Date.now() / 1000)),
                forced: req.forced && status === req.to,
              })),
            ],
          };
        }
      }

      return answer;
    },

    // The header above the table. Deliberately NOT narrowed by the STATUS: the counts are what you
    // read to decide which tab to open, so computing them per tab would empty the number you were
    // about to click. Every OTHER filter does apply, and that is the same rule from the other side —
    // a header counting a bigger population than the rows below it is a gap nothing on screen
    // explains.
    // The "created by" filter's feed (a-who-filter-lists-the-people-on-its-rows): everyone who typed in an order
    // this team may list, the latest first — never a member list. 0 is nobody.
    orderCreatorList: (req) => {
      const last = new Map<bigint, bigint>();
      for (const o of visibleOrders(req.teamId, undefined)) {
        if (o.createdByUserId === 0n) continue;
        if ((last.get(o.createdByUserId) ?? -1n) < o.createdAtUnix) last.set(o.createdByUserId, o.createdAtUnix);
      }

      const ids = [...last.keys()].sort((a, b) => (last.get(a)! < last.get(b)! ? 1 : -1));

      return {
        items: [
          {
            d: {
              case: "creator" as const,
              value: { mapData: Object.fromEntries(ids.map((id) => [id.toString(), { userId: id, lastAtUnix: last.get(id)! }])) },
            },
          },
        ],
        ids,
        pageInfo: { currentPage: 1, totalPage: 1, totalItems: BigInt(ids.length) },
      };
    },

    orderStat: (req) => {
      orderStatScenario.calls += 1;
      // The Tag filter it was asked with (orderTagScenario.ts) — the stat narrows by it as the list does.
      orderTagScenario.statTagIds = [...(req.filter?.tagIds ?? [])];
      const rows = visibleOrders(req.teamId, req.filter);

      // Per status, as the server's census: the units over every order, and the margin's inputs over the
      // MEASURABLE ones only, with how many it left out.
      const counts = new Map<
        OrderStatus,
        {
          status: OrderStatus;
          count: bigint;
          // Σ platform_total — doubles since selling 00041.
          value: number;
          itemCount: bigint;
          mpValue: number;
          goodsCost: number;
          fees: number;
          marginUnknown: bigint;
        }
      >();
      for (const o of rows) {
        const row = counts.get(o.status) ?? {
          status: o.status,
          count: 0n,
          value: 0,
          itemCount: 0n,
          mpValue: 0,
          goodsCost: 0,
          fees: 0,
          marginUnknown: 0n,
        };
        const measured = measurable(o);

        counts.set(o.status, {
          status: o.status,
          count: row.count + 1n,
          value: row.value + (o.platformTotal ?? 0),
          itemCount: row.itemCount + unitsOf(o.id),
          mpValue: row.mpValue + (measured ? (o.platformTotal ?? 0) : 0),
          goodsCost: row.goodsCost + (measured ? (o.goodsCost ?? 0) : 0),
          fees: row.fees + (measured ? (o.warehouseFee ?? 0) : 0),
          marginUnknown: row.marginUnknown + (measured ? 0n : 1n),
        });
      }

      // The money half: a rolling 30 days, CANCELLED excluded — a cancelled order is not a sale, and
      // counting one would let a team read revenue it never took.
      const cutoff = BigInt(Math.floor(Date.now() / 1000) - 30 * 86_400);
      const recent = rows.filter((o) => o.status !== OrderStatus.CANCEL && o.createdAtUnix >= cutoff);

      return {
        preview: {
          orders30d: BigInt(recent.length),
          revenue30d: recent.reduce((sum, o) => sum + (o.platformTotal ?? 0), 0),
        },
        // One entry per status that HAS orders; a status with none is ABSENT rather than a zero row,
        // exactly as the proto says. The page renders the gaps itself.
        byStatus: [...counts.values()],
      };
    },
  });

  service(OrderDraftService, {
    // The duplicate-ref warning's draft half (duplicateRefStub.ts) — the TEAM's drafts in the asked shop on the refs,
    // any author's, never a `manual` one; the form drops the draft it is finalizing.
    orderDraftByExternalRefs: (req) => orderDraftByExternalRefs(req),
    // A draft is team-scoped AND personal, and — unlike an order — it has only ONE side: it belongs
    // to the team that typed it. So this is a plain `teamId` match, and a warehouse's list is empty
    // because a warehouse never types one.
    // Newest first unless ASC is asked for — the server's `id DESC` default, which the drafts screen's
    // "oldest" card reverses to read the first draft ever written.
    //
    // `readyCount` is the WHOLE filtered set's (#16), by the list's own rule — draftGaps, which the server's
    // readyDrafts mirrors in SQL — so a story with more drafts than a page still reads the backlog, not the page.
    //
    // THE SEARCH AND THE SHOP (the-drafts-list-searches-and-filters-by-shop), as the server answers them: the term trimmed,
    // matched case-insensitively as a substring against the marketplace's order number, the buyer's name, phone and
    // username, the resi AND the titles on the draft's lines — a draft matching on several lines is listed ONCE (it is the
    // drafts that are filtered, never a join of their lines); the shop 0 = every shop. The total and `readyCount` are the
    // filtered set's, so the summary cards follow the filters. Every request is recorded for the stories.
    orderDraftList: (req) => {
      const asc = req.sort?.sortType === CommonSortType.ASC;
      orderDraftListScenario.requests.push({
        search: req.filter?.search,
        shopId: req.filter?.shopId,
        page: req.page?.page ?? 0,
        oldest: asc,
      });

      const term = (req.filter?.search ?? "").trim().toLowerCase();
      const shopId = req.filter?.shopId ?? 0n;
      const matches = (d: (typeof orderDrafts)[number]) =>
        [
          d.externalId,
          d.customerName,
          d.customerPhone,
          d.buyerUsername,
          d.receiptCode ?? "",
          ...(orderDraftItems[d.id.toString()] ?? []).map((item) => item.externalName),
        ].some((field) => field.toLowerCase().includes(term));

      const set = orderDrafts
        .filter((d) => d.teamId === req.teamId)
        .filter((d) => !req.filter?.source || d.source === req.filter.source)
        .filter((d) => shopId === 0n || d.shopId === shopId)
        .filter((d) => term === "" || matches(d))
        .slice()
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) * (asc ? 1 : -1));

      return {
        ...pagedColumnar("orderDraft", set, req.page),
        readyCount: BigInt(set.filter((d) => draftGaps(d as unknown as OrderDraft).length === 0).length),
      };
    },

    // The app's intake: the draft's lines come back as the platform's reference, never a mapping
    // (a-draft-stores-no-mapping).
    orderDraftPush: (req) => ({
      created: true,
      draft: {
        id: 901n,
        items: req.items.map((item, i) => ({
          id: BigInt(910 + i),
          externalSku: item.externalSku,
          externalName: item.externalName,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
        })),
      },
    }),
    orderDraftUpdate: (req) => ({ draft: { id: req.draftId } }),

    // ONE side, like the list: a draft another team typed is NotFound, never "forbidden".
    orderDraftDetail: (req) => {
      const draft = orderDraftDetailFor(req.draftId);
      if (!draft || draft.teamId !== req.teamId) {
        throw sellingRefusal("draft not found", Code.NotFound, { case: "draftNotFound", value: {} });
      }

      return { draft };
    },

    // Counts only the ids that are this team's — an id that is not the caller's is SKIPPED, not a
    // failure (order_draft.proto), so `deleted` can be smaller than what was asked. Stateless, like the
    // fulfilment steps: the list keeps its rows, and the story asserts on the toast.
    orderDraftDelete: (req) => ({
      deleted: req.draftIds.filter((id) => orderDrafts.some((d) => d.id === id && d.teamId === req.teamId))
        .length,
    }),
  });

  service(LiabilityService, {
    // One row per counterparty — what each of them owes this team, which is what a credit limit is
    // read against. `unsettledOnly` is honoured because the terms screen deliberately asks for
    // EVERY pair, including the square ones: a team at zero still has a limit worth seeing.
    liabilityPositionList: (req) => {
      liabilityListCalls.positions.push(req.filter);

      const scoped = positionsFor(req.teamId).filter(
        (p) =>
          (!req.filter?.unsettledOnly || p.balance !== 0) &&
          (!req.filter?.counterpartyId || p.counterpartyId === req.filter.counterpartyId),
      );

      // THE ROW FILTERS, before the page (backlog #34): the search over the counterparty team's name and code, its
      // type, and the pairs with a payment waiting on THIS team. A team the fixtures do not know never matches either.
      const needle = (req.filter?.q ?? "").trim().toLowerCase();
      const kind = req.filter?.counterpartyType ?? TeamType.UNSPECIFIED;
      const rows = scoped.filter((p) => {
        const team = teams.find((x) => x.id === p.counterpartyId);
        if ((needle || kind !== TeamType.UNSPECIFIED) && !team) return false;
        if (kind !== TeamType.UNSPECIFIED && team?.type !== kind) return false;
        if (
          needle &&
          !team!.name.toLowerCase().includes(needle) &&
          !team!.teamCode.toLowerCase().includes(needle)
        ) {
          return false;
        }
        if (
          req.filter?.awaitingOnly &&
          !paymentsTable.some(
            (x) => x.creditorTeamId === req.teamId && x.payerTeamId === p.counterpartyId && x.status === 1,
          )
        ) {
          return false;
        }
        // THE PAIRS THIS TEAM OWES (`owed_only` — Pembayaran's Buat Pembayaran): its side of the pair negative, as
        // LiabilityPaymentRecord's refusal reads it.
        if (req.filter?.owedOnly && !(p.balance < 0)) {
          return false;
        }
        return true;
      });

      // The summary is the UNNARROWED set — a search is not a scope (the-summary-is-tiles-on-the-list).
      const set = scoped;

      // ⚠ THE SUMMARY IS COMPUTED OVER `set`, NEVER OVER THE PAGE — the stub models the server, and
      // the whole point of these fields is that the tiles cannot be a reduce of what loaded. A stub
      // that summed the page would make the bug they retire untestable.
      const oldest = set
        .filter((p) => p.oldestUnsettledAtUnix > 0n)
        .sort((a, b) => Number(a.oldestUnsettledAtUnix - b.oldestUnsettledAtUnix))[0];

      const paged = pagedColumnarBy("position", rows, (p) => p.counterpartyId, req.page);

      // THE WAITING SLICE (data type 3 — the team page's two waiting cards, the-team-page-links-its-payments-to-
      // pembayaran): for each pair of the page, the payments still waiting either way, counted and summed over the
      // WHOLE payments table, as pair_waiting.go answers it — never only when the screen happens to have them loaded.
      if (req.dataRequest.includes(3)) {
        applyPaymentScenario();
        const mapData: Record<string, unknown> = {};
        for (const id of paged.ids) {
          const mine = paymentsTable.filter((x) => x.payerTeamId === req.teamId && x.creditorTeamId === id && x.status === 1);
          const theirs = paymentsTable.filter((x) => x.creditorTeamId === req.teamId && x.payerTeamId === id && x.status === 1);
          mapData[id.toString()] = {
            counterpartyId: id,
            mineCount: mine.length,
            mineAmount: mine.reduce((s, x) => s + x.amount, 0),
            theirsCount: theirs.length,
            theirsAmount: theirs.reduce((s, x) => s + x.amount, 0),
          };
        }
        (paged.items as { d: { case: string; value: { mapData: Record<string, unknown> } } }[]).push({
          d: { case: "waiting", value: { mapData } },
        });
      }

      return {
        ...paged,
        // Whole-set, as the server counts it: every payment recorded TO this team and not yet confirmed or
        // refused — the menu's count on Kewajiban reads it (`the-sidebar-is-in-sections`).
        awaitingConfirmation: paymentsTable.filter((p) => p.creditorTeamId === req.teamId && p.status === 1).length,
        totalReceivable: set.reduce((s, p) => (p.balance > 0 ? s + p.balance : s), 0),
        // A MAGNITUDE, as the wire carries it — direction is words on this screen, never a sign.
        totalPayable: set.reduce((s, p) => (p.balance < 0 ? s - p.balance : s), 0),
        oldestUnsettledCounterpartyId: oldest?.counterpartyId ?? 0n,
        oldestUnsettledAtUnix: oldest?.oldestUnsettledAtUnix ?? 0n,
      };
    },

    // The pair ledger — what the pair detail page reads.
    //
    // ⚠ `balance` is the pair's CURRENT net, not the sum of the returned window. The screen shows
    // both, and a stub deriving one from the other would hide a real difference between them.
    //
    // THE PERIOD AND THE DIRECTION NARROW BEFORE THE PAGE (backlog #34), and each row keeps its stored `balanceAfter` —
    // the running balance of the whole ledger, never re-summed over the cut.
    liabilityLogList: (req) => {
      liabilityListCalls.logs.push(req.filter);

      return {
        // ⚠ The slice is `log` — the oneof case since two-logs-two-names renamed the entry. Served as "entry", the
        // adapter read nothing and every pair's ledger tab drew empty in Storybook, with no story noticing.
        ...pagedColumnar(
          "log",
          ledgerFor(req.teamId, req.filter?.counterpartyId ?? 0n).filter(
            (e) =>
              inLiabilityPeriod(e.createdAtUnix, req.filter) &&
              (req.filter?.direction !== LiabilityLogDirection.RECEIVABLE || e.amount > 0) &&
              (req.filter?.direction !== LiabilityLogDirection.PAYABLE || e.amount < 0),
          ),
          req.page,
        ),
        // From the asking team's side — a debtor's story reads its pair with Gudang Pusat as owed.
        balance:
          positionsFor(req.teamId).find((p) => p.counterpartyId === req.filter?.counterpartyId)?.balance ?? 0,
      };
    },


    // The WAREHOUSE half — the fees it charged, split by source so the screen can pick which of them
    // it treats as earnings. It picks ORDER_FEE alone: COD reimburses cash already handed to a
    // courier, so summing every source and calling it income counts money nobody earned.
    liabilityDaily: (req) => {
      statementCalls.liability.push(req.groupBy);
      statementAsks.liability.push({ groupBy: req.groupBy, from: req.filter?.from ?? "", to: req.filter?.to ?? "" });
      refuseLongSpan(req.filter, req.groupBy);
      const days = periodDays(liabilityDays, req.teamId, req.filter);
      const bySource: Record<number, number> = {};

      const perDay = days.map((d) => {
        // A source with nothing that day is ABSENT rather than 0 — the contract's choice, and the
        // reason every reader of these maps has to default rather than index blindly.
        const sources: Record<number, number> = {};
        if (d.handlingFee !== 0) sources[LiabilitySourceType.ORDER_FEE] = d.handlingFee;
        if (d.codFee !== 0) sources[LiabilitySourceType.INCIDENTAL_FEE] = d.codFee;

        addInto(bySource, sources);

        return {
          date: d.date,
          entries: BigInt(Object.keys(sources).length),
          net: sumMap(sources),
          bySource: sources,
        };
      });

      const buckets = intoBuckets(perDay, req.groupBy, (into, day) => {
        into.entries += day.entries;
        into.net += day.net;
        into.bySource = { ...into.bySource };
        addInto(into.bySource, day.bySource);
      });

      return { days: buckets, totals: { net: sumMap(bySource), bySource } };
    },

    // The DEBTOR's side of a limit — one CREDIT item per creditor asked about, keyed by creditor id. Every creditor is
    // present, unlimited ones included; the asking team itself is dropped, as the server drops it.
    liabilityCreditByIds: (req) => ({
      items: Object.fromEntries(
        (req.filter?.ids ?? [])
          .filter((creditor) => creditor !== 0n && creditor !== req.teamId)
          .map((creditor) => {
            const { creditLimit, debt } = creditStanding(req.teamId, creditor);
            const key = creditor.toString();
            const credit = {
              creditorTeamId: creditor,
              // ⚠ Carried as undefined when absent — unlimited, never 0.
              creditLimit,
              debt,
              state: creditStateOf(creditLimit, debt),
            };

            return [key, { items: [{ d: { case: "credit" as const, value: { mapData: { [key]: credit } } } }] }];
          }),
      ),
    }),
  });

  service(LiabilityPaymentService, {
    // Both sides' payments for one pair. `awaitingMyConfirmation` is a SERVER-side filter, so the
    // stub honours it rather than letting the screen narrow — a paginated list filtered on the
    // client reports the unfiltered total beside the wrong rows.
    //
    // The period (the day it was recorded) and the SIDE — My payments / Their payments — are the server's too (backlog
    // #34): each tab its own page. So is the STATUS (each-payment-tab-splits-by-status — Pembayaran's status tabs;
    // UNSPECIFIED is every status).
    //
    // Each row carries *Paid from* by name and number (a-payment-opens-in-a-popup), read from the payer's account as the
    // server reads financial_account_service — the list's answer alone; the write RPCs' leave them empty.
    liabilityPaymentList: (req) => {
      applyPaymentScenario();
      liabilityListCalls.payments.push(req.filter);
      const side = req.filter?.side ?? LiabilityPaymentSide.UNSPECIFIED;
      const status = req.filter?.status ?? 0;

      return pagedColumnar(
        "payment",
        paymentsTable
          .filter(
            (p) =>
              // The asking team's payments with that counterparty, either way — never another pair's. No counterparty
              // (0) is EVERY team's (Kewajiban ▸ Pembayaran, liability-is-its-own-menu-of-three): any payment the asking
              // team paid or was paid, as payment_list.go answers it.
              (req.filter?.counterpartyId
                ? (p.payerTeamId === req.teamId && p.creditorTeamId === req.filter.counterpartyId) ||
                  (p.creditorTeamId === req.teamId && p.payerTeamId === req.filter.counterpartyId)
                : p.payerTeamId === req.teamId || p.creditorTeamId === req.teamId) &&
              (!req.filter?.awaitingMyConfirmation || p.status === 1) &&
              (side !== LiabilityPaymentSide.PAID || p.payerTeamId === req.teamId) &&
              (side !== LiabilityPaymentSide.RECEIVED || p.creditorTeamId === req.teamId) &&
              (!status || p.status === status) &&
              inLiabilityPeriod(p.createdAtUnix, req.filter),
          )
          // Newest first, as the server's `id DESC` — every team's list and one team's alike (the team filter,
          // the-team-page-links-its-payments-to-pembayaran: the new payment on top).
          .sort((a, b) => Number(b.id - a.id))
          .map(withPaidFrom),
        req.page,
      );
    },

    // RECORD — the payer's claim. ⚠ IT POSTS NOTHING: a recorded payment is pending until the creditor
    // accepts it, so the stub adds the row and leaves every balance where it was.
    //
    // ⚠ *Paid from* is REQUIRED, as the contract's `gt = 0` makes it — so a screen that forgot to send the
    // account it picked fails here, the way it would against the server.
    liabilityPaymentRecord: (req) => {
      if (!req.fromAccountId) {
        throw new ConnectError("from_account_id: value must be greater than 0", Code.InvalidArgument);
      }

      // ⚠ ONLY THE TEAM THAT OWES RECORDS A PAYMENT (the-debtor-claims-the-creditor-decides) — the payer's side of the
      // pair must be negative, as the server reads it; the creditor and a square pair are refused alike.
      const owes = positionsFor(req.teamId).find((p) => p.counterpartyId === req.creditorTeamId)?.balance ?? 0;
      if (owes >= 0) {
        throw liabilityRefusal(
          "your team owes this team nothing right now, so there is no payment to record — only the team that owes records a payment",
          Code.FailedPrecondition,
          { case: "nothingToPay", value: { creditorTeamId: req.creditorTeamId } },
        );
      }

      const row = {
        id: nextPaymentId++,
        payerTeamId: req.teamId,
        creditorTeamId: req.creditorTeamId,
        amount: req.amount,
        status: 1,
        note: req.note,
        recordedBy: 1n,
        recordedIsOverride: false,
        confirmedBy: 0n,
        createdAtUnix: BigInt(Math.floor(Date.now() / 1000)),
        confirmedAtUnix: 0n,
        documentIds: [...req.documentIds],
        reason: "",
        fromAccountId: req.fromAccountId,
        toAccountId: 0n,
      };
      paymentsTable.unshift(row);
      // Paying answers the request — the server clears it in the same transaction.
      paymentRequestsTable = paymentRequestsTable.filter(
        (r) => !(r.creditorTeamId === req.creditorTeamId && r.debtorTeamId === req.teamId),
      );

      return { payment: row };
    },

    // ACCEPT — the `yes` arm, and the only act that lets a balance go down. The positions are signed
    // from team 11's side, so a payment FROM the counterparty shrinks what they owe us, and a payment
    // TO them shrinks what we owe them.
    //
    // ⚠ *Received into* is REQUIRED, as the contract makes it — accepting is final, so the stub refuses a
    // screen that did not send the account the money landed in.
    liabilityPaymentConfirm: (req) => {
      if (!req.toAccountId) {
        throw new ConnectError("to_account_id: value must be greater than 0", Code.InvalidArgument);
      }

      const row = paymentsTable.find((p) => p.id === req.paymentId);

      if (!row) {
        throw liabilityRefusal("payment not found", Code.NotFound, { case: "paymentNotFound", value: {} });
      }

      if (row.status !== 1) {
        throw liabilityRefusal("only a recorded payment can be confirmed", Code.FailedPrecondition, {
          case: "paymentNotConfirmable",
          value: {},
        });
      }

      row.status = 2;
      row.confirmedBy = 1n;
      row.confirmedAtUnix = BigInt(Math.floor(Date.now() / 1000));
      row.toAccountId = req.toAccountId;
      // An acceptance fills both pairs — `confirmed_*` stays the acceptance's alone, `decided_*` every decision's.
      stampDecision(row);

      const theyPaid = positionsTable.find((p) => p.counterpartyId === row.payerTeamId);
      const wePaid = positionsTable.find((p) => p.counterpartyId === row.creditorTeamId);
      if (theyPaid) {
        theyPaid.balance -= row.amount;
      } else if (wePaid) {
        wePaid.balance += row.amount;
      }

      return { payment: row };
    },

    // REQUEST — the creditor's notice (a-creditor-may-request-payment). It moves nothing; a pair that owes nothing is
    // refused, as the server refuses it, and a second request replaces the first with the moment's figure.
    liabilityPaymentRequestSend: (req) => {
      const owed = positionsFor(req.teamId).find((p) => p.counterpartyId === req.debtorTeamId)?.balance ?? 0;

      if (owed <= 0) {
        throw liabilityRefusal("the debtor owes this team nothing now, so there is nothing to ask for", Code.FailedPrecondition, {
          case: "nothingOwed",
          value: { debtorTeamId: req.debtorTeamId },
        });
      }

      const request = {
        creditorTeamId: req.teamId,
        debtorTeamId: req.debtorTeamId,
        amount: owed,
        requestedByUserId: 1n,
        requestedAtUnix: BigInt(Math.floor(Date.now() / 1000)),
      };
      paymentRequestsTable = [
        ...paymentRequestsTable.filter((r) => !(r.creditorTeamId === req.teamId && r.debtorTeamId === req.debtorTeamId)),
        request,
      ];

      return { request };
    },

    // REJECT — the `no` arm of §Payment Flow. ⚠ IT POSTS NOTHING, so unlike confirm the stub mutates
    // only the claim's own row: a stub that also moved a balance would be modelling the bug this
    // state exists to prevent.
    liabilityPaymentReject: (req) => {
      const row = paymentsTable.find((p) => p.id === req.paymentId);

      if (!row) {
        throw liabilityRefusal("payment not found", Code.NotFound, { case: "paymentNotFound", value: {} });
      }

      if (row.status !== 1) {
        throw liabilityRefusal("only a recorded payment can be rejected", Code.FailedPrecondition, {
          case: "paymentNotRejectable",
          value: {},
        });
      }

      row.status = 4;
      row.reason = req.reason;
      stampDecision(row);

      return { payment: row };
    },

    // CANCEL — the PAYER takes its own pending claim back (a-pending-payment-is-cancelled-by-its-selling-team). As the
    // server: another team's payment is NOT FOUND (the scope is the payer), anything but pending is refused, and IT POSTS
    // NOTHING — only the claim's row changes, and the creditor's awaiting count drops it.
    liabilityPaymentCancel: (req) => {
      applyPaymentScenario();
      const row = paymentsTable.find((p) => p.id === req.paymentId && p.payerTeamId === req.teamId);

      if (!row) {
        throw liabilityRefusal("payment not found", Code.NotFound, { case: "paymentNotFound", value: {} });
      }

      if (row.status !== 1) {
        throw liabilityRefusal(
          "only a pending payment can be cancelled — once the team you paid accepts or rejects it, or it is cancelled already, it stays as it is",
          Code.FailedPrecondition,
          { case: "paymentNotCancellable", value: {} },
        );
      }

      row.status = 5;
      stampDecision(row);

      // The positions are signed from Gudang Pusat's (11) side: a claim TO it no longer waits on it.
      const waiting = row.creditorTeamId === 11n ? positionsTable.find((p) => p.counterpartyId === row.payerTeamId) : undefined;
      if (waiting && waiting.awaitingConfirmation > 0) {
        waiting.awaitingConfirmation -= 1;
      }

      return { payment: row };
    },
  });

  // UPLOADS — see `stubUploads()` above for the PUT in the middle. The e2e still exercise the real
  // storage path; this only lets a story (and the person reviewing it) actually attach a file.
  service(DocumentService, {
    requestUpload: (req) => {
      // A story refusing the uploads (uploadScenario.ts) gets the server's words back, as a real refusal.
      if (uploadScenario.refusal) {
        throw new ConnectError(uploadScenario.refusal, Code.Unavailable);
      }
      // An app's file (document_service's APP_FILE): the root team's alone, up to 50 MiB — as the server refuses it.
      if (req.resourceType === DocumentResourceType.APP_FILE) {
        if (req.teamId !== 1n) throw new ConnectError("an app file is uploaded by the root team only", Code.PermissionDenied);
        if (req.sizeBytes > 50n * 1024n * 1024n) {
          throw documentRefusal("the file is larger than 50 MiB", Code.InvalidArgument, {
            case: "fileTooLarge",
            value: { sizeBytes: req.sizeBytes, maxBytes: 50n * 1024n * 1024n, resourceType: req.resourceType },
          });
        }
      }
      // An app's icon (APP_ICON): the root team's alone, a PNG / JPEG / WebP of at most 1 MiB — as the server refuses it.
      if (req.resourceType === DocumentResourceType.APP_ICON) {
        if (req.teamId !== 1n) throw new ConnectError("an app icon is uploaded by the root team only", Code.PermissionDenied);
        if (!["image/png", "image/jpeg", "image/webp"].includes(req.contentType)) {
          throw documentRefusal("an app icon is a PNG, JPEG or WebP picture", Code.InvalidArgument, { case: "appIconWrongType", value: {} });
        }
        if (req.sizeBytes > 1024n * 1024n) {
          throw documentRefusal("the icon is larger than 1 MiB", Code.InvalidArgument, {
            case: "fileTooLarge",
            value: { sizeBytes: req.sizeBytes, maxBytes: 1024n * 1024n, resourceType: req.resourceType },
          });
        }
      }
      const token = `upload-${++uploadSeq}`;
      pendingUploads.set(token, {
        teamId: req.teamId,
        resourceType: req.resourceType,
        filename: req.filename,
        mimeType: req.contentType,
        sizeBytes: req.sizeBytes,
      });

      return {
        uploadUrl: `${STUB_UPLOAD_ORIGIN}/${token}`,
        method: "PUT",
        headers: { "Content-Type": req.contentType },
        uploadToken: token,
        expiresAtUnix: BigInt(Math.floor(Date.now() / 1000) + 15 * 60),
      };
    },
    confirmUpload: (req) => {
      const pending = pendingUploads.get(req.uploadToken);
      if (!pending?.objectUrl) {
        // No upload for the token, or its bytes never landed — the server's two cases (no_pending_upload,
        // file_not_uploaded), under the stub's one sentence and code.
        throw documentRefusal("upload not found, or its bytes were never PUT", Code.NotFound, {
          case: pending ? "fileNotUploaded" : "noPendingUpload",
          value: {},
        });
      }
      pendingUploads.delete(req.uploadToken);

      const id = `stub-${req.uploadToken}`;
      uploadedDocs.set(id, pending.objectUrl);
      const publicUrl = PUBLIC_DOCUMENTS.has(pending.resourceType) ? pending.objectUrl : "";
      // An app's file is what AppVersionCreate may name next (appStub.ts).
      if (pending.resourceType === DocumentResourceType.APP_FILE) {
        recordAppFile({ documentId: id, teamId: pending.teamId, filename: pending.filename, sizeBytes: pending.sizeBytes });
      }
      // An app's icon is what AppCreate / AppUpdate may name next — its public URL the picture's own bytes.
      if (pending.resourceType === DocumentResourceType.APP_ICON) {
        recordAppIcon({ documentId: id, teamId: pending.teamId, publicUrl });
      }

      return {
        document: {
          id,
          teamId: pending.teamId,
          resourceType: pending.resourceType,
          filename: pending.filename,
          mimeType: pending.mimeType,
          sizeBytes: pending.sizeBytes,
          publicUrl,
          thumbnailUrl: publicUrl,
        },
      };
    },
    // A payment's proof is SHARED with the creditor as it is uploaded (useProofUpload). The stub has
    // no reader ACL to widen, so the share only has to succeed.
    shareDocument: () => ({}),
    // A document uploaded in this story opens its own bytes; a fixture id (a proof the fixtures name)
    // gets a placeholder, as before.
    getDownloadUrl: (req) => ({
      url: uploadedDocs.get(req.documentId) ?? `https://example.invalid/proof/${req.documentId}`,
    }),
  });

  service(LiabilityTermsService, {
    // ⚠ Keyed by counterparty, and the DEFAULT row's key is 0 — see pagedColumnarBy.
    liabilityTermsList: (req) =>
      pagedColumnarBy(
        "terms",
        [
          ...termsTable.filter((x) => x.teamId === req.teamId),
          ...(liabilityPairScenario.termsOf[req.teamId.toString()] ?? []),
        ],
        (x) => x.counterpartyId,
        req.page,
      ),

    // Create-or-update on (team, counterparty), as the server does.
    //
    // ⚠ `creditLimit` is carried through as `undefined` when absent, NEVER coerced to 0. That
    // coercion is the exact bug the optional field exists to prevent, and a stub that flattened it
    // would make the screen's three-way control untestable.
    liabilityTermsSet: (req) => {
      const row = {
        teamId: req.teamId,
        counterpartyId: req.counterpartyId,
        creditLimit: req.creditLimit,
        reason: req.reason,
      };

      const at = termsTable.findIndex(
        (x) => x.teamId === req.teamId && x.counterpartyId === req.counterpartyId,
      );
      if (at >= 0) termsTable[at] = row;
      else termsTable = [...termsTable, row];

      return { terms: row };
    },

    // A real delete — the only way to say "unlimited" once a limit exists.
    liabilityTermsDelete: (req) => {
      termsTable = termsTable.filter(
        (x) => !(x.teamId === req.teamId && x.counterpartyId === req.counterpartyId),
      );
      return {};
    },

    // The period — the day a limit CHANGED, a Jakarta day — narrows before the page (backlog #34).
    liabilityTermsHistoryList: (req) => {
      liabilityListCalls.termsHistory.push(req.filter);

      return pagedColumnarBy(
        "change",
        liabilityTermsChanges.filter(
          (c) =>
            (req.filter?.counterpartyId === undefined || c.counterpartyId === req.filter.counterpartyId) &&
            inLiabilityPeriod(c.changedAtUnix, req.filter),
        ),
        (c) => c.id,
        req.page,
      );
    },
  });

  service(ExpenseService, {
    // The expenses screen: list, record and adjust, on a writeable store (expenseStub.ts).
    ...expenseService,
    // The half BOTH modes subtract. One expense record per kind per day, so a day's total and its
    // entry count are both derived from the fixture's map and cannot disagree with each other.
    expenseDaily: (req) => {
      statementCalls.expense.push(req.groupBy);
      statementAsks.expense.push({ groupBy: req.groupBy, from: req.filter?.from ?? "", to: req.filter?.to ?? "" });
      // expense_service's own case for san_period's span (period_too_long), as refusals.go sends it.
      refuseLongSpan(req.filter, req.groupBy, (sentence, maxBuckets) =>
        expenseRefusal(sentence, Code.InvalidArgument, {
          case: "periodTooLong",
          value: { group: req.groupBy === GroupType.UNSPECIFIED ? GroupType.DAILY : req.groupBy, maxBuckets },
        }),
      );
      const wanted = req.filter?.kind ?? ExpenseKind.UNSPECIFIED;
      const byKindTotal: Record<number, number> = {};

      const perDay = periodDays(expenseDays, req.teamId, req.filter)
        .map((d) => {
          // UNSPECIFIED is the "any kind" filter (#170), not a kind of its own — so narrowing is
          // exactly dropping the other keys, and a day left holding nothing drops out of the series
          // rather than reporting a 0 the sparse contract says should be absent.
          const only = d.byKind[wanted];
          const byKind: Record<number, number> =
            wanted === ExpenseKind.UNSPECIFIED
              ? { ...d.byKind }
              : only === undefined
                ? {}
                : { [wanted]: only };

          addInto(byKindTotal, byKind);

          return {
            date: d.date,
            entries: BigInt(Object.keys(byKind).length),
            total: sumMap(byKind),
            byKind,
          };
        })
        .filter((d) => d.entries > 0n);

      const buckets = intoBuckets(perDay, req.groupBy, (into, day) => {
        into.entries += day.entries;
        into.total += day.total;
        into.byKind = { ...into.byKind };
        addInto(into.byKind, day.byKind);
      });

      return { days: buckets, totals: { total: sumMap(byKindTotal), byKind: byKindTotal } };
    },
  });

  // The MARKETPLACE payout ledger. The fixtures are the design prototype's own
  // (src/pages/order-settlement/fixtures.ts), so a story asserts against the same numbers the
  // accepted design was reviewed with.
  service(SettlementService, {
    // The list's page — the asking team's accounts, from the order fixtures (settlementListStub.ts), whose refs
    // OrderRefsByIds answers above.
    orderSettlementList: (req) => orderSettlementList(req),
    orderSettlementDetail: (req) => {
      // WHO ASKED, AS WHICH TEAM — the root team's order page asks as the order's selling team (settlementScenario.ts).
      settlementScenario.reads.push({ teamId: req.teamId, orderId: req.orderId });
      if (settlementScenario.refuseRead) {
        throw new ConnectError("this order's settlement belongs to another team", Code.PermissionDenied);
      }

      // ⚠ THE TWO FIXTURE SETS WERE AUTHORED INDEPENDENTLY. The settlement prototype predates this
      // contract and numbers its orders 1-6; the order fixtures use 101+. Rather than renumber either
      // (both are reviewed artefacts), order 101 — the one written out in full — is bridged to the
      // WORKED example, which is the settlement design's own headline case.
      const found =
        req.orderId === 101n
          ? settlementFixtures.worked
          : settlementFixtures.allOrders.find((o) => o.orderId === req.orderId);

      // ⚠ ABSENT IS NOT EMPTY — the real service answers NotFound for an order never settled, and
      // the tab renders "not settled yet" rather than a zeroed panel.
      if (!found) throw settlementRefusal("no settlement account", Code.NotFound, { case: "noAccount", value: {} });

      // ⚠ THE ACCOUNT IS THE ORDER'S SELLING TEAM'S (settlement_detail.go `errWrongTeam`): asked as any other team — the
      // root team's own id, a warehouse — the real service refuses it, and never answers NotFound.
      const sellingTeam = orders.find((o) => o.id === req.orderId)?.teamId;
      if (sellingTeam !== undefined && req.teamId !== sellingTeam) {
        throw new ConnectError("this order's settlement belongs to another team", Code.PermissionDenied);
      }

      return {
        settlement: {
          orderId: found.orderId,
          initialTotal: found.initialTotal,
          deductionTotal: found.deductionTotal,
          lastBalance: found.lastBalance,
          teamId: 1n,
          shopId: 1n,
        },
        entries: found.entries.map((e, i) => ({
          id: BigInt(i + 1),
          uniqueId: e.uniqueId,
          orderId: found.orderId,
          shopId: 1n,
          teamId: 1n,
          actorId: 1n,
          sourceType: stubSourceType[e.sourceType],
          settlementType: stubSettlementType[e.settlementType],
          change: e.change,
          orderBalance: e.balance,
          occurredOn: e.occurredOn,
          postedOn: e.postedOn,
          reversesId: e.reversesId ? BigInt(e.reversesId) : 0n,
          note: e.note ?? "",
          actorName: e.actorName,
        })),
      };
    },
    // Shop Entries — a shop's own rows (shopEntriesStub.ts).
    shopSettlementEntryList,
  });
  // The ledger's one write — served for a shop entry (shopEntriesStub.ts): a row's reversal, or a row posted by hand
  // from Tambah Entri; any order post stays unanswered, as before.
  service(SettlementWriteService, { settlementPost: shopEntrySettlementPost });

  // THE SETTLEMENT METRICS, folded from one ledger book (fixtures: settlementBook) by the service's own rules —
  // settlementAnalyticStub.ts.
  service(SettlementAnalyticService, settlementAnalyticService);

  // The settlement importer, served with the rules it owns: another team's file is absent, and each
  // import runs whether or not its stream is still being read.
  // The financial accounts — the prototype stub, in its own module because it is the whole service
  // (financialAccountStub.ts): a writeable ledger plus the reports read from it.
  service(FinancialAccountService, financialAccountService);
  service(FinancialAccountAnalyticService, financialAccountAnalyticService);
  // Laporan Keuangan (#450's read) — played from the made-up book its prototype was accepted on (financialReportStub.ts).
  service(FinancialReportService, financialReportService);

  service(SettlementImporterService, {
    uploadedFileList: (req) => {
      const rows = importsNow()
        .filter((f) => f.teamId === req.teamId)
        .filter((f) => !req.filter?.shopId || f.shopId === req.filter.shopId)
        .filter((f) => !req.filter?.platform || f.platform === req.filter.platform)
        .filter((f) => !req.filter?.statuses?.length || req.filter.statuses.includes(f.status));

      return pagedColumnar("file", rows, req.page as PageReq);
    },
    uploadedFileByIds: async (req) => {
      if (settlementImportScenario.fileHoldMs > 0) await sleep(settlementImportScenario.fileHoldMs);
      return byIds(
        "file",
        importsNow().filter((f) => f.teamId === req.teamId),
        req.filter?.ids ?? [],
      );
    },
    uploadedFileLineList: async (req) => {
      if (settlementImportScenario.linesHoldMs > 0) await sleep(settlementImportScenario.linesHoldMs);
      const fileId = req.filter?.uploadedFileId ?? 0n;
      const owned = importsNow().some((f) => f.id === fileId && f.teamId === req.teamId);
      const outcomes = req.filter?.outcomes ?? [];
      const reasons = req.filter?.reasons ?? [];
      const rows = owned
        ? importLinesNow()
            .filter((l) => l.uploadedFileId === fileId)
            .filter((l) => outcomes.length === 0 || outcomes.includes(l.outcome))
            .filter((l) => reasons.length === 0 || reasons.includes(l.reason))
        : [];

      return pagedColumnar("line", rows, req.page as PageReq);
    },
    tiktokSettlementImport: (req) => stubImport(req, Marketplace.TIKTOK),
    shopeeSettlementImport: (req) => stubImport(req, Marketplace.SHOPEE),
  });
},
// The order form's lock (orderAnswerStub.ts): a client-side interceptor, where a real fetch fails — a dropped
// connection, a held (slow) answer, a reply lost after the server placed the order.
{ transport: { interceptors: [orderAnswerInterceptor] } });
