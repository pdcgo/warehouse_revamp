package main

import (
	"time"

	"github.com/pdcgo/warehouse_revamp/backend/cmd/app_development/stable"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/event_source"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_biteship"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_config"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_tracing"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_verification"
)

type Config struct {
	Addr string `env:"ADDR" yaml:"addr"`

	// AllowedOrigins are the browser origins permitted to call the API.
	AllowedOrigins []string `env:"ALLOWED_ORIGINS" yaml:"allowed_origins"`

	// DatabaseURL is the Postgres DSN. Defaults to the docker-compose database (port 5433). It must carry
	// `TimeZone=Asia/Jakarta`: that is the session's calendar (the-system-runs-on-jakarta-time), and nothing adds it.
	DatabaseURL string `env:"DATABASE_URL" yaml:"database_url"`

	// RedisAddr enables the shared cache. EMPTY = in-process memory cache.
	//
	// ⚠ Memory is fine for a single dev binary and WRONG for a multi-instance deployment:
	// eviction is per-process, so a revoked role stays live on other instances until its TTL
	// lapses. Authorization freshness is a correctness property.
	RedisAddr string `env:"REDIS_ADDR" yaml:"redis_addr"`

	// JWTSecret signs identity tokens. There is a dev default; production MUST override it.
	JWTSecret string `env:"JWT_SECRET" yaml:"jwt_secret"`

	// TokenTTL is how long a freshly-minted token lives.
	TokenTTL time.Duration `env:"TOKEN_TTL" yaml:"token_ttl"`

	// Twilio configures OTP delivery for the forgot-password flow. Empty (the dev default) means
	// the OTP mock is used — see backend/pkgs/san_verification.
	Twilio san_verification.TwilioConfiguration `yaml:"twilio"`

	// Biteship is the tracking aggregator (an-orders-tracking-is-read-through-biteship): `api_key` (env
	// BITESHIP_API_KEY) and `base_url` (env BITESHIP_BASE_URL, default https://api.biteship.com — a test or the e2e
	// server points it at a fake). An empty key (the dev default) = no tracking: shipment's read answers NOT_CONFIGURED
	// and looks nothing up. ⚠ Never commit a key — the repo is public.
	Biteship san_biteship.Configuration `yaml:"biteship"`

	// InternalBaseURL is where services reach EACH OTHER over Connect.
	//
	// They share a binary today, but they still talk over RPC rather than through each other's
	// database handles — that is the per-service independence rule, and honouring it now means
	// splitting them out later changes this URL and nothing else.
	InternalBaseURL string `env:"INTERNAL_BASE_URL" yaml:"internal_base_url"`

	// Document storage (the LOCAL filesystem backend). DocumentStorageDir empty = a temp dir;
	// DocumentBaseURL is the file endpoint clients PUT/GET through; DocumentTokenSecret signs
	// upload tokens (dev default — production MUST override, and use a cloud backend).
	DocumentStorageDir  string `env:"DOCUMENT_STORAGE_DIR" yaml:"document_storage_dir"`
	DocumentBaseURL     string `env:"DOCUMENT_BASE_URL" yaml:"document_base_url"`
	DocumentTokenSecret string `env:"DOCUMENT_TOKEN_SECRET" yaml:"document_token_secret"`
	// PubsubProject is the emulator project this server publishes to and seeks in. The dev default is
	// `warehouse-dev`; the e2e server runs on `warehouse-e2e`, so the two never receive each other's events
	// now that the emulator PUSHES to each server (the-emulator-pushes-locally).
	PubsubProject string `env:"PUBSUB_PROJECT" yaml:"pubsub_project"`

	// PubsubEmulatorHost is where the Pub/Sub emulator listens (host:port). It is read like every other setting —
	// in the dev build from the same PUBSUB_EMULATOR_HOST it always came from, in the stable build from config.yaml —
	// and handed to the client as its connection (NewPubsubClient), so the stable exe never follows a shell's
	// PUBSUB_EMULATOR_HOST. Empty = the emulator's default port.
	PubsubEmulatorHost string `env:"PUBSUB_EMULATOR_HOST" yaml:"pubsub_emulator_host"`

	// PublicURL is this API as an AI AGENT on the internet reaches it (our-server-hosts-the-mcp) — the OAuth issuer, its
	// endpoints, and the MCP endpoint at /mcp. Behind a proxy or a tunnel it is that public address, never localhost.
	PublicURL string `env:"PUBLIC_URL" yaml:"public_url"`

	// AppURL is the web app's public base: an agent's OAuth sends the person's browser to its /connect-agent page.
	AppURL string `env:"APP_URL" yaml:"app_url"`

	// GeneratedFileSweepEvery is how often this server sweeps generated downloads older than seven days
	// (generated-files-are-kept-seven-days) — daily by default, the first run a minute after it starts. 0 or less
	// turns the ticker off (the sweep is then `san document sweep-generated` by hand). Two instances may both run it:
	// the sweep's lock keeps them from sweeping at once.
	GeneratedFileSweepEvery time.Duration `env:"GENERATED_FILE_SWEEP_EVERY" yaml:"generated_file_sweep_every"`

	// NotificationSweepEvery is how often this server deletes notifications that happened more than 3 months ago
	// (notifications-and-device-tokens-are-cleaned-up-after-three-months) — daily by default, the first run a minute
	// after it starts. 0 or less turns the ticker off. Two instances may both run it: the sweep's lock keeps them from
	// sweeping at once.
	NotificationSweepEvery time.Duration `env:"NOTIFICATION_SWEEP_EVERY" yaml:"notification_sweep_every"`

	// Tracing is where this server's spans go (a-trace-runs-from-the-click-to-the-listener): `otlp_endpoint` (env
	// OTLP_ENDPOINT — the local Jaeger is http://localhost:4317), `sample_ratio` (1 = every trace) and `service_name`
	// (app_development; the stable build's config.yaml says app_stable). No endpoint (the default) = nothing is
	// recorded and nothing fails: `san dev run` points the API it starts at the local Jaeger, the stable pipeline writes
	// it into config.yaml, and every other server — the e2e's, the speed audit's, a bare `go run` — exports nothing.
	Tracing san_tracing.Configuration `yaml:"tracing"`

	// FirebaseProjectID names the Firebase project this server pushes notifications through
	// (the-notifications-are-pushed-through-fcm) — FCM, on the runtime's Google credentials (Application Default
	// Credentials; no key in the repo or this file). EMPTY (the dev and e2e default) = the FAKE push: nothing is sent,
	// each push is logged and kept in memory, readable at /dev/notification-pushes?token=<a device's token>.
	FirebaseProjectID string `env:"FIREBASE_PROJECT_ID" yaml:"firebase_project_id"`
}

// NewConfig reads the server's settings: the defaults in loadConfig, then the layers this build reads
// (stable.ConfigProviders) — in the dev build ./config.yaml when there is one, then the environment; in the stable
// build (-tags stable) the config.yaml beside the exe, alone.
func NewConfig() (*Config, error) {
	providers, err := stable.ConfigProviders()
	if err != nil {
		return nil, err
	}

	return loadConfig(providers...)
}

// loadConfig lays providers over the dev defaults, in order — each overriding only what it sets.
func loadConfig(providers ...san_config.ConfigProvider) (*Config, error) {
	cfg := Config{
		Addr:            "localhost:8080",
		AllowedOrigins:  []string{"http://localhost:5174"},
		DatabaseURL:     "host=localhost port=5433 user=user password=password dbname=postgres sslmode=disable TimeZone=Asia/Jakarta",
		RedisAddr:       "",
		JWTSecret:       "dev-secret-do-not-use-in-production",
		TokenTTL:        24 * time.Hour,
		InternalBaseURL: "http://localhost:8080",

		DocumentBaseURL:     "http://localhost:8080/local-storage",
		DocumentTokenSecret: "dev-document-secret-do-not-use-in-production",
		PubsubProject:       devProjectID,
		PubsubEmulatorHost:  event_source.DefaultEmulatorHost,

		PublicURL: "http://localhost:8080",
		AppURL:    "http://localhost:5174",

		GeneratedFileSweepEvery: 24 * time.Hour,
		NotificationSweepEvery:  24 * time.Hour,

		Tracing: san_tracing.Configuration{
			SampleRatio: san_tracing.DefaultSampleRatio,
			ServiceName: "app_development",
		},
	}

	err := san_config.NewConfiguration(&cfg, providers...)
	if err != nil {
		return nil, err
	}

	return &cfg, nil
}
