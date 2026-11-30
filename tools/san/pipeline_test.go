package main

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// The `pipeline run` tests run THIS test binary as `san` (TestPipelineHelperProcess), so they read the command's
// real exit code and output — what an operator or a script sees — from a folder made to look like a checkout. No
// database: the steps are plain bash.

// TestPipelineHelperProcess is not a test of its own: the tests below start this binary with
// SAN_PIPELINE_HELPER=1 and san's arguments after "--", and it runs san's main with them.
func TestPipelineHelperProcess(t *testing.T) {
	if os.Getenv("SAN_PIPELINE_HELPER") != "1" {
		t.Skip("the helper process of the pipeline run tests")
	}

	args := []string{"san"}

	for i, a := range os.Args {
		if a == "--" {
			args = append(args, os.Args[i+1:]...)

			break
		}
	}

	os.Args = args

	main()
	os.Exit(0)
}

// runSanProcess runs `san <args>` in dir and returns everything it printed and its exit code.
func runSanProcess(t *testing.T, dir string, args ...string) (string, int) {
	t.Helper()

	cmd := exec.Command(os.Args[0], append([]string{"-test.run=^TestPipelineHelperProcess$", "--"}, args...)...)
	cmd.Dir = dir
	cmd.Env = append(os.Environ(), "SAN_PIPELINE_HELPER=1")

	out, err := cmd.CombinedOutput()
	if err == nil {
		return string(out), 0
	}

	var exit *exec.ExitError
	if !errors.As(err, &exit) {
		t.Fatalf("san %s did not run: %v", strings.Join(args, " "), err)
	}

	return string(out), exit.ExitCode()
}

// newPipelineCheckout makes a folder findRepoRoot takes for a checkout (go.mod beside backend/services) and writes
// each file into it, relative to its root.
func newPipelineCheckout(t *testing.T, files map[string]string) string {
	t.Helper()

	root := t.TempDir()
	files["go.mod"] = "module example.com/checkout\n"

	err := os.MkdirAll(filepath.Join(root, "backend", "services"), 0o755)
	if err != nil {
		t.Fatal(err)
	}

	for name, text := range files {
		path := filepath.Join(root, filepath.FromSlash(name))

		err = os.MkdirAll(filepath.Dir(path), 0o755)
		if err != nil {
			t.Fatal(err)
		}

		err = os.WriteFile(path, []byte(text), 0o644)
		if err != nil {
			t.Fatal(err)
		}
	}

	return root
}

var runFolderLine = regexp.MustCompile(`(?m)^run folder: (.+?)\r?$`)

// runFolder is the folder the output's `run folder:` line names; it must exist under root's cache folder.
func runFolder(t *testing.T, root, out string) string {
	t.Helper()

	m := runFolderLine.FindStringSubmatch(out)
	if m == nil {
		t.Fatalf("no `run folder:` line in the output:\n%s", out)
	}

	dir := m[1]

	cache := filepath.Join(root, ".san_ops_pipeline_cache") + string(filepath.Separator)
	if !strings.HasPrefix(strings.ToLower(dir), strings.ToLower(cache)) {
		t.Fatalf("run folder %s is not under %s", dir, cache)
	}

	_, err := os.Stat(filepath.Join(dir, "summary.md"))
	if err != nil {
		t.Fatalf("the run folder has no summary.md: %v", err)
	}

	return dir
}

func TestPipelineRunPassingFileExitsZero(t *testing.T) {
	root := newPipelineCheckout(t, map[string]string{
		"pipeline/ok.yaml": "name: ok\njobs:\n  hello:\n    steps:\n      - run: echo hello from the step\n",
	})

	out, code := runSanProcess(t, root, "pipeline", "run", "./pipeline/ok.yaml")
	if code != 0 {
		t.Fatalf("exit %d, want 0:\n%s", code, out)
	}

	dir := runFolder(t, root, out)

	log, err := os.ReadFile(filepath.Join(dir, "hello.log"))
	if err != nil {
		t.Fatal(err)
	}

	if !strings.Contains(string(log), "hello from the step") {
		t.Errorf("hello.log lacks the step's output:\n%s", log)
	}
}

func TestPipelineRunFailingStepExitsNonZero(t *testing.T) {
	root := newPipelineCheckout(t, map[string]string{
		"pipeline/red.yaml": "name: red\njobs:\n  red:\n    steps:\n      - run: echo about to fail; exit 3\n",
	})

	out, code := runSanProcess(t, root, "pipeline", "run", "./pipeline/red.yaml")
	if code == 0 {
		t.Fatalf("exit 0 on a failing step, want non-zero:\n%s", out)
	}

	runFolder(t, root, out)

	if !strings.Contains(out, "pipeline red: failed") {
		t.Errorf("the output does not say the pipeline failed:\n%s", out)
	}
}

func TestPipelineRunMissingFileIsAClearError(t *testing.T) {
	root := newPipelineCheckout(t, map[string]string{})

	out, code := runSanProcess(t, root, "pipeline", "run", "./pipeline/nope.yaml")
	if code == 0 {
		t.Fatalf("exit 0 on a missing file, want non-zero:\n%s", out)
	}

	if !strings.Contains(out, "pipeline/nope.yaml: cannot read the pipeline file: no such file") {
		t.Errorf("the error does not name the missing file:\n%s", out)
	}

	_, err := os.Stat(filepath.Join(root, ".san_ops_pipeline_cache"))
	if !errors.Is(err, os.ErrNotExist) {
		t.Errorf("a refused file still made a run folder (stat: %v)", err)
	}

	out, code = runSanProcess(t, root, "pipeline", "run")
	if code == 0 || !strings.Contains(out, "pipeline run takes one pipeline file") {
		t.Errorf("no file: exit %d, want non-zero with the usage line:\n%s", code, out)
	}
}

// Started from a folder below the root, the file is the one the shell names, and the import inside it is read from
// the root — the folder the steps start in too.
func TestPipelineRunReadsImportsFromTheRoot(t *testing.T) {
	root := newPipelineCheckout(t, map[string]string{
		"pipeline/outer.yaml": "name: outer\njobs:\n  checks:\n    uses: pipeline/inner.yaml\n",
		"pipeline/inner.yaml": "name: inner\njobs:\n  mark:\n    steps:\n      - run: echo imported > imported.txt\n",
		"frontend/keep.txt":   "a folder below the root\n",
	})

	out, code := runSanProcess(t, filepath.Join(root, "frontend"), "pipeline", "run", "../pipeline/outer.yaml")
	if code != 0 {
		t.Fatalf("exit %d, want 0:\n%s", code, out)
	}

	runFolder(t, root, out)

	_, err := os.Stat(filepath.Join(root, "imported.txt"))
	if err != nil {
		t.Errorf("the imported job's step did not run in the root: %v", err)
	}
}

func TestPipelineRunVerboseStreamsEveryLine(t *testing.T) {
	root := newPipelineCheckout(t, map[string]string{
		"pipeline/ok.yaml": "name: ok\njobs:\n  hello:\n    steps:\n      - run: echo hello from the step\n",
	})

	out, code := runSanProcess(t, root, "pipeline", "run", "./pipeline/ok.yaml")
	if code != 0 || strings.Contains(out, "[hello] hello from the step") {
		t.Fatalf("without --verbose: exit %d, and the step's lines must stay in its log:\n%s", code, out)
	}

	out, code = runSanProcess(t, root, "pipeline", "run", "--verbose", "./pipeline/ok.yaml")
	if code != 0 {
		t.Fatalf("exit %d, want 0:\n%s", code, out)
	}

	if !strings.Contains(out, "[hello] hello from the step") {
		t.Errorf("--verbose did not print the step's line with its job in front:\n%s", out)
	}
}
