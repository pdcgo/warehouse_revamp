# Decisions — `san_ops_pipeline/context.md`

What the owner decided about [context.md](./context.md), recorded before it was acted on.
**Append-only.** Each entry carries what it decided and why.

| Decision | |
| --- | --- |
| [the-pipeline-is-our-own-ci-cd-defined-in-yaml](#the-pipeline-is-our-own-ci-cd-defined-in-yaml) | `san_ops_pipeline` is our own CI/CD: it runs pipelines, and a pipeline is defined in a YAML file (⚠ my reading: the stages are whatever the YAML lists) |
| [san-runs-a-pipeline-file-later](#san-runs-a-pipeline-file-later) | Library first; later `go run ./tools/san pipeline run ./pipeline/file.yaml` runs one pipeline file |
| [a-pipeline-file-uses-github-actions-words](#a-pipeline-file-uses-github-actions-words) | A pipeline file is our own small YAML format using GitHub Actions' words (`jobs`, `steps`, `run`, `needs`, `env`), not compatible with GitHub Actions |
| [a-pipeline-file-can-import-another](#a-pipeline-file-can-import-another) | One pipeline file can import another (how is Q9) |
| [an-imported-file-runs-as-one-job](#an-imported-file-runs-as-one-job) | A job imports a pipeline file with `uses: <file>`; the whole file runs as that one job, its job names stay its own |
| [a-step-is-a-shell-command](#a-step-is-a-shell-command) | A step is `run: <shell command>` — no built-in or caller-registered steps; the library knows nothing of revamp |
| [each-run-gets-its-own-folder](#each-run-gets-its-own-folder) | Each run writes `.san_ops_pipeline_cache/<stamp>-<pipeline name>/` (🔄 the owner named the folder) — a log per job + `summary.md`; no database |
| [it-lives-in-its-own-repo-as-a-submodule](#it-lives-in-its-own-repo-as-a-submodule) | Its own repo `pdcgo/san_ops_pipeline`, added as the submodule `backend/pkgs/san_ops_pipeline` (like san_pgpartition); any repo can use it |
| [jobs-run-one-at-a-time](#jobs-run-one-at-a-time) | One job at a time: `needs` decides the order, the file order where it does not; no parallel jobs |
| [a-failing-step-fails-its-job-and-skips-what-needs-it](#a-failing-step-fails-its-job-and-skips-what-needs-it) | A failing step fails its job; jobs that `needs` it are skipped, the others still run; the run ends failed |
| [the-terminal-shows-a-live-view](#the-terminal-shows-a-live-view) | An interactive terminal shows a live view redrawn in place; anything else gets plain lines; full output always in the job logs; `golang.org/x/term` only |
| [the-build-defaults-are-confirmed](#the-build-defaults-are-confirmed) | Fifteen build defaults confirmed: the API, the keys, `bash -c`, paths from `Root`, refusals, what is left out, interrupts, the run folder, env, docs and tests, `Verbose`, lines shown, imports in the view, the self-ignoring cache folder |

---

## the-pipeline-is-our-own-ci-cd-defined-in-yaml

> Owner (2026-11-21), in chat, answering Q1 (*what does "development pipeline" cover? — A (recommended): the measured
> testing and the dev → tester hand-off; B: the measured testing only; C: classic CI/CD, build → test → deploy
> (`ci.yml` + `san deploy`); D: all of it — local stack, tests, hand-off, deploy — as stages of one pipeline*):
> **"yes, that is like own ci/cd"**, then **"pipeline can define in yaml file"**. A rule of his own, not a letter.

**The verdict.** `san_ops_pipeline` is our own CI/CD: a library that runs pipelines, and a pipeline is defined in a
YAML file.

```mermaid
flowchart LR
  Y["a pipeline YAML file"] --> P["san_ops_pipeline - reads it and runs its steps"]
  P --> R["the run's result"]
```

| Point | Settled as |
| --- | --- |
| what the library is | our own CI/CD — it runs pipelines |
| where a pipeline is defined | a YAML file |
| which stages it covers (Q1) | ⚠ My reading of *"own ci/cd"* + *"define in yaml"* — the owner may correct it: the stages are whatever a YAML file lists, so the library is the engine, not a fixed list of stages; revamp's checks, tests, the dev → tester hand-off and deploy can each be written as a pipeline (closest to D) |

**What it does NOT settle**
- the YAML's shape — words of our own, or GitHub Actions' format (Q2)
- what a step can be — a shell command only, or also steps built into the library (Q3)
- where a run's result and logs go (Q4)
- who uses it — revamp only, or other repos too (Q5)
- where it lives — its own repo `pdcgo/san_ops_pipeline` as a `backend/pkgs/` submodule, or inside revamp (Q6)
- what becomes of `.github/workflows/ci.yml`, `san test` and the lane scripts kept in the Hermes skill (Q7)
- the first pipeline file to write (Q8)

⛔ Not built. Nothing exists yet: no repo (`pdcgo/san_ops_pipeline` is not on GitHub), no code. Today's pipeline lives
in `tools/san` (`dev`, `test`, `deploy`), `.github/workflows/ci.yml`, and Python/bash scripts in the Hermes skill,
outside the repo.

🔄 *(2026-11-21)* **Q2 settled in chat** — the YAML's shape: [a-pipeline-file-uses-github-actions-words](#a-pipeline-file-uses-github-actions-words); and a file can import another: [a-pipeline-file-can-import-another](#a-pipeline-file-can-import-another).

✅ **Built 2026-11-21** — `pdcgo/san_ops_pipeline` (P1 `52328e7`, P2 `6868c8d`, pushed; 49 tests + 4 run examples green with `-race -count=3` on Windows, the Linux binary green in docker; 9 + 13 mutations caught — verified by the parent): `Load(root, path)` reads a YAML pipeline and its imports, `(*Pipeline).Run(ctx, RunOptions{Out, Verbose})` runs it. *(`Load` taking the root instead of `RunOptions.Root` is a build choice waiting for the owner's confirm.)*

---

## san-runs-a-pipeline-file-later

> Owner (2026-11-21), in chat, right after [the-pipeline-is-our-own-ci-cd-defined-in-yaml](#the-pipeline-is-our-own-ci-cd-defined-in-yaml):
> **"later it is used in .\tools\san, like go run .\tools\san pipeline run ./pipeline/file.yaml"**.

**The verdict.** The library comes first; later `tools/san` gains a `pipeline run` command that runs one pipeline
file: `go run ./tools/san pipeline run ./pipeline/file.yaml`.

```mermaid
flowchart LR
  C["go run ./tools/san pipeline run ./pipeline/file.yaml"] --> L["san_ops_pipeline"]
  F["pipeline/file.yaml"] --> L
  L --> R["the run's result"]
```

| Point | Settled as |
| --- | --- |
| the caller | `tools/san` — `san pipeline run <file>` |
| order | the library first, the `san` command later |
| what starts a run | someone runs the command — a person, a script, a cron — *(Not asked — the build's default, as for san_pgpartition: functions only, the caller schedules; the library watches nothing)* |
| where pipeline files sit | ⚠ My reading of his example path — the owner may correct it: a `pipeline/` folder at the repo root, one YAML file per pipeline |

**What it does NOT settle**
- the command's flags and output (designed with the `san` command)
- whether `san pipeline` gets more subcommands (a list, a dry run)

⛔ Not built. `tools/san` has no `pipeline` command and the repo has no `pipeline/` folder.

✅ **Library part built 2026-11-21** (`pdcgo/san_ops_pipeline@6868c8d`). ⛔ `tools/san pipeline run` itself is not built — the later step.

✅ **Built 2026-11-26** (uncommitted) — `go run ./tools/san pipeline run <file> [--verbose]` ([tools/san/pipeline.go](../../../../tools/san/pipeline.go)): the file read from the working directory, `uses:` / `dir:` from the repo root, `run folder: <path>` printed, exit 1 when a job fails, the run is interrupted or the file is refused; revamp's go.mod requires and replaces `github.com/pdcgo/san_ops_pipeline` (the submodule). Pipeline files sit in `pipeline/`; the first is `pipeline/stable.yaml` ([a-stable-build-is-app-development-exe-in-bin](../../development/workflow_decision.md#a-stable-build-is-app-development-exe-in-bin)). Its flags and output beyond the decisions wait for the owner's confirm (slice 137 report).

---

## a-pipeline-file-uses-github-actions-words

> Owner (2026-11-21), in chat, answering Q2 (*what does a pipeline file look like? — A (recommended): our own small
> format using GitHub Actions' words (`jobs`, `steps`, `run`, `needs`, `env`), not compatible with GitHub Actions; B:
> compatible with GitHub Actions, the same file runs on GitHub and locally; C: our own format with our own words, e.g.
> `stages` → `steps`*): **"A, and workflow pipeline can imported by other file"** — A *as recommended*; the import part
> is its own entry, [a-pipeline-file-can-import-another](#a-pipeline-file-can-import-another).

**The verdict.** A pipeline file is our own small YAML format that borrows GitHub Actions' words — `jobs`, `steps`,
`run`, `needs`, `env` — without being compatible with GitHub Actions. The library implements only what our pipelines
use.

The example the question carried *(my example — its words are not decided)*:

```yaml
# pipeline/slice.yaml
name: slice
jobs:
  checks:
    steps:
      - run: go build ./... && go vet ./...
      - run: npm run typecheck
        dir: frontend
  e2e:
    needs: [checks]
    steps:
      - run: go run ./tools/san test affected --run --isolated
```

| Point | Settled as |
| --- | --- |
| the format | our own, in YAML |
| its words | GitHub Actions' — `jobs`, `steps`, `run`, `needs`, `env` |
| compatibility | none — a GitHub Actions file is not run as it is |
| what is given up | `.github/workflows/ci.yml` does not run in it unchanged; no `${{ }}` expressions, marketplace actions (`actions/checkout@v4`, `setup-go`) or containers unless a later decision adds them |

**What it does NOT settle**
- the full key list beyond those five words — `dir` in the example is mine; conditions (`if`), inputs, timeouts
- what a step can be besides `run:` (Q3)
- how one file imports another (Q9)

⛔ Not built. No parser, no runner.

✅ **Built 2026-11-21** — `pdcgo/san_ops_pipeline` (P1 `52328e7`, P2 `6868c8d`, pushed; 49 tests + 4 run examples green with `-race -count=3` on Windows, the Linux binary green in docker; 9 + 13 mutations caught — verified by the parent): `load.go` reads `name`, `env`, `jobs`, `needs`, `steps`, `uses`, `run`, `dir` from yaml.v3 nodes in file order; any other key is refused with `file:line` (`TestLoadRefusesUnknownKeys` and the `refused/` testdata).

---

## a-pipeline-file-can-import-another

> Owner (2026-11-21), in chat, the add-on to his Q2 answer: **"A, and workflow pipeline can imported by other
> file"**. A rule of his own — no question had asked it.

**The verdict.** One pipeline file can import another, so a pipeline written once (the checks, say) is reused by other
pipeline files instead of being copied.

```mermaid
flowchart LR
  S["pipeline/slice.yaml"] -->|"imports"| C["pipeline/checks.yaml"]
  N["pipeline/nightly.yaml"] -->|"imports"| C
```

*(The file names are my example.)*

**What it does NOT settle**
- HOW an import works — the other file run as one job of this pipeline, or its jobs copied in (Q9, asked next)
- whether an imported file takes inputs, and whether a path is read from the importing file or the repo root
- an import loop (a imports b imports a) — *(Not asked — the build's default would be: refused with both file names)*

⛔ Not built.

🔄 *(2026-11-21)* **Q9 settled in chat** — an imported file runs as one job, called with `uses:`: [an-imported-file-runs-as-one-job](#an-imported-file-runs-as-one-job).

✅ **Built 2026-11-21** — see [an-imported-file-runs-as-one-job](#an-imported-file-runs-as-one-job); an import loop is refused naming both files.

---

## an-imported-file-runs-as-one-job

> Owner (2026-11-21), in chat, answering Q9 (*how does one pipeline file import another? — A (recommended): the other
> file runs as one job of this pipeline, called with `uses:` (GitHub Actions' reusable workflow); B: the other file's
> jobs are copied in by an `import:` at the top, and this file's jobs can `needs` any of them by name; C: both*):
> **"A"**, *as recommended*. Settles HOW for [a-pipeline-file-can-import-another](#a-pipeline-file-can-import-another).

**The verdict.** A job imports a pipeline file with `uses: <file>`: that whole file runs as this one job. Its own job
names stay inside it, so they never clash with the importing file's; a later job waits for the whole import with
`needs: [<the job's name>]`.

The example the question carried *(file and job names are mine)*:

```yaml
jobs:
  checks:
    uses: ./pipeline/checks.yaml
  e2e:
    needs: [checks]
    steps:
      - run: go run ./tools/san test affected --run --isolated
```

```mermaid
flowchart LR
  subgraph S["pipeline/slice.yaml"]
    J1["job checks - uses ./pipeline/checks.yaml"] --> J2["job e2e - needs checks"]
  end
  J1 -.->|"runs the whole file as this job"| C["pipeline/checks.yaml - its own jobs inside"]
```

| Point | Settled as |
| --- | --- |
| where an import is written | on a JOB: `uses: <file>` |
| what runs | the whole imported file, as that one job |
| job names | the imported file's stay its own — no clash with the importing file |
| waiting for it | `needs: [<job name>]` waits for the whole import |
| what is given up | a job cannot wait for ONE job inside the imported file, and no `import:` that copies jobs in |

**What it does NOT settle**
- inputs to the imported file (GitHub's `with:` on the calling job) — open
- whether `uses:` paths are read from the repo root or from the importing file — *(Not asked — the build's default would be: from the repo root, as GitHub reads `./.github/workflows/…`)*
- a job that has both `uses:` and `steps:` — *(Not asked — the build's default would be: refused)*

⛔ Not built.

✅ **Built 2026-11-21** — `pdcgo/san_ops_pipeline` (P1 `52328e7`, P2 `6868c8d`, pushed; 49 tests + 4 run examples green with `-race -count=3` on Windows, the Linux binary green in docker; 9 + 13 mutations caught — verified by the parent): a job's `uses:` loads the file from the root at `Load`; it runs as that one job, its jobs logged in a sub-folder; `uses:` + `steps:` refused.

---

## a-step-is-a-shell-command

> Owner (2026-11-21), in chat, answering Q3 (*inside a job, what can a step be? — A (recommended): only `run:`, a
> shell command; B: `run:` plus steps written in Go inside the library (`uses: measure`, `uses: deploy`); C: `run:` plus
> steps the caller registers in Go (`uses: san/test-affected`), the library calling back into it*): **"A"**, *as
> recommended*.

**The verdict.** A step is a shell command, written `run: <command>`. The library has no built-in steps and no steps
registered by the caller: everything a pipeline does is a command — `go build`, `npm run typecheck`,
`go run ./tools/san test affected`, `go run ./tools/san deploy`. The library knows nothing about revamp.

```yaml
steps:
  - run: go run ./tools/san test affected --run --isolated
```

| Point | Settled as |
| --- | --- |
| a step | `run: <shell command>` |
| `uses:` | only on a JOB, to import a pipeline file ([an-imported-file-runs-as-one-job](#an-imported-file-runs-as-one-job)) — never on a step |
| what the library knows | nothing of revamp: test areas, e2e refs and Cloud Run stay in the commands |
| what is given up | a step cannot hand structured results (passed/failed counts) back to the pipeline — only its exit code and output; each `go run ./tools/san …` step builds san again. A built-in or registered step kind can be added later by a new decision without changing existing files |

**What it does NOT settle**
- which shell runs `run:` (bash on Windows? `sh`?), a step's working folder (`dir:` in the examples is mine), its env,
  its timeout
- what a failing step does to the rest of its job and the pipeline
- where the output goes (Q4)

⛔ Not built.

✅ **Built 2026-11-21** — `pdcgo/san_ops_pipeline` (P1 `52328e7`, P2 `6868c8d`, pushed; 49 tests + 4 run examples green with `-race -count=3` on Windows, the Linux binary green in docker; 9 + 13 mutations caught — verified by the parent): `run:` goes to `bash -c` — on Windows Git for Windows' bash found from `git.exe` (never the WSL `bash.exe` in System32 / WindowsApps), the command quoted for Cygwin by hand; no bash found → `ErrNoBash` before anything starts.

---

## each-run-gets-its-own-folder

> Owner (2026-11-21), in chat, answering Q4 (*where do a run's result and logs go? — A (recommended): a folder per run,
> `<runs folder>/<stamp>-<pipeline name>/`, one log per job plus a `summary.md`, the caller picks the runs folder (for
> `san pipeline run` a gitignored one, e.g. `pipeline/runs/`), as `san test full` records its runs today; B: Postgres
> tables through the caller's `*gorm.DB`, a runs and a jobs table; C: nothing kept by the library — it prints and returns
> the result, the caller saves*): **"A"**, *as recommended*. In every option the run also prints live to the terminal.

**The verdict.** Every run writes a folder of its own, `<runs folder>/<stamp>-<pipeline name>/`: one log per job and a
`summary.md` listing each job — passed or failed — and its minutes. The caller names the runs folder; the run also
prints live as it goes. No database.

```mermaid
flowchart LR
  P["san pipeline run pipeline/slice.yaml"] --> T["the terminal - live output"]
  P --> F["runs folder / stamp-slice"]
  F --> S["summary.md - each job, passed or failed, minutes"]
  F --> L["one log per job"]
```

| Point | Settled as |
| --- | --- |
| where | a folder per run, `<runs folder>/<stamp>-<pipeline name>/` |
| what is in it | one log per job + `summary.md` (each job: passed / failed, minutes) |
| who picks the runs folder | the caller; `san pipeline run`'s would be gitignored (`pipeline/runs/` is my example) |
| live output | printed to the terminal as the run goes |
| precedent | `san test full`'s `e2e_report/runs/<stamp>/` (`summary.md`, `go.log`, …) |
| what is given up | no searchable history and no screen without reading the folders; nothing in Postgres |

**What it does NOT settle**
- the stamp's format, the log file names, how an imported file's jobs appear (a sub-folder?) — *(Not asked — build defaults to confirm)*
- whether old run folders are ever cleaned up
- `san pipeline run`'s real runs folder (designed with the command — [san-runs-a-pipeline-file-later](#san-runs-a-pipeline-file-later))

⛔ Not built.

🔄 *(2026-11-21)* **The owner named the run folder, in chat** — on the build-defaults list (item 8: *`<RunsDir>/20261121-143005-slice/`*, with `pipeline/runs/` as my example): **"run folder is ./.san_ops_pipeline_cache/\*"**. Runs go in `.san_ops_pipeline_cache/<stamp>-<pipeline name>/`. It replaces *"the caller names the runs folder"* in the table above, and every `pipeline/runs/` in this file's examples reads `.san_ops_pipeline_cache/`. ⚠ My reading — the owner may correct it: `./` is the root the run is given (revamp: the repo root, where `go run ./tools/san pipeline run …` starts), and the folder is the library's own, so the run options lose `RunsDir`. *(Not asked — the build's default: the library writes a `.gitignore` holding `*` into the folder when it creates it, so no repo has to list it.)*

✅ **Built 2026-11-21** — `pdcgo/san_ops_pipeline` (P1 `52328e7`, P2 `6868c8d`, pushed; 49 tests + 4 run examples green with `-race -count=3` on Windows, the Linux binary green in docker; 9 + 13 mutations caught — verified by the parent): `<root>/.san_ops_pipeline_cache/<20060102-150405>-<name>/` with a log per job, imported jobs in a sub-folder, `summary.md` (a nested list), and a `.gitignore` holding `*` written when the library creates the folder.

---

## it-lives-in-its-own-repo-as-a-submodule

> Owner (2026-11-21), in chat, answering Q5 (*where does san_ops_pipeline live? — Q5 "who uses it" and Q6 "where it
> lives" asked as one, since [a-step-is-a-shell-command](#a-step-is-a-shell-command) already made the library
> repo-neutral. A (recommended): its own repo `pdcgo/san_ops_pipeline`, added as a `backend/pkgs/` submodule like
> san_pgpartition — any repo can use it; every change is two commits; the GitHub repo has to be created. B: a package
> inside revamp's root module, like san_excel_readers — one commit, revamp only. C: its own repo, not a submodule —
> revamp takes a tagged version with `go get`*): **"A"**, *as recommended*.

**The verdict.** san_ops_pipeline is its own Go module in its own GitHub repo, `github.com/pdcgo/san_ops_pipeline`,
added to revamp as the submodule `backend/pkgs/san_ops_pipeline` — the same setup as san_pgpartition and
san_receipt_readers. Any other repo (warehouse_infra, web_movie) can use it.

| Point | Settled as |
| --- | --- |
| repo | `pdcgo/san_ops_pipeline` (new — not on GitHub yet) |
| Go module | `github.com/pdcgo/san_ops_pipeline`, its own `go.mod`, tests and history |
| in revamp | the submodule `backend/pkgs/san_ops_pipeline`; root `./...` never enters it |
| revamp's `go.mod` | gains a `replace` only when `tools/san` starts using it — the later step of [san-runs-a-pipeline-file-later](#san-runs-a-pipeline-file-later) |
| who can use it | any repo |
| what is given up | every change takes two commits — the library's repo first (pushed), then revamp's submodule pointer |

**What it does NOT settle**
- creating the repo and its first commit — done on the owner's go, as for san_pgpartition (an empty repo needs one
  commit before it can be a submodule)

⛔ Not built. The repo does not exist yet.

✅ **Built 2026-11-21** — `https://github.com/pdcgo/san_ops_pipeline` created (public, `main`) on the owner's go; added to revamp as the submodule `backend/pkgs/san_ops_pipeline`, its pointer at `6868c8d` and the `.gitmodules` entry STAGED, waiting for the owner's batch commit. Revamp's `go.mod` has no `replace` yet (the `san pipeline` step).

---

## jobs-run-one-at-a-time

> Owner (2026-11-21), in chat, answering Q10 (*when two jobs do not depend on each other, do they run at the same time?
> — A (recommended): one job at a time, in `needs` order and file order where nothing decides it — as
> [the-full-e2e-runs-on-one-worker](../../../development_lifecycle_decision.md#the-full-e2e-runs-on-one-worker) keeps the
> CPU light, and Go DB tests and e2e reset the same test database; B: together, as GitHub Actions does; C: one at a time
> unless the file sets a limit such as `parallel: 3`*): **"A"**, *as recommended*.

**The verdict.** A pipeline runs ONE job at a time. A job starts only after every job it `needs` has finished; where
`needs` leaves the order open, the jobs run in the order the file writes them. An imported file
([an-imported-file-runs-as-one-job](#an-imported-file-runs-as-one-job)) runs its own jobs the same way, inside its one
job.

```mermaid
flowchart LR
  C["checks"] --> G["go-tests"]
  G --> S["stories - needs only checks, runs after go-tests because the file writes it later"]
```

| Point | Settled as |
| --- | --- |
| jobs at once | one |
| order | `needs` first; otherwise the file's order |
| an imported file | its jobs one at a time too, inside the importing job |
| what is given up | a pipeline takes the sum of its jobs' times; no `parallel:` key |

**What it does NOT settle**
- what a failing step does to the jobs after it (Q11, asked next)
- a `needs` naming a job that does not exist, or a `needs` loop — *(Not asked — the build's default would be: refused before anything runs, naming the jobs)*
- steps inside a job — one after another, as written *(follows from the same rule; Not asked)*

⛔ Not built.

✅ **Built 2026-11-21** — `pdcgo/san_ops_pipeline` (P1 `52328e7`, P2 `6868c8d`, pushed; 49 tests + 4 run examples green with `-race -count=3` on Windows, the Linux binary green in docker; 9 + 13 mutations caught — verified by the parent): `run.go` runs jobs one at a time in `needs` then file order; a `needs` to a missing job or a loop is refused at `Load`.

---

## a-failing-step-fails-its-job-and-skips-what-needs-it

> Owner (2026-11-21), in chat, answering Q11 (*a step fails — non-zero exit; what happens to the rest of the run? —
> A (recommended): GitHub Actions' rule — the step fails its job, the job's later steps are skipped, every job that
> `needs` it (directly or through another) is skipped, jobs that do not depend on it still run, the run ends failed,
> `summary.md` marks each job passed / failed / skipped; B: the first failure stops the whole run; C: A plus a step-level
> `continue-on-error: true`*): **"A"**, *as recommended*. The question's precedent: `san test full` today goes on to
> Storybook and the e2e after a red Go step (`tools/san/test_full.go:640`, only an interrupt stops it).

**The verdict.** A step that exits non-zero fails its job: that job's later steps do not run. Every job that `needs`
the failed job — directly or through other jobs — is skipped. Every other job still runs. The run ends failed, and
`summary.md` ([each-run-gets-its-own-folder](#each-run-gets-its-own-folder)) marks each job **passed**, **failed** or
**skipped**. The file decides what a failure stops, through `needs`.

```mermaid
flowchart LR
  C["checks - passed"] --> G["go-tests - FAILED"]
  G --> E["e2e - needs go-tests - skipped"]
  C --> S["stories - needs only checks - still runs"]
```

| Point | Settled as |
| --- | --- |
| a failing step | non-zero exit fails its job; the job's later steps do not run |
| jobs that need it | skipped — directly or through other jobs |
| other jobs | still run, one at a time ([jobs-run-one-at-a-time](#jobs-run-one-at-a-time)) |
| the run | ends failed when any job failed |
| `summary.md` | each job: passed / failed / skipped |
| an imported file | the same rule inside it; its job fails when any of its own jobs fails *(follows; Not asked)* |
| what is given up | no `continue-on-error`; a run already red still runs the jobs that do not need the failure |

**What it does NOT settle**
- an interrupt (Ctrl-C, the caller's `ctx` cancelled): the running step is stopped and nothing else starts — *(Not asked — the build's default, to confirm)*
- the exit code of `san pipeline run` on a failed run (designed with the command)

⛔ Not built.

✅ **Built 2026-11-21** — `pdcgo/san_ops_pipeline` (P1 `52328e7`, P2 `6868c8d`, pushed; 49 tests + 4 run examples green with `-race -count=3` on Windows, the Linux binary green in docker; 9 + 13 mutations caught — verified by the parent): a non-zero exit fails the job and skips every job needing it, directly or through others; the rest run; Ctrl-C / a cancelled `ctx` stops the step with its whole process tree (a job object on Windows, a process group on unix) and marks it *interrupted*, the rest *not run*.

---

## the-terminal-shows-a-live-view

> Owner (2026-11-21), in chat: **"how about view in cmd ? any recomendation ?"** — on the build-defaults list, whose item
> 9 was *each output line printed with its job name in front*. Offered: *A (recommended): a live view redrawn in place —
> jobs with status and a ticking timer, the running step's last lines under it, a summary and the failing step's last
> lines at the end; when the output is not an interactive terminal (a pipe, cron, the bots) it falls back to C's lines;
> B: every output line streamed with `[job]` in front; C: quiet lines — one per job start and end, the failing step's
> last lines, a `still running` line every 5 minutes, `--verbose` switches to B.* He asked **"any library need for
> that ?"** — answered: only `golang.org/x/term` (the Go team's; it needs only `golang.org/x/sys`, already in revamp at
> v0.47.0), the redraw itself plain escape codes; no TUI framework (Bubble Tea + lipgloss) — and the question was
> re-asked with A naming `x/term` only. **"im prefer A"**, *as recommended*. It replaces build default 9.

**The verdict.** In an interactive terminal (cmd, Windows Terminal, a Linux shell) a run is shown as a LIVE view,
redrawn in place: every job with its status and time, a ticking timer on the running one, and the running step's last
output lines under it. When the run ends: a summary (each job passed / failed / skipped, its minutes), the failing
step's last lines, and the run folder. When the output is NOT an interactive terminal, the same run prints plain lines
instead: one line as a job starts and one as it ends, the failing step's last lines, and a `still running` line every
5 minutes. The full output of every step is always in its job's log
([each-run-gets-its-own-folder](#each-run-gets-its-own-folder)). The library draws the view, so every caller gets it.

While running *(figures, commands and test names are examples)*:

```
pipeline slice · 20261121-143005-slice                         6m40s
  ✓ checks     go build ./... && go vet ./...                 1m02s
  ● go-tests   go test ./backend/...                          5m38s
      ok   …/order_service/order_v1        41.2s
      ok   …/inventory_service/inventory_v1 58.7s
      === RUN   TestRestockAccept
  · stories    waiting
  · e2e        waiting (needs go-tests)
```

When it ends:

```
pipeline slice · FAILED in 13m58s
  ✓ checks     1m02s
  ✗ go-tests   5m38s   go test ./backend/... (exit 1)
  ✓ stories    7m15s
  ⏭ e2e        skipped (needs go-tests)

go-tests · last lines of go-tests.log
  --- FAIL: TestRestockAccept (0.42s)
      restock_accept_test.go:88: want 3 units, got 2
logs: pipeline/runs/20261121-143005-slice/
```

Not a terminal (a pipe, cron, a bot's shell):

```
→ go-tests  go test ./backend/...
✗ go-tests  5m38s  exit 1 · go-tests.log
    --- FAIL: TestRestockAccept (0.42s)
    restock_accept_test.go:88: want 3 units, got 2
⏭ e2e       skipped (needs go-tests)
FAILED in 13m58s · logs: pipeline/runs/20261121-143005-slice/
```

```mermaid
flowchart LR
  R["a run"] --> Q{"output is an interactive terminal?"}
  Q -- yes --> L["live view, redrawn in place"]
  Q -- no --> T["plain lines - start, end, failing lines, still running every 5 min"]
  R --> G["every step's full output in its job's log"]
```

| Point | Settled as |
| --- | --- |
| interactive terminal | the live view, redrawn in place |
| not a terminal | plain lines (start / end per job, the failing step's last lines, `still running` every 5 minutes) — chosen on its own |
| full output | always in the job's log, never only on screen |
| who draws it | the library — every caller gets the same view |
| dependency | `golang.org/x/term` only (terminal check, width); `golang.org/x/sys` for cmd's colour/redraw mode; the redraw is plain escape codes; no TUI framework |
| Windows cmd | supported — the library turns on the console's escape-code mode (Windows 10+) |
| what is given up | no streaming of every line on screen (B) — read the job's log; a TUI framework's widgets |

**What it does NOT settle**
- a switch to stream every line anyway (C's `--verbose`) — *(Not asked — the build's default would be: a `Verbose` run option, and later `san pipeline run --verbose`)*
- how many lines show under the running step and after a failure, the colours, the symbols — *(Not asked — build defaults: 5 under the running step, 20 after a failure, the symbols as drawn)*
- how an imported file's own jobs show in the view — *(Not asked — the build's default: indented under the importing job)*

⛔ Not built.

✅ **Built 2026-11-21** — `pdcgo/san_ops_pipeline` (P1 `52328e7`, P2 `6868c8d`, pushed; 49 tests + 4 run examples green with `-race -count=3` on Windows, the Linux binary green in docker; 9 + 13 mutations caught — verified by the parent): `live.go` redraws in place only when `Out` is an interactive terminal (`term.IsTerminal`, not `TERM=dumb`, not `Verbose`), lines cut to the width, the Windows console's escape-code mode turned on and put back (checked in a real hidden console: mode 3 → 7 → 3); `plain.go` everywhere else; `TestLiveViewDrawsTheRecordsMocks` draws the record's mocks. Only `golang.org/x/term v0.45.0` added (v0.46 needs x/sys v0.48 and Go 1.26).

---

## the-build-defaults-are-confirmed

> Owner (2026-11-21), in chat: **"ok"** — to the build-defaults list, as last sent (items 1 and 8 changed and 15 added
> after he named the run folder; 9 replaced by [the-terminal-shows-a-live-view](#the-terminal-shows-a-live-view)). Each row below is that list's
> item, now his.

**The verdict.** The library is built with these defaults.

| # | Default | Settles |
| --- | --- | --- |
| 1 | API: `Load(path)` reads a pipeline file and its imports and checks everything; `p.Run(ctx, RunOptions{Root, Out})` runs it; no database (names are the build's) | [san-runs-a-pipeline-file-later](#san-runs-a-pipeline-file-later) |
| 2 | Keys: `name`; `env` on the pipeline, a job and a step; `jobs`; per job `needs`, `steps` or `uses`; per step `run`, `dir`, `env`. Any other key is refused | [a-pipeline-file-uses-github-actions-words](#a-pipeline-file-uses-github-actions-words) |
| 3 | `run:` runs with `bash -c` (git-bash on Windows, bash on Linux); no bash found → nothing starts | [a-step-is-a-shell-command](#a-step-is-a-shell-command) |
| 4 | `uses:` and `dir:` paths are read from `Root` (revamp: the repo root) | [an-imported-file-runs-as-one-job](#an-imported-file-runs-as-one-job) |
| 5 | Refused before anything runs, naming what is wrong: a `needs` to a missing job, a `needs` loop, an import loop, a job with both `uses:` and `steps:` | [jobs-run-one-at-a-time](#jobs-run-one-at-a-time), [a-pipeline-file-can-import-another](#a-pipeline-file-can-import-another) |
| 6 | Not in the first build: `with:` inputs, `if:`, timeouts, `continue-on-error` | [a-pipeline-file-uses-github-actions-words](#a-pipeline-file-uses-github-actions-words) |
| 7 | Ctrl-C or a cancelled `ctx`: the running step is stopped with its child processes, nothing else starts, the summary says *interrupted* | [a-failing-step-fails-its-job-and-skips-what-needs-it](#a-failing-step-fails-its-job-and-skips-what-needs-it) |
| 8 | Run folder `<Root>/.san_ops_pipeline_cache/20261121-143005-slice/`: a `<job>.log` per job, a sub-folder for an imported job's own jobs, `summary.md` | [each-run-gets-its-own-folder](#each-run-gets-its-own-folder) |
| 10 | Steps run in the caller's environment plus the `env:` values, one after another as written | [a-step-is-a-shell-command](#a-step-is-a-shell-command) |
| 11 | Documentation and tests as for san_pgpartition: README with a snippet per exported function, Go doc comments, `doc.go`, `example_test.go`; tests on small pipelines in `testdata/`, `-race` | — |
| 12 | A `Verbose` run option streams every line anyway (later `san pipeline run --verbose`) | [the-terminal-shows-a-live-view](#the-terminal-shows-a-live-view) |
| 13 | Lines shown: 5 under the running step, 20 after a failure | [the-terminal-shows-a-live-view](#the-terminal-shows-a-live-view) |
| 14 | An imported file's jobs show indented under the job that imports it | [the-terminal-shows-a-live-view](#the-terminal-shows-a-live-view) |
| 15 | The library writes a `.gitignore` holding `*` into `.san_ops_pipeline_cache/` when it creates it — no repo has to list the folder | [each-run-gets-its-own-folder](#each-run-gets-its-own-folder) |

*(Item 9 was replaced by [the-terminal-shows-a-live-view](#the-terminal-shows-a-live-view) before the ok.)* So the ⚠ reading on
[each-run-gets-its-own-folder](#each-run-gets-its-own-folder) (`./` = the run's root; the run options lose `RunsDir`) **is his** through items 1
and 8.

**What it does NOT settle**
- Q7 — what becomes of `.github/workflows/ci.yml`, `san test` and the lane scripts in the Hermes skill — and Q8, the
  first pipeline file: both wait for the `san pipeline` step ([san-runs-a-pipeline-file-later](#san-runs-a-pipeline-file-later))
- creating `pdcgo/san_ops_pipeline` and the submodule — on the owner's go

⛔ Not built.

✅ **Built 2026-11-21** (`pdcgo/san_ops_pipeline@6868c8d`). One default moved in the build: item 1's `RunOptions{Root, Out}` became `Load(root, path)` + `RunOptions{Out, Verbose}` — asked as a confirm with the builders' other choices.
