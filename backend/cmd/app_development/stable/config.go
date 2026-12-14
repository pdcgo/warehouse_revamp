package stable

import (
	"fmt"
	"path/filepath"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_config"
)

// The stable build is configured by a YAML file, not by environment variables (a-stable-build-is-app-development-exe-in-bin,
// 🔄 2026-11-30, in docs/technical/development/workflow_decision.md). app_development's Config is read over its defaults
// from ConfigProviders, which the build tag picks (config_dev.go / config_stable.go):
//
//	dev build     defaults → ./config.yaml (when there is one) → the environment, which wins
//	stable build  defaults → the config.yaml BESIDE THE EXE, which must exist and set every ConfigKeys — nothing else
//
// So no window can redirect the stable exe (a shell's ADDR or DATABASE_URL is never read), and its launcher sets no
// variable to leak into the window it runs in.

// ConfigName is the settings file: the dev build reads it from the working folder when there is one, the stable
// build from its exe's own folder, where pipeline/stable.yaml writes it.
const ConfigName = "config.yaml"

// ConfigKeys are the settings the stable build's config.yaml must set itself. Each names a place — its port, its
// database, the origins and URLs it answers and calls, its documents, its Pub/Sub — and the default of every one is
// the DEV server's (:8080, the dev database, warehouse-dev, …): left to it, a stable exe would serve or write into
// development. A file leaving one out is a startup error, like a missing file. They are yaml tags of
// app_development's Config (pinned by its config_test.go), and pipeline/stable/write_config.sh writes every one.
var ConfigKeys = []string{
	"addr",
	"database_url",
	"allowed_origins",
	"internal_base_url",
	"public_url",
	"app_url",
	"document_base_url",
	"document_storage_dir",
	"pubsub_project",
	"pubsub_emulator_host",
}

// DevConfigProviders are the dev build's layers over Config's defaults: ./config.yaml when there is one, then the
// environment, which overrides only the variables it sets.
func DevConfigProviders() []san_config.ConfigProvider {
	return []san_config.ConfigProvider{
		san_config.NewOptionalYamlSecretProvider(ConfigName),
		san_config.NewEnvSecretProvider(""),
	}
}

// ConfigProvidersBeside is the stable build's one layer over Config's defaults: the config.yaml in the folder of
// exe — found by the exe's path, never the working folder. It must exist and set every ConfigKeys; the environment
// is not read at all.
func ConfigProvidersBeside(exe string) []san_config.ConfigProvider {
	file := &san_config.YamlSecretProvider{
		Path:     filepath.Join(filepath.Dir(exe), ConfigName),
		Required: ConfigKeys,
	}

	return []san_config.ConfigProvider{stableFile{file: file}}
}

// stableFile is the stable build's config.yaml, saying on a failure where the stable build's settings come from —
// the error lands in build/staging/bin/app.log, read by whoever finds the exe stopped.
type stableFile struct {
	file *san_config.YamlSecretProvider
}

// Unmarshal implements san_config.ConfigProvider.
func (s stableFile) Unmarshal(dst any) error {
	err := s.file.Unmarshal(dst)
	if err != nil {
		return fmt.Errorf("the stable build reads its settings only from the %s beside its exe, which "+
			"pipeline/stable.yaml writes: %w", ConfigName, err)
	}

	return nil
}
