package main

import (
	"bytes"
	"context"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/urfave/cli/v3"
)

// The tester's exact command forms under development.yaml type: ssh (owner, 2026-11-28: the first whole full on the
// other PC is the TESTER's, from its own worktree D:/pdcgo/warehouse_revamp_e2e). Each runs `san test …` as the
// tester types it, in a checkout of its own, with sendRemote standing in for the trip: it must travel unchanged in
// meaning, never fail on --isolated or --copy-dir, and name THAT checkout as the place its report comes back to.

// testerSends runs `san test <args>` in root with development.yaml type ssh and returns what would travel, the
// checkout it would come back to, and what san printed.
func testerSends(t *testing.T, root string, args ...string) (remoteRequest, string, string) {
	t.Helper()

	t.Setenv(inRunnerEnv, "")
	writeTree(t, root, map[string]string{devConfigFile: ownerShapeYAML})
	t.Chdir(root)

	var (
		got     remoteRequest
		gotRoot string
		sent    bool
	)

	old := sendRemote

	t.Cleanup(func() { sendRemote = old })

	sendRemote = func(_ context.Context, r string, _ devConfig, req remoteRequest, _ io.Writer) error {
		got, gotRoot, sent = req, r, true

		return nil
	}

	var out bytes.Buffer

	cmd := &cli.Command{Name: "san", Writer: &out, ErrWriter: &out, Commands: []*cli.Command{testCommand()}}

	err := cmd.Run(t.Context(), append([]string{"san", "test"}, args...))
	if err != nil {
		t.Fatalf("san test %s: %v\n%s", strings.Join(args, " "), err, out.String())
	}

	if !sent {
		t.Fatalf("san test %s sent nothing to the other PC:\n%s", strings.Join(args, " "), out.String())
	}

	return got, gotRoot, out.String()
}

func comesBackTo(t *testing.T, a, b string) {
	t.Helper()

	if !strings.EqualFold(filepath.Clean(a), filepath.Clean(b)) {
		t.Fatalf("the report must come back to the checkout that sent the run: %s, not %s", b, a)
	}
}

func TestTesterAffectedIsolatedRunsOnTheOtherPC(t *testing.T) {
	root := fakeRepo(t, nil)

	req, back, out := testerSends(t, root, "affected", "--files", "backend/a.go,frontend/src/b.tsx", "--run",
		"--isolated")

	if req.Kind != "affected" || strings.Join(req.Args, " ") != "--run --files backend/a.go,frontend/src/b.tsx" {
		t.Fatalf("got %+v", req)
	}

	if !strings.Contains(out, "--isolated ignored") {
		t.Fatalf("--isolated is accepted with one line:\n%s", out)
	}

	comesBackTo(t, root, back)
}

func TestTesterSmokeIsolatedRunsOnTheOtherPC(t *testing.T) {
	root := fakeRepo(t, nil)

	req, back, out := testerSends(t, root, "smoke", "--isolated")

	if req.Kind != "smoke" || len(req.Args) != 0 || req.Commit != "" {
		t.Fatalf("got %+v", req)
	}

	if !strings.Contains(out, "--isolated ignored") {
		t.Fatalf("--isolated is accepted with one line:\n%s", out)
	}

	comesBackTo(t, root, back)
}

func TestTesterFullWithACopyDirRunsOnTheOtherPC(t *testing.T) {
	root := fakeRepo(t, nil)
	copyDir := filepath.Join(t.TempDir(), "san_frozen_new")

	req, back, out := testerSends(t, root, "full", "--copy-dir", copyDir)

	if req.Kind != "full" || strings.Join(req.Args, " ") != "--copy-dir /work/.san/frozen/copy --workers 4" {
		t.Fatalf("the whole full run there, on ssh.worker_test's 4 workers: %+v", req)
	}

	if !strings.Contains(out, "--copy-dir ignored") || !strings.Contains(out, "last_green.json here moves only when") {
		t.Fatalf("--copy-dir is accepted with one line:\n%s", out)
	}

	_, err := os.Stat(copyDir)
	if err == nil {
		t.Fatalf("nothing is copied here: %s exists", copyDir)
	}

	comesBackTo(t, root, back)

	req, _, _ = testerSends(t, root, "full", "--copy-dir", copyDir, "--skip", "go", "--skip", "stories", "--spec",
		"a.spec.ts", "--spec", "b.spec.ts")

	want := "--copy-dir /work/.san/frozen/copy --workers 4 --skip go --skip stories --spec a.spec.ts --spec b.spec.ts"
	if got := strings.Join(req.Args, " "); got != want {
		t.Fatalf("a partial run:\ngot  %s\nwant %s", got, want)
	}
}

func TestTesterAcceptRunRunsOnTheOtherPC(t *testing.T) {
	root, dir := acceptRepo(t, func(rec *RunRecord, dir string) {
		rec.Stories = &PartResult{Passed: 2551, Log: "stories.log"}
		rec.E2E.Batches = append(rec.E2E.Batches, &BatchResult{N: 2, Worker: "w1", Exit: 1,
			Specs: []string{"a_ok.spec.ts", "b_broken.spec.ts", "c_ok.spec.ts"}, Log: "D:/gone/w1-b2.log"})

		err := os.WriteFile(filepath.Join(dir, "w1-b2.json"), []byte(fixture(t, "pw_missing_import.json")), 0o644)
		if err != nil {
			t.Fatal(err)
		}
	})

	err := writeJSON(filepath.Join(dir, "remote.json"), remoteRecord{Run: acceptStamp + "-full-PC-warehouse_revamp_e2e",
		Commit: testSHA, Kind: "full"})
	if err != nil {
		t.Fatal(err)
	}

	req, back, _ := testerSends(t, root, "accept-run", acceptStamp)

	if req.Kind != "accept-run" || strings.Join(req.Args, " ") != acceptStamp || req.Commit != testSHA ||
		req.ReportOf != acceptStamp+"-full-PC-warehouse_revamp_e2e" || req.Only != acceptStamp {
		t.Fatalf("re-run there, on the run's commit, in the run's own folder: %+v", req)
	}

	comesBackTo(t, root, back)
}
