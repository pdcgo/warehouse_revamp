package main

import (
	"strings"
	"testing"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_tracing"
	shipment_v1 "github.com/pdcgo/warehouse_revamp/backend/services/shipment_service/shipment_v1"
)

// On a laptop the dev defaults are the point: `go run ./backend/cmd/shipment_service` must start with no setup.
func TestTheDevDefaultsStartLocally(t *testing.T) {
	cfg := &Config{JWTSecret: devJWTSecret, DatabaseURL: devDatabaseURL}

	err := checkDeployed(cfg)
	if err != nil {
		t.Fatalf("a local run with the dev defaults must start: %v", err)
	}
}

// On Cloud Run a dev default means a secret was never mapped, and the revision must refuse to start — naming
// every one — rather than answer Unauthenticated to every signed-in call.
func TestADeployWithADevDefaultRefusesToStart(t *testing.T) {
	cases := []struct {
		name string
		cfg  Config
		want []string
	}{
		{
			name: "both missing",
			cfg:  Config{CloudRunService: "s", JWTSecret: devJWTSecret, DatabaseURL: devDatabaseURL},
			want: []string{"JWT_SECRET", "DATABASE_URL"},
		},
		{
			name: "jwt empty",
			cfg:  Config{CloudRunService: "s", JWTSecret: "", DatabaseURL: "host=/cloudsql/x dbname=y"},
			want: []string{"JWT_SECRET"},
		},
		{
			name: "dsn dev",
			cfg:  Config{CloudRunService: "s", JWTSecret: "real", DatabaseURL: devDatabaseURL},
			want: []string{"DATABASE_URL"},
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := checkDeployed(&tc.cfg)
			if err == nil {
				t.Fatal("a deployed revision with a dev default must refuse to start")
			}

			for _, name := range tc.want {
				if !strings.Contains(err.Error(), name) {
					t.Errorf("error %q does not name %s", err, name)
				}
			}
		})
	}
}

func TestADeployWithItsSecretsStarts(t *testing.T) {
	cfg := &Config{CloudRunService: "s", JWTSecret: "real", DatabaseURL: "host=/cloudsql/x dbname=y"}

	err := checkDeployed(cfg)
	if err != nil {
		t.Fatalf("a deployed revision with real secrets must start: %v", err)
	}
}

// PORT is Cloud Run's choice and must win over ADDR, or the platform sends requests to a port nobody listens on.
func TestPortWinsOverAddr(t *testing.T) {
	t.Setenv("ADDR", "localhost:1234")
	t.Setenv("PORT", "8080")
	t.Setenv("K_SERVICE", "")

	cfg, err := NewConfig()
	if err != nil {
		t.Fatalf("NewConfig: %v", err)
	}

	if cfg.Addr != ":8080" {
		t.Fatalf("Addr = %q, want :8080", cfg.Addr)
	}
}

// Biteship's key and base arrive from the environment into the nested `biteship` settings (san_config walks nested
// structs), and the tracker is built from them; with neither set there is no key and no tracker
// (an-orders-tracking-is-read-through-biteship). The key here is a fake — never a real one in the repo.
func TestBiteshipComesFromTheEnvironment(t *testing.T) {
	t.Setenv("K_SERVICE", "")
	t.Setenv("BITESHIP_API_KEY", "biteship_test.fake-for-config")
	t.Setenv("BITESHIP_BASE_URL", "http://localhost:9999")

	cfg, err := NewConfig()
	if err != nil {
		t.Fatalf("NewConfig: %v", err)
	}

	if cfg.Biteship.APIKey != "biteship_test.fake-for-config" || cfg.Biteship.BaseURL != "http://localhost:9999" {
		t.Fatalf("Biteship = %+v", cfg.Biteship)
	}

	if shipment_v1.NewTracker(cfg.Biteship) == nil {
		t.Fatal("a configured key made no tracker")
	}

	t.Setenv("BITESHIP_API_KEY", "")

	cfg, err = NewConfig()
	if err != nil {
		t.Fatalf("NewConfig: %v", err)
	}

	if shipment_v1.NewTracker(cfg.Biteship) != nil {
		t.Fatal("an empty key made a tracker")
	}
}

// What `san deploy` sets (its traceEnv) lands in the nested `tracing` settings, so the deployed revision sends its
// spans to Google Cloud Trace signed as its own service account; with none of it set, tracing stays off.
func TestTheDeploysTraceSettingsComeFromTheEnvironment(t *testing.T) {
	t.Setenv("K_SERVICE", "")
	t.Setenv("OTLP_ENDPOINT", san_tracing.GoogleTelemetryEndpoint)
	t.Setenv("OTLP_CREDENTIALS", san_tracing.CredentialsGoogle)
	t.Setenv("TRACE_PROJECT_ID", "deploy-project")

	cfg, err := NewConfig()
	if err != nil {
		t.Fatalf("NewConfig: %v", err)
	}

	want := san_tracing.Configuration{
		OtlpEndpoint: san_tracing.GoogleTelemetryEndpoint,
		SampleRatio:  san_tracing.DefaultSampleRatio,
		ServiceName:  "shipment_service",
		Credentials:  san_tracing.CredentialsGoogle,
		ProjectID:    "deploy-project",
	}
	if cfg.Tracing != want {
		t.Fatalf("Tracing = %+v, want %+v", cfg.Tracing, want)
	}

	t.Setenv("OTLP_ENDPOINT", "")
	t.Setenv("OTLP_CREDENTIALS", "")
	t.Setenv("TRACE_PROJECT_ID", "")

	cfg, err = NewConfig()
	if err != nil {
		t.Fatalf("NewConfig: %v", err)
	}

	if cfg.Tracing.OtlpEndpoint != "" || cfg.Tracing.Credentials != "" {
		t.Fatalf("with nothing set, tracing must stay off: %+v", cfg.Tracing)
	}
}

// THE DEV DEFAULT IS ON JAKARTA TIME (the-system-runs-on-jakarta-time): the session's calendar is the DSN's
// `TimeZone=Asia/Jakarta`, and nothing adds it to a DSN that lacks it.
func TestTheDevDatabaseURLIsOnJakartaTime(t *testing.T) {
	if !strings.Contains(devDatabaseURL, " TimeZone=Asia/Jakarta") {
		t.Fatalf("devDatabaseURL carries no TimeZone=Asia/Jakarta: %q", devDatabaseURL)
	}
}
