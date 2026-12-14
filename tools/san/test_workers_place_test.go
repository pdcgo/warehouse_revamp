package main

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"strings"
	"testing"

	"github.com/urfave/cli/v3"
)

// The worker cap is per place (backlog #164, workflow_decision.md#e2e-runs-locally-or-on-another-pc, owner
// 2026-11-28: "B"): the e2e PC (development.yaml ssh:, and its own san in the runner) takes up to 16 — the owner runs
// 10 there; this machine (local:, a local `san test full --workers N`) keeps 1 to 6.

// workerYAML is the owner's file shape with the two worker_test values set.
func workerYAML(typ string, ssh, local int) string {
	y := strings.Replace(ownerShapeYAML, "type: ssh", "type: "+typ, 1)
	y = strings.Replace(y, "    worker_test: 4\n", fmt.Sprintf("    worker_test: %d\n", ssh), 1)

	return strings.Replace(y, "    worker_test: 1\n", fmt.Sprintf("    worker_test: %d\n", local), 1)
}

func TestDevConfigWorkerCapIsPerPlace(t *testing.T) {
	t.Setenv(inRunnerEnv, "")

	for _, c := range []struct {
		name       string
		yaml       string
		refused    string // "" = accepted
		workers    int
		remotePlan bool
	}{
		{"the owner's 10 on the e2e PC", workerYAML("ssh", 10, 1), "", 10, true},
		{"16 on the e2e PC", workerYAML("ssh", 16, 1), "", 16, true},
		{"17 on the e2e PC", workerYAML("ssh", 17, 1), "e2e_test.ssh.worker_test 17 — want 1 to 16", 0, false},
		{"6 on this machine", workerYAML("local", 4, 6), "", 6, false},
		{"7 on this machine", workerYAML("local", 4, 7), "e2e_test.local.worker_test 7 — want 1 to 6", 0, false},
		{"7 under local while the run is sent", workerYAML("ssh", 10, 7), "e2e_test.local.worker_test 7 — want 1 to 6", 0,
			false},
		// each section against ITS place's cap, whichever type is chosen
		{"type local keeps the e2e PC's 10", workerYAML("local", 10, 1), "", 1, false},
	} {
		cfg, err := parseDevConfig([]byte(c.yaml))

		if c.refused != "" {
			if err == nil || !strings.Contains(err.Error(), c.refused) {
				t.Fatalf("%s: want %q, got %v", c.name, c.refused, err)
			}

			continue
		}

		if err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}

		if cfg.Workers() != c.workers || (cfg.Place() == e2eSSH) != c.remotePlan {
			t.Fatalf("%s: workers %d place %s", c.name, cfg.Workers(), cfg.Place())
		}
	}
}

// The runner's checkout on the e2e PC has no development.yaml: docker-compose.yaml's SAN_E2E_IN_RUNNER is how the san
// there knows its place — so it checks the --workers it is handed against the e2e PC's cap, not this machine's.
func TestPlaceIsTheE2EPCInsideItsRunner(t *testing.T) {
	t.Setenv(inRunnerEnv, "")

	if p := (devConfig{}).Place(); p != e2eLocal {
		t.Fatalf("no file, here: %s", p)
	}

	t.Setenv(inRunnerEnv, "1")

	if p := (devConfig{}).Place(); p != e2eSSH {
		t.Fatalf("no file, in the runner: %s", p)
	}
}

func TestCheckWorkersNamesThePlacesCap(t *testing.T) {
	for _, c := range []struct {
		n     int
		place string
		want  string
	}{
		{10, e2eSSH, ""},
		{16, e2eSSH, ""},
		{17, e2eSSH, "--workers 17: want 1 to 16 on the e2e PC"},
		{0, e2eSSH, "--workers 0: want 1 to 16 on the e2e PC"},
		{6, e2eLocal, ""},
		{7, e2eLocal, "--workers 7: want 1 to 6 on this machine"},
		{10, "", "--workers 10: want 1 to 6 on this machine"},
	} {
		err := checkWorkers(c.n, c.place)

		got := ""
		if err != nil {
			got = err.Error()
		}

		if got != c.want {
			t.Fatalf("%d on %q: want %q, got %q", c.n, c.place, c.want, got)
		}
	}
}

// placeSpecs is a fake repo with twelve specs beside fakeRepo's auth.spec.ts — enough for ten workers to get one each.
func placeSpecs(t *testing.T) (string, []string) {
	t.Helper()

	files := map[string]string{}

	var specs []string

	for i := 1; i <= 12; i++ {
		s := fmt.Sprintf("s%02d.spec.ts", i)
		specs = append(specs, s)
		files["frontend/e2e/"+s] = "test(\"x\", async () => {});\n"
	}

	return fakeRepo(t, files), specs
}

func TestPlanWorkersTakesTenOnTheE2EPC(t *testing.T) {
	root, specs := placeSpecs(t)
	none := func(int) bool { return false }

	p, err := planWorkers(root, specs, 10, e2eSSH, "", none)
	if err != nil {
		t.Fatal(err)
	}

	if len(p.Workers) != 10 {
		t.Fatalf("%d workers, want 10", len(p.Workers))
	}

	w := p.Workers[9]
	if w.Name != "w10" || w.DB != testDBName+"_w10" || w.APIPort != 8190 || w.UIPort != 5190 ||
		w.Project != "warehouse-e2e-w10" || len(w.Units) == 0 {
		t.Fatalf("the tenth worker: %+v", w)
	}

	_, err = planWorkers(root, specs, 10, e2eLocal, "", none)
	if err == nil || err.Error() != "--workers 10: want 1 to 6 on this machine" {
		t.Fatalf("ten on this machine must be refused: %v", err)
	}

	_, err = planWorkers(root, specs, 17, e2eSSH, "", none)
	if err == nil || err.Error() != "--workers 17: want 1 to 16 on the e2e PC" {
		t.Fatalf("seventeen on the e2e PC must be refused: %v", err)
	}
}

// fullSent runs `san test full <args>` in root with the given development.yaml, sendRemote standing in for the trip.
func fullSent(t *testing.T, root, yaml string, args ...string) (remoteRequest, bool, string, error) {
	t.Helper()

	t.Setenv(inRunnerEnv, "")
	writeTree(t, root, map[string]string{devConfigFile: yaml})
	t.Chdir(root)

	var (
		got  remoteRequest
		sent bool
	)

	old := sendRemote

	t.Cleanup(func() { sendRemote = old })

	sendRemote = func(_ context.Context, _ string, _ devConfig, req remoteRequest, _ io.Writer) error {
		got, sent = req, true

		return nil
	}

	var out bytes.Buffer

	cmd := &cli.Command{Name: "san", Writer: &out, ErrWriter: &out, Commands: []*cli.Command{testCommand()}}
	err := cmd.Run(t.Context(), append([]string{"san", "test", "full"}, args...))

	return got, sent, out.String(), err
}

// The sending side: the owner's 10 travel to the e2e PC as --workers 10; 17 is refused here and nothing travels.
func TestTheE2EPCIsSentTheOwnersTenWorkers(t *testing.T) {
	root, _ := placeSpecs(t)

	req, sent, out, err := fullSent(t, root, workerYAML("ssh", 10, 1))
	if err != nil || !sent || strings.Join(req.Args, " ") != "--copy-dir /work/.san/frozen/copy --workers 10" ||
		!strings.Contains(out, "the e2e on 10 workers there") {
		t.Fatalf("type ssh, worker_test 10: sent=%v %+v err=%v\n%s", sent, req, err, out)
	}

	_, sent, _, err = fullSent(t, root, workerYAML("ssh", 10, 1), "--workers", "17")
	if sent || err == nil || err.Error() != "--workers 17: want 1 to 16 on the e2e PC" {
		t.Fatalf("--workers 17 for the e2e PC: sent=%v err=%v", sent, err)
	}

	_, sent, _, err = fullSent(t, root, workerYAML("local", 10, 1), "--dry-run", "--skip", "go", "--skip", "stories",
		"--workers", "7")
	if sent || err == nil || err.Error() != "--workers 7: want 1 to 6 on this machine" {
		t.Fatalf("--workers 7 on this machine: sent=%v err=%v", sent, err)
	}
}

// The e2e PC's side: its san, in the runner, on a checkout with no development.yaml, plans the --workers 10 it is
// handed; the same command on this machine is refused.
func TestTheRunnerTakesTheTenWorkersItIsHanded(t *testing.T) {
	root, _ := placeSpecs(t)
	noListeners(t)

	t.Setenv(inRunnerEnv, "1")

	out, err := runSan(t, root, "test", "full", "--dry-run", "--skip", "go", "--skip", "stories", "--workers", "10")
	if err != nil || !strings.Contains(out, "13 specs on 10 parallel workers") {
		t.Fatalf("in the runner, --workers 10: %v\n%s", err, out)
	}

	t.Setenv(inRunnerEnv, "")

	_, err = runSan(t, root, "test", "full", "--dry-run", "--skip", "go", "--skip", "stories", "--workers", "10")
	if err == nil || err.Error() != "--workers 10: want 1 to 6 on this machine" {
		t.Fatalf("here, --workers 10: %v", err)
	}
}
