package main

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// ONE Playwright HTML report for the repo — the last `san test` run's, whichever run and whoever ran it (backlog #165,
// san-test-keeps-one-html-report-the-last-runs; the owner: "im just need one report, no need per run, it taking much
// space"):
//
//	every batch           --reporter=line,json,blob; its blob <run folder>/blob/<batch>.zip (w1-b2.zip, as its log)
//	the run's end         merge-reports --reporter html of those blobs into e2e_report/html.new/, run.txt in it, then
//	                      swapped in whole: html → html.old, html.new → html, html.old deleted; the blobs deleted
//	where                 the MAIN checkout's e2e_report/html/ (mainCheckout: the tester's worktree writes there too);
//	                      a run on the e2e PC merges there, and its html/ is copied back and swapped in here
//	san test report-html  prints run.txt, then serves the report (playwright show-report: the trace viewer needs http)
//
// Nothing is kept per run. A merge that fails, or a run killed mid-way, leaves the last good html/ (never half of one)
// and never changes the run's own result.

// The installed Playwright's (1.61.1) environment names, read from node_modules/playwright/lib/runner/index.js:
// resolveOutputFile("BLOB") takes PLAYWRIGHT_BLOB_OUTPUT_FILE as the blob's whole path, and then the blob reporter
// removes no folder. With PLAYWRIGHT_BLOB_OUTPUT_DIR (+ _NAME) it EMPTIES that folder first, so each batch would delete
// the blobs of the batches before it. The html reporter writes into PLAYWRIGHT_HTML_OUTPUT_DIR (it empties that folder
// first, so it is html.new, never html); PLAYWRIGHT_HTML_OPEN=never keeps the merge from serving the report and waiting.
const (
	blobOutputFileEnv = "PLAYWRIGHT_BLOB_OUTPUT_FILE"
	htmlOutputDirEnv  = "PLAYWRIGHT_HTML_OUTPUT_DIR"
	htmlOpenEnv       = "PLAYWRIGHT_HTML_OPEN"
)

const (
	htmlReportName = "html"      // e2e_report/html/: the one report
	htmlNewName    = "html.new"  // the merge's output, swapped in once whole
	htmlOldName    = "html.old"  // the report being replaced, for the instant of the swap
	htmlLockName   = "html.lock" // the merge and swap in progress (the holder's pid)
	htmlRunFile    = "run.txt"   // which run the report is, beside its index.html
	blobFolder     = "blob"      // a run folder's blobs, one per batch, deleted at the run's end

	// htmlMergeCap stops a merge that hangs; a full run's blobs merge in well under a minute.
	htmlMergeCap = 10 * time.Minute
	// defaultReportPort is playwright show-report's own default.
	defaultReportPort = 9323
)

// htmlLockPoll is how often a run waits for another run's merge and swap to finish, and htmlLockWait how long at most
// before it takes the lock over (shortened in tests).
var (
	htmlLockPoll = 2 * time.Second
	htmlLockWait = htmlMergeCap + time.Minute
)

// htmlReportDir is THE report's folder for a run from root: the main checkout's e2e_report/html.
func htmlReportDir(root string) string {
	return filepath.Join(reportDir(mainCheckout(root)), htmlReportName)
}

// blobFile is a batch's blob in its run folder: <dir>/blob/<name>.zip, named as its log (b2, w1-b2, w1-rerun1).
func blobFile(dir, name string) string {
	return filepath.Join(dir, blobFolder, name+".zip")
}

// batchReportEnv is a batch's reporter environment: its JSON (read back per spec) and its blob (merged at the run's
// end), both named as the batch's log.
func batchReportEnv(dir, name string) []string {
	jsonPath := filepath.Join(dir, name+".json")

	return []string{
		"PLAYWRIGHT_JSON_OUTPUT_FILE=" + jsonPath,
		"PLAYWRIGHT_JSON_OUTPUT_NAME=" + jsonPath,
		blobOutputFileEnv + "=" + blobFile(dir, name),
	}
}

// playwrightCLI runs a Playwright CLI command (merge-reports, show-report) with node directly, as playwrightArgv runs
// `test`.
func playwrightCLI(frontend string, args ...string) []string {
	cli := filepath.Join(frontend, "node_modules", "@playwright", "test", "cli.js")

	return append([]string{"node", cli}, args...)
}

// htmlRun is what run.txt says of the run whose report it is.
type htmlRun struct {
	ID      string
	Kind    string
	Green   bool
	Stopped string
	Counts  Counts
	// Batches are the Playwright batches the run started (b1, w1-b2, rerun1): one that wrote no blob is named in
	// run.txt as not in the report.
	Batches []string
	missing []string
}

// htmlRunOf is a level-2 or full run's htmlRun, with its verdict.
func htmlRunOf(rec *RunRecord, green bool) htmlRun {
	run := htmlRun{ID: rec.ID, Kind: rec.Kind, Green: green, Stopped: rec.Stopped}

	if rec.E2E != nil {
		run.Counts = rec.E2E.total()

		for _, b := range rec.E2E.Batches {
			run.Batches = append(run.Batches, b.name())
		}
	}

	return run
}

// runTxt is run.txt: which run the report is — id, kind, verdict and counts, commit, when, where.
func runTxt(run htmlRun, root string, now time.Time) string {
	verdict := "GREEN"
	if !run.Green {
		verdict = "RED"
	}

	if run.Stopped != "" {
		verdict = "STOPPED (" + clip(run.Stopped, 200) + ")"
	}

	var b strings.Builder

	fmt.Fprintf(&b, "run      %s\n", run.ID)
	fmt.Fprintf(&b, "kind     %s\n", run.Kind)
	fmt.Fprintf(&b, "result   %s — %s\n", verdict, run.Counts)
	fmt.Fprintf(&b, "commit   %s\n", commitOf(root))
	fmt.Fprintf(&b, "when     %s (merged)\n", now.Format("2006-01-02 15:04:05 -0700"))
	fmt.Fprintf(&b, "where    %s\n", whereRan(root))

	for _, m := range run.missing {
		fmt.Fprintf(&b, "missing  %s — it wrote no blob (its cap hit, or it was killed): not in this report\n", m)
	}

	return b.String()
}

// commitOf names the commit a run tested: HEAD, and how many tracked files differed from it (a live-tree run, or a
// full run's frozen copy of it, tests those too).
func commitOf(root string) string {
	sha, err := gitText(root, "rev-parse", "--short=12", "HEAD")
	if err != nil || sha == "" {
		return "unknown (git rev-parse HEAD failed)"
	}

	dirty, err := gitText(root, "status", "--porcelain", "--untracked-files=no")
	if err == nil && dirty != "" {
		return fmt.Sprintf("%s + %d tracked files changed, not committed", sha, len(strings.Split(dirty, "\n")))
	}

	return sha
}

// whereRan names the machine and the checkout a run ran in.
func whereRan(root string) string {
	if os.Getenv(inRunnerEnv) != "" {
		return "the e2e PC, in its runner (" + filepath.ToSlash(root) + ")"
	}

	host, _ := os.Hostname()
	if host == "" {
		host = "this PC"
	}

	return host + ", " + filepath.ToSlash(root)
}

// keepHTMLReport makes this run's report THE report at the run's end (green, red or cap-hit): the blobs in runDir
// merged (Playwright from frontend: a full run's frozen copy, whose files the report's snippets quote) into the main
// checkout's e2e_report/html.new, run.txt in it, swapped in whole for e2e_report/html. The blobs are deleted either
// way. It never fails the run: what went wrong is one ⚠ line, and the last good report stays.
func keepHTMLReport(ctx context.Context, frontend, root, runDir string, run htmlRun, out io.Writer) {
	blobs := filepath.Join(runDir, blobFolder)

	defer func() { _ = os.RemoveAll(blobs) }()

	// No Playwright batch ran (a full run with --skip e2e, an accept-run of story files): the report stays the last
	// run's that had one.
	if len(run.Batches) == 0 {
		return
	}

	if ctx.Err() != nil {
		fmt.Fprintf(out, "⚠ HTML report: the run was interrupted, nothing merged — e2e_report/html keeps %s\n",
			lastReport(root))

		return
	}

	zips := blobsIn(blobs)
	if len(zips) == 0 {
		fmt.Fprintf(out, "⚠ HTML report: no batch wrote its blob (a cap hit or a kill stops the reporter first) — "+
			"e2e_report/html keeps %s\n", lastReport(root))

		return
	}

	run.missing = missingBlobs(run.Batches, zips)

	err := installHTMLReport(root, func(dst string) error {
		return mergeBlobs(ctx, frontend, blobs, dst, filepath.Join(runDir, "html_merge.log"))
	}, func(dst string) error {
		return os.WriteFile(filepath.Join(dst, htmlRunFile), []byte(runTxt(run, root, time.Now())), 0o644)
	})
	if err != nil {
		fmt.Fprintf(out, "⚠ HTML report not replaced: %v — e2e_report/html keeps %s (the run's result stands)\n", err,
			lastReport(root))

		return
	}

	if os.Getenv(inRunnerEnv) != "" {
		fmt.Fprintf(out, "HTML report: %d batch blobs merged — it travels back with the run's report\n", len(zips))

		return
	}

	fmt.Fprintf(out, "HTML report: %s, this run's (%d batch blobs merged) — open it: go run ./tools/san test "+
		"report-html\n", filepath.ToSlash(htmlReportDir(root)), len(zips))
}

// blobsIn is the blob names (no .zip) in a run's blob folder.
func blobsIn(dir string) []string {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil
	}

	var names []string

	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".zip") {
			names = append(names, strings.TrimSuffix(e.Name(), ".zip"))
		}
	}

	return names
}

// missingBlobs is the batches that wrote no blob.
func missingBlobs(batches, blobs []string) []string {
	have := map[string]bool{}
	for _, b := range blobs {
		have[b] = true
	}

	var missing []string

	for _, b := range batches {
		if !have[b] {
			missing = append(missing, b)
		}
	}

	return missing
}

// mergeBlobs merges the blobs in dir into an HTML report at dst, with the Playwright of frontend's node_modules —
// swapped in tests.
var mergeBlobs = func(ctx context.Context, frontend, blobs, dst, logPath string) error {
	argv := playwrightCLI(frontend, "merge-reports", "--reporter", "html", blobs)
	env := []string{htmlOutputDirEnv + "=" + dst, htmlOpenEnv + "=never"}

	res, err := runCapped(ctx, frontend, argv, env, logPath, htmlMergeCap, nil)
	if err != nil {
		return err
	}

	if res.CapHit {
		return fmt.Errorf("the merge hit its %s cap (%s)", htmlMergeCap, filepath.ToSlash(logPath))
	}

	if res.Exit != 0 {
		return fmt.Errorf("the merge exited %d (%s)", res.Exit, filepath.ToSlash(logPath))
	}

	return nil
}

// installHTMLReport fills e2e_report/html.new (fill: a merge here, or the copy of one merged on the e2e PC), lets
// note write into it, and swaps it in whole for e2e_report/html, all under e2e_report/html.lock, so two runs ending
// together never mix one folder: the later swap wins. A fill that fails, or leaves no index.html, leaves html as it
// was.
func installHTMLReport(root string, fill, note func(dst string) error) error {
	rep := reportDir(mainCheckout(root))

	err := os.MkdirAll(rep, 0o755)
	if err != nil {
		return err
	}

	unlock, err := lockHTMLReport(rep)
	if err != nil {
		return err
	}

	defer unlock()

	cur := filepath.Join(rep, htmlReportName)
	next := filepath.Join(rep, htmlNewName)
	old := filepath.Join(rep, htmlOldName)

	recoverHTMLReport(rep)

	// a killed run's half merge
	err = os.RemoveAll(next)
	if err != nil {
		return err
	}

	err = fill(next)
	if err == nil {
		err = completeHTMLReport(next)
	}

	if err == nil && note != nil {
		err = note(next)
	}

	if err != nil {
		_ = os.RemoveAll(next)

		return err
	}

	err = os.RemoveAll(old)
	if err != nil {
		_ = os.RemoveAll(next)

		return err
	}

	_, err = os.Stat(cur)
	if err == nil {
		err = os.Rename(cur, old)
		if err != nil {
			_ = os.RemoveAll(next)

			return fmt.Errorf("moving the last report aside: %w", err)
		}
	}

	err = os.Rename(next, cur)
	if err != nil {
		_ = os.Rename(old, cur)
		_ = os.RemoveAll(next)

		return fmt.Errorf("swapping the new report in: %w", err)
	}

	_ = os.RemoveAll(old)

	return nil
}

// completeHTMLReport says whether a merged folder is a whole report: its index.html written.
func completeHTMLReport(dir string) error {
	info, err := os.Stat(filepath.Join(dir, "index.html"))
	if err != nil || info.IsDir() || info.Size() == 0 {
		return errors.New("the merge left no index.html")
	}

	return nil
}

// recoverHTMLReport puts the last good report back when a swap was killed between its two renames (html moved aside,
// the new one not yet in): html.old is that report.
func recoverHTMLReport(rep string) {
	cur := filepath.Join(rep, htmlReportName)
	old := filepath.Join(rep, htmlOldName)

	_, err := os.Stat(cur)
	if !errors.Is(err, fs.ErrNotExist) {
		return
	}

	_, err = os.Stat(filepath.Join(old, "index.html"))
	if err == nil {
		_ = os.Rename(old, cur)
	}
}

// lockHTMLReport takes e2e_report/html.lock (the holder's pid), waiting while a live holder merges and swaps; a lock
// whose holder is gone, or older than a merge may take, is taken over. The returned func releases it.
func lockHTMLReport(rep string) (func(), error) {
	path := filepath.Join(rep, htmlLockName)
	deadline := time.Now().Add(htmlLockWait)

	for {
		f, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o644)
		if err == nil {
			_, _ = fmt.Fprintf(f, "%d", os.Getpid())
			_ = f.Close()

			return func() { _ = os.Remove(path) }, nil
		}

		if !errors.Is(err, fs.ErrExist) {
			return nil, err
		}

		if htmlLockStale(path) || time.Now().After(deadline) {
			_ = os.Remove(path)

			continue
		}

		time.Sleep(htmlLockPoll)
	}
}

// htmlLockStale says whether the lock's holder is gone: its pid not running (a lock with no pid yet is its holder's
// first instant, unless it stays empty).
func htmlLockStale(path string) bool {
	b, err := os.ReadFile(path)
	if err != nil {
		return errors.Is(err, fs.ErrNotExist)
	}

	pid, err := strconv.Atoi(strings.TrimSpace(string(b)))
	if err != nil {
		info, err := os.Stat(path)

		return err == nil && time.Since(info.ModTime()) > time.Minute
	}

	// this process's own lock (another run in it, as in tests) is live by definition
	if pid == os.Getpid() {
		return false
	}

	return !pidAlive(pid)
}

// lastReport names the report e2e_report/html holds now, for a ⚠ line: "the last good report (run …)".
func lastReport(root string) string {
	id := htmlReportRun(htmlReportDir(root))
	if id == "" {
		return "what it held (no report yet, or none with a run.txt)"
	}

	return "the last good report (run " + id + ")"
}

// htmlReportRun is the run id a report's run.txt names, "" when it has none.
func htmlReportRun(dir string) string {
	f, err := os.Open(filepath.Join(dir, htmlRunFile))
	if err != nil {
		return ""
	}

	defer func() { _ = f.Close() }()

	sc := bufio.NewScanner(f)
	for sc.Scan() {
		k, v, _ := strings.Cut(strings.TrimSpace(sc.Text()), " ")
		if k == "run" {
			return strings.TrimSpace(v)
		}
	}

	return ""
}

// adoptHTMLReport swaps in a report merged elsewhere (the e2e PC's, copied into html.new by fill), its run.txt told
// where it came back from; a ⚠ line when it cannot, the last good report kept.
func adoptHTMLReport(root string, fill func(dst string) error, from string, out io.Writer) {
	err := installHTMLReport(root, fill, func(dst string) error {
		f, err := os.OpenFile(filepath.Join(dst, htmlRunFile), os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
		if err != nil {
			return err
		}

		_, err = fmt.Fprintf(f, "sent     from %s, copied back %s\n", from, time.Now().Format("2006-01-02 15:04:05 -0700"))
		if err != nil {
			_ = f.Close()

			return err
		}

		return f.Close()
	})
	if err != nil {
		fmt.Fprintf(out, "⚠ HTML report not copied back: %v — e2e_report/html keeps %s\n", err, lastReport(root))

		return
	}

	fmt.Fprintf(out, "HTML report: %s, this run's (merged on the other PC) — open it: go run ./tools/san test "+
		"report-html\n", filepath.ToSlash(htmlReportDir(root)))
}

// errNoHTMLReport is report-html's answer before any run merged one.
var errNoHTMLReport = errors.New("no HTML report yet")

// openHTMLReport is `san test report-html`: which run the one report is (its run.txt), then the report served until
// Ctrl+C. No report yet is an error (exit 1).
func openHTMLReport(ctx context.Context, root string, port int, out io.Writer) error {
	if port < 1 || port > 65535 {
		return fmt.Errorf("--port %d: want 1 to 65535", port)
	}

	dir := htmlReportDir(root)

	// A swap killed between its two renames leaves the last good report as html.old: read it there.
	shown := dir

	_, err := os.Stat(filepath.Join(dir, "index.html"))
	if errors.Is(err, fs.ErrNotExist) {
		old := filepath.Join(filepath.Dir(dir), htmlOldName)

		_, oldErr := os.Stat(filepath.Join(old, "index.html"))
		if oldErr == nil {
			shown, err = old, nil
		}
	}

	if errors.Is(err, fs.ErrNotExist) {
		return fmt.Errorf("%w: %s has none — the next san test smoke, affected --run, full or accept-run writes it",
			errNoHTMLReport, filepath.ToSlash(dir))
	}

	if err != nil {
		return err
	}

	txt, err := os.ReadFile(filepath.Join(shown, htmlRunFile))
	if err != nil {
		fmt.Fprintf(out, "(no %s beside it: which run it is was not recorded)\n", htmlRunFile)
	} else {
		_, _ = out.Write(txt)
	}

	fmt.Fprintf(out, "\n→ serving %s on http://localhost:%d (Ctrl+C stops it)\n", filepath.ToSlash(shown), port)

	return serveHTMLReport(ctx, filepath.Join(root, "frontend"), shown, port, out)
}

// serveHTMLReport runs playwright show-report on dir until ctx ends (Ctrl+C); it opens the browser itself — swapped in
// tests.
var serveHTMLReport = func(ctx context.Context, frontend, dir string, port int, out io.Writer) error {
	argv := playwrightCLI(frontend, "show-report", dir, "--port", strconv.Itoa(port))

	cmd := exec.CommandContext(ctx, argv[0], argv[1:]...)
	cmd.Dir = frontend
	cmd.Stdin = os.Stdin
	cmd.Stdout = out
	cmd.Stderr = out

	err := cmd.Run()
	if ctx.Err() != nil {
		return nil
	}

	return err
}
