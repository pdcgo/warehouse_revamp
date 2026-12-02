package main

import (
	"time"

	"github.com/pdcgo/warehouse_revamp/backend/cmd/app_development/stable"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/event_source"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_biteship"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_config"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_verification"
)

type Config struct {
	Addr string `env:"ADDR" yaml:"addr"`

	// AllowedOrigins are the browser origins permitted to call the API.
	AllowedOrigins []string `env:"ALLOWED_ORIGINS" yaml:"allowed_origins"`

	// DatabaseURL is the Postgres DSN. Defaults to the docker-compose database (port 5433).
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
		DatabaseURL:     "host=localhost port=5433 user=user password=password dbname=postgres sslmode=disable",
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
	}

	err := san_config.NewConfiguration(&cfg, providers...)
	if err != nil {
		return nil, err
	}

	return &cfg, nil
}
