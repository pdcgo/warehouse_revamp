package main

import (
	"log"
	"net/http"

	"connectrpc.com/connect"
	connectcors "connectrpc.com/cors"
	"connectrpc.com/validate"
	"github.com/rs/cors"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_grpc"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_tracing"
	shipment_service "github.com/pdcgo/warehouse_revamp/backend/services/shipment_service"
	shipment_v1 "github.com/pdcgo/warehouse_revamp/backend/services/shipment_service/shipment_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// NewServeMux mounts shipment_service — ShipmentChannelService, ReceiptService and ShipmentTrackingService — behind
// the same interceptor chain the dev server builds, and nothing else.
//
// ⚠ NO AGENT VERIFIER AND NO TEAM KINDS. Both read user_service's and team_service's state, which this binary
// does not carry. Without a verifier an AI-agent bearer (`wha_…`) answers Unauthenticated; without team kinds no
// admin-team monitoring applies — and neither changes a shipment answer: the channel reads are public, the
// channel writes are root's, and the label check and the tracking read take any signed-in user.
func NewServeMux(
	shipment *shipment_v1.Service,
	signer *san_auth.Signer,
	resolver access_interceptors.RoleResolver,
	tracing *san_tracing.Tracing,
) (*http.ServeMux, error) {
	// FAIL FAST on a malformed policy, as the dev server does: a bad use_scope tag is silent at runtime.
	err := san_auth.ValidateDescriptors()
	if err != nil {
		return nil, err
	}

	// The trace first, as the dev server's chain (a-trace-runs-from-the-click-to-the-listener): a refused call is
	// still a span. Then protovalidate BEFORE authorization, so a malformed request never reaches the role lookup.
	trace, err := tracing.HandlerInterceptor()
	if err != nil {
		return nil, err
	}

	opts := connect.WithInterceptors(
		trace,
		validate.NewInterceptor(),
		access_interceptors.NewInterceptor(signer, resolver),
	)

	mux := http.NewServeMux()

	// Cloud Run's startup probe and `san deploy`'s check after a rollout.
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})

	san_grpc.Register(mux,
		shipment_service.NewRegister(mux, shipment, opts),
	)

	return mux, nil
}

func NewServer(cfg *Config, mux *http.ServeMux) *http.Server {
	// net/http's own unencrypted HTTP/2 (Go 1.24+), never x/net/http2/h2c (HARD RULE 5). Cloud Run speaks HTTP/1.1
	// to the container unless --use-http2 is set, and both are served.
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

// corsMaxAgeSecs is the dev server's (backend/cmd/app_development/service_api.go, backlog #127): a browser keeps a
// pre-check's answer for 7200 s — Chromium's own cap — instead of the 5 s it keeps one without Access-Control-Max-Age.
const corsMaxAgeSecs = 7200

// withCORS is the dev server's, less the agent paths this binary does not serve.
//
// Authorization is added to connect's own header list: without it every signed-in call is killed by the browser
// at preflight, and nothing reaches the server log.
func withCORS(cfg *Config, handler http.Handler) http.Handler {
	// `traceparent` / `tracestate` are the browser's trace, as on the dev server (a-trace-runs-from-the-click-to-the-listener).
	allowedHeaders := append(connectcors.AllowedHeaders(), "Authorization", "Traceparent", "Tracestate")

	middleware := cors.New(cors.Options{
		AllowedOrigins: cfg.AllowedOrigins,
		AllowedMethods: connectcors.AllowedMethods(),
		AllowedHeaders: allowedHeaders,
		ExposedHeaders: connectcors.ExposedHeaders(),
		MaxAge:         corsMaxAgeSecs,
	})

	return middleware.Handler(handler)
}
