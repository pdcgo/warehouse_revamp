package main

import (
	"bytes"
	"fmt"
	"strings"
	"testing"
	"time"
)

// A BATCH'S CAP BESIDE N WORKERS (backlog #269; owner, 2026-12-04: "B — N workers × its estimate",
// workflow_decision.md#e2e-runs-locally-or-on-another-pc): max(3, N) × its estimate — 3× up to three workers, N× beside
// more — with the floors kept: 590 s beside other workers, capFor's 590 s / the restock family's 1500 s on ONE.

// capPlan is an n-worker plan whose first worker runs one batch of each estimate in secs.
func capPlan(n int, secs ...float64) *workerPlan {
	p := &workerPlan{}

	for i := 0; i < n; i++ {
		w := &e2eWorker{Name: fmt.Sprintf("w%d", i+1)}

		if i == 0 {
			for j, s := range secs {
				w.Batches = append(w.Batches, []string{fmt.Sprintf("s%d.spec.ts", j)})
				w.BatchSecs = append(w.BatchSecs, s)
			}
		}

		p.Workers = append(p.Workers, w)
	}

	return p
}

func TestWorkerBatchCapIsMaxOfThreeAndNTimesItsEstimate(t *testing.T) {
	cases := []struct {
		workers int
		secs    float64
		want    time.Duration
		why     string
	}{
		{1, 400, 1200 * time.Second, "one worker: 3×"},
		{1, 100, batchCap, "one worker: the 590 s floor"},
		{2, 400, 1200 * time.Second, "two workers: still 3×"},
		{3, 400, 1200 * time.Second, "three workers: still 3×"},
		{4, 400, 1600 * time.Second, "four workers: 4×"},
		{6, 400, 2400 * time.Second, "six workers — the e2e PC's count: 6×"},
		{8, 400, 3200 * time.Second, "eight workers — where 3× cut 16 of 38 batches: 8×"},
		{6, 50, workerBatchCapMin, "six workers × 50 s is 300 s: the 590 s floor stays"},
	}

	for _, tc := range cases {
		p := capPlan(tc.workers, tc.secs)

		got := p.batchCap(p.Workers[0], 0)
		if got != tc.want {
			t.Errorf("%s: %d workers, about %.0fs — cap %s, want %s", tc.why, tc.workers, tc.secs, got, tc.want)
		}
	}

	for n, want := range map[int]int{1: 3, 2: 3, 3: 3, 4: 4, 6: 6, 10: 10, 16: 16} {
		if got := capHeadroomFor(n); got != want {
			t.Errorf("capHeadroomFor(%d) = %d, want %d", n, got, want)
		}
	}

	// On ONE worker the restock family keeps its 1500 s floor, and grows past it at 3× (#75).
	family := []string{"restock.spec.ts", "restock_warehouse_wants_to_accept.spec.ts"}
	one := &workerPlan{Workers: []*e2eWorker{{Name: "w1", Batches: [][]string{family, family},
		BatchSecs: []float64{300, 600}}}}

	if got := one.batchCap(one.Workers[0], 0); got != longSpecCap {
		t.Errorf("the restock family's floor on one worker: %s", got)
	}

	if got := one.batchCap(one.Workers[0], 1); got != 1800*time.Second {
		t.Errorf("the restock family past its floor on one worker: %s, want 30m0s", got)
	}
}

// The dry run says the rule it plans with: N× beside N workers, 3× up to three.
func TestWorkerPlanPrintsItsCapHeadroom(t *testing.T) {
	for n, want := range map[int]string{3: "capped at 3× its estimate (max(3, workers)), at least 9m50s",
		6: "capped at 6× its estimate (max(3, workers)), at least 9m50s"} {
		p := capPlan(n, 400)

		var out bytes.Buffer
		p.print(&out, nil)

		if !strings.Contains(out.String(), want) {
			t.Errorf("%d workers: the plan lacks %q:\n%s", n, want, out.String())
		}

		line := fmt.Sprintf("· about 400s · cap %s", p.batchCap(p.Workers[0], 0))
		if !strings.Contains(out.String(), line) {
			t.Errorf("%d workers: the batch line lacks %q:\n%s", n, line, out.String())
		}
	}
}

// The run's own cap on the e2e PC follows the plan (#168): beside 6 workers its e2e part is the slowest worker's 6×
// caps added up — the same batches cost twice their 3× caps.
func TestRemoteCapBesideSixWorkersSumsTheirSixfoldCaps(t *testing.T) {
	wp := &workerPlan{Workers: []*e2eWorker{
		{Name: "w1", Batches: [][]string{{"a.spec.ts"}, {"b.spec.ts"}}, BatchSecs: []float64{100, 400}}, // 600 + 2400
		{Name: "w2", Batches: [][]string{{"c.spec.ts"}}, BatchSecs: []float64{700}},                     // 4200
		{Name: "w3"}, {Name: "w4"}, {Name: "w5"}, {Name: "w6"},
	}}

	if wp.capsOf(wp.Workers[0]) != 3000*time.Second || wp.capsOf(wp.Workers[1]) != 4200*time.Second {
		t.Fatalf("a worker's caps beside 6: w1 %s, w2 %s", wp.capsOf(wp.Workers[0]), wp.capsOf(wp.Workers[1]))
	}

	c := fullRemoteCap(true, true, wp)

	// 1800 go + 1200 Storybook + 45 template + 4200 w2 + 600 merge = 7845 s; a tenth of it as the margin; cold 20 min
	sum := 7845 * time.Second
	if want := sum + sum/remoteCapMarginShare + remoteColdCost; c.Total != want {
		t.Fatalf("6 workers: cap %s, want %s: %s", c.Total, want, c)
	}

	if !strings.Contains(c.String(), "1h10m0s w2's 1 batch caps (the most of 6 workers)") {
		t.Fatalf("the slowest worker's 6× caps name the e2e part: %s", c)
	}
}
