// Package stable is what the STABLE build of app_development adds to the dev server
// (a-stable-build-is-app-development-exe-in-bin, in docs/technical/development/workflow_decision.md): the frontend's
// production build served from the same port as the API, the commit the exe was built from on /healthz, and its
// settings read from the config.yaml beside the exe alone — never the environment (config.go).
//
// The screens are embedded only with `-tags stable` (embed_stable.go: `//go:embed all:web`, filled by
// pipeline/stable.yaml with frontend/dist in an exported commit). Without the tag (embed_dev.go) Mount mounts
// nothing, so the dev build — `go run ./backend/cmd/app_development`, `go build ./...` — serves exactly what it
// served before and needs no web/ folder. The handler itself (Screens) takes any fs.FS, so it is tested in the
// normal build.
package stable

import (
	"fmt"
	"io"
	"io/fs"
	"mime"
	"net/http"
	"path"
	"strings"
	"time"
)

// Commit is the commit a stable build was made from, stamped by the pipeline:
//
//	go build -tags stable -ldflags "-X github.com/pdcgo/warehouse_revamp/backend/cmd/app_development/stable.Commit=<sha>"
//
// Empty in every other build.
var Commit string

// Healthz answers /healthz. Without a stamped Commit it is the dev server's answer, unchanged: 200 and no body (the
// e2e setup, Playwright's web server and `san audit frontend` read only the status). With one it is 200 and
// {"commit":"<sha>"}, so the pipeline's health check knows the new exe is the one answering.
func Healthz(w http.ResponseWriter, _ *http.Request) {
	if Commit == "" {
		w.WriteHeader(http.StatusOK)

		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_, _ = fmt.Fprintf(w, "{\"commit\":%q}\n", Commit)
}

// Mount puts the embedded screens behind every path the mux has no handler of its own for — in the stable build
// only. Every handler already on the mux (the RPCs, /mcp, the OAuth doors, documents, event pushes, /healthz) is
// more specific than "/", so it keeps answering exactly as it does in the dev build.
func Mount(mux *http.ServeMux) {
	mountScreens(mux, builtScreens())
}

// mountScreens is Mount with the build handed in, so a test mounts a build of its own the same way; nil (the dev
// build) mounts nothing.
func mountScreens(mux *http.ServeMux, built fs.FS) {
	if built == nil {
		return
	}

	mux.Handle("/", Screens(built))
}

// serverRoots are the server's own paths (beside the RPCs, which IsServerPath tells by their shape): each root and
// everything below it. A request there that no handler took is answered 404, as before the screens — never the
// app's index.html. They mirror mcp_service.Path, the agent OAuth's /oauth/ and /.well-known/ (isAgentPath),
// docstore.LocalMountPath, the event pushes' /event/<sub>/push, /healthz and the browser's spans' /v1/traces
// (san_tracing.ReceivePath).
var serverRoots = []string{"/mcp", "/oauth", "/.well-known", "/local-storage", "/event", "/healthz", "/v1/traces"}

// IsServerPath reports whether p belongs to the server rather than to the screens: a Connect or gRPC procedure
// (`/<package>.<Service>/<Method>` — a first segment holding a dot, with more after it) or a path under one of
// serverRoots.
func IsServerPath(p string) bool {
	for _, root := range serverRoots {
		if p == root || strings.HasPrefix(p, root+"/") {
			return true
		}
	}

	first, rest, more := strings.Cut(strings.TrimPrefix(p, "/"), "/")

	return more && rest != "" && strings.Contains(first, ".")
}

// Screens serves the frontend's built files from fsys (Vite's dist: index.html at its root, the bundles in assets/):
//
//   - a GET or HEAD for a file answers that file with its content type;
//   - a GET or HEAD for any other path that is not the server's (IsServerPath) answers index.html, so the app's own
//     routes (/orders, /orders/12) load the app;
//   - a file missing under /assets/ answers 404, not index.html — a page left open across a rebuild asks for its
//     old bundle, and HTML handed over as a script breaks it with a misleading error;
//   - anything else (a server path no handler took, another method) answers 404, as the mux did before.
//
// index.html is sent `no-cache`, so a swapped exe's screens load on the next visit; the hashed bundles under
// assets/ never change under their name, so they are cached for a year.
func Screens(fsys fs.FS) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.NotFound(w, r)

			return
		}

		if IsServerPath(r.URL.Path) {
			http.NotFound(w, r)

			return
		}

		name := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")

		if name != "" && serveFile(w, r, fsys, name) {
			return
		}

		if name == "assets" || strings.HasPrefix(name, "assets/") {
			http.NotFound(w, r)

			return
		}

		if !serveFile(w, r, fsys, "index.html") {
			http.Error(w, "this build carries no index.html", http.StatusNotFound)
		}
	})
}

// contentTypes are set by extension before the system's table: on Windows mime.TypeByExtension reads the
// registry, which some machines map `.js` to text/plain in — and a browser refuses a module script served so.
var contentTypes = map[string]string{
	".html":        "text/html; charset=utf-8",
	".js":          "text/javascript; charset=utf-8",
	".mjs":         "text/javascript; charset=utf-8",
	".css":         "text/css; charset=utf-8",
	".json":        "application/json",
	".map":         "application/json",
	".svg":         "image/svg+xml",
	".png":         "image/png",
	".ico":         "image/x-icon",
	".woff2":       "font/woff2",
	".woff":        "font/woff",
	".txt":         "text/plain; charset=utf-8",
	".webmanifest": "application/manifest+json",
	".wasm":        "application/wasm",
}

// serveFile answers the file name in fsys; false when there is no such file (or it is a folder).
func serveFile(w http.ResponseWriter, r *http.Request, fsys fs.FS, name string) bool {
	if !fs.ValidPath(name) {
		return false
	}

	f, err := fsys.Open(name)
	if err != nil {
		return false
	}

	defer f.Close()

	info, err := f.Stat()
	if err != nil || info.IsDir() {
		return false
	}

	content, ok := f.(io.ReadSeeker)
	if !ok {
		data, rerr := io.ReadAll(f)
		if rerr != nil {
			return false
		}

		content = strings.NewReader(string(data))
	}

	ext := path.Ext(name)

	contentType := contentTypes[ext]
	if contentType == "" {
		contentType = mime.TypeByExtension(ext)
	}

	if contentType != "" {
		w.Header().Set("Content-Type", contentType)
	}

	switch {
	case name == "index.html":
		w.Header().Set("Cache-Control", "no-cache")
	case strings.HasPrefix(name, "assets/"):
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	}

	// An embedded file has no modification time; ServeContent then sends no Last-Modified.
	http.ServeContent(w, r, name, time.Time{}, content)

	return true
}
