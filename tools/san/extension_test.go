package main

import (
	"archive/zip"
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// The extension's npm install runs only when its packages are missing or older than its package files — a build
// with nothing to install starts at `npm run build`.
func TestExtensionNeedsInstall(t *testing.T) {
	write := func(t *testing.T, path string, at time.Time) {
		t.Helper()

		err := os.MkdirAll(filepath.Dir(path), 0o755)
		if err != nil {
			t.Fatal(err)
		}

		err = os.WriteFile(path, []byte("{}"), 0o644)
		if err != nil {
			t.Fatal(err)
		}

		err = os.Chtimes(path, at, at)
		if err != nil {
			t.Fatal(err)
		}
	}

	installed := time.Now().Add(-time.Hour)

	cases := []struct {
		name  string
		setup func(t *testing.T, dir string)
		want  bool
		why   string
	}{
		{
			name: "no node_modules",
			setup: func(t *testing.T, dir string) {
				write(t, filepath.Join(dir, "package.json"), installed)
			},
			want: true,
			why:  "node_modules is missing",
		},
		{
			name: "up to date",
			setup: func(t *testing.T, dir string) {
				write(t, filepath.Join(dir, "package.json"), installed.Add(-time.Minute))
				write(t, filepath.Join(dir, "package-lock.json"), installed.Add(-time.Minute))
				write(t, filepath.Join(dir, "node_modules", ".package-lock.json"), installed)
			},
			want: false,
		},
		{
			name: "package.json edited after the install",
			setup: func(t *testing.T, dir string) {
				write(t, filepath.Join(dir, "package.json"), installed.Add(time.Minute))
				write(t, filepath.Join(dir, "package-lock.json"), installed.Add(-time.Minute))
				write(t, filepath.Join(dir, "node_modules", ".package-lock.json"), installed)
			},
			want: true,
			why:  "package.json changed since the last install",
		},
		{
			name: "a pull brought a new lock file",
			setup: func(t *testing.T, dir string) {
				write(t, filepath.Join(dir, "package.json"), installed.Add(-time.Minute))
				write(t, filepath.Join(dir, "package-lock.json"), installed.Add(time.Minute))
				write(t, filepath.Join(dir, "node_modules", ".package-lock.json"), installed)
			},
			want: true,
			why:  "package-lock.json changed since the last install",
		},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			dir := t.TempDir()
			c.setup(t, dir)

			got, why, err := extensionNeedsInstall(dir)
			if err != nil {
				t.Fatal(err)
			}

			if got != c.want || why != c.why {
				t.Errorf("extensionNeedsInstall = %v, %q; want %v, %q", got, why, c.want, c.why)
			}
		})
	}
}

// The zip holds dist's CONTENTS (manifest.json at the top, forward slashes), and a second pack REPLACES the first —
// one copy, never one per build; a refused pack keeps the last good zip.
func TestZipDirPacksDistContentsAndReplacesTheZip(t *testing.T) {
	dist := t.TempDir()
	put := func(rel, body string) {
		t.Helper()

		path := filepath.Join(dist, filepath.FromSlash(rel))

		err := os.MkdirAll(filepath.Dir(path), 0o755)
		if err != nil {
			t.Fatal(err)
		}

		err = os.WriteFile(path, []byte(body), 0o644)
		if err != nil {
			t.Fatal(err)
		}
	}

	put("manifest.json", `{"manifest_version":3}`)
	put("index.html", "<html></html>")
	put("assets/index-old.js", "old")

	dst := filepath.Join(t.TempDir(), "build", "extension", "dev_extension.zip")

	err := zipDir(dist, dst)
	if err != nil {
		t.Fatal(err)
	}

	// The next build: a new bundle name, the old one gone.
	err = os.Remove(filepath.Join(dist, "assets", "index-old.js"))
	if err != nil {
		t.Fatal(err)
	}

	put("assets/index-new.js", "new")

	err = zipDir(dist, dst)
	if err != nil {
		t.Fatal(err)
	}

	r, err := zip.OpenReader(dst)
	if err != nil {
		t.Fatal(err)
	}
	defer r.Close()

	var names []string
	for _, f := range r.File {
		names = append(names, f.Name)
	}

	want := []string{"assets/index-new.js", "index.html", "manifest.json"}
	if strings.Join(names, ",") != strings.Join(want, ",") {
		t.Errorf("zip entries = %v; want %v", names, want)
	}

	entries, err := os.ReadDir(filepath.Dir(dst))
	if err != nil {
		t.Fatal(err)
	}

	if len(entries) != 1 {
		t.Errorf("build/extension holds %d files; want only the one zip", len(entries))
	}

	// A dist without manifest.json is refused, and the last good zip stays.
	err = zipDir(t.TempDir(), dst)
	if err == nil || !strings.Contains(err.Error(), "no manifest.json") {
		t.Errorf("zipDir(empty dist) = %v; want a no-manifest refusal", err)
	}

	_, err = os.Stat(dst)
	if err != nil {
		t.Errorf("the last good zip is gone after a refused pack: %v", err)
	}
}

// The steps a build runs, as extensionStep receives them.
const (
	stepInstall       = "npm install --no-audit --no-fund"
	stepDevBuild      = "npm run build"
	stepTypecheck     = "node node_modules/typescript/bin/tsc --noEmit"
	stepViteExtension = "node node_modules/vite/bin/vite.js build --config vite.extension.config.ts"
)

// extensionCall is one step a build ran: its folder (from the checkout's root, forward slashes), its command line and
// the env it added (space-joined; "" = none).
type extensionCall struct {
	dir  string
	argv string
	env  string
}

func putExtensionFile(t *testing.T, path string, at time.Time) {
	t.Helper()

	err := os.MkdirAll(filepath.Dir(path), 0o755)
	if err != nil {
		t.Fatal(err)
	}

	err = os.WriteFile(path, []byte(`{"manifest_version":3}`), 0o644)
	if err != nil {
		t.Fatal(err)
	}

	err = os.Chtimes(path, at, at)
	if err != nil {
		t.Fatal(err)
	}
}

// extensionCheckout is a checkout holding both extensions' projects: dev_extension's packages up to date, and
// frontend/node_modules present when withModules — OLDER than frontend's package files, so only a time check (the one
// frontend must never get) would install there.
func extensionCheckout(t *testing.T, withModules bool) string {
	t.Helper()

	root := t.TempDir()
	installed := time.Now().Add(-time.Hour)
	put := func(rel string, at time.Time) {
		putExtensionFile(t, filepath.Join(root, filepath.FromSlash(rel)), at)
	}

	put("typescripts/dev_extension/package.json", installed.Add(-time.Minute))
	put("typescripts/dev_extension/package-lock.json", installed.Add(-time.Minute))
	put("typescripts/dev_extension/node_modules/.package-lock.json", installed)
	put("frontend/package.json", installed.Add(time.Minute))
	put("frontend/package-lock.json", installed.Add(time.Minute))
	put("frontend/vite.extension.config.ts", installed)

	if withModules {
		put("frontend/node_modules/.package-lock.json", installed)
	}

	return root
}

// fakeExtensionSteps swaps extensionStep for a recorder, so no real npm or node runs. `npm run build` writes
// dev_extension's dist/manifest.json and the extension's vite build writes build/extension/san_warehouse_extension/
// manifest.json, as the real builds do, so the pack that follows has a folder to pack. The step whose command line is
// fail returns an error instead.
func fakeExtensionSteps(t *testing.T, root, fail string) *[]extensionCall {
	t.Helper()

	calls := []extensionCall{}
	saved := extensionStep
	t.Cleanup(func() {
		extensionStep = saved
	})

	extensionStep = func(_ context.Context, _ io.Writer, dir string, env []string, argv ...string) error {
		rel, err := filepath.Rel(root, dir)
		if err != nil {
			return err
		}

		line := strings.Join(argv, " ")
		calls = append(calls, extensionCall{dir: filepath.ToSlash(rel), argv: line, env: strings.Join(env, " ")})

		if line == fail {
			return errors.New("exit status 1")
		}

		switch line {
		case stepDevBuild:
			putExtensionFile(t, filepath.Join(dir, "dist", "manifest.json"), time.Now())
		case stepViteExtension:
			putExtensionFile(t, filepath.Join(root, filepath.FromSlash(sanWarehouseExtensionOut), "manifest.json"), time.Now())
		}

		return nil
	}

	return &calls
}

// checkExtensionZips checks which of the two zips a build left in the checkout: each one wanted opens with
// manifest.json at its top; each one not wanted is absent.
func checkExtensionZips(t *testing.T, root string, devWanted, sanWanted bool) {
	t.Helper()

	for _, z := range []struct {
		rel    string
		wanted bool
	}{
		{extensionZip, devWanted},
		{sanWarehouseExtensionZip, sanWanted},
	} {
		path := filepath.Join(root, filepath.FromSlash(z.rel))

		r, err := zip.OpenReader(path)
		if !z.wanted {
			if err == nil {
				_ = r.Close()
				t.Errorf("%s was packed; this build should not touch it", z.rel)
			}

			continue
		}

		if err != nil {
			t.Errorf("%s: %v; want the packed extension", z.rel, err)
			continue
		}

		var names []string
		for _, f := range r.File {
			names = append(names, f.Name)
		}

		_ = r.Close()

		if strings.Join(names, ",") != "manifest.json" {
			t.Errorf("%s holds %v; want manifest.json at its top", z.rel, names)
		}
	}
}

func sameCalls(got, want []extensionCall) bool {
	if len(got) != len(want) {
		return false
	}

	for i := range got {
		if got[i] != want[i] {
			return false
		}
	}

	return true
}

// `san extension build [name]`: no name builds both, dev_extension FIRST; a name builds that one alone — each into its
// own zip under build/extension/.
func TestExtensionBuildPicksByName(t *testing.T) {
	dev := extensionCall{dir: "typescripts/dev_extension", argv: stepDevBuild}
	typecheck := extensionCall{dir: "frontend", argv: stepTypecheck}
	vite := extensionCall{dir: "frontend", argv: stepViteExtension}

	cases := []struct {
		name     string
		args     []string
		want     []extensionCall
		devZip   bool
		sanZip   bool
		headings []string
	}{
		{
			name:     "no name builds both, dev_extension first",
			want:     []extensionCall{dev, typecheck, vite},
			devZip:   true,
			sanZip:   true,
			headings: []string{"── PDC Developer Extension (dev_extension)", "── San Warehouse Extension (san_warehouse_extension)"},
		},
		{
			name:     "dev_extension alone",
			args:     []string{"dev_extension"},
			want:     []extensionCall{dev},
			devZip:   true,
			headings: []string{"── PDC Developer Extension (dev_extension)"},
		},
		{
			name:     "san_warehouse_extension alone",
			args:     []string{"san_warehouse_extension"},
			want:     []extensionCall{typecheck, vite},
			sanZip:   true,
			headings: []string{"── San Warehouse Extension (san_warehouse_extension)"},
		},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			root := extensionCheckout(t, true)
			calls := fakeExtensionSteps(t, root, "")

			var out strings.Builder

			err := buildExtensions(context.Background(), &out, root, c.args, extensionOptions{})
			if err != nil {
				t.Fatal(err)
			}

			if !sameCalls(*calls, c.want) {
				t.Errorf("steps = %v; want %v", *calls, c.want)
			}

			checkExtensionZips(t, root, c.devZip, c.sanZip)

			var headings []string
			for _, line := range strings.Split(out.String(), "\n") {
				if strings.HasPrefix(line, "── ") {
					headings = append(headings, line)
				}
			}

			if strings.Join(headings, "|") != strings.Join(c.headings, "|") {
				t.Errorf("headings = %q; want %q", headings, c.headings)
			}
		})
	}
}

// An unknown name, or more than one, builds nothing and names both extensions.
func TestExtensionBuildRefusesAnUnknownName(t *testing.T) {
	for _, args := range [][]string{
		{"cs_extension"},
		{"dev_extension", "san_warehouse_extension"},
	} {
		t.Run(strings.Join(args, "+"), func(t *testing.T) {
			root := extensionCheckout(t, true)
			calls := fakeExtensionSteps(t, root, "")

			err := buildExtensions(context.Background(), io.Discard, root, args, extensionOptions{})
			if err == nil {
				t.Fatalf("buildExtensions(%q) built; want a refusal", args)
			}

			for _, name := range []string{"dev_extension", "san_warehouse_extension"} {
				if !strings.Contains(err.Error(), name) {
					t.Errorf("the refusal %q does not name %s", err, name)
				}
			}

			if len(*calls) != 0 {
				t.Errorf("a refused name ran %v; want no step", *calls)
			}

			checkExtensionZips(t, root, false, false)
		})
	}
}

// A bare build stops at the first extension that fails — San Warehouse Extension is not built after a failed
// dev_extension — and the frontend's typecheck failing stops the extension's vite build.
func TestExtensionBuildStopsAtTheFirstFailure(t *testing.T) {
	cases := []struct {
		name    string
		args    []string
		fail    string
		want    []extensionCall
		errHead string
	}{
		{
			name:    "dev_extension fails, san_warehouse_extension never starts",
			fail:    stepDevBuild,
			want:    []extensionCall{{dir: "typescripts/dev_extension", argv: stepDevBuild}},
			errHead: "dev_extension: npm run build:",
		},
		{
			name:    "the typecheck fails, vite never runs",
			args:    []string{"san_warehouse_extension"},
			fail:    stepTypecheck,
			want:    []extensionCall{{dir: "frontend", argv: stepTypecheck}},
			errHead: "san_warehouse_extension: typecheck:",
		},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			root := extensionCheckout(t, true)
			calls := fakeExtensionSteps(t, root, c.fail)

			err := buildExtensions(context.Background(), io.Discard, root, c.args, extensionOptions{})
			if err == nil || !strings.HasPrefix(err.Error(), c.errHead) {
				t.Fatalf("buildExtensions = %v; want an error starting %q", err, c.errHead)
			}

			if !sameCalls(*calls, c.want) {
				t.Errorf("steps = %v; want %v", *calls, c.want)
			}

			checkExtensionZips(t, root, false, false)
		})
	}
}

// npm install runs in frontend/ ONLY when its node_modules is missing, or with --install — never because the package
// files are newer than the last install: node_modules there is shared by every check and run.
func TestSanWarehouseExtensionInstallsOnlyWhenNodeModulesIsMissing(t *testing.T) {
	install := extensionCall{dir: "frontend", argv: stepInstall}
	typecheck := extensionCall{dir: "frontend", argv: stepTypecheck}
	vite := extensionCall{dir: "frontend", argv: stepViteExtension}

	cases := []struct {
		name    string
		modules bool
		force   bool
		want    []extensionCall
		said    string
	}{
		{
			name: "node_modules missing installs",
			want: []extensionCall{install, typecheck, vite},
			said: "npm install in frontend: node_modules is missing",
		},
		{
			name:    "node_modules present — older than package.json — installs nothing",
			modules: true,
			want:    []extensionCall{typecheck, vite},
		},
		{
			name:    "--install installs even when node_modules is present",
			modules: true,
			force:   true,
			want:    []extensionCall{install, typecheck, vite},
			said:    "npm install in frontend: --install",
		},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			root := extensionCheckout(t, c.modules)
			calls := fakeExtensionSteps(t, root, "")

			var out strings.Builder

			err := buildExtensions(context.Background(), &out, root, []string{"san_warehouse_extension"}, extensionOptions{forceInstall: c.force})
			if err != nil {
				t.Fatal(err)
			}

			if !sameCalls(*calls, c.want) {
				t.Errorf("steps = %v; want %v", *calls, c.want)
			}

			if c.said != "" && !strings.Contains(out.String(), c.said) {
				t.Errorf("output does not say %q:\n%s", c.said, out.String())
			}

			checkExtensionZips(t, root, false, true)

			want := filepath.Join(root, filepath.FromSlash(sanWarehouseExtensionOut))
			if !strings.Contains(out.String(), "✓ built:  "+want+"\n") {
				t.Errorf("output does not name the folder to load, %s:\n%s", want, out.String())
			}
		})
	}
}

// --api / --web: the default build talks to the dev API (no env); --api names another server and the panel's draft link
// follows it unless --web names the web app; both ride into the extension's vite build only.
func TestSanWarehouseExtensionBuildsForTheServerNamed(t *testing.T) {
	typecheck := extensionCall{dir: "frontend", argv: stepTypecheck}
	vite := func(env string) extensionCall {
		return extensionCall{dir: "frontend", argv: stepViteExtension, env: env}
	}

	cases := []struct {
		name string
		opt  extensionOptions
		want []extensionCall
		said string
	}{
		{
			name: "no --api: the dev API, no env",
			want: []extensionCall{typecheck, vite("")},
			said: "API: http://localhost:8080 (the dev API) · Open the draft: http://localhost:5174 (the dev web app)",
		},
		{
			name: "--api alone: the draft link follows it",
			opt:  extensionOptions{api: "http://localhost:8095/"},
			want: []extensionCall{typecheck, vite("VITE_API_URL=http://localhost:8095 VITE_WEB_URL=http://localhost:8095")},
			said: "API: http://localhost:8095 · Open the draft: http://localhost:8095",
		},
		{
			name: "--api and --web",
			opt:  extensionOptions{api: "https://api.example.test", web: "https://app.example.test"},
			want: []extensionCall{typecheck, vite("VITE_API_URL=https://api.example.test VITE_WEB_URL=https://app.example.test")},
			said: "API: https://api.example.test · Open the draft: https://app.example.test",
		},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			root := extensionCheckout(t, true)
			calls := fakeExtensionSteps(t, root, "")

			var out strings.Builder

			err := buildExtensions(context.Background(), &out, root, []string{"san_warehouse_extension"}, c.opt)
			if err != nil {
				t.Fatal(err)
			}

			if !sameCalls(*calls, c.want) {
				t.Errorf("steps = %v; want %v", *calls, c.want)
			}

			if !strings.Contains(out.String(), c.said) {
				t.Errorf("output does not say %q:\n%s", c.said, out.String())
			}
		})
	}
}

// A bare build with --api gives it to San Warehouse Extension alone; dev_extension's steps carry no env.
func TestExtensionBuildGivesTheServerToSanWarehouseExtensionOnly(t *testing.T) {
	root := extensionCheckout(t, true)
	calls := fakeExtensionSteps(t, root, "")

	err := buildExtensions(context.Background(), io.Discard, root, nil, extensionOptions{api: "http://localhost:8095"})
	if err != nil {
		t.Fatal(err)
	}

	want := []extensionCall{
		{dir: "typescripts/dev_extension", argv: stepDevBuild},
		{dir: "frontend", argv: stepTypecheck},
		{dir: "frontend", argv: stepViteExtension, env: "VITE_API_URL=http://localhost:8095 VITE_WEB_URL=http://localhost:8095"},
	}
	if !sameCalls(*calls, want) {
		t.Errorf("steps = %v; want %v", *calls, want)
	}
}

// --api / --web are refused with dev_extension alone, and when they are not an http(s) address with a host — before
// any step runs.
func TestExtensionBuildRefusesABadServer(t *testing.T) {
	cases := []struct {
		name string
		args []string
		opt  extensionOptions
		says string
	}{
		{name: "--api with dev_extension alone", args: []string{"dev_extension"}, opt: extensionOptions{api: "http://localhost:8095"}, says: "San Warehouse Extension only"},
		{name: "--web with dev_extension alone", args: []string{"dev_extension"}, opt: extensionOptions{web: "http://localhost:8095"}, says: "San Warehouse Extension only"},
		{name: "no scheme", args: []string{"san_warehouse_extension"}, opt: extensionOptions{api: "localhost:8095"}, says: "--api"},
		{name: "not http", args: []string{"san_warehouse_extension"}, opt: extensionOptions{api: "ftp://localhost:8095"}, says: "--api"},
		{name: "a bad --web", args: []string{"san_warehouse_extension"}, opt: extensionOptions{api: "http://localhost:8095", web: "app"}, says: "--web"},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			root := extensionCheckout(t, true)
			calls := fakeExtensionSteps(t, root, "")

			err := buildExtensions(context.Background(), io.Discard, root, c.args, c.opt)
			if err == nil || !strings.Contains(err.Error(), c.says) {
				t.Fatalf("buildExtensions = %v; want a refusal saying %q", err, c.says)
			}

			if len(*calls) != 0 {
				t.Errorf("a refused build ran %v; want no step", *calls)
			}
		})
	}
}
