package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// The owner's development.yaml shape (workflow_decision.md#e2e-runs-locally-or-on-another-pc), with a fake password.
const ownerShapeYAML = `e2e_test:
  type: ssh # can be 'ssh' 'local'
  headless: false

  ssh:
    worker_test: 4
    host: 192.168.1.100
    user: pdc
    password: not-the-real-one

  local:
    worker_test: 1
`

func TestDevConfigNoFileIsTheLocalRun(t *testing.T) {
	c, err := readDevConfig(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}

	if c.Found || c.Remote() || !c.Headless() || c.Workers() != 1 || c.Where() != "this machine" {
		t.Fatalf("no file must be today's run (local, headless, 1 worker): %+v", c)
	}
}

func TestDevConfigOwnersFileIsTheOtherPC(t *testing.T) {
	root := t.TempDir()

	err := os.WriteFile(filepath.Join(root, devConfigFile), []byte(ownerShapeYAML), 0o600)
	if err != nil {
		t.Fatal(err)
	}

	c, err := readDevConfig(root)
	if err != nil {
		t.Fatal(err)
	}

	if !c.Found || !c.Remote() || c.Headless() || c.Workers() != 4 {
		t.Fatalf("type ssh: remote, headed, the ssh section's 4 workers — got remote=%v headless=%v workers=%d",
			c.Remote(), c.Headless(), c.Workers())
	}

	if c.E2E.SSH.Addr() != "192.168.1.100:22" || c.Where() != "pdc@192.168.1.100:22" {
		t.Fatalf("addr %q where %q", c.E2E.SSH.Addr(), c.Where())
	}
}

func TestDevConfigTypeLocalUsesTheLocalSection(t *testing.T) {
	c, err := parseDevConfig([]byte(strings.Replace(ownerShapeYAML, "type: ssh", "type: local", 1)))
	if err != nil {
		t.Fatal(err)
	}

	if c.Remote() || c.Workers() != 1 || c.Headless() {
		t.Fatalf("type local: this machine, local.worker_test 1, headless false as written — %+v", c.E2E.Local)
	}
}

func TestDevConfigHeadlessDefaultsToTrue(t *testing.T) {
	c, err := parseDevConfig([]byte("e2e_test:\n  type: local\n"))
	if err != nil {
		t.Fatal(err)
	}

	if !c.Headless() || c.Workers() != 1 {
		t.Fatalf("a file without headless/worker_test is headless on 1 worker: headless=%v workers=%d", c.Headless(),
			c.Workers())
	}
}

func TestDevConfigRefusesAnUnknownType(t *testing.T) {
	_, err := parseDevConfig([]byte("e2e_test:\n  type: docker\n"))
	if err == nil || !strings.Contains(err.Error(), "want ssh or local") {
		t.Fatalf("want a refusal naming ssh or local, got %v", err)
	}
}

func TestDevConfigSSHNeedsHostUserPassword(t *testing.T) {
	_, err := parseDevConfig([]byte("e2e_test:\n  type: ssh\n  ssh:\n    host: h\n"))
	if err == nil || !strings.Contains(err.Error(), "user, password") {
		t.Fatalf("want the missing keys named, got %v", err)
	}
}

func TestDevConfigNeverPrintsThePassword(t *testing.T) {
	c, err := parseDevConfig([]byte(ownerShapeYAML))
	if err != nil {
		t.Fatal(err)
	}

	for _, s := range []string{fmt.Sprintf("%v", c), fmt.Sprintf("%+v", c), fmt.Sprintf("%#v", c.E2E.SSH),
		fmt.Sprint(c.E2E.SSH)} {
		if strings.Contains(s, "not-the-real-one") {
			t.Fatalf("the password leaked into a formatted config: %s", s)
		}
	}

	_, err = parseDevConfig([]byte("e2e_test:\n  ssh:\n    password: not-the-real-one\n  bad: [\n"))
	if err == nil || strings.Contains(err.Error(), "not-the-real-one") {
		t.Fatalf("a parse error must not quote the file: %v", err)
	}
}

// e2e_test.ask_first (owner, 2026-11-28): false drops the yes before a due full run; true, no key or no file asks.
func TestDevConfigAskFirst(t *testing.T) {
	cases := []struct {
		name string
		yaml string
		want bool
	}{
		{"false", strings.Replace(ownerShapeYAML, "headless: false\n", "headless: false\n  ask_first: false\n", 1), false},
		{"true", strings.Replace(ownerShapeYAML, "headless: false\n", "headless: false\n  ask_first: true\n", 1), true},
		{"no key", ownerShapeYAML, true},
	}

	for _, c := range cases {
		cfg, err := parseDevConfig([]byte(c.yaml))
		if err != nil {
			t.Fatal(err)
		}

		if cfg.AskFirst() != c.want {
			t.Errorf("%s: AskFirst()=%v, want %v", c.name, cfg.AskFirst(), c.want)
		}
	}

	cfg, err := readDevConfig(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}

	if !cfg.AskFirst() {
		t.Error("no development.yaml must ask first, as always")
	}
}

// worktreeLayout lays out <dir>/main, a main checkout (a .git FOLDER), and <dir>/wt, a linked worktree of it as `git
// worktree add` writes one: a .git FILE naming main/.git/worktrees/wt, whose commondir is "../.." — the tester's
// D:/pdcgo/warehouse_revamp_e2e. The gitdir line is absolute or relative to wt.
func worktreeLayout(t *testing.T, absGitdir bool) (string, string) {
	t.Helper()

	dir := t.TempDir()
	main := filepath.Join(dir, "main")
	wt := filepath.Join(dir, "wt")
	admin := filepath.Join(main, ".git", "worktrees", "wt")

	err := os.MkdirAll(admin, 0o755)
	if err != nil {
		t.Fatal(err)
	}

	err = os.MkdirAll(wt, 0o755)
	if err != nil {
		t.Fatal(err)
	}

	err = os.WriteFile(filepath.Join(admin, "commondir"), []byte("../..\n"), 0o644)
	if err != nil {
		t.Fatal(err)
	}

	gitdir := filepath.ToSlash(admin)
	if !absGitdir {
		gitdir = "../main/.git/worktrees/wt"
	}

	err = os.WriteFile(filepath.Join(wt, ".git"), []byte("gitdir: "+gitdir+"\n"), 0o644)
	if err != nil {
		t.Fatal(err)
	}

	return main, wt
}

// Owner, 2026-11-28 ("switch A"): ONE development.yaml, the main checkout's — the tester's worktree reads it too, and
// a copy of its own is ignored.
func TestDevConfigAWorktreeReadsTheMainCheckoutsFile(t *testing.T) {
	for _, abs := range []bool{true, false} {
		main, wt := worktreeLayout(t, abs)

		err := os.WriteFile(filepath.Join(main, devConfigFile), []byte(ownerShapeYAML), 0o600)
		if err != nil {
			t.Fatal(err)
		}

		err = os.WriteFile(filepath.Join(wt, devConfigFile), []byte("e2e_test:\n  type: local\n"), 0o600)
		if err != nil {
			t.Fatal(err)
		}

		if got := mainCheckout(wt); filepath.Clean(got) != filepath.Clean(main) {
			t.Fatalf("absolute gitdir %v: main checkout %q, want %q", abs, got, main)
		}

		c, err := readDevConfig(wt)
		if err != nil {
			t.Fatal(err)
		}

		if !c.Found || !c.Remote() || c.Workers() != 4 {
			t.Fatalf("absolute gitdir %v: the worktree must read the main checkout's file (ssh, 4 workers), "+
				"not its own copy (local) — got found=%v remote=%v workers=%d", abs, c.Found, c.Remote(), c.Workers())
		}
	}
}

// The main checkout's file gone: the worktree's stale copy does not bring the other PC back — the run is local.
func TestDevConfigAWorktreeWithoutTheMainFileIsTheLocalRun(t *testing.T) {
	_, wt := worktreeLayout(t, true)

	err := os.WriteFile(filepath.Join(wt, devConfigFile), []byte(ownerShapeYAML), 0o600)
	if err != nil {
		t.Fatal(err)
	}

	c, err := readDevConfig(wt)
	if err != nil {
		t.Fatal(err)
	}

	if c.Found || c.Remote() {
		t.Fatalf("no file in the main checkout must be today's local run, whatever the worktree holds: %+v", c.E2E.Type)
	}
}

// The main checkout itself, a folder that is no checkout (a frozen copy), and a submodule (a .git file with no
// commondir) read their own file, as before.
func TestDevConfigTheMainCheckoutAndOtherFoldersReadTheirOwn(t *testing.T) {
	main, _ := worktreeLayout(t, true)

	plain := t.TempDir()

	sub := filepath.Join(main, "backend", "pkgs", "lib")
	mods := filepath.Join(main, ".git", "modules", "lib")
	for _, d := range []string{sub, mods} {
		err := os.MkdirAll(d, 0o755)
		if err != nil {
			t.Fatal(err)
		}
	}

	err := os.WriteFile(filepath.Join(sub, ".git"), []byte("gitdir: ../../../.git/modules/lib\n"), 0o644)
	if err != nil {
		t.Fatal(err)
	}

	for _, root := range []string{main, plain, sub} {
		if got := mainCheckout(root); got != root {
			t.Fatalf("%s: main checkout %q, want itself", root, got)
		}

		err = os.WriteFile(filepath.Join(root, devConfigFile), []byte(ownerShapeYAML), 0o600)
		if err != nil {
			t.Fatal(err)
		}

		c, err := readDevConfig(root)
		if err != nil {
			t.Fatal(err)
		}

		if !c.Found || !c.Remote() {
			t.Fatalf("%s must read its own file", root)
		}
	}
}
