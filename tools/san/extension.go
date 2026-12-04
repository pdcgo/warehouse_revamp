package main

import (
	"archive/zip"
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	"github.com/urfave/cli/v3"
)

// `san extension build` builds the repo's Chrome extensions, each into its folder and its ONE zip under
// build/extension/ (docs/tools/san.md#extension-build):
//
//	go run ./tools/san extension build                           # both, dev_extension first
//	go run ./tools/san extension build dev_extension             # the PDC Developer Extension only
//	go run ./tools/san extension build san_warehouse_extension   # San Warehouse Extension only
//	go run ./tools/san extension build san_warehouse_extension --api http://localhost:8095   # against another server
//
// dev_extension is the PDC Developer Extension (typescripts/dev_extension — its README; decision
// the-developer-extension-pushes-test-drafts in docs/technical/development/workflow_decision.md): npm install when the
// project's packages are missing or older than its package files, then `npm run build` (typecheck + vite).
//
// san_warehouse_extension is San Warehouse Extension, the frontend's SECOND build (decision
// the-san-warehouse-extension-is-a-second-build-of-the-frontend in
// docs/technical/frontend/san_warehouse_extension_decision.md): the frontend's own typecheck, then vite with
// vite.extension.config.ts — npm install in frontend/ only when its node_modules is missing (frontendNeedsInstall).
// It talks to the dev API (http://localhost:8080) unless --api names another server (owner: "B and we can build with
// C option" — the default stays the dev API, --api picks another); --web is the web app the panel's "Open the draft"
// opens, the --api server by default (a server that serves both, as the staging exe does).
//
// A MACHINE command (docs/tools/san.md, "Two shapes"): it never asks which database.

// extensionDir is the PDC Developer Extension's project, from the repo root.
const extensionDir = "typescripts/dev_extension"

// frontendDir is the web app's project — San Warehouse Extension is its second build, run in the same folder.
const frontendDir = "frontend"

// sanWarehouseExtensionOut is the folder vite.extension.config.ts writes (its build.outDir), from the repo root — the
// folder Chrome loads unpacked. build/ is gitignored.
const sanWarehouseExtensionOut = "build/extension/san_warehouse_extension"

// sanWarehouseExtensionZip is its packed copy beside that folder: ONE copy, replaced on every build, as dev_extension's.
const sanWarehouseExtensionZip = "build/extension/san_warehouse_extension.zip"

// extensionStep runs one command of a build — runStep, plus env on top of this process's environment; the tests swap
// it so no real npm or node runs.
var extensionStep = func(ctx context.Context, out io.Writer, dir string, env []string, argv ...string) error {
	if len(env) == 0 {
		return runStep(ctx, out, dir, argv...)
	}

	fmt.Fprintf(out, "→ %s %s\n", strings.Join(env, " "), strings.Join(argv, " "))

	cmd := exec.CommandContext(ctx, argv[0], argv[1:]...)
	cmd.Dir = dir
	cmd.Env = append(os.Environ(), env...)
	cmd.Stdout = out
	cmd.Stderr = out

	return cmd.Run()
}

// extensionOptions are the command's flags as the builds read them.
type extensionOptions struct {
	forceInstall bool
	// api and web are San Warehouse Extension's servers: "" = its built-in defaults (the dev API
	// http://localhost:8080, the dev web app http://localhost:5174).
	api string
	web string
}

// extensionBuild is one extension the command knows: its name on the command line, its title, its builder.
type extensionBuild struct {
	name  string
	title string
	build func(ctx context.Context, out io.Writer, root string, opt extensionOptions) error
}

// extensionBuilds lists the extensions in the order a bare `san extension build` builds them.
func extensionBuilds() []extensionBuild {
	return []extensionBuild{
		{name: "dev_extension", title: "PDC Developer Extension", build: buildDevExtension},
		{name: "san_warehouse_extension", title: "San Warehouse Extension", build: buildSanWarehouseExtension},
	}
}

func extensionCommand() *cli.Command {
	return &cli.Command{
		Name:  "extension",
		Usage: "the repo's Chrome extensions — the PDC Developer Extension (typescripts/dev_extension) and San Warehouse Extension (frontend/)",
		Commands: []*cli.Command{
			extensionBuildCommand(),
		},
	}
}

func extensionBuildCommand() *cli.Command {
	return &cli.Command{
		Name:      "build",
		Usage:     "build an extension into its folder and pack it as build/extension/<name>.zip — no name builds both",
		ArgsUsage: "[dev_extension|san_warehouse_extension]",
		Description: "dev_extension: npm install in typescripts/dev_extension when node_modules is missing or older than\n" +
			"package.json / package-lock.json, then npm run build (typecheck + vite build) into its dist folder.\n" +
			"san_warehouse_extension: npm install in frontend/ ONLY when its node_modules is missing (it is shared by\n" +
			"every check and run), then the frontend's typecheck and vite build --config vite.extension.config.ts into\n" +
			"build/extension/san_warehouse_extension.\n" +
			"No name builds both, dev_extension first, and stops at the first that fails. Prints each folder:\n" +
			"chrome://extensions → Developer mode → Load unpacked (the first time), or the extension's reload button.",
		Flags: []cli.Flag{
			&cli.BoolFlag{
				Name:  "install",
				Usage: "run npm install even when the packages look up to date (in frontend/ too)",
			},
			&cli.StringFlag{
				Name:  "api",
				Usage: "San Warehouse Extension only: the API it talks to (default the dev API http://localhost:8080), e.g. http://localhost:8095 for staging",
			},
			&cli.StringFlag{
				Name:  "web",
				Usage: "San Warehouse Extension only: the web app its \"Open the draft\" link opens (default the --api server, or the dev web app http://localhost:5174)",
			},
		},
		Action: func(ctx context.Context, cmd *cli.Command) error {
			root, err := repoRootOnce()
			if err != nil {
				return err
			}

			opt := extensionOptions{forceInstall: cmd.Bool("install"), api: cmd.String("api"), web: cmd.String("web")}

			return buildExtensions(ctx, os.Stdout, root, cmd.Args().Slice(), opt)
		},
	}
}

// pickExtensions turns the command's arguments into the builds to run: none → every extension, in extensionBuilds'
// order; one name → that one; an unknown name (or more than one) → an error listing the names.
func pickExtensions(args []string) ([]extensionBuild, error) {
	all := extensionBuilds()
	if len(args) == 0 {
		return all, nil
	}

	names := make([]string, 0, len(all))
	for _, b := range all {
		names = append(names, b.name)
	}

	if len(args) > 1 {
		return nil, fmt.Errorf("extension build takes one name at most — %s; no name builds both", strings.Join(names, " or "))
	}

	for _, b := range all {
		if b.name == args[0] {
			return []extensionBuild{b}, nil
		}
	}

	return nil, fmt.Errorf("unknown extension %q — the names are %s; no name builds both", args[0], strings.Join(names, " and "))
}

// buildExtensions builds each picked extension in turn and stops at the first that fails — the error names it.
func buildExtensions(ctx context.Context, out io.Writer, root string, args []string, opt extensionOptions) error {
	picked, err := pickExtensions(args)
	if err != nil {
		return err
	}

	opt, err = checkExtensionServers(picked, opt)
	if err != nil {
		return err
	}

	for i, b := range picked {
		if i > 0 {
			fmt.Fprintln(out)
		}

		fmt.Fprintf(out, "── %s (%s)\n", b.title, b.name)

		err = b.build(ctx, out, root, opt)
		if err != nil {
			return fmt.Errorf("%s: %w", b.name, err)
		}
	}

	return nil
}

// buildDevExtension builds the PDC Developer Extension into typescripts/dev_extension/dist and packs it as
// build/extension/dev_extension.zip.
func buildDevExtension(ctx context.Context, out io.Writer, root string, opt extensionOptions) error {
	dir := filepath.Join(root, filepath.FromSlash(extensionDir))

	_, err := os.Stat(filepath.Join(dir, "package.json"))
	if err != nil {
		return fmt.Errorf("%s has no package.json — is this checkout complete? (%w)", extensionDir, err)
	}

	install, why, err := extensionNeedsInstall(dir)
	if err != nil {
		return err
	}

	if opt.forceInstall {
		install, why = true, "--install"
	}

	if install {
		fmt.Fprintf(out, "npm install: %s\n", why)

		err = extensionStep(ctx, out, dir, nil, "npm", "install", "--no-audit", "--no-fund")
		if err != nil {
			return fmt.Errorf("npm install: %w — is Node installed?", err)
		}
	}

	err = extensionStep(ctx, out, dir, nil, "npm", "run", "build")
	if err != nil {
		return fmt.Errorf("npm run build: %w — the typecheck or the bundle failed, its output is above", err)
	}

	dist := filepath.Join(dir, "dist")
	zipPath := filepath.Join(root, filepath.FromSlash(extensionZip))

	err = zipDir(dist, zipPath)
	if err != nil {
		return fmt.Errorf("packing %s: %w", extensionZip, err)
	}

	printExtensionBuilt(out, dist, zipPath, "dist")

	return nil
}

// buildSanWarehouseExtension builds San Warehouse Extension — the frontend's second build — into
// build/extension/san_warehouse_extension and packs it beside that folder.
func buildSanWarehouseExtension(ctx context.Context, out io.Writer, root string, opt extensionOptions) error {
	dir := filepath.Join(root, filepath.FromSlash(frontendDir))

	for _, name := range []string{"package.json", "vite.extension.config.ts"} {
		_, err := os.Stat(filepath.Join(dir, name))
		if err != nil {
			return fmt.Errorf("%s has no %s — is this checkout complete? (%w)", frontendDir, name, err)
		}
	}

	install, why, err := frontendNeedsInstall(dir)
	if err != nil {
		return err
	}

	if opt.forceInstall {
		install, why = true, "--install"
	}

	if install {
		fmt.Fprintf(out, "npm install in %s: %s\n", frontendDir, why)

		err = extensionStep(ctx, out, dir, nil, "npm", "install", "--no-audit", "--no-fund")
		if err != nil {
			return fmt.Errorf("npm install: %w — is Node installed?", err)
		}
	}

	// The extension's typecheck is the frontend's own (`npm run typecheck`): its code is under src/, which tsconfig
	// covers whole. A failure stops the build before vite runs.
	err = extensionStep(ctx, out, dir, nil, "node", "node_modules/typescript/bin/tsc", "--noEmit")
	if err != nil {
		return fmt.Errorf("typecheck: %w — a TypeScript error in frontend/src, its output is above", err)
	}

	// Through node, never npx: a terminal tool refuses `npx vite build -c …` as a watch-like process.
	// The servers ride in as the build's env: VITE_API_URL (src/api/apiBase.ts) and VITE_WEB_URL (src/extension/platform.ts);
	// vite.extension.config.ts also adds a non-local API's origin to the manifest's host_permissions.
	fmt.Fprintf(out, "API: %s · Open the draft: %s\n", orDefault(opt.api, "http://localhost:8080 (the dev API)"), orDefault(opt.web, "http://localhost:5174 (the dev web app)"))

	err = extensionStep(ctx, out, dir, extensionServerEnv(opt), "node", "node_modules/vite/bin/vite.js", "build", "--config", "vite.extension.config.ts")
	if err != nil {
		return fmt.Errorf("vite build: %w — the bundle failed, its output is above", err)
	}

	folder := filepath.Join(root, filepath.FromSlash(sanWarehouseExtensionOut))
	zipPath := filepath.Join(root, filepath.FromSlash(sanWarehouseExtensionZip))

	err = zipDir(folder, zipPath)
	if err != nil {
		return fmt.Errorf("packing %s: %w", sanWarehouseExtensionZip, err)
	}

	printExtensionBuilt(out, folder, zipPath, "san_warehouse_extension")

	return nil
}

// printExtensionBuilt prints where a build landed and how Chrome loads it; folderName is the folder's own name.
func printExtensionBuilt(out io.Writer, folder, zipPath, folderName string) {
	fmt.Fprintf(out, "\n✓ built:  %s\n", folder)
	fmt.Fprintf(out, "✓ packed: %s\n", zipPath)
	fmt.Fprintf(out, "  first time: chrome://extensions → Developer mode → Load unpacked → the %s folder\n", folderName)
	fmt.Fprintln(out, "  after that: press the extension's reload button on chrome://extensions")
	fmt.Fprintln(out, "  another PC: unzip the zip into a folder and Load unpacked that folder (Chrome loads a folder, not a zip)")
}

// extensionZip is the packed extension, from the repo root (owner: "root project/build/extension/dev_extension.zip").
// ONE copy, replaced on every build — never one per build. build/ is gitignored.
const extensionZip = "build/extension/dev_extension.zip"

// zipDir packs src's CONTENTS into dst — manifest.json at the zip's top, so the unzipped folder loads as it is (and the
// Chrome Web Store takes the same file). Written beside dst and renamed over it, so a failed pack never leaves half a
// zip where the last good one was.
func zipDir(src, dst string) error {
	_, err := os.Stat(filepath.Join(src, "manifest.json"))
	if err != nil {
		return fmt.Errorf("%s has no manifest.json — did the build write dist? (%w)", src, err)
	}

	err = os.MkdirAll(filepath.Dir(dst), 0o755)
	if err != nil {
		return err
	}

	tmp := dst + ".tmp"

	f, err := os.Create(tmp)
	if err != nil {
		return err
	}

	err = writeZip(f, src)

	closeErr := f.Close()
	if err == nil {
		err = closeErr
	}

	if err != nil {
		_ = os.Remove(tmp)
		return err
	}

	return os.Rename(tmp, dst)
}

func writeZip(w io.Writer, src string) error {
	zw := zip.NewWriter(w)

	err := filepath.WalkDir(src, func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}

		rel, err := filepath.Rel(src, path)
		if err != nil {
			return err
		}

		info, err := d.Info()
		if err != nil {
			return err
		}

		header, err := zip.FileInfoHeader(info)
		if err != nil {
			return err
		}

		// Zip paths use forward slashes on every OS.
		header.Name = filepath.ToSlash(rel)
		header.Method = zip.Deflate

		entry, err := zw.CreateHeader(header)
		if err != nil {
			return err
		}

		in, err := os.Open(path)
		if err != nil {
			return err
		}

		_, err = io.Copy(entry, in)
		_ = in.Close()

		return err
	})
	if err != nil {
		return err
	}

	return zw.Close()
}

// extensionNeedsInstall says whether npm install has to run first, and why: node_modules is missing, or package.json
// or package-lock.json changed after the last install. npm writes node_modules/.package-lock.json on every install, so
// its time is the last install's.
func extensionNeedsInstall(dir string) (bool, string, error) {
	marker, err := os.Stat(filepath.Join(dir, "node_modules", ".package-lock.json"))
	if errors.Is(err, fs.ErrNotExist) {
		return true, "node_modules is missing", nil
	}

	if err != nil {
		return false, "", err
	}

	for _, name := range []string{"package.json", "package-lock.json"} {
		info, err := os.Stat(filepath.Join(dir, name))
		if errors.Is(err, fs.ErrNotExist) {
			continue
		}

		if err != nil {
			return false, "", err
		}

		if info.ModTime().After(marker.ModTime()) {
			return true, name + " changed since the last install", nil
		}
	}

	return false, "", nil
}

// frontendNeedsInstall says whether npm install has to run in frontend/ before San Warehouse Extension's build: ONLY
// when node_modules is missing. Never on package files newer than the last install (extensionNeedsInstall's check):
// frontend/node_modules is shared by every builder's checks, the dev server and the tester's runs, and an install
// rewriting it under them breaks their runs — `san dev setup` or `--install` brings a stale tree up to date.
func frontendNeedsInstall(dir string) (bool, string, error) {
	_, err := os.Stat(filepath.Join(dir, "node_modules"))
	if errors.Is(err, fs.ErrNotExist) {
		return true, "node_modules is missing", nil
	}

	if err != nil {
		return false, "", err
	}

	return false, "", nil
}

// checkExtensionServers checks --api and --web and fills --web's default. They are San Warehouse Extension's: given
// with dev_extension alone they are refused (it sets its API in its own popup). Each must be an http(s) address with
// a host; --web defaults to --api, a server that serves the web app too (the staging exe does).
func checkExtensionServers(picked []extensionBuild, opt extensionOptions) (extensionOptions, error) {
	if opt.api == "" && opt.web == "" {
		return opt, nil
	}

	san := false
	for _, b := range picked {
		if b.name == "san_warehouse_extension" {
			san = true
		}
	}

	if !san {
		return opt, errors.New("--api and --web build San Warehouse Extension only — dev_extension sets its API in its own popup")
	}

	for _, f := range []struct{ flag, value string }{{"--api", opt.api}, {"--web", opt.web}} {
		if f.value == "" {
			continue
		}

		u, err := url.Parse(f.value)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
			return opt, fmt.Errorf("%s %q: want an http(s) address with a host, e.g. http://localhost:8095", f.flag, f.value)
		}
	}

	opt.api = strings.TrimRight(opt.api, "/")
	opt.web = strings.TrimRight(opt.web, "/")

	if opt.web == "" {
		opt.web = opt.api
	}

	return opt, nil
}

// extensionServerEnv is the extension build's env for opt's servers: none for the built-in defaults.
func extensionServerEnv(opt extensionOptions) []string {
	var env []string
	if opt.api != "" {
		env = append(env, "VITE_API_URL="+opt.api)
	}

	if opt.web != "" {
		env = append(env, "VITE_WEB_URL="+opt.web)
	}

	return env
}

func orDefault(value, fallback string) string {
	if value == "" {
		return fallback
	}

	return value
}
