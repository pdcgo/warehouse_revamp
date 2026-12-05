package main

import (
	"archive/tar"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

// #168: a run sent to the other PC is capped by its PLAN — the batches' own caps added up as the run spends them —
// never by a fixed 3 h (affected, accept-run) or a guessed 24 h (full); smoke keeps the figure it had.

// level2Of is n whole specs of secs seconds each, as affected --run batches and caps them (no smoke entry).
func level2Of(n int, secs float64) []level2Batch {
	whole := map[string]bool{}
	times := map[string]specTime{}

	for i := 1; i <= n; i++ {
		s := fmt.Sprintf("s%03d.spec.ts", i)
		whole[s] = true
		times[s] = specTime{Secs: secs}
	}

	return withEstimatedCaps(smokeBatches(nil, whole), whole, times)
}

func sumCaps(batches []level2Batch) time.Duration {
	var d time.Duration
	for _, b := range batches {
		d += b.cap()
	}

	return d
}

// The tester's case: a migration in inventory traced to 194 specs, ~4 h on the e2e PC's one seat. The fixed 3 h
// killed it at exit 124 every time; the plan's cap outlasts the four hours and every batch's own cap.
func TestRemoteCapOfA194SpecPlanOutlastsItsHours(t *testing.T) {
	batches := level2Of(194, 74) // 194 × 74 s ≈ 3 h 59 min of spec time
	c := level2RemoteCap(batches)

	if len(batches) != 33 {
		t.Fatalf("194 specs in batches of %d: %d batches", batchSize, len(batches))
	}

	caps := sumCaps(batches)
	if caps != 32*1332*time.Second+590*time.Second {
		t.Fatalf("the batches' caps: %s — want 32 × 3 × 444 s + one 590 s floor", caps)
	}

	if c.Total <= 4*time.Hour || c.Total <= remoteNoPlanCap || c.Total < caps+remoteColdCost {
		t.Fatalf("a 194-spec plan on one seat: cap %s — want more than its ~4 h, the old 3 h, and its batches' caps "+
			"(%s) plus the cold first run", c.Total, caps)
	}

	// 43214 s of caps + 45 s template + 600 s merge = 43859 s; a tenth of it (4385.9 s) as the margin; + 1200 s cold
	if want := 43859*time.Second + 4385900*time.Millisecond + remoteColdCost; c.Total != want {
		t.Fatalf("cap %s, want %s: %s", c.Total, want, c)
	}

	if !strings.Contains(c.String(), "33 batches' caps one after another") || c.Floor != "" {
		t.Fatalf("the cap names its parts: %s", c)
	}
}

// Smoke keeps the parts its figure has had since #154 — its own 10 min, the template, a cold first run: 30 min 45 s
// since #170 re-measured the template (30 min 20 s before) — and no plan is ever capped below it.
func TestRemoteCapOfSmokeKeepsItsFigure(t *testing.T) {
	want := smokeCap + templateCost + 20*time.Minute

	if got := smokeRemoteCap().Total; got != want || got != 30*time.Minute+45*time.Second {
		t.Fatalf("smoke's cap there: %s, want %s and 30m45s", got, want)
	}

	if got := remoteRunCap(remoteRequest{Kind: "smoke"}).Total; got != want {
		t.Fatalf("a smoke sent without a cap gets smoke's: %s", got)
	}

	empty := planRemoteCap(nil)
	if empty.Total != want || !strings.Contains(empty.String(), "raised to smoke's 30m45s") {
		t.Fatalf("a plan with nothing in it is raised to smoke's cap: %s", empty)
	}

	// one ordinary batch: 590 s + the template + the merge + the cold first run + the 10 min least margin
	one := level2RemoteCap(level2Of(1, 30))
	if one.Total != 590*time.Second+templateCost+htmlMergeCap+remoteColdCost+remoteCapMarginMin {
		t.Fatalf("a one-batch affected plan: %s", one)
	}
}

// What a kind sent without a plan gets: the figures from before #168 — only accept-run --there sends one.
func TestRemoteRunCapWithoutAPlanIsTheOldFigure(t *testing.T) {
	for kind, want := range map[string]time.Duration{"affected": 3 * time.Hour, "accept-run": 3 * time.Hour,
		"full": 24 * time.Hour} {
		if got := remoteRunCap(remoteRequest{Kind: kind}).Total; got != want {
			t.Errorf("%s without a plan: %s, want %s", kind, got, want)
		}
	}

	planned := remoteCap{Total: 5 * time.Hour}
	if got := remoteRunCap(remoteRequest{Kind: "affected", Cap: planned}); got.Total != 5*time.Hour {
		t.Fatalf("a planned cap travels as planned: %s", got)
	}
}

// A full run on N workers: the workers run at once, so the e2e part is the SLOWEST worker's batch caps added up —
// never the sum over all of them — beside go test's and Storybook's caps.
func TestRemoteCapOfAPlanOverNWorkersIsItsSlowestWorker(t *testing.T) {
	wp := &workerPlan{Workers: []*e2eWorker{
		{Name: "w1", Batches: [][]string{{"a.spec.ts"}, {"b.spec.ts"}}, BatchSecs: []float64{100, 400}}, // 590 + 1200
		{Name: "w2", Batches: [][]string{{"c.spec.ts"}}, BatchSecs: []float64{700}},                     // 2100
		{Name: "w3"}, // no spec left for it
	}}

	if wp.capsOf(wp.Workers[0]) != 1790*time.Second || wp.capsOf(wp.Workers[1]) != 2100*time.Second {
		t.Fatalf("a worker's caps: w1 %s, w2 %s", wp.capsOf(wp.Workers[0]), wp.capsOf(wp.Workers[1]))
	}

	c := fullRemoteCap(true, true, wp)

	// 1800 go + 1200 Storybook + 45 template + 2100 w2 + 600 merge = 5745 s; margin 10 min (a tenth is 574.5 s); cold
	if want := 5745*time.Second + remoteCapMarginMin + remoteColdCost; c.Total != want {
		t.Fatalf("3 workers: cap %s, want %s: %s", c.Total, want, c)
	}

	if !strings.Contains(c.String(), "w2's 1 batch caps (the most of 3 workers)") || c.Total >= 24*time.Hour {
		t.Fatalf("the slowest worker names the e2e part, under the old 24 h: %s", c)
	}

	// --skip go --skip stories: only the e2e's parts
	e2e := fullRemoteCap(false, false, wp)
	if e2e.Total != c.Total-goTestCap-storybookCap {
		t.Fatalf("a run of the e2e alone: %s", e2e)
	}

	// The same batches on ONE worker run one after another: all of their caps.
	one := &workerPlan{Workers: []*e2eWorker{{Name: "w1", Batches: [][]string{{"a.spec.ts"}, {"b.spec.ts"},
		{"c.spec.ts"}}, BatchSecs: []float64{100, 400, 700}}}}

	if got := one.capsOf(one.Workers[0]); got != (590+1200+2100)*time.Second {
		t.Fatalf("one worker's caps: %s", got)
	}

	if !strings.Contains(fullRemoteCap(true, true, one).String(), "3 batch caps one after another") {
		t.Fatalf("one worker: %s", fullRemoteCap(true, true, one))
	}
}

// accept-run's re-runs there: each story file under its own cap, each load-failed batch's fresh batches (the spec
// that failed to load alone, then the rest) under the batch's cap — capFor's when the run recorded none.
func TestRemoteCapOfAcceptRunCountsEachFreshBatch(t *testing.T) {
	p := &acceptPlan{
		Stories: []plannedRerun{{File: "a.stories.tsx"}, {File: "b.stories.tsx"}},
		E2E: []*BatchResult{
			{N: 2, Worker: "w1", Specs: []string{"a.spec.ts", "b.spec.ts", "c.spec.ts"}, Cap: 1200 * time.Second,
				LoadFailed: []FileFailure{{File: "b.spec.ts"}}},
			{N: 5, Worker: "w1", Specs: []string{"restock.spec.ts"}, LoadFailed: []FileFailure{{File: "restock.spec.ts"}}},
		},
	}

	c := acceptRemoteCap(p)

	// 2 × 600 stories + (2 × 1200 + 1500) e2e + 600 merge = 5700 s; margin 10 min; cold 20 min
	if want := 5700*time.Second + remoteCapMarginMin + remoteColdCost; c.Total != want {
		t.Fatalf("cap %s, want %s: %s", c.Total, want, c)
	}

	if !strings.Contains(c.String(), "3 fresh e2e batches' caps") {
		t.Fatalf("the three fresh batches: %s", c)
	}
}

// The tester's 6-worker full run 20261129-090520: the newest 8 runs travelled as its spec times, six of them
// one-spec re-runs, so the whole run that timed the rest stayed here. Now every run holding a spec's NEWEST time
// travels — and only those — so the plan there reads exactly the times a plan here reads.
func TestSeedTimesSendsEveryRunHoldingASpecsNewestTime(t *testing.T) {
	root := t.TempDir()
	timed := func(secs float64, names ...string) map[string]*SpecResult {
		out := map[string]*SpecResult{}
		for _, n := range names {
			out[n] = &SpecResult{Counts: Counts{Passed: 2}, Secs: secs}
		}

		return out
	}

	// the whole run on one worker: a, b, c
	writeRun(t, root, &RunRecord{ID: "20261126-184922", Kind: "full", E2E: &E2EResult{Specs: timed(100, "a.spec.ts",
		"b.spec.ts", "c.spec.ts")}})

	// nine newer one-spec re-runs of a — more than the eight that used to travel
	for i := range 9 {
		writeRun(t, root, &RunRecord{ID: fmt.Sprintf("20261128-1000%02d", i), Kind: "full", Partial: true,
			E2E: &E2EResult{Specs: timed(float64(50+i), "a.spec.ts")}})
	}

	// newer still: a run of b that ran no test; a 6-worker run of c, headed by the remote.json it came back with (a run
	// before #271) — it plans ÷ 2.3 since #271, here and there; and an 8-worker run of b (no slowdown measured there)
	six := []*e2eWorker{{Name: "w1"}, {Name: "w2"}, {Name: "w3"}, {Name: "w4"}, {Name: "w5"}, {Name: "w6"}}

	writeRun(t, root, &RunRecord{ID: "20261129-010000", Kind: "full", E2E: &E2EResult{Specs: map[string]*SpecResult{
		"b.spec.ts": {Secs: 30}}}})
	dir := writeRun(t, root, &RunRecord{ID: "20261129-020000", Kind: "full", E2E: &E2EResult{Specs: timed(460,
		"c.spec.ts")}, Workers: six})
	writeTree(t, dir, map[string]string{"remote.json": `{"run": "r1", "commit": "abc", "headed": true}`})
	writeRun(t, root, &RunRecord{ID: "20261129-030000", Kind: "full", E2E: &E2EResult{Specs: timed(999, "b.spec.ts")},
		Workers: append(six, &e2eWorker{Name: "w7"}, &e2eWorker{Name: "w8"})})

	b, seeded, err := seedTimes(root)
	if err != nil {
		t.Fatal(err)
	}

	if strings.Join(seeded, " ") != "20261129-020000 20261128-100008 20261126-184922" {
		t.Fatalf("c's 6-worker run, a's newest re-run and the whole run (b's time) travel, nothing else: %v", seeded)
	}

	// Unpacked there, the plan reads the very times recordedTimes reads here.
	there := t.TempDir()
	tr := tar.NewReader(b)

	for {
		h, err := tr.Next()
		if errors.Is(err, io.EOF) {
			break
		}

		if err != nil {
			t.Fatal(err)
		}

		body, err := io.ReadAll(tr)
		if err != nil {
			t.Fatal(err)
		}

		writeTree(t, filepath.Join(reportDir(there)), map[string]string{h.Name: string(body)})
	}

	if got, want := recordedTimes(reportDir(there)), recordedTimes(reportDir(root)); !reflect.DeepEqual(got, want) {
		t.Fatalf("the times there differ from here:\nthere %v\nhere  %v", got, want)
	}

	if got := recordedTimes(reportDir(there))["a.spec.ts"].Secs; got != 58 {
		t.Fatalf("a's newest time: %v", got)
	}

	if got := recordedTimes(reportDir(there))["c.spec.ts"]; math.Abs(got.Secs-200) > 1e-9 || got.Run != "20261129-020000" {
		t.Fatalf("c's time there: %+v, want its 6-worker headed run's 460 s ÷ 2.3 = 200 s", got)
	}
}

// The dry runs print the cap a real run would get there; the real sends carry it.
func TestRemoteDryRunsPrintTheCapAndTheSendsCarryIt(t *testing.T) {
	root, specs := measuredRepo(t)
	noListeners(t)
	t.Setenv(inRunnerEnv, "")
	writeTree(t, root, map[string]string{devConfigFile: ownerShapeYAML})

	// the edit spec alone (3 × 646 s) and the smoke entry (590 s): 2528 s + 45 s + 600 s, 10 min margin, 20 min cold
	out, err := runSan(t, root, "test", "affected", "--files", "frontend/e2e/restock_selling_wants_to_edit.spec.ts",
		"--run", "--dry-run")
	if err != nil || !strings.Contains(out, "capped there at 1h22m53s = ") ||
		!strings.Contains(out, "2 batches' caps one after another") {
		t.Fatalf("affected --run --dry-run under type ssh: %v\n%s", err, out)
	}

	wp, err := planWorkers(root, specs, 4, e2eSSH, "", nil)
	if err != nil {
		t.Fatal(err)
	}

	want := fullRemoteCap(false, false, wp)

	out, err = runSan(t, root, "test", "full", "--dry-run", "--skip", "go", "--skip", "stories")
	if err != nil || !strings.Contains(out, "capped there at "+want.String()) ||
		!strings.Contains(out, "(the most of 4 workers)") {
		t.Fatalf("full --dry-run under type ssh (want %s): %v\n%s", want, err, out)
	}

	req, _, _ := testerSends(t, root, "affected", "--files", "frontend/e2e/restock_selling_wants_to_edit.spec.ts",
		"--run")
	if req.Cap.Total != 4973*time.Second || len(req.Seeded) != 1 || req.Seed == nil {
		t.Fatalf("affected --run sends its plan's cap and this checkout's spec times: %s, seeded %v", req.Cap,
			req.Seeded)
	}

	req, _, _ = testerSends(t, root, "full", "--skip", "go", "--skip", "stories")
	if req.Cap.Total != want.Total {
		t.Fatalf("full sends its plan's cap: %s, want %s", req.Cap, want)
	}

	req, _, _ = testerSends(t, root, "smoke")
	if req.Cap.Total != smokeRemoteCap().Total {
		t.Fatalf("smoke sends its cap: %s", req.Cap)
	}

	_, err = os.Stat(filepath.Join(root, "e2e_report", "level2"))
	if err == nil {
		t.Fatalf("nothing ran here")
	}
}
