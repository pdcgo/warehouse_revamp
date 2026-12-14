//go:build !stable

package stable

import "github.com/pdcgo/warehouse_revamp/backend/pkgs/san_config"

// ConfigProviders are the layers app_development's Config is read from over its defaults. In every build without the
// stable tag they are the dev build's, unchanged: ./config.yaml when there is one, then the environment.
func ConfigProviders() ([]san_config.ConfigProvider, error) {
	return DevConfigProviders(), nil
}
