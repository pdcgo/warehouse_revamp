package main

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"testing"
	"time"
)

// Tests of `san test full` and `san test accept-run` on the other PC, and of pruning there (backlog #154 phase 2).

func sshConfig(t *testing.T) devConfig {
	t.Helper()

	c, err := parseDevConfig([]byte(ownerShapeYAML))
	if err != nil {
		t.Fatal(err)
	}

	return c
}

func TestFullWorkersComeFromThePlaceUnlessGiven(t *testing.T) {
	ssh := sshConfig(t)

	if n := fullWorkers(ssh, false, defaultWorkers); n != 4 {
		t.Fatalf("type ssh, no --workers: the owner's ssh.worker_test 4, got %d", n)
	}

	if n := fullWorkers(ssh, true, 2); n != 2 {
		t.Fatalf("--workers 2 wins over worker_test, got %d", n)
	}

	local, err := parseDevConfig([]byte("e2e_test:\n  type: local\n  local:\n    worker_test: 1\n  ssh:\n    worker_test: 4\n"))
	if err != nil {
		t.Fatal(err)
	}

	if n := fullWorkers(local, false, defaultWorkers); n != 1 {
		t.Fatalf("type local: local.worker_test 1, got %d", n)
	}

	if n := fullWorkers(devConfig{}, false, defaultWorkers); n != 1 {
		t.Fatalf("no development.yaml: 1 worker, got %d", n)
	}
}

func TestFullRemoteArgsCarryThePartsAndCopyInsideTheCheckout(t *testing.T) {
	var out bytes.Buffer

	// A story as this OS names it — src\x.stories.tsx on Windows, src/x.stories.tsx on Linux — goes to the other PC
	// (Linux) posix either way.
	story := filepath.FromSlash("src/x.stories.tsx")

	args, err := fullRemoteArgs(fullOptions{Workers: 4, Skip: []string{"go", "stories"}, Specs: []string{"a.spec.ts",
		"b.spec.ts"}, Stories: []string{story}, GoPkgs: []string{"./backend/services/team_service/..."},
		CopyDir: "D:/x", Times: "old/summary.txt", KeepCopy: true}, &out)
	if err != nil {
		t.Fatal(err)
	}

	want := "--copy-dir /work/.san/frozen/copy --workers 4 --keep-copy --skip go --skip stories --spec a.spec.ts " +
		"--spec b.spec.ts --story src/x.stories.tsx --go ./backend/services/team_service/..."
	if got := strings.Join(args, " "); got != want {
		t.Fatalf("got  %s\nwant %s", got, want)
	}

	if !strings.Contains(out.String(), "--copy-dir ignored") || !strings.Contains(out.String(), "--times ignored") {
		t.Fatalf("a flag naming this machine's files is left out with one line each:\n%s", out.String())
	}

	_, err = fullRemoteArgs(fullOptions{Workers: 1, SharedDB: true}, io.Discard)
	if err == nil || !strings.Contains(err.Error(), "--shared-db") {
		t.Fatalf("--shared-db is this machine's old e2e — refused there: %v", err)
	}
}

func acceptJob() jobParams {
	p := testJob(false)
	p.Kind = "accept-run"
	p.Args = []string{"20261128-120000"}
	p.ReportOf = "20261128-110000-full-PC-warehouse_revamp"
	p.ReportDir = p.L.Base + "/runs/" + p.ReportOf + "/e2e_report"

	return p
}

func TestJobScriptAcceptRunMountsTheEndedRunsFolder(t *testing.T) {
	s, err := render(jobScript, acceptJob())
	if err != nil {
		t.Fatal(err)
	}

	for _, want := range []string{
		"REPORTDIR='/home/pdc/warehouse_revamp_e2e/runs/20261128-110000-full-PC-warehouse_revamp/e2e_report'",
		`[ -d "$REPORTDIR/runs" ] || { say "✗ run 20261128-110000-full-PC-warehouse_revamp's folder is gone`,
		"finish 7",
		`-v "$REPORTDIR:/work/e2e_report"`,
		"case \"$x\" in '20261127-190000-smoke-PC-warehouse_revamp'|'20261128-110000-full-PC-warehouse_revamp') continue",
	} {
		if !strings.Contains(s, want) {
			t.Fatalf("accept-run's run.sh lacks %q:\n%s", want, s)
		}
	}

	inner, err := render(innerScript, acceptJob())
	if err != nil {
		t.Fatal(err)
	}

	if !strings.Contains(inner, "exec /san-bin/san-abc 'test' 'accept-run' '20261128-120000'") {
		t.Fatalf("inner.sh:\n%s", inner)
	}
}

func TestJobScriptCleansADeadRunsCopyAndLocksAfterTheLock(t *testing.T) {
	s, err := render(jobScript, testJob(false))
	if err != nil {
		t.Fatal(err)
	}

	lock := strings.Index(s, "flock -n 9")
	prune := strings.Index(s, "\nprune\n")
	clean := strings.Index(s, `rm -rf "$REPO/.san/frozen"`)
	locks := strings.Index(s, `rm -f "$REPO/frontend/.e2e-lock" "$REPO"/frontend/.e2e-lock.*`)
	run := strings.Index(s, `"${RC[@]}" run`)

	if lock < 0 || prune < lock || clean < prune || locks < 0 || run < clean {
		t.Fatalf("pruning and a dead run's leftovers go only while this run holds the lock, before it runs "+
			"(lock %d, prune %d, copy %d, locks %d, run %d)", lock, prune, clean, locks, run)
	}
}

func bashForTests(t *testing.T) string {
	t.Helper()

	bash, err := exec.LookPath("bash")
	if err != nil {
		t.Skip("no bash here")
	}

	low := strings.ToLower(bash)
	if strings.Contains(low, "system32") || strings.Contains(low, "windowsapps") {
		t.Skip("only WSL's bash here, which cannot read this test's paths")
	}

	return bash
}

func touchAt(t *testing.T, path string, at time.Time) {
	t.Helper()

	err := os.MkdirAll(filepath.Dir(path), 0o755)
	if err != nil {
		t.Fatal(err)
	}

	_, err = os.Stat(path)
	if err != nil {
		err = os.WriteFile(path, []byte("x"), 0o644)
		if err != nil {
			t.Fatal(err)
		}
	}

	err = os.Chtimes(path, at, at)
	if err != nil {
		t.Fatal(err)
	}
}

func names(t *testing.T, dir string) []string {
	t.Helper()

	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}

	var out []string
	for _, e := range entries {
		out = append(out, e.Name())
	}

	sort.Strings(out)

	return out
}

// Pruning, run for real in bash on a folder of its own: the newest ten run folders, san builds and submodule tars
// stay, and never this run's own nor the folder an accept-run re-runs in — even when they are the oldest.
func TestPruneKeepsTheNewestAndNeverThisRunsFiles(t *testing.T) {
	bash := bashForTests(t)
	base := filepath.ToSlash(t.TempDir())
	now := time.Now()

	sub := submodule{Path: "backend/pkgs/x", SHA: strings.Repeat("a", 40)}
	p := jobParams{L: remoteLayout{Base: base, Run: "20261101-000000-full-PC-w"}, San: "san-ffffffffffffffff",
		Subs: []submodule{sub}, ImageTag: "cur", ReportOf: "20261102-000000-full-PC-w", Keep: 10, KeepImages: 2,
		Sender: "PC-w"}

	runFolder := func(name, sender string) {
		touchAt(t, filepath.Join(base, "runs", name, "run.log"), now)

		if sender != "" {
			err := os.WriteFile(filepath.Join(base, "runs", name, "info.json"),
				[]byte(runInfo{Run: name, Sender: sender, Kind: "smoke"}.json()+"\n"), 0o644)
			if err != nil {
				t.Fatal(err)
			}
		}
	}

	for i := 0; i < 13; i++ {
		runFolder("20261128-1000"+twoDigits(i)+"-smoke-PC-w", p.Sender)
	}

	runFolder(p.L.Run, p.Sender)
	runFolder(p.ReportOf, p.Sender)

	// The other checkout's runs (the tester's worktree sends here too) and a folder with no info.json are never this
	// sender's to prune, however old.
	for i := 0; i < 3; i++ {
		runFolder("20261001-0000"+twoDigits(i)+"-full-PC-w_e2e", "PC-w_e2e")
	}

	runFolder("20261001-000009-smoke-unknown", "")

	for i := 0; i < 11; i++ {
		touchAt(t, filepath.Join(base, "bin", "san-"+strings.Repeat(twoDigits(i), 8)), now.Add(-time.Duration(i)*time.Minute))
		touchAt(t, filepath.Join(base, "subs", "backend_pkgs_x-"+strings.Repeat(twoDigits(i), 20)+".tar"),
			now.Add(-time.Duration(i)*time.Minute))
	}

	touchAt(t, filepath.Join(base, "bin", p.San), now.Add(-time.Hour))
	touchAt(t, filepath.Join(base, "subs", sub.TarName()), now.Add(-time.Hour))
	touchAt(t, filepath.Join(base, "bin", "san-dead.tmp"), now.Add(-48*time.Hour))
	touchAt(t, filepath.Join(base, "bundles", "old.bundle"), now.Add(-48*time.Hour))
	touchAt(t, filepath.Join(base, "bundles", "waiting.bundle"), now)

	var fn bytes.Buffer

	err := pruneScript.Execute(&fn, p)
	if err != nil {
		t.Fatal(err)
	}

	script := "set -u\nBASE='" + base + "'\nsay() { printf '%s\\n' \"$*\"; }\n" + fn.String() +
		"dk() { if [ \"$1 $2\" = 'image ls' ]; then printf '%s\\n' NEWEST cur B C D; else echo \"$*\" >> \"$BASE/dk.log\"; fi; }\n" +
		"prune\n"
	f := filepath.Join(base, "prune.sh")

	err = os.WriteFile(f, []byte(script), 0o644)
	if err != nil {
		t.Fatal(err)
	}

	out, err := exec.Command(bash, f).CombinedOutput()
	if err != nil {
		t.Fatalf("prune: %v\n%s", err, out)
	}

	runs := names(t, filepath.Join(base, "runs"))
	if len(runs) != 16 || !contains(runs, p.L.Run) || !contains(runs, p.ReportOf) ||
		contains(runs, "20261128-100002-smoke-PC-w") || !contains(runs, "20261128-100003-smoke-PC-w") ||
		!contains(runs, "20261001-000000-full-PC-w_e2e") || !contains(runs, "20261001-000009-smoke-unknown") {
		t.Fatalf("want this sender's newest 10 run folders + this run's + the accepted run's, and every other "+
			"sender's, got %v\n%s", runs, out)
	}

	bins := names(t, filepath.Join(base, "bin"))
	if len(bins) != 11 || !contains(bins, p.San) || contains(bins, "san-"+strings.Repeat("10", 8)) ||
		contains(bins, "san-dead.tmp") {
		t.Fatalf("want the newest 10 san builds + this run's (a day-old .tmp gone), got %v", bins)
	}

	tars := names(t, filepath.Join(base, "subs"))
	if len(tars) != 11 || !contains(tars, sub.TarName()) {
		t.Fatalf("want the newest 10 submodule tars + this run's, got %v", tars)
	}

	if b := names(t, filepath.Join(base, "bundles")); len(b) != 1 || b[0] != "waiting.bundle" {
		t.Fatalf("only a day-old bundle goes (a waiting run's fresh one stays), got %v", b)
	}

	dk, err := os.ReadFile(filepath.Join(base, "dk.log"))
	if err != nil || string(dk) != "image rm warehouse-revamp-e2e-runner:C\nimage rm warehouse-revamp-e2e-runner:D\n" {
		t.Fatalf("want this run's image and the 2 newest others kept, C and D removed, got %q %v", dk, err)
	}

	if !strings.Contains(string(out), "→ pruned (the newest 10 kept): 3 run folders, 1 san builds, 1 submodule tars, "+
		"2 runner images — disk ~:") {
		t.Fatalf("the job's log says what went and the disk before and after:\n%s", out)
	}
}

func twoDigits(i int) string {
	return string(rune('0'+i/10)) + string(rune('0'+i%10))
}

func TestCopyBackPicksTheRunsReportsNotTheSeededOnes(t *testing.T) {
	if g := strings.Join(reportGlobs(remoteRequest{Kind: "smoke"}), " "); g != "level2/*" {
		t.Fatalf("smoke: %s", g)
	}

	if g := strings.Join(reportGlobs(remoteRequest{Kind: "full"}), " "); g != "runs/*" {
		t.Fatalf("full: %s", g)
	}

	g := strings.Join(reportGlobs(remoteRequest{Kind: "accept-run", Only: "20261128-120000"}), " ")
	if g != "runs/20261128-120000/run.json runs/20261128-120000/summary.md runs/20261128-120000/accept-*" {
		t.Fatalf("accept-run brings back only what it changes: %s", g)
	}

	members, reports := pickReports("runs/20261128-120000\nruns/20261116-084552\n\n", []string{"20261116-084552"})
	if strings.Join(members, " ") != "runs/20261128-120000" || strings.Join(reports, " ") != "20261128-120000" {
		t.Fatalf("the seeded run (spec times sent from here) never comes back: %v %v", members, reports)
	}

	members, reports = pickReports("runs/S/run.json\nruns/S/summary.md\nruns/S/accept-20261128-130000\n", nil)
	if len(members) != 3 || strings.Join(reports, " ") != "S" {
		t.Fatalf("accept-run: %v %v", members, reports)
	}
}

func writeRun(t *testing.T, root string, rec *RunRecord) string {
	t.Helper()

	dir := filepath.Join(reportDir(root), "runs", rec.ID)

	err := writeJSON(filepath.Join(dir, "run.json"), rec)
	if err != nil {
		t.Fatal(err)
	}

	return dir
}

func TestSeedTimesSendsOnlyRunsThatTimedFewWorkers(t *testing.T) {
	root := t.TempDir()
	specs := map[string]*SpecResult{"orders.spec.ts": {Counts: Counts{Passed: 3}, Secs: 40}}

	writeRun(t, root, &RunRecord{ID: "20261120-100000", Kind: "full", E2E: &E2EResult{Specs: specs}})
	writeRun(t, root, &RunRecord{ID: "20261121-100000", Kind: "full", E2E: &E2EResult{Specs: specs},
		Workers: []*e2eWorker{{Name: "w1"}, {Name: "w2"}, {Name: "w3"}, {Name: "w4"}}})
	writeRun(t, root, &RunRecord{ID: "20261122-100000", Kind: "full"})

	err := os.MkdirAll(filepath.Join(reportDir(root), "runs", "not-a-stamp"), 0o755)
	if err != nil {
		t.Fatal(err)
	}

	b, seeded, err := seedTimes(root)
	if err != nil {
		t.Fatal(err)
	}

	if strings.Join(seeded, " ") != "20261120-100000" || b == nil {
		t.Fatalf("only a run timed on at most %d workers, or on a count a slowdown is measured for (not 4), plans "+
			"the workers there: %v", maxTimedWorkers, seeded)
	}

	tr := tar.NewReader(b)

	h, err := tr.Next()
	if err != nil || h.Name != "runs/20261120-100000/run.json" {
		t.Fatalf("got %v %v", h, err)
	}
}

func TestAdoptRemoteGreenMovesLastGreenOnlyForAWholeGreenFull(t *testing.T) {
	root := t.TempDir()
	lastGreen := filepath.Join(reportDir(root), "last_green.json")

	fp := &Fingerprint{Version: 1, Files: map[string]string{"go.mod": "abc"}}

	for _, c := range []struct {
		name string
		rec  RunRecord
	}{
		{"partial", RunRecord{ID: "20261128-100000", Kind: "full", Green: true, MovedGreen: true, Partial: true}},
		{"red", RunRecord{ID: "20261128-100001", Kind: "full"}},
		{"smoke", RunRecord{ID: "20261128-100002", Kind: "smoke", Green: true, MovedGreen: true}},
	} {
		dir := writeRun(t, root, &c.rec)

		err := writeJSON(filepath.Join(dir, "fingerprint.json"), fp)
		if err != nil {
			t.Fatal(err)
		}

		err = adoptRemoteGreen(root, dir, &c.rec, io.Discard)
		if err != nil {
			t.Fatal(err)
		}

		_, err = os.Stat(lastGreen)
		if err == nil {
			t.Fatalf("%s: last_green.json must not move", c.name)
		}
	}

	rec := RunRecord{ID: "20261128-110000", Kind: "full", Green: true, MovedGreen: true, Fingerprint: fp.Sum()}
	dir := writeRun(t, root, &rec)

	err := writeJSON(filepath.Join(dir, "fingerprint.json"), fp)
	if err != nil {
		t.Fatal(err)
	}

	err = adoptRemoteGreen(root, dir, &rec, io.Discard)
	if err != nil {
		t.Fatal(err)
	}

	lg, err := readFingerprint(lastGreen)
	if err != nil || lg.Run != rec.ID || lg.Files["go.mod"] != "abc" {
		t.Fatalf("a whole green full run there: last_green.json here is its fingerprint — %+v %v", lg, err)
	}
}

func TestAcceptRunOnTheOtherPCChecksHereFirst(t *testing.T) {
	root := t.TempDir()
	cfg := sshConfig(t)
	cfg.E2E.SSH.Host = "192.0.2.1" // TEST-NET: a dial would fail with a different error

	err := acceptRemote(t.Context(), root, cfg, acceptRequest{Stamp: "../x"}, false, false, io.Discard)
	if err == nil || !strings.Contains(err.Error(), "not a run's stamp") {
		t.Fatalf("a stamp is checked before it names a folder there: %v", err)
	}

	writeRun(t, root, &RunRecord{ID: "20261128-100000", Kind: "full"})

	err = acceptRemote(t.Context(), root, cfg, acceptRequest{Stamp: "20261128-100000"}, false, false, io.Discard)
	if err == nil || !strings.Contains(err.Error(), "ran on THIS machine") {
		t.Fatalf("a run of this machine is not sent to the other PC: %v", err)
	}

	dir := writeRun(t, root, &RunRecord{ID: "20261128-110000", Kind: "full", Partial: true, PartialWhy: "--spec"})

	err = writeJSON(filepath.Join(dir, "remote.json"), remoteRecord{Run: "20261128-105500-full-PC-w", Commit: testSHA})
	if err != nil {
		t.Fatal(err)
	}

	err = acceptRemote(t.Context(), root, cfg, acceptRequest{Stamp: "20261128-110000"}, false, false, io.Discard)
	if err == nil || !strings.Contains(err.Error(), "is a partial run") {
		t.Fatalf("the rules are checked here on the report that came back, nothing sent: %v", err)
	}

	err = acceptRemote(t.Context(), root, cfg, acceptRequest{Stamp: "20261128-120000"}, false, false, io.Discard)
	if err == nil || !strings.Contains(err.Error(), "no run 20261128-120000") {
		t.Fatalf("no such run: %v", err)
	}

	err = acceptRemote(t.Context(), root, cfg, acceptRequest{Stamp: "20261128-120000"}, false, true, io.Discard)
	if err == nil || !strings.Contains(err.Error(), "has no remote.json") {
		t.Fatalf("--there still needs a run of the other PC: %v", err)
	}
}

func TestFingerprintSkipsASubmodulesGitFile(t *testing.T) {
	root := t.TempDir()

	for _, f := range []string{"backend/a.go", "backend/pkgs/x/.git", "backend/pkgs/x/b.go"} {
		touchAt(t, filepath.Join(root, filepath.FromSlash(f)), time.Now())
	}

	fp, err := takeFingerprint(root)
	if err != nil {
		t.Fatal(err)
	}

	if _, ok := fp.Files["backend/pkgs/x/.git"]; ok || len(fp.Files) != 2 {
		t.Fatalf("a submodule's .git file is no source file — the other PC's checkout has none: %v", fp.Files)
	}
}

func TestGzippedRoundTrips(t *testing.T) {
	want := bytes.Repeat([]byte("san binary "), 50000)

	zr, err := gzip.NewReader(gzipped(bytes.NewReader(want)))
	if err != nil {
		t.Fatal(err)
	}

	got, err := io.ReadAll(zr)
	if err != nil && !errors.Is(err, io.EOF) {
		t.Fatal(err)
	}

	if !bytes.Equal(got, want) {
		t.Fatalf("got %d bytes back of %d", len(got), len(want))
	}
}

func TestAcceptRunNamesWhereItReRan(t *testing.T) {
	t.Setenv(inRunnerEnv, "")

	if w := acceptWhere(); w != "the live tree" {
		t.Fatalf("here: %q", w)
	}

	t.Setenv(inRunnerEnv, "1")

	if w := acceptWhere(); w != "the other PC, on the run's commit" {
		t.Fatalf("in the runner the acceptance records the other PC: %q", w)
	}
}

// On Linux npm's node_modules/.bin/* are symlinks (vite, playwright): the frozen copy makes them again — relative,
// inside node_modules — or the copy's `npm run dev` dies "vite: not found" (#154 trial T2, 2026-11-28).
func TestACopyKeepsOnlyLinksThatStayInside(t *testing.T) {
	nm := filepath.Join("x", "node_modules")

	for _, c := range []struct {
		path, target string
		want         bool
	}{
		{filepath.Join(nm, ".bin", "vite"), filepath.Join("..", "vite", "bin", "vite.js"), true},
		{filepath.Join(nm, "@scope", "pkg"), filepath.Join("..", "other"), true},
		{filepath.Join(nm, ".bin", "evil"), filepath.Join("..", "..", "..", "etc", "passwd"), false},
		{filepath.Join(nm, ".bin", "up"), "..", true},
		{filepath.Join(nm, "pkg"), "..", false},
		{filepath.Join(nm, ".bin", "abs"), filepath.Join(string(filepath.Separator), "usr", "bin", "node"), false},
		{filepath.Join(nm, ".bin", "empty"), "", false},
	} {
		if got := linkStaysInside(nm, c.path, c.target); got != c.want {
			t.Fatalf("%s → %s: got %v, want %v", c.path, c.target, got, c.want)
		}
	}
}
