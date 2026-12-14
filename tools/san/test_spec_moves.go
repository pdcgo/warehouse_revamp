package main

import (
	"fmt"
	"os/exec"
	"path"
	"path/filepath"
	"regexp"
	"strings"
)

// A MOVED SPEC KEEPS ITS RECORDED TIME (backlog #220). A run records each spec's time under its path under e2e/
// (recordedTimes), so a spec moved since (#162 put every spec in a feature folder) or renamed has no record of its
// own and would be planned at secsPerTest a test — and a batch planned at half its length is cut at its cap. Before
// that, estimateSpecTimes reads the record of a path the spec HAD:
//
//	1. the path git renamed it from — the working tree's own renames against HEAD (a `git mv` not yet committed),
//	   then every commit's, followed back step by step (a → b → c: c's record is b's, else a's)
//	2. the same FILE NAME in another folder — a move git did not pair (a plain copy, a file edited past git's
//	   rename threshold), the newest run's when several folders hold it
//
// A path a spec has NOW is never borrowed: its record is that spec's own. A split file's parent name
// (restock_x.spec.ts ← restock.spec.ts, splitParents) is looked up the same way, so parentRate finds a parent that
// moved too. No git, or a root that is not a checkout, is no renames — the file name still applies.
//
// A SPLIT GIT DID NOT PAIR (#271: the 13 files split from orders.spec.ts, #163, have no rename and no matching name).
// A spec still without a time — no record of its own or of a path it had, no parent its name points to (parentRate)
// — reads the spec(s) DELETED in the commit that ADDED it (splitRecords): their record's per-test rate (several
// deleted: all their seconds over all their tests) × the tests the spec holds, as estimateSpecTimes scales a record.
// Each deleted spec's record is read as a moved one's: its own path's, else a path git renamed IT from before, else
// its file name's. It comes after parentRate because a commit's deletions are circumstantial where a file's name is a
// direct claim: #162's move (4d5708ee) deleted 84 specs git did not pair, and their pooled rate would replace the
// restock family's own parent rate. No git: no split either.

// renameStatusRe is a rename's status in `git … --name-status -z` output: R and its similarity (R100).
var renameStatusRe = regexp.MustCompile(`^R\d*$`)

// withMovedRecords adds, for each spec and each split file's parent name with no record under its own path, the
// record of a path it had (movedRecord); its Source names that path. The records given are left as they are.
func withMovedRecords(root string, specs []string, rec map[string]recordedTime) map[string]recordedTime {
	var missing []string

	seen := map[string]bool{}

	for _, s := range specs {
		for _, n := range append([]string{s}, splitParents(s)...) {
			_, ok := rec[n]
			if ok || seen[n] {
				continue
			}

			seen[n] = true
			missing = append(missing, n)
		}
	}

	if len(missing) == 0 {
		return rec
	}

	current := currentSpecs(root, specs)
	byName := recordsByName(rec)
	from := renamedFrom(root, missing)

	out := make(map[string]recordedTime, len(rec)+len(missing))
	for k, v := range rec {
		out[k] = v
	}

	for _, n := range missing {
		r, _, ok := movedRecord(n, rec, current, from[n], byName[path.Base(n)])
		if ok {
			out[n] = r
		}
	}

	return out
}

// currentSpecs are the specs there are now — every spec file, and the requested ones (a partial run's few).
func currentSpecs(root string, specs []string) map[string]bool {
	current := map[string]bool{}

	all, err := specFiles(filepath.Join(root, "frontend"))
	if err != nil {
		all = specs
	}

	for _, s := range append(all, specs...) {
		current[s] = true
	}

	return current
}

// recordsByName lists the recorded paths by their file name.
func recordsByName(rec map[string]recordedTime) map[string][]string {
	byName := map[string][]string{}
	for k := range rec {
		byName[path.Base(k)] = append(byName[path.Base(k)], k)
	}

	return byName
}

// splitRecords gives each spec — one nothing else gave a time (estimateSpecTimes) — the record of the spec(s) deleted
// in the commit that added it (step 3, splitRecord), read from rec, the records as the runs keep them.
func splitRecords(root string, specs []string, rec map[string]recordedTime) map[string]recordedTime {
	out := map[string]recordedTime{}

	if len(specs) == 0 {
		return out
	}

	current := currentSpecs(root, specs)
	byName := recordsByName(rec)
	split := splitFrom(specs, e2eHistory(root))

	for _, s := range specs {
		r, ok := splitRecord(split[s], rec, current, byName)
		if ok {
			out[s] = r
		}
	}

	return out
}

// movedRecord is n's record under a path it had: the first of the paths git renamed it from (newest first) that has
// one, else the newest run's among the recorded paths with its file name — never a path some spec has now. The
// record's Source says which, and the path read.
func movedRecord(n string, rec map[string]recordedTime, current map[string]bool, from, sameName []string) (
	recordedTime, string, bool) {
	for _, old := range from {
		r, ok := rec[old]
		if !ok || current[old] {
			continue
		}

		r.Source = fmt.Sprintf("%s as %s (git renamed it)", r.Source, old)

		return r, old, true
	}

	best := ""

	for _, k := range sameName {
		if k == n || current[k] {
			continue
		}

		if best == "" || rec[k].Run > rec[best].Run || (rec[k].Run == rec[best].Run && k < best) {
			best = k
		}
	}

	if best == "" {
		return recordedTime{}, "", false
	}

	r := rec[best]
	r.Source = fmt.Sprintf("%s as %s (its file name)", r.Source, best)

	return r, best, true
}

// renamedFrom lists, for each name, the paths git renamed it from, newest first: the working tree's renames against
// HEAD, then the history's (`git log -M --diff-filter=R`). Both run IN frontend/e2e with --relative, so every path
// is already a spec key, and a rename outside e2e/ never shows. A git that fails (none, not a checkout) adds nothing.
func renamedFrom(root string, names []string) map[string][]string {
	e2e := filepath.Join(root, "frontend", "e2e")

	var steps [][2]string

	for _, args := range [][]string{
		{"diff", "-M", "--diff-filter=R", "--name-status", "--relative", "-z", "HEAD", "--", "."},
		{"log", "-M", "--diff-filter=R", "--name-status", "--relative", "-z", "--format=", "--", "."},
	} {
		out, err := exec.Command("git", append([]string{"-C", e2e}, args...)...).Output()
		if err != nil {
			continue
		}

		steps = append(steps, parseRenames(string(out))...)
	}

	return followRenames(names, steps)
}

// parseRenames reads `--name-status -z` output: each rename is its status (R<similarity>), the old path and the new
// one, NUL-separated; the empty fields between commits are skipped. Paths come back with `/`.
func parseRenames(out string) [][2]string {
	var fields []string

	for _, f := range strings.Split(out, "\x00") {
		f = strings.TrimSpace(f)
		if f != "" {
			fields = append(fields, f)
		}
	}

	var steps [][2]string

	for i := 0; i+2 < len(fields); i++ {
		if !renameStatusRe.MatchString(fields[i]) {
			continue
		}

		steps = append(steps, [2]string{filepath.ToSlash(fields[i+1]), filepath.ToSlash(fields[i+2])})
		i += 2
	}

	return steps
}

// followRenames walks the renames newest first, from each name as it is now: a step whose new path is the name a
// spec has at that point of the history gives that spec its old path, which is its name before the step.
func followRenames(names []string, steps [][2]string) map[string][]string {
	out := map[string][]string{}

	at := map[string][]string{} // a path at this point of the history → the names that had it
	for _, n := range names {
		at[n] = append(at[n], n)
	}

	for _, st := range steps {
		old, renamed := st[0], st[1]

		moved := at[renamed]
		if len(moved) == 0 {
			continue
		}

		delete(at, renamed)

		for _, n := range moved {
			if old != n {
				out[n] = append(out[n], old)
			}
		}

		at[old] = append(at[old], moved...)
	}

	return out
}

// splitSourceNote ends the source of a record read from the spec(s) deleted in the commit that added a spec (step 3).
const splitSourceNote = " (deleted in the commit that added it)"

// e2eCommit is one commit's files under e2e/ that it added, deleted and renamed (old, new), as spec keys.
type e2eCommit struct {
	Added   []string
	Deleted []string
	Renames [][2]string
}

// e2eHistory lists the commits that added, deleted or renamed a file under e2e/, newest first — the working tree's own
// changes against HEAD first, as one more (a split staged, not yet committed). Both run IN frontend/e2e with
// --relative, as renamedFrom's do. A git that fails (none, not a checkout) adds nothing.
func e2eHistory(root string) []e2eCommit {
	e2e := filepath.Join(root, "frontend", "e2e")

	var out []e2eCommit

	for _, args := range [][]string{
		{"diff", "-M", "--diff-filter=ADR", "--name-status", "--relative", "-z", "HEAD", "--", "."},
		{"log", "-M", "--diff-filter=ADR", "--name-status", "--relative", "-z", "--format=%x01%H", "--", "."},
	} {
		b, err := exec.Command("git", append([]string{"-C", e2e}, args...)...).Output()
		if err != nil {
			continue
		}

		out = append(out, parseCommits(string(b))...)
	}

	return out
}

// parseCommits reads `--name-status -z` output into commits: a field opening with \x01 (the log's --format) starts
// the next commit, and entries before any (a diff's) are one commit; A and D name one path, R<similarity> two. Paths
// come back with `/`.
func parseCommits(out string) []e2eCommit {
	var fields []string

	for _, f := range strings.Split(out, "\x00") {
		f = strings.TrimSpace(f)
		if f != "" {
			fields = append(fields, f)
		}
	}

	var commits []e2eCommit

	for i := 0; i < len(fields); i++ {
		f := fields[i]

		marker := strings.HasPrefix(f, "\x01")
		if marker || len(commits) == 0 {
			commits = append(commits, e2eCommit{})
		}

		if marker {
			continue
		}

		c := &commits[len(commits)-1]

		switch {
		case (f == "A" || f == "D") && i+1 < len(fields):
			p := filepath.ToSlash(fields[i+1])
			i++

			if f == "A" {
				c.Added = append(c.Added, p)
			} else {
				c.Deleted = append(c.Deleted, p)
			}
		case renameStatusRe.MatchString(f) && i+2 < len(fields):
			c.Renames = append(c.Renames, [2]string{filepath.ToSlash(fields[i+1]), filepath.ToSlash(fields[i+2])})
			i += 2
		}
	}

	return commits
}

// deletedSpec is a spec deleted in the commit that added another, with the paths git renamed it from before (newest
// first).
type deletedSpec struct {
	Path string
	From []string
}

// splitFrom finds, for each name, the specs deleted in the commit that ADDED it: walking the commits newest first from
// the path each has now, back through its renames, to the commit adding the path it had then. A commit that deleted
// no spec gives nothing.
func splitFrom(names []string, commits []e2eCommit) map[string][]deletedSpec {
	out := map[string][]deletedSpec{}

	at := map[string][]string{} // a path at this point of the history → the names that had it
	for _, n := range names {
		at[n] = append(at[n], n)
	}

	for i, c := range commits {
		for _, st := range c.Renames {
			old, renamed := st[0], st[1]

			moved := at[renamed]
			if len(moved) == 0 {
				continue
			}

			delete(at, renamed)
			at[old] = append(at[old], moved...)
		}

		for _, p := range c.Added {
			added := at[p]
			if len(added) == 0 {
				continue
			}

			delete(at, p)

			var dels []string

			for _, d := range c.Deleted {
				if strings.HasSuffix(d, ".spec.ts") {
					dels = append(dels, d)
				}
			}

			if len(dels) == 0 {
				continue
			}

			// each deleted spec's own renames are older than the commit that deleted it
			var older [][2]string
			for _, o := range commits[i+1:] {
				older = append(older, o.Renames...)
			}

			from := followRenames(dels, older)

			for _, n := range added {
				for _, d := range dels {
					out[n] = append(out[n], deletedSpec{Path: d, From: from[d]})
				}
			}
		}
	}

	return out
}

// splitRecord is the record a spec reads from the specs deleted in the commit that added it: every deleted spec's
// record that holds a test count — its own path's, else a moved one's (movedRecord) — summed, so estimateSpecTimes
// scales their per-test rate to the tests the spec holds. A path some spec has now is never read: that record is the
// spec's own.
func splitRecord(dels []deletedSpec, rec map[string]recordedTime, current map[string]bool,
	byName map[string][]string) (recordedTime, bool) {
	var (
		out  recordedTime
		srcs []string
	)

	for _, d := range dels {
		if current[d.Path] {
			continue
		}

		r, ok := rec[d.Path]
		if ok {
			r.Source = fmt.Sprintf("%s as %s", r.Source, d.Path)
		} else {
			r, _, ok = movedRecord(d.Path, rec, current, d.From, byName[path.Base(d.Path)])
		}

		if !ok || r.Tests == 0 || r.Secs <= 0 {
			continue
		}

		out.Secs += r.Secs
		out.Tests += r.Tests
		srcs = append(srcs, r.Source)

		if r.Run > out.Run {
			out.Run = r.Run
		}
	}

	if out.Tests == 0 {
		return recordedTime{}, false
	}

	out.Source = strings.Join(srcs, " + ") + splitSourceNote

	return out, true
}

// splitParents are the files a split spec may have come from, nearest first — restock_warehouse_x.spec.ts ←
// restock_warehouse.spec.ts ← restock.spec.ts — in its own folder (a folder's own underscore is not the file's).
func splitParents(spec string) []string {
	dir, file := path.Split(spec)
	base := strings.TrimSuffix(file, ".spec.ts")

	var out []string

	for i := strings.LastIndex(base, "_"); i > 0; i = strings.LastIndex(base[:i], "_") {
		out = append(out, dir+base[:i]+".spec.ts")
	}

	return out
}
