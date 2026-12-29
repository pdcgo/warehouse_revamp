package main

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"runtime"
	"slices"
	"strings"
	"testing"

	"gopkg.in/yaml.v3"

	"github.com/pdcgo/warehouse_revamp/backend/cmd/app_development/stable"
)

// The stable build is configured by the config.yaml beside its exe and nothing else; the dev build by its defaults,
// ./config.yaml and the environment (a-stable-build-is-app-development-exe-in-bin, 🔄 2026-11-30). These tests read
// Config through the providers each build picks (stable.ConfigProviders); the tag's own pick is pinned in the stable
// package (config_stable_test.go, run with -tags stable).

// stableSetting is one line group of a stable config.yaml: a key and its YAML value text.
type stableSetting struct {
	key   string
	value string
}

// aStableConfig sets every stable.ConfigKeys — values far from every dev default, so a default that leaks through
// shows.
var aStableConfig = []stableSetting{
	{"addr", "'localhost:8297'"},
	{"database_url", "'host=localhost port=5433 user=user password=not-a-secret dbname=warehouse_test_s172 sslmode=disable'"},
	{"allowed_origins", "\n  - 'http://localhost:8297'"},
	{"internal_base_url", "'http://localhost:8297'"},
	{"public_url", "'http://localhost:8297'"},
	{"app_url", "'http://localhost:8297'"},
	{"document_base_url", "'http://localhost:8297/local-storage'"},
	{"document_storage_dir", "'D:\\stable\\data\\documents'"},
	{"pubsub_project", "'warehouse-s172'"},
	{"pubsub_emulator_host", "'localhost:8297'"},
	{"redis_addr", "''"},
}

// stableYAML is aStableConfig as a file, without the keys left out.
func stableYAML(leaveOut ...string) string {
	var b strings.Builder

	for _, s := range aStableConfig {
		if slices.Contains(leaveOut, s.key) {
			continue
		}

		b.WriteString(s.key + ": " + s.value + "\n")
	}

	return b.String()
}

// exeWithConfig is a stand-in stable exe in a folder of its own, with body as the config.yaml beside it (none when
// body is empty).
func exeWithConfig(t *testing.T, body string) string {
	t.Helper()

	dir := t.TempDir()

	if body != "" {
		err := os.WriteFile(filepath.Join(dir, stable.ConfigName), []byte(body), 0o600)
		if err != nil {
			t.Fatalf("writing config.yaml: %v", err)
		}
	}

	return filepath.Join(dir, "app_development.exe")
}

// inAFolderWith moves the test into a fresh working folder holding body as its config.yaml — the file the DEV build
// would read.
func inAFolderWith(t *testing.T, body string) {
	t.Helper()

	dir := t.TempDir()

	err := os.WriteFile(filepath.Join(dir, stable.ConfigName), []byte(body), 0o600)
	if err != nil {
		t.Fatalf("writing the working folder's config.yaml: %v", err)
	}

	t.Chdir(dir)
}

// unsetEnv removes key from the environment for this test, restoring it after.
func unsetEnv(t *testing.T, key string) {
	t.Helper()

	t.Setenv(key, "") // registers the restore

	err := os.Unsetenv(key)
	if err != nil {
		t.Fatalf("unsetting %s: %v", key, err)
	}
}

// aShellPointingElsewhere is a window whose environment names another server for every setting it can — what the
// owner's window held after running the old start.cmd.
func aShellPointingElsewhere(t *testing.T) {
	t.Helper()

	t.Setenv("ADDR", "localhost:9999")
	t.Setenv("DATABASE_URL", "host=localhost port=5433 user=user dbname=postgres sslmode=disable")
	t.Setenv("ALLOWED_ORIGINS", "http://localhost:5174")
	t.Setenv("INTERNAL_BASE_URL", "http://localhost:8080")
	t.Setenv("PUBLIC_URL", "http://localhost:8080")
	t.Setenv("APP_URL", "http://localhost:5174")
	t.Setenv("DOCUMENT_BASE_URL", "http://localhost:8080/local-storage")
	t.Setenv("DOCUMENT_STORAGE_DIR", "C:\\elsewhere")
	t.Setenv("PUBSUB_PROJECT", "warehouse-dev")
	t.Setenv("PUBSUB_EMULATOR_HOST", "localhost:1")
	t.Setenv("REDIS_ADDR", "localhost:6380")
	t.Setenv("JWT_SECRET", "from-the-shell")
}

// theStableConfig is aStableConfig read into Config, the rest at the dev defaults.
func theStableConfig(t *testing.T) Config {
	t.Helper()

	want, err := loadConfig()
	if err != nil {
		t.Fatalf("the defaults: %v", err)
	}

	want.Addr = "localhost:8297"
	want.DatabaseURL = "host=localhost port=5433 user=user password=not-a-secret dbname=warehouse_test_s172 sslmode=disable"
	want.AllowedOrigins = []string{"http://localhost:8297"}
	want.InternalBaseURL = "http://localhost:8297"
	want.PublicURL = "http://localhost:8297"
	want.AppURL = "http://localhost:8297"
	want.DocumentBaseURL = "http://localhost:8297/local-storage"
	want.DocumentStorageDir = `D:\stable\data\documents`
	want.PubsubProject = "warehouse-s172"
	want.PubsubEmulatorHost = "localhost:8297"
	want.RedisAddr = ""

	return *want
}

// The stable build reads the config.yaml beside its exe — not the one in the folder it was started from — and a
// window's environment naming another port, database, emulator … changes nothing.
func TestTheStableBuildReadsOnlyTheConfigBesideItsExe(t *testing.T) {
	exe := exeWithConfig(t, stableYAML())

	inAFolderWith(t, "addr: localhost:7001\ndatabase_url: from-the-working-folder\n")
	aShellPointingElsewhere(t)

	cfg, err := loadConfig(stable.ConfigProvidersBeside(exe)...)
	if err != nil {
		t.Fatalf("loading the stable config: %v", err)
	}

	want := theStableConfig(t)
	if !reflect.DeepEqual(*cfg, want) {
		t.Errorf("the stable build read\n%+v\nwant (config.yaml beside the exe, nothing from the shell or the working folder)\n%+v",
			*cfg, want)
	}
}

// A stable exe with no config.yaml beside it does not start: the error names the file — never a silent fall back
// to the dev defaults, which point at the dev server's port and the dev database.
func TestTheStableBuildRefusesAMissingConfig(t *testing.T) {
	exe := exeWithConfig(t, "")
	want := filepath.Join(filepath.Dir(exe), "config.yaml")

	inAFolderWith(t, stableYAML()) // a config.yaml in the working folder is not the stable's
	aShellPointingElsewhere(t)

	cfg, err := loadConfig(stable.ConfigProvidersBeside(exe)...)
	if err == nil {
		t.Fatalf("a stable exe with no config.yaml beside it started on %+v", *cfg)
	}

	if !strings.Contains(err.Error(), want) {
		t.Errorf("error %q does not name %s", err, want)
	}
}

// A stable config.yaml that leaves out a setting naming a place does not start either — its dev default would
// point the stable at development. The error names the file and the key.
func TestTheStableBuildRefusesAConfigLeavingOutAPlace(t *testing.T) {
	for _, key := range stable.ConfigKeys {
		t.Run(key, func(t *testing.T) {
			exe := exeWithConfig(t, stableYAML(key))
			file := filepath.Join(filepath.Dir(exe), "config.yaml")

			cfg, err := loadConfig(stable.ConfigProvidersBeside(exe)...)
			if err == nil {
				t.Fatalf("a stable config.yaml without %s started on %+v", key, *cfg)
			}

			if !strings.Contains(err.Error(), file+" does not set "+key) {
				t.Errorf("error %q does not say %s does not set %s", err, file, key)
			}
		})
	}
}

// Every key the stable must set is a setting of Config — a misspelt key would be required, written, and read by
// nothing.
func TestTheStableKeysAreConfigSettings(t *testing.T) {
	tags := map[string]bool{}

	configType := reflect.TypeOf(Config{})
	for i := range configType.NumField() {
		tags[configType.Field(i).Tag.Get("yaml")] = true
	}

	for _, key := range stable.ConfigKeys {
		if !tags[key] {
			t.Errorf("stable.ConfigKeys holds %q, which is no yaml tag of Config", key)
		}
	}
}

// The dev build is unchanged: the defaults, then ./config.yaml when there is one, then the environment — which wins
// for the variables it sets.
func TestTheDevBuildStillLetsTheEnvironmentOverride(t *testing.T) {
	providers, err := stable.ConfigProviders()
	if err != nil {
		t.Fatalf("the dev build's providers: %v", err)
	}

	for _, key := range []string{"ADDR", "DATABASE_URL", "PUBSUB_EMULATOR_HOST", "PUBSUB_PROJECT"} {
		unsetEnv(t, key)
	}

	t.Run("defaults", func(t *testing.T) {
		t.Chdir(t.TempDir())

		cfg, err := loadConfig(providers...)
		if err != nil {
			t.Fatalf("loading: %v", err)
		}

		if cfg.Addr != "localhost:8080" || cfg.PubsubProject != devProjectID || cfg.PubsubEmulatorHost != "localhost:8085" {
			t.Errorf("no config.yaml, no env: %q %q %q, want the dev defaults", cfg.Addr, cfg.PubsubProject,
				cfg.PubsubEmulatorHost)
		}
	})

	t.Run("config.yaml in the working folder, then the environment", func(t *testing.T) {
		inAFolderWith(t, "addr: localhost:7001\ndatabase_url: from-the-working-folder\npubsub_emulator_host: localhost:7003\n")
		t.Setenv("ADDR", "localhost:7002")
		t.Setenv("PUBSUB_EMULATOR_HOST", "localhost:7004")

		cfg, err := loadConfig(providers...)
		if err != nil {
			t.Fatalf("loading: %v", err)
		}

		if cfg.Addr != "localhost:7002" {
			t.Errorf("Addr = %q, want the environment's localhost:7002", cfg.Addr)
		}

		if cfg.DatabaseURL != "from-the-working-folder" {
			t.Errorf("DatabaseURL = %q, want config.yaml's (no DATABASE_URL set)", cfg.DatabaseURL)
		}

		if cfg.PubsubEmulatorHost != "localhost:7004" {
			t.Errorf("PubsubEmulatorHost = %q, want PUBSUB_EMULATOR_HOST's localhost:7004", cfg.PubsubEmulatorHost)
		}
	})
}

// The server's Pub/Sub client talks to the emulator its Config names — the stable's comes from config.yaml — even
// when the shell's PUBSUB_EMULATOR_HOST names another.
func TestThePubsubClientDialsTheConfiguredEmulator(t *testing.T) {
	t.Setenv("PUBSUB_EMULATOR_HOST", "localhost:1")

	client, err := NewPubsubClient(&Config{PubsubEmulatorHost: "localhost:8297", PubsubProject: "warehouse-s172"})
	if err != nil {
		t.Fatalf("NewPubsubClient: %v", err)
	}

	t.Cleanup(func() { _ = client.Close() })

	// Connection is deprecated for pooled clients; this one is handed ONE connection (WithGRPCConn), which it returns.
	got := client.TopicAdminClient.Connection().Target()
	if got != "localhost:8297" {
		t.Errorf("the client dials %q, want the Config's localhost:8297 (not PUBSUB_EMULATOR_HOST)", got)
	}
}

// pipelineBash is the bash a pipeline step runs in (san_ops_pipeline's rule): on Windows Git for Windows' bash —
// found from git, else a bash.exe on PATH — never System32's or WindowsApps' WSL launcher; elsewhere bash on PATH.
func pipelineBash(t *testing.T) string {
	t.Helper()

	if runtime.GOOS != "windows" {
		bash, err := exec.LookPath("bash")
		if err != nil {
			t.Skipf("no bash on PATH: %v", err)
		}

		return bash
	}

	isWSL := func(p string) bool {
		p = strings.ToLower(filepath.ToSlash(p))

		return strings.Contains(p, "/windows/") || strings.Contains(p, "/windowsapps/")
	}

	isFile := func(p string) bool {
		info, err := os.Stat(p)

		return err == nil && !info.IsDir()
	}

	git, err := exec.LookPath("git")
	if err == nil {
		dir := filepath.Dir(git)
		for range 3 {
			bash := filepath.Join(dir, "bin", "bash.exe")
			if !isWSL(bash) && isFile(bash) {
				return bash
			}

			dir = filepath.Dir(dir)
		}
	}

	for _, dir := range filepath.SplitList(os.Getenv("PATH")) {
		bash := filepath.Join(dir, "bash.exe")
		if dir != "" && !isWSL(bash) && isFile(bash) {
			return bash
		}
	}

	t.Skip("no Git for Windows bash — the pipeline needs one too")

	return ""
}

// runWriter runs pipeline/stable/write_config.sh — the writer the pipeline's swap step runs — into out.
func runWriter(t *testing.T, out string, env ...string) ([]byte, error) {
	t.Helper()

	script, err := filepath.Abs(filepath.Join("..", "..", "..", "pipeline", "stable", "write_config.sh"))
	if err != nil {
		t.Fatalf("the writer's path: %v", err)
	}

	cmd := exec.CommandContext(context.Background(), pipelineBash(t), filepath.ToSlash(script), filepath.ToSlash(out))
	cmd.Env = append(os.Environ(), env...)

	return cmd.CombinedOutput()
}

// What the pipeline writes reads back into Config, every field: the port, the database — its DSN quoted so a password
// holding ' # : " \ % $ comes back exactly — the origins as a list, the URLs, the documents folder, the Pub/Sub project
// and emulator, an empty Redis, and every other setting at its default. And the pipeline's swap step runs this writer.
func TestThePipelinesConfigReadsBackIntoEveryField(t *testing.T) {
	dir := t.TempDir()
	exe := filepath.Join(dir, "app_development.exe")
	out := filepath.Join(dir, stable.ConfigName)
	dsn := `host=localhost port=5433 user=user password=p'w#d: "x\y%s$HOME dbname=warehouse_stable sslmode=disable`
	documents := `D:\pdcgo\warehouse_revamp\build\staging\bin\data\documents`

	output, err := runWriter(t, out, "PORT=8095", "DSN="+dsn, "PROJECT=warehouse-stable", "DOCUMENTS="+documents,
		"EMULATOR=localhost:8085")
	if err != nil {
		t.Fatalf("write_config.sh: %v\n%s", err, output)
	}

	aShellPointingElsewhere(t)

	cfg, err := loadConfig(stable.ConfigProvidersBeside(exe)...)
	if err != nil {
		t.Fatalf("the stable build refused what the pipeline wrote: %v", err)
	}

	want, err := loadConfig()
	if err != nil {
		t.Fatalf("the defaults: %v", err)
	}

	want.Addr = "localhost:8095"
	want.DatabaseURL = dsn
	want.AllowedOrigins = []string{"http://localhost:8095"}
	want.InternalBaseURL = "http://localhost:8095"
	want.PublicURL = "http://localhost:8095"
	want.AppURL = "http://localhost:8095"
	want.DocumentBaseURL = "http://localhost:8095/local-storage"
	want.DocumentStorageDir = documents
	want.PubsubProject = "warehouse-stable"
	want.PubsubEmulatorHost = "localhost:8085"
	want.RedisAddr = ""
	// The traces go to the local Jaeger by default, filed under app_stable (a-trace-runs-from-the-click-to-the-listener).
	want.Tracing.OtlpEndpoint = "http://localhost:4317"
	want.Tracing.ServiceName = "app_stable"

	if !reflect.DeepEqual(*cfg, *want) {
		t.Errorf("the pipeline's config.yaml read back as\n%+v\nwant\n%+v", *cfg, *want)
	}

	raw, err := os.ReadFile(out)
	if err != nil {
		t.Fatalf("reading what it wrote: %v", err)
	}

	var doc map[string]any

	err = yaml.Unmarshal(raw, &doc)
	if err != nil {
		t.Fatalf("parsing what it wrote: %v", err)
	}

	written := make([]string, 0, len(doc))
	for key := range doc {
		written = append(written, key)
	}

	wantKeys := append(slices.Clone(stable.ConfigKeys), "redis_addr", "tracing")
	slices.Sort(written)
	slices.Sort(wantKeys)

	if !slices.Equal(written, wantKeys) {
		t.Errorf("it writes %v, want every stable key, redis_addr and tracing: %v", written, wantKeys)
	}

	pipeline, err := os.ReadFile(filepath.Join("..", "..", "..", "pipeline", "stable.yaml"))
	if err != nil {
		t.Fatalf("reading pipeline/stable.yaml: %v", err)
	}

	if !strings.Contains(string(pipeline), `bash pipeline/stable/write_config.sh "$STABLE_DIR/config.yaml"`) {
		t.Error("pipeline/stable.yaml's swap step no longer writes build/staging/bin/config.yaml with write_config.sh")
	}
}

// A setting holding a line break is refused before anything is written — the config.yaml already there stays — and
// the refusal never prints the value (a DSN carries the database password).
func TestThePipelinesWriterRefusesALineBreak(t *testing.T) {
	out := filepath.Join(t.TempDir(), stable.ConfigName)

	err := os.WriteFile(out, []byte(stableYAML()), 0o600)
	if err != nil {
		t.Fatalf("writing the old config.yaml: %v", err)
	}

	output, err := runWriter(t, out, "PORT=8095", "DSN=host=x password=hidden-pw\ndbname=y", "PROJECT=p",
		"DOCUMENTS=d", "EMULATOR=localhost:8085")
	if err == nil {
		t.Fatalf("a DSN with a line break was written:\n%s", output)
	}

	if !strings.Contains(string(output), "database_url") || strings.Contains(string(output), "hidden-pw") {
		t.Errorf("the refusal must name database_url and never print the value: %s", output)
	}

	raw, err := os.ReadFile(out)
	if err != nil || string(raw) != stableYAML() {
		t.Errorf("the old config.yaml changed (%v): %s", err, raw)
	}
}

// THE DEV DEFAULT IS ON JAKARTA TIME (the-system-runs-on-jakarta-time): the session's calendar is the DSN's
// `TimeZone=Asia/Jakarta`, and nothing adds it to a DSN that lacks it.
func TestTheDefaultDatabaseURLIsOnJakartaTime(t *testing.T) {
	cfg, err := loadConfig()
	if err != nil {
		t.Fatalf("the defaults: %v", err)
	}

	if !strings.Contains(cfg.DatabaseURL, " TimeZone=Asia/Jakarta") {
		t.Fatalf("the default DatabaseURL carries no TimeZone=Asia/Jakarta: %q", cfg.DatabaseURL)
	}
}
