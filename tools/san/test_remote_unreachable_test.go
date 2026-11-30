package main

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"errors"
	"fmt"
	"io"
	"net"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/urfave/cli/v3"
	"golang.org/x/crypto/ssh"
)

// An e2e PC that cannot be used stops every run under type ssh (owner, 2026-11-28 — "report it": never a fallback to
// this machine): its SSH dial, its login or its docker failing → nothing is built, sent or run, one line names the PC
// and why, and san exits exitRemoteUnreachable — a code a caller tells from a red run's 1.

// unreachableYAML is development.yaml type ssh on addr, with a fake password.
func unreachableYAML(host string, port int) string {
	return fmt.Sprintf("e2e_test:\n  type: ssh\n  headless: false\n  ssh:\n    worker_test: 4\n    host: %s\n    port: %d\n"+
		"    user: pdc\n    password: not-the-real-one\n  local:\n    worker_test: 1\n", host, port)
}

// hermeticHome points the home folder at a temp dir, so the host-key check never reads this machine's known_hosts.
func hermeticHome(t *testing.T) {
	t.Helper()

	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("USERPROFILE", home)
}

func TestAnUnreachablePCStopsEveryRunWithItsOwnExitCode(t *testing.T) {
	hermeticHome(t)
	t.Setenv(inRunnerEnv, "")

	old := remoteDialTimeout
	remoteDialTimeout = 3 * time.Second

	t.Cleanup(func() { remoteDialTimeout = old })

	// The real exit path of main: no ExitErrHandler, so cli prints the error and calls OsExiter with its code.
	var (
		code   int
		stderr bytes.Buffer
	)

	oldExiter, oldErrWriter := cli.OsExiter, cli.ErrWriter
	cli.OsExiter = func(c int) { code = c }
	cli.ErrWriter = &stderr

	t.Cleanup(func() { cli.OsExiter, cli.ErrWriter = oldExiter, oldErrWriter })

	acceptRoot, acceptDir := acceptRepo(t, func(rec *RunRecord, dir string) {
		rec.Stories = &PartResult{Passed: 2551, Log: "stories.log"}
		rec.E2E.Batches = append(rec.E2E.Batches, &BatchResult{N: 2, Worker: "w1", Exit: 1,
			Specs: []string{"a_ok.spec.ts", "b_broken.spec.ts", "c_ok.spec.ts"}, Log: "D:/gone/w1-b2.log"})

		err := os.WriteFile(filepath.Join(dir, "w1-b2.json"), []byte(fixture(t, "pw_missing_import.json")), 0o644)
		if err != nil {
			t.Fatal(err)
		}
	})

	err := writeJSON(filepath.Join(acceptDir, "remote.json"), remoteRecord{Run: acceptStamp + "-full-PC-x",
		Commit: testSHA, Kind: "full"})
	if err != nil {
		t.Fatal(err)
	}

	forms := []struct {
		root string
		args []string
	}{
		{fakeRepo(t, nil), []string{"smoke", "--isolated"}},
		{fakeRepo(t, nil), []string{"affected", "--files", "backend/a.go", "--run", "--isolated"}},
		{fakeRepo(t, nil), []string{"full", "--copy-dir", filepath.Join(t.TempDir(), "san_frozen_new")}},
		{acceptRoot, []string{"accept-run", acceptStamp}},
	}

	for _, f := range forms {
		code = 0
		stderr.Reset()

		writeTree(t, f.root, map[string]string{devConfigFile: unreachableYAML("127.0.0.1", 1)})
		t.Chdir(f.root)

		var out bytes.Buffer

		cmd := &cli.Command{Name: "san", Writer: &out, ErrWriter: &out, Commands: []*cli.Command{testCommand()}}
		t0 := time.Now()

		err = cmd.Run(t.Context(), append([]string{"san", "test"}, f.args...))
		took := time.Since(t0)
		name := strings.Join(f.args[:1], " ")

		var ec cli.ExitCoder
		if !errors.As(err, &ec) || ec.ExitCode() != exitRemoteUnreachable || code != exitRemoteUnreachable {
			t.Fatalf("%s: want exit %d, got code %d, err %v\n%s", name, exitRemoteUnreachable, code, err, out.String())
		}

		line := strings.TrimSpace(stderr.String())
		t.Logf("%s → exit %d: %s", name, code, line)

		want := "the e2e PC pdc@127.0.0.1:1 is not reachable: connection refused (nothing answers SSH on that port) — " +
			"nothing ran; type: local in development.yaml runs here"
		if line != want {
			t.Fatalf("%s: ONE line naming the PC and why, never the password:\ngot  %q\nwant %q", name, line, want)
		}

		if took > remoteDialTimeout+5*time.Second {
			t.Errorf("%s: stopped after %s — want within the dial timeout", name, took)
		}

		_, err = os.Stat(filepath.Join(reportDir(f.root), "remote"))
		if err == nil {
			t.Errorf("%s: nothing may start — e2e_report/remote/ exists", name)
		}
	}
}

// fakePC is an SSH server on 127.0.0.1 standing in for the e2e PC: a password, and an answer per command.
func fakePC(t *testing.T, password string, answer func(cmd string) (stdout, stderr string, status uint32)) int {
	t.Helper()

	_, key, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}

	signer, err := ssh.NewSignerFromKey(key)
	if err != nil {
		t.Fatal(err)
	}

	conf := &ssh.ServerConfig{PasswordCallback: func(_ ssh.ConnMetadata, p []byte) (*ssh.Permissions, error) {
		if string(p) == password {
			return nil, nil
		}

		return nil, errors.New("wrong password")
	}}
	conf.AddHostKey(signer)

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}

	t.Cleanup(func() { _ = ln.Close() })

	go func() {
		for {
			c, err := ln.Accept()
			if err != nil {
				return
			}

			go servePC(c, conf, answer)
		}
	}()

	return ln.Addr().(*net.TCPAddr).Port
}

func servePC(c net.Conn, conf *ssh.ServerConfig, answer func(string) (string, string, uint32)) {
	defer func() { _ = c.Close() }()

	_, chans, reqs, err := ssh.NewServerConn(c, conf)
	if err != nil {
		return
	}

	go ssh.DiscardRequests(reqs)

	for nc := range chans {
		if nc.ChannelType() != "session" {
			_ = nc.Reject(ssh.UnknownChannelType, "session only")

			continue
		}

		ch, in, err := nc.Accept()
		if err != nil {
			return
		}

		go func() {
			defer func() { _ = ch.Close() }()

			for req := range in {
				if req.Type != "exec" {
					_ = req.Reply(false, nil)

					continue
				}

				var p struct{ Command string }

				_ = ssh.Unmarshal(req.Payload, &p)
				_ = req.Reply(true, nil)

				so, se, status := answer(p.Command)
				_, _ = io.WriteString(ch, so)
				_, _ = io.WriteString(ch.Stderr(), se)
				_, _ = ch.SendRequest("exit-status", false, ssh.Marshal(struct{ Status uint32 }{status}))

				return
			}
		}()
	}
}

func TestTheLoginAndTheDockerOfThePCAreCheckedFirst(t *testing.T) {
	hermeticHome(t)

	var (
		mu     sync.Mutex
		docker = func() (string, string, uint32) { return "29.1.0\n", "", 0 }
		asked  []string
	)

	port := fakePC(t, "not-the-real-one", func(cmd string) (string, string, uint32) {
		mu.Lock()
		defer mu.Unlock()

		asked = append(asked, cmd)
		if cmd == remoteDockerCheck {
			return docker()
		}

		return "", "unexpected command", 1
	})

	reach := func(password string) error {
		t.Helper()

		cfg, err := parseDevConfig([]byte(strings.Replace(unreachableYAML("127.0.0.1", port), "not-the-real-one",
			password, 1)))
		if err != nil {
			t.Fatal(err)
		}

		r, err := reachRemote(t.TempDir(), cfg, io.Discard)
		if err == nil {
			r.close()
		}

		return err
	}

	err := reach("not-the-real-one")
	if err != nil {
		t.Fatalf("a PC whose login and docker answer is reached: %v", err)
	}

	if len(asked) != 1 || asked[0] != remoteDockerCheck {
		t.Fatalf("the docker check is the one command before anything else: %q", asked)
	}

	unreachable := func(err error, want string) {
		t.Helper()

		var u *remoteUnreachable
		if !errors.As(err, &u) || u.ExitCode() != exitRemoteUnreachable || !strings.Contains(err.Error(), want) {
			t.Fatalf("want remoteUnreachable saying %q, got %v", want, err)
		}

		if strings.Contains(err.Error(), "not-the-real-one") || strings.Contains(err.Error(), "wrong-one") {
			t.Fatalf("the password leaked into the line: %v", err)
		}
	}

	unreachable(reach("wrong-one"), "is not reachable: the login was refused (e2e_test.ssh.user / password")

	docker = func() (string, string, uint32) {
		return "", "permission denied while trying to connect to the Docker daemon socket at " +
			"unix:///var/run/docker.sock: Get \"http://%2Fvar%2Frun%2Fdocker.sock/v1.47/info\": dial unix " +
			"/var/run/docker.sock: connect: permission denied\n", 1
	}

	unreachable(reach("not-the-real-one"), "docker does not answer there for pdc (permission denied while trying")
	unreachable(reach("not-the-real-one"), "sudo usermod -aG docker pdc")

	docker = func() (string, string, uint32) { return "", "", 124 }

	unreachable(reach("not-the-real-one"), "docker does not answer there for pdc (no answer within 20s)")
}

func TestADialStopsWithinItsTimeoutOnAPCThatNeverAnswers(t *testing.T) {
	hermeticHome(t)

	old := remoteDialTimeout
	remoteDialTimeout = 300 * time.Millisecond

	t.Cleanup(func() { remoteDialTimeout = old })

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}

	var (
		mu    sync.Mutex
		conns []net.Conn
	)

	t.Cleanup(func() {
		_ = ln.Close()

		mu.Lock()
		defer mu.Unlock()

		for _, c := range conns {
			_ = c.Close()
		}
	})

	// It takes the connection, and never says a word.
	go func() {
		for {
			c, err := ln.Accept()
			if err != nil {
				return
			}

			mu.Lock()
			conns = append(conns, c)
			mu.Unlock()
		}
	}()

	cfg, err := parseDevConfig([]byte(unreachableYAML("127.0.0.1", ln.Addr().(*net.TCPAddr).Port)))
	if err != nil {
		t.Fatal(err)
	}

	done := make(chan error, 1)

	go func() {
		r, err := reachRemote(t.TempDir(), cfg, io.Discard)
		if err == nil {
			r.close()
		}

		done <- err
	}()

	select {
	case err = <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("a PC that never answers the SSH handshake held the run past its dial timeout")
	}

	var u *remoteUnreachable
	if !errors.As(err, &u) || !strings.Contains(err.Error(), "its SSH did not answer within 300ms") {
		t.Fatalf("want remoteUnreachable naming the silent SSH, got %v", err)
	}
}

func TestAJobWhoseDockerCheckFailedIsUnreachable(t *testing.T) {
	root := t.TempDir()

	err := remoteVerdict(root, remoteRecord{Run: "20261128-130000-smoke-PC-x", Where: "pdc@192.168.1.100:22",
		Kind: "smoke", Exit: remoteJobExitDocker}, io.Discard)

	var u *remoteUnreachable
	if !errors.As(err, &u) || !strings.HasPrefix(err.Error(), "the e2e PC pdc@192.168.1.100:22 is not reachable: ") {
		t.Fatalf("the job's docker check failing is the unreachable PC: %v", err)
	}

	err = remoteVerdict(root, remoteRecord{Run: "20261128-130000-smoke-PC-x", Where: "pdc@192.168.1.100:22",
		Kind: "smoke", Exit: remoteJobExitCommit}, io.Discard)
	if err == nil || errors.As(err, &u) {
		t.Fatalf("a job that stopped for another reason is a plain failure (exit 1): %v", err)
	}
}
