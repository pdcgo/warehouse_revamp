package main

import (
	"math"
	"strings"
	"testing"
)

// #271: past maxTimedWorkers only a measured slowdown lets a run's times plan — 6 workers ×1.8 headless, ×2.3 headed
// (measuredSlowdowns); a count none is measured for is skipped, never interpolated; up to 3 the old rule stands.
func TestSpecSlowdownIsTheMeasuredFigureOrNone(t *testing.T) {
	for _, c := range []struct {
		workers int
		headed  bool
		want    float64
		ok      bool
	}{
		{0, false, 1, true},
		{1, true, 1, true},
		{2, false, parallelSlowdown, true},
		{3, true, parallelSlowdown, true},
		{4, false, 0, false},
		{5, true, 0, false},
		{6, false, 1.8, true},
		{6, true, 2.3, true},
		{7, false, 0, false},
		{8, true, 0, false},
		{16, false, 0, false},
	} {
		got, ok := specSlowdown(c.workers, c.headed)
		if got != c.want || ok != c.ok {
			t.Errorf("specSlowdown(%d, headed %v) = %v, %v — want %v, %v", c.workers, c.headed, got, ok, c.want, c.ok)
		}
	}
}

// A full run on 6 workers feeds the records with each spec's time ÷ its measured slowdown — headless ×1.8, headed ×2.3
// (its run.json says so, or before #271 the remote.json it came back with) — and the newest run still wins, whatever
// its worker count; a run on 8 workers (nothing measured) is skipped, and 3 workers keep ÷ parallelSlowdown.
func TestRecordedTimesReadsARunOnMoreWorkersThroughItsMeasuredSlowdown(t *testing.T) {
	root := t.TempDir()

	timed := func(secs map[string]float64) *E2EResult {
		out := &E2EResult{Specs: map[string]*SpecResult{}}
		for name, s := range secs {
			out.Specs[name] = &SpecResult{Counts: Counts{Passed: 2}, Secs: s}
		}

		return out
	}

	workers := func(n int) []*e2eWorker {
		var out []*e2eWorker
		for i := range n {
			out = append(out, &e2eWorker{Name: "w" + string(rune('1'+i))})
		}

		return out
	}

	// the oldest: one worker
	writeRun(t, root, &RunRecord{ID: "20261120-100000", Kind: "full", E2E: timed(map[string]float64{
		"a.spec.ts": 100, "b.spec.ts": 50, "c.spec.ts": 30, "d.spec.ts": 40, "e.spec.ts": 60, "f.spec.ts": 40})})
	// 6 workers, headless: a and f newer here than on one worker; e's one-worker run below is newer still
	writeRun(t, root, &RunRecord{ID: "20261121-100000", Kind: "full", Workers: workers(6), E2E: timed(map[string]float64{
		"a.spec.ts": 360, "e.spec.ts": 180, "f.spec.ts": 90})})
	// 6 workers, headed by its run.json
	writeRun(t, root, &RunRecord{ID: "20261122-100000", Kind: "full", Workers: workers(6), Headed: true,
		E2E: timed(map[string]float64{"b.spec.ts": 230})})
	// 6 workers, headed by the remote.json it came back with (a run before #271)
	dir := writeRun(t, root, &RunRecord{ID: "20261123-100000", Kind: "full", Workers: workers(6),
		E2E: timed(map[string]float64{"c.spec.ts": 115})})
	writeTree(t, dir, map[string]string{"remote.json": `{"run": "r1", "commit": "abc", "headed": true}`})
	// 8 workers: no slowdown measured there
	writeRun(t, root, &RunRecord{ID: "20261124-100000", Kind: "full", Workers: workers(8), E2E: timed(map[string]float64{
		"a.spec.ts": 999, "d.spec.ts": 999})})
	// the newest: one worker for e, three for g
	writeRun(t, root, &RunRecord{ID: "20261125-100000", Kind: "full", E2E: timed(map[string]float64{"e.spec.ts": 70})})
	writeRun(t, root, &RunRecord{ID: "20261125-110000", Kind: "full", Workers: workers(3), E2E: timed(map[string]float64{
		"g.spec.ts": 120})})

	got := recordedTimes(reportDir(root))

	for name, want := range map[string]struct {
		secs float64
		src  string
	}{
		"a.spec.ts": {200, "run 20261121-100000 (6 workers, ÷1.8)"}, // 360 ÷ 1.8; the 8-worker run's 999 skipped
		"b.spec.ts": {100, "run 20261122-100000 (6 workers, ÷2.3)"}, // 230 ÷ 2.3, headed
		"c.spec.ts": {50, "run 20261123-100000 (6 workers, ÷2.3)"},  // 115 ÷ 2.3, headed by its remote.json
		"d.spec.ts": {40, "run 20261120-100000"},                    // the 8-worker run skipped
		"e.spec.ts": {70, "run 20261125-100000"},                    // the newer one-worker run wins
		"f.spec.ts": {50, "run 20261121-100000 (6 workers, ÷1.8)"},  // the newer 6-worker run wins
		"g.spec.ts": {100, "run 20261125-110000"},                   // 120 ÷ 1.2 as before
	} {
		r := got[name]
		if math.Abs(r.Secs-want.secs) > 1e-9 || r.Source != want.src || r.Tests != 2 {
			t.Errorf("%s = %+v, want %v s from %q (2 tests)", name, r, want.secs, want.src)
		}
	}
}

// The plan's times line counts a spec read from a run on more workers apart, and one read from the spec(s) deleted in
// the commit that added it apart from a moved record (its source names the moved path too).
func TestPlanTimesLineCountsTheNewSourcesApart(t *testing.T) {
	specs := []string{"a.spec.ts", "b.spec.ts", "c.spec.ts", "d.spec.ts"}
	p := &workerPlan{Workers: []*e2eWorker{{Name: "w1"}}, Times: map[string]specTime{
		"a.spec.ts": {Secs: 10, Source: "run 20261121-100000 (6 workers, ÷1.8)"},
		"b.spec.ts": {Secs: 10, Source: "run 20261120-100000"},
		"c.spec.ts": {Secs: 10, Source: "run 20261120-100000 as orders.spec.ts (git renamed it)" + splitSourceNote +
			", scaled 31→2 tests"},
		"d.spec.ts": {Secs: 10, Source: "run 20261120-100000 as x/d.spec.ts (git renamed it)"},
	}}

	var b strings.Builder

	p.print(&b, specs)

	line := ""

	for _, l := range strings.Split(b.String(), "\n") {
		if strings.Contains(l, "times ") {
			line = l
		}
	}

	for _, want := range []string{"1 from a recorded full run on more than 3 workers (÷ its measured slowdown)",
		"1 from a recorded full run,", "1 from a record of the spec deleted in the commit that added it",
		"1 from a record of the path git renamed it from"} {
		if !strings.Contains(line+",", want) {
			t.Errorf("times line %q lacks %q", line, want)
		}
	}
}
