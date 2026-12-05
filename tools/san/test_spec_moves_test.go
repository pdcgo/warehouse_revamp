package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// #220: git's `--name-status -z` output is read as (old, new) pairs, newest first; a field that is not a rename's
// status and the empty fields between commits are skipped.
func TestParseRenamesReadsGitsNulSeparatedOutput(t *testing.T) {
	out := "R098\x00orders.spec.ts\x00inventory/orders.spec.ts\x00\x00\x00R100\x00a.spec.ts\x00app/a.spec.ts\x00\n"

	got := parseRenames(out)
	if len(got) != 2 || got[0] != [2]string{"orders.spec.ts", "inventory/orders.spec.ts"} ||
		got[1] != [2]string{"a.spec.ts", "app/a.spec.ts"} {
		t.Errorf("parseRenames = %v", got)
	}
}

// A spec renamed twice keeps both paths it had, the nearer first; a rename of another file gives it nothing.
func TestFollowRenamesWalksEachSpecBackStepByStep(t *testing.T) {
	steps := [][2]string{ // newest first, as git log lists them
		{"inventory/orders.spec.ts", "inventory/order_list.spec.ts"},
		{"x.spec.ts", "y.spec.ts"},
		{"orders.spec.ts", "inventory/orders.spec.ts"},
	}

	got := followRenames([]string{"inventory/order_list.spec.ts", "app/a.spec.ts"}, steps)

	if strings.Join(got["inventory/order_list.spec.ts"], " ") != "inventory/orders.spec.ts orders.spec.ts" {
		t.Errorf("order_list's paths = %v, want inventory/orders.spec.ts then orders.spec.ts", got["inventory/order_list.spec.ts"])
	}

	if len(got["app/a.spec.ts"]) != 0 {
		t.Errorf("app/a.spec.ts was never renamed, got %v", got["app/a.spec.ts"])
	}
}

// A spec git renamed — in a commit, then once more in the working tree (a `git mv` not committed) — is planned from
// the record of the path it had when the run timed it, scaled to the tests it holds now, never at secsPerTest.
func TestEstimateReadsTheRecordOfThePathGitRenamedTheSpecFrom(t *testing.T) {
	_, err := exec.LookPath("git")
	if err != nil {
		t.Skip("no git")
	}

	root := t.TempDir()
	two := "test(\"a\", async () => {});\ntest(\"b\", async () => {});\n"
	writeTree(t, root, map[string]string{"frontend/e2e/orders.spec.ts": two})

	git := func(args ...string) {
		t.Helper()

		cmd := exec.Command("git", append([]string{"-C", root, "-c", "user.name=t", "-c", "user.email=t@example.com",
			"-c", "commit.gpgsign=false", "-c", "core.autocrlf=false"}, args...)...)

		out, err := cmd.CombinedOutput()
		if err != nil {
			t.Fatalf("git %v: %v\n%s", args, err, out)
		}
	}

	git("init", "-q")
	git("add", ".")
	git("commit", "-q", "-m", "orders")

	err = os.MkdirAll(filepath.Join(root, "frontend", "e2e", "inventory"), 0o755)
	if err != nil {
		t.Fatal(err)
	}

	git("mv", "frontend/e2e/orders.spec.ts", "frontend/e2e/inventory/orders.spec.ts")
	git("commit", "-q", "-m", "move into its folder")
	git("mv", "frontend/e2e/inventory/orders.spec.ts", "frontend/e2e/inventory/order_list.spec.ts")

	// The run timed it before the move: 2 tests in 40 s.
	writeRun(t, root, &RunRecord{ID: "20261120-100000", Kind: "full", E2E: &E2EResult{Specs: map[string]*SpecResult{
		"orders.spec.ts": {Counts: Counts{Passed: 2}, Secs: 40}}}})

	spec := "inventory/order_list.spec.ts"

	got, err := estimateSpecTimes(root, []string{spec}, "", map[string]int{spec: 4})
	if err != nil {
		t.Fatal(err)
	}

	if got[spec].Secs != 80 || !strings.Contains(got[spec].Source, "as orders.spec.ts (git renamed it)") {
		t.Errorf("%s = %+v, want orders.spec.ts's 40 s scaled 2→4 tests = 80 s, read as orders.spec.ts", spec, got[spec])
	}

	// A new orders.spec.ts at the old path: the record under it is that spec's own now, never the renamed one's.
	writeTree(t, root, map[string]string{"frontend/e2e/orders.spec.ts": two})

	got, err = estimateSpecTimes(root, []string{spec, "orders.spec.ts"}, "", map[string]int{spec: 4, "orders.spec.ts": 2})
	if err != nil {
		t.Fatal(err)
	}

	if got[spec].Secs != 4*secsPerTest || got["orders.spec.ts"].Secs != 40 {
		t.Errorf("%s = %+v, orders.spec.ts = %+v, want 4 tests × %.1f s and its own 40 s", spec, got[spec],
			got["orders.spec.ts"], secsPerTest)
	}
}

// With no rename git knows of, the record of the same file name in another folder is read — the newest run's when
// two folders hold it — while a spec with a record of its own keeps it, and a path another spec has NOW is never
// borrowed. A split file's parent that moved keeps its rate.
func TestEstimateReadsTheSameFileNameInAnotherFolder(t *testing.T) {
	root := fakeRepo(t, map[string]string{
		"frontend/e2e/balance/liability_wants_to_open.spec.ts": "test(\"a\", async () => {});\n",
		"frontend/e2e/balance/payment_wants_to_make.spec.ts":   "test(\"a\", async () => {});\n",
		"frontend/e2e/app/settings.spec.ts":                    "test(\"a\", async () => {});\n",
		"frontend/e2e/teams/settings.spec.ts":                  "test(\"a\", async () => {});\n",
		"frontend/e2e/inventory/restock.spec.ts":               "test(\"a\", async () => {});\n",
		"frontend/e2e/inventory/restock_accept.spec.ts":        "test(\"a\", async () => {});\ntest(\"b\", async () => {});\n",
		"frontend/e2e/inventory/transfer_accept.spec.ts":       "test(\"a\", async () => {});\ntest(\"b\", async () => {});\n",
	})

	spec := func(secs float64, tests int) *SpecResult {
		return &SpecResult{Counts: Counts{Passed: tests}, Secs: secs}
	}

	writeRun(t, root, &RunRecord{ID: "20261101-100000", Kind: "full", E2E: &E2EResult{Specs: map[string]*SpecResult{
		"liability_wants_to_open.spec.ts": spec(30, 1),
		"payment_wants_to_make.spec.ts":   spec(77, 1),
		"restock.spec.ts":                 spec(100, 10),
		"transfer.spec.ts":                spec(40, 4),
	}}})
	writeRun(t, root, &RunRecord{ID: "20261120-100000", Kind: "full", E2E: &E2EResult{Specs: map[string]*SpecResult{
		"old/liability_wants_to_open.spec.ts":   spec(60, 1),
		"balance/payment_wants_to_make.spec.ts": spec(20, 1),
		"app/settings.spec.ts":                  spec(90, 1),
	}}})

	specs := []string{"balance/liability_wants_to_open.spec.ts", "balance/payment_wants_to_make.spec.ts",
		"teams/settings.spec.ts", "inventory/restock.spec.ts", "inventory/restock_accept.spec.ts",
		"inventory/transfer_accept.spec.ts"}

	got, err := estimateSpecTimes(root, specs, "", nil)
	if err != nil {
		t.Fatal(err)
	}

	want := map[string]float64{
		"balance/liability_wants_to_open.spec.ts": 60,          // the newer run's folder
		"balance/payment_wants_to_make.spec.ts":   20,          // its own record, not the flat one's 77
		"teams/settings.spec.ts":                  secsPerTest, // app/settings.spec.ts is another spec's
		"inventory/restock.spec.ts":               10,          // restock.spec.ts's 100 s scaled 10→1 tests
		"inventory/restock_accept.spec.ts":        2 * 10,      // the moved parent's 10 s a test
		// its parent is no spec now (split away whole): transfer.spec.ts's 10 s a test, by the parent's file name
		"inventory/transfer_accept.spec.ts": 2 * 10,
	}

	for s, secs := range want {
		if got[s].Secs != secs {
			t.Errorf("%s = %+v, want %v s", s, got[s], secs)
		}
	}

	if src := got["balance/liability_wants_to_open.spec.ts"].Source; !strings.Contains(src,
		"run 20261120-100000 as old/liability_wants_to_open.spec.ts (its file name)") {
		t.Errorf("source %q names neither the run nor the path read", src)
	}
}

// #271: `git log --name-status -z` with a \x01 marker per commit is read commit by commit — adds, deletes, renames —
// and a diff's entries, with no marker, are one commit.
func TestParseCommitsReadsGitsHistoryCommitByCommit(t *testing.T) {
	out := "\x01aaa\x00\nA\x00inventory/order_x.spec.ts\x00D\x00inventory/orders.spec.ts\x00A\x00shared/ground.ts\x00" +
		"\x00\x01bbb\x00\nR097\x00orders.spec.ts\x00inventory/orders.spec.ts\x00\n"

	got := parseCommits(out)
	if len(got) != 2 {
		t.Fatalf("parseCommits = %+v, want 2 commits", got)
	}

	if strings.Join(got[0].Added, " ") != "inventory/order_x.spec.ts shared/ground.ts" ||
		strings.Join(got[0].Deleted, " ") != "inventory/orders.spec.ts" || len(got[0].Renames) != 0 {
		t.Errorf("first commit = %+v", got[0])
	}

	if len(got[1].Renames) != 1 || got[1].Renames[0] != [2]string{"orders.spec.ts", "inventory/orders.spec.ts"} ||
		len(got[1].Added)+len(got[1].Deleted) != 0 {
		t.Errorf("second commit = %+v", got[1])
	}

	diff := parseCommits("D\x00orders.spec.ts\x00A\x00order_x.spec.ts\x00")
	if len(diff) != 1 || strings.Join(diff[0].Added, " ") != "order_x.spec.ts" ||
		strings.Join(diff[0].Deleted, " ") != "orders.spec.ts" {
		t.Errorf("a diff's entries = %+v, want one commit", diff)
	}
}

// A spec renamed after the commit that added it still finds that commit; the specs it deleted come with the paths git
// renamed THEM from before; a deleted file that is no spec, and a commit deleting nothing, give nothing.
func TestSplitFromFindsTheSpecsDeletedInTheCommitThatAddedIt(t *testing.T) {
	commits := []e2eCommit{ // newest first
		{Renames: [][2]string{{"inventory/order_a.spec.ts", "inventory/order_list.spec.ts"}}},
		{Added: []string{"inventory/order_a.spec.ts", "inventory/order_b.spec.ts", "shared/ground.ts"},
			Deleted: []string{"inventory/orders.spec.ts", "shared/old_ground.ts"}},
		{Renames: [][2]string{{"orders.spec.ts", "inventory/orders.spec.ts"}}},
		{Added: []string{"x.spec.ts"}},
	}

	got := splitFrom([]string{"inventory/order_list.spec.ts", "inventory/order_b.spec.ts", "x.spec.ts"}, commits)

	for _, n := range []string{"inventory/order_list.spec.ts", "inventory/order_b.spec.ts"} {
		d := got[n]
		if len(d) != 1 || d[0].Path != "inventory/orders.spec.ts" || strings.Join(d[0].From, " ") != "orders.spec.ts" {
			t.Errorf("%s = %+v, want inventory/orders.spec.ts, once orders.spec.ts", n, d)
		}
	}

	if len(got["x.spec.ts"]) != 0 {
		t.Errorf("x.spec.ts was added deleting nothing, got %+v", got["x.spec.ts"])
	}
}

// Several specs deleted in one commit give their pooled rate (all their seconds over all their tests); a deleted spec
// with no test count, or at a path a spec has now, is not read; one with no record of its own reads a path it had.
func TestSplitRecordPoolsTheDeletedSpecsRecords(t *testing.T) {
	rec := map[string]recordedTime{
		"a.spec.ts":     {Secs: 60, Tests: 3, Source: "run 20261120-100000", Run: "20261120-100000"},
		"b.spec.ts":     {Secs: 40, Tests: 1, Source: "run 20261122-100000", Run: "20261122-100000"},
		"c.spec.ts":     {Secs: 999, Tests: 1, Source: "run 20261123-100000", Run: "20261123-100000"},
		"d.spec.ts":     {Secs: 999, Source: "summary.txt"},
		"old/e.spec.ts": {Secs: 20, Tests: 1, Source: "run 20261121-100000", Run: "20261121-100000"},
	}

	dels := []deletedSpec{{Path: "a.spec.ts"}, {Path: "b.spec.ts"}, {Path: "c.spec.ts"}, {Path: "d.spec.ts"},
		{Path: "e.spec.ts", From: []string{"old/e.spec.ts"}}}

	got, ok := splitRecord(dels, rec, map[string]bool{"c.spec.ts": true}, recordsByName(rec))
	if !ok || got.Secs != 120 || got.Tests != 5 || got.Run != "20261122-100000" {
		t.Fatalf("splitRecord = %+v, %v — want 60+40+20 s over 3+1+1 tests, the newest run's", got, ok)
	}

	for _, want := range []string{"as a.spec.ts", "as b.spec.ts", "as old/e.spec.ts (git renamed it)", splitSourceNote} {
		if !strings.Contains(got.Source, want) {
			t.Errorf("source %q lacks %q", got.Source, want)
		}
	}

	if strings.Contains(got.Source, "c.spec.ts") {
		t.Errorf("source %q reads c.spec.ts, a spec's path now", got.Source)
	}

	_, ok = splitRecord([]deletedSpec{{Path: "d.spec.ts"}}, rec, nil, recordsByName(rec))
	if ok {
		t.Error("a record with no test count gives no rate")
	}
}

// The 13 files split from orders.spec.ts (#163): no rename git pairs and no matching name, so each reads the spec
// deleted in the commit that added it — its 20 s a test × the tests it holds. A record of its own, of a path it had
// (its file name) and its name's parent (parentRate) all come first; a spec added deleting nothing stays at secsPerTest.
func TestEstimateReadsTheRateOfTheSpecDeletedInTheCommitThatAddedIt(t *testing.T) {
	_, err := exec.LookPath("git")
	if err != nil {
		t.Skip("no git")
	}

	root := t.TempDir()
	writeTree(t, root, map[string]string{
		"frontend/e2e/orders.spec.ts": "test(\"lists every order\", async () => {});\ntest(\"opens one\", async () => {});\n" +
			"test(\"confirms it\", async () => {});\ntest(\"ships it\", async () => {});\n",
		"frontend/e2e/inventory/restock.spec.ts": "test(\"raises a restock\", async () => {});\n",
	})

	git := func(args ...string) {
		t.Helper()

		cmd := exec.Command("git", append([]string{"-C", root, "-c", "user.name=t", "-c", "user.email=t@example.com",
			"-c", "commit.gpgsign=false", "-c", "core.autocrlf=false"}, args...)...)

		out, err := cmd.CombinedOutput()
		if err != nil {
			t.Fatalf("git %v: %v\n%s", args, err, out)
		}
	}

	git("init", "-q")
	git("add", ".")
	git("commit", "-q", "-m", "orders")

	// The split: orders.spec.ts deleted, its tests in files of their own — none like enough for git to pair.
	err = os.Remove(filepath.Join(root, "frontend", "e2e", "orders.spec.ts"))
	if err != nil {
		t.Fatal(err)
	}

	writeTree(t, root, map[string]string{
		"frontend/e2e/inventory/order_root_team_wants_to_cancel.spec.ts": "import { seed } from \"../shared/ground\";\n" +
			"test(\"root cancels a pending order\", async () => { await seed(); });\n" +
			"test(\"the seller sees it cancelled\", async () => { await seed(); });\n",
		"frontend/e2e/inventory/order_wants_to_export.spec.ts":           "test(\"exports the list as a sheet\", async () => {});\n",
		"frontend/e2e/inventory/restock_warehouse_wants_to_note.spec.ts": "test(\"notes the delivery\", async () => {});\n",
		"frontend/e2e/app/settings.spec.ts":                              "test(\"folds a section\", async () => {});\n",
	})
	git("add", "-A")
	git("commit", "-q", "-m", "split orders.spec.ts")

	writeTree(t, root, map[string]string{"frontend/e2e/app/fresh.spec.ts": "test(\"a new one\", async () => {});\n"})
	git("add", "-A")
	git("commit", "-q", "-m", "a new spec")

	writeRun(t, root, &RunRecord{ID: "20261120-100000", Kind: "full", E2E: &E2EResult{Specs: map[string]*SpecResult{
		"orders.spec.ts":            {Counts: Counts{Passed: 4}, Secs: 80},
		"inventory/restock.spec.ts": {Counts: Counts{Passed: 1}, Secs: 30},
		"old/settings.spec.ts":      {Counts: Counts{Passed: 1}, Secs: 12},
	}}})

	specs := []string{"inventory/order_root_team_wants_to_cancel.spec.ts", "inventory/order_wants_to_export.spec.ts",
		"inventory/restock_warehouse_wants_to_note.spec.ts", "app/settings.spec.ts", "app/fresh.spec.ts",
		"inventory/restock.spec.ts"}

	got, err := estimateSpecTimes(root, specs, "", nil)
	if err != nil {
		t.Fatal(err)
	}

	for s, want := range map[string]struct {
		secs float64
		src  string
	}{
		"inventory/order_root_team_wants_to_cancel.spec.ts": {40, "as orders.spec.ts" + splitSourceNote + ", scaled 4→2 tests"},
		"inventory/order_wants_to_export.spec.ts":           {20, "as orders.spec.ts" + splitSourceNote + ", scaled 4→1 tests"},
		"inventory/restock_warehouse_wants_to_note.spec.ts": {30, "inventory/restock.spec.ts's rate"},
		"app/settings.spec.ts":                              {12, "as old/settings.spec.ts (its file name)"},
		"app/fresh.spec.ts":                                 {secsPerTest, "1 tests × 6.5s"},
		"inventory/restock.spec.ts":                         {30, "run 20261120-100000"},
	} {
		if got[s].Secs != want.secs || !strings.Contains(got[s].Source, want.src) {
			t.Errorf("%s = %+v, want %v s read %q", s, got[s], want.secs, want.src)
		}
	}
}
