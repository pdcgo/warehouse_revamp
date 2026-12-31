package main

// THE DAILY SCREENS (backlog #126, P4) — the main lists and the other screens a person works on every day, after
// P1's ten (audit_frontend_screens.go): router.tsx's routes, the menu nav.ts builds per team type and role, one role
// each — the one whose daily work the screen is. Each reads audit_frontend_seed_daily.go's ground (orders, drafts,
// expenses, found reports, a count) on top of P1's; its address is built from the seed's own ids.
//
// `ready` is the page's root test id where it has one; a page with none is waited on by the best stable element it
// already draws — its table, or `main` (the shell's page box: the lazy page's Suspense spinner, a list's skeleton
// and any request in flight all hold it unusable) — never by a test id added for the audit. A screen's one save is a
// cheap, repeatable write of its daily work (a note on an order, the order's next step); a list whose writes are
// creates in a dialog measures none.
//
// Skipped routes, each for a reason (docs/tools/san.md, audit frontend): /login (the audit signs in by token) and
// /connect-agent (an OAuth hand-off); warehouse-orders/print and inventories/restock/labels (print pages: a PDF
// built in the browser); products/archived (the products page with its archive flag), products/new (product-edit's
// create mode) and inventories/stock (a forwarder to /products or /inventory); every loader redirect; the setup screens
// (categories, shipping, settings, bundles), the cross-team discover pages and the reports read now and then
// (supplier report, account report, shop entries); and the screens that need a state the seed does not make (a
// transfer between two warehouses, a parcel, an import file, a count in progress). A return has been seeded since #431
// (Terima Retur's typing).

// auditMainReady is the shell's page box — the usable element of a page with no root test id of its own.
const auditMainReady = "main"

// auditNoRootID is said in the md of a page waited on by auditMainReady.
const auditNoRootID = "The page draws no root test id: usable waits on the shell's `main` (no loading marker, " +
	"nothing in flight) — the app is never edited for the audit."

var auditDailyScreens = []auditScreenDef{
	// ── the selling team (its owner) ──────────────────────────────────────────────────────────────
	{
		Name: "home", Page: "home", Route: "/", Role: "seller", Ready: `[data-testid="home-team"]`, Rows: "#126",
		Phase: "P4",
		Note:  "The page draws no root test id: usable waits on its team line (`home-team`).",
	},
	{
		Name: "products", Page: "products", Route: "/products", Role: "seller", Ready: `[data-testid="products-table"]`,
		Rows: "#126", Phase: "P4",
		Note: "The selling team's own catalogue (60 products, three pages); usable waits on its table (`products-table`).",
	},
	{Name: "product-detail", Page: "product-detail", Route: "/products/{product}", Role: "seller", Rows: "#126",
		Phase: "P4"},
	{
		Name: "orders", Page: "orders", Route: "/orders", Role: "seller", Ready: `[data-testid="orders-table"]`,
		Rows: "#126", Phase: "P4",
		Note: "The selling team's orders (SellerOrders, 25 seeded + any the order form placed); usable waits on its " +
			"table (`orders-table`).",
	},
	{
		Name: "order-detail", Page: "order-detail", Route: "/orders/{order}", Role: "seller", Rows: "#126", Phase: "P4",
		Save: &auditInteraction{
			Name:  "OrderNoteCreate (a note on the order)",
			Steps: []auditStep{stepFill("notes-input", "audit catatan"), stepClick("notes-add")},
			RPC:   "OrderService/OrderNoteCreate",
		},
	},
	{
		Name: "order-drafts", Page: "order-drafts", Route: "/order-drafts", Role: "seller",
		Ready: `[data-testid="order-drafts-table"]`, Rows: "#126", Phase: "P4",
		Note: "25 seeded drafts; usable waits on the table (`order-drafts-table`) — the page has no root test id.",
	},
	{Name: "restock-selling", Page: "restock-selling", Route: "/inventories/restock", Role: "seller", Rows: "#126",
		Phase: "P4"},
	{
		Name: "restock-selling-detail", Page: "restock-selling-detail", Route: "/inventories/restock/{accepted_restock}",
		Role: "seller", Ready: `[data-testid="restock-detail-page"]`, Rows: "#126", Phase: "P4",
	},
	{Name: "suppliers", Page: "suppliers", Route: "/inventories/suppliers", Role: "seller", Rows: "#126", Phase: "P4"},
	{Name: "supplier-detail", Page: "supplier-detail", Route: "/inventories/suppliers/{supplier}", Role: "seller",
		Rows: "#126", Phase: "P4"},
	{Name: "shops", Page: "shops", Route: "/shops", Role: "seller", Rows: "#126", Phase: "P4"},
	{Name: "financial-accounts", Page: "financial-accounts", Route: "/financial-accounts", Role: "seller",
		Rows: "#126", Phase: "P4"},
	{
		Name: "financial-account-detail", Page: "financial-account-detail", Route: "/financial-accounts/{account}",
		Role: "seller", Ready: `[data-testid="financial-account-page"]`, Rows: "#126", Phase: "P4",
		Note: "The first account: a capital deposit and 24 running costs on its log.",
	},
	{
		Name: "expenses", Page: "expenses", Route: "/expenses", Role: "seller", Ready: `[data-testid="expenses-table"]`,
		Rows: "#126", Phase: "P4",
		Note: "25 seeded expenses; usable waits on the table (`expenses-table`) — the page has no root test id. No " +
			"write measured: recording an expense is a create in a dialog.",
	},
	{
		Name: "settlement", Page: "order-settlement", Route: "/settlement", Role: "seller",
		Ready: `[data-testid="order-settlement-page"]`, Rows: "#126", Phase: "P4",
		Note: "One settlement account opened per seeded order (the order-placed event).",
	},
	{Name: "settlement-report", Page: "settlement-report", Route: "/settlement/report", Role: "seller", Rows: "#126",
		Phase: "P4"},
	{
		Name: "financial-report", Page: "financial-report", Route: "/financial-report", Role: "seller", Rows: "#126",
		Phase: "P4",
		Note: "Laporan Keuangan (#451, the-financial-report-is-laba-rugi-and-neraca), audited since #451: the selling " +
			"team's Laba Rugi of this month beside the last month — ONE read, FinancialReportIncomeStatement, which " +
			"reads every money service in-process; the Neraca (the heavy read) is asked only on its own tab. No write: " +
			"Unduh writes its file in the browser.",
	},
	{
		Name: "settlement-imports", Page: "settlement-imports", Route: "/settlement/imports", Role: "seller",
		Ready: `[data-testid="imports-table"]`, Rows: "#126", Phase: "P4",
		Note: "No import seeded (an import is a platform's file). Usable waits on the table (`imports-table`) — the " +
			"page has no root test id.",
	},
	{
		Name: "analytic", Page: "analytic", Route: "/analytic?g=shop&m=metrics/orders/created&r=7d", Role: "seller",
		Rows: "#126", Phase: "P4",
		Note: "Opened on a report — orders created, by shop, the last 7 days (the composer keeps its report in the " +
			"address: `g`, `m`, `r`): the bare /analytic asks nothing until a metric is picked.",
	},
	{
		Name: "users", Page: "users", Route: "/users", Role: "seller", Ready: auditMainReady, Rows: "#126",
		Phase: "P4", Note: auditNoRootID,
	},
	{Name: "user-detail", Page: "user-detail", Route: "/users/{cs1_id}", Role: "seller", Rows: "#126", Phase: "P4"},
	{
		Name: "transfers-selling", Page: "warehouse-transfer-selling", Route: "/inventories/transfer", Role: "seller",
		Ready: auditMainReady, Rows: "#126", Phase: "P4",
		Note: "No transfer seeded (one needs a second warehouse): the empty list's reads. " + auditNoRootID,
	},
	{
		Name: "custom-shipments-selling", Page: "custom-shipments", Route: "/inventories/custom-shipments",
		Role: "seller", Ready: auditMainReady, Rows: "#126", Phase: "P4",
		Note: "No parcel seeded: the empty list's reads. " + auditNoRootID,
	},
	{
		Name: "notifications", Page: "notifications", Route: "/notifications", Role: "seller", Rows: "#126",
		Phase: "P4",
		Note: "The selling team's Notifikasi (#353, notifications-open-from-a-menu-item-and-their-page), audited since " +
			"#362: one item per accepted restock (30 — the seed waits for them), all unread for the owner; the page " +
			"opens on its first 20.",
	},
	{
		Name: "apps", Page: "apps", Route: "/apps", Role: "seller", Rows: "#126", Phase: "P4",
		Note: "Aplikasi (root-publishes-apps-and-the-teams-download-them), audited since #387. Two rows: the built-in " +
			"Agen AI (MCP) app (app_service's migration 00003, the-mcp-is-a-built-in-app) and, since #392, the seed's one " +
			"uploaded app (two versions) — AppList answers every row in one read, so more rows add no request. No write " +
			"measured: a member only downloads (the link is asked on the click).",
	},
	{
		Name: "app-detail", Page: "apps", Route: "/apps/{mcp_app}", Role: "seller",
		Ready: `[data-testid="app-detail-page"][data-state="shown"]:has([data-kind="connector"])`, Rows: "#126",
		Phase: "P4",
		Note: "The built-in Agen AI (MCP) app's own page (the-mcp-is-a-built-in-app — ConnectorAppScreen: Hubungkan " +
			"Agen, Agen saya, Cara pakai), audited since #387; its id is the seed's, read back by its key `mcp`. Opened " +
			"at its own address, so the page learns it is a connector from AppGet's answer. The owner has no agent " +
			"connected (an agent connects through the OAuth hand-off the audit skips): Agen saya is empty. Usable waits " +
			"on the connector's page drawn — `data-state=\"shown\"` holding its `data-kind=\"connector\"` grid — never " +
			"its loading or not-found state. No write measured: Salin copies in the browser; a member's one write is " +
			"revoking an agent it does not have.",
	},
	{
		Name: "app-detail-upload", Page: "apps", Route: "/apps/{upload_app}", Role: "seller",
		Ready: `[data-testid="app-detail-page"][data-state="shown"]:has([data-testid="app-detail-download"])` +
			`:has([data-testid="apps-history-list"])`,
		Rows: "#126", Phase: "P4",
		Note: "An uploaded app's own page — the download page (apps-get-a-detail-page-an-icon-and-a-markdown-guide: " +
			"Versi Terbaru with Unduh, Cara pakai, Riwayat Versi), audited since #392. The seed publishes the app as Root " +
			"(AppCreate, shown to the warehouse and selling teams, a guide, no icon) with two versions, each file uploaded " +
			"as the root team's APP_FILE; its id is AppCreate's answer. Usable waits on the download page drawn — " +
			"`data-state=\"shown\"` holding Unduh (`app-detail-download`, from AppGet's newest version) and the history's " +
			"rows (`apps-history-list`, AppVersionList) — never its loading or not-found state, nor the connector's page. " +
			"No write measured: Unduh asks its link on the click, and a member only downloads.",
	},

	// ── the warehouse (its owner; the crew for the order queue) ─────────────────────────────────
	{
		Name: "warehouse-orders", Page: "pick-queue", Route: "/warehouse-orders", Role: "wh_staff",
		Ready: `[data-testid="pick-queue-table"]`, Rows: "#126", Phase: "P4",
		Note: "The crew's order queue (25 seeded orders shipping from this warehouse); usable waits on the table " +
			"(`pick-queue-table`) — the page has no root test id.",
	},
	{
		Name: "warehouse-order", Page: "warehouse-order-pick", Route: "/warehouse-orders/{warehouse_order}",
		Role: "wh_staff", Ready: `[data-testid="pick-order-page"]`, Rows: "#126", Phase: "P4",
		Note: "One seeded order's pick page (the-pick-page-takes-any-number-of-orders: one order at its own address, what " +
			"Scan Label opens); usable waits on its root (`pick-order-page`). The seeded order is placed (Perlu " +
			"konfirmasi), which the pick takes too since hfrada's 61b116a70 (2026-12-30, picked-stands-between-" +
			"confirmed-and-packed): its products draw as cards, so once OrderPickLines answers the page asks their " +
			"pictures — one ProductByIds (a-product-line-shows-its-picture) — and their scan codes — one " +
			"ProductCodesByIds (the-scan-matches-the-sku, backlog #152) — beside StockPickLocations (#577). No write " +
			"measured: Sudah Diambil waits on every product counted by scan or Penuhi; the order's own page measures " +
			"the crew's write: warehouse-order-detail.",
	},
	{
		Name: "warehouse-order-detail", Page: "warehouse-order-detail",
		Route: "/warehouse-orders/{warehouse_order}/detail", Role: "wh_staff", Ready: `[data-testid="warehouse-order-page"]`,
		Rows: "#126", Phase: "P4",
		Note: "The same seeded order's own page, as the crew reads it (the-warehouse-order-has-its-own-page: its lines " +
			"and racks, notes, timeline, shipping — no money); usable waits on its root (`warehouse-order-page`). Its " +
			"save is a note the warehouse writes as itself (#255, a-note-is-a-timeline-row) — the pick page has no write " +
			"for a placed order.",
		Save: &auditInteraction{
			Name:  "OrderNoteCreate (a note on the order, as the warehouse)",
			Steps: []auditStep{stepFill("notes-input", "audit catatan gudang"), stepClick("notes-add")},
			RPC:   "OrderService/OrderNoteCreate",
		},
	},
	{
		Name: "restock-warehouse", Page: "restock-warehouse", Route: "/inventories/restock", Role: "wh_owner",
		Ready: `[data-testid="restock-inbound-page"]`, Rows: "#126", Phase: "P4",
	},
	{
		Name: "restock-warehouse-detail", Page: "restock-warehouse-detail",
		Route: "/inventories/restock/{accepted_restock}", Role: "wh_owner", Ready: `[data-testid="restock-detail-page"]`,
		Rows: "#126", Phase: "P4",
	},
	{
		// Since #421 the 8-line open restock (restock-edit's, never accepted by it): typing is measured on a box of
		// several lines, where a key that redraws every line card costs what a person feels.
		Name: "restock-accept", Page: "restock-accept", Route: "/inventories/restock/{open_restock}/accept",
		Role: "wh_owner", Rows: "#126", Phase: "P4",
		Typing: []auditTypingField{
			{Name: "line count", TestID: "accept-received-{product}", Keys: auditQtyKeys},
			// The missing units' note shows once the line is counted short — 3 of the 10 ordered — and is typed in the
			// dialog its block's Tambah opens (the-problem-notes-are-info-that-opens-a-dialog; #554: until then this
			// field timed out, its textarea never on screen).
			{Name: "line note", TestID: "accept-missing-note-{product}", Keys: auditTextKeys,
				Setup: []auditStep{
					stepFill("accept-received-{product}", "3"), stepClick("accept-missing-block-{product}-edit"),
					stepWait("accept-missing-note-{product}"),
				}},
		},
		Note: "An open restock's accept form — the 8-line one restock-edit also opens (#421: typing is measured on a " +
			"box of several lines; its first line is the seed's first product). No write measured: the accept is the " +
			"restock's one-way step.",
	},
	{Name: "racks", Page: "racks", Route: "/inventories/racks", Role: "wh_owner", Rows: "#126", Phase: "P4"},
	{Name: "batches", Page: "batches", Route: "/inventories/batches", Role: "wh_owner", Rows: "#126", Phase: "P4"},
	{Name: "batch-detail", Page: "batch-detail", Route: "/inventories/batches/{batch}", Role: "wh_owner",
		Rows: "#126", Phase: "P4"},
	{
		Name: "warehouse-products", Page: "products", Route: "/products", Role: "wh_owner", Rows: "#126",
		Phase: "P4",
		Note: "A warehouse's Products is what it holds (a-warehouses-products-is-what-it-holds) — the same page as the " +
			"selling team's, its warehouse branch, under its Inventaris's path.",
	},
	{Name: "warehouse-product", Page: "warehouse-product", Route: "/inventories/products/{product}", Role: "wh_owner",
		Rows: "#126", Phase: "P4"},
	{Name: "opname-sessions", Page: "opname-sessions", Route: "/inventories/opname/sessions", Role: "wh_owner",
		Rows: "#126", Phase: "P4"},
	{
		Name: "opname-session-detail", Page: "opname-session-detail",
		Route: "/inventories/opname/sessions/{opname_session}", Role: "wh_owner",
		Ready: `[data-testid="opname-detail-page"]`, Rows: "#126", Phase: "P4",
		Note: "The seeded count of rack J (open, nothing counted yet). Since hfrada's b689fc87f (2026-12-26) its rows " +
			"draw their products' pictures — one ProductByIds once OpnameRowList answers (a-product-line-shows-its-picture; " +
			"the row carries the product's code and name, never its picture), beside the rows' TeamByIds (#565).",
	},
	{
		Name: "found-stock", Page: "found-requests", Route: "/inventories/found-stock", Role: "wh_owner",
		Ready: `[data-testid="found-requests-page"]`, Rows: "#126", Phase: "P4",
		Note: "Three seeded found reports waiting for the owner. No write measured: deciding opens the report first.",
	},
	{
		Name: "returns", Page: "returns", Route: "/inventories/returns", Role: "wh_owner",
		Ready: `[data-testid="return-list-page"]`, Rows: "#126", Phase: "P4",
		Note: "The seed's one return waiting here (#431: an 8-line parcel claimed back by the seller, this warehouse the " +
			"selling team's return warehouse) — until #431 no return was seeded and the list was measured empty. Since " +
			"hfrada's e2c309702 (2026-12-24 reviews, the-retur-lists-columns): the Produk cell reads OrderPickLines once " +
			"OrderList answers, the two cards are OrderStat ×2 (Retur menunggu — the same read as the tabs' counts while " +
			"no filter is set — and Lewat 7 hari) and no shop is named, so no ShopByIds (#565).",
	},
	{
		// Since #431: Terima Retur, typed on the seed's 8-line returned parcel — the restock-accept pattern (#421). Since
		// #554 on Terima's own body (terima-retur-is-terimas-own-body, features/receiving/ReceiveBoxView): a line's
		// controls are restock-accept's accept-* ids keyed by the line's PRODUCT, and its note and the courier's are
		// typed in the dialog their block's button opens (the-problem-notes-are-info-that-opens-a-dialog).
		Name: "return-accept", Page: "order-return-accept", Route: "/inventories/returns/{return_order}/accept",
		Role: "wh_owner", Ready: `[data-testid="accept-lines"]`, Rows: "#126", Phase: "P4",
		Typing: []auditTypingField{
			// The parcel opens whole (a-return-is-never-partial), so Rusak is typeable at once: 2 to 6 of the 6.
			{Name: "line broken", TestID: "accept-broken-{return_product}", Keys: auditQtyKeys},
			// The line's one note (a-return-door-row-carries-an-optional-note) shows once something on it is broken
			// or missing — 1 broken of the 6 — and is typed in the dialog its block's Tambah opens.
			{Name: "line note", TestID: "accept-problem-note-{return_product}", Keys: auditTextKeys,
				Setup: []auditStep{
					stepFill("accept-broken-{return_product}", "1"), stepClick("accept-problem-block-{return_product}-edit"),
					stepWait("accept-problem-note-{return_product}"),
				}},
			// The courier's note, in the dialog the charge's Tambah opens (the-accept-cod-is-its-info-and-a-button).
			{Name: "courier note", TestID: "accept-courier-note", Keys: auditTextKeys,
				Setup: []auditStep{stepClick("accept-courier-add"), stepWait("accept-courier-note")}},
		},
		Note: "The seed's returned parcel (#431): 8 lines of 6 units, this warehouse the selling team's return " +
			"warehouse, so every line is typeable; its first line is typed in. Since #554 on Terima's own body " +
			"(terima-retur-is-terimas-own-body): usable waits on the body's lines column (`accept-lines`) — the page's " +
			"root test id (`return-accept-page`) is drawn by its refused and already-accepted states too; a line's " +
			"controls are keyed by its product (`{return_product}`, the parcel's first line's), and the line's note and " +
			"the courier's are typed in the dialogs their Tambah opens. No write measured: the accept is the return's " +
			"one-way step.",
	},
	{
		Name: "statement", Page: "daily-statement", Route: "/statement", Role: "wh_owner", Ready: auditMainReady,
		Rows: "#126", Phase: "P4", Note: auditNoRootID,
	},
	{Name: "liability-list", Page: "liability-list", Route: "/liability", Role: "wh_owner", Rows: "#126",
		Phase: "P4"},

	// ── root ─────────────────────────────────────────────────────────────────────────────────────
	{
		Name: "teams", Page: "teams", Route: "/teams", Role: "root", Ready: auditMainReady, Rows: "#126", Phase: "P4",
		Note: auditNoRootID,
	},
	{
		Name: "inventory", Page: "inventory", Route: "/inventory?warehouse={warehouse_team}", Role: "root",
		Rows: "#126", Phase: "P4",
		Note: "Root's Inventory with the audit's warehouse picked (the `warehouse` the page keeps in its address).",
	},
}
