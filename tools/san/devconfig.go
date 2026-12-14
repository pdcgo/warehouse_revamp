package main

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	"gopkg.in/yaml.v3"
)

// development.yaml — the checkout's own, gitignored, settings for development tooling (backlog #154,
// docs/technical/development/workflow_decision.md#e2e-runs-locally-or-on-another-pc). Today it holds one section:
//
//	e2e_test:
//	  type: ssh        # 'ssh' or 'local' — names the section below that is used
//	  headless: false  # false: the browsers show on the screen of the machine that runs them
//	  ask_first: false # false: a full run `san test measure` finds DUE starts without the owner's yes
//	  ssh:
//	    worker_test: 4
//	    host: 192.168.1.100
//	    user: pdc
//	    password: …    # never printed, never put on a command line, a log or another file
//	  local:
//	    worker_test: 1
//
// No file, or `type: local`, is the run `san test` always made, on this machine. There is ONE file: the MAIN
// checkout's (D:/pdcgo/warehouse_revamp/development.yaml). A linked git worktree — the tester's
// D:/pdcgo/warehouse_revamp_e2e — reads the main checkout's file too, and a copy of its own is ignored (owner,
// 2026-11-28: one file, nothing to keep in step). A folder that is no git worktree reads its own.

const devConfigFile = "development.yaml"

// e2e places: where `san test` runs its e2e.
const (
	e2eLocal = "local"
	e2eSSH   = "ssh"
)

// devConfig is development.yaml.
type devConfig struct {
	E2E e2eConfig `yaml:"e2e_test"`

	// Found is false when the checkout has no development.yaml (everything is the default).
	Found bool `yaml:"-"`
}

// e2eConfig is development.yaml's e2e_test section.
type e2eConfig struct {
	Type     string `yaml:"type"`
	Headless *bool  `yaml:"headless"`
	// AskFirst is e2e_test.ask_first (owner, 2026-11-28): false — a full run the measurement says is due starts
	// without the owner's yes; true or no key — the one-line ask, as always.
	AskFirst *bool         `yaml:"ask_first"`
	SSH      e2eSSHPlace   `yaml:"ssh"`
	Local    e2eLocalPlace `yaml:"local"`
}

// e2eSSHPlace is e2e_test.ssh: the other PC the whole run moves to.
type e2eSSHPlace struct {
	WorkerTest int    `yaml:"worker_test"`
	Host       string `yaml:"host"`
	User       string `yaml:"user"`
	Password   string `yaml:"password"`
	// Port is the SSH port (default 22) — optional, not in the owner's file.
	Port int `yaml:"port"`
	// Display is the other PC's X display for headless: false (default ":0") — optional.
	Display string `yaml:"display"`
	// Dir is the folder on the other PC that holds its checkout, runs and caches (default
	// ~/warehouse_revamp_e2e) — optional.
	Dir string `yaml:"dir"`
}

// e2eLocalPlace is e2e_test.local: this machine.
type e2eLocalPlace struct {
	WorkerTest int `yaml:"worker_test"`
}

// String never shows the password — a config printed by mistake (a %v in an error) must not leak it.
func (p e2eSSHPlace) String() string {
	return fmt.Sprintf("%s@%s", p.User, p.Addr())
}

// GoString keeps %#v from printing the password too.
func (p e2eSSHPlace) GoString() string {
	return p.String()
}

// Addr is host:port.
func (p e2eSSHPlace) Addr() string {
	port := p.Port
	if port == 0 {
		port = 22
	}

	return fmt.Sprintf("%s:%d", p.Host, port)
}

// readDevConfig reads the main checkout's development.yaml (devConfigPath). No file is not an error: it is the
// default config.
func readDevConfig(root string) (devConfig, error) {
	b, err := os.ReadFile(devConfigPath(root))
	if errors.Is(err, fs.ErrNotExist) {
		return devConfig{}, nil
	}

	if err != nil {
		return devConfig{}, err
	}

	return parseDevConfig(b)
}

// devConfigPath is the development.yaml a run from root reads: the main checkout's, also from a linked worktree.
func devConfigPath(root string) string {
	return filepath.Join(mainCheckout(root), devConfigFile)
}

// mainCheckout is the main worktree's folder for root. A linked worktree's `.git` is a FILE,
// `gitdir: <main>/.git/worktrees/<name>`, and that folder's `commondir` names the shared `<main>/.git` ("../..").
// Root itself when `.git` is a folder (the main checkout), absent (a frozen copy, a temp folder), or a file without
// a commondir (a submodule) — and when anything there cannot be read.
func mainCheckout(root string) string {
	b, err := os.ReadFile(filepath.Join(root, ".git"))
	if err != nil {
		return root
	}

	line := strings.TrimSpace(strings.SplitN(string(b), "\n", 2)[0])
	if !strings.HasPrefix(line, "gitdir:") {
		return root
	}

	gitDir := strings.TrimSpace(strings.TrimPrefix(line, "gitdir:"))
	if !filepath.IsAbs(gitDir) {
		gitDir = filepath.Join(root, gitDir)
	}

	c, err := os.ReadFile(filepath.Join(gitDir, "commondir"))
	if err != nil {
		return root
	}

	common := strings.TrimSpace(string(c))
	if !filepath.IsAbs(common) {
		common = filepath.Join(gitDir, common)
	}

	common = filepath.Clean(common)
	if filepath.Base(common) != ".git" {
		return root
	}

	return filepath.Dir(common)
}

// parseDevConfig parses and checks development.yaml's text.
func parseDevConfig(b []byte) (devConfig, error) {
	var c devConfig

	err := yaml.Unmarshal(b, &c)
	if err != nil {
		// yaml's message quotes the offending line — which may be the password line. Say where, not what.
		return devConfig{}, fmt.Errorf("%s does not parse as YAML (check its indentation; the line is not repeated "+
			"here, it may hold the password)", devConfigFile)
	}

	c.Found = true
	c.E2E.Type = strings.ToLower(strings.TrimSpace(c.E2E.Type))

	switch c.E2E.Type {
	case "", e2eLocal:
		c.E2E.Type = e2eLocal
	case e2eSSH:
		var missing []string

		if c.E2E.SSH.Host == "" {
			missing = append(missing, "host")
		}

		if c.E2E.SSH.User == "" {
			missing = append(missing, "user")
		}

		if c.E2E.SSH.Password == "" {
			missing = append(missing, "password")
		}

		if len(missing) > 0 {
			return devConfig{}, fmt.Errorf("%s: e2e_test.type is ssh, but e2e_test.ssh has no %s",
				devConfigFile, strings.Join(missing, ", "))
		}
	default:
		return devConfig{}, fmt.Errorf("%s: e2e_test.type %q — want ssh or local", devConfigFile, c.E2E.Type)
	}

	for _, w := range []struct {
		name string
		n    int
	}{{e2eSSH, c.E2E.SSH.WorkerTest}, {e2eLocal, c.E2E.Local.WorkerTest}} {
		// each section against its own place's cap (workerCap, #164): the e2e PC's ssh up to 16, this machine's 6
		if w.n < 0 || w.n > workerCap(w.name) {
			return devConfig{}, fmt.Errorf("%s: e2e_test.%s.worker_test %d — want 1 to %d", devConfigFile, w.name, w.n,
				workerCap(w.name))
		}
	}

	return c, nil
}

// Remote says the e2e runs on the other PC.
func (c devConfig) Remote() bool {
	return c.E2E.Type == e2eSSH
}

// Headless is e2e_test.headless; a file without the key, and no file, are headless — the run as it always was.
func (c devConfig) Headless() bool {
	if c.E2E.Headless == nil {
		return true
	}

	return *c.E2E.Headless
}

// AskFirst is e2e_test.ask_first; a file without the key, and no file, ask first — the run as it always was.
func (c devConfig) AskFirst() bool {
	if c.E2E.AskFirst == nil {
		return true
	}

	return *c.E2E.AskFirst
}

// Workers is the chosen place's worker_test — san test full's --workers N — 1 when unset.
func (c devConfig) Workers() int {
	n := c.E2E.Local.WorkerTest
	if c.Remote() {
		n = c.E2E.SSH.WorkerTest
	}

	if n == 0 {
		return defaultWorkers
	}

	return n
}

// Place is where this san's e2e workers run — the place whose cap they are checked against (workerCap, #164): the
// e2e PC (e2eSSH) when development.yaml sends the run there, and inside the runner there, whose checkout has no
// development.yaml — docker-compose.yaml's SAN_E2E_IN_RUNNER is how the e2e PC's own san knows where it runs; else
// this machine (e2eLocal).
func (c devConfig) Place() string {
	if c.Remote() || os.Getenv(inRunnerEnv) != "" {
		return e2eSSH
	}

	return e2eLocal
}

// Where names the place for a log line: "this machine" or "pdc@192.168.1.100:22".
func (c devConfig) Where() string {
	if c.Remote() {
		return c.E2E.SSH.String()
	}

	return "this machine"
}
