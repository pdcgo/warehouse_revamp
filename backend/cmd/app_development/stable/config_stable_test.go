//go:build stable

package stable

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_config"
)

// Run with the tag — the embed needs a web/ folder, which only the pipeline's export holds, so outside it hand one
// in through an overlay (docs/tools/san.md, the stable build's Tests):
//
//	go test -tags stable -overlay <overlay.json naming a stub web/index.html> ./backend/cmd/app_development/stable/

// theStableKeys is a struct carrying every ConfigKeys, as app_development's Config does.
type theStableKeys struct {
	Addr               string   `env:"ADDR" yaml:"addr"`
	DatabaseURL        string   `env:"DATABASE_URL" yaml:"database_url"`
	AllowedOrigins     []string `env:"ALLOWED_ORIGINS" yaml:"allowed_origins"`
	InternalBaseURL    string   `env:"INTERNAL_BASE_URL" yaml:"internal_base_url"`
	PublicURL          string   `env:"PUBLIC_URL" yaml:"public_url"`
	AppURL             string   `env:"APP_URL" yaml:"app_url"`
	DocumentBaseURL    string   `env:"DOCUMENT_BASE_URL" yaml:"document_base_url"`
	DocumentStorageDir string   `env:"DOCUMENT_STORAGE_DIR" yaml:"document_storage_dir"`
	PubsubProject      string   `env:"PUBSUB_PROJECT" yaml:"pubsub_project"`
	PubsubEmulatorHost string   `env:"PUBSUB_EMULATOR_HOST" yaml:"pubsub_emulator_host"`
}

// The stable build's pick: the config.yaml beside the running exe — here the test binary — and not the environment.
// Without that file it does not start, and says which file.
func TestTheStableTagReadsOnlyTheConfigBesideTheExe(t *testing.T) {
	exe, err := os.Executable()
	if err != nil {
		t.Fatalf("os.Executable: %v", err)
	}

	file := filepath.Join(filepath.Dir(exe), ConfigName)

	providers, err := ConfigProviders()
	if err != nil {
		t.Fatalf("ConfigProviders: %v", err)
	}

	t.Setenv("ADDR", "localhost:9999")
	t.Setenv("DATABASE_URL", "from-the-shell")

	var none theStableKeys

	err = san_config.NewConfiguration(&none, providers...)
	if err == nil || !strings.Contains(err.Error(), file) {
		t.Fatalf("no %s beside the exe: %v, want a refusal naming it", file, err)
	}

	body := "addr: localhost:8297\ndatabase_url: from-the-file\nallowed_origins: [http://localhost:8297]\n" +
		"internal_base_url: a\npublic_url: b\napp_url: c\ndocument_base_url: d\ndocument_storage_dir: e\n" +
		"pubsub_project: f\npubsub_emulator_host: g\n"

	err = os.WriteFile(file, []byte(body), 0o600)
	if err != nil {
		t.Fatalf("writing %s: %v", file, err)
	}

	t.Cleanup(func() { _ = os.Remove(file) })

	var cfg theStableKeys

	err = san_config.NewConfiguration(&cfg, providers...)
	if err != nil {
		t.Fatalf("reading %s: %v", file, err)
	}

	if cfg.Addr != "localhost:8297" || cfg.DatabaseURL != "from-the-file" {
		t.Errorf("the stable build read addr %q, database_url %q — want the file's, never the shell's", cfg.Addr,
			cfg.DatabaseURL)
	}
}
