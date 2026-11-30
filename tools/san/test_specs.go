package main

import (
	"fmt"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
)

// The e2e LAYOUT every `san test` part reads (backlog #161, the-e2e-specs-sit-in-the-acceptances-folders in
// docs/development_lifecycle_decision.md): the specs sit in frontend/e2e/<big feature>/ folders (or, until the tester
// moves them — #162 — flat at e2e/'s root), the helper modules in e2e/shared/ (or at the root), the fixtures in
// e2e/fixtures/, and the run lists (smoke.txt, affected.txt, coupled.txt) at e2e/'s root, naming `<folder>/<file>`.
//
// A spec's KEY — in every batch, run list, report and record — is its path under e2e/ with "/":
// inventory/order_selling_wants_to_cancel.spec.ts; a flat spec's key stays orders.spec.ts. Playwright (1.61) says the
// same path both ways: a file argument names it as is (matched on Windows against the file's URL, which has "/"), its
// JSON report's `file` is it (posix, relative to e2e/), while its --list lines and the title a --grep matches write it
// with the OS's separator (inventory\x.spec.ts on Windows) — specKey and specPattern bridge the two.

// specFreeFolders hold no spec: the shared helpers and the fixtures.
var specFreeFolders = map[string]bool{"shared": true, "fixtures": true}

// specFiles lists the e2e specs — every *.spec.ts under frontend/e2e, by key, in run order (specLess). A spec in
// shared/ or fixtures/ is refused: no batch would ever name it, so it would silently never run.
func specFiles(frontend string) ([]string, error) {
	e2e := filepath.Join(frontend, "e2e")

	var specs []string

	err := filepath.WalkDir(e2e, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}

		if d.IsDir() {
			if p != e2e && skippedE2EDir(d.Name()) {
				return filepath.SkipDir
			}

			return nil
		}

		if !strings.HasSuffix(d.Name(), ".spec.ts") {
			return nil
		}

		key := relSlash(e2e, p)

		top, _, nested := strings.Cut(key, "/")
		if nested && specFreeFolders[top] {
			return fmt.Errorf("frontend/e2e/%s: %s/ holds no specs, so no batch would ever run it — move it into "+
				"its feature folder", key, top)
		}

		specs = append(specs, key)

		return nil
	})
	if err != nil {
		return nil, err
	}

	sortSpecs(specs)

	return specs, nil
}

// skippedE2EDir is a folder under e2e/ that holds no source: .auth (the setup's saved sign-ins), node_modules.
func skippedE2EDir(name string) bool {
	return strings.HasPrefix(name, ".") || name == "node_modules"
}

// specLess is the run order of two spec keys, as Playwright walks e2e/: a folder's specs together, at the place its
// name sorts among the names beside it (inventory/… before inventory.spec.ts and inventory_x.spec.ts). Names in one
// folder compare byte by byte — on the flat tree exactly the order san always batched in. (Playwright orders one
// folder's names by localeCompare — `_` before `.`, case folded — and runs a batch's specs in that order; the two differ
// only for names sharing a stem, restock.spec.ts / restock_x.spec.ts, as they always did.)
func specLess(a, b string) bool {
	as := strings.Split(a, "/")
	bs := strings.Split(b, "/")

	for i := 0; i < len(as) && i < len(bs); i++ {
		if as[i] != bs[i] {
			return as[i] < bs[i]
		}
	}

	return len(as) < len(bs)
}

// sortSpecs sorts spec keys into run order (specLess).
func sortSpecs(specs []string) {
	sort.SliceStable(specs, func(i, j int) bool { return specLess(specs[i], specs[j]) })
}

// specName is a spec's file name, whatever folder it sits in — what the name rules match (aloneSpecs,
// restockFamily), so they hold before and after the move.
func specName(spec string) string {
	return path.Base(spec)
}

// specKey is the key of a spec path Playwright reports relative to e2e/: posix in its JSON report, with the OS's
// separator in its --list lines and test titles.
func specKey(reported string) string {
	return strings.ReplaceAll(reported, `\`, "/")
}

// specKeyIn is the key among keys that a file path Playwright reports names — an absolute one too (an error's
// location.file): the longest key the path ends with at a folder boundary; "" when none does.
func specKeyIn(p string, keys []string) string {
	p = specKey(p)
	best := ""

	for _, k := range keys {
		if (p == k || strings.HasSuffix(p, "/"+k)) && len(k) > len(best) {
			best = k
		}
	}

	return best
}

// specPattern is a spec key as a --grep regular expression: Playwright matches it against the test's title path,
// where the file is written with the OS's separator (inventory\x.spec.ts on Windows), so each "/" matches either. A
// flat key's pattern is its QuoteMeta, as before.
func specPattern(spec string) string {
	return strings.ReplaceAll(regexp.QuoteMeta(spec), "/", `[\\/]`)
}

// e2eModules reads every e2e module that is not a spec — the helpers at e2e/'s root and in shared/ (in any folder),
// keyed by path under e2e/.
func e2eModules(e2e string) (map[string]string, error) {
	out := map[string]string{}

	err := filepath.WalkDir(e2e, func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}

		if d.IsDir() {
			if p != e2e && skippedE2EDir(d.Name()) {
				return filepath.SkipDir
			}

			return nil
		}

		n := d.Name()
		if !strings.HasSuffix(n, ".ts") || strings.HasSuffix(n, ".spec.ts") {
			return nil
		}

		b, err := os.ReadFile(p)
		if err != nil {
			return err
		}

		out[relSlash(e2e, p)] = string(b)

		return nil
	})
	if err != nil {
		return nil, err
	}

	return out, nil
}

// e2eImports are the e2e modules a module (by key) imports by a relative path, each resolved from the importing
// module's OWN folder — `../shared/pickers` from inventory/x.spec.ts and `./pickers` from shared/restock_helpers.ts are
// both shared/pickers.ts; `./pickers` from a flat spec is pickers.ts — as keys under e2e/ (a path with no .ts/.js/.json
// extension is a .ts module). An import reaching out of e2e/ (../src/lib/money) is not an e2e module.
func e2eImports(from, text string) []string {
	var out []string

	for _, m := range importRe.FindAllStringSubmatch(text, -1) {
		imp := m[1]
		if !strings.HasPrefix(imp, "./") && !strings.HasPrefix(imp, "../") {
			continue
		}

		p := path.Join(path.Dir(from), imp)
		if p == ".." || strings.HasPrefix(p, "../") {
			continue
		}

		switch path.Ext(p) {
		case ".ts", ".tsx", ".js", ".mjs", ".cjs", ".json":
		default:
			p += ".ts"
		}

		if !contains(out, p) {
			out = append(out, p)
		}
	}

	return out
}

// runListRef is one spec a run list names, and the line naming it.
type runListRef struct {
	Line int
	Spec string
}

// refuseMovedSpecs refuses a run list (smoke.txt, affected.txt, coupled.txt) naming a spec by a path no spec has
// while a spec of that file name sits elsewhere: the line predates a move (#162) and would silently name nothing —
// name the spec by its path under e2e/. A name no spec has at all stays the list's own business (smoke --dry-run counts
// each entry's tests; an affected.txt line for a deleted spec reaches nothing, as before).
func refuseMovedSpecs(list string, refs []runListRef, specs []string) error {
	keys := map[string]bool{}
	byName := map[string][]string{}

	for _, s := range specs {
		keys[s] = true
		byName[specName(s)] = append(byName[specName(s)], s)
	}

	var moved []string

	for _, r := range refs {
		if keys[r.Spec] {
			continue
		}

		now := byName[specName(r.Spec)]
		if len(now) > 0 {
			moved = append(moved, fmt.Sprintf("line %d: %s — it is %s now", r.Line, r.Spec, strings.Join(now, " or ")))
		}
	}

	if len(moved) > 0 {
		return fmt.Errorf("frontend/e2e/%s names a spec by a path it no longer has — name it by its path under e2e/:\n  %s",
			list, strings.Join(moved, "\n  "))
	}

	return nil
}
