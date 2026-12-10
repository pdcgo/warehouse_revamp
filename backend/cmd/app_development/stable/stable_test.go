package stable

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

// A build shaped like Vite's dist: index.html at the root, hashed bundles in assets/, a public file beside them.
var testBuild = fstest.MapFS{
	"index.html":                {Data: []byte("<!doctype html><title>app</title>")},
	"warehouse.svg":             {Data: []byte("<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>")},
	"assets/index-Ab12Cd34.js":  {Data: []byte("export const app = 1;\n")},
	"assets/index-Ef56Gh78.css": {Data: []byte("body{margin:0}\n")},
}

// serverMux is the dev server's mux in miniature — /healthz, one RPC service, /mcp, a document door — with the
// build mounted the way Mount mounts it.
func serverMux() *http.ServeMux {
	mux := http.NewServeMux()
	mux.HandleFunc("/healthz", Healthz)
	mux.Handle("/warehouse.user.v1.AuthService/", http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = io.WriteString(w, "rpc answered")
	}))
	mux.Handle("/mcp", http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = io.WriteString(w, "mcp answered")
	}))
	mux.Handle("/local-storage/", http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = io.WriteString(w, "document answered")
	}))

	mountScreens(mux, testBuild)

	return mux
}

func serve(t *testing.T, h http.Handler, method, target string) *httptest.ResponseRecorder {
	t.Helper()

	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(method, target, nil))

	return rec
}

func TestScreensServeAnAssetWithItsContentType(t *testing.T) {
	mux := serverMux()

	for _, c := range []struct{ target, contentType, body string }{
		{"/assets/index-Ab12Cd34.js", "text/javascript; charset=utf-8", "export const app = 1;\n"},
		{"/assets/index-Ef56Gh78.css", "text/css; charset=utf-8", "body{margin:0}\n"},
		{"/warehouse.svg", "image/svg+xml", "<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>"},
	} {
		rec := serve(t, mux, http.MethodGet, c.target)
		if rec.Code != http.StatusOK || rec.Body.String() != c.body {
			t.Errorf("%s: %d %q, want 200 with the file", c.target, rec.Code, rec.Body.String())
		}

		got := rec.Header().Get("Content-Type")
		if got != c.contentType {
			t.Errorf("%s: Content-Type %q, want %q", c.target, got, c.contentType)
		}
	}

	rec := serve(t, mux, http.MethodGet, "/assets/index-Ab12Cd34.js")
	if rec.Header().Get("Cache-Control") != "public, max-age=31536000, immutable" {
		t.Errorf("a hashed bundle: Cache-Control %q", rec.Header().Get("Cache-Control"))
	}

	rec = serve(t, mux, http.MethodGet, "/assets/index-Old00000.js")
	if rec.Code != http.StatusNotFound {
		t.Errorf("a bundle the build does not hold: %d %q, want 404 (never index.html)", rec.Code, rec.Body.String())
	}
}

func TestScreensAnswerADeepRouteWithIndexHTML(t *testing.T) {
	mux := serverMux()

	for _, target := range []string{"/", "/orders", "/orders/12", "/inventories/products/7?tab=batches", "/index.html"} {
		rec := serve(t, mux, http.MethodGet, target)
		if rec.Code != http.StatusOK || rec.Body.String() != "<!doctype html><title>app</title>" {
			t.Errorf("%s: %d %q, want 200 with index.html", target, rec.Code, rec.Body.String())

			continue
		}

		if rec.Header().Get("Content-Type") != "text/html; charset=utf-8" || rec.Header().Get("Cache-Control") != "no-cache" {
			t.Errorf("%s: Content-Type %q, Cache-Control %q", target, rec.Header().Get("Content-Type"),
				rec.Header().Get("Cache-Control"))
		}
	}

	rec := serve(t, mux, http.MethodHead, "/orders")
	if rec.Code != http.StatusOK || rec.Body.Len() != 0 {
		t.Errorf("HEAD /orders: %d with %d bytes, want 200 and no body", rec.Code, rec.Body.Len())
	}
}

func TestScreensNeverShadowTheServer(t *testing.T) {
	mux := serverMux()

	for _, c := range []struct{ method, target, body string }{
		{http.MethodPost, "/warehouse.user.v1.AuthService/Login", "rpc answered"},
		{http.MethodGet, "/warehouse.user.v1.AuthService/Login", "rpc answered"},
		{http.MethodPost, "/mcp", "mcp answered"},
		{http.MethodGet, "/local-storage/doc/1", "document answered"},
	} {
		rec := serve(t, mux, c.method, c.target)
		if rec.Body.String() != c.body {
			t.Errorf("%s %s: %q, want the server's own handler (%q)", c.method, c.target, rec.Body.String(), c.body)
		}
	}

	rec := serve(t, mux, http.MethodGet, "/healthz")
	if rec.Code != http.StatusOK || rec.Body.Len() != 0 {
		t.Errorf("/healthz: %d %q, want the dev answer (200, no body)", rec.Code, rec.Body.String())
	}

	// Server paths no handler took: 404, as the mux answered before the screens — never the app.
	for _, c := range []struct{ method, target string }{
		{http.MethodGet, "/warehouse.nothing.v1.GoneService/Read"},
		{http.MethodGet, "/grpc.reflection.v1.ServerReflection/ServerReflectionInfo"},
		{http.MethodGet, "/mcp/extra"},
		{http.MethodGet, "/oauth/authorize-not"},
		{http.MethodGet, "/.well-known/oauth-authorization-server"},
		{http.MethodGet, "/event/order-placed/push"},
		{http.MethodGet, "/healthz/more"},
		{http.MethodGet, "/v1/traces/more"},
		{http.MethodPost, "/orders"},
		{http.MethodPut, "/"},
	} {
		rec = serve(t, mux, c.method, c.target)
		if rec.Code != http.StatusNotFound || rec.Body.String() != "404 page not found\n" {
			t.Errorf("%s %s: %d %q, want the mux's own 404", c.method, c.target, rec.Code, rec.Body.String())
		}
	}
}

func TestHealthzReportsTheStampedCommit(t *testing.T) {
	saved := Commit
	t.Cleanup(func() { Commit = saved })

	Commit = ""

	rec := serve(t, http.HandlerFunc(Healthz), http.MethodGet, "/healthz")
	if rec.Code != http.StatusOK || rec.Body.Len() != 0 || rec.Header().Get("Content-Type") != "" {
		t.Errorf("no commit: %d %q (%q), want the dev answer — 200, no body", rec.Code, rec.Body.String(),
			rec.Header().Get("Content-Type"))
	}

	Commit = "0123456789abcdef0123456789abcdef01234567"

	rec = serve(t, http.HandlerFunc(Healthz), http.MethodGet, "/healthz")
	if rec.Code != http.StatusOK || strings.TrimSpace(rec.Body.String()) != `{"commit":"0123456789abcdef0123456789abcdef01234567"}` {
		t.Errorf("stamped: %d %q, want the commit", rec.Code, rec.Body.String())
	}
}
