package main

import (
	"bytes"
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/urfave/cli/v3"
)

// The one Playwright HTML report (#165, san-test-keeps-one-html-report-the-last-runs): every batch adds a blob of its
// own, the run's end merges them into html.new and swaps it in whole for e2e_report/html of the MAIN checkout, and
// `san test report-html` prints run.txt and serves it. The merge itself is Playwright's (proved on the installed
// 1.61.1 with dummy specs, not here): these tests swap mergeBlobs for a fake that writes or fails.

// fakeMerge makes mergeBlobs write files (a path under the report → its text) into the report folder and return err,
// and counts its calls.
func fakeMerge(t *testing.T, files map[string]string, err error) *int {
	t.Helper()

	calls := 0
	old := mergeBlobs

	t.Cleanup(func() { mergeBlobs = old })

	mergeBlobs = func(_ context.Context, _, _, dst, _ string) error {
		calls++

		// a merge that fails may have written part of its report first
		writeTree(t, dst, files)

		return err
	}

	return &calls
}

// reportHolds writes a report into root's e2e_report/html: its index.html and run.txt naming run id.
func reportHolds(t *testing.T, root, id string, extra map[string]string) {
	t.Helper()

	files := map[string]string{"index.html": "report of " + id, htmlRunFile: "run      " + id + "\nkind     smoke\n"}
	for k, v := range extra {
		files[k] = v
	}

	writeTree(t, filepath.Join(reportDir(root), htmlReportName), files)
}

// filesIn lists dir's files, relative and with "/", sorted ("" for a folder that does not exist).
func filesIn(t *testing.T, dir string) []string {
	t.Helper()

	var out []string

	err := filepath.WalkDir(dir, func(p string, d os.DirEntry, err error) error {
		if err != nil {
			return err
		}

		if !d.IsDir() {
			rel, _ := filepath.Rel(dir, p)
			out = append(out, filepath.ToSlash(rel))
		}

		return nil
	})
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}

	if err != nil {
		t.Fatal(err)
	}

	sort.Strings(out)

	return out
}

func readText(t *testing.T, path string) string {
	t.Helper()

	b, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}

	return string(b)
}

// aRun is a run folder with a blob for each of batches, and the htmlRun of a red smoke run over them.
func aRun(t *testing.T, root string, batches ...string) (string, htmlRun) {
	t.Helper()

	dir := filepath.Join(reportDir(root), "level2", "20261128-180000-smoke")

	for _, b := range batches {
		writeTree(t, filepath.Join(dir, blobFolder), map[string]string{b + ".zip": "blob " + b})
	}

	return dir, htmlRun{ID: "20261128-180000-smoke", Kind: "smoke", Counts: Counts{Passed: 9, Failed: 1},
		Batches: batches}
}

func TestEveryBatchAddsTheBlobReporter(t *testing.T) {
	t.Setenv(headedEnv, "")

	got := strings.Join(playwrightBatchArgs([]string{filepath.FromSlash("inventory/a.spec.ts")}, ""), " ")
	if got != filepath.FromSlash("inventory/a.spec.ts")+" --reporter=line,json,blob" {
		t.Fatalf("a batch's Playwright arguments: %q — the line and json reporters as before, and the blob", got)
	}
}

// Each batch its own blob, named as its log, in the run's blob folder — and through PLAYWRIGHT_BLOB_OUTPUT_FILE: the
// installed blob reporter EMPTIES the folder PLAYWRIGHT_BLOB_OUTPUT_DIR names, so every batch would delete the ones
// before it.
func TestEachBatchsBlobIsItsOwn(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "runs", "20261128-180000")

	batches := []*BatchResult{{N: 1}, {N: 2}, {N: 2, Worker: "w1"}, {N: 2, Worker: "w2"},
		{N: 1, RerunOf: "w1-b2", Worker: "w1"}, {N: 1, RerunOf: "b2"}}

	seen := map[string]string{}

	for _, b := range batches {
		var blob string

		for _, kv := range batchReportEnv(dir, b.name()) {
			k, v, _ := strings.Cut(kv, "=")
			if strings.HasPrefix(k, "PLAYWRIGHT_BLOB_") {
				if k != "PLAYWRIGHT_BLOB_OUTPUT_FILE" {
					t.Fatalf("%s: the blob goes through %s — want PLAYWRIGHT_BLOB_OUTPUT_FILE, which removes no folder", b.name(), k)
				}

				blob = v
			}
		}

		want := filepath.Join(dir, "blob", b.name()+".zip")
		if blob != want {
			t.Fatalf("%s's blob: %q, want %q (named as its log)", b.name(), blob, want)
		}

		if other, ok := seen[blob]; ok {
			t.Fatalf("%s and %s write the same blob %s", other, b.name(), blob)
		}

		seen[blob] = b.name()
	}
}

func TestTheRunsEndSwapsInTheMergedReportWhole(t *testing.T) {
	t.Setenv(inRunnerEnv, "")

	root := t.TempDir()
	reportHolds(t, root, "older-run", map[string]string{"data/old-trace.zip": "old"})

	calls := fakeMerge(t, map[string]string{"index.html": "the new one", "data/new.zip": "new"}, nil)
	dir, run := aRun(t, root, "b1", "b2")

	var out bytes.Buffer

	keepHTMLReport(context.Background(), filepath.Join(root, "frontend"), root, dir, run, &out)

	html := filepath.Join(reportDir(root), htmlReportName)

	if *calls != 1 {
		t.Fatalf("merged %d times, want once", *calls)
	}

	if got := strings.Join(filesIn(t, html), " "); got != "data/new.zip index.html run.txt" {
		t.Fatalf("e2e_report/html holds %s — want the new report alone, never mixed with the old one", got)
	}

	txt := readText(t, filepath.Join(html, htmlRunFile))
	for _, want := range []string{"run      20261128-180000-smoke", "kind     smoke", "result   RED — 9 passed, 1 failed",
		"commit   ", "when     ", "where    "} {
		if !strings.Contains(txt, want) {
			t.Errorf("run.txt lacks %q:\n%s", want, txt)
		}
	}

	for _, gone := range []string{htmlNewName, htmlOldName, htmlLockName} {
		_, err := os.Stat(filepath.Join(reportDir(root), gone))
		if !errors.Is(err, os.ErrNotExist) {
			t.Errorf("e2e_report/%s is left behind (%v)", gone, err)
		}
	}

	if got := filesIn(t, filepath.Join(dir, blobFolder)); got != nil {
		t.Errorf("the blobs are kept: %v — nothing is kept per run", got)
	}

	if !strings.Contains(out.String(), "HTML report: ") || !strings.Contains(out.String(), "test report-html") {
		t.Errorf("the run says nothing of its report:\n%s", out.String())
	}
}

func TestAFailedMergeKeepsTheLastGoodReport(t *testing.T) {
	root := t.TempDir()
	reportHolds(t, root, "older-run", nil)

	fakeMerge(t, map[string]string{"data/half.zip": "half"}, errors.New("the merge exited 1 (html_merge.log)"))
	dir, run := aRun(t, root, "b1")

	var out bytes.Buffer

	keepHTMLReport(context.Background(), "", root, dir, run, &out)

	html := filepath.Join(reportDir(root), htmlReportName)
	if got := readText(t, filepath.Join(html, "index.html")); got != "report of older-run" {
		t.Fatalf("a failed merge replaced the report: %q", got)
	}

	if got := strings.Join(filesIn(t, html), " "); got != "index.html run.txt" {
		t.Fatalf("e2e_report/html holds %s after a failed merge", got)
	}

	if _, err := os.Stat(filepath.Join(reportDir(root), htmlNewName)); !errors.Is(err, os.ErrNotExist) {
		t.Errorf("the failed merge's html.new is left (%v)", err)
	}

	if !strings.Contains(out.String(), "⚠ HTML report not replaced: the merge exited 1") ||
		!strings.Contains(out.String(), "keeps the last good report (run older-run)") {
		t.Errorf("no ⚠ line naming the report kept:\n%s", out.String())
	}

	if got := filesIn(t, filepath.Join(dir, blobFolder)); got != nil {
		t.Errorf("the blobs are kept after a failed merge: %v", got)
	}
}

// A merge that exits 0 yet leaves no index.html (killed mid-write) is half a report: never swapped in.
func TestAnIncompleteHTMLNewKeepsTheLastGoodReport(t *testing.T) {
	root := t.TempDir()
	reportHolds(t, root, "older-run", nil)

	fakeMerge(t, map[string]string{"data/half.zip": "half"}, nil)
	dir, run := aRun(t, root, "b1")

	var out bytes.Buffer

	keepHTMLReport(context.Background(), "", root, dir, run, &out)

	html := filepath.Join(reportDir(root), htmlReportName)
	if got := strings.Join(filesIn(t, html), " "); got != "index.html run.txt" ||
		readText(t, filepath.Join(html, "index.html")) != "report of older-run" {
		t.Fatalf("an incomplete html.new was swapped in: %s", got)
	}

	if !strings.Contains(out.String(), "no index.html") {
		t.Errorf("the ⚠ line does not say why:\n%s", out.String())
	}
}

// A swap killed between its two renames (html moved aside, the new one not in): html.old IS the last good report —
// report-html shows it, and the next run puts it back before its own merge.
func TestAKilledSwapLeavesTheLastGoodReport(t *testing.T) {
	root := t.TempDir()
	rep := reportDir(root)

	writeTree(t, filepath.Join(rep, htmlOldName), map[string]string{"index.html": "report of older-run",
		htmlRunFile: "run      older-run\n"})
	writeTree(t, filepath.Join(rep, htmlNewName), map[string]string{"data/half.zip": "half"})

	served := serveSpy(t)

	var out bytes.Buffer

	err := openHTMLReport(context.Background(), root, defaultReportPort, &out)
	if err != nil {
		t.Fatalf("report-html after a killed swap: %v", err)
	}

	if served.dir != filepath.Join(rep, htmlOldName) || !strings.Contains(out.String(), "run      older-run") {
		t.Fatalf("report-html served %q:\n%s", served.dir, out.String())
	}

	fakeMerge(t, nil, errors.New("the merge exited 1"))
	dir, run := aRun(t, root, "b1")

	keepHTMLReport(context.Background(), "", root, dir, run, &out)

	if got := readText(t, filepath.Join(rep, htmlReportName, "index.html")); got != "report of older-run" {
		t.Fatalf("the last good report is not back in e2e_report/html: %q", got)
	}

	if got := filesIn(t, filepath.Join(rep, htmlNewName)); got != nil {
		t.Errorf("the killed merge's half report is left: %v", got)
	}
}

// The tester's worktree's san writes THE report — the main checkout's — as it reads the main checkout's
// development.yaml.
func TestTheTestersWorktreeWritesTheMainCheckoutsReport(t *testing.T) {
	t.Setenv(inRunnerEnv, "")

	main, wt := worktreeLayout(t, false)

	if got, want := htmlReportDir(wt), filepath.Join(main, filepath.FromSlash("e2e_report/html")); got != want {
		t.Fatalf("the worktree's report folder: %s, want the main checkout's %s", got, want)
	}

	fakeMerge(t, map[string]string{"index.html": "the tester's run"}, nil)
	dir, run := aRun(t, wt, "w1-b1")

	var out bytes.Buffer

	keepHTMLReport(context.Background(), "", wt, dir, run, &out)

	if got := readText(t, filepath.Join(main, "e2e_report", "html", "index.html")); got != "the tester's run" {
		t.Fatalf("the main checkout's report: %q", got)
	}

	if _, err := os.Stat(filepath.Join(wt, "e2e_report", htmlReportName)); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("the worktree got a report of its own (%v) — one report for the repo", err)
	}
}

// No Playwright batch (full --skip e2e, an accept-run of story files): nothing merged, the report stays. Interrupted:
// nothing merged, one ⚠ line. Batches but no blob (every one hit its cap): the same.
func TestARunWithNoBlobKeepsTheReport(t *testing.T) {
	for _, tc := range []struct {
		name    string
		ctx     func() context.Context
		batches []string
		blobs   bool
		warn    string
	}{
		{"no batch", context.Background, nil, false, ""},
		{"interrupted", func() context.Context {
			ctx, cancel := context.WithCancel(context.Background())
			cancel()

			return ctx
		}, []string{"b1"}, true, "interrupted"},
		{"no blob", context.Background, []string{"b1", "b2"}, false, "no batch wrote its blob"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			root := t.TempDir()
			reportHolds(t, root, "older-run", nil)

			calls := fakeMerge(t, map[string]string{"index.html": "new"}, nil)

			var blobs []string
			if tc.blobs {
				blobs = tc.batches
			}

			dir, run := aRun(t, root, blobs...)
			run.Batches = tc.batches

			var out bytes.Buffer

			keepHTMLReport(tc.ctx(), "", root, dir, run, &out)

			if *calls != 0 {
				t.Fatalf("merged %d times", *calls)
			}

			if got := readText(t, filepath.Join(reportDir(root), htmlReportName, "index.html")); got != "report of older-run" {
				t.Fatalf("the report changed: %q", got)
			}

			if tc.warn == "" && out.Len() != 0 {
				t.Fatalf("a run with no Playwright batch says: %s", out.String())
			}

			if tc.warn != "" && (!strings.Contains(out.String(), "⚠") || !strings.Contains(out.String(), tc.warn) ||
				!strings.Contains(out.String(), "(run older-run)")) {
				t.Fatalf("want a ⚠ line on %q naming the report kept:\n%s", tc.warn, out.String())
			}

			if got := filesIn(t, filepath.Join(dir, blobFolder)); got != nil {
				t.Fatalf("blobs kept: %v", got)
			}
		})
	}
}

// A batch that wrote no blob (its cap hit) is named in run.txt: the report holds the others only.
func TestRunTxtNamesABatchMissingFromTheReport(t *testing.T) {
	t.Setenv(inRunnerEnv, "")

	root := t.TempDir()

	fakeMerge(t, map[string]string{"index.html": "new"}, nil)
	dir, run := aRun(t, root, "w1-b1", "w2-b1")
	run.Batches = []string{"w1-b1", "w1-b2", "w2-b1"}

	keepHTMLReport(context.Background(), "", root, dir, run, &bytes.Buffer{})

	txt := readText(t, filepath.Join(reportDir(root), htmlReportName, htmlRunFile))
	if !strings.Contains(txt, "missing  w1-b2 — it wrote no blob") || strings.Contains(txt, "missing  w1-b1") ||
		strings.Contains(txt, "missing  w2-b1") {
		t.Fatalf("run.txt:\n%s", txt)
	}
}

// Two runs ending together never mix one folder, and the later swap wins: the second waits on e2e_report/html.lock
// while the first merges.
func TestTwoRunsEndingTogetherNeverMix(t *testing.T) {
	t.Setenv(inRunnerEnv, "")

	oldPoll := htmlLockPoll
	htmlLockPoll = 10 * time.Millisecond

	t.Cleanup(func() { htmlLockPoll = oldPoll })

	root := t.TempDir()
	started, release := make(chan struct{}), make(chan struct{})

	old := mergeBlobs

	t.Cleanup(func() { mergeBlobs = old })

	// files are written with plain calls: this runs on the runs' goroutines, where t.Fatal may not be called
	write := func(dst string, names ...string) error {
		err := os.MkdirAll(dst, 0o755)
		if err != nil {
			return err
		}

		for _, n := range names {
			err = os.WriteFile(filepath.Join(dst, n), []byte(n), 0o644)
			if err != nil {
				return err
			}
		}

		return nil
	}

	mergeBlobs = func(_ context.Context, _, blobs, dst, _ string) error {
		if strings.Contains(blobs, "first") {
			err := write(dst, "a1.txt")
			close(started)
			<-release

			if err != nil {
				return err
			}

			return write(dst, "index.html", "a2.txt")
		}

		return write(dst, "index.html", "b1.txt", "b2.txt")
	}

	runDir := func(name string) string {
		d := filepath.Join(reportDir(root), "level2", name)
		writeTree(t, filepath.Join(d, blobFolder), map[string]string{"b1.zip": "blob"})

		return d
	}

	first, second := runDir("first"), runDir("second")
	run := htmlRun{ID: "x", Kind: "smoke", Batches: []string{"b1"}}

	var wg sync.WaitGroup

	wg.Add(2)

	go func() {
		defer wg.Done()
		keepHTMLReport(context.Background(), "", root, first, run, &bytes.Buffer{})
	}()

	<-started

	go func() {
		defer wg.Done()
		keepHTMLReport(context.Background(), "", root, second, run, &bytes.Buffer{})
	}()

	time.Sleep(300 * time.Millisecond)
	close(release)
	wg.Wait()

	got := strings.Join(filesIn(t, filepath.Join(reportDir(root), htmlReportName)), " ")
	if got != "b1.txt b2.txt index.html run.txt" {
		t.Fatalf("e2e_report/html holds %s — want the second run's report whole (the later swap wins), never a mix", got)
	}
}

// A lock whose holder is gone (a power cut mid-merge) is taken over at once.
func TestADeadRunsLockIsTakenOver(t *testing.T) {
	oldWait := htmlLockWait
	htmlLockWait = 20 * time.Second

	t.Cleanup(func() { htmlLockWait = oldWait })

	rep := t.TempDir()
	writeTree(t, rep, map[string]string{htmlLockName: strconv.Itoa(1 << 30)})

	start := time.Now()

	unlock, err := lockHTMLReport(rep)
	if err != nil {
		t.Fatal(err)
	}

	if time.Since(start) > 5*time.Second {
		t.Fatalf("waited %s on a dead run's lock", time.Since(start))
	}

	if got := readText(t, filepath.Join(rep, htmlLockName)); got != strconv.Itoa(os.Getpid()) {
		t.Fatalf("the lock holds %q, want this process's pid", got)
	}

	unlock()

	if _, err := os.Stat(filepath.Join(rep, htmlLockName)); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("the lock is not released (%v)", err)
	}
}

// A run on the e2e PC merged its report there; what comes back is swapped in here the same way, its run.txt told who
// sent it — and a copy that breaks keeps the last good report.
func TestAReportMergedOnTheOtherPCIsSwappedInHere(t *testing.T) {
	main, wt := worktreeLayout(t, true)
	reportHolds(t, main, "older-run", nil)

	var out bytes.Buffer

	adoptHTMLReport(wt, func(dst string) error {
		_, err := extractTar(tarOf(t, map[string]string{"index.html": "merged on the PC",
			htmlRunFile:      "run      20261128-190000-smoke\nwhere    the e2e PC, in its runner (/work)\n",
			"data/trace.zip": "t"}), dst)

		return err
	}, "TUF-warehouse_revamp_e2e via pdc@192.168.1.100:22", &out)

	html := filepath.Join(main, "e2e_report", htmlReportName)
	if got := strings.Join(filesIn(t, html), " "); got != "data/trace.zip index.html run.txt" {
		t.Fatalf("e2e_report/html holds %s", got)
	}

	txt := readText(t, filepath.Join(html, htmlRunFile))
	if !strings.Contains(txt, "run      20261128-190000-smoke") ||
		!strings.Contains(txt, "sent     from TUF-warehouse_revamp_e2e via pdc@192.168.1.100:22") {
		t.Fatalf("run.txt:\n%s", txt)
	}

	adoptHTMLReport(wt, func(dst string) error {
		_, err := extractTar(tarOf(t, map[string]string{"../escape.html": "x"}), dst)

		return err
	}, "x", &out)

	if got := readText(t, filepath.Join(html, "index.html")); got != "merged on the PC" {
		t.Fatalf("a broken copy replaced the report: %q", got)
	}

	if !strings.Contains(out.String(), "⚠ HTML report not copied back") {
		t.Fatalf("no ⚠ line for the broken copy:\n%s", out.String())
	}
}

// serveSpy stands in for playwright show-report and records what it was asked to serve.
type servedReport struct {
	called bool
	dir    string
	port   int
}

func serveSpy(t *testing.T) *servedReport {
	t.Helper()

	s := &servedReport{}
	old := serveHTMLReport

	t.Cleanup(func() { serveHTMLReport = old })

	serveHTMLReport = func(_ context.Context, _, dir string, port int, _ io.Writer) error {
		s.called, s.dir, s.port = true, dir, port

		return nil
	}

	return s
}

// reportHTML runs `san test report-html <args>` in root, as typed.
func reportHTML(t *testing.T, root string, args ...string) (string, error) {
	t.Helper()

	writeTree(t, root, map[string]string{"go.mod": "module example.com/x\n", "backend/services/.keep": ""})
	t.Chdir(root)

	var out bytes.Buffer

	cmd := &cli.Command{Name: "san", Writer: &out, ErrWriter: &out, Commands: []*cli.Command{testCommand()}}

	err := cmd.Run(t.Context(), append([]string{"san", "test", "report-html"}, args...))

	return out.String(), err
}

func TestReportHTMLWithNoReportSaysSo(t *testing.T) {
	served := serveSpy(t)

	_, err := reportHTML(t, t.TempDir())
	if err == nil || !errors.Is(err, errNoHTMLReport) || !strings.Contains(err.Error(), "e2e_report/html") {
		t.Fatalf("report-html with no report: %v — want it to say there is none yet, and fail", err)
	}

	if served.called {
		t.Fatal("report-html served a report that does not exist")
	}
}

func TestReportHTMLPrintsRunTxtThenServes(t *testing.T) {
	served := serveSpy(t)

	root := t.TempDir()
	reportHolds(t, root, "20261128-180000-smoke", nil)

	out, err := reportHTML(t, root, "--port", "9400")
	if err != nil {
		t.Fatal(err)
	}

	if !strings.Contains(out, "run      20261128-180000-smoke") || !strings.Contains(out, "kind     smoke") {
		t.Fatalf("report-html does not print run.txt first:\n%s", out)
	}

	if !served.called || served.port != 9400 || !strings.EqualFold(served.dir, filepath.Join(root, "e2e_report", "html")) {
		t.Fatalf("served %+v, want e2e_report/html on :9400", served)
	}

	_, err = reportHTML(t, root, "--port", "0")
	if err == nil || !strings.Contains(err.Error(), "--port 0") {
		t.Fatalf("--port 0: %v", err)
	}
}
