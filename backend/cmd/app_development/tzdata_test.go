package main

import (
	"go/build"
	"slices"
	"testing"
)

// THE BINARY CARRIES ITS OWN ZONE DATABASE (the-system-runs-on-jakarta-time, #562's ⚠ my spec). GORM's postgres
// driver loads the DSN's `TimeZone=Asia/Jakarta` with time.LoadLocation on every connection, and a `-trimpath` build
// (the stable exe: `go build -tags stable -trimpath`) finds no zone file on a Windows host — only the embedded
// `time/tzdata` answers it (probed in #562: `unknown time zone Asia/Jakarta`). A test binary still reads GOROOT's
// zoneinfo.zip, so no test that connects notices the import gone: this one reads the package's own NON-test imports,
// on windows and linux, with and without the `stable` tag.
func TestTheBinaryCarriesTheZoneDatabase(t *testing.T) {
	for _, goos := range []string{"windows", "linux"} {
		for _, tags := range [][]string{nil, {"stable"}} {
			ctx := build.Default
			ctx.GOOS = goos
			ctx.BuildTags = tags

			pkg, err := ctx.ImportDir(".", 0)
			if err != nil {
				t.Fatalf("GOOS=%s tags=%v: reading the package: %v", goos, tags, err)
			}

			if !slices.Contains(pkg.Imports, "time/tzdata") {
				t.Errorf("GOOS=%s tags=%v: no non-test file imports time/tzdata — a -trimpath build cannot load Asia/Jakarta", goos, tags)
			}
		}
	}
}
