//go:build !stable

package stable

import (
	"net/http"
	"testing"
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
