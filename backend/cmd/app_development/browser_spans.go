package main

import (
	"errors"
	"net/http"
	"time"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_tracing"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// errAgentSendsNoSpans refuses an AI agent's credential at the browser's trace door: an agent runs no browser.
var errAgentSendsNoSpans = errors.New("an AI agent's credential sends no browser spans")

// mountBrowserSpans mounts the browser's own trace door, POST /v1/traces (the-browser-records-and-exports-its-own-spans):
// the web app and San Warehouse Extension post the spans they record there, as OTLP/HTTP, and the server forwards them
// where its own spans go. Plain HTTP beside the RPCs — the browser's exporter speaks OTLP, not Connect — and inside
// withCORS, like every RPC: its pre-check asks for POST, Content-Type and Authorization, all three on the list.
func mountBrowserSpans(mux *http.ServeMux, tracing *san_tracing.Tracing, signer *san_auth.Signer) {
	mux.Handle(san_tracing.ReceivePath, tracing.Receiver(browserSpanSender(signer, time.Now)))
}

// browserSpanSender is who posted a batch of browser spans: the person whose session token it carries, checked as the
// access interceptor checks an RPC's — our signature, not expired. No token, a bad or expired one: refused, so nothing
// without a valid token is ever forwarded (point 2: the sign-in page's spans wait for the sign-in). ⚠ My spec: an AI
// agent's credential (wha_…) is refused too.
func browserSpanSender(signer *san_auth.Signer, now func() time.Time) san_tracing.Authenticate {
	return func(r *http.Request) (*role_basev1.Identity, error) {
		token := san_auth.BearerToken(r.Header.Get("Authorization"))
		if token == "" {
			return nil, san_auth.ErrNoToken
		}

		if access_interceptors.IsAgentToken(token) {
			return nil, errAgentSendsNoSpans
		}

		return signer.Verify(token, now())
	}
}
