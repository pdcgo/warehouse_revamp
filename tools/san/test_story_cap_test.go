package main

import (
	"bytes"
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// #545 (docs/development_lifecycle_decision.md#a-file-that-fails-to-load-is-re-run-once, 🔄 2026-12-23): a full run —
// `san test full`, and `san test accept-run` judging one — caps each story at 30 s; every other story run keeps
// vitest's own 15 s (browser mode), so a builder's slow story still shows early.

func TestStoryArgvCapsEachStoryAtTheFullRunsCap(t *testing.T) {
	if fullStoryTimeout != 30*time.Second {
		t.Fatalf("a full run's story cap is %s — the owner's pick is 30 s", fullStoryTimeout)
	}

	vitest := filepath.Join("node_modules", "vitest", "vitest.mjs")

	got := strings.Join(storyArgv(), " ")
	want := "node " + vitest + " run --project=storybook --testTimeout=30000"

	if got != want {
		t.Fatalf("every story file: %q, want %q", got, want)
	}

	// the files come after the flag — vitest reads each later argument as a file filter
	got = strings.Join(storyArgv("src/a.stories.tsx", "src/b.stories.tsx"), " ")
	want = "node " + vitest + " run --project=storybook --testTimeout=30000 src/a.stories.tsx src/b.stories.tsx"

	if got != want {
		t.Fatalf("named files: %q, want %q", got, want)
	}

	if storyCapLabel() != "30 s a story" {
		t.Fatalf("the label reads %q", storyCapLabel())
	}
}

func TestPlanFullCapsEachStoryAt30s(t *testing.T) {
	root := t.TempDir()
	now := time.Date(2026, 12, 23, 9, 0, 0, 0, time.Local)

	plan, err := planFull(root, fullOptions{Skip: []string{"go", "e2e"}}, now)
	if err != nil {
		t.Fatal(err)
	}

	if !contains(plan.Stories, "--testTimeout=30000") || plan.Stories[len(plan.Stories)-1] != "--testTimeout=30000" {
		t.Fatalf("the full Storybook run's argv %q lacks the 30 s cap (or names a file)", plan.Stories)
	}

	var out bytes.Buffer

	plan.print(&out, &Fingerprint{}, nil)

	if !strings.Contains(out.String(), "--testTimeout=30000") || !strings.Contains(out.String(), "30 s a story") {
		t.Fatalf("the plan does not name the story cap:\n%s", out.String())
	}

	// --story: the cap stays, the files follow it
	plan, err = planFull(root, fullOptions{Skip: []string{"go", "e2e"}, Stories: []string{"src/a.stories.tsx"}}, now)
	if err != nil {
		t.Fatal(err)
	}

	got := strings.Join(plan.Stories, " ")
	if !strings.HasSuffix(got, "--project=storybook --testTimeout=30000 src/a.stories.tsx") {
		t.Fatalf("a --story run's argv %q", got)
	}
}

// The re-run of one story file (a full run's load re-run, and accept-run's) passes the cap too: a fake vitest.mjs in a
// scratch frontend prints the arguments it was given into the re-run's log.
func TestVitestFileRunnerCapsEachStoryAt30s(t *testing.T) {
	_, err := exec.LookPath("node")
	if err != nil {
		t.Skip("no node on PATH")
	}

	frontend := t.TempDir()
	dir := filepath.Join(frontend, "node_modules", "vitest")

	err = os.MkdirAll(dir, 0o755)
	if err != nil {
		t.Fatal(err)
	}

	err = os.WriteFile(filepath.Join(dir, "vitest.mjs"), []byte("console.log('ARGS ' + process.argv.slice(2).join(' '))\n"),
		0o644)
	if err != nil {
		t.Fatal(err)
	}

	logPath := filepath.Join(t.TempDir(), "stories-rerun-1.log")
	r := vitestFileRunner(frontend)(context.Background(), "src/a.stories.tsx", logPath)

	b, err := os.ReadFile(logPath)
	if err != nil {
		t.Fatal(err)
	}

	if !strings.Contains(string(b), "ARGS run --project=storybook --testTimeout=30000 src/a.stories.tsx") {
		t.Fatalf("the re-run's vitest got:\n%s", b)
	}

	if r.StoryCapSecs != 30 {
		t.Fatalf("the re-run's record names a %d s cap, want 30", r.StoryCapSecs)
	}
}

// The run record names the cap: run.json's story_cap_secs, and a line in summary.md's Storybook section and under its
// re-run table.
func TestRunSummaryNamesTheStoryCap(t *testing.T) {
	rec := &RunRecord{ID: "20261223-090000", Kind: "full", Started: time.Date(2026, 12, 23, 9, 0, 0, 0, time.Local),
		Stories: &PartResult{Passed: 812, Log: "stories.log", Where: "vitest browser port :6116", StoryCapSecs: 30},
		Reruns: []*Rerun{{Part: "stories", File: "src/a.stories.tsx", Kind: "load", Why: "Failed to import test file",
			Where: "the frozen copy", Green: true, Result: "✓ green", Log: "stories-rerun-1.log", StoryCapSecs: 30}}}

	md := runSummary(rec)

	for _, want := range []string{"Each story capped at 30 s (vitest `--testTimeout`).",
		"Each story re-run capped at 30 s (vitest `--testTimeout`)."} {
		if !strings.Contains(md, want) {
			t.Errorf("summary.md lacks %q:\n%s", want, md)
		}
	}

	j, err := writeAndReadRun(t, rec)
	if err != nil {
		t.Fatal(err)
	}

	if j.Stories.StoryCapSecs != 30 || j.Reruns[0].StoryCapSecs != 30 {
		t.Fatalf("run.json lost the cap: stories %d, re-run %d", j.Stories.StoryCapSecs, j.Reruns[0].StoryCapSecs)
	}

	// a record from before #545 (no cap recorded) says nothing about one
	rec.Stories.StoryCapSecs, rec.Reruns[0].StoryCapSecs = 0, 0

	if md = runSummary(rec); strings.Contains(md, "capped at") {
		t.Fatalf("an old record names a cap:\n%s", md)
	}
}

func writeAndReadRun(t *testing.T, rec *RunRecord) (*RunRecord, error) {
	t.Helper()

	path := filepath.Join(t.TempDir(), "run.json")

	err := writeJSON(path, rec)
	if err != nil {
		return nil, err
	}

	return readRun(path)
}

// Only a full run raises the cap: the story project's config sets none, so a builder's own `npx vitest run
// --project=storybook <files>` keeps vitest's browser default (15 s) and a slow story shows early.
func TestBuildersStoryRunsKeepVitestsOwnCap(t *testing.T) {
	b, err := os.ReadFile(filepath.Join("..", "..", "frontend", "vitest.config.ts"))
	if err != nil {
		t.Fatal(err)
	}

	if strings.Contains(string(b), "testTimeout") {
		t.Fatal("frontend/vitest.config.ts sets testTimeout — a builder's story run would no longer keep vitest's 15 s " +
			"(#545: only a full run raises it, from san's command line)")
	}
}
