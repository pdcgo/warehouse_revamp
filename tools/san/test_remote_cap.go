package main

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"path/filepath"
	"strings"
	"time"
)

// HOW LONG A RUN SENT TO THE OTHER PC MAY TAKE THERE (backlog #168, docs/tools/san.md#how-long-a-run-there-may-take).
// The job there runs the runner under `timeout <cap>` (test_remote_job.go): a guard against a run that never ends,
// never a limit on a run still inside its own caps. So the cap FOLLOWS THE PLAN of the run that is sent, made here as
// the dry run makes it — the batches' own caps (each max(3, N) times its estimate beside N workers, at least its fixed
// cap, #75, #269) added up
// the way the run spends them: one after another on its one seat (affected, accept-run), or the slowest worker's share
// when a full run spreads them over N workers — plus a full run's go test and Storybook caps, the template, the
// HTML report's merge, the runner's cold first-run cost and a margin; never below smoke's. Until #168 affected and
// accept-run had a fixed 3 h, so a snapshot whose affected set was nearly the suite (a migration in inventory: 194
// specs, ~4 h on the e2e PC's one seat) was killed at exit 124 every time and could never turn green; full had 24 h,
// a guess.

const (
	// remoteColdCost is what the runner may spend before san starts on a first run — npm ci and a cold Go build
	// (inner.sh); the runner image's build is outside the cap. The figure smoke's cap has carried since #154 (the first
	// trial's whole first run took 15 min 48 s, the image build included).
	remoteColdCost = 20 * time.Minute
	// remoteCapMarginMin and remoteCapMarginShare make the margin: a tenth of the planned time, at least ten minutes
	// — the steps between batches (the cleanup, the Docker check), the copy, the fingerprint, a load re-run.
	remoteCapMarginMin   = 10 * time.Minute
	remoteCapMarginShare = 10
	// remoteNoPlanCap is an affected or accept-run run's cap when no plan is made here (accept-run --there, where the
	// other PC's san decides): the fixed figure every such run had before #168.
	remoteNoPlanCap = 3 * time.Hour
	// remoteNoPlanFullCap is the same for a full run: the 24 h it had before #168 (a guess; a full run sent from
	// here always has its plan).
	remoteNoPlanFullCap = 24 * time.Hour
)

// capPart is one part of a remote run's cap, in words.
type capPart struct {
	What string
	D    time.Duration
}

// remoteCap is a run's cap there and the parts it adds up from — the dry run and the send print both.
type remoteCap struct {
	Total time.Duration
	Parts []capPart
	Floor string // set when the sum came out below the least cap and was raised to it
}

func (c remoteCap) String() string {
	var parts []string
	for _, p := range c.Parts {
		parts = append(parts, fmt.Sprintf("%s %s", p.D.Round(time.Second), p.What))
	}

	s := c.Total.Round(time.Second).String()
	if len(parts) > 0 {
		s += " = " + strings.Join(parts, " + ")
	}

	if c.Floor != "" {
		s += " — raised to " + c.Floor
	}

	return s
}

// seconds is the cap as the job's `timeout` takes it.
func (c remoteCap) seconds() int {
	return int(c.Total.Seconds())
}

// smokeRemoteCap is smoke's cap there — the parts it has had since #154: its own 10 min budget, the template, and the
// runner's cold first run. Every other kind's cap is at least this.
func smokeRemoteCap() remoteCap {
	return remoteCap{
		Total: smokeCap + templateCost + remoteColdCost,
		Parts: []capPart{
			{"smoke's own budget", smokeCap},
			{"the template", templateCost},
			{"a cold npm ci and Go build", remoteColdCost},
		},
	}
}

// planRemoteCap adds the runner's cold first run and the margin to a plan's parts; never below smoke's cap.
func planRemoteCap(planned []capPart) remoteCap {
	var sum time.Duration
	for _, p := range planned {
		sum += p.D
	}

	margin := max(remoteCapMarginMin, sum/remoteCapMarginShare)

	parts := append([]capPart(nil), planned...)
	parts = append(parts,
		capPart{"a cold npm ci and Go build", remoteColdCost},
		capPart{"margin, a tenth, at least 10m", margin})

	c := remoteCap{Total: sum + remoteColdCost + margin, Parts: parts}

	least := smokeRemoteCap().Total
	if c.Total < least {
		c.Total = least
		c.Floor = "smoke's " + least.String()
	}

	return c
}

// level2RemoteCap is affected --run's cap there: its batches run one after another on the runner's one seat, each
// under its own cap (level2Batch.cap) — so the run can take their sum.
func level2RemoteCap(batches []level2Batch) remoteCap {
	var caps time.Duration
	for _, b := range batches {
		caps += b.cap()
	}

	return planRemoteCap([]capPart{
		{fmt.Sprintf("%d batches' caps one after another", len(batches)), caps},
		{"the template", templateCost},
		{"the HTML report's merge", htmlMergeCap},
	})
}

// capsOf is worker w's batches' caps added up — the longest its batches can run, one after another.
func (p *workerPlan) capsOf(w *e2eWorker) time.Duration {
	var d time.Duration
	for i := range w.Batches {
		d += p.batchCap(w, i)
	}

	return d
}

// fullRemoteCap is a full run's cap there: its go test's and Storybook's caps (the parts it runs), then the template
// and its e2e — the workers run at once, so the slowest worker's batch caps — and the HTML report's merge.
func fullRemoteCap(goTest, stories bool, wp *workerPlan) remoteCap {
	var parts []capPart

	if goTest {
		parts = append(parts, capPart{"go test's cap", goTestCap})
	}

	if stories {
		parts = append(parts, capPart{"Storybook's cap", storybookCap})
	}

	if wp != nil && len(wp.Workers) > 0 {
		slowest := wp.Workers[0]
		for _, w := range wp.Workers[1:] {
			if wp.capsOf(w) > wp.capsOf(slowest) {
				slowest = w
			}
		}

		e2e := fmt.Sprintf("%s's %d batch caps (the most of %d workers)", slowest.Name, len(slowest.Batches),
			len(wp.Workers))
		if len(wp.Workers) == 1 {
			e2e = fmt.Sprintf("%d batch caps one after another", len(slowest.Batches))
		}

		parts = append(parts,
			capPart{"the template", templateCost},
			capPart{e2e, wp.capsOf(slowest)},
			capPart{"the HTML report's merge", htmlMergeCap})
	}

	return planRemoteCap(parts)
}

// acceptRemoteCap is accept-run's cap there: each story file re-run alone under its cap, then each load-failed
// batch's fresh batches (each load-failed spec alone, then the rest together — e2eRerunGroups) under the batch's cap,
// as the re-run gives them (runE2ERerunGroups), one after another on the runner's one seat.
func acceptRemoteCap(p *acceptPlan) remoteCap {
	var parts []capPart

	n := len(p.Stories)
	if n > 0 {
		parts = append(parts, capPart{fmt.Sprintf("%d story files' re-run caps", n), time.Duration(n) * storyRerunCap})
	}

	var e2e time.Duration

	groups := 0

	for _, b := range p.E2E {
		for _, g := range e2eRerunGroups(b) {
			groups++

			c := b.Cap
			if c == 0 {
				c = capFor(g)
			}

			e2e += c
		}
	}

	if groups > 0 {
		parts = append(parts,
			capPart{fmt.Sprintf("%d fresh e2e batches' caps one after another", groups), e2e},
			capPart{"the HTML report's merge", htmlMergeCap})
	}

	return planRemoteCap(parts)
}

// remoteRunCap is how long the san step may take there: the cap the sender planned (req.Cap), else the kind's
// fixed figure — smoke's, or the old one for a kind sent without a plan (accept-run --there).
func remoteRunCap(req remoteRequest) remoteCap {
	if req.Cap.Total > 0 {
		return req.Cap
	}

	switch req.Kind {
	case "smoke":
		return smokeRemoteCap()
	case "affected", "accept-run":
		return remoteCap{Total: remoteNoPlanCap, Parts: []capPart{{"no plan made here — the fixed figure", remoteNoPlanCap}}}
	default:
		return remoteCap{Total: remoteNoPlanFullCap, Parts: []capPart{{"no plan made here — the fixed figure",
			remoteNoPlanFullCap}}}
	}
}

// affectedBatches is what affected --run runs for a trace: the specs it reached, each run WHOLE, and the smoke set,
// in batches — each capped by the estimate of the specs it runs whole, as a full run's are (#75).
func affectedBatches(ctx context.Context, root string, res *affectedResult, flows []smokeFlow) ([]level2Batch, error) {
	whole := map[string]bool{}
	for s := range res.Specs {
		whole[s] = true
	}

	wholeSpecs := make([]string, 0, len(whole))
	for s := range whole {
		wholeSpecs = append(wholeSpecs, s)
	}

	sortSpecs(wholeSpecs)

	times, err := estimateSpecTimes(root, wholeSpecs, "", testCounts(ctx, filepath.Join(root, "frontend"), wholeSpecs))
	if err != nil {
		return nil, err
	}

	return withEstimatedCaps(smokeBatches(flows, whole), whole, times), nil
}

// affectedRemoteCap is the cap of an affected --run sent to the other PC: the plan of the same files made here — the
// trace, the smoke set, the batches and their caps, with the spec times that travel with the run (seedTimes) — so
// the cap there follows what will run there.
func affectedRemoteCap(ctx context.Context, root string, changed []string) (remoteCap, error) {
	res, err := findAffected(root, changed)
	if err != nil {
		return remoteCap{}, err
	}

	flows, err := readSmoke(root)
	if errors.Is(err, fs.ErrNotExist) {
		return remoteCap{}, errNoSmoke
	}

	if err != nil {
		return remoteCap{}, err
	}

	batches, err := affectedBatches(ctx, root, res, flows)
	if err != nil {
		return remoteCap{}, err
	}

	return level2RemoteCap(batches), nil
}

// fullRemoteCapOf is the cap of a full run sent to the other PC: the parts it runs, and its e2e shared out over the
// workers it runs on there with the spec times that travel with it (seedTimes) — the ports are that PC's, so none
// are read here.
func fullRemoteCapOf(root string, opts fullOptions) (remoteCap, error) {
	var wp *workerPlan

	if !opts.skips("e2e") {
		specs := opts.Specs
		if len(specs) == 0 {
			all, err := specFiles(filepath.Join(root, "frontend"))
			if err != nil {
				return remoteCap{}, err
			}

			specs = all
		}

		var err error

		wp, err = planWorkers(root, specs, opts.Workers, opts.Place, "", nil)
		if err != nil {
			return remoteCap{}, err
		}
	}

	return fullRemoteCap(!opts.skips("go"), !opts.skips("stories"), wp), nil
}
