//go:build wireinject
// +build wireinject

package main

import (
	"github.com/google/wire"

	app_v1 "github.com/pdcgo/warehouse_revamp/backend/services/app_service/app_v1"
	category_v1 "github.com/pdcgo/warehouse_revamp/backend/services/category_service/category_v1"
	document_v1 "github.com/pdcgo/warehouse_revamp/backend/services/document_service/document_v1"
	expense_v1 "github.com/pdcgo/warehouse_revamp/backend/services/expense_service/expense_v1"
	financial_account_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_v1"
	financial_report_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_report_service/financial_report_v1"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/notification_service"
	notification_v1 "github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_v1"
	product_v1 "github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
	region_v1 "github.com/pdcgo/warehouse_revamp/backend/services/region_service/region_v1"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
	settlement_importer_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_importer_service/settlement_importer_v1"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
	shipment_v1 "github.com/pdcgo/warehouse_revamp/backend/services/shipment_service/shipment_v1"
	stock_v1 "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_v1"
	supplier_v1 "github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_v1"
	team_v1 "github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
	user_v1 "github.com/pdcgo/warehouse_revamp/backend/services/user_service/user_v1"
	warehouse_v1 "github.com/pdcgo/warehouse_revamp/backend/services/warehouse_service/warehouse_v1"
)

// InitializeApp is the composition root. Regenerate after changing it:
//
//	cd backend && go tool wire ./cmd/app_development
func InitializeApp() (*App, error) {
	wire.Build(
		NewConfig,
		NewDatabase,
		NewCache,
		NewSigner,
		NewOtp,
		NewDocumentConfig,
		NewRoleResolver,
		NewInternalHTTPClient,
		// The trace propagator and, with `tracing.otlp_endpoint`, the exporter — before the mux, which takes its
		// interceptor (a-trace-runs-from-the-click-to-the-listener).
		NewTracing,

		// Cross-service Connect clients. Reads are local queries; WRITES to another service's
		// table go through its RPC, so its invariants are not bypassed.
		NewUserClient,
		NewTeamClient,

		user_v1.NewAuthService,
		user_v1.NewService,
		// AI agents (our-server-hosts-the-mcp) — the credential store, its RPCs, the OAuth and /mcp; see agent_deps.go.
		NewAgentStore,
		user_v1.NewAgentService,
		NewAgentEndpoints,
		// Which teams the admin team monitors — and which apps a team sees: ONE read of a team's type, see team_kinds.go.
		NewTeamKinds,
		wire.Bind(new(access_interceptors.TeamKinds), new(*teamKinds)),
		team_v1.NewService,
		// team_service's ProductCodeRecomposer → product_service's set-based recompose, in the team code change's tx (#149).
		NewProductCodeRecomposer,
		// Biteship's tracking client, from the config's `biteship` (nil with no key) — see shipment_v1/tracker.go.
		wire.FieldsOf(new(*Config), "Biteship"),
		shipment_v1.NewTracker,
		shipment_v1.NewService,
		product_v1.NewService,
		// What product_service's Delete asks first — see product_history.go.
		NewProductHistory,
		// The team code every product code is composed from, asked of team_service — see product_team_codes.go.
		NewProductTeamCodes,
		// What the list's lock-now and stock-age filters ask of inventory — see product_stock_narrower.go.
		NewProductStockNarrower,
		// The category subtree Discover's Kategori asks of category_service — see product_categories.go.
		NewProductCategoryTree,
		// Which teams are Prioritas and research teams, asked of team_service — see product_team_marks.go.
		NewProductTeamMarks,
		selling_v1.NewService,
		// Whether a user runs a team, for ShopAccessCheck — see role_reader.go.
		NewRoleReader,
		// Joins selling to inventory (#149/#70) — see stock_picker.go.
		NewStockPicker,
		// The warehouse a refused return accept names — see selling_team_names.go.
		NewSellingTeamNamer,
		NewProductCatalog,
		NewInventoryProductReader,
		// The link to an order's label, for the warehouse that ships it — see order_label_linker.go.
		NewOrderLabelLinker,
		NewDraftRegionMatcher,
		// The link to a restock's label photo, for the warehouse it is going to — see restock_photo_linker.go.
		NewRestockPhotoLinker,
		// Where the order events go (#153) — see event_sender.go. Dev publishes to the local
		// EMULATOR, not an in-process loopback (dev-runs-the-emulator).
		NewPubsubClient,
		NewEventSender,
		category_v1.NewService,
		// Whether live products are still filed on a category, asked of product_service before a delete — see
		// category_filed_products.go.
		NewCategoryFiledProducts,
		document_v1.NewService,
		inventory_v1.NewService,
		// Which order a return's batch came back from — asked of selling_service in-process. See return_orders.go.
		NewInventoryReturnOrders,
		// Whether a restock's supplier is live — asked of supplier_service. See supplier_deps.go.
		NewSupplierClient,
		NewInventorySupplierChecker,
		// Where the selling restock list's file goes, and the names its rows need — see restock_exports.go.
		NewRestockExportStore,
		liability_v1.NewService,
		// Whether a payment's *Paid from* / *Received into* is the team's own live account — asked of
		// financial_account_service under the caller's token. See liability_deps.go.
		NewFinancialAccountClient,
		NewLiabilityAccountChecker,
		// The creditor names of LiabilityCreditByIds' GENERAL slice — asked of team_service under the caller's
		// token. See liability_deps.go.
		NewLiabilityTeamNamer,
		settlement_v1.NewService,
		// Who an imported shop row counts for — the shop's primary CS — and whether every shop-addressed row's shop is
		// the team's (settlement-and-expense-ask-the-shop-first), asked over Connect under the caller's token. See
		// shop_primary.go.
		NewShopClient,
		NewShopPrimary,
		// Where the order learns its settlement account opened — orders.settlement_opened_at, stamped in-process by
		// the order service (a-missing-account-is-found-by-its-opened-at). See settlement_opened_marker.go.
		NewSettlementOpenedMarker,
		// Shop Entries' statement (the importer's line) and names (the user read), in-process — see
		// settlement_shop_entries.go.
		NewSettlementStatementSources,
		NewSettlementUserNames,
		// The subscription settlement's replay seeks — see replay_broker.go.
		NewReplayBroker,
		// The settlement importer, and its four services as clients under the uploader's token — see
		// settlement_importer_deps.go.
		settlement_importer_v1.NewService,
		NewOrderClient,
		NewDocumentClient,
		NewSettlementWriteClient,
		NewImporterShopChecker,
		NewImporterOrderFinder,
		NewImporterStatementStore,
		NewOrderExportStore,
		NewImporterLedger,
		// Joins inventory to liability (#184) — see liability_poster.go.
		NewLiabilityPoster,
		NewCreditChecker,
		region_v1.NewService,
		expense_v1.NewService,
		// Joins inventory to expense (#211) — writing off the value of damaged/lost stock. See
		// expense_poster.go.
		NewExpensePoster,
		// Expense's one outside question, whether the account an expense names may pay it, is asked of
		// financial_account in-process — see expense_accounts.go.
		NewExpensePayingAccounts,
		// And which side of Analytic a team's expenses sit on, Seller or Warehouse — a local read of the team's type,
		// see expense_team_sides.go.
		NewExpenseTeamSides,
		// And whether the shop an expense names is the team's — ShopAccessCheck over the same shop client
		// (settlement-and-expense-ask-the-shop-first), see expense_shops.go.
		NewExpenseShops,
		// The restock's paying account is asked the same question of the same service — see restock_accounts.go.
		NewRestockPayingAccounts,
		// The money a team holds — its accounts, their logs, the withdrawal listener. Its one outside question,
		// whether a shop is the team's, is asked of the shop — see financial_account_deps.go.
		financial_account_v1.NewService,
		NewFinancialAccountShopChecker,
		// Where the account report's export goes, and the shops its accounts are named by — see
		// financial_account_exports.go.
		NewFinancialAccountExportStore,
		// The suppliers a selling team buys from, and their stores. Its one outside question, whether a team
		// is a selling team, is asked of team_service — see supplier_deps.go.
		supplier_v1.NewService,
		NewSupplierSellingTeams,
		// What inventory knows of a supplier's goods — Penjualan's take, the range pills' sets. In-process, see
		// supplier_goods_reader.go.
		NewSupplierGoodsReader,
		NewSupplierExportStore,
		// What product_service knows of a supplier's products — the Produk tab's names, SKUs, pictures and its search.
		// In-process, see supplier_products.go.
		NewSupplierProductCatalog,
		// What a warehouse charges per order (warehouse-prices-balance-records); its one outside question, a warehouse's
		// name for a refusal, is asked of team_service — see warehouse_deps.go.
		warehouse_v1.NewService,
		NewWarehouseNamer,
		// Joins selling to warehouse: order create prices and freezes the warehouse fee (the-flat-rate-is-dropped-last
		// step 3) — see warehouse_fee_pricer.go.
		NewWarehouseFeePricer,
		// The order metrics (order_statistic_metric.md): their reads and their fold. Their one outside question, whether
		// the reading team is a warehouse, is asked of team_service — see selling_team_types.go.
		selling_v1.NewAnalytic,
		NewSellingTeamTypes,
		// Its figures' replay seeks the fold's own subscription — see replay_broker.go.
		NewSupplierReplayBroker,
		// Thoni's stock design (stock_thoni) — racks and restocks. Its two outside questions, who owns a product and
		// whether a team is a warehouse, are asked in-process and of team_service — see stock_deps.go.
		stock_v1.NewService,
		NewStockProductOwners,
		NewStockTeamTypes,
		NewStockPayingAccounts,
		NewStockSupplierStores,
		// The apps Root publishes and the teams download (root-publishes-apps-and-the-teams-download-them). Their files
		// are document_service's APP_FILEs (app_file_linker.go); the scoped team's type is teamKinds' read; the
		// uploaders' names the user read — see app_deps.go.
		app_v1.NewService,
		NewAppFileLinker,
		wire.Bind(new(app_v1.TeamTypes), new(*teamKinds)),
		NewAppUserNames,
		// The teams' notification feeds (the-bell-is-a-teams-notification-feed). Its one outside question, since when a
		// person is a member of the team, is a local read of user_service's membership row — see notification_deps.go.
		// Each written notification is pushed (the-notifications-are-pushed-through-fcm, backlog #334): to the receiving
		// team's members' devices — its members and name read at the composition root — through FCM when
		// FIREBASE_PROJECT_ID names a project, else the fake (notification_deps.go).
		notification_v1.NewService,
		NewNotificationMembers,
		notification_v1.NewPushSender,
		NewNotificationPushTeams,
		NewNotificationPushTransport,
		// Its push handlers' questions (backlog #331 P1b): the names an item freezes — the TeamByIds reader liability's
		// creditor names use — and the warehouse(s) of a cancelled restock or transfer, read from inventory's rows; see
		// notification_lookups.go.
		wire.Struct(new(notification_service.Lookups), "*"),
		NewNotificationTeamNamer,
		NewNotificationRecords,
		wire.Bind(new(notification_service.RestockWarehouses), new(*notificationRecords)),
		wire.Bind(new(notification_service.TransferWarehouses), new(*notificationRecords)),
		// Laporan Keuangan (#450): it owns no table — each figure is read live, through one port per owning service, by an
		// adapter calling that service's RPC handler in-process (the outer read has already run its policy) — see
		// financial_report_deps.go.
		financial_report_v1.NewService,
		NewFinancialReportSettlement,
		NewFinancialReportExpense,
		NewFinancialReportLiability,
		NewFinancialReportOrders,
		NewFinancialReportInventory,
		NewFinancialReportAccounts,
		NewFinancialReportTeams,

		NewServeMux,
		NewServer,
		NewApp,
	)

	return nil, nil
}
