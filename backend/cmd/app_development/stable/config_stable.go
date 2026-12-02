//go:build stable

package stable

import (
	"fmt"
	"os"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_config"
)

// ConfigProviders are the layers app_development's Config is read from over its defaults. In the stable build: the
// config.yaml beside the running exe and nothing else — found by the exe's own path (os.Executable), so the folder
// a window starts it from does not matter, and never the environment (ConfigProvidersBeside).
func ConfigProviders() ([]san_config.ConfigProvider, error) {
	exe, err := os.Executable()
	if err != nil {
		return nil, fmt.Errorf("the stable build reads the %s beside its exe, and cannot find its exe: %w", ConfigName, err)
	}

	return ConfigProvidersBeside(exe), nil
}
