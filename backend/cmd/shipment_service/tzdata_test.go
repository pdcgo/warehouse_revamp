package main

import (
	"go/build"
	"slices"
	"testing"
)

// THE BINARY CARRIES ITS OWN ZONE DATABASE (the-system-runs-on-jakarta-time, #562's ⚠ my spec). GORM's postgres
// driver loads the DSN's `TimeZone=Asia/Jakarta` with time.LoadLocation on every connection, and a `-trimpath` build
// finds no zone file on a host without one (this Windows PC is one), so only the embedded `time/tzdata` answers it
// (probed in #562: `unknown time zone Asia/Jakarta`). A test binary still reads GOROOT's zoneinfo.zip, so no test that
// connects notices the import gone: this one reads the package's own NON-test imports, for windows (this PC) and for
// linux (Cloud Build compiles the deployed revision, `san deploy`).
func TestTheBinaryCarriesTheZoneDatabase(t *testing.T) {
	for _, goos := range []string{"windows", "linux"} {
		ctx := build.Default
		ctx.GOOS = goos

		pkg, err := ctx.ImportDir(".", 0)
		if err != nil {
			t.Fatalf("GOOS=%s: reading the package: %v", goos, err)
		}

		if !slices.Contains(pkg.Imports, "time/tzdata") {
			t.Errorf("GOOS=%s: no non-test file imports time/tzdata — a -trimpath build cannot load Asia/Jakarta", goos)
		}
	}
}
