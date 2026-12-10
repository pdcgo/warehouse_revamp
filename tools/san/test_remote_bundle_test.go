package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// #360: the e2e PC's checkout holds each submodule as a plain copy unpacked from subs/ (no .git inside). A bundle
// whose commits move a gitlink (a merge bringing a submodule bump) made run.sh's plain `git fetch` recurse on demand
// into that copy and stop at "Could not access submodule" (exit 4 in 1 s, the first #359 run). The fetch is run here
// as run.sh renders it, on a real bundle of such a commit, into a checkout whose submodule dir is a plain copy.
func TestJobScriptFetchesABundleThatMovesAGitlinkIntoPlainCopySubmodules(t *testing.T) {
	_, err := exec.LookPath("git")
	if err != nil {
		t.Skip("no git")
	}

	bash, err := exec.LookPath("bash")
	if err != nil {
		t.Skip("no bash here")
	}

	root := t.TempDir()

	// The machine's own git config (a submodule.recurse, an autocrlf) stays out: git's defaults, as on the e2e PC.
	empty := filepath.Join(root, "gitconfig")

	err = os.WriteFile(empty, nil, 0o644)
	if err != nil {
		t.Fatal(err)
	}

	env := append(os.Environ(), "GIT_CONFIG_NOSYSTEM=1", "GIT_CONFIG_GLOBAL="+empty)

	git := func(dir string, args ...string) string {
		t.Helper()

		cmd := exec.Command("git", append([]string{"-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.com",
			"-c", "commit.gpgsign=false"}, args...)...)
		cmd.Env = env

		out, err := cmd.CombinedOutput()
		if err != nil {
			t.Fatalf("git %v: %v\n%s", args, err, out)
		}

		return strings.TrimSpace(string(out))
	}

	// The submodule's own repo, two commits.
	sub := filepath.Join(root, "sub")
	writeTree(t, sub, map[string]string{"a.txt": "one\n"})
	git(sub, "init", "-q")
	git(sub, "add", ".")
	git(sub, "commit", "-q", "-m", "s1")
	s1 := git(sub, "rev-parse", "HEAD")
	writeTree(t, sub, map[string]string{"a.txt": "two\n"})
	git(sub, "commit", "-q", "-a", "-m", "s2")
	s2 := git(sub, "rev-parse", "HEAD")

	// The sender: a gitlink at pkg/sub on s1, then a commit moving it to s2 — the one the bundle carries.
	sender := filepath.Join(root, "sender")
	writeTree(t, sender, map[string]string{
		".gitmodules": "[submodule \"pkg/sub\"]\n\tpath = pkg/sub\n\turl = https://example.invalid/sub.git\n",
		"app.txt":     "app\n",
	})
	git(sender, "init", "-q")
	git(sender, "add", ".gitmodules", "app.txt")
	git(sender, "update-index", "--add", "--cacheinfo", "160000,"+s1+",pkg/sub")
	git(sender, "commit", "-q", "-m", "c1")
	c1 := git(sender, "rev-parse", "HEAD")
	git(sender, "update-index", "--cacheinfo", "160000,"+s2+",pkg/sub")
	git(sender, "commit", "-q", "-m", "c2 moves the gitlink")
	c2 := git(sender, "rev-parse", "HEAD")

	p := testJob(false)
	p.SHA = c2
	p.Subs = []submodule{{Path: "pkg/sub", SHA: s2}}

	git(sender, "update-ref", sendRef(p.Sender, c2), c2)

	bundle := filepath.Join(root, "run.bundle")
	git(sender, append([]string{"bundle", "create", "-q", bundle}, bundleArgs(p.Sender, c2,
		bundlePlan{Needed: true, Exclude: []string{c1}})[3:]...)...)

	// The e2e PC: c1 checked out, pkg/sub a plain copy as run.sh's tar step leaves it.
	pc := filepath.Join(root, "pc")
	git(root, "init", "-q", pc)
	git(pc, "fetch", "-q", "--no-tags", filepath.ToSlash(sender), c1+":"+keepRef(c1))
	git(pc, "checkout", "-q", "--force", "--detach", c1)
	writeTree(t, pc, map[string]string{"pkg/sub/a.txt": "one\n"})

	s, err := render(jobScript, p)
	if err != nil {
		t.Fatal(err)
	}

	var fetch []string

	for _, line := range strings.Split(s, "\n") {
		if strings.Contains(line, "git fetch") {
			fetch = append(fetch, line)
		}
	}

	if len(fetch) != 1 {
		t.Fatalf("run.sh should fetch once, from the bundle; got %d fetch lines:\n%s", len(fetch), strings.Join(fetch, "\n"))
	}

	script := filepath.Join(root, "fetch.sh")

	err = os.WriteFile(script, []byte("cd "+shq(filepath.ToSlash(pc))+" || exit 9\n"+
		"B="+shq(filepath.ToSlash(bundle))+"\n"+
		"say() { printf '%s\\n' \"$*\" >&2; }\n"+
		"finish() { exit \"$1\"; }\n"+
		fetch[0]+"\n"), 0o644)
	if err != nil {
		t.Fatal(err)
	}

	cmd := exec.Command(bash, script)
	cmd.Env = env

	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("run.sh's bundle fetch failed on a commit moving a gitlink: %v\n%s", err, out)
	}

	got := git(pc, "rev-parse", keepRef(c2)+"^{commit}")
	if got != c2 {
		t.Fatalf("%s = %s, want the bundle's commit %s", keepRef(c2), got, c2)
	}

	// Said in the script too: a git whose default stops recursing would pass the run above with the flag gone.
	if !strings.Contains(fetch[0], "--no-recurse-submodules") {
		t.Fatalf("the bundle fetch must not recurse into the submodules' plain copies:\n%s", fetch[0])
	}
}
