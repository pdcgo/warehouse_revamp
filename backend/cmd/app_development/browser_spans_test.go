package main

import (
	"bytes"
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	coltracepb "go.opentelemetry.io/proto/otlp/collector/trace/v1"
	"google.golang.org/protobuf/proto"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_tracing"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// The browser's trace door as the server mounts it (the-browser-records-and-exports-its-own-spans): POST /v1/traces
// behind the real CORS wrapper, its sender checked against the real session signer. Tracing is off here (no
// endpoint), so an accepted batch is dropped — what is forwarded, and how, is san_tracing's receive_test.go.

const bsSecret = "browser-spans-test-secret"

func bsIdentity() *role_basev1.Identity {
	return &role_basev1.Identity{
		IdentityId:   7,
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
		Username:     "gudang-ani",
		Agent:        "web",
		AgentVersion: "1.4.0",
	}
}

// bsServer is the door mounted as NewServeMux mounts it, behind NewServer's CORS wrapper.
func bsServer(t *testing.T) *httptest.Server {
	t.Helper()

	tracing, err := san_tracing.Setup(context.Background(), san_tracing.Configuration{SampleRatio: 1})
	if err != nil {
		t.Fatalf("san_tracing.Setup: %v", err)
	}

	mux := http.NewServeMux()
	mountBrowserSpans(mux, tracing, san_auth.NewSigner(bsSecret, time.Hour))

	server := httptest.NewServer(NewServer(&Config{AllowedOrigins: []string{corsTestOrigin}}, mux).Handler)
	t.Cleanup(server.Close)

	return server
}

func bsToken(t *testing.T, secret string, issued time.Time) string {
	t.Helper()

	token, err := san_auth.NewSigner(secret, time.Hour).Sign(bsIdentity(), issued)
	if err != nil {
		t.Fatalf("Sign: %v", err)
	}

	return token
}

func bsPost(t *testing.T, server *httptest.Server, authorization string) *http.Response {
	t.Helper()

	body, err := proto.Marshal(&coltracepb.ExportTraceServiceRequest{})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}

	req, err := http.NewRequest(http.MethodPost, server.URL+san_tracing.ReceivePath, bytes.NewReader(body))
	if err != nil {
		t.Fatalf("NewRequest: %v", err)
	}

	req.Header.Set("Origin", corsTestOrigin)
	req.Header.Set("Content-Type", "application/x-protobuf")

	if authorization != "" {
		req.Header.Set("Authorization", authorization)
	}

	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("POST: %v", err)
	}

	_ = res.Body.Close()

	return res
}

// Only a person's live session token opens the door: no token, a token we did not sign, an expired one, a raw token
// with no Bearer scheme and an AI agent's credential are refused (401); a valid one is answered OTLP's success.
func TestTheBrowsersSpansNeedALiveSessionToken(t *testing.T) {
	server := bsServer(t)

	cases := []struct {
		name          string
		authorization string
		want          int
	}{
		{"a live session", "Bearer " + bsToken(t, bsSecret, time.Now()), http.StatusOK},
		{"no token", "", http.StatusUnauthorized},
		{"not a token", "Bearer nonsense", http.StatusUnauthorized},
		{"signed by someone else", "Bearer " + bsToken(t, "another-secret", time.Now()), http.StatusUnauthorized},
		{"expired", "Bearer " + bsToken(t, bsSecret, time.Now().Add(-2*time.Hour)), http.StatusUnauthorized},
		{"no Bearer scheme", bsToken(t, bsSecret, time.Now()), http.StatusUnauthorized},
		{"an AI agent's credential", "Bearer " + access_interceptors.AgentTokenPrefix + "abc123", http.StatusUnauthorized},
	}

	for _, tc := range cases {
		res := bsPost(t, server, tc.authorization)
		if res.StatusCode != tc.want {
			t.Errorf("%s: status %d, want %d", tc.name, res.StatusCode, tc.want)
		}

		// Every answer — a refusal too — carries the app's origin, so the browser can read it.
		if got := res.Header.Get("Access-Control-Allow-Origin"); got != corsTestOrigin {
			t.Errorf("%s: Access-Control-Allow-Origin = %q, want %q", tc.name, got, corsTestOrigin)
		}
	}
}

// The sender is the token's person — the identity the door writes onto every span — and nothing the request says
// otherwise.
func TestTheBrowsersSpansSenderIsTheTokensPerson(t *testing.T) {
	now := time.Now()
	sender := browserSpanSender(san_auth.NewSigner(bsSecret, time.Hour), func() time.Time { return now })

	req := httptest.NewRequest(http.MethodPost, san_tracing.ReceivePath, nil)
	req.Header.Set("Authorization", "Bearer "+bsToken(t, bsSecret, now))

	identity, err := sender(req)
	if err != nil {
		t.Fatalf("sender: %v", err)
	}

	want := bsIdentity()
	if identity.GetIdentityId() != want.GetIdentityId() || identity.GetUsername() != want.GetUsername() ||
		identity.GetAgent() != want.GetAgent() || identity.GetAgentVersion() != want.GetAgentVersion() ||
		identity.GetIdentityType() != want.GetIdentityType() {
		t.Errorf("sender = %v, want the token's %v", identity, want)
	}

	req.Header.Set("Authorization", "Bearer "+access_interceptors.AgentTokenPrefix+"abc123")

	_, err = sender(req)
	if !errors.Is(err, errAgentSendsNoSpans) {
		t.Errorf("an agent's credential: err = %v, want errAgentSendsNoSpans", err)
	}
}

// The browser's exporter posts with a Content-Type of OTLP's and the session's Authorization — not a "simple" request,
// so the browser pre-checks it. The pre-check on /v1/traces is answered like an RPC's: the app's origin, POST, both
// headers.
func TestAPreCheckLetsTheBrowserPostItsSpans(t *testing.T) {
	server := bsServer(t)

	res := preCheckFor(t, server, san_tracing.ReceivePath, "authorization,content-type")

	if got := res.Header.Get("Access-Control-Allow-Origin"); got != corsTestOrigin {
		t.Errorf("Access-Control-Allow-Origin = %q, want %q — the pre-check was refused", got, corsTestOrigin)
	}

	if got := res.Header.Get("Access-Control-Allow-Methods"); got != http.MethodPost {
		t.Errorf("Access-Control-Allow-Methods = %q, want POST", got)
	}

	if got := res.Header.Get("Access-Control-Allow-Headers"); got != "authorization,content-type" {
		t.Errorf("Access-Control-Allow-Headers = %q, want both asked for", got)
	}

	// Another origin is not let in.
	req, err := http.NewRequest(http.MethodOptions, server.URL+san_tracing.ReceivePath, nil)
	if err != nil {
		t.Fatalf("NewRequest: %v", err)
	}

	req.Header.Set("Origin", "https://elsewhere.example")
	req.Header.Set("Access-Control-Request-Method", http.MethodPost)
	req.Header.Set("Access-Control-Request-Headers", "authorization,content-type")

	other, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("OPTIONS: %v", err)
	}

	_ = other.Body.Close()

	if got := other.Header.Get("Access-Control-Allow-Origin"); got != "" {
		t.Errorf("another origin: Access-Control-Allow-Origin = %q, want none", got)
	}
}
