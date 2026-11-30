//go:build stable

package stable

import (
	"embed"
	"io/fs"
)

// web is frontend/dist, copied here by pipeline/stable.yaml inside the EXPORTED commit — never in the live tree,
// where web/ is gitignored and absent. `all:` keeps files whose names start with a dot or an underscore, which Vite
// may emit. Building with -tags stable and no web/ folder fails here, at compile time — a stable exe without
// screens is never made.
//
//go:embed all:web
var web embed.FS

// builtScreens is the embedded build, rooted at its index.html.
func builtScreens() fs.FS {
	sub, err := fs.Sub(web, "web")
	if err != nil {
		panic(err) // a constant, valid name: fs.Sub cannot fail on it
	}

	return sub
}
