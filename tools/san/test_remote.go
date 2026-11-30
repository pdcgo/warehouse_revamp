package main

import (
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"golang.org/x/crypto/ssh"
	"golang.org/x/crypto/ssh/knownhosts"
)

// `san test smoke` on ANOTHER PC (backlog #154, docs/technical/development/workflow_decision.md
// #e2e-runs-locally-or-on-another-pc, docs/tools/san.md#test-on-another-pc). With development.yaml's e2e_test.type ssh the whole
// run — its server, its database, its browsers — happens on that PC, inside Docker Compose, so it takes none of this
// machine's CPU:
//
//  1. the COMMIT (default HEAD — never the uncommitted working tree) travels as a git bundle over the SSH connection
//     (only what the other PC lacks), the submodules' trees as tars, this checkout's san built for Linux, and the
//     runner's compose file and Dockerfile;
//  2. a job script starts there DETACHED (a dropped connection does not stop it) and does the rest behind a lock —
//     one run at a time on that PC (test_remote_job.go);
//  3. this side streams its log, and copies its report back into e2e_report/level2/<stamp>-<kind>/ (smoke, affected)
//     or e2e_report/runs/<stamp>/ (full, accept-run) — the same folder a local run writes — with remote.json (where,
//     which commit, how long) and the job's log in e2e_report/remote/<run id>/. A green whole full run (or a green
//     accept-run of one) moves THIS checkout's last_green.json to the fingerprint the runner took of the commit.
//
// SSH logs in with the file's password (owner: "password is okay, i gitignored it"); the password goes only into the
// SSH handshake — never onto a command line, into a log or another file. The other PC's host key must match
// ~/.ssh/known_hosts or .san/known_hosts; an unknown host is trusted once and written to .san/known_hosts, a CHANGED
// key is refused.

// remoteRequest is one run to send.
type remoteRequest struct {
	Kind   string   // smoke, affected, full, accept-run
	Args   []string // san test arguments after the kind (--isolated)
	Commit string   // a git revision; "" is HEAD

	// ReportOf is accept-run's: the run id there whose e2e_report/ the job mounts — the ended run's own folder.
	ReportOf string
	// Only names the report to bring back (accept-run: the run's stamp); "" brings back every report san wrote.
	Only string
	// Seed is a tar unpacked into the run's report folder there before san starts (full: this checkout's recorded
	// spec times), and Seeded the report names in it, which never come back.
	Seed   *bytes.Buffer
	Seeded []string
}

// reportsFolder is where a kind's report lives under e2e_report/: level2/ for smoke and affected, runs/ for full and
// accept-run.
func reportsFolder(kind string) string {
	if kind == "full" || kind == "accept-run" {
		return "runs"
	}

	return "level2"
}

// remoteRunFiles are the sender's files the job runs the runner from.
var remoteRunFiles = []string{"docker-compose.yaml", "docker/e2e-runner/Dockerfile"}

// remoteRecord is remote.json beside a report that came back.
type remoteRecord struct {
	Run       string    `json:"run"`
	Where     string    `json:"where"`
	Sender    string    `json:"sender"`
	Commit    string    `json:"commit"`
	Kind      string    `json:"kind"`
	Args      []string  `json:"args,omitempty"`
	RemoteDir string    `json:"remote_dir"`
	Headed    bool      `json:"headed"`
	Started   time.Time `json:"started"`
	Finished  time.Time `json:"finished"`
	Secs      int       `json:"secs"`
	Exit      int       `json:"exit"`
	Reports   []string  `json:"reports,omitempty"`
}

// sshRemote is one SSH connection to the other PC, redialled when it drops.
type sshRemote struct {
	addr string
	conf *ssh.ClientConfig
	c    *ssh.Client
}

// exitRemoteUnreachable is san test's exit code when development.yaml's e2e PC cannot be used — its SSH dial, its
// login or its docker failed — and NOTHING ran, there or here (owner, 2026-11-28: under type ssh a run never falls
// back to this machine). A red run exits 1, so a caller (the tester) tells "the PC is off" from "the tests failed".
// 69 is sysexits.h's EX_UNAVAILABLE.
const exitRemoteUnreachable = 69

// remoteDialTimeout bounds the TCP dial, and again the SSH handshake with its login: a PC that is off, or takes the
// connection and never answers, stops the run within it.
var remoteDialTimeout = 10 * time.Second

// remoteUnreachable is the e2e PC that could not be used: one line naming the PC and why, and exitRemoteUnreachable
// (urfave/cli's ExitCoder — returned unwrapped by the command's action, cli exits with it).
type remoteUnreachable struct {
	Where  string
	Reason string
}

func (e *remoteUnreachable) Error() string {
	return fmt.Sprintf("the e2e PC %s is not reachable: %s — nothing ran; type: local in development.yaml runs here",
		e.Where, e.Reason)
}

// ExitCode is urfave/cli's ExitCoder.
func (e *remoteUnreachable) ExitCode() int {
	return exitRemoteUnreachable
}

// dialRemote opens the connection: password auth, host key checked. A failed dial or login is remoteUnreachable.
func dialRemote(root string, p e2eSSHPlace, out io.Writer) (*sshRemote, error) {
	cb, err := hostKeyCallback(root, p.Addr(), out)
	if err != nil {
		return nil, err
	}

	r := &sshRemote{addr: p.Addr(), conf: &ssh.ClientConfig{
		User:            p.User,
		Auth:            []ssh.AuthMethod{ssh.Password(p.Password)},
		HostKeyCallback: cb,
		Timeout:         remoteDialTimeout,
	}}

	err = r.dial()
	if err != nil {
		return nil, &remoteUnreachable{Where: p.String(), Reason: dialReason(err)}
	}

	return r, nil
}

func (r *sshRemote) dial() error {
	conn, err := net.DialTimeout("tcp", r.addr, remoteDialTimeout)
	if err != nil {
		return fmt.Errorf("ssh %s@%s: %w", r.conf.User, r.addr, err)
	}

	// The handshake and the login get the same bound (ssh.Dial bounds only the TCP dial).
	err = conn.SetDeadline(time.Now().Add(remoteDialTimeout))
	if err != nil {
		_ = conn.Close()

		return err
	}

	cc, chans, reqs, err := ssh.NewClientConn(conn, r.addr, r.conf)
	if err != nil {
		_ = conn.Close()

		return fmt.Errorf("ssh %s@%s: %w", r.conf.User, r.addr, err)
	}

	err = conn.SetDeadline(time.Time{})
	if err != nil {
		_ = cc.Close()

		return err
	}

	r.c = ssh.NewClient(cc, chans, reqs)

	return nil
}

// dialReason is a failed dial or login in a few words, for remoteUnreachable's line.
func dialReason(err error) string {
	msg := err.Error()

	var ne net.Error

	timeout := errors.As(err, &ne) && ne.Timeout() || strings.Contains(msg, "i/o timeout")

	switch {
	case strings.Contains(msg, "unable to authenticate"):
		return "the login was refused (e2e_test.ssh.user / password in development.yaml)"
	case strings.Contains(msg, "the host key of"):
		_, rest, _ := strings.Cut(msg, "the host key of")

		return "the host key of" + rest
	case timeout && strings.Contains(msg, "handshake"):
		return fmt.Sprintf("it took the connection but its SSH did not answer within %s", remoteDialTimeout)
	case timeout:
		return fmt.Sprintf("no answer within %s (dial timeout)", remoteDialTimeout)
	}

	var oe *net.OpError
	if errors.As(err, &oe) && oe.Err != nil {
		msg = oe.Err.Error()
	}

	msg = strings.TrimPrefix(strings.TrimPrefix(msg, "connectex: "), "connect: ")
	if strings.Contains(msg, "actively refused") || strings.Contains(strings.ToLower(msg), "connection refused") {
		msg = "connection refused (nothing answers SSH on that port)"
	}

	return clip(strings.TrimSuffix(msg, "."), 200)
}

// remoteDockerCheck is the e2e PC's docker, asked before anything is built or sent: its server's version.
const remoteDockerCheck = "timeout 20 docker info --format '{{.ServerVersion}}'"

// reachRemote opens the connection to the e2e PC and checks that its docker answers — first, before anything is built
// or sent. A PC that cannot be used is remoteUnreachable: one line, exitRemoteUnreachable, nothing ran.
func reachRemote(root string, cfg devConfig, out io.Writer) (*sshRemote, error) {
	r, err := dialRemote(root, cfg.E2E.SSH, out)
	if err != nil {
		return nil, err
	}

	v, err := r.output(remoteDockerCheck)
	if err != nil || strings.TrimSpace(v) == "" {
		r.close()

		return nil, &remoteUnreachable{Where: cfg.Where(), Reason: dockerReason(cfg.E2E.SSH.User, err)}
	}

	return r, nil
}

// dockerReason is a failed docker check in a few words: the telling line of what docker printed.
func dockerReason(user string, err error) string {
	if err == nil {
		return fmt.Sprintf("docker there answered %s with no server version", user)
	}

	lines := strings.Split(err.Error(), "\n")
	line := lines[0]

	for _, l := range lines {
		low := strings.ToLower(l)
		if strings.Contains(low, "permission") || strings.Contains(low, "denied") || strings.Contains(low, "cannot") ||
			strings.Contains(low, "not found") || strings.Contains(low, "error") {
			line = l

			break
		}
	}

	// sshRemote.run's error is "Process exited with status N: <stderr>".
	if strings.HasPrefix(line, "Process exited with status ") {
		status, rest, ok := strings.Cut(strings.TrimPrefix(line, "Process exited with status "), ": ")
		switch {
		case ok:
			line = rest
		case status == "124":
			line = "no answer within 20s"
		}
	}

	why := fmt.Sprintf("docker does not answer there for %s (%s)", user, clip(strings.TrimSpace(line), 200))
	if strings.Contains(strings.ToLower(line), "permission denied") {
		why += " — the owner's one-time step there: sudo usermod -aG docker " + user
	}

	return why
}

func (r *sshRemote) close() {
	if r.c != nil {
		_ = r.c.Close()
	}
}

// run runs one shell command there with stdin and stdout as given; stderr comes back in the error.
func (r *sshRemote) run(cmd string, stdin io.Reader, stdout io.Writer) error {
	s, err := r.c.NewSession()
	if err != nil {
		return err
	}

	defer func() { _ = s.Close() }()

	var stderr bytes.Buffer

	s.Stdin = stdin
	s.Stdout = stdout
	s.Stderr = &stderr

	err = s.Run(cmd)
	if err != nil {
		msg := strings.TrimSpace(stderr.String())
		if msg != "" {
			return fmt.Errorf("%w: %s", err, clip(msg, 600))
		}

		return err
	}

	return nil
}

// output runs one command and returns its stdout.
func (r *sshRemote) output(cmd string) (string, error) {
	var b bytes.Buffer

	err := r.run(cmd, nil, &b)

	return b.String(), err
}

// upload writes stdin to path there, atomically (a .tmp renamed), and optionally makes it executable.
func (r *sshRemote) upload(path string, data io.Reader, executable bool) error {
	return r.uploadVia("cat", path, data, executable)
}

// uploadGz is upload for a gzipped stream, unpacked there.
func (r *sshRemote) uploadGz(path string, data io.Reader, executable bool) error {
	return r.uploadVia("gzip -dc", path, data, executable)
}

func (r *sshRemote) uploadVia(reader, path string, data io.Reader, executable bool) error {
	cmd := fmt.Sprintf("mkdir -p %s && %s > %s && ", shq(dirOf(path)), reader, shq(path+".tmp"))
	if executable {
		cmd += fmt.Sprintf("chmod +x %s && ", shq(path+".tmp"))
	}

	cmd += fmt.Sprintf("mv %s %s", shq(path+".tmp"), shq(path))

	return r.run(cmd, data, io.Discard)
}

func dirOf(p string) string {
	i := strings.LastIndex(p, "/")
	if i <= 0 {
		return "."
	}

	return p[:i]
}

// hostKeyCallback checks the other PC's key against ~/.ssh/known_hosts and .san/known_hosts. An unknown host is
// trusted on first use and written to .san/known_hosts; a key that CHANGED is refused.
func hostKeyCallback(root, addr string, out io.Writer) (ssh.HostKeyCallback, error) {
	own := filepath.Join(root, ".san", "known_hosts")

	var files []string

	home, err := os.UserHomeDir()
	if err == nil {
		files = append(files, filepath.Join(home, ".ssh", "known_hosts"))
	}

	files = append(files, own)

	var existing []string

	for _, f := range files {
		_, err = os.Stat(f)
		if err == nil {
			existing = append(existing, f)
		}
	}

	if len(existing) == 0 {
		err = os.MkdirAll(filepath.Dir(own), 0o755)
		if err != nil {
			return nil, err
		}

		err = os.WriteFile(own, nil, 0o600)
		if err != nil {
			return nil, err
		}

		existing = []string{own}
	}

	known, err := knownhosts.New(existing...)
	if err != nil {
		return nil, err
	}

	return func(hostname string, remote net.Addr, key ssh.PublicKey) error {
		err := known(hostname, remote, key)
		if err == nil {
			return nil
		}

		var ke *knownhosts.KeyError
		if !errors.As(err, &ke) {
			return err
		}

		if len(ke.Want) > 0 {
			return fmt.Errorf("the host key of %s CHANGED (now %s %s) — refusing; if the PC was reinstalled, remove "+
				"its old line from %s", addr, key.Type(), ssh.FingerprintSHA256(key), ke.Want[0].Filename)
		}

		line := knownhosts.Line([]string{knownhosts.Normalize(addr)}, key)

		err = appendLine(own, line)
		if err != nil {
			return err
		}

		fmt.Fprintf(out, "→ first contact with %s: trusting its key %s %s (kept in .san/known_hosts)\n", addr,
			key.Type(), ssh.FingerprintSHA256(key))

		return nil
	}, nil
}

func appendLine(path, line string) error {
	err := os.MkdirAll(filepath.Dir(path), 0o755)
	if err != nil {
		return err
	}

	f, err := os.OpenFile(path, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}

	_, err = fmt.Fprintln(f, line)
	if err != nil {
		_ = f.Close()

		return err
	}

	return f.Close()
}

// gitText runs git in root and returns its trimmed stdout.
func gitText(root string, args ...string) (string, error) {
	cmd := exec.Command("git", append([]string{"-C", root}, args...)...)

	var stderr bytes.Buffer

	cmd.Stderr = &stderr

	b, err := cmd.Output()
	if err != nil {
		return "", fmt.Errorf("git %s: %w: %s", strings.Join(args, " "), err, clip(strings.TrimSpace(stderr.String()), 300))
	}

	return strings.TrimSpace(string(b)), nil
}

// localCommits says which of the commits this checkout has (git cat-file --batch-check).
func localCommits(root string, shas []string) (map[string]bool, error) {
	has := map[string]bool{}
	if len(shas) == 0 {
		return has, nil
	}

	cmd := exec.Command("git", "-C", root, "cat-file", "--batch-check")
	cmd.Stdin = strings.NewReader(strings.Join(shas, "\n") + "\n")

	b, err := cmd.Output()
	if err != nil {
		return nil, err
	}

	for _, line := range strings.Split(string(b), "\n") {
		f := strings.Fields(line)
		if len(f) >= 2 && f[1] == "commit" {
			has[f[0]] = true
		}
	}

	return has, nil
}

// buildLinuxSan builds THIS checkout's san for the runner (linux/amd64, no cgo) and returns its bytes' path and name.
func buildLinuxSan(ctx context.Context, root string) (string, string, error) {
	tmp := filepath.Join(os.TempDir(), fmt.Sprintf("san-linux-%d", os.Getpid()))

	cmd := exec.CommandContext(ctx, "go", "build", "-trimpath", "-ldflags=-s -w", "-o", tmp, "./tools/san")
	cmd.Dir = root
	cmd.Env = append(os.Environ(), "GOOS=linux", "GOARCH=amd64", "CGO_ENABLED=0")

	b, err := cmd.CombinedOutput()
	if err != nil {
		return "", "", fmt.Errorf("building san for the runner (linux/amd64): %w\n%s", err, clip(string(b), 1500))
	}

	f, err := os.Open(tmp)
	if err != nil {
		return "", "", err
	}

	defer func() { _ = f.Close() }()

	h := sha256.New()

	_, err = io.Copy(h, f)
	if err != nil {
		return "", "", err
	}

	return tmp, "san-" + hex.EncodeToString(h.Sum(nil))[:16], nil
}

// remoteRunCap is how long the san step may take there: the kind's own cap, plus the template's.
func remoteRunCap(kind string) time.Duration {
	switch kind {
	case "smoke":
		return smokeCap + templateCost + 20*time.Minute // + a cold npm ci and Go build on the first run
	case "affected", "accept-run":
		return 3 * time.Hour
	default:
		return 24 * time.Hour
	}
}

// affectedRemoteArgs is `affected --run` for the other PC: the files measured HERE, as --files (the other PC has no
// last_green.json of this checkout). No changed file is "--files ," — an empty list, which still runs the smoke set.
// --isolated never travels (remoteIgnoresIsolated).
func affectedRemoteArgs(changed []string) []string {
	files := strings.Join(changed, ",")
	if files == "" {
		files = ","
	}

	return []string{"--run", "--files", files}
}

// sendRemote is how a command sends its run — runRemote; a test stands in for it to see what would travel.
var sendRemote = runRemote

// remoteIgnoresIsolated says, in one line, that --isolated means nothing on the other PC, where the run has the PC to
// itself (its lock) — the tester's command forms carry it, and they must run there unchanged.
func remoteIgnoresIsolated(isolated bool, out io.Writer) {
	if isolated {
		fmt.Fprintln(out, "  (--isolated ignored: on the other PC the run holds the PC's lock — nothing shares its "+
			"database or ports)")
	}
}

// runRemote sends one san test run to the other PC, waits for it, and brings its report back. The PC is reached
// first — its SSH and its docker — so an unreachable one stops the run before anything is built or sent.
func runRemote(ctx context.Context, root string, cfg devConfig, req remoteRequest, out io.Writer) error {
	r, err := reachRemote(root, cfg, out)
	if err != nil {
		return err
	}

	defer r.close()

	rev := req.Commit
	if rev == "" {
		rev = "HEAD"
	}

	sha, err := gitText(root, "rev-parse", "--verify", rev+"^{commit}")
	if err != nil {
		return err
	}

	subject, _ := gitText(root, "log", "-1", "--format=%h %s", sha)
	fmt.Fprintf(out, "→ %s on %s (development.yaml e2e_test.type: ssh) — commit %s\n", "san test "+req.Kind,
		cfg.Where(), clip(subject, 100))

	dirty, _ := gitText(root, "status", "--porcelain", "--untracked-files=no")
	if dirty != "" {
		fmt.Fprintf(out, "  ⚠ %d tracked files here differ from that commit — the other PC tests the COMMIT, not them\n",
			len(strings.Split(dirty, "\n")))
	}

	gomod, err := gitText(root, "show", sha+":go.mod")
	if err != nil {
		return err
	}

	goVersion, err := goVersionOf(gomod)
	if err != nil {
		return err
	}

	lock, err := gitText(root, "show", sha+":frontend/package-lock.json")
	if err != nil {
		return err
	}

	pw, err := playwrightVersionOf([]byte(lock))
	if err != nil {
		return err
	}

	tree, err := gitText(root, "ls-tree", "-r", sha)
	if err != nil {
		return err
	}

	subs := parseGitlinks(tree)

	dockerfile, err := os.ReadFile(filepath.Join(root, "docker", "e2e-runner", "Dockerfile"))
	if err != nil {
		return fmt.Errorf("the runner's Dockerfile: %w", err)
	}

	fmt.Fprintf(out, "→ building this checkout's san for the runner (linux/amd64)\n")

	sanPath, sanName, err := buildLinuxSan(ctx, root)
	if err != nil {
		return err
	}

	defer func() { _ = os.Remove(sanPath) }()

	// The connection sat idle through the build: one redial if it dropped meanwhile.
	home, err := r.output(`printf %s "$HOME"`)
	if err != nil {
		r.close()

		err = r.dial()
		if err != nil {
			return &remoteUnreachable{Where: cfg.Where(), Reason: dialReason(err)}
		}

		home, err = r.output(`printf %s "$HOME"`)
	}

	if err != nil {
		return err
	}

	base := cfg.E2E.SSH.Dir
	switch {
	case base == "":
		base = home + "/" + remoteDirDefault
	case !strings.HasPrefix(base, "/"):
		base = home + "/" + strings.TrimPrefix(base, "~/")
	}

	hostname, _ := os.Hostname()
	sender := senderName(hostname, root)
	started := time.Now()
	L := remoteLayout{Base: base, Run: stamp(started) + "-" + req.Kind + "-" + sender}

	fmt.Fprintf(out, "→ run %s in %s:%s\n", L.Run, cfg.E2E.SSH.Host, L.RunDir())

	// The folders, the checkout (made once), and what the other PC holds of the commit.
	probe := fmt.Sprintf("set -e; mkdir -p %s %s %s %s %s %s; [ -d %s/.git ] || git init -q %s; cd %s; "+
		"if git cat-file -e %s 2>/dev/null; then echo HAVE; else echo MISSING; fi; "+
		"git for-each-ref --sort=-committerdate --count=50 --format='%%(objectname)' refs/san/commits",
		shq(L.Repo()), shq(L.Runner()), shq(dirOf(L.Bundle())), shq(L.Subs()), shq(L.Bin()), shq(L.Cache()),
		shq(L.Repo()), shq(L.Repo()), shq(L.Repo()), shq(sha+"^{commit}"))

	held, err := r.output(probe)
	if err != nil {
		return fmt.Errorf("preparing %s there: %w", base, err)
	}

	lines := strings.Split(strings.TrimSpace(held), "\n")
	remoteHas := len(lines) > 0 && lines[0] == "HAVE"

	var remoteCommits []string
	if len(lines) > 1 {
		remoteCommits = lines[1:]
	}

	known, err := localCommits(root, remoteCommits)
	if err != nil {
		return err
	}

	plan := planBundle(sha, remoteHas, remoteCommits, func(c string) bool { return known[c] })

	reportThere := L.Report()
	if req.ReportOf != "" {
		reportThere = remoteLayout{Base: base, Run: req.ReportOf}.Report()

		have, err := r.output(fmt.Sprintf("[ -d %s ] && echo yes || true", shq(reportThere+"/runs/"+req.Only)))
		if err != nil {
			return err
		}

		if strings.TrimSpace(have) != "yes" {
			return fmt.Errorf("run %s's folder is gone from the other PC (%s — only the newest %d runs are kept there)",
				req.Only, reportThere, remoteKeepRuns)
		}
	}

	err = sendBundle(ctx, root, r, L, sender, sha, plan, out)
	if err != nil {
		return err
	}

	err = sendSubmodules(root, r, L, subs, out)
	if err != nil {
		return err
	}

	err = sendSan(r, L, sanPath, sanName, out)
	if err != nil {
		return err
	}

	var runner bytes.Buffer

	err = tarFiles(&runner, root, remoteRunFiles)
	if err != nil {
		return err
	}

	err = r.run(fmt.Sprintf("mkdir -p %s && tar -xf - -C %s", shq(L.Runner()), shq(L.Runner())), &runner, io.Discard)
	if err != nil {
		return fmt.Errorf("sending the runner's compose file: %w", err)
	}

	if req.Seed != nil {
		err = r.run(fmt.Sprintf("mkdir -p %s && tar -xf - -C %s", shq(reportThere), shq(reportThere)), req.Seed, io.Discard)
		if err != nil {
			return fmt.Errorf("sending the recorded spec times: %w", err)
		}
	}

	p := jobParams{
		L: L, SHA: sha, Kind: req.Kind, Args: req.Args, San: sanName, Subs: subs, Headed: !cfg.Headless(),
		Display: cfg.E2E.SSH.Display, PWVersion: pw, GoVersion: goVersion,
		ImageTag: imageTag(dockerfile, pw, goVersion), Sender: sender, Cap: int(remoteRunCap(req.Kind).Seconds()),
		ReportDir: reportThere, ReportOf: req.ReportOf, Keep: remoteKeepRuns, KeepImages: remoteKeepImages,
	}

	if p.Display == "" {
		p.Display = ":0"
	}

	err = sendJob(r, L, p, runInfo{Run: L.Run, Sender: sender, Kind: req.Kind, Commit: sha,
		Started: started.Format(time.RFC3339)})
	if err != nil {
		return err
	}

	// setsid -f returns at once: the job is in a session of its own, holds none of this connection's streams (else the
	// SSH session stays open until the job ends), and writes its own pid — its process group — to the pid file.
	_, err = r.output(fmt.Sprintf("cd %s || exit 1; setsid -f nohup bash %s > %s 2>&1 < /dev/null",
		shq(base), shq(L.Script()), shq(L.Log())))
	if err != nil {
		return fmt.Errorf("starting the run there: %w", err)
	}

	local := filepath.Join(reportDir(root), "remote", L.Run)

	err = os.MkdirAll(local, 0o755)
	if err != nil {
		return err
	}

	code, err := followRemote(ctx, r, L, filepath.Join(local, "run.log"), out)
	if err != nil {
		return err
	}

	rec := remoteRecord{Run: L.Run, Where: cfg.Where(), Sender: sender, Commit: sha, Kind: req.Kind, Args: req.Args,
		RemoteDir: L.RunDir(), Started: started, Finished: time.Now(), Exit: code}
	rec.Secs = int(rec.Finished.Sub(started).Seconds())

	headed, _ := r.output("cat " + shq(L.RunDir()+"/headed") + " 2>/dev/null || true")
	rec.Headed = strings.TrimSpace(headed) == "1"

	rec.Reports, err = copyBack(r, reportThere, reportGlobs(req), req.Seeded, root)
	if err != nil {
		fmt.Fprintf(out, "⚠ copying the report back: %v\n", err)
	}

	// the one HTML report the run merged there (#165): swapped in here, in the main checkout's e2e_report/html
	pullRemoteHTML(r, reportThere, root, sender+" via "+cfg.Where(), out)

	err = writeRemoteRecords(root, local, rec)
	if err != nil {
		return err
	}

	return remoteVerdict(root, rec, out)
}

// sendBundle sends the commit as a bundle, or nothing when the other PC has it.
func sendBundle(ctx context.Context, root string, r *sshRemote, L remoteLayout, sender, sha string, plan bundlePlan,
	out io.Writer) error {
	if !plan.Needed {
		fmt.Fprintf(out, "→ the other PC has commit %.12s already — no bundle\n", sha)

		return nil
	}

	_, err := gitText(root, "update-ref", sendRef(sender, sha), sha)
	if err != nil {
		return err
	}

	defer func() { _, _ = gitText(root, "update-ref", "-d", sendRef(sender, sha)) }()

	cmd := exec.CommandContext(ctx, "git", append([]string{"-C", root}, bundleArgs(sender, sha, plan)...)...)

	var stderr bytes.Buffer

	cmd.Stderr = &stderr

	pipe, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}

	err = cmd.Start()
	if err != nil {
		return err
	}

	counted := &countingReader{r: pipe}
	upErr := r.upload(L.Bundle(), counted, false)
	waitErr := cmd.Wait()

	if waitErr != nil {
		return fmt.Errorf("git bundle create: %w: %s", waitErr, clip(stderr.String(), 400))
	}

	if upErr != nil {
		return fmt.Errorf("sending the bundle: %w", upErr)
	}

	what := "the whole history (first run)"
	if len(plan.Exclude) > 0 {
		what = fmt.Sprintf("only what %d commits it holds lack", len(plan.Exclude))
	}

	fmt.Fprintf(out, "→ sent commit %.12s as a bundle, %s: %.1f MB\n", sha, what, float64(counted.n)/1e6)

	return nil
}

// countingReader counts what passes.
type countingReader struct {
	r io.Reader
	n int64
}

func (c *countingReader) Read(p []byte) (int, error) {
	n, err := c.r.Read(p)
	c.n += int64(n)

	return n, err
}

// sendSubmodules sends each gitlink's tree the other PC lacks (git archive of the commit it pins).
func sendSubmodules(root string, r *sshRemote, L remoteLayout, subs []submodule, out io.Writer) error {
	if len(subs) == 0 {
		return nil
	}

	var check []string
	for _, s := range subs {
		tar := shq(L.Subs() + "/" + s.TarName())
		check = append(check, fmt.Sprintf("[ -s %s ] && touch %s && echo %s", tar, tar, shq(s.TarName())))
	}

	have, err := r.output(strings.Join(check, "; ") + "; true")
	if err != nil {
		return err
	}

	for _, s := range subs {
		if strings.Contains(have, s.TarName()) {
			continue
		}

		subRoot := filepath.Join(root, filepath.FromSlash(s.Path))

		cmd := exec.Command("git", "-C", subRoot, "archive", "--format=tar", s.SHA)

		var stderr bytes.Buffer

		cmd.Stderr = &stderr

		b, err := cmd.Output()
		if err != nil {
			return fmt.Errorf("submodule %s at %.12s: %w: %s (git submodule update --init?)", s.Path, s.SHA, err,
				clip(stderr.String(), 300))
		}

		err = r.upload(L.Subs()+"/"+s.TarName(), bytes.NewReader(b), false)
		if err != nil {
			return err
		}

		fmt.Fprintf(out, "→ sent submodule %s at %.12s (%.1f MB)\n", s.Path, s.SHA, float64(len(b))/1e6)
	}

	return nil
}

// sendSan sends this checkout's Linux san unless the other PC has that very build (then touched: pruning keeps the
// newest). It travels gzipped — about half the bytes, on that PC's slow link.
func sendSan(r *sshRemote, L remoteLayout, path, name string, out io.Writer) error {
	have, err := r.output(fmt.Sprintf("[ -x %s ] && touch %s && echo yes || true", shq(L.Bin()+"/"+name),
		shq(L.Bin()+"/"+name)))
	if err != nil {
		return err
	}

	if strings.TrimSpace(have) == "yes" {
		return nil
	}

	f, err := os.Open(path)
	if err != nil {
		return err
	}

	defer func() { _ = f.Close() }()

	t0 := time.Now()
	counted := &countingReader{r: gzipped(f)}

	err = r.uploadGz(L.Bin()+"/"+name, counted, true)
	if err != nil {
		return fmt.Errorf("sending san: %w", err)
	}

	fmt.Fprintf(out, "→ sent this checkout's san (%s, %.1f MB gzipped, %s)\n", name, float64(counted.n)/1e6,
		time.Since(t0).Round(time.Second))

	return nil
}

// gzipped streams r compressed (fastest level: the link, not the CPU, is the limit).
func gzipped(r io.Reader) io.Reader {
	pr, pw := io.Pipe()

	go func() {
		zw, err := gzip.NewWriterLevel(pw, gzip.BestSpeed)
		if err != nil {
			_ = pw.CloseWithError(err)

			return
		}

		_, err = io.Copy(zw, r)
		if err == nil {
			err = zw.Close()
		}

		_ = pw.CloseWithError(err)
	}()

	return pr
}

// sendJob writes run.sh, inner.sh and info.json into the run's folder.
func sendJob(r *sshRemote, L remoteLayout, p jobParams, info runInfo) error {
	job, err := render(jobScript, p)
	if err != nil {
		return err
	}

	inner, err := render(innerScript, p)
	if err != nil {
		return err
	}

	for _, f := range []struct{ path, text string }{
		{L.Script(), job}, {L.Inner(), inner}, {L.InfoPath(), info.json() + "\n"},
	} {
		err = r.upload(f.path, strings.NewReader(f.text), false)
		if err != nil {
			return fmt.Errorf("sending %s: %w", f.path, err)
		}
	}

	return nil
}

// followRemote streams the job's log until its exit file appears, and returns its exit code. A dropped connection
// is redialled (the job goes on there); an interrupt here stops the job there.
func followRemote(ctx context.Context, r *sshRemote, L remoteLayout, logPath string, out io.Writer) (int, error) {
	logFile, err := os.Create(logPath)
	if err != nil {
		return 0, err
	}

	defer func() { _ = logFile.Close() }()

	w := io.MultiWriter(logFile, out)
	offset := 0
	failures := 0

	for {
		if ctx.Err() != nil {
			// The job is its own session leader (setsid): its pid is its process group — the job and everything it
			// started. Its trap removes the runner container and writes the exit file.
			_ = r.run(fmt.Sprintf(`P=$(cat %s 2>/dev/null) && [ -n "$P" ] && kill -TERM -- "-$P" 2>/dev/null; true`,
				shq(L.Pid())), nil, io.Discard)

			return 0, fmt.Errorf("interrupted — the run on the other PC was told to stop (%s)", L.RunDir())
		}

		poll := fmt.Sprintf(`printf '%%s\n' "$(cat %s 2>/dev/null || echo -)"; tail -c +%d %s 2>/dev/null; true`,
			shq(L.Exit()), offset+1, shq(L.Log()))

		var b bytes.Buffer

		err = r.run(poll, nil, &b)
		if err != nil {
			failures++
			if failures > 10 {
				return 0, fmt.Errorf("lost the connection to the other PC (%v); the run goes on there: %s", err, L.Log())
			}

			fmt.Fprintf(out, "⚠ connection: %v — reconnecting (%d/10)\n", err, failures)
			time.Sleep(5 * time.Second)
			r.close()
			_ = r.dial()

			continue
		}

		failures = 0
		status, rest, _ := strings.Cut(b.String(), "\n")

		if rest != "" {
			_, _ = io.WriteString(w, rest)
			offset += len(rest)
		}

		status = strings.TrimSpace(status)
		if status != "-" && status != "" {
			code, err := strconv.Atoi(status)
			if err != nil {
				return 0, fmt.Errorf("the run's exit file reads %q", status)
			}

			return code, nil
		}

		select {
		case <-ctx.Done():
		case <-time.After(2 * time.Second):
		}
	}
}

// reportGlobs are the paths, under the report folder there, that come back: every report san wrote (level2/* or
// runs/*), or for accept-run only what it changes in the run's folder — run.json, summary.md and its accept-* logs
// (the rest is here already).
func reportGlobs(req remoteRequest) []string {
	folder := reportsFolder(req.Kind)

	if req.Only != "" {
		d := folder + "/" + req.Only

		return []string{d + "/run.json", d + "/summary.md", d + "/accept-*"}
	}

	return []string{folder + "/*"}
}

// pickReports reads the paths ls found there: the members to tar (seeded reports left out) and the reports they are.
func pickReports(listed string, seeded []string) ([]string, []string) {
	var members, reports []string

	seen := map[string]bool{}

	for _, m := range strings.Split(strings.TrimSpace(listed), "\n") {
		m = strings.TrimSpace(m)

		parts := strings.Split(m, "/")
		if m == "" || len(parts) < 2 || contains(seeded, parts[1]) {
			continue
		}

		members = append(members, m)

		if !seen[parts[1]] {
			seen[parts[1]] = true
			reports = append(reports, parts[1])
		}
	}

	return members, reports
}

// copyBack brings the run's reports from the report folder there into this checkout's e2e_report/ (level2/<name>/
// or runs/<stamp>/) and returns their names.
func copyBack(r *sshRemote, there string, globs, seeded []string, root string) ([]string, error) {
	listed, err := r.output(fmt.Sprintf("cd %s 2>/dev/null && ls -1d %s 2>/dev/null; true", shq(there),
		strings.Join(globs, " ")))
	if err != nil {
		return nil, err
	}

	members, reports := pickReports(listed, seeded)
	if len(members) == 0 {
		return nil, nil
	}

	quoted := make([]string, len(members))
	for i, m := range members {
		quoted[i] = shq(m)
	}

	err = r.pullTar(fmt.Sprintf("tar -C %s -cf - %s", shq(there), strings.Join(quoted, " ")), reportDir(root))

	return reports, err
}

// pullTar runs cmd there, a tar written to its stdout, and unpacks the stream into dst.
func (r *sshRemote) pullTar(cmd, dst string) error {
	pr, pw := io.Pipe()
	done := make(chan error, 1)

	go func() {
		_, err := extractTar(pr, dst)
		// tar pads its stream past the end-of-archive marker: read the padding too, or the sending side's last
		// writes meet a closed pipe and the copy reads as failed.
		_, _ = io.Copy(io.Discard, pr)
		_ = pr.CloseWithError(err)
		done <- err
	}()

	err := r.run(cmd, nil, pw)
	_ = pw.CloseWithError(err)

	exErr := <-done
	if err != nil {
		return err
	}

	return exErr
}

// pullRemoteHTML brings the HTML report a run merged on the other PC (its e2e_report/html, run.txt in it) into this
// repo's one report: copied into the main checkout's e2e_report/html.new and swapped in whole, as a local run's is —
// then deletes it there, so nothing is kept per run on either side. A run that merged none (no Playwright batch, or its
// merge failed there, which its log says) leaves the report here as it was.
func pullRemoteHTML(r *sshRemote, there, root, from string, out io.Writer) {
	dir := there + "/" + htmlReportName

	have, err := r.output(fmt.Sprintf("[ -f %s ] && echo yes || true", shq(dir+"/index.html")))
	if err != nil {
		fmt.Fprintf(out, "⚠ HTML report: could not look for it on the other PC (%v) — e2e_report/html keeps %s\n", err,
			lastReport(root))

		return
	}

	if strings.TrimSpace(have) != "yes" {
		return
	}

	defer func() { _, _ = r.output("rm -rf " + shq(dir)) }()

	adoptHTMLReport(root, func(dst string) error {
		return r.pullTar(fmt.Sprintf("tar -C %s -cf - .", shq(dir)), dst)
	}, from, out)
}

// writeRemoteRecords writes remote.json into e2e_report/remote/<run>/ and beside each report that came back — for
// accept-run as remote-accept.json, since the run's own remote.json names the run and commit accept-run re-ran.
func writeRemoteRecords(root, local string, rec remoteRecord) error {
	err := writeJSON(filepath.Join(local, "remote.json"), rec)
	if err != nil {
		return err
	}

	name := "remote"
	if rec.Kind == "accept-run" {
		name = "remote-accept"
	}

	for _, rep := range rec.Reports {
		dir := filepath.Join(reportDir(root), reportsFolder(rec.Kind), rep)

		err = writeJSON(filepath.Join(dir, name+".json"), rec)
		if err != nil {
			return err
		}

		err = copyFile(filepath.Join(local, "run.log"), filepath.Join(dir, name+"-run.log"))
		if err != nil {
			return err
		}
	}

	return nil
}

// remoteVerdict prints each returned report's verdict line; a red run, or a job that stopped before san could
// report, is an error (exit 1), as a local run's is.
func remoteVerdict(root string, rec remoteRecord, out io.Writer) error {
	where := fmt.Sprintf("on %s in %s", rec.Where, (time.Duration(rec.Secs) * time.Second).String())

	if len(rec.Reports) == 0 {
		// The job's own docker check (run.sh's first step) failed: nothing ran there either.
		if rec.Exit == remoteJobExitDocker {
			return &remoteUnreachable{Where: rec.Where, Reason: "its docker did not answer the job's check — " +
				"e2e_report/remote/" + rec.Run + "/run.log"}
		}

		return fmt.Errorf("the run on the other PC stopped before san reported (exit %d, %s) — its log: "+
			"e2e_report/remote/%s/run.log", rec.Exit, where, rec.Run)
	}

	green := rec.Exit == 0
	folder := reportsFolder(rec.Kind)

	for _, rep := range rec.Reports {
		var run RunRecord

		dir := filepath.Join(reportDir(root), folder, rep)

		b, err := os.ReadFile(filepath.Join(dir, "run.json"))
		if err == nil {
			err = json.Unmarshal(b, &run)
		}

		if err != nil {
			green = false

			fmt.Fprintf(out, "\n%s: no run.json (%v)\n", rep, err)

			continue
		}

		if rec.Kind == "accept-run" {
			a := newestAcceptance(&run)
			if a == nil {
				green = false

				fmt.Fprintf(out, "\n%s: no acceptance was recorded there (%s) — the other PC's san answered in the "+
					"log above\n", rep, where)

				continue
			}

			fmt.Fprintf(out, "\n%s (%s)\n", acceptanceLine(a, &run), where)
			green = green && a.Green
		} else {
			fmt.Fprintf(out, "\n%s (%s)\n", runLine(&run), where)
			printRunFailures(out, &run)
			green = green && run.Green
		}

		err = adoptRemoteGreen(root, dir, &run, out)
		if err != nil {
			return err
		}

		fmt.Fprintf(out, "report: e2e_report/%s/%s/summary.md\n", folder, rep)
	}

	if !green && rec.Kind == "accept-run" {
		return fmt.Errorf("not accepted on the other PC — last_green.json not moved (e2e_report/remote/%s/run.log)",
			rec.Run)
	}

	if !green {
		return fmt.Errorf("%s run on the other PC is not green — e2e_report/%s/%s/summary.md", rec.Kind, folder,
			rec.Reports[len(rec.Reports)-1])
	}

	return nil
}

// newestAcceptance is the run's last accept-run.
func newestAcceptance(run *RunRecord) *Acceptance {
	if len(run.Acceptances) == 0 {
		return nil
	}

	return run.Acceptances[len(run.Acceptances)-1]
}

// printRunFailures lists a returned run's failed tests and parts.
func printRunFailures(out io.Writer, run *RunRecord) {
	for _, p := range []*PartResult{run.Go, run.Stories} {
		if p == nil {
			continue
		}

		for i, f := range p.Failures {
			if i == 10 {
				fmt.Fprintf(out, "  ✗ … %d more\n", len(p.Failures)-i)

				break
			}

			fmt.Fprintf(out, "  ✗ %s\n", f)
		}
	}

	if run.E2E == nil {
		return
	}

	for _, bt := range run.E2E.Batches {
		for _, f := range bt.Failures {
			fmt.Fprintf(out, "  ✗ %s\n", f)
		}
	}

	if run.Stopped != "" {
		fmt.Fprintf(out, "  stopped: %s\n", run.Stopped)
	}
}

// adoptRemoteGreen moves THIS checkout's last_green.json to a returned full run's fingerprint when the run made itself
// the baseline there — a whole full run all green, or one a green accept-run accepted — as a local run moves it. The
// fingerprint is the runner's, taken of the commit's checkout on the other PC (its tracked files and submodule trees,
// CRLF read as LF), so it equals this checkout's whenever the files here are that commit's.
func adoptRemoteGreen(root, dir string, run *RunRecord, out io.Writer) error {
	if run.Kind != "full" || run.Partial || !run.Green || !run.MovedGreen {
		return nil
	}

	fp, err := readFingerprint(filepath.Join(dir, "fingerprint.json"))
	if err != nil {
		return fmt.Errorf("run %s is green on the other PC, but its fingerprint did not come back (%w) — "+
			"last_green.json not moved", run.ID, err)
	}

	err = moveLastGreen(reportDir(root), dir, fp, run.ID)
	if err != nil {
		return err
	}

	fmt.Fprintf(out, "last_green.json moved to run %s's fingerprint %s — taken on the other PC of the commit's "+
		"checkout\n", run.ID, run.Fingerprint)

	m, err := measure(root, measureOptions{})
	if err == nil {
		err = recordMeasurement(m)
	}

	return err
}

// remoteHere decides a run's place: the other PC when development.yaml says ssh — except inside the runner itself.
func remoteHere(root string) (devConfig, bool, error) {
	cfg, err := readDevConfig(root)
	if err != nil {
		return cfg, false, err
	}

	return cfg, cfg.Remote() && os.Getenv(inRunnerEnv) == "", nil
}

// applyLocalHeadless makes a run on THIS machine headed when development.yaml says headless: false.
func applyLocalHeadless(cfg devConfig) {
	if !cfg.Remote() && !cfg.Headless() {
		_ = os.Setenv(headedEnv, "1")
	}
}
