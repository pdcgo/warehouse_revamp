import { createClient } from "@connectrpc/connect";
import { AuthService, UserService } from "../gen/warehouse/user/v1/user_pb";
import { AgentService } from "../gen/warehouse/user/v1/agent_pb";
import { TeamService } from "../gen/warehouse/team/v1/team_pb";
import { ProductService } from "../gen/warehouse/product/v1/product_pb";
import { BundleService } from "../gen/warehouse/product/v1/bundle_pb";
import { ShopService } from "../gen/warehouse/selling/v1/selling_pb";
import { OrderService } from "../gen/warehouse/selling/v1/order_pb";
import { OrderDraftService } from "../gen/warehouse/selling/v1/order_draft_pb";
import { OrderAnalyticService } from "../gen/warehouse/selling/v1/order_analytic_pb";
import { TeamReturnConfigurationService } from "../gen/warehouse/selling/v1/return_configuration_pb";
import { WarehouseFeeService } from "../gen/warehouse/warehouse/v1/warehouse_fee_pb";
import { WarehouseInfoService } from "../gen/warehouse/warehouse/v1/warehouse_info_pb";
import { ShipmentChannelService } from "../gen/warehouse/shipment/v1/shipment_pb";
import { ReceiptService } from "../gen/warehouse/shipment/v1/receipt_pb";
import { ShipmentTrackingService } from "../gen/warehouse/shipment/v1/tracking_pb";
import { CategoryService } from "../gen/warehouse/category/v1/category_pb";
import { DocumentService } from "../gen/warehouse/document/v1/document_pb";
import { InventoryService } from "../gen/warehouse/inventory/v1/inventory_pb";
import { RackService } from "../gen/warehouse/inventory/v1/rack_pb";
import { RestockRequestService } from "../gen/warehouse/inventory/v1/restock_request_pb";
import { WarehouseTransferService } from "../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { CustomShipmentService } from "../gen/warehouse/inventory/v1/custom_shipment_pb";
import { OpnameService } from "../gen/warehouse/inventory/v1/opname_pb";
import { FoundRequestService } from "../gen/warehouse/inventory/v1/found_request_pb";
import { AdjustmentService as StockAdjustmentService } from "../gen/warehouse/stock/v1/adjustment_pb";
import { MoveService as StockMoveService } from "../gen/warehouse/stock/v1/move_pb";
import { RackService as StockRackService } from "../gen/warehouse/stock/v1/rack_pb";
import { RestockService as StockRestockService } from "../gen/warehouse/stock/v1/restock_pb";
import { SkuService as StockSkuService } from "../gen/warehouse/stock/v1/sku_pb";
import { SupplierService } from "../gen/warehouse/supplier/v1/supplier_pb";
import { SupplierChannelService } from "../gen/warehouse/supplier/v1/supplier_channel_pb";
import { SupplierAnalyticService } from "../gen/warehouse/supplier/v1/supplier_analytic_pb";
import { RegionService } from "../gen/warehouse/region/v1/region_pb";
import { ExpenseService } from "../gen/warehouse/expense/v1/expense_pb";
import {
  LiabilityPaymentService,
  LiabilityService,
  LiabilityTermsService,
} from "../gen/warehouse/liability/v1/liability_pb";
import { SettlementService, SettlementWriteService } from "../gen/warehouse/settlement/v1/settlement_pb";
import { SettlementAnalyticService } from "../gen/warehouse/settlement/v1/settlement_analytic_pb";
import { SettlementImporterService } from "../gen/warehouse/settlement_importer/v1/settlement_importer_pb";
import { FinancialAccountService } from "../gen/warehouse/financial_account/v1/financial_account_pb";
import { FinancialAccountAnalyticService } from "../gen/warehouse/financial_account/v1/financial_account_analytic_pb";
import { InventoryAnalyticService } from "../gen/warehouse/inventory/v1/inventory_analytic_pb";
import { ExpenseAnalyticService } from "../gen/warehouse/expense/v1/expense_analytic_pb";
import { LiabilityAnalyticService } from "../gen/warehouse/liability/v1/liability_analytic_pb";
import { AppService } from "../gen/warehouse/app/v1/app_pb";
import { NotificationService } from "../gen/warehouse/notification/v1/notification_pb";
import { FinancialReportService } from "../gen/warehouse/financial_report/v1/financial_report_pb";
import { transport } from "../transport";

// One client per service, created once. The transport attaches the bearer token; the CURRENT
// TEAM is never attached automatically — it is a message field, so each caller passes it.
export const authClient = createClient(AuthService, transport);
export const userClient = createClient(UserService, transport);
// The AI agents a person connects to read a team through our MCP endpoint (docs/business/mcp) — the connect page, the
// person's own connections on /profile, and the team owner's view on Settings. The OAuth endpoints are plain HTTP.
export const agentClient = createClient(AgentService, transport);
export const teamClient = createClient(TeamService, transport);
export const productClient = createClient(ProductService, transport);
// A selling team's picking recipes (docs/business/product/product_bundle.md).
export const bundleClient = createClient(BundleService, transport);
export const shopClient = createClient(ShopService, transport);
export const orderClient = createClient(OrderService, transport);
export const orderAnalyticClient = createClient(OrderAnalyticService, transport);
// Drafts are PERSONAL as well as team-scoped (#192): the server narrows every call to the caller,
// so a draft never appears for a colleague however the client asks.
export const orderDraftClient = createClient(OrderDraftService, transport);
// Where a selling team's returns are received (the-return-warehouse-lives-in-team-return-configurations).
export const teamReturnConfigurationClient = createClient(TeamReturnConfigurationService, transport);
// What a warehouse charges per order (warehouse-prices-balance-records).
export const warehouseFeeClient = createClient(WarehouseFeeService, transport);
// The warehouse PROFILE — hours, location, closures, and whether it receives orders now
// (the-warehouse-profile-lives-in-warehouse-service).
export const warehouseInfoClient = createClient(WarehouseInfoService, transport);
// The ONE courier catalogue (docs/business/shipment) — public reads, root writes.
export const shipmentChannelClient = createClient(ShipmentChannelService, transport);
// A resi's courier tracking, read through Biteship (an-orders-tracking-is-read-through-biteship) — signed in; the server
// keeps the last answer per courier + resi, so a repeat view costs no lookup.
export const shipmentTrackingClient = createClient(ShipmentTrackingService, transport);
// Reads an uploaded shipping label (receipt-check-is-shipments) — signed in, stores nothing.
export const receiptClient = createClient(ReceiptService, transport);
export const categoryClient = createClient(CategoryService, transport);
export const documentClient = createClient(DocumentService, transport);
export const inventoryClient = createClient(InventoryService, transport);
// The vendors a selling team buys from, and their stores — served by supplier_service. Reads cross teams,
// writes do not (the-supplier-gets-its-own-service).
export const supplierClient = createClient(SupplierService, transport);
export const supplierChannelClient = createClient(SupplierChannelService, transport);
// A supplier's figures — folded from the restock's accept (the-figures-screens-are-accepted).
export const supplierAnalyticClient = createClient(SupplierAnalyticService, transport);
// Racks belong to ONE warehouse — the team in the request body IS that warehouse (#129).
export const rackClient = createClient(RackService, transport);
export const restockClient = createClient(RestockRequestService, transport);
// A selling team moving its own stock between two warehouses (docs/business/inventory/warehouse_transfer.md), served by
// inventory_service on the decided ledgers; Storybook's stub plays the same rules.
export const warehouseTransferClient = createClient(WarehouseTransferService, transport);
// A parcel the warehouse sends that is not a marketplace order — a sample, or a restock's broken units back to its
// supplier (docs/business/custom_shipments), served by inventory_service beside the transfer.
export const customShipmentClient = createClient(CustomShipmentService, transport);
// The stock count — a prototype until design_accept: the server answers Unimplemented, Storybook's stub plays it.
export const opnameClient = createClient(OpnameService, transport);
// A found at the shelf waiting for the warehouse Owner or Admin (an-adjust-found-waits-for-the-owner-or-admin) — a
// PROTOTYPE until design_accept: the server answers Unimplemented, Storybook's stub (foundRequestStub.ts) plays it.
export const foundRequestClient = createClient(FoundRequestService, transport);
// stock_service — Thoni's design (docs/business/stock_thoni), served by backend/services/stock_service.
export const stockAdjustmentClient = createClient(StockAdjustmentService, transport);
export const stockMoveClient = createClient(StockMoveService, transport);
export const stockRackClient = createClient(StockRackService, transport);
export const stockRestockClient = createClient(StockRestockService, transport);
export const stockSkuClient = createClient(StockSkuService, transport);
// Global reference data — regions are the same for everyone, so no team travels with these calls.
export const regionClient = createClient(RegionService, transport);
export const expenseClient = createClient(ExpenseService, transport);
// The ledger of what teams owe each other (#185). Read-only for now: the payment and terms services
// are declared in the same proto and land with #188/#189 — and the ledger WRITE path is in-process
// by design, so it has no client here and never will.
export const liabilityClient = createClient(LiabilityService, transport);
export const liabilityPaymentClient = createClient(LiabilityPaymentService, transport);
export const liabilityTermsClient = createClient(LiabilityTermsService, transport);
// The MARKETPLACE payout ledger — not liability above, which is what teams owe each other. Reads and
// writes are separate proto services, so the reads could ship before the write path existed.
export const settlementClient = createClient(SettlementService, transport);
export const settlementWriteClient = createClient(SettlementWriteService, transport);
// The REPORTS folded from that ledger. Its maintenance service (replay, prune) is a developer's tool
// with a [ROOT, ADMIN] policy and no screen, so it has no client here.
export const settlementAnalyticClient = createClient(SettlementAnalyticService, transport);
// The platform statements that FEED that ledger — a file in, rows posted, the import streamed.
export const settlementImporterClient = createClient(SettlementImporterService, transport);
// The money a team actually HOLDS — its bank, wallet and cash accounts (docs/business/financial_account).
// Served by backend/services/financial_account_service; its withdrawals arrive from settlement's event.
export const financialAccountClient = createClient(FinancialAccountService, transport);
export const financialAccountAnalyticClient = createClient(FinancialAccountAnalyticService, transport);
// Lost stock on the Analytic composer — served by inventory_service (inventory_analytic.proto).
export const inventoryAnalyticClient = createClient(InventoryAnalyticService, transport);
// Ads expense and Expenses on the Analytic composer — served by expense_service (expense_analytic.proto).
export const expenseAnalyticClient = createClient(ExpenseAnalyticService, transport);
// Hutang & Piutang on the Analytic composer — served by liability_service (liability_analytic.proto); live since
// 2026-12-21 (the-hutang-piutang-prototype-is-accepted), asked only for the roles its request admits.
export const liabilityAnalyticClient = createClient(LiabilityAnalyticService, transport);
// The apps Root publishes and the teams download (root-publishes-apps-and-the-teams-download-them) — served by
// backend/services/app_service. Its files go up through documentClient (an APP_FILE of the root team).
export const appClient = createClient(AppService, transport);
// The team's notification feed — the menu's Notifikasi and its page (the-bell-is-a-teams-notification-feed), served by
// backend/services/notification_service. A browser only reads it and marks it read: the items are written by the
// service's own event listeners.
export const notificationClient = createClient(NotificationService, transport);
// A team's Laporan Keuangan — its Laba Rugi and Neraca (the-financial-report-is-laba-rugi-and-neraca), served by
// backend/services/financial_report_service, which owns no table: every figure is read live from the service that owns it.
export const financialReportClient = createClient(FinancialReportService, transport);

// rpcError turns a Connect error into something a human can read — the code never, the server's sentence when it was
// written for a person, else a translated one (api/rpcError.ts).
export { rpcError } from "./rpcError";
