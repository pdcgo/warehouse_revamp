package san_tracing

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"math/big"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"go.opentelemetry.io/otel"
	coltracepb "go.opentelemetry.io/proto/otlp/collector/trace/v1"
	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials"
	"google.golang.org/grpc/metadata"
	"google.golang.org/protobuf/proto"
)

// fakeToken is what the fake Google token endpoint hands out — never a real one.
const fakeToken = "ya29.fake-token-for-the-test"

// fakeCollector is an OTLP/gRPC trace endpoint over TLS — Google Cloud Trace's is gRPC on 443 — that keeps what each
// export carried: its authorization header, its resource's attributes and its spans' names.
type fakeCollector struct {
	coltracepb.UnimplementedTraceServiceServer

	mu       sync.Mutex
	exports  []receivedExport
	requests []*coltracepb.ExportTraceServiceRequest
}

type receivedExport struct {
	authorization []string
	resource      map[string]string
	spans         []string
}

func (c *fakeCollector) Export(
	ctx context.Context,
	req *coltracepb.ExportTraceServiceRequest,
) (*coltracepb.ExportTraceServiceResponse, error) {
	md, _ := metadata.FromIncomingContext(ctx)

	c.mu.Lock()
	c.requests = append(c.requests, proto.Clone(req).(*coltracepb.ExportTraceServiceRequest))
	c.mu.Unlock()

	for _, resourceSpans := range req.GetResourceSpans() {
		got := receivedExport{authorization: md.Get("authorization"), resource: map[string]string{}}

		for _, kv := range resourceSpans.GetResource().GetAttributes() {
			got.resource[kv.GetKey()] = kv.GetValue().GetStringValue()
		}

		for _, scopeSpans := range resourceSpans.GetScopeSpans() {
			for _, span := range scopeSpans.GetSpans() {
				got.spans = append(got.spans, span.GetName())
			}
		}

		c.mu.Lock()
		c.exports = append(c.exports, got)
		c.mu.Unlock()
	}

	return &coltracepb.ExportTraceServiceResponse{}, nil
}

func (c *fakeCollector) received() []receivedExport {
	c.mu.Lock()
	defer c.mu.Unlock()

	return slices.Clone(c.exports)
}

// receivedRequests are the exports as they arrived, whole.
func (c *fakeCollector) receivedRequests() []*coltracepb.ExportTraceServiceRequest {
	c.mu.Lock()
	defer c.mu.Unlock()

	return slices.Clone(c.requests)
}

// startFakeCollector serves a fakeCollector on 127.0.0.1 with a certificate made here, and returns its https
// endpoint and the TLS the exporter must dial it with (trusting that certificate).
func startFakeCollector(t *testing.T) (string, credentials.TransportCredentials, *fakeCollector) {
	t.Helper()

	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatalf("collector key: %v", err)
	}

	template := &x509.Certificate{
		SerialNumber:          big.NewInt(1),
		Subject:               pkix.Name{CommonName: "fake otlp collector"},
		IPAddresses:           []net.IP{net.ParseIP("127.0.0.1")},
		NotBefore:             time.Now().Add(-time.Hour),
		NotAfter:              time.Now().Add(time.Hour),
		KeyUsage:              x509.KeyUsageDigitalSignature | x509.KeyUsageCertSign,
		ExtKeyUsage:           []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		BasicConstraintsValid: true,
		IsCA:                  true,
	}

	der, err := x509.CreateCertificate(rand.Reader, template, template, &key.PublicKey, key)
	if err != nil {
		t.Fatalf("collector certificate: %v", err)
	}

	parsed, err := x509.ParseCertificate(der)
	if err != nil {
		t.Fatalf("parse certificate: %v", err)
	}

	pool := x509.NewCertPool()
	pool.AddCert(parsed)

	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen: %v", err)
	}

	collector := &fakeCollector{}

	server := grpc.NewServer(grpc.Creds(credentials.NewServerTLSFromCert(&tls.Certificate{
		Certificate: [][]byte{der},
		PrivateKey:  key,
	})))
	coltracepb.RegisterTraceServiceServer(server, collector)

	go func() {
		_ = server.Serve(listener)
	}()

	t.Cleanup(server.Stop)

	clientTLS := credentials.NewTLS(&tls.Config{RootCAs: pool, MinVersion: tls.VersionTLS12})

	return "https://" + listener.Addr().String(), clientTLS, collector
}

// fakeGoogleAccount points the Application Default Credentials at a service account made here — its key generated
// for this test, never a file in the repository — whose token endpoint is a fake that hands out fakeToken. It returns
// the scopes each token was asked for.
func fakeGoogleAccount(t *testing.T, projectID string) func() []string {
	t.Helper()

	var (
		mu     sync.Mutex
		scopes []string
	)

	tokens := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		err := r.ParseForm()
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)

			return
		}

		// The service account's signed JWT: header.claims.signature — the claims name the scope asked for.
		parts := strings.Split(r.PostForm.Get("assertion"), ".")
		if len(parts) != 3 {
			http.Error(w, "no assertion", http.StatusBadRequest)

			return
		}

		claims, err := base64.RawURLEncoding.DecodeString(parts[1])
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)

			return
		}

		var claimSet struct {
			Scope string `json:"scope"`
		}

		err = json.Unmarshal(claims, &claimSet)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)

			return
		}

		mu.Lock()
		scopes = append(scopes, claimSet.Scope)
		mu.Unlock()

		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"access_token":"` + fakeToken + `","token_type":"Bearer","expires_in":3600}`))
	}))
	t.Cleanup(tokens.Close)

	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatalf("account key: %v", err)
	}

	pkcs8, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		t.Fatalf("marshal key: %v", err)
	}

	account, err := json.Marshal(map[string]string{
		"type":           "service_account",
		"project_id":     projectID,
		"private_key_id": "test-key",
		"private_key":    string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: pkcs8})),
		"client_email":   "shipment@" + projectID + ".iam.gserviceaccount.com",
		"token_uri":      tokens.URL + "/token",
	})
	if err != nil {
		t.Fatalf("account json: %v", err)
	}

	path := filepath.Join(t.TempDir(), "account.json")

	err = os.WriteFile(path, account, 0o600)
	if err != nil {
		t.Fatalf("write account: %v", err)
	}

	t.Setenv("GOOGLE_APPLICATION_CREDENTIALS", path)

	return func() []string {
		mu.Lock()
		defer mu.Unlock()

		return slices.Clone(scopes)
	}
}

// exportOneSpan sets tracing up with cfg, records one span and flushes it to the collector.
func exportOneSpan(t *testing.T, cfg Configuration, transport credentials.TransportCredentials) {
	t.Helper()

	tracing, err := Setup(context.Background(), cfg, withTransportCredentials(transport))
	if err != nil {
		t.Fatalf("Setup: %v", err)
	}

	_, span := otel.Tracer("test").Start(context.Background(), "ShipmentChannelList")
	span.End()

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	err = tracing.Shutdown(ctx)
	if err != nil {
		t.Fatalf("Shutdown (the flush): %v", err)
	}
}

// Deployed, every export to Google Cloud Trace is signed with the service's own account — Application Default
// Credentials, a bearer token in the authorization header — and its spans are filed under the project
// (gcp.project_id, which Google's endpoint requires): the deploy's tracing.project_id, else the account's own.
func TestGoogleCredentialsSignEveryExportWithTheServiceAccount(t *testing.T) {
	cases := []struct {
		name        string
		projectID   string
		wantProject string
	}{
		{name: "the deploy names the project", projectID: "deploy-project", wantProject: "deploy-project"},
		{name: "the account's own project", projectID: "", wantProject: "account-project"},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			keepGlobals(t)

			scopes := fakeGoogleAccount(t, "account-project")
			endpoint, transport, collector := startFakeCollector(t)

			exportOneSpan(t, Configuration{
				OtlpEndpoint: endpoint,
				SampleRatio:  1,
				ServiceName:  "shipment_service",
				Credentials:  CredentialsGoogle,
				ProjectID:    tc.projectID,
			}, transport)

			exports := collector.received()
			if len(exports) == 0 {
				t.Fatal("the collector received no export")
			}

			for _, got := range exports {
				if !slices.Equal(got.authorization, []string{"Bearer " + fakeToken}) {
					t.Errorf("authorization = %q, want the service account's bearer token", got.authorization)
				}

				if got.resource[projectIDAttribute] != tc.wantProject {
					t.Errorf("%s = %q, want %q", projectIDAttribute, got.resource[projectIDAttribute], tc.wantProject)
				}

				if got.resource["service.name"] != "shipment_service" {
					t.Errorf("service.name = %q, want shipment_service", got.resource["service.name"])
				}

				if !slices.Contains(got.spans, "ShipmentChannelList") {
					t.Errorf("spans = %q, want ShipmentChannelList", got.spans)
				}
			}

			asked := scopes()
			if len(asked) == 0 || slices.ContainsFunc(asked, func(s string) bool { return s != GoogleTraceScope }) {
				t.Errorf("token scopes asked = %q, want only %s", asked, GoogleTraceScope)
			}
		})
	}
}

// No credentials (the local Jaeger) send no authorization and no project — even where Google credentials exist.
func TestNoCredentialsSendNoAuthorization(t *testing.T) {
	keepGlobals(t)

	scopes := fakeGoogleAccount(t, "account-project")
	endpoint, transport, collector := startFakeCollector(t)

	exportOneSpan(t, Configuration{OtlpEndpoint: endpoint, SampleRatio: 1, ServiceName: "app_development"}, transport)

	exports := collector.received()
	if len(exports) == 0 {
		t.Fatal("the collector received no export")
	}

	for _, got := range exports {
		if len(got.authorization) != 0 {
			t.Errorf("authorization = %q, want none", got.authorization)
		}

		_, has := got.resource[projectIDAttribute]
		if has {
			t.Errorf("resource carries %s with no credentials: %v", projectIDAttribute, got.resource)
		}
	}

	if len(scopes()) != 0 {
		t.Errorf("a token was fetched with no credentials configured: %q", scopes())
	}
}

// A credentials setting the exporter could only fail with later, export by export, stops the start instead.
func TestCredentialsThatCouldOnlyFailAreRefusedAtStart(t *testing.T) {
	keepGlobals(t)

	cases := []struct {
		name    string
		cfg     Configuration
		account string // "" = no account at all
		want    error
	}{
		{
			name: "an unknown kind",
			cfg:  Configuration{OtlpEndpoint: "https://collector.example:443", Credentials: "aws"},
			want: errCredentials,
		},
		{
			name: "google over plain text",
			cfg:  Configuration{OtlpEndpoint: "http://localhost:4317", Credentials: CredentialsGoogle},
			want: errCredentialsHTTPS,
		},
		{
			name: "Google's endpoint with no credentials",
			cfg:  Configuration{OtlpEndpoint: GoogleTelemetryEndpoint},
			want: errGoogleEndpoint,
		},
		{
			name:    "no project anywhere",
			cfg:     Configuration{OtlpEndpoint: GoogleTelemetryEndpoint, Credentials: CredentialsGoogle},
			account: "with no project",
			want:    errProjectID,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if tc.account != "" {
				fakeGoogleAccount(t, "")
			}

			tc.cfg.SampleRatio = 1

			_, err := Setup(context.Background(), tc.cfg)
			if !errors.Is(err, tc.want) {
				t.Fatalf("err = %v, want %v", err, tc.want)
			}
		})
	}

	// No account to be found: the start fails, naming the credentials — it never runs unsigned.
	t.Setenv("GOOGLE_APPLICATION_CREDENTIALS", filepath.Join(t.TempDir(), "missing.json"))

	_, err := Setup(context.Background(), Configuration{
		OtlpEndpoint: GoogleTelemetryEndpoint,
		Credentials:  CredentialsGoogle,
		ProjectID:    "deploy-project",
		SampleRatio:  1,
	})
	if err == nil || !strings.Contains(err.Error(), "Application Default Credentials") {
		t.Fatalf("err = %v, want the missing credentials named", err)
	}
}
