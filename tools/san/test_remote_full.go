package main

import (
	"archive/tar"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
)

// `san test full` and `san test accept-run` on the OTHER PC (backlog #154 phase 2, docs/tools/san.md#test-on-another-pc).
// With development.yaml's e2e_test.type ssh, the whole Level 3 run happens there, through runRemote (test_remote.go):
//
//   - full: the runner runs `san test full` on the commit's checkout — its go test, its Storybook run and its e2e, with
//     --skip / --spec / --story / --go as here; the e2e on development.yaml's ssh.worker_test workers (the owner's 4)
//     unless --workers is given, each its own server and database there, as here. The frozen copy goes inside that
//     checkout (remoteFrozenCopy) — nothing edits it meanwhile (the run holds the PC's lock), but the full run's
//     steps are the same as here. The report (e2e_report/runs/<stamp>/) comes back; last_green.json here moves only
//     when the run moved its own there — go, Storybook and every e2e batch green, not partial — to the fingerprint the
//     runner took of the commit's checkout.
//   - accept-run <stamp>: for a run that ran there (its remote.json), the rules are checked HERE on the report that
//     came back — a refusal sends nothing — and the load-failed files re-run THERE, on that run's commit, in that
//     run's own folder (its e2e_report mounted again); its run.json, summary.md and accept-* logs come back.

// fullWorkers is full's --workers: the flag when given, else the chosen place's worker_test in development.yaml (the
// other PC's 4, this machine's 1), else 1.
func fullWorkers(cfg devConfig, set bool, flag int) int {
	if set {
		return flag
	}

	return cfg.Workers()
}

// fullRemoteArgs is `san test full` for the runner: the same parts, specs, stories and packages, the workers decided
// here, and the frozen copy inside the checkout there. --copy-dir and --times name things on this machine and are left
// out, each with a line; --shared-db (this machine's old single-database e2e) is refused.
func fullRemoteArgs(opts fullOptions, out io.Writer) ([]string, error) {
	if opts.SharedDB {
		return nil, errors.New("--shared-db is this machine's old single-database e2e — it does not run on the other " +
			"PC (set type: local in development.yaml to run it here)")
	}

	if opts.CopyDir != "" {
		fmt.Fprintf(out, "  (--copy-dir ignored: on the other PC the frozen copy is %s, inside its checkout)\n",
			remoteFrozenCopy)
	}

	if opts.Times != "" {
		fmt.Fprintln(out, "  (--times ignored: it names a file here — the other PC gets this checkout's recorded spec "+
			"times instead)")
	}

	args := []string{"--copy-dir", remoteFrozenCopy, "--workers", strconv.Itoa(opts.Workers)}
	if opts.KeepCopy {
		args = append(args, "--keep-copy")
	}

	for _, f := range []struct {
		flag string
		vals []string
	}{{"--skip", opts.Skip}, {"--spec", opts.Specs}, {"--story", opts.Stories}, {"--go", opts.GoPkgs}} {
		for _, v := range f.vals {
			args = append(args, f.flag, filepath.ToSlash(v))
		}
	}

	return args, nil
}

// seedTimes is the recorded spec times a run there plans its batches with: every run.json of this checkout that holds
// the NEWEST recorded time of some spec — the runs recordedTimes takes each spec's time from (an e2e timed on at most
// maxTimedWorkers workers, or on more through a measured slowdown — runSlowdown, #271 —, newest first) — as
// runs/<stamp>/run.json, so the plan there reads the very times a plan
// here reads (the batches, their caps, and the cap of the whole run, test_remote_cap.go). The run's report folder
// there starts empty — without them its batches are planned by test counts alone. Until #168 it sent the newest 8
// such runs: one-spec partial re-runs crowded out the whole run that timed the rest, 138 of 196 specs fell back to
// 6.5 s a test, and three batches of the 6-worker full run 20261129-090520 — planned at 572, 455 and 318 s where the
// recorded times said 914, 823 and 611 s — were cut at their caps with no failure.
func seedTimes(root string) (*bytes.Buffer, []string, error) {
	runs := filepath.Join(reportDir(root), "runs")

	entries, err := os.ReadDir(runs)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil, nil
	}

	if err != nil {
		return nil, nil, err
	}

	sort.Slice(entries, func(i, j int) bool { return entries[i].Name() > entries[j].Name() })

	var b bytes.Buffer

	tw := tar.NewWriter(&b)

	var names []string

	timed := map[string]bool{}

	for _, e := range entries {
		if !e.IsDir() || !runStampRe.MatchString(e.Name()) {
			continue
		}

		raw, err := os.ReadFile(filepath.Join(runs, e.Name(), "run.json"))
		if err != nil {
			continue
		}

		var rec RunRecord

		err = json.Unmarshal(raw, &rec)
		if err != nil || rec.E2E == nil || len(rec.E2E.Specs) == 0 {
			continue
		}

		_, ok := runSlowdown(filepath.Join(runs, e.Name()), &rec)
		if !ok {
			continue // a worker count no slowdown is measured for: recordedTimes skips it too
		}

		if !timesNewSpec(&rec, timed) {
			continue // every spec it timed, a newer run timed too: the plan there never reads it
		}

		// A run before #271 on more workers said it ran headed only in its remote.json, which stays here: the copy
		// sent says it itself, so the plan there divides by the same slowdown.
		if !rec.Headed && len(rec.Workers) > maxTimedWorkers && runHeaded(filepath.Join(runs, e.Name()), &rec) {
			rec.Headed = true

			raw, err = json.MarshalIndent(&rec, "", "  ")
			if err != nil {
				return nil, nil, err
			}
		}

		err = tw.WriteHeader(&tar.Header{Name: "runs/" + e.Name() + "/run.json", Mode: 0o644, Size: int64(len(raw)),
			Typeflag: tar.TypeReg})
		if err != nil {
			return nil, nil, err
		}

		_, err = tw.Write(raw)
		if err != nil {
			return nil, nil, err
		}

		names = append(names, e.Name())
	}

	err = tw.Close()
	if err != nil {
		return nil, nil, err
	}

	if len(names) == 0 {
		return nil, nil, nil
	}

	return &b, names, nil
}

// timesNewSpec says whether a run times a spec no newer run did — by recordedTimes' rule: tests ran and seconds were
// recorded — and marks every spec it times.
func timesNewSpec(rec *RunRecord, timed map[string]bool) bool {
	fresh := false

	for name, s := range rec.E2E.Specs {
		tests := s.Passed + s.Failed + s.Flaky + s.Skipped
		if timed[name] || tests == 0 || s.Secs <= 0 {
			continue
		}

		timed[name] = true
		fresh = true
	}

	return fresh
}

// runFullRemote is `san test full` under type ssh.
func runFullRemote(ctx context.Context, root string, cfg devConfig, opts fullOptions, commit string, out io.Writer) error {
	args, err := fullRemoteArgs(opts, out)
	if err != nil {
		return err
	}

	seed, seeded, err := seedTimes(root)
	if err != nil {
		return err
	}

	// the cap there follows the plan of what is sent (#168)
	limit, err := fullRemoteCapOf(root, opts)
	if err != nil {
		return err
	}

	screen := "headless"
	if !cfg.Headless() {
		screen = "headed — the browsers on that PC's own screen"
	}

	if !opts.skips("e2e") {
		fmt.Fprintf(out, "→ the e2e on %d workers there (%s), each its own server and database; %d recorded runs "+
			"here give its spec times\n", opts.Workers, screen, len(seeded))
	}

	if partial, why := opts.partial(); partial {
		fmt.Fprintf(out, "→ a partial run (%s) — last_green.json does not move\n", why)
	} else {
		fmt.Fprintln(out, "→ last_green.json here moves only when go, Storybook and every e2e batch are green there")
	}

	return sendRemote(ctx, root, cfg, remoteRequest{Kind: "full", Args: args, Commit: commit, Seed: seed,
		Seeded: seeded, Cap: limit}, out)
}

// runStampRe is a full run's stamp — a folder of e2e_report/runs/.
var runStampRe = regexp.MustCompile(`^\d{8}-\d{6}$`)

// remoteRunOf reads the remote.json a run's report came back with; nil when the run ran on this machine.
func remoteRunOf(dir string) (*remoteRecord, error) {
	b, err := os.ReadFile(filepath.Join(dir, "remote.json"))
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}

	if err != nil {
		return nil, err
	}

	var rr remoteRecord

	err = json.Unmarshal(b, &rr)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", filepath.Join(dir, "remote.json"), err)
	}

	if rr.Run == "" || rr.Commit == "" {
		return nil, fmt.Errorf("%s names no run or commit on the other PC", filepath.Join(dir, "remote.json"))
	}

	return &rr, nil
}

// acceptRemote is `san test accept-run <stamp>` under type ssh. there skips the check here (hidden --there): the
// other PC's san decides, a refusal included — to prove the path there end to end.
func acceptRemote(ctx context.Context, root string, cfg devConfig, req acceptRequest, dryRun, there bool,
	out io.Writer) error {
	if !runStampRe.MatchString(req.Stamp) {
		return refused("%q is not a run's stamp (a folder of e2e_report/runs/, e.g. 20261128-120000)", req.Stamp)
	}

	rep := reportDir(root)
	dir := filepath.Join(rep, "runs", req.Stamp)

	rr, err := remoteRunOf(dir)
	if err != nil {
		return err
	}

	if rr == nil {
		_, err = os.Stat(filepath.Join(dir, "run.json"))
		if err == nil {
			return refused("%s ran on THIS machine, not on the other PC — its files re-run where it ran: set "+
				"type: local in development.yaml to accept it here", req.Stamp)
		}
	}

	if rr == nil && there {
		return refused("%s has no remote.json — not a run of the other PC", req.Stamp)
	}

	// the cap there: the re-runs this plan makes (#168); --there makes none here, so the fixed figure
	var limit remoteCap

	if there {
		fmt.Fprintf(out, "→ --there: not checked here — the other PC's san decides (run %s, commit %.12s)\n", rr.Run,
			rr.Commit)
	} else {
		// The same rules as here, on the report that came back: a refusal costs no trip to the other PC.
		p, err := planAccept(rep, req)
		if err != nil {
			return err
		}

		if rr == nil {
			return refused("%s has no remote.json — not a run of the other PC", req.Stamp)
		}

		p.print(out, fmt.Sprintf("on the other PC (%s), on the run's commit %.12s, in the run's own folder there",
			cfg.Where(), rr.Commit))

		limit = acceptRemoteCap(p)
		fmt.Fprintf(out, "  capped there at %s\n", limit)
	}

	if dryRun {
		fmt.Fprintln(out, "\n(dry run: nothing sent, nothing re-run, last_green.json not moved)")

		return nil
	}

	args := []string{req.Stamp}
	for _, n := range req.Named {
		args = append(args, "--rerun", n)
	}

	if req.Reason != "" {
		args = append(args, "--reason", req.Reason)
	}

	return sendRemote(ctx, root, cfg, remoteRequest{Kind: "accept-run", Args: args, Commit: rr.Commit, ReportOf: rr.Run,
		Only: req.Stamp, Cap: limit}, out)
}
