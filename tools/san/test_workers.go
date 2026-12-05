package main

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// PARALLEL WORKERS for the full e2e (`san test full --workers N`, backlog #51 — the "afterwards" of
// the-full-e2e-waits-for-a-measured-yes). The suite used to run name-ordered on ONE test database in ten batches,
// ~33–35 min. Now N workers run at once, each a whole Playwright run of its own with its OWN of everything a run
// touches — so no worker can see, reset or be pushed another's data:
//
//	database   warehouse_test_w1 …, each batch's a fresh CLONE of warehouse_test_tpl, which is migrated and seeded
//	           once per run (templateSteps — the steps e2e/global-setup.ts runs, against the template)
//	ports      API 8181…, UI 5181… — a port another program holds is skipped, never killed
//	events     the Pub/Sub emulator project warehouse-e2e-w1 …, its push subscriptions pointed at the worker's own API
//	the rest   its run lock (.e2e-lock.w1), output folder (test-results/w1), Vite cache (node_modules/.vite-e2e-w1)
//
// The specs are shared out LONGEST FIRST (each to the worker with the least work so far) by the per-spec times the
// last full runs recorded (e2e_report/runs/*/run.json), an old e2e_batches.sh summary.txt (--times), or the spec's
// test count. Inside a worker they still run in NAME order, in batches of up to six on one database each — so every
// "named to sort after orders.spec.ts" rule still holds there. Specs that must share ONE database (one reads what an
// earlier one wrote) are listed in frontend/e2e/coupled.txt and travel as one unit: same worker, same batch, in order.
//
// N=1 by default — the owner's call (the-full-e2e-runs-on-one-worker, 2026-11-14): three workers made the machine's CPU
// heavy while he works. 3 still fits it (measured 2026-11-14, docs/tools/san.md#test-full: 31.8 GB RAM, ~18.7 GB free
// idle; 8 cores / 16 threads; one worker — Go API + Vite + Chromium + Playwright — peaks at about 1.5 GB): pass
// --workers 3 for a run he asks to be fast.
//
// ONE worker is still a worker: warehouse_test_w1 cloned per batch, :8181/:5181, warehouse-e2e-w1, .e2e-lock.w1 — so a
// full run shares nothing with the live tree's own runs (warehouse_test, :8081/:5175) and development goes on beside
// it. Its batches are the single-database ones it always had (planBatches: name order, six a batch, the restock family
// together); only where each batch runs changed — and since #75 each batch's cap is three
// times its estimate, at least its old fixed cap (estimatedCap); beside N > 3 workers N times (#269, capHeadroomFor).

// THE CAP IS PER PLACE (backlog #164, workflow_decision.md#e2e-runs-locally-or-on-another-pc, owner 2026-11-28: "B"):
// development.yaml's worker_test, and --workers, are checked against the cap of the place the workers run (workerCap).
const (
	defaultWorkers = 1
	// maxLocalWorkers is THIS machine's cap — local.worker_test and a local `san test full --workers N`: the owner works
	// on it beside the run and 3 is the most measured on it (above); 6 × ~1.5 GB still leaves room in its ~18.7 GB free.
	maxLocalWorkers = 6
	// maxRemoteWorkers is the e2e PC's cap — ssh.worker_test, and the --workers its own san is handed in the runner:
	// nobody works on that PC, so its count is the owner's (10 since 2026-11-28). 16 is a typo guard well above that,
	// not a measured limit; the e2e PC's ports (workerPortSpan) and Postgres connections are what 10 there needs
	// (docs/tools/san.md#workers-on-the-e2e-pc).
	maxRemoteWorkers = 16
	// maxTimedWorkers is the most workers whose spec times plan as they are (÷ parallelSlowdown past one): a run on
	// more shares the CPU too thinly for that, so its times plan only ÷ a slowdown measured at its count (#271,
	// measuredSlowdowns) — and not at all on a count none is measured for.
	maxTimedWorkers = 3

	templateDB       = "warehouse_test_tpl"
	workerAPIPortMin = 8181
	workerUIPortMin  = 5181
	workerPortSpan   = 40 // how far past the first port a worker's port is looked for

	// batchOverhead is what a worker's batch costs beside its tests: the clone, the topics, the API and Vite starting
	// (Vite's cache cold in a fresh copy), the sign-in saved, the teardown — 30–34 s on the 3-worker subset run of
	// 2026-11-14.
	batchOverhead = 32 * time.Second
	// singleBatchOverhead is the same for a single-run batch, which migrates instead of cloning: the 2026-11-13 run's
	// ten batches took 2063 s, their tests about 1810 s.
	singleBatchOverhead = 25 * time.Second
	// templateCost is migrating and seeding the template once per run — 15 s measured on 2026-11-14; 30–37 s on
	// 2026-11-30 (#170) in a run's fresh copy, where the first `go run` compiles the main module (18–22 s) and
	// region_service's 00003 puts the whole country into every migrate up-all (#153, ~4.5 s); 11–13 s on the live
	// tree (--isolated); 8 s on the e2e PC, whose copy and Go cache stay put.
	templateCost = 45 * time.Second
	// secsPerTest is a test's time when nothing better is known (the 2026-11-13 run: ~2000 s over ~313 tests).
	secsPerTest = 6.5
	// parallelSlowdown is how much slower a spec runs beside the other workers than alone (CPU shared): ×1.1 over the
	// 3-worker subset run of 2026-11-14 (orders.spec.ts ×1.02, the small specs ×1.3 — their first test also warms
	// Vite's cold cache).
	parallelSlowdown = 1.2
	// workerBatchCapMin is a worker batch's least cap; a longer estimate gets max(3, workers) times its estimate.
	workerBatchCapMin = batchCap
)

// workerSlowdown is how much longer a spec takes beside Workers workers than alone on this machine's one worker —
// with the browsers hidden (Headless) and shown on the screen (Headed: development.yaml's headless: false).
type workerSlowdown struct {
	Workers  int
	Headless float64
	Headed   float64
}

// measuredSlowdowns are the slowdowns MEASURED beside more than maxTimedWorkers workers — the one table
// docs/tools/san.md's *time* row cites (#271). A run on one of these counts feeds the recorded spec times with each
// spec's time divided by its figure (recordedTimes), so the tester's full runs on the e2e PC keep the plan's times
// fresh. Measured for #168 on the e2e PC, the tester's runs of 2026-11-28/29 against this machine's one-worker times of
// the same specs: 6 workers a spec ×1.8 headless (p90 ×2.1), ×2.3 headed. One worker there ran ×0.91 — not applied: a
// run on up to maxTimedWorkers keeps its rule (specSlowdown), and a run.json does not say which PC timed it.
//
// A count not listed is SKIPPED, never interpolated: between 3 (this machine, headless) and 6 (the e2e PC) a line would
// join two places and two screens; past 6 nothing is measured (8 workers' ×3.95 is the worst batch against its
// estimate, not a spec's slowdown); and a guessed figure would replace an older measured record of the same spec, as
// the newest run wins. A new count is measured the #168 way before it is added here.
var measuredSlowdowns = []workerSlowdown{
	{Workers: 6, Headless: 1.8, Headed: 2.3},
}

// specSlowdown is what a run's spec times are divided by before they plan: 1 on one worker, parallelSlowdown on up to
// maxTimedWorkers, else the measured figure for its count and screen (measuredSlowdowns) — false when none is measured,
// and the run is skipped.
func specSlowdown(workers int, headed bool) (float64, bool) {
	switch {
	case workers <= 1:
		return 1, true
	case workers <= maxTimedWorkers:
		return parallelSlowdown, true
	}

	for _, m := range measuredSlowdowns {
		if m.Workers != workers {
			continue
		}

		if headed {
			return m.Headed, true
		}

		return m.Headless, true
	}

	return 0, false
}

// runSlowdown is specSlowdown for a recorded run in dir: its worker count, and whether its browsers were shown —
// past maxTimedWorkers only, where the two differ (runHeaded).
func runSlowdown(dir string, rec *RunRecord) (float64, bool) {
	n := len(rec.Workers)

	return specSlowdown(n, n > maxTimedWorkers && runHeaded(dir, rec))
}

// runHeaded says whether a recorded run showed its browsers: its run.json (since #271), else the remote.json it came
// back from the e2e PC with (a run before #271 recorded it only there).
func runHeaded(dir string, rec *RunRecord) bool {
	if rec.Headed {
		return true
	}

	rr, err := remoteRunOf(dir)

	return err == nil && rr != nil && rr.Headed
}

// specUnit is what is placed on a worker: one spec, or the coupled specs that must share one database, name-ordered.
type specUnit struct {
	Specs []string
	Secs  float64
}

func (u specUnit) name() string {
	return strings.Join(u.Specs, "+")
}

// e2eWorker is one worker of a parallel run: where it lives, and what it runs.
type e2eWorker struct {
	Name    string     `json:"name"`
	DB      string     `json:"db"`
	APIPort int        `json:"api_port"`
	UIPort  int        `json:"ui_port"`
	Project string     `json:"pubsub_project"`
	Units   []specUnit `json:"-"`
	Batches [][]string `json:"batches"`
	// BatchSecs is each batch's estimated test time, before the batch overhead and the parallel slowdown.
	BatchSecs []float64 `json:"batch_secs"`
	Secs      int       `json:"secs,omitempty"` // how long it actually took
}

// estimate is the worker's wall time: its batches' tests (slowed by the workers beside it) plus each batch's overhead.
func (w *e2eWorker) estimate(workers int) time.Duration {
	slow := 1.0
	if workers > 1 {
		slow = parallelSlowdown
	}

	var secs float64
	for _, s := range w.BatchSecs {
		secs += s * slow
	}

	return time.Duration(secs*float64(time.Second)) + time.Duration(len(w.Batches))*batchOverhead
}

// batchSecs is batch i's estimated test time (0 when the worker carries no estimate for it — an --isolated seat).
func (w *e2eWorker) batchSecs(i int) float64 {
	if i < len(w.BatchSecs) {
		return w.BatchSecs[i]
	}

	return 0
}

// env is the environment that makes a Playwright run this worker (frontend/e2e/env.ts reads it).
func (w *e2eWorker) env() []string {
	return []string{
		"E2E_WORKER=" + w.Name,
		"E2E_API_PORT=" + strconv.Itoa(w.APIPort),
		"E2E_UI_PORT=" + strconv.Itoa(w.UIPort),
		"E2E_DB_NAME=" + w.DB,
		"E2E_DB_TEMPLATE=" + templateDB,
		"E2E_PUBSUB_PROJECT=" + w.Project,
		// The single run's CI overrides would send every worker to one address: each worker binds its own port —
		// on loopback, except in the remote runner (SAN_E2E_BIND_HOST, backlog #154).
		"E2E_API_ADDR=" + workerBindHost() + ":" + strconv.Itoa(w.APIPort),
		"E2E_PUSH_BASE_URL=http://host.docker.internal:" + strconv.Itoa(w.APIPort),
		playwrightCacheEnv + "=" + playwrightCacheDir(w.Name),
	}
}

// playwrightCacheEnv names the folder Playwright 1.61 keeps its transform cache in — the TypeScript it compiled, one
// file per source file (node_modules/playwright/lib/common/index.js and lib/transform/esmLoader.js: `cacheDir =
// process.env.PWTEST_CACHE_DIR || <os temp>/playwright-transform-cache-<uid>`).
const playwrightCacheEnv = "PWTEST_CACHE_DIR"

// playwrightCacheDir is a worker's OWN transform cache (backlog #269). With one cache for all, the workers that start
// together on one copy compile e2e/global-setup.ts at the same moment, and Playwright writes an entry in place — it
// removes the old one, then truncates and writes — while another worker reads it: a reader that lands between the
// truncate and the write gets an EMPTY module, and the batch dies in 2–3 s with 0 tests (`e2e/global-setup.ts: file
// must export a single function.`, w4 of the e2e PC's runs 20261204-220023 and -231012). Reproduced with a widened
// write: 17 of 154 runs sharing one cache died so, none with a cache each. The folder is a worker's alone — one batch
// at a time on it, its run lock (.e2e-lock.w1) says so; entries are keyed by the file's absolute path, so another
// checkout's w1 never reads them.
func playwrightCacheDir(worker string) string {
	return filepath.Join(os.TempDir(), "san-playwright-cache", worker)
}

// workerBindHost is the address a worker's API binds: loopback, or SAN_E2E_BIND_HOST — 0.0.0.0 in the remote runner,
// where the Pub/Sub emulator's container pushes to the host's bridge address, which Linux never routes to loopback.
func workerBindHost() string {
	h := strings.TrimSpace(os.Getenv(bindHostEnv))
	if h == "" {
		return "localhost"
	}

	return h
}

// ── per-spec times ─────────────────────────────────────────────────────────────────────────────────

// specTime is what one spec is expected to take, and where that came from.
type specTime struct {
	Secs   float64
	Source string // "run <id>", "summary.txt", "restock.spec.ts's rate", "N tests"
}

var testCallRe = regexp.MustCompile("(?m)(?:^|[^.\\w])test(?:\\.(?:fail|skip|only|fixme))?\\(\\s*[\"'`]")

// countTests is how many tests a spec file declares by its test( calls — an undercount where a loop declares one
// test per role; testCounts asks Playwright instead and keeps this only as the fallback.
func countTests(frontend, spec string) int {
	b, err := os.ReadFile(filepath.Join(frontend, "e2e", spec))
	if err != nil {
		return 0
	}

	return len(testCallRe.FindAllIndex(b, -1))
}

// recordedTime is one spec's time as a run recorded it, with how many tests it had then.
type recordedTime struct {
	Secs   float64
	Tests  int
	Source string
	Run    string // the run's id (its stamp, so newer sorts later); "" for an old summary.txt
}

// recordedTimes reads the per-spec times of the recorded full runs, newest first (a spec keeps its newest) — whatever
// its worker count, as long as a slowdown is known for it (runSlowdown): a newer run on 6 workers replaces an older
// record on one, and the other way round.
func recordedTimes(rep string) map[string]recordedTime {
	out := map[string]recordedTime{}

	entries, err := os.ReadDir(filepath.Join(rep, "runs"))
	if err != nil {
		return out
	}

	sort.Slice(entries, func(i, j int) bool { return entries[i].Name() > entries[j].Name() })

	for _, e := range entries {
		dir := filepath.Join(rep, "runs", e.Name())

		rec, err := readRun(filepath.Join(dir, "run.json"))
		if err != nil || rec.E2E == nil {
			continue
		}

		// A parallel run's times carry its CPU sharing: divided out here, the estimate adds it back for the run it
		// plans. Past maxTimedWorkers only by a slowdown measured at that count (five workers ran the restock specs
		// about twice as slow, 2026-11-14; six on the e2e PC a spec ×1.8): a count none is measured for is skipped.
		slow, ok := runSlowdown(dir, rec)
		if !ok {
			continue
		}

		src := "run " + rec.ID
		if len(rec.Workers) > maxTimedWorkers {
			src = fmt.Sprintf("run %s (%d workers, ÷%.1f)", rec.ID, len(rec.Workers), slow)
		}

		for name, s := range rec.E2E.Specs {
			tests := s.Passed + s.Failed + s.Flaky + s.Skipped
			if _, seen := out[name]; seen || tests == 0 || s.Secs <= 0 {
				continue
			}

			out[name] = recordedTime{Secs: s.Secs / slow, Tests: tests, Source: src, Run: rec.ID}
		}
	}

	return out
}

var (
	summaryBatchRe = regexp.MustCompile(`^b(\d+) exit=\S+ secs=(\d+) specs=\s*(.*)$`)
	logTestRe      = regexp.MustCompile(`^\[\d+/\d+\] \[chromium\] › e2e[\\/](\S+\.spec\.ts):`)
)

// summaryTimes reads an old e2e_batches.sh summary.txt: each batch's seconds, shared among its specs by the tests
// each ran (counted from the b<N>.log beside it, else from the spec file), after the batch's own overhead.
func summaryTimes(path, frontend string) (map[string]recordedTime, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}

	defer func() { _ = f.Close() }()

	out := map[string]recordedTime{}
	sc := bufio.NewScanner(f)

	for sc.Scan() {
		m := summaryBatchRe.FindStringSubmatch(strings.TrimSpace(sc.Text()))
		if m == nil {
			continue
		}

		secs, _ := strconv.Atoi(m[2])
		specs := strings.Fields(m[3])
		tests := testsInLog(filepath.Join(filepath.Dir(path), "b"+m[1]+".log"))

		total := 0

		for _, s := range specs {
			if tests[s] == 0 {
				tests[s] = countTests(frontend, s)
			}

			total += tests[s]
		}

		run := math.Max(float64(secs)-singleBatchOverhead.Seconds(), float64(secs)/2)

		// No log and no file to count tests in: an even share, its test count unknown (so never scaled).
		if total == 0 {
			for _, s := range specs {
				out[s] = recordedTime{Secs: run / float64(len(specs)), Source: "summary.txt"}
			}

			continue
		}

		for _, s := range specs {
			out[s] = recordedTime{Secs: run * float64(tests[s]) / float64(total), Tests: tests[s], Source: "summary.txt"}
		}
	}

	return out, sc.Err()
}

// testsInLog counts the tests a Playwright line-reporter log ran, per spec.
func testsInLog(path string) map[string]int {
	out := map[string]int{}

	b, err := os.ReadFile(path)
	if err != nil {
		return out
	}

	for _, line := range strings.Split(string(b), "\n") {
		m := logTestRe.FindStringSubmatch(strings.TrimSpace(line))
		if m != nil {
			out[specKey(m[1])]++
		}
	}

	return out
}

var listLineRe = regexp.MustCompile(`^\s*\[chromium\] › (\S+\.spec\.ts):\d+:\d+ › `)

// testCounts asks Playwright how many tests each spec holds (`--list` starts no server and runs no setup); a spec
// it cannot tell (Playwright failed) falls back to its test( calls. A --list line names the file by its path under
// e2e/, with the OS's separator — read as the spec's key (specKey).
func testCounts(ctx context.Context, frontend string, specs []string) map[string]int {
	out := map[string]int{}

	logPath := filepath.Join(os.TempDir(), fmt.Sprintf("san_list_%d.log", os.Getpid()))
	defer func() { _ = os.Remove(logPath) }()

	res, err := runCapped(ctx, frontend, playwrightArgv(frontend, "--list"), nil, logPath, 2*time.Minute, nil)
	if err == nil && res.Exit == 0 {
		b, _ := os.ReadFile(logPath)
		out = listedCounts(string(b))
	}

	for _, s := range specs {
		if out[s] == 0 {
			out[s] = countTests(frontend, s)
		}
	}

	return out
}

// listedCounts counts a `--list` output's tests per spec key.
func listedCounts(list string) map[string]int {
	out := map[string]int{}

	for _, line := range strings.Split(list, "\n") {
		m := listLineRe.FindStringSubmatch(strings.TrimRight(line, "\r"))
		if m != nil {
			out[specKey(m[1])]++
		}
	}

	return out
}

// estimateSpecTimes says how long each spec takes: the newest recorded run (on up to maxTimedWorkers workers, or more
// through a measured slowdown — recordedTimes), else an old summary.txt (--times), else the record of a path the spec
// had — git's rename, else its file name in another folder (withMovedRecords, #220) —, else the per-test rate of the
// spec its name says it was split from (restock_x.spec.ts ← restock.spec.ts), else the per-test rate of the spec(s)
// deleted in the commit that added it (a split git did not pair, splitRecords, #271), else its test count. A recorded
// time is scaled by the tests the file holds NOW (counts) when they differ (a spec that grew or was split).
func estimateSpecTimes(root string, specs []string, timesFile string, counts map[string]int) (map[string]specTime, error) {
	frontend := filepath.Join(root, "frontend")
	rec := recordedTimes(reportDir(root))
	sum := map[string]recordedTime{}

	if timesFile != "" {
		var err error

		sum, err = summaryTimes(timesFile, frontend)
		if err != nil {
			return nil, fmt.Errorf("--times %s: %w", timesFile, err)
		}

		for k, v := range sum {
			if _, ok := rec[k]; !ok {
				rec[k] = v
			}
		}
	}

	recorded := rec // as the runs keep them: the paths the deleted specs had (splitRecords)
	rec = withMovedRecords(root, specs, rec)

	out := map[string]specTime{}
	tests := map[string]int{}

	var unsplit []string // no record and no parent: read from the commit that added each (splitRecords)

	for _, s := range specs {
		n, known := counts[s]
		if !known {
			n = countTests(frontend, s)
		}

		tests[s] = n

		r, ok := rec[s]
		if ok {
			out[s] = scaledTime(r, n)

			continue
		}

		if parent, pr, found := parentRate(s, counts, rec, sum); found && n > 0 {
			out[s] = specTime{Secs: pr * float64(n), Source: fmt.Sprintf("%d tests at %s's rate", n, parent)}

			continue
		}

		unsplit = append(unsplit, s)
	}

	split := splitRecords(root, unsplit, recorded)

	for _, s := range unsplit {
		r, ok := split[s]
		if ok {
			out[s] = scaledTime(r, tests[s])

			continue
		}

		n := tests[s]
		if n == 0 {
			n = 1
		}

		out[s] = specTime{Secs: secsPerTest * float64(n), Source: fmt.Sprintf("%d tests × %.1fs", n, secsPerTest)}
	}

	return out, nil
}

// scaledTime is a record's time for a spec holding tests tests now: scaled from the tests it had when it differs.
func scaledTime(r recordedTime, tests int) specTime {
	if r.Tests == tests || r.Tests == 0 || tests == 0 {
		return specTime{Secs: r.Secs, Source: r.Source}
	}

	return specTime{Secs: r.Secs * float64(tests) / float64(r.Tests), Source: fmt.Sprintf("%s, scaled %d→%d tests",
		r.Source, r.Tests, tests)}
}

// parentRate finds the spec a split file came from (restock_x.spec.ts ← restock.spec.ts, in the same folder) and its
// seconds per test — from a record of the parent BEFORE the split (more tests than it holds now: the whole file's
// rate), else any record.
func parentRate(spec string, counts map[string]int, sources ...map[string]recordedTime) (string, float64, bool) {
	for _, parent := range splitParents(spec) {
		var fallback *recordedTime

		for _, src := range sources {
			r, ok := src[parent]
			if !ok || r.Tests == 0 {
				continue
			}

			if r.Tests > counts[parent] {
				return parent, r.Secs / float64(r.Tests), true
			}

			if fallback == nil {
				fallback = &r
			}
		}

		if fallback != nil {
			return parent, fallback.Secs / float64(fallback.Tests), true
		}
	}

	return "", 0, false
}

// ── coupled specs ─────────────────────────────────────────────────────────────────────────────────

// readCoupled reads frontend/e2e/coupled.txt: one group per line, the specs that must share ONE database
// (name-ordered, one worker, one batch), each named by its path under e2e/; `#` starts a comment. A missing file is no
// groups; a line naming a spec by a path it no longer has is refused.
func readCoupled(root string) ([][]string, error) {
	f, err := os.Open(filepath.Join(root, "frontend", "e2e", "coupled.txt"))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}

	if err != nil {
		return nil, err
	}

	defer func() { _ = f.Close() }()

	groups, lines, err := parseCoupledLines(f)
	if err != nil {
		return nil, err
	}

	if len(groups) == 0 {
		return groups, nil
	}

	specs, err := specFiles(filepath.Join(root, "frontend"))
	if err != nil {
		return nil, err
	}

	var refs []runListRef

	for i, g := range groups {
		for _, s := range g {
			refs = append(refs, runListRef{Line: lines[i], Spec: s})
		}
	}

	err = refuseMovedSpecs("coupled.txt", refs, specs)
	if err != nil {
		return nil, err
	}

	return groups, nil
}

func parseCoupled(r io.Reader) ([][]string, error) {
	groups, _, err := parseCoupledLines(r)

	return groups, err
}

// parseCoupledLines is parseCoupled with each group's line.
func parseCoupledLines(r io.Reader) ([][]string, []int, error) {
	var groups [][]string

	var lines []int

	seen := map[string]int{}
	sc := bufio.NewScanner(r)
	n := 0

	for sc.Scan() {
		n++

		line, _, _ := strings.Cut(sc.Text(), "#")

		specs := strings.Fields(line)
		if len(specs) == 0 {
			continue
		}

		if len(specs) == 1 {
			return nil, nil, fmt.Errorf("coupled.txt line %d: a group needs two specs or more, got %q", n, specs[0])
		}

		for _, s := range specs {
			if !strings.HasSuffix(s, ".spec.ts") {
				return nil, nil, fmt.Errorf("coupled.txt line %d: %q is not a spec file", n, s)
			}

			if prev, dup := seen[s]; dup {
				return nil, nil, fmt.Errorf("coupled.txt line %d: %s is already in the group of line %d — merge the two lines",
					n, s, prev)
			}

			seen[s] = n
		}

		groups = append(groups, specs)
		lines = append(lines, n)
	}

	return groups, lines, sc.Err()
}

// groupUnits makes the units to place: each coupled group whose specs are in the run as one unit (its specs that are
// not in the run are left out), every other spec on its own.
func groupUnits(specs []string, coupled [][]string, times map[string]specTime) []specUnit {
	in := map[string]bool{}
	for _, s := range specs {
		in[s] = true
	}

	placed := map[string]bool{}

	var units []specUnit

	for _, g := range coupled {
		var u specUnit

		for _, s := range g {
			if in[s] && !placed[s] {
				u.Specs = append(u.Specs, s)
				u.Secs += times[s].Secs
				placed[s] = true
			}
		}

		if len(u.Specs) > 0 {
			sortSpecs(u.Specs)
			units = append(units, u)
		}
	}

	for _, s := range specs {
		if !placed[s] {
			units = append(units, specUnit{Specs: []string{s}, Secs: times[s].Secs})
			placed[s] = true
		}
	}

	return units
}

// assignWorkers shares the units out longest first, each to the worker with the least work so far (ties: the
// lower worker) — the classic LPT schedule, within 4/3 of the best possible. Each worker's units come back in name
// order, as they will run.
func assignWorkers(units []specUnit, n int) [][]specUnit {
	if n < 1 {
		n = 1
	}

	order := append([]specUnit(nil), units...)
	sort.SliceStable(order, func(i, j int) bool {
		if order[i].Secs != order[j].Secs {
			return order[i].Secs > order[j].Secs
		}

		return specLess(order[i].name(), order[j].name())
	})

	out := make([][]specUnit, n)
	load := make([]float64, n)

	for _, u := range order {
		best := 0

		for w := 1; w < n; w++ {
			if load[w] < load[best] {
				best = w
			}
		}

		out[best] = append(out[best], u)
		load[best] += u.Secs + batchOverhead.Seconds()/batchSize
	}

	for _, us := range out {
		sort.Slice(us, func(i, j int) bool { return specLess(us[i].Specs[0], us[j].Specs[0]) })
	}

	return out
}

// workerBatches cuts one worker's units, in run order, into batches of up to size specs — a unit is never cut. Each
// batch is one Playwright run on one fresh clone of the template.
func workerBatches(units []specUnit, size int) ([][]string, []float64) {
	var batches [][]string

	var secs []float64

	var cur []string

	var curSecs float64

	flush := func() {
		if len(cur) > 0 {
			batches = append(batches, cur)
			secs = append(secs, curSecs)
		}

		cur, curSecs = nil, 0
	}

	for _, u := range units {
		if len(cur)+len(u.Specs) > size {
			flush()
		}

		cur = append(cur, u.Specs...)
		curSecs += u.Secs
	}

	flush()

	return batches, secs
}

// ── the plan ──────────────────────────────────────────────────────────────────────────────────────

// workerPlan is how a parallel e2e will run.
type workerPlan struct {
	Workers []*e2eWorker
	Times   map[string]specTime
	Coupled [][]string
	Skipped []string // ports passed over because another program holds them
}

// wall is the e2e part's estimated wall time: the template once, then the slowest worker.
func (p *workerPlan) wall() time.Duration {
	var longest time.Duration

	for _, w := range p.Workers {
		e := w.estimate(len(p.Workers))
		if e > longest {
			longest = e
		}
	}

	return templateCost + longest
}

// singleWall is the same specs' estimated wall time on one worker — the single-database batches (--workers 1).
func (p *workerPlan) singleWall(specs []string) time.Duration {
	var secs float64

	for _, s := range specs {
		secs += p.Times[s].Secs
	}

	// The template once, then each batch pays its own start: the clone, the servers, the sign-in, the teardown.
	batches := planBatches(specs, batchSize)

	return templateCost + time.Duration(secs*float64(time.Second)) + time.Duration(len(batches))*batchOverhead
}

// portBusy says whether a program that is not this checkout's e2e holds a port (nil: anything listening).
type portBusy func(port int) bool

// workerCap is the most e2e workers a place takes: the e2e PC (e2eSSH) its maxRemoteWorkers, this machine
// (e2eLocal, or no place named) its maxLocalWorkers.
func workerCap(place string) int {
	if place == e2eSSH {
		return maxRemoteWorkers
	}

	return maxLocalWorkers
}

// checkWorkers refuses a worker count outside the place's 1 to workerCap.
func checkWorkers(n int, place string) error {
	if n >= 1 && n <= workerCap(place) {
		return nil
	}

	where := "on this machine"
	if place == e2eSSH {
		where = "on the e2e PC"
	}

	return fmt.Errorf("--workers %d: want 1 to %d %s", n, workerCap(place), where)
}

// planWorkers shares specs out over n workers — at most the place's workerCap — and picks each worker's database,
// ports and events project.
func planWorkers(root string, specs []string, n int, place, timesFile string, busy portBusy) (*workerPlan, error) {
	err := checkWorkers(n, place)
	if err != nil {
		return nil, err
	}

	times, err := estimateSpecTimes(root, specs, timesFile, testCounts(context.Background(), filepath.Join(root, "frontend"), specs))
	if err != nil {
		return nil, err
	}

	coupled, err := readCoupled(root)
	if err != nil {
		return nil, err
	}

	p := &workerPlan{Times: times, Coupled: coupled}

	apis, uis, skipped, err := pickWorkerPorts(n, busy)
	if err != nil {
		return nil, err
	}

	p.Skipped = skipped

	for i, units := range assignWorkers(groupUnits(specs, coupled, times), n) {
		w := &e2eWorker{
			Name:    fmt.Sprintf("w%d", i+1),
			DB:      fmt.Sprintf("%s_w%d", testDBName, i+1),
			APIPort: apis[i],
			UIPort:  uis[i],
			Project: fmt.Sprintf("warehouse-e2e-w%d", i+1),
			Units:   units,
		}

		if n == 1 {
			// The one worker runs the single-database batches it always ran — the restock family together.
			w.Batches = keepCoupled(planBatches(specs, batchSize), coupled)
			w.BatchSecs = batchSecsOf(w.Batches, times)
		} else {
			w.Batches, w.BatchSecs = workerBatches(units, batchSize)
		}

		p.Workers = append(p.Workers, w)
	}

	return p, nil
}

// batchSecsOf is each batch's estimated test time.
func batchSecsOf(batches [][]string, times map[string]specTime) []float64 {
	secs := make([]float64, len(batches))

	for i, b := range batches {
		for _, s := range b {
			secs[i] += times[s].Secs
		}
	}

	return secs
}

// keepCoupled moves each coupled group's later specs into the batch of its first (by name), so specs that must share
// one database still do on the one worker (frontend/e2e/coupled.txt — none today, so nothing moves). Each batch stays
// name-ordered; a batch left empty goes.
func keepCoupled(batches [][]string, coupled [][]string) [][]string {
	at := map[string]int{}

	for i, b := range batches {
		for _, s := range b {
			at[s] = i
		}
	}

	out := make([][]string, len(batches))
	for i, b := range batches {
		out[i] = append([]string(nil), b...)
	}

	for _, g := range coupled {
		group := append([]string(nil), g...)
		sortSpecs(group)

		first := -1

		for _, s := range group {
			i, ok := at[s]
			if !ok {
				continue
			}

			if first < 0 {
				first = i

				continue
			}

			if i == first {
				continue
			}

			out[i] = dropSpec(out[i], s)
			out[first] = append(out[first], s)
			sortSpecs(out[first])
			at[s] = first
		}
	}

	var kept [][]string

	for _, b := range out {
		if len(b) > 0 {
			kept = append(kept, b)
		}
	}

	return kept
}

func dropSpec(list []string, drop string) []string {
	var out []string

	for _, s := range list {
		if s != drop {
			out = append(out, s)
		}
	}

	return out
}

// batchCap is a batch's time cap — capHeadroomFor(N) times its estimate: three, or N beside N > 3 workers. On ONE
// worker at least today's single-database fixed cap (estimatedCap: capFor's 590 s, the restock family's batch 1500 s),
// so the family's and any other batch's cap grows with the specs measured in it (#75); beside other workers at least
// the batch cap (the CPU is shared).
func (p *workerPlan) batchCap(w *e2eWorker, i int) time.Duration {
	secs := w.batchSecs(i)

	if len(p.Workers) == 1 {
		return estimatedCap(w.Batches[i], secs)
	}

	headroom := float64(capHeadroomFor(len(p.Workers)))

	return time.Duration(math.Max(workerBatchCapMin.Seconds(), headroom*secs)) * time.Second
}

// capHeadroomFor is how many times its estimate a batch may run beside n workers: max(3, n) — 3 (capHeadroom) up to
// three workers, n beside more (owner, 2026-12-04: "B — N workers × its estimate",
// workflow_decision.md#e2e-runs-locally-or-on-another-pc, backlog #269). The CPU is shared: on the e2e PC the worst
// batch ran ×2.3–2.6 its estimate beside 6 workers and ×3.95 beside 8 (16 of 38 batches cut at 3×, 20261128-164739).
// The floors stay (workerBatchCapMin; on one worker estimatedCap's 590 s / restock 1500 s).
func capHeadroomFor(workers int) int {
	return max(capHeadroom, workers)
}

// pickWorkerPorts gives worker i the API port 8181+k and the UI port 5181+k for the next k at which neither is held
// by another program. Ports this checkout's own e2e left behind count as free (the run stops those first).
func pickWorkerPorts(n int, busy portBusy) (apis, uis []int, skipped []string, err error) {
	return pickPortPairs(n, workerAPIPortMin, workerUIPortMin, workerPortSpan, busy)
}

// pickPortPairs is pickWorkerPorts from any base pair: the API port apiMin+k and the UI port uiMin+k for the next k
// (below span) at which neither is held — `san audit frontend` looks from :8251/:5251, outside the workers' scan.
func pickPortPairs(n, apiMin, uiMin, span int, busy portBusy) (apis, uis []int, skipped []string, err error) {
	for k := 0; len(apis) < n; k++ {
		if k >= span {
			return nil, nil, skipped, fmt.Errorf("no free port pair for %d workers in %d–%d / %d–%d", n,
				apiMin, apiMin+span-1, uiMin, uiMin+span-1)
		}

		api, ui := apiMin+k, uiMin+k

		if busy != nil && (busy(api) || busy(ui)) {
			skipped = append(skipped, fmt.Sprintf(":%d/:%d", api, ui))

			continue
		}

		apis = append(apis, api)
		uis = append(uis, ui)
	}

	return apis, uis, skipped, nil
}

// foreignPortBusy is the live portBusy: a listener that is not one of this checkout's e2e servers.
func foreignPortBusy(frontends []string) portBusy {
	return func(port int) bool {
		for _, pid := range portListeners(port) {
			if !ownServer(cmdlineOf(pid), frontends) {
				return true
			}
		}

		return false
	}
}

func (p *workerPlan) print(out io.Writer, specs []string) {
	if len(p.Workers) == 1 {
		fmt.Fprintf(out, "               ONE worker with its OWN database (a clone of %s), API and UI ports and events "+
			"project — nothing the live tree's runs use (%s, :%d/:%d);\n               name order, batches of up to %d "+
			"specs, the restock family (restock*.spec.ts) together; each on a fresh clone, capped "+
			"at %d× its estimate, at least %s (restock %s)\n", templateDB, testDBName, e2eAPIPort, e2eUIPort, batchSize,
			capHeadroom, batchCap, longSpecCap)
	} else {
		fmt.Fprintf(out, "               %d workers at once, each its OWN database (a clone of %s), API and UI ports and "+
			"events project;\n               inside a worker: name order, batches of up to %d specs, each on a fresh clone, "+
			"capped at %d× its estimate (max(3, workers)), at least %s\n", len(p.Workers), templateDB, batchSize,
			capHeadroomFor(len(p.Workers)), workerBatchCapMin)
	}
	fmt.Fprintf(out, "       tpl  %s — migrated + seeded once (db reset-test, migrate up-all, region load-seed, seed root), "+
		"about %s\n", templateDB, templateCost)

	if len(p.Skipped) > 0 {
		fmt.Fprintf(out, "       ports passed over (held by another program, never killed): %s\n", strings.Join(p.Skipped, " "))
	}

	for _, w := range p.Workers {
		fmt.Fprintf(out, "       %s  db %s · API :%d · UI :%d · events %s · %d specs in %d batches · about %s\n", w.Name, w.DB,
			w.APIPort, w.UIPort, w.Project, countSpecs(w.Batches), len(w.Batches), roundMin(w.estimate(len(p.Workers))))

		for i, b := range w.Batches {
			var parts []string
			for _, s := range b {
				parts = append(parts, fmt.Sprintf("%s (%.0fs)", s, p.Times[s].Secs))
			}

			fmt.Fprintf(out, "           b%d  %s  · about %.0fs · cap %s\n", i+1, strings.Join(parts, " "), w.batchSecs(i),
				p.batchCap(w, i))
		}
	}

	if len(p.Coupled) > 0 {
		fmt.Fprintf(out, "       coupled (one database, one batch — frontend/e2e/coupled.txt):")

		for _, g := range p.Coupled {
			fmt.Fprintf(out, " [%s]", strings.Join(g, " "))
		}

		fmt.Fprintln(out)
	} else {
		fmt.Fprintln(out, "       coupled      none listed (frontend/e2e/coupled.txt) — every spec is placed on its own")
	}

	if len(p.Workers) == 1 {
		fmt.Fprintf(out, "       e2e wall     about %s on one worker (the template, then its batches one after another)\n",
			roundMin(p.wall()))
	} else {
		fmt.Fprintf(out, "       e2e wall     about %s with %d workers (the template, then the slowest worker; ×%.1f for the "+
			"shared CPU) — vs about %s on one worker\n", roundMin(p.wall()), len(p.Workers), parallelSlowdown,
			roundMin(p.singleWall(specs)))
	}

	srcs := map[string]int{}

	for _, s := range specs {
		src := p.Times[s].Source
		if strings.Contains(src, splitSourceNote) {
			src = "a record of the spec deleted in the commit that added it"
		} else if strings.Contains(src, " (git renamed it)") {
			src = "a record of the path git renamed it from"
		} else if strings.Contains(src, " (its file name)") {
			src = "a record of its file name in another folder"
		} else if strings.HasPrefix(src, "run ") && strings.Contains(src, " workers, ÷") {
			src = fmt.Sprintf("a recorded full run on more than %d workers (÷ its measured slowdown)", maxTimedWorkers)
		} else if strings.HasPrefix(src, "run ") {
			src = "a recorded full run"
		} else if strings.Contains(src, "'s rate") {
			src = "the rate of the spec it was split from"
		} else if strings.Contains(src, " tests × ") {
			src = "its test count"
		}

		srcs[src]++
	}

	var parts []string
	for k, v := range srcs {
		parts = append(parts, fmt.Sprintf("%d from %s", v, k))
	}

	sort.Strings(parts)
	fmt.Fprintf(out, "       times        %s\n", strings.Join(parts, ", "))
}

func countSpecs(batches [][]string) int {
	n := 0
	for _, b := range batches {
		n += len(b)
	}

	return n
}

func roundMin(d time.Duration) string {
	m := d.Minutes()
	if m < 10 {
		return fmt.Sprintf("%.1f min", m)
	}

	return fmt.Sprintf("%.0f min", m)
}

// ── the template ──────────────────────────────────────────────────────────────────────────────────

var rootPasswordRe = regexp.MustCompile(`export const ROOT_PASSWORD = "([^"]+)"`)

// e2eRootPassword reads the e2e root password from frontend/e2e/global-setup.ts — the one place it is written.
func e2eRootPassword(frontend string) (string, error) {
	b, err := os.ReadFile(filepath.Join(frontend, "e2e", "global-setup.ts"))
	if err != nil {
		return "", err
	}

	m := rootPasswordRe.FindSubmatch(b)
	if m == nil {
		return "", errors.New("frontend/e2e/global-setup.ts: no `export const ROOT_PASSWORD = \"…\"` to seed the template's root with")
	}

	return string(m[1]), nil
}

var dbnameRe = regexp.MustCompile(`dbname=\S+`)

// dsnWithDB is a key=value DSN pointed at another database.
func dsnWithDB(dsn, name string) string {
	if dbnameRe.MatchString(dsn) {
		return dbnameRe.ReplaceAllString(dsn, "dbname="+name)
	}

	return dsn + " dbname=" + name
}

// templateSteps are the commands that make the template — e2e/global-setup.ts's own steps (reset, every service's
// migrations in the contract order, the tiny region fixture, root's password), run once from the copy's backend/
// against warehouse_test_tpl. A worker's setup then only clones it.
//
// The fixture REPLACES the regions: region_service's 00003 seeds the whole country into every migrated database
// (the-regions-are-seeded-by-a-migration), and no spec may see 91.599 regions it did not ask for.
func templateSteps(adminDSN, password string) [][]string {
	dsn := dsnWithDB(adminDSN, templateDB)
	san := []string{"go", "run", "../tools/san"}

	return [][]string{
		append(append([]string{}, san...), "db", "reset-test", "--name", templateDB, "--admin-dsn", adminDSN),
		append(append([]string{}, san...), "migrate", "up-all", "--dsn", dsn),
		append(append([]string{}, san...), "region", "load-seed", "--file", "../frontend/e2e/fixtures/regions.csv", "--replace",
			"--dsn", dsn),
		append(append([]string{}, san...), "seed", "root", "--password", password, "--dsn", dsn),
	}
}

// prepareTemplate runs templateSteps in the copy, logging to template.log.
func prepareTemplate(ctx context.Context, copyRoot, dir string, out io.Writer) error {
	password, err := e2eRootPassword(filepath.Join(copyRoot, "frontend"))
	if err != nil {
		return err
	}

	start := time.Now()
	logPath := filepath.Join(dir, "template.log")

	for i, argv := range templateSteps(localDSN(), password) {
		res, err := runCapped(ctx, filepath.Join(copyRoot, "backend"), argv, nil,
			filepath.Join(dir, fmt.Sprintf("template-%d.log", i+1)), 10*time.Minute, nil)
		if err != nil {
			return err
		}

		if res.Exit != 0 || res.CapHit {
			return fmt.Errorf("the template step %q failed (exit %d) — %s", strings.Join(argv[3:5], " "), res.Exit,
				filepath.ToSlash(filepath.Join(reportFolder, "runs", filepath.Base(dir), fmt.Sprintf("template-%d.log", i+1))))
		}
	}

	_ = os.WriteFile(logPath, fmt.Appendf(nil, "template %s ready in %s\n", templateDB, time.Since(start).Round(time.Second)), 0o644)
	fmt.Fprintf(out, "  template %s ready in %s\n", templateDB, time.Since(start).Round(time.Second))

	return nil
}

// dropTemplate removes the template after the run.
func dropTemplate(ctx context.Context, copyRoot, dir string) {
	argv := []string{"go", "run", "../tools/san", "db", "drop-test", "--name", templateDB, "--admin-dsn", localDSN()}
	_, _ = runCapped(ctx, filepath.Join(copyRoot, "backend"), argv, nil, filepath.Join(dir, "template-drop.log"), 2*time.Minute, nil)
}

// ── the run ───────────────────────────────────────────────────────────────────────────────────────

// runWorkers runs every worker's batches at once in the copy's frontend and returns every batch, worker by worker.
// A worker stops at its first infrastructure failure (a port taken by another program, Docker gone); the others go on.
func runWorkers(ctx context.Context, frontend string, frontends []string, plan *workerPlan, dir string,
	out io.Writer) ([]*BatchResult, []string) {
	var mu sync.Mutex

	say := func(format string, a ...any) {
		mu.Lock()
		defer mu.Unlock()

		fmt.Fprintf(out, format, a...)
	}

	results := make([][]*BatchResult, len(plan.Workers))
	stops := make([]string, len(plan.Workers))

	var wg sync.WaitGroup

	for wi, w := range plan.Workers {
		wg.Add(1)

		go func() {
			defer wg.Done()

			start := time.Now()
			lock := ".e2e-lock." + w.Name
			ports := []int{w.APIPort, w.UIPort}

			for i, specs := range w.Batches {
				if ctx.Err() != nil {
					break
				}

				foreign := cleanupRun(frontend, lock, ports, frontends, true, io.Discard)

				err := preflightE2E(foreign)
				if err != nil {
					stops[wi] = w.Name + ": " + err.Error()

					break
				}

				b := &BatchResult{N: i + 1, Worker: w.Name, Specs: specs}
				b.Cap = plan.batchCap(w, i)

				say("→ %s b%d %s\n", w.Name, b.N, strings.Join(specs, " "))

				err = runPlaywrightBatch(ctx, frontend, b, "", dir, nil, w.env()...)
				if err != nil {
					stops[wi] = w.Name + ": " + err.Error()

					break
				}

				results[wi] = append(results[wi], b)

				verdict := "✓"
				if b.Exit != 0 || b.CapHit || b.Counts.Failed > 0 {
					verdict = "✗"

					_ = copyDirFiles(filepath.Join(frontend, "test-results", w.Name),
						filepath.Join(dir, "failures", fmt.Sprintf("%s-b%d", w.Name, b.N)))
				}

				capNote := ""
				if b.CapHit {
					capNote = " CAP HIT — a timeout, not a failure: re-run that batch's specs alone"
				}

				say("  %s %s b%d exit=%d %ds %s%s\n", verdict, w.Name, b.N, b.Exit, b.Secs, b.Counts, capNote)

				for _, f := range b.Failures {
					say("      ✗ %s\n", f)
				}
			}

			cleanupRun(frontend, lock, ports, frontends, true, io.Discard)

			w.Secs = int(time.Since(start).Seconds())
			say("  %s done in %s\n", w.Name, time.Since(start).Round(time.Second))
		}()
	}

	wg.Wait()

	var all []*BatchResult
	for _, r := range results {
		all = append(all, r...)
	}

	var stopped []string

	for _, s := range stops {
		if s != "" {
			stopped = append(stopped, s)
		}
	}

	return all, stopped
}
