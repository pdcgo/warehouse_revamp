//go:build !stable

package stable

import (
	"net/http"
	"testing"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_config"
)

// Without the stable tag the dev server serves no screens: Mount leaves the mux as it was, so a path nothing else
// handles answers the mux's own 404, exactly as before the stable build existed.
func TestNoTagMountsNoScreens(t *testing.T) {
	if builtScreens() != nil {
		t.Fatal("a build without the stable tag carries screens")
	}

	mux := http.NewServeMux()
	mux.HandleFunc("/healthz", Healthz)

	Mount(mux)

	for _, target := range []string{"/", "/orders", "/index.html", "/assets/index.js"} {
		rec := serve(t, mux, http.MethodGet, target)
		if rec.Code != http.StatusNotFound || rec.Body.String() != "404 page not found\n" {
			t.Errorf("GET %s: %d %q, want the mux's own 404", target, rec.Code, rec.Body.String())
		}
	}

	rec := serve(t, mux, http.MethodGet, "/healthz")
	if rec.Code != http.StatusOK || rec.Body.Len() != 0 {
		t.Errorf("/healthz: %d %q, want 200 and no body", rec.Code, rec.Body.String())
	}
}

// Without the stable tag Config is read as it always was: ./config.yaml when there is one, then the environment.
func TestNoTagReadsTheDevLayers(t *testing.T) {
	providers, err := ConfigProviders()
	if err != nil {
		t.Fatalf("ConfigProviders: %v", err)
	}

	if len(providers) != 2 {
		t.Fatalf("%d providers, want ./config.yaml and the environment", len(providers))
	}

	file, ok := providers[0].(*san_config.YamlSecretProvider)
	if !ok || file.Path != "config.yaml" || !file.Optional || len(file.Required) != 0 {
		t.Errorf("first layer %#v, want an optional ./config.yaml", providers[0])
	}

	env, ok := providers[1].(*san_config.EnvSecretProvider)
	if !ok || env.Prefix != "" {
		t.Errorf("second layer %#v, want the environment, unprefixed", providers[1])
	}
}
