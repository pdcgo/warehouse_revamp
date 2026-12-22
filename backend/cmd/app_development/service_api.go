package main

import (
	"log"
	"net/http"

	"connectrpc.com/connect"
	connectcors "connectrpc.com/cors"
	"connectrpc.com/validate"
	"github.com/rs/cors"

	"github.com/pdcgo/warehouse_revamp/backend/cmd/app_development/stable"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_grpc"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_metric"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_tracing"
	app_service "github.com/pdcgo/warehouse_revamp/backend/services/app_service"
	app_v1 "github.com/pdcgo/warehouse_revamp/backend/services/app_service/app_v1"
	category_service "github.com/pdcgo/warehouse_revamp/backend/services/category_service"
	category_v1 "github.com/pdcgo/warehouse_revamp/backend/services/category_service/category_v1"
	document_service "github.com/pdcgo/warehouse_revamp/backend/services/document_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/document_service/docstore"
	document_v1 "github.com/pdcgo/warehouse_revamp/backend/services/document_service/document_v1"
	expense_service "github.com/pdcgo/warehouse_revamp/backend/services/expense_service"
	expense_v1 "github.com/pdcgo/warehouse_revamp/backend/services/expense_service/expense_v1"
	financial_account_service "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service"
	financial_account_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_v1"
	financial_report_service "github.com/pdcgo/warehouse_revamp/backend/services/financial_report_service"
	financial_report_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_report_service/financial_report_v1"
	inventory_service "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
	notification_service "github.com/pdcgo/warehouse_revamp/backend/services/notification_service"
	notification_v1 "github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_v1"
	product_service "github.com/pdcgo/warehouse_revamp/backend/services/product_service"
	product_v1 "github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
	region_service "github.com/pdcgo/warehouse_revamp/backend/services/region_service"
	region_v1 "github.com/pdcgo/warehouse_revamp/backend/services/region_service/region_v1"
	selling_service "github.com/pdcgo/warehouse_revamp/backend/services/selling_service"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
	settlement_importer_service "github.com/pdcgo/warehouse_revamp/backend/services/settlement_importer_service"
	settlement_importer_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_importer_service/settlement_importer_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
	shipment_service "github.com/pdcgo/warehouse_revamp/backend/services/shipment_service"
	shipment_v1 "github.com/pdcgo/warehouse_revamp/backend/services/shipment_service/shipment_v1"
	stock_service "github.com/pdcgo/warehouse_revamp/backend/services/stock_service"
	stock_v1 "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_v1"
	supplier_service "github.com/pdcgo/warehouse_revamp/backend/services/supplier_service"
	supplier_v1 "github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_v1"
	team_service "github.com/pdcgo/warehouse_revamp/backend/services/team_service"
	team_v1 "github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_v1"
	user_service "github.com/pdcgo/warehouse_revamp/backend/services/user_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/agent_credentials"
	user_v1 "github.com/pdcgo/warehouse_revamp/backend/services/user_service/user_v1"
	warehouse_service "github.com/pdcgo/warehouse_revamp/backend/services/warehouse_service"
	warehouse_v1 "github.com/pdcgo/warehouse_revamp/backend/services/warehouse_service/warehouse_v1"
)

// NewServeMux mounts every service handler.
//
// EVERY guarded handler gets the access interceptor. In the source, some services mounted no
// interceptor at all, which quietly turned their declared request_policy options into
// decoration — the policy was written down and never enforced. Mounting is not optional here.
func NewServeMux(
	authService *user_v1.AuthService,
	userService *user_v1.Service,
	teamService *team_v1.Service,
	shipmentService *shipment_v1.Service,
	productService *product_v1.Service,
	sellingService *selling_v1.Service,
	sellingAnalytic *selling_v1.Analytic,
	categoryService *category_v1.Service,
	documentService *document_v1.Service,
	inventoryService *inventory_v1.Service,
	regionService *region_v1.Service,
	costService *expense_v1.Service,
	liabilityService *liability_v1.Service,
	settlementService *settlement_v1.Service,
	importerService *settlement_importer_v1.Service,
	accountService *financial_account_v1.Service,
	financialReportService *financial_report_v1.Service,
	supplierService *supplier_v1.Service,
	warehouseService *warehouse_v1.Service,
	stockService *stock_v1.Service,
	appService *app_v1.Service,
	notificationService *notification_v1.Service,
	notificationLookups notification_service.Lookups,
	notificationPushes notification_v1.PushTransport,
	agentService *user_v1.AgentService,
	agentStore *agent_credentials.Store,
	agents *AgentEndpoints,
	teamKinds access_interceptors.TeamKinds,
	docCfg docstore.Config,
	resolver access_interceptors.RoleResolver,
	signer *san_auth.Signer,
	tracing *san_tracing.Tracing,
) (*http.ServeMux, error) {
	// FAIL FAST on a malformed policy. A use_scope tag that is non-uint, nested, or duplicated
	// is silent at runtime — it must stop the process, not serve traffic.
	err := san_auth.ValidateDescriptors()
	if err != nil {
		return nil, err
	}

	// The same for every analytic metric: a metric_id two services claim, or a metric with no headline, is silent
	// until a report quietly disagrees with itself.
	err = san_metric.ValidateDescriptors()
	if err != nil {
		return nil, err
	}

	// protovalidate runs BEFORE authorization, so a malformed request is rejected without ever
	// reaching the role lookup.
	//
	// ONE chain, built once, applied to EVERY guarded handler.
	//
	// Building it per-handler is how the source ended up with services that mounted no
	// interceptor at all — their request_policy options were written down and never enforced.
	interceptors, err := handlerInterceptors(tracing, signer, resolver,
		// An AI agent's own credential is checked against user_service's store (an-agent-gets-its-own-team-credential):
		// read-only, its one team — enforced here, for every RPC, not by the MCP's tool list.
		access_interceptors.WithAgentVerifier(agentStore),
		// The admin team monitors warehouse and selling teams only (the-admin-team-monitors-all-and-manages-its-own).
		access_interceptors.WithTeamKinds(teamKinds),
	)
	if err != nil {
		return nil, err
	}

	opts := connect.WithInterceptors(interceptors...)

	mux := http.NewServeMux()

	// 200 and no body — plus the commit in the stable build (a-stable-build-is-app-development-exe-in-bin).
	mux.HandleFunc("/healthz", stable.Healthz)

	// The browser's own spans (the-browser-records-and-exports-its-own-spans): POST /v1/traces, a signed-in person's
	// only, forwarded where the server's spans go.
	mountBrowserSpans(mux, tracing, signer)

	// Each service reports the handler(s) it mounts and the proto services it exposes; san_grpc
	// mounts them and advertises exactly those over gRPC reflection. Adding a service is one line
	// here plus its register.go — reflection can never drift from what is actually served.
	san_grpc.Register(mux,
		user_service.NewRegister(mux, authService, userService, agentService, opts),
		team_service.NewRegister(mux, teamService, opts),
		shipment_service.NewRegister(mux, shipmentService, opts),
		product_service.NewRegister(mux, productService, opts),
		selling_service.NewRegister(mux, sellingService, sellingAnalytic, opts),
		category_service.NewRegister(mux, categoryService, opts),
		document_service.NewRegister(mux, documentService, docCfg, opts),
		inventory_service.NewRegister(mux, inventoryService, opts),
		region_service.NewRegister(mux, regionService, opts),
		expense_service.NewRegister(mux, costService, opts),
		liability_service.NewRegister(mux, liabilityService, opts),
		settlement_service.NewRegister(mux, settlementService, opts),
		settlement_importer_service.NewRegister(mux, importerService, opts),
		financial_account_service.NewRegister(mux, accountService, opts),
		financial_report_service.NewRegister(mux, financialReportService, opts),
		supplier_service.NewRegister(mux, supplierService, opts),
		warehouse_service.NewRegister(mux, warehouseService, opts),
		stock_service.NewRegister(mux, stockService, opts),
		app_service.NewRegister(mux, appService, opts),
		notification_service.NewRegister(mux, notificationService, notificationLookups, notificationPushes, opts),
	)

	// The AI agents' doors (our-server-hosts-the-mcp): the OAuth that connects one, and /mcp. Plain HTTP — an agent
	// speaks OAuth and MCP, not Connect — so they are mounted beside the services rather than through san_grpc.
	agents.Mount(mux)

	// The screens, served on this same port — in the stable build only (`-tags stable`, pipeline/stable.yaml). Behind
	// every path above, so no RPC, door or push is shadowed; the dev build mounts nothing here.
	stable.Mount(mux)

	return mux, nil
}

// handlerInterceptors is the chain every guarded handler gets, OUTERMOST FIRST: the trace (otelconnect — first, so a
// call refused by validation or by the access check is still a span with its status), protovalidate, then the access
// check, which writes the caller's identity onto that span the moment it knows it
// (a-trace-runs-from-the-click-to-the-listener). NewServeMux and the tracing test build it here, so the test runs the
// chain the server serves.
func handlerInterceptors(
	tracing *san_tracing.Tracing,
	signer *san_auth.Signer,
	resolver access_interceptors.RoleResolver,
	accessOpts ...access_interceptors.Option,
) ([]connect.Interceptor, error) {
	trace, err := tracing.HandlerInterceptor()
	if err != nil {
		return nil, err
	}

	return []connect.Interceptor{
		trace,
		validate.NewInterceptor(),
		access_interceptors.NewInterceptor(signer, resolver, accessOpts...),
	}, nil
}

func NewServer(cfg *Config, mux *http.ServeMux) *http.Server {
	// The modern replacement for the deprecated x/net/http2/h2c: net/http has spoken
	// unencrypted HTTP/2 natively since Go 1.24.
	protocols := new(http.Protocols)
	protocols.SetHTTP1(true)
	protocols.SetUnencryptedHTTP2(true)

	log.Printf("cors origins: %v", cfg.AllowedOrigins)

	return &http.Server{
		Addr:      cfg.Addr,
		Handler:   withCORS(cfg, mux),
		Protocols: protocols,
	}
}

// corsMaxAgeSecs is how long a browser may keep a pre-check's answer (Access-Control-Max-Age). Without it Chromium
// keeps one for 5 s, so a screen re-sends an OPTIONS round trip before each of its request shapes on almost every
// visit — 4–10 per screen load, measured by `san audit frontend` (backlog #127). 7200 s is Chromium's own cap (a
// longer value is cut to it; Firefox's is a day): asking more buys nothing in the browser this app is used in.
// What it costs: nothing refused gets through. A kept answer only spares the browser the OPTIONS round trip; the real
// request is still answered by the server's current rules (an origin taken off the list gets no
// Access-Control-Allow-Origin, so its page cannot read the answer), and a request needing a header or method the kept
// answer lacks is pre-checked afresh.
const corsMaxAgeSecs = 7200

func withCORS(cfg *Config, handler http.Handler) http.Handler {
	// connectcors.AllowedHeaders() covers only the CONNECT PROTOCOL headers
	// (Content-Type, Connect-Protocol-Version, timeouts, …). It does NOT include Authorization
	// — that is ours to add.
	//
	// Omitting it fails in a nasty, asymmetric way: Login carries no Authorization header, so it
	// sails through, and EVERY authenticated call afterwards is killed by the browser at
	// preflight — before the request ever reaches the server. Nothing appears in the server log.
	// From the UI it looks like the API returned nothing.
	//
	// `traceparent` and `tracestate` are the browser's trace (a-trace-runs-from-the-click-to-the-listener): the web app
	// and San Warehouse Extension start a trace on every call (frontend/src/api/trace.ts). Left off the list, the
	// pre-check refuses the header, and every call — Login included — dies at the browser like Authorization above.
	//
	// The browser's own spans go to POST /v1/traces (mountBrowserSpans) through this same wrapper: its pre-check asks
	// for POST, Content-Type and Authorization — all already here, so the list needs nothing more for it.
	allowedHeaders := append(connectcors.AllowedHeaders(), "Authorization", "Traceparent", "Tracestate")

	// PUT is not a Connect method; it is added for the local document file endpoint, which clients
	// upload to directly with a cross-origin PUT.
	allowedMethods := append(connectcors.AllowedMethods(), http.MethodPut)

	middleware := cors.New(cors.Options{
		AllowedOrigins: cfg.AllowedOrigins,
		AllowedMethods: allowedMethods,
		AllowedHeaders: allowedHeaders,
		ExposedHeaders: connectcors.ExposedHeaders(),
		MaxAge:         corsMaxAgeSecs,
	})

	app := middleware.Handler(handler)

	// An AGENT's requests are not our app's — ChatGPT, Claude — so they bypass the app's origin list and answer their own
	// CORS. The bearer, or PKCE, is what authorizes them, never an origin.
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if isAgentPath(r.URL.Path) {
			handler.ServeHTTP(w, r)

			return
		}

		app.ServeHTTP(w, r)
	})
}
