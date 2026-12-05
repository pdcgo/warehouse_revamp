package main

import (
	"bytes"
	"context"
	"io"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

// THE LOAD RACE (backlog #269). On the e2e PC a worker's first batch died in 2–3 s with 0 tests — `Error:
// e2e/global-setup.ts: file must export a single function.` (w4 of runs 20261204-220023 and -231012): every worker
// read e2e/global-setup.ts's compiled code from ONE Playwright transform cache while another worker was rewriting it.
// Two fixes, each pinned here: every worker its own cache (PWTEST_CACHE_DIR), and a batch that stopped before any test
// re-run once, whole. testdata/load_retry/pw_global_setup_empty.json is the real w4-b1.json of 20261204-220023.

const emptyGlobalSetup = "Error: e2e/global-setup.ts: file must export a single function."

func envValue(env []string, name string) string {
	for _, kv := range env {
		k, v, ok := strings.Cut(kv, "=")
		if ok && k == name {
			return v
		}
	}

	return ""
}

func TestWorkerEnvGivesEachWorkerItsOwnPlaywrightCache(t *testing.T) {
	t.Setenv(bindHostEnv, "")

	w1 := &e2eWorker{Name: "w1", DB: "warehouse_test_w1", APIPort: 8181, UIPort: 5181, Project: "warehouse-e2e-w1"}
	w2 := &e2eWorker{Name: "w2", DB: "warehouse_test_w2", APIPort: 8182, UIPort: 5182, Project: "warehouse-e2e-w2"}

	c1, c2 := envValue(w1.env(), playwrightCacheEnv), envValue(w2.env(), playwrightCacheEnv)

	if c1 != filepath.Join(os.TempDir(), "san-playwright-cache", "w1") ||
		c2 != filepath.Join(os.TempDir(), "san-playwright-cache", "w2") {
		t.Fatalf("each worker its own Playwright cache: w1 %q, w2 %q", c1, c2)
	}

	// The fresh batches of a load re-run take the same seat, so the same cache.
	seat := workerSeat(&workerPlan{Workers: []*e2eWorker{w1, w2}}, "w2")
	if envValue(seat.Env, playwrightCacheEnv) != c2 {
		t.Errorf("w2's re-run seat: %v", seat.Env)
	}
}

// The variable is the one the installed Playwright reads — renamed in a Playwright upgrade, every worker would share
// the one cache again with nothing failing until a run's batch dies at load. Skipped where frontend/node_modules is not
// installed (the e2e PC's go step runs in a copy without it).
func TestPlaywrightReadsTheCacheVariable(t *testing.T) {
	root, err := findRepoRoot()
	if err != nil {
		t.Skip("no repo root")
	}

	lib := filepath.Join(root, "frontend", "node_modules", "playwright", "lib")

	for _, f := range []string{filepath.FromSlash("common/index.js"), filepath.FromSlash("transform/esmLoader.js")} {
		b, err := os.ReadFile(filepath.Join(lib, f))
		if err != nil {
			t.Skipf("Playwright is not installed here: %v", err)
		}

		if !strings.Contains(string(b), "cacheDir = process.env."+playwrightCacheEnv+" ||") {
			t.Errorf("%s no longer reads its transform cache folder from %s", f, playwrightCacheEnv)
		}
	}
}

func readFixtureReport(t *testing.T, name string) *playwrightSummary {
	t.Helper()

	p := filepath.Join(t.TempDir(), name)

	err := os.WriteFile(p, []byte(fixture(t, name)), 0o644)
	if err != nil {
		t.Fatal(err)
	}

	rep, err := parsePlaywrightJSON(p)
	if err != nil {
		t.Fatal(err)
	}

	return rep
}

func TestStoppedBeforeTests(t *testing.T) {
	b := &BatchResult{Exit: 1}

	why, ok := stoppedBeforeTests(b, readFixtureReport(t, "pw_global_setup_empty.json"))
	if !ok || why != emptyGlobalSetup {
		t.Errorf("the e2e PC's w4-b1: %v %q", ok, why)
	}

	// No spec of the batch is named, so it was never a spec's load failure — the net is what catches it.
	if _, load := classifyPlaywrightLoad([]string{"app/profile_wants_to_edit.spec.ts"},
		readFixtureReport(t, "pw_global_setup_empty.json")); load {
		t.Error("an empty global setup is no spec's load failure")
	}

	why, ok = stoppedBeforeTests(b, readFixtureReport(t, "pw_global_setup.json"))
	if !ok || why != "Error: global setup exploded" {
		t.Errorf("a global setup that threw: %v %q", ok, why)
	}

	rep := readFixtureReport(t, "pw_global_setup_empty.json")
	rep.Errors = nil

	why, ok = stoppedBeforeTests(b, rep)
	if !ok || why != "exit 1, no error named" {
		t.Errorf("no error in the report: %v %q", ok, why)
	}

	not := map[string]func() (*BatchResult, *playwrightSummary){
		"a batch that passed": func() (*BatchResult, *playwrightSummary) {
			return &BatchResult{}, readFixtureReport(t, "pw_global_setup_empty.json")
		},
		"a batch cut at its cap": func() (*BatchResult, *playwrightSummary) {
			return &BatchResult{Exit: 124, CapHit: true}, readFixtureReport(t, "pw_global_setup_empty.json")
		},
		"no report": func() (*BatchResult, *playwrightSummary) { return &BatchResult{Exit: 1}, nil },
		"a test that passed": func() (*BatchResult, *playwrightSummary) {
			r := readFixtureReport(t, "pw_global_setup_empty.json")
			r.Counts.Passed = 1

			return &BatchResult{Exit: 1}, r
		},
		"a test that failed": func() (*BatchResult, *playwrightSummary) {
			r := readFixtureReport(t, "pw_global_setup_empty.json")
			r.Counts.Failed = 1

			return &BatchResult{Exit: 1}, r
		},
		"a test that was skipped": func() (*BatchResult, *playwrightSummary) {
			r := readFixtureReport(t, "pw_global_setup_empty.json")
			r.Counts.Skipped = 1

			return &BatchResult{Exit: 1}, r
		},
		"a test that was listed and never ran": func() (*BatchResult, *playwrightSummary) {
			r := readFixtureReport(t, "pw_global_setup_empty.json")
			r.Counts.DidNotRun = 1

			return &BatchResult{Exit: 1}, r
		},
		"a flaky test": func() (*BatchResult, *playwrightSummary) {
			r := readFixtureReport(t, "pw_global_setup_empty.json")
			r.Counts.Flaky = 1

			return &BatchResult{Exit: 1}, r
		},
	}

	for name, mk := range not {
		bt, r := mk()

		if why, ok := stoppedBeforeTests(bt, r); ok {
			t.Errorf("%s is not a batch that stopped before any test: %q", name, why)
		}
	}
}

var w4b1Specs = []string{"analytic/expense_metric_selling_wants_to_see_a_correction_on_its_day.spec.ts",
	"analytic/inventory_metric_wants_to_see_each_stock_count.spec.ts", "app/app_detail_page_wants_to_read_and_manage.spec.ts",
	"app/profile_wants_to_edit.spec.ts", "app/shop_selling_wants_to_link_its_storefront.spec.ts",
	"app/shop_selling_wants_to_open_its_activity.spec.ts"}

// noTestsE2E is the e2e PC's run 20261204-220023 in small: w1-b1 green, w4-b1 stopped on its empty global setup.
func noTestsE2E(t *testing.T) (*E2EResult, string) {
	t.Helper()

	dir := t.TempDir()
	b := &BatchResult{N: 1, Worker: "w4", Specs: w4b1Specs, Exit: 1, Secs: 3, Log: filepath.Join(dir, "w4-b1.log")}

	err := os.WriteFile(jsonPathOf(b), []byte(fixture(t, "pw_global_setup_empty.json")), 0o644)
	if err != nil {
		t.Fatal(err)
	}

	ok := &BatchResult{N: 1, Worker: "w1", Specs: []string{"auth.spec.ts"}, Counts: Counts{Passed: 9}}

	return &E2EResult{Batches: []*BatchResult{ok, b}, Specs: map[string]*SpecResult{}}, dir
}

// stoppingAgain is a batchRunner whose every fresh batch stops before any test again, on the same empty global setup.
func stoppingAgain(t *testing.T, dir string, calls *[][]string) batchRunner {
	return func(_ context.Context, b *BatchResult, _ e2eSeat) error {
		*calls = append(*calls, append([]string(nil), b.Specs...))
		b.Log = filepath.Join(dir, b.name()+".log")
		b.Exit = 1

		return os.WriteFile(jsonPathOf(b), []byte(fixture(t, "pw_global_setup_empty.json")), 0o644)
	}
}

func TestRerunE2ELoadsReRunsABatchThatStoppedBeforeAnyTestOnceWhole(t *testing.T) {
	e, dir := noTestsE2E(t)

	if e.green() {
		t.Fatal("a batch that ran no test is red before its re-run")
	}

	var calls [][]string

	var out bytes.Buffer

	seat := func(w string) e2eSeat { return e2eSeat{Worker: w} }
	reruns := rerunE2ELoads(context.Background(), e, seat, "the frozen copy", fakeBatches(t, dir, &calls, nil), &out)

	if !reflect.DeepEqual(calls, [][]string{w4b1Specs}) {
		t.Fatalf("its six specs together, once: %v", calls)
	}

	if !e.green() || len(reruns) != 6 || e.Batches[1].NoTests != emptyGlobalSetup || e.Batches[2].RerunOf != "w4-b1" ||
		e.Batches[2].name() != "w4-rerun1" {
		t.Fatalf("green after its fresh batch: green=%v reruns=%d batches=%+v", e.green(), len(reruns), e.Batches)
	}

	for _, r := range reruns {
		if r.Kind != "no-tests" || r.Why != "the batch w4-b1 stopped before any test: "+emptyGlobalSetup || !r.Green ||
			r.Worker != "w4" {
			t.Errorf("rerun %+v", r)
		}
	}

	if !strings.Contains(out.String(), "→ e2e re-run w4-rerun1 (once, for w4-b1 — it stopped before any test: "+
		emptyGlobalSetup+")") {
		t.Errorf("the run's output names the re-run:\n%s", out.String())
	}

	// Never silent: the run's summary names the batch, the re-run and why.
	rec := &RunRecord{ID: "20261204-220023", Kind: "full", Green: true, E2E: e, Reruns: reruns}
	summary := runSummary(rec)

	for _, want := range []string{"| w4-b1 (stopped before any test — re-run once, whole) | 1 | 3s |",
		"| w4-rerun1 (re-runs w4-b1) | 0 |",
		"## Re-run once — a file that failed to load, or a batch that stopped before any test",
		"| e2e | `app/profile_wants_to_edit.spec.ts` | no-tests | the batch w4-b1 stopped before any test: " +
			emptyGlobalSetup + " | the frozen copy (w4, w4-rerun1) | ✓ 2 passed |",
		"re-run once (a load failure, or a batch that stopped before any test) 6/6 green"} {
		if !strings.Contains(summary, want) {
			t.Errorf("summary.md lacks %q:\n%s", want, summary)
		}
	}

	// A spec of the batch with no fresh batch (the run was cut off) leaves it red.
	e.Batches = e.Batches[:len(e.Batches)-1]
	if e.green() {
		t.Error("a batch that stopped before any test counts green only when its specs ran again")
	}
}

func TestABatchThatStopsBeforeAnyTestAgainIsRed(t *testing.T) {
	e, dir := noTestsE2E(t)

	var calls [][]string

	seat := func(w string) e2eSeat { return e2eSeat{Worker: w} }
	reruns := rerunE2ELoads(context.Background(), e, seat, "the frozen copy", stoppingAgain(t, dir, &calls), io.Discard)

	if e.green() || len(calls) != 1 || len(reruns) != 6 ||
		reruns[0].Result != "✗ stopped before any test again ("+emptyGlobalSetup+") — red" {
		t.Fatalf("stopping again is red, never a third run: green=%v calls=%v %+v", e.green(), calls, reruns[0])
	}
}

func TestNothingIsReRunBesideAFailedCheckOrACapHit(t *testing.T) {
	for name, red := range map[string]func(b *BatchResult){
		"a failed test": func(b *BatchResult) { b.Exit, b.Counts.Failed = 1, 1 },
		"a cap hit":     func(b *BatchResult) { b.Exit, b.CapHit = 124, true },
	} {
		e, dir := noTestsE2E(t)
		red(e.Batches[0])

		var calls [][]string

		seat := func(w string) e2eSeat { return e2eSeat{Worker: w} }
		if rerunE2ELoads(context.Background(), e, seat, "the frozen copy", fakeBatches(t, dir, &calls, nil),
			io.Discard) != nil || len(calls) != 0 || e.Batches[1].NoTests != "" {
			t.Errorf("%s: the run is red anyway, nothing re-run: %v", name, calls)
		}
	}
}

// A batch that exited non-zero AFTER its tests ran (its global teardown threw) is no batch that stopped before any
// test: nothing is re-run, the run is red.
func TestABatchWhoseTestsRanIsNeverReRunWhole(t *testing.T) {
	e, dir := noTestsE2E(t)

	err := os.WriteFile(jsonPathOf(e.Batches[1]), []byte(teardownFailedReport), 0o644)
	if err != nil {
		t.Fatal(err)
	}

	var calls [][]string

	seat := func(w string) e2eSeat { return e2eSeat{Worker: w} }
	if rerunE2ELoads(context.Background(), e, seat, "the frozen copy", fakeBatches(t, dir, &calls, nil),
		io.Discard) != nil || len(calls) != 0 || e.green() {
		t.Errorf("tests ran: red, nothing re-run: %v", calls)
	}
}

// teardownFailedReport is a Playwright JSON report whose one test passed and whose global teardown then threw.
const teardownFailedReport = `{"suites": [{"title": "a_ok.spec.ts", "file": "a_ok.spec.ts", "specs": [{"title": "a",
  "tests": [{"status": "expected", "results": [{"status": "passed", "duration": 5}]}]}]}],
  "errors": [{"message": "Error: global teardown exploded"}]}`

// accept-run of an ended run follows the same rule: a batch that stopped before any test — here its global setup
// threw — has its specs re-run together, once, in the live tree, and the dry run says so.
func TestAcceptRunReRunsABatchThatStoppedBeforeAnyTest(t *testing.T) {
	specs := []string{"a_ok.spec.ts", "b_broken.spec.ts", "c_ok.spec.ts"}

	root, dir := acceptRepo(t, func(rec *RunRecord, dir string) {
		rec.Stories = &PartResult{Passed: 2551, Log: "stories.log"}
		rec.E2E.Batches = append(rec.E2E.Batches, &BatchResult{N: 2, Worker: "w1", Exit: 1, Specs: specs,
			Log: "D:/gone/w1-b2.log"})

		err := os.WriteFile(filepath.Join(dir, "w1-b2.json"), []byte(fixture(t, "pw_global_setup.json")), 0o644)
		if err != nil {
			t.Fatal(err)
		}
	})

	var plan bytes.Buffer

	_, err := runAccept(context.Background(), root, acceptRequest{Stamp: acceptStamp}, true,
		fakeAcceptExec(t, map[string]int{}, nil, nil), "test", &plan)
	if err != nil {
		t.Fatal(err)
	}

	if !strings.Contains(plan.String(), "no-tests w1-b2 stopped before any test — Error: global setup exploded: its 3 "+
		"specs re-run together, once") {
		t.Errorf("the dry run names the batch:\n%s", plan.String())
	}

	var e2eCalls [][]string

	_, err = runAccept(context.Background(), root, acceptRequest{Stamp: acceptStamp}, false,
		fakeAcceptExec(t, map[string]int{}, nil, &e2eCalls), "test", io.Discard)
	if err != nil {
		t.Fatal(err)
	}

	if !reflect.DeepEqual(e2eCalls, [][]string{specs}) {
		t.Fatalf("its three specs together, once: %v", e2eCalls)
	}

	rec, _ := readRun(filepath.Join(dir, "run.json"))

	a := rec.accepted()
	if a == nil || len(a.Reruns) != 3 || a.Reruns[0].Kind != "no-tests" {
		t.Errorf("accepted with three no-tests re-runs: %+v", rec.Acceptances)
	}
}

// A batch the run itself already re-ran whole, green, is judged by its fresh batch: accept-run never re-runs it again
// (here it re-runs only the run's story files).
func TestAcceptRunLeavesABatchItsRunAlreadyReRanWhole(t *testing.T) {
	root, _ := acceptRepo(t, func(rec *RunRecord, dir string) {
		b := &BatchResult{N: 2, Worker: "w1", Exit: 1, Specs: []string{"a_ok.spec.ts", "c_ok.spec.ts"}, Log: "w1-b2.log",
			NoTests: emptyGlobalSetup}
		rb := &BatchResult{N: 1, Worker: "w1", Specs: b.Specs, RerunOf: "w1-b2", Counts: Counts{Passed: 4},
			Log: "w1-rerun1.log"}
		rec.E2E.Batches = append(rec.E2E.Batches, b, rb)

		err := os.WriteFile(filepath.Join(dir, "w1-b2.json"), []byte(fixture(t, "pw_global_setup_empty.json")), 0o644)
		if err != nil {
			t.Fatal(err)
		}
	})

	var e2eCalls [][]string

	var plan bytes.Buffer

	_, err := runAccept(context.Background(), root, searchRequest, true, fakeAcceptExec(t, map[string]int{}, nil,
		&e2eCalls), "test", &plan)
	if err != nil {
		t.Fatal(err)
	}

	if strings.Contains(plan.String(), "no-tests") || !strings.Contains(plan.String(), "re-run       11 files") {
		t.Errorf("the batch its run re-ran whole is not planned again:\n%s", plan.String())
	}
}
