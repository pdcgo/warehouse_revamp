# Decisions — `development_lifecycle.md`

What the owner decided about [development_lifecycle.md](development_lifecycle.md), recorded before
it was acted on. **Append-only** — an entry is never edited away, so the next agent can see what was
already settled and does not re-propose it. Nothing is currently open — there is no `_clarify.md` for this doc.

---

## design-accept-blocks

**2026-08-27** · asked in `_clarify.md` § Question 1

**Decided: `design_accept` BLOCKS.** No implementation work starts while the owner is looking at the
Storybook prototype. `backend_analysis` is reachable only through the `accept` edge.

**Why:** a gate that can be walked past is decoration. The work that would start while nobody is
looking is exactly the work the gate exists to avoid paying for — the proto, the migration and the
handlers, all derived from a screen that may be about to change.

```mermaid
flowchart TD
implementation_analysis["Doing Implementation Analysis"]
design_accept[/"Human Accept Design"/]
backend_analysis["Backend Analysis"]

implementation_analysis-->design_accept
design_accept-->|"screen is wrong"|implementation_analysis
design_accept-->|"requirement was wrong"|redefine_business[/"Human Redefine Business"/]
design_accept-->|accept|backend_analysis
```

**Spec**

| | |
| --- | --- |
| what is being accepted | the previewable Storybook prototype — pages, components, mock wiring, and the contract derived from them (see [contract-accepted-with-the-screens](#contract-accepted-with-the-screens)) |
| who accepts | the owner, previewing at `npm run storybook` |
| while it is open | nothing downstream runs. The pass waits. |
| the three outcomes | `accept` → `backend_analysis` · `screen is wrong` → `implementation_analysis` · `requirement was wrong` → `redefine_business` |
| recorded where | an entry in this file, before work continues |

---

## contract-accepted-with-the-screens

**2026-08-27** · asked in `_clarify.md` § Question 2

**Decided: the contract is accepted at the SAME gate as the screens.** There is no separate contract
review.

**Why:** `contract_analysis` is derived from `pages_analysis` — it is a description of what the page
must show and do, so it is already part of what the owner is looking at. A second gate would review
the same decision twice, and a contract reviewed apart from its screens is reviewed without the thing
that justifies it.

**Spec**

| | |
| --- | --- |
| accepted together | `pages_analysis`, `components_analysis`, `contract_analysis`, `write_storybook` |
| accepted separately | nothing — one gate covers the whole prototype |
| consequence | a contract change after `accept` is a **new pass**, not an amendment to a settled one |

⚠ That last row is the cost of this decision, and it is the intended one: it makes the contract
expensive to change *after* the gate, which is what keeps the gate meaningful.

**Watch it on the first passes.** A contract gap is most likely to be found during `backend_analysis`
or `implementation`, and the only route back is the whole prototype again. If that bites twice, the
fix is a narrow edge from the gap back to `pages_analysis` that re-accepts only the changed screen —
recorded then as a decision that supersedes the strict reading. Until it bites, strict is correct and
cheaper than the escape hatch.

---

## gate-sits-before-backend-analysis

**2026-08-27** · applied to `development_lifecycle.md` at the owner's request

**Decided: `design_accept` sits between `implementation_analysis` and `backend_analysis`, and
`backend_analysis` moves OUT of the Implementation Analysis sub-flow.**

Previously the sub-flow ran `write_storybook → backend_analysis`, which designed the backend against
a screen nobody had accepted yet. Now Implementation Analysis produces a previewable prototype and
nothing else, so a rejection costs only the prototype — no proto decided, no migration written, no
handlers built.

## two-gates-not-one

**2026-08-27** · applied

**Decided: two gates, different weights.**

| gate | weight | for |
| --- | --- | --- |
| `design_accept` | **blocking** | the expensive decision, taken while it is still cheap |
| `add_requirements` | light | the owner previews `dev` continuously — a checkpoint, not an inspection |

`add_requirements` restores the loop that was commented out of the draft. It is what stops `end`
meaning *the agent declared itself finished*.

## test-then-audit

**2026-08-27** · applied

**Decided: `Run Testing` and `Audit RPC` are separate nodes.**

`Run Testing` is unit → integration → e2e. `Audit RPC` is the performance audit plus, for a write
RPC, the concurrency audit — only a HEAVY or UNSAFE result is written up. The audits are neither
tests nor implementation, so without a node of their own they had no place in the lifecycle and
would simply not happen.

---

## the-backlog-is-reranked-after-every-slice

**2026-11-04** · owner chose A over "per slice only" and "only when asked"

**Decided: [development_state/backlog.md](development_state/backlog.md) is the one ranked list of what is incomplete, across feature, frontend, API, service, event, statistic and flow. It is re-examined and re-ranked after EVERY finished slice, and fully re-audited against the code whenever the owner decides something or writes a doc, otherwise once a week.**

- **Per slice:** fired at the same moment as the person-log entry ([a-report-fires-per-slice](business/project/member_decision.md#a-report-fires-per-slice)), before the commit. Close the item with its commit; re-check every item the slice touched (unblocked, smaller, obsolete); add what the slice uncovered, verified against the code; re-rank; tell the owner one line per item that moved and why.
- **Full re-audit:** every row checked against the code, not against the markers, because markers drift. The first audit, on 2026-11-04, found about 30 "not built" markers on rules that were built.
- **Ranking order:** bugs that hurt a person → money that is wrong or missing → order robustness → cleanup. Unblocked before blocked; a cheap win moves up. The owner may override any position.
- `backlog.md` ranks WORK; [biggest_question.md](biggest_question.md) still ranks open QUESTIONS. An item blocked on a question links to it.

🔄 *(2026-12-08, owner — "can you cancel all and start switch to kanban now?", then A)* **The ranked list is the Kanban board `warehouse-revamp`; `backlog.md` is its export.** Every open row became a card (same `#N` in its title, the tier as its priority); the dispatcher starts the next ready card itself, and the tester reviews the same card — Done is still its green. `docs/development_state/backlog.md` keeps its tiers and numbers, but its marked regions are rewritten from the board after card moves (`kanban_backlog.py export`) and are never edited by hand. The board lives on the dev PC only (a local SQLite file); another PC reads the exported `backlog.md` through git.

---

## the-full-e2e-waits-for-a-measured-yes

**2026-11-13** · owner chose **A**, as recommended, in chat: *"can you measure your work, and deciding the test should be cheap to expensive. and when test is expensive defer it first until changes bigger enough and we do expensive test like e2e test"* · *"it should dont rely on commit on depend github/git to much"* · *"thats why i propose folder e2e_report"* · *"what if you measure first, if it need expensive test, ask me"* · *"can we minimize the risk"* → **A** (cheap tests, a middle tier every slice, the full suite when due and with the owner's yes; the spec links and parallel workers after).

**Decided: tests run cheap to expensive, sized by a MEASUREMENT of the change. The full suites wait until the measurement says they are due — and then the owner is asked. The measurement compares the FILES with what the last green full run tested, kept in `e2e_report/` — never a commit, never git.** It refines [test-then-audit](#test-then-audit): `Run Testing` is still unit → integration → e2e; this decides how much of each runs, and when.

```mermaid
flowchart TD
  C["a change"] --> L1["level 1 — build, vet, typecheck, the touched package's unit tests"]
  L1 --> S{"slice finished?"}
  S -->|"no"| C
  S -->|"yes"| L2["level 2 — touched services' Go tests, touched stories, affected e2e specs, the smoke set"]
  L2 --> M["measure — the files now vs e2e_report/last_green.json"]
  M --> D{"full run due?"}
  D -->|"no"| C
  D -->|"yes"| A[/"ask the owner in one line"/]
  A -->|"not now — it stays due"| C
  A -->|"yes"| F["level 3 — full go test, full Storybook, full e2e, on a frozen copy of the folder"]
  F --> R["e2e_report/runs — last_green.json moves only when green"]
```

**Spec**

| | |
| --- | --- |
| level 1 — every change (seconds) | `go build` / `vet`, gofmt, typecheck, the unit tests of the package touched |
| level 2 — every slice (≈ 5–10 min) | the touched services' Go tests and their cross-service tests · the stories in the touched folders · race / perf tests when a write or a query changed (the RPC audit rules are unchanged) · the **affected e2e specs** — those that call an RPC, open a page or use a component the slice changed · the **smoke set** — about five key flows (sign in, place an order, accept a restock, a transfer, accept a return), kept under 5 min |
| level 3 — deferred | the full `go test ./...`, the full Storybook run and the full e2e — on a frozen copy of the folder, so work goes on while it runs |
| the measurement | a fingerprint of what the last green full run tested (each source file and a hash of its content) in `e2e_report/last_green.json`; the changed, added and deleted files grouped by area (a service, a page) and by risk. No git, no commit |
| due when | a **wide change** — a shared component, the layout or the menu · sign-in or permissions (`request_policy`) · an existing field made required · a migration that alters an existing table · an event's contents · the e2e setup or helpers — **or** the changes since the last green run span **3+ areas** — **or** work is about to be reported ready |
| who starts it | the owner: asked in ONE line built from the measurement (what changed, why it is due, about how long). Never run without a yes. Asking stops no work — the cheap levels go on |
| overdue | still unanswered at the end of the day, or 5+ areas changed → asked again, marked *overdue* |
| ready | work is never called ready while the full run is due — the report says plainly that it is not covered |
| a commit | the owner's act, unchanged — the report only says whether the current files are covered by a green full run |
| `e2e_report/` | at the repo root, gitignored: `latest.md` (the last result, and whether today's files are covered) · `last_green.json` · `runs/<time>/` (pass/fail and time per spec, the fingerprint tested, the areas changed since the previous run, failures' traces and screenshots) · a slice log (the files each slice changed), so a failure is traced to its slice without git |
| afterwards | specs stop counting what other specs wrote (`orders.spec.ts` *starts empty*, `financial_accounts.spec.ts` totals — their own team only) · 2–3 parallel workers, each with its own test database, API port and events project · sign in once per role · `restock.spec.ts` split (62 tests, ~12 of ~35 min) |
| what is given up | a break no affected spec and no smoke test touches is found at the next full run, not at its slice; the *wide* list is a path heuristic — grown each time a full run catches a break it rated low |

**What it amends**
- [test-then-audit](#test-then-audit) — how much of `Run Testing` runs, and when.
- The FAQ's [What has to be green before I commit?](faq/workflow.md#what-has-to-be-green-before-i-commit) — it points here now.
- The agent's habit of a full e2e after EVERY slice (~33–35 min each — the *full e2e N passed* lines in [backlog.md](development_state/backlog.md)'s Done rows) ends.

**What it does NOT settle**
- where the measurement and the runner live — `tools/san` (every developer's CLI) or the agent's own scripts;
- which tests make the smoke set — its five flows are named, the tests are picked when it is built;
- how many parallel workers this machine's memory carries (2–3 to start).

⛔ **Not built.** Today every slice ends with the full e2e in 10 name-ordered batches (~33–35 min, one worker, one shared test database); there is no measurement, no `e2e_report/`, no smoke set — backlog [#49–#51](development_state/backlog.md#tier-4--cleanup-and-small-gaps). Until #49 lands, the agent applies the rule by hand: it lists the files changed since the last full run and asks the same way.

🔄 *(2026-11-13)* **Where it lives — settled in chat**: owner *"A"*, as recommended — in the repo, as a `tools/san` command beside `san dev setup` / `san dev run` (HARD RULE 3b: one developer CLI), so every developer gets the same measurement and the same `e2e_report/`; documented in [docs/tools/san.md](tools/san.md) in the same commit as the build. Not chosen: the agent's own scripts (only the agent would use them), npm scripts in `frontend/` (the measurement covers Go files too, and it would be a second CLI). The command names are settled at the build.

✅ **Built 2026-11-13** — backlog #49, as `san test` ([docs/tools/san.md](tools/san.md#test-measure)): `test measure` (the file fingerprint against the gitignored `e2e_report/last_green.json`, areas and risk, the wide-change list, due / overdue, the one-line ask), `test affected` (the specs a change reaches through RPCs, pages, test ids, plus `frontend/e2e/affected.txt` for what reading cannot tell; `--run` runs them), `test smoke` (the five flows as 11 tests in `frontend/e2e/smoke.txt`, 1 min 23 s measured), `test full` (go test, Storybook and the e2e batches on a frozen copy beside the checkout; `last_green.json` moves only when all of it is green; `--dry-run` prints the plan), `test report` and `test slice` (latest.md, the slice log). The full run itself has not run yet — there is no green baseline, so it is due. #50 and #51 are not built.

✅ **Built 2026-11-14** — backlog #51, the *afterwards* row: `san test full --workers N` ([docs/tools/san.md](tools/san.md#test-full)) runs the e2e as N Playwright runs at once on the frozen copy, each with its own test database (`warehouse_test_wN`, every batch a clone of `warehouse_test_tpl`, which is migrated and seeded once per run), its own API and UI ports (8181+/5181+; a port another program holds is skipped, never killed) and its own events project (`warehouse-e2e-wN`, its push subscriptions on its own port). **How many workers — answered by measuring: 3**, the default (31.8 GB RAM, 8 cores: 19.1 GB free idle, 14.2 GB at three workers, about 1.6 GB each; five workers ran the restock specs about twice as slow — the CPU, not the memory, is the limit). Specs are placed longest first by their recorded times and run in name order inside a worker, so every *sorts after* rule still holds; `frontend/e2e/coupled.txt` lists specs that must share one database (none found — every coupling found is of the sort-after kind). Root signs in once per run (a saved storageState) instead of in nearly every test; `restock.spec.ts` is five files by its describe blocks (62 tests, titles unchanged, each passed alone); `--workers 1` keeps the name-ordered single-database batches. Proved on subsets only — three workers × 11 specs green (58 passed), the restock files on five and on two workers, the smoke set green — and `--dry-run` estimates the e2e at about 14 min against about 33 as one database. The full run itself has still not run: it waits for the owner's yes.

🔄 *(2026-11-16)* **Who runs which level — the e2e lane** ([the-tester-writes-the-e2e-specs](#the-tester-writes-the-e2e-specs), [a-slice-is-done-after-the-testers-green](#a-slice-is-done-after-the-testers-green), [the-tester-asks-for-the-full-run](#the-tester-asks-for-the-full-run)): level 1, and level 2's Go tests, stories and race / perf, stay with the dev bot; level 2's e2e — the affected specs and the smoke set — runs in the tester's worktree as worker w1 (`san test affected --run --isolated`); the measurement, the one-line ask and level 3 move to the tester. The rule itself — cheap to expensive, the full run only when measured due and after the owner's yes — is unchanged.

🔄 *(2026-11-28)* `development.yaml`'s `e2e_test.ask_first: false` (owner) drops this yes: a full run the measurement says is due starts without asking and is reported — [e2e-runs-locally-or-on-another-pc](technical/development/workflow_decision.md#e2e-runs-locally-or-on-another-pc). `true`, or no key, keeps the ask.

✅ **Built 2026-12-09** — backlog #338, ⚠ *my spec* (a tooling gap that only makes the per-worker isolation above hold): a worker's events project outlived each batch's database, and the emulator kept pushing an earlier database's undelivered events into the next clone (#331's first run on the e2e PC: 99+ stale notifications). Before and after every Playwright batch (the after one also when a batch fails or the run is stopped), san now deletes every subscription AND topic of the batch's own `warehouse-e2e*` project with every message they hold, and the batch's `pubsub ensure` makes them again, empty — a seek to now, as first specced, is *Unimplemented* on the emulator. The topics go too because on the emulator a subscription made on a topic with retention is handed the topic's whole history: the first snapshot, which deleted only the subscriptions, replayed every earlier batch's events into the next and went red at its gate (the tester's `e2e_report/tester/20261209-200500-338-e2e-batch-drops-stale-events.md`, 41 of 48 batches stopped). `tools/san/pubsub_backlog.go`, `test_runner.go` (`runPlaywrightBatch`); by hand: [`san pubsub drop-backlog`](tools/san.md#pubsub-drop-backlog), with the load it takes off the emulator measured there; tests `tools/san/pubsub_backlog_test.go` (a message published before the drop is never delivered after it).

---

## a-file-that-fails-to-load-is-re-run-once

> Owner (Heri), in chat (2026-11-14): *"A"*, as recommended — to: the first full run on a frozen copy (3 workers, `e2e_report/runs/20261114-100420`, 23 min) had go 47 ✓, e2e 312 passed / 2 skipped / 0 failed, Storybook 2547 passed — but 11 Storybook files failed to **load** in the fresh copy (*Failed to fetch dynamically imported module*, *Cannot connect to the iframe* — the cold dependency cache re-bundling mid-run), and all 11 passed alone (34/34). A: a file that fails to load is re-run once by itself, a failed check never is, and this run becomes the first baseline; B: strict — only a run with zero failures counts.

**The verdict.**

| | |
| --- | --- |
| a load failure | a story or spec **file** that never ran a check because it failed to load (*Failed to import test file*, *Failed to fetch dynamically imported module*, *Cannot connect to the iframe*) is re-run **once, by itself**, inside the same full run; green on the re-run counts as green, and the run record names every file re-run and why |
| a failed check | a failed assertion, a timeout inside a test, or a crash after the file loaded is **never** re-run — the run is red ([the-full-e2e-waits-for-a-measured-yes](#the-full-e2e-waits-for-a-measured-yes)) |
| a second load failure | the same file failing to load again is red |
| today | the run `20261114-100420` (fingerprint `8dcc80678c5c`) is the first green baseline — every check in it passed and the 11 load-failed files passed alone; `last_green.json` moves to it |

This also settles the open point *"does a re-run of a red batch with no file changed move last_green?"* for load failures only: a batch whose checks failed still needs a whole new run. ⚠ Not built.

✅ **Built 2026-11-14** — in `san test full` and a new `san test accept-run` ([docs/tools/san.md](tools/san.md#a-file-that-fails-to-load-is-re-run-once)): a failed Storybook or e2e run is sorted per FILE by exact signatures (a story file that failed to import / to fetch a dynamic import / to reach its iframe; a story whose only error is the dynamic import; a Playwright batch stopped before any test by a load error naming its own spec) — anything else is a check failure; each load-failed file is re-run once, by itself, in the same run (a story file with vitest in the frozen copy; a spec alone, then its batch's other specs, in fresh batches on the same worker), and the run record lists every re-run, why and its result. `san test accept-run <stamp>` does the same for an ended run — now, in the live tree — and moves `last_green.json` to THAT run's fingerprint when all are green; it refuses while any check failure remains. Applied to `20261114-100420` on 2026-11-14 11:10: the 10 load-failed files and the Search story (its 15 s timeout is a CHECK failure by the rule — the log does not tie it to the re-bundle — so it was named with `--rerun` and the owner's *today* row as its recorded reason) all passed alone, 34 tests; `last_green.json` is now that run's fingerprint `8dcc80678c5c`.

✅ **Built 2026-12-05 (backlog #269 — the e2e side widened; from revamp_dev, uncommitted):** an e2e batch that exited non-zero having run NO test — its JSON report counts none, no cap hit, on an error naming no spec of it (the e2e PC's `e2e/global-setup.ts: file must export a single function.`, a global setup that threw, a web server that never started) — is re-run **once, whole**, as one fresh batch on the same worker: no check ran, so none is re-run, and stopping before any test again is red. As for a load failure, only when no batch failed a test or hit its cap; the run's summary names it (its batch row, the *Re-run once* table with kind `no-tests`, the one-line verdict), and `san test accept-run` plans such a batch of an ended run the same way. Its cause on the e2e PC — every worker reading the one Playwright transform cache another worker was rewriting — is fixed beside it: each worker its own cache (`PWTEST_CACHE_DIR`). Docs: [a batch that stopped before any test](tools/san.md#a-batch-that-stopped-before-any-test-is-re-run-once).

✅ **Fixed 2026-12-12 (backlog #406 — from revamp_dev, uncommitted):** the Storybook sort reads a COLOURED log (the e2e PC's runner) as an uncoloured one. Before, its dimmed `Test Files` line went unread, so every red run there added *no `Test Files` summary — the run did not finish* as an unattributed failure, and the project badge read as part of the file's path (`storybook (chromium)  src/…`) — a load failure read that way would have re-run a file that does not exist. Re-read with the fix, all 14 such runs (2026-11-28 → 2026-12-12) name each failed file by its path and nothing unattributed; no verdict changes (each was red on a failed check). Docs: [a file that fails to load](tools/san.md#a-file-that-fails-to-load-is-re-run-once).

✅ **Fixed 2026-12-12 (backlog #407 — from revamp_dev, uncommitted):** a check failure's *why* names what failed, not the error's class. A class printed alone on its line (`AssertionError: `, `TestingLibraryElementError: `, any `<Name>Error:`) is skipped; a jest-dom matcher line adds the expected and received values it prints; a message ending in `:` adds the element it names. Re-read with the fix: each of the 14 coloured runs above names what failed (11 read a bare class before); over all 105 local `stories.log` files, 33 of 80 FAIL lines gain their message and no load/check verdict changes. Docs: [a file that fails to load](tools/san.md#a-file-that-fails-to-load-is-re-run-once).

🔄 *(2026-12-23, owner A, revamp_dev Telegram)* **A story in a full run gets 30 s, not 15.** In two of the three full runs before (20261222-202357, 20261223-001148 → the gates of #531 and #540) ONE story ran past the 15 s cap on a busy e2e PC while nothing else runs past 9 s — a lone spike that reds the whole gate and holds every commit (*Summary › A filter leaves the cards*, *warehouse_hours 3*; each steadied after, #537 / #544, then the next spike landed on another story). A full run (`san test full`, and `san test accept-run` judging one) runs Storybook with a 30 s per-story cap; a story that hangs still fails, and the table above stands: a timeout inside a story is a failed check, never re-run. Not chosen: keep 15 s and steady each story that spikes, one card each. ✅ Built 2026-12-23 (#545): `san test full` runs Storybook with `--testTimeout=30000` — its load re-runs too — and `san test accept-run` re-runs story files the same; the run record names the cap (`story_cap_secs` in `run.json`, *Each story capped at 30 s* in `summary.md`); a builder's own story run keeps vitest's 15 s (`frontend/vitest.config.ts` sets none, a Go test keeps it so). Docs: [a story gets 30 s in a full run](tools/san.md#a-story-gets-30-s-in-a-full-run).

---

## a-dependency-bump-is-one-area

> Owner (Heri), in chat (2026-11-14): *"B"* — to: should a dependency bump (`go.mod`/`go.sum`, `package.json`/`package-lock.json`) count as a wide change? A (recommended): wide — a library upgrade can break any screen or service, so the full run is due at once; B: no, one ordinary area — only the affected specs and the smoke set run.

**The verdict.** A dependency bump is **one ordinary area** in `san test measure`; it is not on the wide-change list ([the-full-e2e-waits-for-a-measured-yes](#the-full-e2e-waits-for-a-measured-yes)). It makes the full run due only the usual ways — with 2 other areas (3+), together with a wide change, or before reporting work ready. ✅ Built 2026-11-14 — nothing to change: `san test measure` already counts these files as one area.

---

## the-full-e2e-runs-on-one-worker

> Owner (Heri), in chat (2026-11-14): *"in next, can we set 1 worker for e2e test ? so my cpu not be heavy"* — after the day's full runs on three parallel workers (backlog #51, built 2026-11-14 with N=3 measured as what the machine carries).

**The verdict.**

| | |
| --- | --- |
| default | `san test full` runs the e2e on **one** worker — the name-ordered batches on one test database (`--workers 1`), ~35 min instead of ~16–18 |
| still there | `--workers N` (up to 6) for a run the owner asks to be fast; the parallel machinery (template clone, per-worker ports and events) is kept |
| the agent | uses one worker for every full or partial e2e run, and no parallel load loops, unless the owner asks |

It sets the open point *"how many parallel workers this machine's memory carries"* of [the-full-e2e-waits-for-a-measured-yes](#the-full-e2e-waits-for-a-measured-yes) for the default: one. ✅ Built 2026-11-14 — `defaultWorkers = 1` in `tools/san/test_workers.go`; docs/tools/san.md.

---

## development-goes-on-during-a-full-run

> Owner (Heri), in chat (2026-11-14): *"can we continue development while e2e running ?"* — after [the-full-e2e-runs-on-one-worker](#the-full-e2e-runs-on-one-worker) put the one-worker run back on the shared `warehouse_test` and :8081/:5175, the database and ports a developer's own Go DB tests and smoke use.

**The verdict.** A full run is fully isolated from the live checkout, on one worker too: its Go tests on `warehouse_test_go`, its e2e as worker w1 (`warehouse_test_w1` cloned from `warehouse_test_tpl`, :8181/:5181, events `warehouse-e2e-w1`), its Storybook on its own port (6116+). While it runs the live tree may run its Go DB tests, `san test smoke` / `affected --run` and Storybook (those first two still one at a time, as they share `warehouse_test`); only a second full run is refused. ⚠ A full run copies the tree as it is — start it when the tree compiles (no half-finished edit). ✅ Built 2026-11-14 — `tools/san` (`test_full.go`, `test_workers.go`, `test_runner.go`), `frontend/vitest.config.ts` (`STORIES_BROWSER_PORT`); docs/tools/san.md *While it runs*.

---

## the-tester-writes-the-e2e-specs

> Owner (Heri), in chat (2026-11-14): *"yes, but in note, in lightweight scenario test is dev bot enough, tester is focus on e2e test and giving report to dev bot."* — on splitting the agent into a dev bot and an e2e tester bot (about 8.8 h of 43 builder hours over 6–14 Nov went to waiting on e2e runs); then *"A"*, as recommended — to: who writes the e2e specs for a new feature? A: the tester, from the business docs and the built slice — the dev bot only adds the test ids; B: the dev bot writes them with the feature, as now, and the tester only runs them and reports; C: the dev bot writes them, and the tester checks them against the business docs and adds missing cases. The whole setup that followed (this entry and the six after it) was approved with *"A"* — build it in two stages — the same day.

**The verdict.**

| | |
| --- | --- |
| the split | the **dev bot** builds and runs the light checks itself — build, vet, gofmt, typecheck, the touched Go tests and stories, race / perf when a write or a query changed; the **tester bot** owns the e2e and reports to the dev bot |
| the specs | written by the tester, from `docs/business/` and the built slice; the dev bot adds the test ids a person's actions on its screens need, never a spec |
| `frontend/e2e/` | the tester's — specs, helpers, `smoke.txt`, `affected.txt`. A helper change still makes the full run due ([the-full-e2e-waits-for-a-measured-yes](#the-full-e2e-waits-for-a-measured-yes)) |
| a new spec failing | the tester checks its spec first; only an app bug goes to the dev bot |

**What it amends:** [the-full-e2e-waits-for-a-measured-yes](#the-full-e2e-waits-for-a-measured-yes) — level 2's e2e (the affected specs and the smoke set) is the tester's, no longer the slice builder's.

✅ **Built 2026-11-16** — the bots are Hermes profiles outside the repo (`revamp_dev`, `revamp_tester`, 2026-11-14); in the repo, `san test smoke --isolated` and `san test affected --run --isolated` ([docs/tools/san.md](tools/san.md#test-smoke)) run the level-2 e2e in the tester's checkout as worker w1, never on the dev checkout's `warehouse_test`.

---

## a-slice-is-done-after-the-testers-green

> Owner (Heri), in chat (2026-11-14): *"A"*, as recommended — to: does a slice count as done before the tester's green? A: no — after its own checks pass the dev bot marks it *built, e2e pending* in the backlog and moves on; it is Done, and may be committed, only after the tester reports green, and a red result sends it back to the dev bot; B: yes — Done after the dev bot's checks, tester failures become new bug rows (faster bookkeeping, but a commit can hold a red slice); C: the dev bot waits for the tester's green before starting the next slice.

**The verdict.**

| | |
| --- | --- |
| built | the slice's backlog row reads *built, e2e pending*, with its snapshot; the dev bot starts the next slice at once |
| Done | only after the tester's green on a snapshot holding the slice — then the backlog's Done row, and the tester's new specs brought into the main folder with it |
| red | back to the dev bot, which fixes a red app bug before new work |
| a commit | still only on the owner's word — "after green" means only green slices may go into one, not that green commits by itself |

---

## the-tester-asks-for-the-full-run

> Owner (Heri), in chat (2026-11-14): *"B"*, against my recommendation — to: who asks the owner before a full run? A (recommended): the dev bot — it measures (`san test measure`) and sends the usual one-line ask in the revamp chat; after a yes it has the tester run `san test full` on a snapshot; the owner keeps talking to one bot; B: the tester asks directly — it owns the e2e, so it knows best when a run is due; the questions then come from two bots, and the tester needs a chat of its own.

**The verdict.**

| | |
| --- | --- |
| measures | the tester — `san test measure` in its own worktree, against that worktree's `e2e_report/last_green.json` |
| asks | the tester, in its own chat ([the-tester-has-its-own-telegram-bot](#the-tester-has-its-own-telegram-bot)) — the same one-line ask |
| runs | the tester — `san test full` from its worktree, one worker ([the-full-e2e-runs-on-one-worker](#the-full-e2e-runs-on-one-worker)), only after the owner's explicit yes |
| the dev bot | stops measuring and stops asking about full runs |
| unchanged | the full run waits for a measured yes ([the-full-e2e-waits-for-a-measured-yes](#the-full-e2e-waits-for-a-measured-yes)) |

✅ **Built 2026-11-16** — the worktree's `e2e_report/` was given the dev checkout's baseline once (last green `20261116-084552`); from now on a green full run moves the worktree's `last_green.json`. `san test full` refuses while a full or `--isolated` run is live in either checkout — they share the template database and `warehouse_test_w1` ([docs/tools/san.md](tools/san.md#test-full)).

🔄 *(2026-11-28)* `development.yaml`'s `e2e_test.ask_first: false` (owner) drops this yes: a full run the measurement says is due starts without asking and is reported — [e2e-runs-locally-or-on-another-pc](technical/development/workflow_decision.md#e2e-runs-locally-or-on-another-pc). `true`, or no key, keeps the ask.

---

## the-tester-works-in-its-own-worktree

> Owner (Heri), in chat (2026-11-14): *"is two bot share same workspace ?"* — then *"A"*, as recommended — to: where does the tester work? A: in its own git worktree, a second checkout (`D:/pdcgo/warehouse_revamp_e2e`), switched to the exact snapshot before each test; it writes and runs its specs there; after a green the dev bot copies the new specs into the main folder and commits them with the slice; B: in the same folder, writing only under `frontend/e2e/` — simpler, but each test needs a careful copy of exactly the snapshot, and the tester's half-written specs can be swept into a dev commit. Asked next, *"e2e need different version of backend right ? how you can handle it ?"*: each run starts the snapshot's own backend, database and UI.

**The verdict.**

| | |
| --- | --- |
| where | `D:/pdcgo/warehouse_revamp_e2e`, a worktree of this repo, detached — never a branch, never a push |
| per test | switched to the snapshot's commit; its specs are written there and saved as a ref of their own (`refs/e2e/specs/<name>`) |
| its servers | the snapshot's own: backend built from its code, `warehouse_test_w1` cloned from a template migrated from its migrations, :8181/:5181, events `warehouse-e2e-w1` — never the dev bot's `warehouse_test`, :8081/:5175 |
| the specs afterwards | brought into the main folder by the dev bot after a green, and committed with the slice on the owner's go |

✅ **Built** — the worktree 2026-11-14 (`node_modules` hard-linked, the submodule copied in); 2026-11-16 the level-2 run in it: `san test smoke --isolated` / `affected --run --isolated`, in place as worker w1 ([docs/tools/san.md](tools/san.md#test-smoke)).

---

## the-tester-listens-for-snapshots

> Owner (Heri), in chat (2026-11-14): *"so tester bot test listen new commit and run test ?"*, *"is snapshoting is fast ?"* (~10 s), *"is snapshot takes huge space ?"* (~1 MB) — then *"A"*, as recommended — to: how does the tester know there is a new snapshot? A: it listens — a check every ~5 minutes that costs nothing when there is nothing new; one test run at a time, several waiting snapshots in one run, nothing lost when a bot restarts; up to 5 minutes before testing starts, and the dev bot reads reports between slices; B: the dev bot pokes it with a background `hermes -p revamp_tester chat -q …` — two slices handed off close together would start two runs that collide unless the tester queues them.

**The verdict.**

| | |
| --- | --- |
| the hand-off | a snapshot — the dev checkout as a commit on no branch, `refs/e2e/queue/<stamp>-<slice>`, its message the hand-off note (what changed, the business rules, the test ids added, the specs likely affected) |
| the check | every 5 minutes; no model call while nothing is queued |
| several queued | snapshots are cumulative: the newest is tested, and its report covers the older ones |
| the answer | a report file in `e2e_report/tester/`; the snapshot's ref moves to `refs/e2e/done/` |
| the dev bot | reads new reports between slices |

Commits come too late to listen for: under [a-slice-is-done-after-the-testers-green](#a-slice-is-done-after-the-testers-green) a slice is committed only after the green. The disk is the mailbox — the bots never message each other, and a queued snapshot survives a power cut.

🔄 *(2026-11-28)* How the queue reads — a covered snapshot is part of a run, never *waiting*: [a-covered-snapshot-reads-as-part-of-a-run](#a-covered-snapshot-reads-as-part-of-a-run).

---

## the-tester-has-its-own-telegram-bot

> Owner (Heri), in chat (2026-11-14): *"A"*, as recommended — to: where does the tester talk to the owner (needed by [the-tester-asks-for-the-full-run](#the-tester-asks-for-the-full-run))? A: its own Telegram bot — its questions reach his phone and he answers "yes" there; he creates it with @BotFather and enters its token into the tester's profile himself, never in chat; B: a desktop Bot Chat — ready with no token, but seen only at the desktop.

**The verdict.** The tester has its own Telegram bot; the owner entered its token himself. It speaks for the full-run ask. *(Not asked — the setup's default: a routine run with nothing to ask sends nothing.)* ✅ Token in place 2026-11-14.

---

## revamp-has-its-own-dev-bot

> Owner (Heri), in chat (2026-11-14): *"what if dev bot is new too"* — then *"B"*, against my recommendation — to: A (recommended): a new `revamp_dev` takes over the EXISTING Telegram bot token — the same chat on his phone with a fresh bot behind it, and `default` becomes his general assistant on the desktop; B: a new `revamp_dev` with its own NEW Telegram bot, and `default` keeps its Telegram chat — three Telegram chats; C: keep `default` as the dev bot.

**The verdict.**

| | |
| --- | --- |
| the dev bot | a new profile, `revamp_dev`, with its own new Telegram bot — the revamp channel from the switch on |
| `default` | keeps its Telegram chat as the general assistant; it no longer builds revamp and points revamp work to `revamp_dev` |
| the chats | three: `default`, `revamp_dev`, `revamp_tester` |
| carried over | everything on disk — the backlog, the decision files, `heri.md`, the agents' shared skill; not the old chat's history |

The switch waited for the old chat's builders to finish (*"i still have active session … if i choose A, is it safe ?"* — two stages: the profiles first, the repo changes after the builders). ✅ Both profiles 2026-11-14, their tokens entered by the owner.

🔄 *(2026-11-16 12:21)* **Live** — the switch: `san test … --isolated` built, the tester's 5-minute routine resumed, `revamp_dev`'s chat the revamp channel. The first snapshot is the proof run.

---

## acceptance-testing-goes-on-top-of-the-regression-run

> Owner (Heri), in `revamp_tester`'s desktop chat (2026-11-16 15:12): *"i have docs/acceptances"*, *"it should be acceptances testing"* — the tester's checks were regression only (affected + smoke per snapshot); `docs/acceptances/` held 263 thens over 11 actions, 57 ✅, then-by-then specs for four restock actions only.
> Then *"A"*, as recommended — to: what should acceptance testing replace? A: nothing — it goes on top: every snapshot still gets its affected specs + smoke (what makes a slice Done), and the tester's main spec work becomes covering the thens of `docs/acceptances/`, one block per given + when, one step per then, with a per-then result list for the owner; B: replace the regression run with only the action's acceptance thens.

**The verdict.** Acceptance testing is added on top of the regression gate ([a-slice-is-done-after-the-testers-green](#a-slice-is-done-after-the-testers-green) is unchanged). The tester writes the acceptance specs too — they are e2e specs under [the-tester-writes-the-e2e-specs](#the-tester-writes-the-e2e-specs) (the owner asked *"who write the acceptance test code ?"* — the tester; not a new decision), and they run in every affected, smoke and full run. Its reports carry an `## Acceptance` table: one row per then, passes / fails / not built. *(Not asked — `docs/acceptances/guide.md`'s rule: a check of a then that fails on an app bug keeps `test.fail` with the report's link, so the suite stays green.)*

---

## the-tester-marks-a-then-on-the-owners-word

> Owner (Heri), in `revamp_tester`'s desktop chat (2026-11-16): *"B"*, against my recommendation — to: how do per-then results reach the owner, and who changes a then's status? A (recommended): the report's table; a Telegram line when there are new passes; the owner tells revamp_dev which thens to mark and revamp_dev edits `docs/acceptances/`; B: the same table, but the owner tells the TESTER and it edits the status itself — a new exception to its *reports only* rule.

**The verdict.** On the owner's word naming the thens, the tester edits their status itself in `docs/acceptances/` — the then's cell and that action's counts in `<big>/context.md` and `progress.md` — left uncommitted in the live tree. It is the one exception to *the tester writes only reports in the main checkout*. A status still changes only on the owner's word (`docs/acceptances/guide.md`). revamp_dev commits those edits as bookkeeping and never reverts them.

🔄 *(2026-11-20)* Widened by the owner's *"B"* — the tester now sets the statuses from its green results without his naming each then: [the-tester-sets-a-thens-status-from-its-green-results](#the-tester-sets-a-thens-status-from-its-green-results). His own word still wins.

---

## the-tester-writes-acceptance-specs-when-nothing-is-queued

> Owner (Heri), in `revamp_tester`'s desktop chat (2026-11-16): *"A"*, as recommended — to: when does the tester write the acceptance specs? A: on wakes with no snapshot queued — one given + when at a time, restock first (the owner's *"the focus is restock"*), a queued snapshot always first; each finished action gets a specs ref, the spec alone, the affected run and a report; idle wakes then cost model time and keep worker w1 busy; B: only when the owner names an action.

**The verdict.** The tester works through `e2e_report/tester/acceptance_todo.md` (restock's actions, then order's) on every wake with nothing queued; a snapshot always goes first. Each action's report has `Snapshot: none` and no backlog row; on GREEN revamp_dev brings its specs in with the report's command, on RED its app bugs go first like any tester failure. Live from 2026-11-16 15:31.

---

## the-tester-sets-a-thens-status-from-its-green-results

> Owner (Heri), in `revamp_tester`'s desktop chat (2026-11-20): *"is when youre finished running test, marked it too?"* — the tester asked: confirm or reverse [docs/acceptances/guide.md](acceptances/guide.md#status-is-per-then)'s *"The agent's own passing test does not make a then ✅ ok … stays ⬜ untested until the owner says it has been checked"*? A: confirm — ✅ stays the owner's own check, the tester reports and the owner names thens; B: reverse — the tester marks. The owner picked *"B"* (no recommendation was given either way). Relayed by the tester's note `e2e_report/tester/20261120-183000-note-tester-marks-acceptance-status.md`.

**The verdict.** revamp_tester **sets a then's status from its green test results**: ✅ when the then's check passes for every role its given names in a green run (the report linked), ❌ with its `## Errors` entry when the check fails on an app bug, 🚧 while the check is a `test.fail` for something not built — the then's cell and that action's counts in `<big>/context.md` and `progress.md`, in the main checkout, left uncommitted for revamp_dev's next commit (`critical-projects/scripts/acceptance_mark.py`, run after every green report). **The owner's own word always wins.** It widens [the-tester-marks-a-then-on-the-owners-word](#the-tester-marks-a-then-on-the-owners-word) (2026-11-16: only the thens the owner names). First applied the same day: 488 status cells over 11 files (✅ 57 → 545 · 🚧 129 → 38 · ⬜ 502 → 105 of 688 thens).

---

## frontend-speed-is-measured-by-a-dev-tool

> Owner (Heri), in `revamp_dev`'s desktop chat (2026-11-21): *"okay A"*, **as recommended** — to: *"is good idea to have bot that asses frontend speed that related state management?"* A: a measuring tool the dev bot runs, no new bot; B: the tester measures every snapshot (catches regressions automatically, but adds minutes to every run and widens its lane); C: a third bot just for frontend speed (its own profile, Telegram, cron and model cost; mostly repeats the tester's browser work).

**The verdict.** Frontend speed is MEASURED by a tool the dev bot runs — no new bot, and the tester's runs do not grow. A `san` command opens each screen in a browser and counts, per screen:

| the measure | what it catches |
| --- | --- |
| requests per page load, and the same RPC asked twice | missing caching, a screen fetching on its own |
| calls waiting on each other | a slow first paint |
| time until the page is usable | what a person feels |
| requests fired after one save | too few — a stale screen; too many — a request storm |
| re-renders while typing in a big form | `order-create`'s 31 `useState` |

It writes `audits/frontend/<screen>.md` with a baseline, as `audits/services/` holds the backend's ([test-then-audit](#test-then-audit)). It joins the dev bot's Level 2 checks for a slice that changes a screen's reads, as the race/perf tests do when a write or a query changes. It is built FIRST, so the state work ([no-global-store-every-read-is-a-query-hook](technical/frontend/context_decision.md#no-global-store-every-read-is-a-query-hook)) reports before/after numbers.

*(Not asked — follows from the lane, [the-tester-writes-the-e2e-specs](#the-tester-writes-the-e2e-specs).)* The tool lives outside `frontend/e2e/`, asserts nothing and writes no spec — a measurement, not a test — and runs on servers and a database of its own, so it collides with neither the tester's worker w1 nor the dev bot's Go DB tests. How it counts re-renders and judges "usable" is the scoping pass's to propose.

⛔ Not built — backlog #119.

✅ Built 2026-11-21 (P1) — `go run ./tools/san audit frontend` ([docs/tools/san.md](tools/san.md#audit-frontend)): its own seat (`warehouse_test_audit` cloned per run from a kept `warehouse_test_audit_tpl`, :8251/:5251, events `warehouse-audit`, `e2e_report/.frontend_audit.lock`), a seed through its own API, a cached production build served by `vite preview`, the request measures (requests per load, the same RPC asked twice, CORS pre-checks, calls waiting on each other — measured by holding each answer back —, time until usable, requests after one save) and the first baseline of ten screens in [audits/frontend/](../audits/frontend/). Re-renders while typing are P2; `--files` and the Level 2 line P3 (#124); the other screens P4.

✅ Built 2026-11-21 (#125, re-renders and typing) — `go run ./tools/san audit frontend` also counts what React re-renders while a person types ([docs/tools/san.md](tools/san.md#typing--re-renders-per-keystroke)): per field of order-create (the buyer name, the address, a line's quantity), the restock form (a line's quantity, the note) and product-edit (the name), typed twice on fresh loads in a browser context of its own, a stub React DevTools hook counts the commits and the components rendered per keystroke, the commits trailing after the typing stops, where each re-render starts, and the components rendered most — named, because the audit's build alone turns on `esbuild.keepNames` (no request count moved: a `--files` run over that config). They are COUNTs in the `--files` verdict — commits/key +1, components/key +25 %, trailing +1 reads `FIX` — judged on every typing pass. order-create's save is now the whole OrderCreate a person types, and its ProductPicker is probed with the warehouse picked first. First readings: every key re-renders the whole form — order-create 3826–4213 components a key, all from `OrderCreatePage`; the restock form 3268; product-edit 934.

✅ Built 2026-11-21 (#126, every other screen) — `go run ./tools/san audit frontend` measures **50 screens**: P1's ten and 40 daily ones ([docs/tools/san.md](tools/san.md#audit-frontend), `tools/san/audit_frontend_screens_daily.go`) — the main lists and the other screens a person works on every day, each as the role whose daily work it is (22 the seller's, 2 the warehouse crew's, 14 the warehouse owner's, 2 root's), with one save where that work has a cheap one (a note on an order, an order's next step). The seed grows through the audit's own API (`audit_frontend_seed_daily.go`: 25 orders, 25 drafts, 25 expenses, 3 found reports, an open count — 266 calls, the template rebuilt in 22 s), and the ten P1 screens read the same counts on it. Every new screen has its baseline entry in [audits/frontend/](../audits/frontend/) — counts only, taken beside the tester's isolated run; the ten P1 entries untouched — so `--files` judges a slice on any of them; a unit test holds every entry to a route `router.tsx` renders on its page directory. The routes left out, each with its reason, are in docs/tools/san.md. First readings worth a look (named, not fixed): waiting chains 7 deep on `batch-detail` and 6 on `warehouse-product`, 3 on `batches`, `found-stock`, `opname-session-detail`, `restock-warehouse`, `warehouse-order` and `analytic`; the same read twice on `orders`, `shops`, `restock-warehouse` (`UserByIDs`), `restock-selling` (`UserByIDs` ×2), `user-detail` (`UserTeams`), `batch-detail` and `warehouse-product` (`ProductPlaces`).

✅ Built 2026-12-11 (#369, ⚠ my spec — the template knows which seed it holds) — the audit's kept template `warehouse_test_audit_tpl` is one database for the machine, but its fingerprint and seed ids lived in each checkout's `e2e_report/frontend_audit/template.json`, so a card worktree could keep a template another card's audit had rebuilt and measure on that card's seed (#362's builder saw it). The state now lives ON the database (`COMMENT ON DATABASE`, written as the build's last step) and decides *kept*: a checkout keeps the template only when the database holds its own fingerprint and the seed's ids, else rebuilds it, naming what it held and which checkout built it; `template.json` is only a log ([docs/tools/san.md](tools/san.md#audit-frontend)). Proof: `TestAuditTemplateIsKeptOnlyWhenTheDatabaseHoldsThisCheckoutsSeed` (two checkouts, one template database) was red before the fix, 4 mutants killed.

✅ Built 2026-12-12 (#387, ⚠ my spec — the audit covers Aplikasi and an app's own page) — `--files` over `frontend/src/pages/apps/**` said *no audited screen*, so #367's Aplikasi list and the MCP app's page were never measured. `go run ./tools/san audit frontend` now opens **54 screens**: `apps` (`/apps`) and `app-detail` (the built-in Agen AI (MCP) app's own page, `/apps/<id>`), both as the seller (`tools/san/audit_frontend_screens_daily.go`). The seed makes no app: it reads the MCP app's id back by its key `mcp` (AppList as the selling team — app_service's migration 00003 makes it), so the address never carries a typed id; `app-detail` is usable only on the connector's page drawn (`app-detail-page` shown, holding its connector grid), never its loading or not-found state ([docs/tools/san.md](tools/san.md#audit-frontend)). First baselines in [audits/frontend/](../audits/frontend/) (each History one row): `apps` 2 screen requests (AppList, the bell) + 3 shell, no chain, no duplicate, usable 852 ms (624–5473; `e2e_report/frontend_audit/20261212-010915/`); `app-detail` 4 (AppGet, AppVersionList, AgentConnectionList, the bell) + 3 shell, chain 2 (AppGet → AgentConnectionList) in both passes, no duplicate, usable 977 ms (786–1132; `20261212-010315/`) — each kept from the tightest of its readings on a loaded PC (a reading whose passes disagreed, 1·2, was re-taken; the chain is 2 in the code: Agen saya is drawn only once AppGet names the app a connector). Proof: `--files` over `pages/apps/index.tsx` and `pages/apps/detail/ConnectorAppScreen.tsx` (`20261212-005925/`) — 2 screens judged instead of *no audited screen*, 0 counts worse, 2 unchanged. No app code. Named, not fixed: opened at its own address the connector's page still asks AppVersionList (a connector has no history — skipped only when the list read before says it is one), and Agen saya's read waits for AppGet's answer.

✅ Built 2026-12-12 (#392, ⚠ my spec — the audit covers an uploaded app's page) — #387's `app-detail` opens the built-in Agen AI (MCP) app, the CONNECTOR page; the page of an uploaded app (`pages/apps/detail/AppDetailPage.tsx`, the download page: Versi Terbaru with Unduh, Cara pakai, Riwayat Versi) was opened by no audited screen. The audit's daily seed now publishes one uploaded app as Root (`tools/san/audit_frontend_seed_daily.go`): AppCreate (shown to the warehouse and selling teams, a guide, no icon), then two versions (1.0.0, 1.1.0), each file a ~48 KiB `.zip` uploaded as the root team's APP_FILE (RequestUpload → PUT → ConfirmUpload) and named by AppVersionCreate — its id is AppCreate's own answer, never a typed one. `go run ./tools/san audit frontend` now opens **55 screens**: the third, `app-detail-upload` (`/apps/<that id>`, as the seller), is usable only on the download page drawn — `app-detail-page` `data-state="shown"` holding Unduh (`app-detail-download`) and the history's rows (`apps-history-list`), never its loading or not-found state nor the connector's page ([docs/tools/san.md](tools/san.md#audit-frontend)). The seed: **272 API calls** (265 before), printed by the template rebuild. First baseline in [audits/frontend/app-detail-upload.md](../audits/frontend/app-detail-upload.md): 3 screen requests (AppGet, AppVersionList, the bell — all in the first wave) + 3 shell, no chain, no duplicate, usable 763 ms (692–1134, cold 1439; `e2e_report/frontend_audit/20261212-061915/`). `apps` re-measured with its second row: still 2 screen requests (AppList answers every row in one read), usable 873 ms against its 852 (`20261212-062541/`). Proof: `--files frontend/src/pages/apps/detail/AppDetailPage.tsx` (`20261212-062731/`) judges 3 screens — `apps`, `app-detail`, `app-detail-upload` — 0 counts worse, 3 unchanged; `TestAuditFilesReachEveryScreenThroughItsPage` and `TestAuditPlaceholdersFillEveryScreen` pin the page → screen link and the `{upload_app}` address. No app code; nothing wasteful found on the download page (its 2 warm CORS pre-checks are every screen's).

---

## a-slice-fixes-the-speed-regression-it-caused

> Owner (Heri), in `revamp_dev`'s desktop chat (2026-11-21): *"A"*, **as recommended** — to: [audits/README.md](../audits/README.md) says audits are discussion documents whose fixes are asked for separately; when the frontend speed audit shows that a slice made a screen slower, what does the dev bot do? A: a regression in the COUNTS that the slice itself caused (an extra request, a new duplicate, a longer chain of waiting calls) is fixed in that slice before its snapshot; slower timings alone and problems that were already there are reported, never fixed unasked; B: report only — the slice goes on unchanged; C: any regression, timings included, holds the snapshot until it is fixed or the owner waives it.

**The verdict.** When [frontend-speed-is-measured-by-a-dev-tool](#frontend-speed-is-measured-by-a-dev-tool)'s Level 2 check compares a slice against the baseline:

| the change | what the dev bot does |
| --- | --- |
| a COUNT the slice made worse — requests per load, a new duplicate, a deeper waiting chain (and, once measured, renders per keystroke) | fixed in that slice, before its snapshot; the hand-off note names it |
| a TIMING worse, counts unchanged | reported in the hand-off note, not fixed — timings move with the CPU |
| a problem already in the baseline | reported, never fixed unasked — the [audits/README.md](../audits/README.md) rule stands for those |

Why counts and not timings: a count is exact on every run, so a worse count is the slice's own doing; a time is not.

⛔ Not built — backlog #124 (the Level 2 hook).

✅ Built 2026-11-21 (#124, the Level 2 hook) — `go run ./tools/san audit frontend --files a,b` ([docs/tools/san.md](tools/san.md#--files--the-level-2-line)): it measures only the audited screens the files reach (`san test affected`'s page mapping, called — the app shell and the build reach every screen, a backend file the screens whose measured requests call its RPCs), compares them with `audits/frontend/baseline.json` without writing it, and prints one summary line and a line per change: `FIX` (a count the slice made worse — the screen, the measure, before → after, the RPCs — to be fixed in the slice), `timing` (reported, not to fix), `already` (in the baseline, never fixed unasked), `better`, and `unstable` — a count that does not hold in every run of the measurement is not judged: the dependency pass runs twice, and a link a screen declares unstable (order-create's `TeamList → WarehouseReceivingStatus`) never reads as a regression. It exits 0 whenever the measurement completed *(build default)*.

---

## the-speed-audits-old-findings-are-fixed-smallest-first

> Owner (Heri), in `revamp_dev`'s desktop chat (2026-11-26): *"A"*, **as recommended** — to: the speed audit found problems that were already there, so under [a-slice-fixes-the-speed-regression-it-caused](#a-slice-fixes-the-speed-regression-it-caused) they were only reported — fix them? The findings: a keystroke re-renders the whole page (order create ~3,800–4,200 components, restock form 3,268, product edit 934); long chains of calls waiting on each other (batch detail 7 deep, warehouse product 6, six screens 3 deep); the same read sent twice a load (orders, shops, both restock lists, user detail, batch detail, warehouse product). A: fix them as ranked slices, smallest first — 1. the duplicate reads (frontend only, small), 2. the chains: run the calls side by side where the page already knows the ids; a chain that needs a new combined server call comes back to the owner as a measured question first, 3. order create's re-renders: split the page so a keystroke re-renders only its own card; the screens look the same throughout, each slice measured before and after; B: only the duplicates and order create's re-renders (frontend only), leave the chains; C: leave them, the tool keeps reporting.

**The verdict.** The audit's old findings are fixed, as ranked slices, smallest first:

| order | the slice | its limit |
| --- | --- | --- |
| 1 | the same read twice a load — `UserByIDs` (orders, shops, restock-warehouse, restock-selling ×2), `UserTeams` (user-detail), `ProductPlaces` (batch-detail, warehouse-product) — read once | frontend only |
| 2 | the waiting chains (batch-detail 7, warehouse-product 6, the 3-deep ones) — calls run side by side where the page already knows the ids | a chain that needs a NEW combined server call is not built: a measured question to the owner first |
| 3 | order create — a keystroke re-renders only its own card | the screen does not change |

Every slice keeps its screens looking the same and reports the audit's figures before → after; the audit's `FIX` rule still applies to each.

*(Not asked — the restock form's and product edit's re-renders, 3,268 and 934 components a key, were in the findings but not in A's slices: they stay reported.)*

⛔ Not built — backlog #133, #134, #135.

✅ Built 2026-11-26 (#135) — order create: a key renders only the card it is typed in. Every card, panel and dialog of `/orders/new` is its `React.memo` (`pages/order-create/components/memoCards.ts` — this page's use only, the shared components untouched), the page's own parts moved out to be memoised too (the header, the order information card, the items-or-bundles pill, the rail's header), and the page keeps their props the same between keys: the reducer's stable setters, a `useMemo` per derived value (the return map's lines keyed on WHICH products are on the order, never a quantity), a `useCallback` or `useStableHandler` (`pages/order-create/stableHandler.ts`, a latest-render handler) per handler. The form lock's fieldset renders only when the lock changes (`components/LockFieldset.tsx`): Chakra's `Fieldset.Root` hands its fields a new context on every render, which reached past every memoised card. The reducer stays the page's (no-global-store-every-read-is-a-query-hook), and what crosses cards — the totals from the lines, the credit warning, Create's held reason, the leave guard, the lock — is still derived once in the page. Kept: the screen, every test id and every behaviour; three stories pin it from React's fibers (`stories/Renders.stories.tsx`: a buyer-name key renders only the customer card, a quantity leaves the other cards alone, a draft's address text leaves the customer card still), each with a mutation check. The speed audit (`san audit frontend --files`, order-create): 0 to fix — requests 12 → 12, duplicates 0 → 0, chain 2 → 2, after the save 8 → 8; typing (commits · components a key · trailing) buyer name 1 · 3,826 → 479 · 0, address 2 · 4,213 → 866 · 0 (387 of it the address picker's own second commit, inside the card typed in), quantity 1 · 4,079 → 415 · 2.

✅ Built 2026-11-26 (#133) — the same read twice a load is read once; the screens look the same. **`UserByIDs`** (orders, shops, restock-warehouse, restock-selling ×2): a list's who filter and its rows named DIFFERENT id sets of one RPC — the seed only made them agree — so they are named by ONE read of the union now (`useScreenPeople` / `useNamedPeople` in `features/users/queries.ts`, the rules in `features/users/screenPeople.ts`: `usersByIdsQuery`, a name lookup on `referenceQuery`, sent once every part's ids are in, the last answer kept while a new union is read, never retried — as `fetchActors` never was); the who filters' hooks return ids (`useOrderCreatorIds`, `useShopPrimaryIds`, `useRestockPeopleIds`), the restock list no longer names its rows itself, and on shops and both restock lists the first rows wait for that read (they arrive named, as the restock rows always did). `useOrderCreators` stays for the analytic composer, `useTypists` alone for the pick queue. **`UserTeams`** (user-detail): the app's `retry: 1` sent a refused body (403 — the audit's seller seat) again a second later; the read no longer retries a refusal (PermissionDenied, Unauthenticated, NotFound, InvalidArgument), a read that got no answer is still asked once more. **`ProductPlaces`** (batch-detail, warehouse-product): the Adjust and Move dialogs, mounted closed beside the page, read the page's answer again — they take it as an optional `places` prop (the stock list's dialogs still read their own). Stories pin it — *People named once* (orders, shops, both restock lists), *First rows arrive named* (shops, both restock lists), *Racks read once* (batch detail, the warehouse product page — its first stories), user detail's *Refused — asked once* / *No answer — asked once more* (its first stories) — each red on the pre-slice files, with mutation checks. The speed audit (`san audit frontend --files`): duplicates 1 → 0 on orders, shops, restock-warehouse, user-detail, batch-detail and warehouse-product, 2 → 0 on restock-selling; screen requests orders 10 → 9, shops 4 → 3, restock-warehouse 11 → 10 (chain 3 → 2: the couriers no longer wait for the names), restock-selling 11 → 9, user-detail 2 → 1, batch-detail 10 → 9, warehouse-product 17 → 16 (chain 6 → 5); 0 to fix — the one `FIX` line (warehouse-products 2 → 3, a `TeamList`) was the products page drawing the catalogue's branch while the current team is still unresolved, untouched here, and did not repeat on the next measurement.

✅ Built 2026-11-26 (#134) — the waiting chains are shorter where a call waited on an answer it did not need; the screens look the same. **batch-detail** (7 → 3): BatchDetail is its own read, and what names the batch — where its product sits, the product and its owner, the supplier, who accepted it — goes out side by side after it, Riwayat the moment the batch answers; the page still draws once all of it is in (`useBatchDetail`: two queries, one answer). **warehouse-product** (5 → 2; 6 in the baseline): the product, its places, cost, ledgers and the rack codes are asked together, the owner after the product, the people after the ledgers — still one answer (`useWarehouseProduct`). **found-stock** (3 → 2): each row's people, owner and picture are read side by side once the page of requests is in, and committed with it — a row still arrives named; the owners and pictures are name lookups (`referenceQuery`, as the rack shelf's `productsNamed`). **opname-session-detail** (3 → 2): the rack filter's racks are read by the page beside the count and handed to `RackSelect` (its new optional `racks` — given, it reads none of its own). **warehouse-order** (3 → 2): the courier catalogue is asked beside the order. **analytic** (3 → 2): each service's headline goes out beside the search, and the rows' names are asked the moment the search gives the keys (`loadReport`'s `onKeys`, `useKeyNamesAhead` — only the kept lookups: shop, seller, warehouse, person, account). **shop-detail** (3 → 2): the access panel's grants are read by the page beside the shop. **rack-detail** (3 → 3): Riwayat is read by the page beside the rack (`useRackLedger`; another rack still starts on Semua, page one) — the chain left is RackStock → ProductByIds → TeamByIds: the shelf's lines and product names committed together (#120) and the owner is the product's. **batches** (3 → 3): BatchList → ProductByIds → TeamByIds — each needs the answer before it. Kept as argued: the pick page's order and shelves together, the shelf's names with its lines, the rack history's names with its rows. Not built — each needs a new combined server read, a measured question for the owner first: BatchList answering each row's owning team (ProductByIds and its hop go: 153–262 ms measured from BatchList's answer to TeamByIds', the hop itself ~4 ms on the wire), RackStock answering its lines' product names and owners (266–332 ms), BatchDetail answering its owner (23–71 ms). Stories pin each (`.storybook/holdRpc.ts` holds one answer back and sees what goes out meanwhile): *Reads side by side* (batch detail, warehouse product), *Row names read side by side* (found stock), *Racks asked with the count*, *Courier asked with the order*, *Headline asked with the search*, *Row names asked with the search*, *Grants asked with the shop*, *Riwayat asked with the rack*, *Another rack starts on Semua* — 15 mutation checks, each red. The speed audit (`san audit frontend --files`, the 50 screens the files reach): 0 to fix; screen requests, duplicates and the after-save counts unchanged on all nine.

🔄 *(2026-12-19)* **Discover's search — a key draws the whole page, the same kind of finding on a screen the audit does not open — owner A**, as recommended. Owner (Heri), `revamp_dev`'s Telegram chat: *"A"* — to: Discover redraws the whole page on every key of its search, about 170 ms a key on a fast machine, so slower phones would feel lag while typing — an app speed issue, never fixed without his OK; A: file a card — measure first, then stop the per-key redraw, with no change on screen; B: leave it. **The verdict:** backlog #483 — measured first; only the per-key redraw is stopped. *(Not asked — the other lists' search boxes, which hold their word in the page the same way, stay as they are.)*

✅ Built 2026-12-19 (#483) — Discover's search box holds what is typed (`pages/product-discover/components/DiscoverSearch.tsx`) and hands the page the word once typing pauses — the same 250 ms (`useDebounced`, moved from the page into the box); the page takes it as it took every new search before: the address, back to page one, one read (its `term` is the settled `q`). **Measured** with the speed audit's own fiber walk in the story browser (a temporary Profiler probe, never queued; Semua, 20 cards, *kopi* typed key by key, 3 runs each): a key 2 commits · ~7,300 components (every card twice: the box's change, then the address it wrote) · ~170 ms of rendering · ~217 ms from the key to its two frames → **1 commit · 30 components (the box) · ~2 ms · 33 ms**; under Chrome's CPU throttle at 3.5× (#482's calibrated level) 1.2–2.0 s a key and 3 reads a word (k or ko, kop, kopi) → **41–52 ms a key and 1 read**. **What moved in time, by the card's design** (the page takes the settled word only): the address, Hapus Filter and the phone's Filter badge follow the word when it settles, 250 ms after the last key, not at the first key; a word typed on page 3 keeps page 3 on screen until it settles and then opens page 1 of its answer (before, the first key showed the unfiltered page 1 while the word was still being typed). Under the probe the address lands ~2.1 s after the last key (the router's own render of the page, after the read's). Below `lg` the strip is drawn with the box (`DiscoverSearchBar` — FilterBar finds its search by type); the filter groups in its sheet are not. A word the page sets itself — Hapus Filter, Back — shows in the box at once. Kept: the screen, every test id and i18n key, the reads. Pinned by `stories/Renders.stories.tsx` (a desktop's keys render the box alone — not the page, a card, the panel, its groups, the chips or the pager; a phone's the strip and the box; the word is one read and the address takes it whole) and *Nothing matches* (Hapus Filter empties the box) — three mutants red: the box wired straight to the page again (the page as it was), the pause dropped, a word from the page not shown. The speed audit: Discover is not an audited screen — nothing to compare.

---

## a-chains-server-read-waits-for-a-frontend-probe

> Owner (Heri), in `revamp_dev`'s desktop chat (2026-11-26): *"A"*, **as recommended** — to: #134 left three chains only a new combined server read could shorten — P1 the batch list also returns each row's owning team (150–260 ms measured), P2 the rack shelf's stock read also returns product names and owners (270–330 ms), P3 batch detail also returns its product's owner (20–70 ms); those waits are almost all screen rendering between answers, the call itself 2–5 ms on the network. A: a measure-only probe first, with no server change — the frontend asks for the owners in the same step as the products, so no render sits between them, measured on the batch list and rack detail; a new server read only comes back to the owner if that falls short; B: build P1 and P2 as new server reads now (proto and Go changes, a read across services, performance tests); C: leave them.

**The verdict.** No new combined server read for now. The frontend starts each dependent read (the owners' `TeamByIds`) from inside the step that learns its ids (the products' answer), so no render sits between the two answers — measured with `san audit frontend` before → after on the batch list, rack detail and batch detail. Kept only where the measured span falls; reverted otherwise, with the numbers. P1–P3 as server reads come back to the owner only if the probe falls short, with its figures.

It follows [the-speed-audits-old-findings-are-fixed-smallest-first](#the-speed-audits-old-findings-are-fixed-smallest-first)'s limit (*a chain that needs a NEW combined server call … a measured question to the owner first*).

⛔ Not built — backlog #138.

✅ Built 2026-11-26 (#138) — **rack detail: kept.** The shelf's owners' `TeamByIds` starts inside the shelf's own read the moment its `ProductByIds` answers (`startShelfTeams` in `features/racks/queries.ts`: a `prefetchQuery` of `useShelfTeams`' own `teamsByIdsQuery` entry — the same key, `referenceQuery` window and retries — never awaited), so the lines and their product names still commit together exactly when they did (#120), the team names after on the honest `Team #<id>`, and the hook joins the read already out. The speed audit (`san audit frontend --screen`, 4 runs before and 4 after, each beside a live e2e run — counts only, so the figures are the runs' request start/end times, warm medians): chain depth 3 → 3 (`TeamByIds` still needs the products' answer), duplicates 0 → 0, screen requests 7 → 7, after the save 5 → 5; RackStock's start → TeamByIds' answer 327 → 236 ms (cold 468 → 313); the products' answer → the owners' request 252 → 174 ms (cold 180 → 64). What is left of that hop is not the shelf's: the main thread busy with the page's own rendering (≈ 100–210 ms) — every answer landing in it waits, Riwayat's names too — and the owners' request now leaves the moment it ends (1–2 ms before Riwayat's names; before, 95–120 ms after them: the shelf's own commit). Story *Owners asked with the names* (`pages/rack-detail/stories/Shelf.stories.tsx`: `TeamByIds` is asked before any shelf row is on the page; with its answer held the rows draw named, each team on `Team #<id>`; asked once) — red on the pre-slice file and on 3 mutation checks (never started, the lines waiting for it, another key). **Batch list and batch detail: not built — nothing to start earlier.** Their owners' `TeamByIds` already leaves from inside the very function that receives the products' answer (`useWarehouseBatches`; `useBatchDetail`'s read around the batch), with no render between: a prefetch would go out at the same instant, and taking the owners out of the rows' answer would change when the rows draw and how fresh the owners are. Measured on the unchanged code, before → after: batches — the products' answer → the owners' request 52 → 54 ms (main-thread time inside that one function), BatchList's answer → TeamByIds' answer 206 → 194 ms (what P1 would remove; its ProductByIds alone leaves 108–232 ms after BatchList answers, the same main thread), span 261 → 261 ms; batch detail — 6 → 4 ms, BatchDetail's answer → TeamByIds' answer 58 → 51 ms (P3), span 103 → 118 ms (noise). `san audit frontend --files` (the 14 screens the changed files reach): 0 to fix.

🔄 *(2026-11-26)* **The probe's result, and the owner's answer** — owner (Heri), `revamp_dev`'s desktop chat: *"A"*, as recommended — to: after #138 (rack detail kept: first request → owners' answer 327 → 236 ms; the batch list and batch detail already sent the owners' read the moment the products answered), build the combined server reads? What was left: P1 batch list ~190 ms from BatchList's answer to the owners' answer, most of it the page drawing before ProductByIds is even asked (108–232 ms), which a server read would not remove — only the owners' column could show sooner; P2 rack shelf 236 ms after the probe, 100–210 ms of it page drawing; P3 batch detail ~50 ms in all. A: don't build them, record the figures and close; B: build P1 only; C: build all three. **The verdict:** the server reads P1–P3 are not built; this question is closed with these figures (`D:/hermes/profiles/revamp_dev/cache/scratch/s138/report.md`). What is left of those waits is page render time, not the wire.

---

## the-e2e-specs-sit-in-the-acceptances-folders

> Owner (Heri), in `default`'s desktop chat (2026-11-28): *"lets discuss about e2e test code"*, then *"readability and folder structure"*, then *"A"*, **as recommended** — to: the folder layout of `frontend/e2e/`? Today one flat folder holds 197 specs, 15 helper files, the three run lists and the fixtures, under three naming styles (104 `<feature>_<role>_wants_to_<action>`, 50 sentences `the_…`, 43 older names such as `orders`, `bundles`), and the specs do not follow the 8 feature folders of `docs/acceptances/`. A: folders that match `docs/acceptances` (`e2e/inventory/`, `e2e/settlement/`…, plus `e2e/shared/` for the helpers), with one naming style everywhere, `<feature>_<role>_wants_to_<action>` — it costs a `san` change (`san` reads only `frontend/e2e/*.spec.ts`), a check of the ~20 specs named to sort after `orders.spec.ts` / `statement.spec.ts` (specs run in file-name order, and folders change it), the move, and one full run; B: stay flat and rename only — every file gets its feature prefix so related specs sort side by side; no `san` folder change, but the run lists and reports are renamed, still one full run; C: keep the files where they are and improve only what is inside them (titles, opening comments, long tests, copied helpers).

**The verdict.**

| | |
| --- | --- |
| folders | `frontend/e2e/<big feature>/` — the 8 of `docs/acceptances/`: analytic, balance, financial_account, inventory, product, settlement, supplier, teams |
| helpers | `frontend/e2e/shared/` — the 15 helper files |
| names | one style for every spec: `<feature>_<role>_wants_to_<action>.spec.ts` — the 93 in another style are renamed |
| what it takes | `san` reads the specs in the folders first, the ~20 sort-after specs are checked, then the move — proven by one full run |

*(Not asked — the build's defaults:)* `<feature>` is the acceptance's small-feature file, so `inventory/order.md`'s cancel lives in `e2e/inventory/order_selling_wants_to_cancel.spec.ts` and a folder's specs sort by small feature; a spec covering several WHENs takes its main one's name; the few specs no acceptance folder holds (sign-in, profile, language) go in `e2e/app/`; the run lists (`smoke.txt`, `affected.txt`, `coupled.txt`) stay at the root of `e2e/` and name `<folder>/<file>`; the fixtures stay in `e2e/fixtures/`. The move is the tester's ([the-tester-writes-the-e2e-specs](#the-tester-writes-the-e2e-specs) — `frontend/e2e/` is its), one pass while no snapshot is queued; as an e2e helper change it makes the full run due ([the-full-e2e-waits-for-a-measured-yes](#the-full-e2e-waits-for-a-measured-yes)).

*(Still under discussion, not decided here: the helpers copied inside specs, the test titles, the opening comments, the long tests.)*

⛔ Not built — backlog #161, #162.

🔄 *(2026-11-28)* The copied helpers — decided next: [a-helper-lives-once-in-e2e-shared](#a-helper-lives-once-in-e2e-shared).

🔄 *(2026-11-28)* Titles, opening comments, `orders.spec.ts` — decided next: [a-spec-reads-as-its-report-and-orders-spec-is-split](#a-spec-reads-as-its-report-and-orders-spec-is-split).

🔄 *(2026-11-28)* The fixed sleeps — decided last, the discussion closed: [a-wait-for-nothing-is-one-shared-helper](#a-wait-for-nothing-is-one-shared-helper).

✅ Built 2026-11-28 (#161, P1 — `san` only: every `san test` part lists `frontend/e2e/**/*.spec.ts`, each spec keyed by its path under `e2e/` (`inventory/order_selling_wants_to_cancel.spec.ts`; a flat one stays `orders.spec.ts`); the helpers are read at the root and in `e2e/shared/`, each import resolved from its own folder; `smoke.txt` / `affected.txt` / `coupled.txt` name `<folder>/<file>` (a line naming a moved spec by its old path is refused with the new one; a spec in `shared/` or `fixtures/` is refused); batches in Playwright's folder order, `orders.spec.ts` alone and the restock family by file name in any folder; the flat tree plans and traces byte for byte as before — [the e2e layout](tools/san.md#the-e2e-layout-san-test-reads); the move is #162)

---

## a-helper-lives-once-in-e2e-shared

> Owner (Heri), in `default`'s desktop chat (2026-11-28): *"A"*, **as recommended** — to: where do the helpers copied into each spec go? Opening a spec, the reader passes 113 lines on average before the first test (one spec in ten 353 or more), mostly a long comment and copied helper code: `useTeam` sits word for word in 51 specs, `login` in 30 identical copies (46 in all, 10 variants), `call` in 15 identical copies (54 in all, 14 variants); each spec's own `seed` differs every time, so it stays in its spec. A: into `e2e/shared/` during the #162 move — identical copies become one shared helper, copies that drifted apart are compared and merged only where they really do the same thing, new specs import from `shared/` instead of copying; it rides #162's full run, no extra run; B: only new specs use the shared helpers, the old copies stay; C: keep copying as today. Either way the existing rule stays: a later change to a shared helper still makes the full run due.

**The verdict.**

| | |
| --- | --- |
| identical copies | one helper in `frontend/e2e/shared/`, every spec importing it |
| copies that drifted | compared; merged only where they do the same thing — a copy that does something else stays in its spec, under a name that says what |
| a spec's own ground (`seed`) | stays in its spec |
| new specs | import from `shared/`, never copy |
| when | in the same pass as the folder move ([the-e2e-specs-sit-in-the-acceptances-folders](#the-e2e-specs-sit-in-the-acceptances-folders)), proven by its one full run |

A later change to a shared helper still makes the full run due — [the-full-e2e-waits-for-a-measured-yes](#the-full-e2e-waits-for-a-measured-yes), unchanged.

⛔ Not built — backlog #162.

---

## a-spec-reads-as-its-report-and-orders-spec-is-split

> Owner (Heri), in `default`'s desktop chat (2026-11-28): *"B"* — to: the titles and opening comments inside the specs? 421 of 918 titles are built in a loop (one test per role, `` `${r.given} record expense` ``), 212 of them with a named constant the report spells out and the file does not (`${C6}`); the opening comment runs 26 lines at the median, 53 for one spec in ten, 87 at most, much of it *how each then is read* above all the code; long tests are already split into named steps (`test.step` ×1,195 in 130 specs), only 17 past 150 lines; `orders.spec.ts` is one serial chain of 29 tests in 2,026 lines, each building on the one before, which is why `san` runs it alone. A (recommended): in the #162 pass, no extra full run — each constant's text written into the title so a report title can be searched straight to its test (the per-role loop stays), the opening comment a short header (what the spec covers + a link to its acceptance file), each *how it is read* paragraph moved down above the step it explains, `orders.spec.ts` left as it is; B: A, plus splitting `orders.spec.ts` into independent specs that each set up their own data, as `restock.spec.ts` was split — a bigger pass, and its run-alone rule goes away; C: leave titles and comments as they are.

**The verdict.**

| | |
| --- | --- |
| a title | holds its own words — no named constant in it; a report title searched in the folder finds its test. The per-role loop stays (`${r.given}` is the role) |
| the opening comment | a short header: what the spec covers, and a link to its acceptance file |
| *how a then is read* | above the step that reads it, not at the top |
| `orders.spec.ts` | split into independent specs, each seeding its own ground in `beforeAll` (as `restock.spec.ts` was, #51), each proven alone; the run-alone rule for it (`aloneSpecs` in `tools/san/test_runner.go`) goes |

*(Not asked — the build's defaults:)* each of the 29 tests goes to the folder and name of its own WHEN (the label to `inventory/`, the settlement report to `settlement/`, the analytic counts to `analytic/` …); a test no longer needed as a step for the next is kept as a test, none dropped — only its `setup:` steps become each spec's own ground; the ~10 specs named to sort after `orders.spec.ts` are re-checked, and where the sort no longer matters it is no longer needed; it rides the same full run as #162.

⛔ Not built — backlog #162, #163.

✅ Built 2026-12-04 (#265, the `orders.spec.ts` row's last clause only — the split itself is the tester's, #163): `aloneSpecs` is gone from `tools/san` — `planBatches`, a worker's batches and the smoke batches put no spec alone any more, the restock family still runs together; the plan's printed lines, the `--run` flag's usage and [docs/tools/san.md](tools/san.md) say so.

---

## a-wait-for-nothing-is-one-shared-helper

> Owner (Heri), in `default`'s desktop chat (2026-11-28): *"A"*, **as recommended** — to: how are the e2e's fixed sleeps (`waitForTimeout`, 15: 14 in specs, 1 in a helper) handled? 10 prove that nothing happened — a disabled button pressed sends nothing, no money posted — by waiting 0.5–3 s, a few five times over 10 s: under heavy load a late event landing after the wait lets the test pass while the app is wrong, and there is no signal to wait on, so the wait is the usual way; 2 are clock waits (1.1 s, 1.5 s) so two records get different seconds for a newest-first or date-range check — needed; 3 are plain UI waits (calendar paging, after closing a tab) that can wait for what should appear instead. Together a few minutes at most of the 3h22m run. (Flakes are rare — 2 in the last 40 tester reports, both a slow page or toast, green alone — plus backlog #54.) A: in the #162 pass — the 3 UI waits become waits for what should appear, the 10 *nothing happened* waits use one shared helper in `shared/` with one documented length, the 2 clock waits stay, nothing in the backend; B: A, plus a test-only backend signal for *every event has been delivered*, so the *nothing happened* checks wait on it instead of a fixed time — dev-bot work; C: leave the sleeps as they are.

**The verdict.**

| | |
| --- | --- |
| a UI wait (3) | waits for what should appear — the calendar's month, the page's URL — never a fixed time |
| *nothing happened* (10) | one helper in `frontend/e2e/shared/`, one documented length, its name saying what it proves; no spec writes its own `waitForTimeout` for it |
| a clock wait (2) | stays — two records need different seconds — with a comment saying so |
| the backend | unchanged: no *every event delivered* signal |

*(Not asked — the build's default:)* the helper's length is the longest the specs use today (10 s of repeated reads), so no check becomes weaker than it is.

*(Context, not a choice: of the 13 expected failures (`test.fail`), 2 are app bugs already built (#157, #158 — they pass once that snapshot is green), 2 are broken-unit acceptance rows decided not to be built, 9 are acceptance rows that disagree with a business decision — fixed in the acceptance files, not the e2e code; the tester names each in its reports.)*

This closes the e2e-code discussion (readability, folders, helpers, reliability): #162 waits only for #161.

⛔ Not built — backlog #162.

---

## a-covered-snapshot-reads-as-part-of-a-run

> Owner (Heri), in `default`'s desktop chat (2026-11-28): *"i clarify test queue flow work, is it 1 queued, 1 run test, 2 queued, 3 queued, 1 test finish, 2 run test, 2 test finish, 3 run test, 3 test finish. is that true ?"* — answered: one run at a time, but the newest queued snapshot is tested and covers the older ones ([the-tester-listens-for-snapshots](#the-tester-listens-for-snapshots)); then *"what about 1 queued, 1 running, 2 queued, 3 queued, 1 finish, 2 stale & delete, 3 running. ?"* — answered: that is today's flow except that 2 is not deleted: it stays queued until 3's report and then moves to `refs/e2e/done/` with it, because its ref carries its hand-off note (the tester writes 2's checks from it) and its backlog row names it; then *"A"*, **as recommended** — to: A: keep the flow, fix the display — a covered snapshot reads as part of a run, not *waiting*; B: move 2 to `done/` the moment 3 starts, marked *covered by 3*; C: delete 2 (his version).

**The verdict.** The flow is unchanged. A queued snapshot reads as one of:

| state | what it means |
| --- | --- |
| 🔄 testing | the run under way is on it |
| ↳ in this run | older than the one being tested — covered by that run's report |
| ⏳ next | the newest queued — tested when the current run ends |
| ↳ next run | older than *next* — covered by its run |

Never *waiting* alone. Both bots' status replies use these words.

✅ Built 2026-11-28 — `critical-projects/scripts/e2e_snapshot.py --list` prints the queue in these states (the run is the worktree's snapshot while `.busy` is newer than the boot; `--list --raw` keeps the old ref list), and the e2e lane's status recipe reads them (`references/revamp-e2e-lane.md`).

---

## san-test-keeps-one-html-report-the-last-runs

> Owner (Heri), in revamp_tester's desktop chat (2026-11-28 ~14:45): *"can we add html report ?"* — asked: A one HTML report per run (merged from its batches) · B one per batch · C only when something fails — answer, none of them: *"im just need one report, no need per run, it taking much space"*; a moment later: *"can report add to san, so san test report-html"*. (Relayed by the tester's note `e2e_report/tester/20261128-144500-note-one-html-report.md`.)

**The verdict.** `san test` keeps **one** Playwright HTML report — the last run's, whichever run and whoever ran it — and every run replaces it.

| | |
| --- | --- |
| every run | smoke, `affected --run`, `full`, `accept-run`, local and on the e2e PC: each batch adds the blob reporter beside today's `--reporter=line,json`, its blob in the run folder for the run's length only |
| at the run's end | `npx playwright merge-reports --reporter html` of that run's blobs into `e2e_report/html.new/`, then swapped for `e2e_report/html/` — a run killed mid-way leaves the last good report, never half of one; the blobs deleted; nothing kept per run. A remote run merges on the PC and copies it back with the rest |
| what it holds | failed tests' trace and video (`retain-on-failure`, as today); a green run's report stays small; `run.txt` beside it — run id, kind, commit, when, green or red |
| where | ONE place for the repo: the main checkout's `e2e_report/html/` (gitignored already); the tester's worktree finds it as it finds `development.yaml` — the tester's reading of *"one report"*, the owner may correct it |
| `san test report-html` | prints `run.txt`, serves the report (`playwright show-report` — the trace viewer needs http) and opens the browser; no report yet → says so; `--port` and nothing else. `docs/tools/san.md` names it |

✅ Built 2026-11-28 (#165, `san` only: every batch of smoke, `affected --run`, `full` and `accept-run` — live tree, `--isolated`, parallel workers, the e2e PC — runs `--reporter=line,json,blob`, its blob `blob/<batch>.zip` in the run's folder through `PLAYWRIGHT_BLOB_OUTPUT_FILE` (the installed 1.61.1's `…_OUTPUT_DIR` empties its folder first); at the run's end `merge-reports --reporter html` into the MAIN checkout's `e2e_report/html.new/` with `run.txt`, swapped in whole under `e2e_report/html.lock` (the later swap wins), the blobs deleted; a failed or incomplete merge, an interrupted run or one with no blob keeps the last good report with a `⚠` line, the run's verdict unchanged; a run on the e2e PC merges there and its `html/` is copied back and swapped in here; `san test report-html [--port N]` prints `run.txt` and serves it — [test report-html](tools/san.md#test-report-html). The first real merged report is the tester's first run on the snapshot)

---

## the-cheapest-test-proves-a-then

> Owner (Heri), in revamp_tester's desktop chat (2026-11-30 ~16:00): *"lets talk about acceptance test that contain selling:all and similar of that, that contain multiple role"* · *"in test, there is priority right ? from lower cost to high cost like e2e"* · *"in that case we just check all role can open the report. instead create all in e2e … take one sample role in e2e test. and the rest we can ensure by integration and unittest right ?"* · *"i focused before creating scenario, we think how achive lower effort test than write all in e2e test"* — then **"A"**, as recommended, to: A the ladder goes into `docs/acceptances/guide.md`, the writer of a given picks the level, the tester flags any e2e row a cheaper level can prove before writing its spec; B the tester proposes the test type of every new then (against guide.md's *"the agent never fills it in"*). Recorded by revamp_dev from the tester's note `e2e_report/tester/20261130-160000-note-cheapest-test-level.md`.

**The verdict.** Each acceptance then is checked at the **cheapest level that can prove it**, chosen when the scenario is written — [the-full-e2e-waits-for-a-measured-yes](#the-full-e2e-waits-for-a-measured-yes)'s *cheap to expensive* applied to acceptances:

| level | what it proves | roles |
| --- | --- | --- |
| `unittest` | one RPC's rule — a figure, a list, a refusal, who may call it (its `request_policy`; the pattern: `expense_v1/metric_search_test.go` `policyRoles`) | every role the given names |
| `integration` | another service's event | every role |
| e2e (for now) | how one screen draws its data — a `story` test_type was asked, **not decided** | — |
| `e2e` | only the whole wire: the menu, the screen on the real API, a flow across pages | **one sample role**, plus its own given for a role whose screen differs |

| | |
| --- | --- |
| who picks | the writer of a given, in its `test_type` cell; the tester flags any e2e row a cheaper level can prove before writing its spec |
| who writes what | `unittest` / `integration` rows are revamp_dev's Go tests; `e2e` rows the tester's specs |
| the rule's text | `docs/acceptances/guide.md` [the-cheapest-test-proves-a-then](acceptances/guide.md#the-cheapest-test-proves-a-then) (the tester's) |
| why, measured | 580 of the 605 e2e givens name more than one role (1688 role tests where one each is 580); in the 30 Nov full run they took 5.3 h of 6.5 h of e2e — one sample role each keeps 1.5 h (~3.8 h, 59 % less per full run); 119 of their thens read as permissions and move to `unittest` |
| open | who re-splits the 580 existing givens — the owner's next question, not yet asked |

🔄 *(2026-12-13, owner A in revamp_dev's Telegram chat)* Asked at last: the 3.8 h is from 30 Nov, when e2e alone took 6.5 h; a full run now takes ~1 h on the e2e PC's 6 workers (20261213-094042: 1h1m, e2e 1368). **Measure first** — the tester measures, from existing run data, what the multi-role givens cost in today's run (wall time, not a test-time sum) and the work a split takes; revamp_dev brings the re-split back only if the saving is worth it (card *Measure what the multi-role e2e checks cost in today's full run, before any re-split*).

🔄 *(2026-12-13, owner A on #444's number)* The premise is gone: the 580 givens were re-split in the docs on 30 Nov–2 Dec (0 multi-role e2e givens at HEAD) and no Go test is owed. What was left is the tester's cut of 44 inventory specs still running each check once per role (407 copies → 150 givens) — ~13.5 min off every full run (61 → ~48 min; e2e_report/tester/20261213-195320-444-note-multi-role-e2e-cost.md). **The tester cuts them to one sample role per given (scenario A)**, keeping regression tests and any test whose cheaper row is still ⬜; whole tests proven only by cheaper ✅ rows stay (scenario B, ≤ 17 min, was not chosen). *Who re-splits* is closed.

---

## the-settlement-lists-order-ref-read-is-the-baseline

> Owner (Heri), in `revamp_dev`'s desktop chat (2026-12-07): *"A"*, **as recommended** — to: the speed audit run for
> #289 flags two COUNT lines on `/settlement` (requests 3 → 4, waiting chain 1 → 2, `SettlementService`'s
> `OrderRefsByIds`), which no slice of that day caused — the order-reference read came with commit 4d5708ee
> (2026-12-02), after the 2026-11-21 baseline. A: accept it and make it the screen's new baseline · B: build a faster
> way to load the order refs.

**The verdict.** The `/settlement` list's order-reference read is accepted as it is. The screen's audit baseline is
re-measured with it (`go run ./tools/san audit frontend --screen settlement --baseline`), so a later slice is compared
against 4 requests and a chain of 2, and these two lines stop showing as FIX. Under
[a-slice-fixes-the-speed-regression-it-caused](#a-slice-fixes-the-speed-regression-it-caused) a count already in the
baseline is reported, never fixed unasked — this moves it there by the owner's word, not by a slice's.

✅ **Built 2026-12-07** — `go run ./tools/san audit frontend --screen settlement --baseline` (18:03): `audits/frontend/settlement.md` and the screen's entry in `baseline.json` now read 7 requests (shell 3 · screen 4), no duplicate, chain 2 (OrderSettlementList → OrderRefsByIds), usable 460 ms (451–489); every other screen's baseline untouched.

---

## the-speed-baseline-takes-eight-screens-decided-reads

> Owner (Heri), in `revamp_dev`'s Telegram chat (2026-12-08): *"A"*, **as recommended** — to: the speed audit's
> baseline (2026-11-22) predates later slices, so #318's `--files` run (`e2e_report/frontend_audit/20261208-201214/`)
> flags COUNT lines no slice of that day caused. Eight screens make one request more each, every one a decided
> feature's read with no duplicate — `ProductTagList` (products 8 → 9, warehouse-products 2 → 3, inventory 3 → 4,
> product-detail), `ProductDerivedList` + `ProductLogList` (product-detail 7 → 10), `ShipmentTrackingGet` (order-detail
> 8 → 9, #229), `RestockRequestNoteList` (restock-selling-detail 7 → 8, restock-warehouse-detail 6 → 7, restock-accept
> 8 → 9). Order create's waiting chain went 2 → 4 (WarehouseReceivingStatus → TeamList → TeamDetail → ShopList).
> A: re-take the eight screens' baseline, accepting their reads; order create stays as it is and gets its own card to
> shorten the chain · B: re-take all nine, order create as it is now · C: leave the baseline.

**The verdict.** The eight screens' baseline is re-measured with their reads (`go run ./tools/san audit frontend
--screen <s> --baseline` per screen, on a quiet machine): products, product-detail, order-detail, restock-selling-detail,
restock-warehouse-detail, restock-accept, warehouse-products, inventory — every other screen's baseline untouched, as
[the-settlement-lists-order-ref-read-is-the-baseline](#the-settlement-lists-order-ref-read-is-the-baseline) did for one.
Order create's chain is NOT accepted: its baseline stays, so it keeps showing as FIX, and a slice shortens it under
[the-speed-audits-old-findings-are-fixed-smallest-first](#the-speed-audits-old-findings-are-fixed-smallest-first)'s
limit (calls run side by side where the page already knows the ids; a chain that needs a NEW combined server read is a
measured question to the owner first).

⛔ Not built — backlog #320 (the eight screens' baseline), #321 (order create's chain).

✅ **Built 2026-12-08** (#320) — `go run ./tools/san audit frontend --screen products,product-detail,order-detail,restock-selling-detail,restock-warehouse-detail,restock-accept,warehouse-products,inventory --baseline` (20:48), then product-detail (20:56) and order-detail (21:14) re-taken alone: in the first run one of product-detail's two dependency passes read a 7-deep chain beside a 2, and order-detail's reference load was a slow one, which hid its wait on `OrderDetail` (chain 1·1) — either reading as the baseline would have let a deeper chain pass unjudged. The eight `audits/frontend/<screen>.md` and their `baseline.json` entries now hold exactly the decided reads and nothing else moved: products 9 screen requests, product-detail 10, order-detail 9 (`ShipmentTrackingGet` in `OrderDetail`'s wave), restock-selling-detail 8, restock-warehouse-detail 7, restock-accept 9, warehouse-products 3, inventory 4; no duplicate; every chain 2 in both passes, as before; all eight are now quiet 5-warm-load readings (the 2026-11-21 ones were one noisy load each). Every other screen's entry is untouched — order-create's stays, #314's order-drafts and the settlement entry are kept. Proof: `--files frontend/src/features/products/queries.ts` (`e2e_report/frontend_audit/20261208-211508/`) — 19 screens, 0 counts worse, no line for any of the eight. #321 (order create's chain) is still not built.

✅ **Measured 2026-12-08** (#321) — **nothing to build: order create's chain is 2, the baseline's, and no slice lengthened it** — the 4 was one noisy reading. `go run ./tools/san audit frontend --files frontend/src/pages/order-create/index.tsx` on the current tree (`e2e_report/frontend_audit/20261208-213519/`): requests 12 → 12, duplicates 0 → 0, chain 2 → 2 (`TeamList → WarehouseReceivingStatus`, the same in both dependency passes), 0 counts worse — as the runs at 17:55, 20:58 and 21:15 read it too (`20261208-175545`, `-205842`, `-211508`). The 20:12 run (`20261208-201214`) ran beside full run `20261208-195136`'s local Go and Storybook steps: its two passes disagreed (4·3) and its links are impossible — the warehouses' `TeamList` (started 489 ms) "waited on" `WarehouseReceivingStatus` (started 584 ms); every request moved together whenever one of a run of consecutive targets was held (pass 1 the last three, pass 2 the first two) — whole loads slowed by the machine, not a call waiting on an answer. The chain that is left is the page's real one: the warehouse picker's options (mounted hidden) each read `WarehouseClosedNote`'s receiving state once the warehouse list answers — it never waits on `TeamDetail`'s default. One step shorter would need the receiving state inside the team list's answer — a new combined server read, not asked for: the baseline is 2. Nothing changed in the code or on the screen.

🔄 *(2026-12-08)* **The per-warehouse receiving-state reads stay as they are — owner B** (against the recommendation).
Owner (Heri), `revamp_dev`'s Telegram chat: *"Q #324 B"* — to: *on the new-order page the warehouse picker asks
whether each warehouse is open for receiving one call per warehouse (`WarehouseClosedNote` per option,
`WarehouseReceivingStatus` with `warehouseIds: [one id]`), although the RPC takes a batch — a team with 5 warehouses
sends 5 calls. An old finding, so fixed only on your word. A (recommended): one call for every warehouse, the screen the
same · B: leave it.* **The verdict:** left as it is; the old finding stays reported under
[a-slice-fixes-the-speed-regression-it-caused](#a-slice-fixes-the-speed-regression-it-caused) and is never fixed
unasked. Backlog #324 is closed unbuilt.

🔄 **2026-12-08** (backlog #322) — **warehouse-order-detail gets its FIRST baseline; nothing is accepted over an old one.** The warehouse crew's own order page (`/outbound/warehouse-orders/{id}/detail`, `pages/warehouse-order-detail`, put in the audit by #255) had no entry in `audits/frontend/baseline.json`, so `--files` printed *no base* for it and judged nothing. Taken alone on a quiet machine — `go run ./tools/san audit frontend --screen warehouse-order-detail --baseline` (`e2e_report/frontend_audit/20261208-214236/`; the live full run, `20261208-210956`, ran wholly on the e2e PC; 0 *SLOW SQL >= 200ms* in the audit's api.log): 9 screen requests (+2 shell), no duplicate, chain 3 in both dependency passes (`OrderDetail → StockPickLocations →` ShopByIds · TeamByIds · UserByIDs · ProductByIds), usable 476 ms (466–485, 5 warm), 4 requests after its save (OrderNoteCreate). Only that entry was added — every other screen's is byte-for-byte the one before. Proof: `--files frontend/src/pages/warehouse-order-detail/index.tsx` (`20261208-214503/`) now judges it — 0 counts worse, chain 3 again in both passes, listed *already there* (reported, never fixed unasked). The chain is the pick page's shared read (`usePickOrder`: the order and its shelves committed as one answer, kept as argued in #134); this page's names and pictures wait on that answer though they need only the order's ids — reported to the chat as a gap, nothing built here.

✅ **Built 2026-12-08** (backlog #323, ⚠ my spec — it makes the re-take rule above hold: a baseline re-taken beside a busy machine must not carry a chain the page does not have) — **the speed audit stops reading a slow load as a dependency.** Nothing waits on an answer that has not come: a held load that moves a request by half the hold although that request started before the held answer arrived was slow as a whole. The driver (`frontend/scripts/speed-audit/deps.mjs` `heldMoves`, read by event order — a held request's own Playwright timing counts the hold twice) re-runs such a load up to twice, at most one pass's worth a screen, prints *slow load — re-run*, and keeps only the possible links of a load that stays slow; Go (`chainFromDeps`, `waitedPossible`) never follows a link whose request started before that answer in the reference load, so old `results.json` read the same way. The summary line and the screen's md name what was set aside (`· slow loads: N held load(s) re-run, M impossible link(s) dropped`). Proof: `TestAuditChainDropsTheLinksOfASlowHeldLoad` — run `20261208-201214`'s order create (4·3, 25 impossible links) now reads 2·2, run `20261208-213519` reads exactly its `measures.json` (chain `TeamList → WarehouseReceivingStatus`, 2·2, the same waves); order create live on a quiet machine 2·2 with nothing set aside (`20261208-220846`), and with 15 of 16 cores kept busy 9 held loads re-run, 31 links dropped, still 2·2 (`20261208-221340`). Over every run on disk the Go rule lowered 82 of 1,459 screen readings (all with impossible links) and changed no other. Baselines untouched. [docs/tools/san.md](tools/san.md#a-slow-held-load-is-not-a-dependency).

🔄 *(2026-12-09)* **Warehouse order detail's names stop waiting on the shelves — owner A**, as recommended. Owner
(Heri), `revamp_dev`'s Telegram chat: *"A"* — to: *#322's first baseline of the warehouse order detail page (9
requests, chain 3, usable 476 ms) shows ShopByIds, TeamByIds, UserByIDs and ProductByIds starting only after
`usePickOrder`'s StockPickLocations, though they need only the order's ids; started the moment OrderDetail answers, the
page opens ~80–100 ms sooner, chain 3 → 2, the screen the same (as #134 did for batch-detail). An old finding, so fixed
only on your word. A (recommended): fix it · B: leave it, as with #324.* **The verdict:** built under
[the-speed-audits-old-findings-are-fixed-smallest-first](#the-speed-audits-old-findings-are-fixed-smallest-first)'s
2nd slice and its limit (frontend only; a chain that needs a NEW combined server read is a measured question first),
the audit's figures before → after, the screen unchanged. Backlog #325.

✅ **Built 2026-12-09** (backlog #325) — **the warehouse's order page asks what names the order the moment the order answers, beside its shelves.** `usePickOrder` (`frontend/src/features/picking/queries.ts`) still reads the order and its shelves in ONE query function and commits them together — the page draws once both are in, as #134 kept it — but publishes the order, the moment `OrderDetail` answers, into an entry of its own (`orderAheadKey`: `["orders", warehouse, { pickAhead }]`, observed with `skipToken`, so it asks nothing and an invalidation re-asks nothing there — never a second `OrderDetail`), and returns it as `ahead`; the page (`frontend/src/pages/warehouse-order-detail/index.tsx`) asks the shop, the selling team, the people and the products' pictures from `ahead`. Nothing on the screen changes; no test id moved. The speed audit, `go run ./tools/san audit frontend --files frontend/src/pages/warehouse-order-detail/index.tsx,frontend/src/features/picking/queries.ts` (`e2e_report/frontend_audit/20261209-012228/`, a quiet machine — the tester's full run `20261209-011346` ran wholly on the e2e PC; 0 *SLOW SQL* in its api.log), against #322's baseline (`20261208-214236`): warehouse-order-detail chain 3·3 → 2·2 (`OrderDetail →` StockPickLocations · ShopByIds · TeamByIds · UserByIDs · ProductByIds, side by side), screen requests 9 → 9, duplicates 0 → 0, after its save 4 → 4 (the same four RPCs), usable 476 ms (466–485) → 386 ms (368–400), cold 1,078 → 882 ms; 0 counts worse on the 3 screens the files reach (warehouse-orders and warehouse-order unchanged). The baseline is not re-taken. Story *Names asked with the shelves* (`pages/warehouse-order-detail/stories/Sections.stories.tsx`: with `StockPickLocations` held, ShopByIds, TeamByIds, UserByIDs and ProductByIds are asked while the page is still its loading shape; released, the page draws whole and `OrderDetail` was asked once) — red on 4 mutation checks (the names read from the committed order, no publish, a second `OrderDetail` for the names, the page drawn by halves).

🔄 *(2026-12-09)* **The pick page's shop names and the order detail's unused scan-code read — owner A**, as recommended. Owner (Heri), `revamp_dev`'s desktop chat: *"A"* — to: *Should I fix #328 and #329? #328 lets the pick page show its shop names without waiting for the shelves to load. #329 drops a request on the warehouse order detail page whose result nothing shows anymore. Both screens look the same afterwards. A (recommended): yes, fix both, measuring before and after · B: leave them.* (both found by #325's builder, `e2e_report/frontend_audit/20261209-012228/`). **The verdict:** both built under [the-speed-audits-old-findings-are-fixed-smallest-first](#the-speed-audits-old-findings-are-fixed-smallest-first)'s limit (frontend only; a read that needs a NEW combined server call is a measured question first) — #328: the pick page's ShopByIds starts once the pick lines answer (chain OrderPickLines → StockPickLocations → ShopByIds shortened, as #325 did); #329: ProductCodesByIds is no longer asked where no screen reads the codes (the pick page and Pindai untuk Kemas checked first — a screen that still shows them keeps its read). The audit's figures before → after, the screens unchanged. Backlog #328, #329.

✅ **Built 2026-12-09** (backlog #328) — **the pick page's pictures go out with its racks, and it asks no shop at all.** ⚠ *my spec, against the verdict's wording* — the 🔄 above reads *the pick page's ShopByIds starts once the pick lines answer*, on the question's premise that the page shows its shop names; it shows none: since [checked-orders-are-marked-picked](technical/frontend/warehouse_order_pick_decision.md#checked-orders-are-marked-picked) an order there reads its id, its AWB and whether it is fulfilled (story *The orders* pins *no shop name*), so the ShopByIds read fed two fields nothing drew. It is no longer asked — as #329 in the same answer drops a read whose result nothing shows — and `BulkPickOrder` loses `shopName` / `marketplace` (`frontend/src/features/picking/bulkPick.ts`, `bulkPickAnswerOf` takes no shops). The one lookup still queued behind the racks was the products' pictures (ProductByIds — absent from the audit's reading only because its seeded order is not Dikonfirmasi): `useBulkPick` (`frontend/src/features/picking/queries.ts`) still reads the lines and their racks in ONE query function and commits them together — the page draws once both are in, as #134 kept it — but publishes the lines, the moment `OrderPickLines` answers, into an entry of its own (`bulkPickAheadKey`: `["orders", warehouse, { bulkPickAhead }]`, observed with `skipToken`, as #325's `orderAheadKey` — never a second `OrderPickLines`) and returns `{ query, ahead }`; the page (`frontend/src/pages/warehouse-order-pick/index.tsx`) asks the pictures of the Dikonfirmasi orders' products from `ahead` (the ids sorted in the key, so the committed answer asks nothing again). Nothing on the screen changes; no test id moved. The speed audit on a quiet machine (0 *SLOW SQL*), warehouse-order — before `go run ./tools/san audit frontend --screen warehouse-order` (`e2e_report/frontend_audit/20261209-112426/`), after `--files frontend/src/pages/warehouse-order-pick/index.tsx,frontend/src/features/picking/queries.ts,frontend/src/features/picking/bulkPick.ts` (`20261209-113138/`): screen requests 4 → 3 (ShopByIds gone), duplicates 0 → 0, chain 3·3 → 2·2 (`OrderPickLines → StockPickLocations`), usable 332 ms (322–351) → 284 ms (278–304), cold 851 → 758 ms; 0 counts worse on the 3 screens the files reach (warehouse-order-detail keeps #325's 2, warehouse-orders unchanged). The baseline is not re-taken. Story *Pictures asked with the racks* (`pages/warehouse-order-pick/stories/Products.stories.tsx`: with `StockPickLocations` held, ProductByIds is asked for 301, 302, 303 while the page is still its loading shape; released, the page draws whole, `OrderPickLines` and ProductByIds asked once each, ShopByIds never) — red on 5 mutation checks (the pictures from the committed lines, no publish, ShopByIds asked again, a second `OrderPickLines` for `ahead`, the page drawn by halves), sources restored byte for byte.

✅ **Built 2026-12-09** (backlog #329) — **the warehouse's order page no longer asks the scan codes nothing reads.** `usePickOrder` (`frontend/src/features/picking/queries.ts`) — read by the order's own page alone (`pages/warehouse-order-detail`) — asked `ProductCodesByIds` for a Dikonfirmasi order beside `StockPickLocations` and handed it back as `codes`, which nothing read since that page lost its item scan (hfrada's 688b32d2, [the-pick-scan-lists-orders-for-the-pick-page](technical/frontend/warehouse_order_list_decision.md#the-pick-scan-lists-orders-for-the-pick-page)). Checked first, as the verdict asks: the pick page keeps its read (`useBulkPick` → `usePickCounts`, backlog #152), the custom shipment's pick page keeps its own (`features/customShipment/queries.ts` → `ItemScan`), and Pindai untuk Kemas reads no codes — it lists orders for the pick page. The order page's read is now `OrderDetail`, then `StockPickLocations` alone, committed together as before. Nothing on the screen changes; no test id moved. The speed audit — `go run ./tools/san audit frontend --files frontend/src/features/picking/queries.ts,frontend/src/features/orders/tags/tagQueries.ts` (`e2e_report/frontend_audit/20261209-114906/`, 0 *SLOW SQL*), against the same screen's reading on the tree just before (#328's after run, `20261209-113138/`): warehouse-order-detail screen requests 9 → 9, duplicates 0 → 0, chain 2·2 → 2·2, usable 400 ms (371–434) → 414 ms (378–418), within the noise; 0 counts worse on the 5 screens the files reach. The audit's seeded order is not Dikonfirmasi, so its reading never held `ProductCodesByIds` (as with #328's ProductByIds): the gain is one request fewer on every Dikonfirmasi order's page (one per 200 products), which story *No scan codes asked* proves (`pages/warehouse-order-detail/stories/Sections.stories.tsx`: order 103, Dikonfirmasi, drawn with its rack, `StockPickLocations` asked once, `ProductCodesByIds` never) — red on 2 mutation checks (the read put back after the shelves, and beside them), the source restored byte for byte. The baseline is not re-taken.

🔄 **2026-12-09** (backlog #330) — **the pick page's baseline is re-taken: the old one described another page; nothing is accepted over a valid old one.** The `warehouse-order` entry of `audits/frontend/baseline.json` (2026-11-21, P4, one noisy load) measured the page as it was then — `pages/pick-order` at `/warehouse-orders/{id}`: `OrderDetail` · `OrderTagList` → `StockPickLocations` → `ShipmentChannelList`, 4 screen requests, chain 3, its save `OrderStatusChange`. hfrada's move of every route under its menu group (8fa28d5f, [a-route-follows-its-menu-group](technical/frontend/context_decision.md#a-route-follows-its-menu-group)) and the pick page's rework ([the-pick-page-takes-any-number-of-orders](technical/frontend/warehouse_order_pick_decision.md#the-pick-page-takes-any-number-of-orders)) made the screen `pages/warehouse-order-pick` at `/outbound/warehouse-orders/{id}`, so `--files` judged it against RPCs it never asks (#328's verdict: *requests 4 → 3 · RPCs OrderDetail ×0, OrderTagList ×0, ShipmentChannelList ×0*). Re-taken alone after #328's green (`e2e_report/tester/20261209-114100-328-pick-page-pictures-ahead-no-shop-read.md`; the tester's full run `20261209-115558` ran wholly on the e2e PC; 0 *SLOW SQL >= 200ms* in the audit's api.log): `go run ./tools/san audit frontend --screen warehouse-order --baseline` (`e2e_report/frontend_audit/20261209-121949/`) — 3 screen requests (+2 shell: `OrderPickLines` and `RackList` at once, then `StockPickLocations`), no duplicate, chain 2 in both dependency passes (`OrderPickLines → StockPickLocations`), usable 287 ms (272–338, 5 warm), cold 803 ms, no save measured (the seeded order is placed; the crew's write is measured on warehouse-order-detail). It reads as #328's after run did (`20261209-113138`: 3 requests, chain 2·2, usable 284 ms), so the base holds no read #328's audit had not judged. A run two minutes earlier (`20261209-121744`) read the same counts, but its times spread (287–427 ms) while another project's `go build` ran; it was set aside and the baseline restored from a copy before the re-take, so History holds one 2026-12-09 row (its *change* cell reads *no change past a threshold*: the tool names only moves for the worse). Only that entry changed — every other screen's is identical to the copy saved before the run. The live tree's other uncommitted work (the notification prototype's shell parts, #332) asks nothing while no provider is mounted, and none of it is in the request list. Proof: `--files frontend/src/pages/warehouse-order-pick/index.tsx` (`20261209-122030/`) — warehouse-order and warehouse-orders both *unchanged*, 0 counts worse (warehouse-order 3 → 3, chain 2 → 2). No app code.

🔄 **2026-12-10** (backlog #347) — **the speed baseline counts the bell's unread read on every screen; only decided reads go in.** The bell's count is read on every screen by decision ([the-bell-is-a-teams-notification-feed](business/notification/context_decision.md#the-bell-is-a-teams-notification-feed), its *freshness* row), so every `--files` run since #333 printed `FIX … NotificationUnreadCount ×1` (#333's own run `20261209-195901`: 46 FIX lines over 51 screens — none on the six that had lost a duplicate since the baseline, which hid the +1). Re-taken after #333's green (`e2e_report/tester/20261210-113958-334-333-338-push-bell-drop-topics.md`) on a tree holding #344 as well (snapshot f9ed5cd7; #344 green in `e2e_report/tester/20261210-155518-340-344-tracing-browser-resi-other-team.md`): `go run ./tools/san audit frontend --screen <49 screens> --baseline` (`e2e_report/frontend_audit/20261210-151117/`), then every screen whose reading was not clean restored and re-taken (`20261210-155915/`, `20261210-162240/`), each keeping a reading whose five warm loads agree on every count and whose two dependency passes read the same depth — slow loads read product-detail and warehouse-orders 1 in one pass, batch-detail 2·1, found-stock 1·1, financial-accounts 2·1 and opname-session-detail 1·2, each against a chain it has (2, 2, 3, 2, 2, 2) — so every History holds one 2026-12-10 row. **47 screens re-taken; what moved against their old entries:** each +1 screen request, `NotificationUnreadCount` (home's only read: chain 0 → 1); restock-edit also +1 `RestockReceiptHeldByOtherTeam` (#344's decided resi check, asked beside `RestockRequestList`, chain 2·2). Every other move is an earlier slice's, read *better* when it was built and never re-taken since: duplicates gone — `UserByIDs` on shops and restock-selling, `UserTeams` on user-detail, `ProductPlaces` on batch-detail (#133), `WarehouseInfoDetail` on warehouse-edit (#122); chains shorter — analytic 3 → 2, batch-detail 7 → 3, found-stock, opname-session-detail and shop-detail 3 → 2 (#134), warehouse-order-detail 3 → 2 (#325), user-detail and warehouse-edit 2 → 1 with their duplicates; after the save, restock-edit 12 → 11 (`UserByIDs` −2, already *better* in #333's run; #344's check +1), order-create 8 → 9 and product-edit 9 → 10 — the page each save opens now reads its decided `ShipmentTrackingGet` / `ProductTagList`, accepted on order-detail and product-detail in [the-speed-baseline-takes-eight-screens-decided-reads](#the-speed-baseline-takes-eight-screens-decided-reads); order-create's chain stays 2·2, as #321 measured. Nothing else moved: no new duplicate, no chain longer, every count the same in all five warm loads. **Four screens keep their old entry, byte for byte:** custom-shipments-selling (+1 `CustomShipmentTagList`) and warehouse-product (+1 `ProductTagsByIds`) also ask a decided tag feature's read the baseline predates ([custom-shipments-have-their-own-tag-list](business/custom_shipments/context_decision.md#custom-shipments-have-their-own-tag-list), [products-have-their-own-tag-list](business/product/context_decision.md#products-have-their-own-tag-list)) — accepting those into the baseline is the owner's word, as it was for the eight screens; orders and restock-warehouse ask an extra `TeamList` in some loads — the selling side's read sent while the current team is still unresolved (`SellerOrders`' team names, enabled while `current` is null; `RestockRoute` drawing the selling page until the team resolves): a race, not a decided read, so it goes into no baseline. The timings were taken beside other cards' Go tests on the one Postgres (651, 468 and 46 *SLOW SQL >= 200ms* lines in the three runs' api.log) and another project's runs: the usable times read high and four screens still spread past 30 % of their median (batch-detail 45 %, financial-accounts 46 %, opname-session-detail 51 %, restock-edit 66 % — its resi check goes out 1.4–2.3 s into the load) — timings are reported, never fixed; the counts and chains are what a slice is judged on. Every slice queued after f9ed5cd7 (#346, #307, #248, #335, #350) changes no audited screen's reads (their notes). No app code.

✅ **Built 2026-12-10** (backlog #351) — **the order list and the restock pages choose their screen only once the team is known: the race #347 kept out of the baseline is gone.** `ByTeamType` (`frontend/src/features/team/ByTeamType.tsx`) draws nothing until `useTeam().ready`, then the warehouse's element or the other one — the rule `ProductsPage` and `StockForward` already follow (#136). `RestockRoute` and `RestockDetailRoute` (`frontend/src/router.tsx`) and `OrdersPage` (`frontend/src/pages/orders/index.tsx`) go through it, so no screen mounts with no team: `SellerOrders`' Tim-column `TeamList` (enabled while `current` was null), the buying side's warehouse-lens `TeamList` and its *pick a team* line under a warehouse, both detail pages' *pick a team* line. The routes stay in router.tsx, so `san test affected`'s route reader still maps `/inbound/restock` and its detail to both pages (`TestAuditScreenTableMatchesTheApp`, `TestParseRoutes` pass). Stories *Team known late* in `pages/orders/SellerOrderList.stories.tsx` (a selling team, a warehouse), `pages/restock-warehouse/stories/TeamKnownLate.stories.tsx` and `pages/restock-warehouse-detail/stories/TeamKnownLate.stories.tsx` (a warehouse, a selling team): the memberships held (`holdRpc`), nothing is drawn or asked meanwhile; a mutant dropping the wait turns all six red. **Re-taken:** `go run ./tools/san audit frontend --screen orders,restock-warehouse --baseline` (`e2e_report/frontend_audit/20261210-172305/`) — counts agree across the five warm loads, and the cold load sends the same: orders 13 requests in every load, `TeamList` ×1 (the warehouse filter's, warehouses only) and never the Tim column's; restock-warehouse 15 in every load, `TeamList` ×2 (every team's names, the selling-team filter) and never the warehouse lens. What moved against their 2026-11-21 entries is what #347 listed for the re-taken screens: +1 `NotificationUnreadCount` (decided), the `UserByIDs` duplicate gone on both, restock-warehouse's chain 3 → 2 — earlier slices', read better and never re-taken. The other screens the two routes draw — restock-selling, restock-selling-detail, restock-warehouse-detail — measured against their entries (`20261210-172956/`): nothing moved. Every other route renders the element it did (router.tsx's diff is these two route bodies and one import), so no `--files` run over router.tsx (every audited screen). A `san test full` and a partial e2e run were live on this PC meanwhile: timings recorded, not judged.

✅ **Built 2026-12-10** (backlog #352, ⚠ my spec — it makes #351's rule hold on every route that picks its screen by team type) — **the incoming transfers and both custom shipment pages choose their screen only once the team is known too.** `InboundTransferRoute` (`/inbound/transfer`), `CustomShipmentRoute` (`/outbound/custom-shipments`) and `CustomShipmentDetailRoute` (`/outbound/custom-shipments/:shipmentId`) in `frontend/src/router.tsx` go through `ByTeamType` (#351) instead of reading `useTeam().current` alone, so under a warehouse the selling side no longer mounts for a beat with no team: the transfer list's *Pick a team to see its transfers.* and the custom shipments' *Custom shipments are created by a selling team.* (list and parcel page) never flash before the warehouse's screen. Unproven as a read: those selling pages send nothing without a team (their reads wait on `teamId`), so the harm was the line alone. Every route that branches on the team type now waits for `ready` (`OutboundTransferRoute`, `WarehouseTransferDetailRoute`, `LegacyTransferForward`, `ProductsRoute`, `WarehouseProductsRoute` already did). The routes stay in router.tsx, so `san test affected`'s route reader still maps each path to both pages (`TestParseRoutes`, `TestAuditScreenTableMatchesTheApp`, `TestAuditFilesReachEveryScreenThroughItsPage`, `TestAffectedFinder` pass). Stories *Team known late* — `pages/warehouse-transfer-warehouse/stories/TeamKnownLate.stories.tsx`, `pages/custom-shipments/stories/TeamKnownLate.stories.tsx`, `pages/custom-shipment-pick/stories/TeamKnownLate.stories.tsx` (a warehouse, a selling team each): the memberships held (`holdRpc`), neither page draws — not the other side's line — and nothing of the transfers or parcels is asked meanwhile; then the right page, asked as that team only; a mutant dropping the wait turns all six red. **Measured:** `go run ./tools/san audit frontend --screen transfers-selling,custom-shipments-selling` (`e2e_report/frontend_audit/20261210-175923/`; the audit has no warehouse-side or detail screen on these paths) — counts agree across the cold and five warm loads; transfers-selling 6 requests, exactly its entry; custom-shipments-selling 7, its 2026-11-21 entry +1 `CustomShipmentTagList` and +1 `NotificationUnreadCount` — the two decided reads #347 left out of that kept entry, nothing of this slice. Chain 1 on both. No app test id or text changed.

---

## three-screens-decided-reads-join-the-baseline

> Owner (Heri), in `revamp_dev`'s desktop chat (2026-12-11): *"A"*, **as recommended** — to: the speed audit
> (`e2e_report/frontend_audit/20261211-123610/`, #353's and #357's `--files` runs) flags three COUNT lines no slice of
> that day caused, each a decided feature's read: the product page 11 → 12 (`TeamByIds`, the owning team for the
> *Produk riset* switch, #343) — usable ~0.85 s, faster than its old 1.43 s; Pengiriman khusus (selling) 2 → 4
> (`CustomShipmentTagList`, the tag filter's list, and `NotificationUnreadCount`, the Notifikasi count) — 0.51 → 0.54 s,
> within normal variation; the warehouse product page 17 → 18 (`ProductTagsByIds` and `NotificationUnreadCount`) —
> 0.48 → 0.68 s marked noise by the tool, its chain 6 → 2 and its duplicate gone. A: accept them and re-measure these
> three screens' records · B: make the extra calls faster first, a card per screen · C: leave the records.

**The verdict.** The three screens' reads are accepted as they are. Their baseline entries are re-taken with them
(`go run ./tools/san audit frontend --screen <s> --baseline` for `product-detail`, `custom-shipments-selling`,
`warehouse-product`, on a quiet machine), so later slices compare against 12 / 4 / 18 screen requests and these lines
stop showing as FIX — the same move as
[the-settlement-lists-order-ref-read-is-the-baseline](#the-settlement-lists-order-ref-read-is-the-baseline) and
[the-speed-baseline-takes-eight-screens-decided-reads](#the-speed-baseline-takes-eight-screens-decided-reads). Done
inside backlog #362's whole re-take; a screen whose requests GREW beyond these three is still reported, not baked in.

⛔ **Not built** — backlog #362.

✅ **Built 2026-12-11** (backlog #362) — **the three screens' decided reads are in the baseline: product-detail 12, custom-shipments-selling 4, warehouse-product 18 screen requests; every other screen re-taken with nothing grown, and the Notifikasi page audited.** `go run ./tools/san audit frontend --baseline` over all 52 screens (`e2e_report/frontend_audit/20261211-150016/`, 35 min, no full run live, 128 *SLOW SQL >= 200ms* lines), then the 16 screens whose five warm loads spread past 30 % of their median restored (`audit_restore_entry.py`) and re-taken alone (`20261211-153851/`), keeping per screen the tighter of its two readings — batches, found-stock and warehouse-order-detail from the first (batches' second read its two dependency passes 2·3 with one 8.5 s load) — so every History holds one 2026-12-11 row. **What moved against the previous entries:** product-detail 11 → 12 (`TeamByIds`), custom-shipments-selling 2 → 4 (`CustomShipmentTagList`, `NotificationUnreadCount`), warehouse-product 17 → 18 (`ProductTagsByIds`, `NotificationUnreadCount`; `ProductPlaces` 2 → 1 — its duplicate gone — and its chain 6 → 2) — exactly the three accepted reads. Every other screen keeps the same requests per method, no duplicate, the same chain depth in both passes and the same after-save count; two name another parent for the same depth-2 wait (product-detail's second wave waits on `ProductDetail` and `CategoryList`, liability-detail's `UserByIDs` on `LiabilityLogList` and `LiabilityPaymentList`, in both passes with no impossible link — the chain names the later of the two). **New screen `notifications`** (`/notifications` as the seller, #353's page): 2 screen requests (`NotificationList`, `NotificationUnreadCount`) + 3 shell, chain 1, usable 533 ms (452–635) — its first entry; the audit seed now waits for the selling team's 30 notifications (one per accepted restock) so the page opens on a full first 20. Still spread past 30 % after the re-take (timings are reported, never fixed — the counts and chains are what a slice is judged on): warehouse-orders 67 %, batches 42 %, user-detail 40 %, restock-edit 36 %, orders, found-stock and notifications 34 %, warehouse-order-detail 33 %, warehouse-edit 32 %. Proof: `--files` over the four pages (`20261211-155914/`) — 6 screens, 0 counts worse, 0 timing, 6 unchanged: the three FIX lines are gone and `notifications` is judged instead of *no base*. No app code.

🔄 *(2026-12-11, owner A)* **The drafts page's seventh read joins it too.** `order-drafts` loads with **7** requests, not 6, since #376: the shop picker is the order list's own (`ShopSelect` `asFilter`, the decision [the-drafts-list-searches-and-filters-by-shop](technical/frontend/order_draft_decision.md#the-drafts-list-searches-and-filters-by-shop)), which reads the closed shops as well, and the rows' shop names reuse its two reads. The baseline takes 7 (backlog #380 re-takes that one screen).

✅ **Built 2026-12-11** (backlog #380) — **the drafts page's baseline takes its seventh read: `order-drafts` 7 screen requests (+3 shell).** `go run ./tools/san audit frontend --screen order-drafts --baseline` (`e2e_report/frontend_audit/20261211-202933/`, no full run live), compared with the entry it replaces (#362's, 6): requests per method the same except `ShopList` 1 → 2 — the shop picker's open and closed reads, both in the first wave — no duplicate, the chain still 2 deep in both dependency passes (`ShipmentChannelList` and `UserByIDs` each wait on `OrderDraftList`; `audit_deps.py`: 0 impossible links), counts agreeing across the 5 warm loads; usable 1278 ms median (944–1321, spread 29.5 %) against 1291 ms. Nothing else moved, so nothing else is baked in. The warm CORS pre-checks read 2 (was 1): both are the browser trace export (`/v1/traces`) at the start of the first warm load, not a Connect call — reported, not a screen read. The run shared the machine with other cards' Storybook and Go checks (15 *SLOW SQL >= 200ms* lines, a 2 s `count(*)` on `shops`), so its cold load (2284 ms) and timings are loose; the counts are not.

🔄 *(2026-12-12, owner A)* **Terima: measure the typing on the real build, then a key redraws only its own line.** Asked in revamp_dev's Telegram chat — an OLD speed finding, so never fixed unasked under [a-slice-fixes-the-speed-regression-it-caused](#a-slice-fixes-the-speed-regression-it-caused): *"Terima's typing lag: the whole page redraws on every key you type, about 0.7 s per key in a count in the test browser. Your real build is faster, but it hasn't been measured there yet. A (recommended): measure it on the real build first. If typing lags there, make each key redraw only its own line, as on Create Order (#135). If it doesn't, stop and report. B: leave it as is."* — he answered **A**. Found by #414: Terima (`pages/restock-accept/index.tsx`) holds every line's draft and the charge in page state, so each input event redraws every line card (~230–370 ms a key in a note, ~720 ms in a count, profiled in the dev story browser); the speed audit's restock-accept baseline never measured typing. The screen looks the same either way. Backlog #421 (card t_bc3d4983).

✅ **Built 2026-12-12** (backlog #421) — **Terima: a key draws only the line it is typed in — 13,054 → 835 components a key, ~0.4 s → ~40 ms on the real build.** Measured FIRST on the production build (`go run ./tools/san audit frontend --screen restock-accept`, its typing pass — the restock-accept screen now types into a line's count and its missing units' note, and opens the seed's **8-line** open restock instead of the 2-line one, so the typing is measured on a box of several lines): every key committed once and drew **13,054** components (a count) / **13,095** (a note) — every line card, each with its closed expiry calendar (~114 date cells) and its rack picker — at **~350–430 ms a key** of main-thread work (keydown → React's commit, median per pass; ~390–470 ms to the two frames after it), so it lagged and the fix was built. The page keeps its state (no-global-store-every-read-is-a-query-hook); its parts are memoised for this page only (`pages/restock-accept/components/memoCards.ts`: the line cards, the box's stat cards, the summary, the charge — the Order Create #135 pattern) and the page keeps their props the same between keys: ONE draft object for every untouched line, each line's worked-out state cached by its item, draft and landed price, one `update` per line made once, the put-away suggestions grouped once per answer, the charge's kept slip made once. Inside the line typed in, its expiry calendar is memoised too (`components/memoFields.ts`, with a stable `onChange`) — it was most of what that line still drew. ⚠ my spec: the expiry's *n hari lagi* and its calendar's today read the clock, so the line cards and the expiry take the page's `today` (Jakarta's, read every render) and draw again on the first key after midnight, as they did before. The screen, every test id and every behaviour are unchanged. **After, on the same build and machine, back to back:** still 1 commit a key; **835** components (a count) / **803** (a note); **~28–48 ms a key** of work (~65–81 ms to the two frames — two frames alone are ~33 ms); a quieter minute read 22–30 ms. Before → after runs: `e2e_report/frontend_audit/20261212-223944/` → `20261212-224308/` (the baseline). The baseline's restock-accept entry is re-taken with it (`--baseline`, no full run live): 10 screen requests (+4 shell), no duplicate, chain 2 — the same as before; usable 1483 ms median (1459–1509) against 1017 ms on the old 2-line restock — the 8 lines drawn, not the code: the old code on the same 8-line restock read 2328 ms. Pinned by `pages/restock-accept/stories/Renders.stories.tsx` (a count key draws its line and the stat cards; a note key its line alone; the charge's note key the charge alone — read from React's fibers, as Order Create's), each of its 11 mutants caught (the memo off the line card, the calendar, the charge, the summary or the stat cards; a fresh untouched draft, `update`, worked-out state, suggestions or slip per key; an inline `onChange`).

🔄 *(2026-12-12, owner A)* **Terima Retur too: measure the typing on the real build, then a key redraws only its own line.** Asked in revamp_dev's Telegram chat after #421 — an OLD speed finding, so never fixed unasked under [a-slice-fixes-the-speed-regression-it-caused](#a-slice-fixes-the-speed-regression-it-caused): *"Terima Retur keeps every line's input in one place, the same way Terima did, so typing there probably lags too. It hasn't been measured. A (recommended): measure on the real build first, fix only if typing lags. B: leave it."* He asked whether it changes the layout — no: the screen, its fields and test ids stay the same, only what a key redraws changes — then answered **A**. Terima Retur (`pages/order-return-accept/index.tsx`) holds every line's draft in page state like Terima before #421. Backlog #431 (card t_69c789e1).

✅ **Built 2026-12-13** (backlog #431) — **Terima Retur: a key draws only the line it is typed in — ~4,500 → 245–733 components a key, ~0.1–0.2 s → ~10–20 ms on the real build.** Measured FIRST on the production build: the speed audit had no Terima Retur screen and its seed no return, so `go run ./tools/san audit frontend` gained one — the seed places a **returned parcel** (an order of 8 lines, 6 units each, walked to the courier by the warehouse and claimed back by the seller, this warehouse the selling team's return warehouse; never accepted) and the new `return-accept` screen types into a line's broken count, that line's note (once 1 is broken) and the courier's note ([docs/tools/san.md](tools/san.md#typing--re-renders-per-keystroke)); Retur's `returns` list now draws that row (its baseline re-taken: 5 → 8 screen requests — the row's names, not code). Every key committed once and drew **4,452** components (broken) / **4,697** (line note) / **4,667** (courier note) — every line card with its rack picker's items, the summary, the order's info and the courier's card — at **~90–180 ms a key** of main-thread work on a quiet machine (keydown → React's commit, median per pass; ~115–215 ms to the two frames after it; ~190–300 ms on a busy one), so it lagged and the fix was built. The page keeps its state (no-global-store-every-read-is-a-query-hook); its parts are memoised for this page only (`pages/order-return-accept/components/memoCards.ts`: the line cards, the summary on top, the order's info, the courier's card — Terima's #421 pattern), the courier's card moved unchanged out of the page into `components/ReturnCourierCard.tsx` so it can be, and the page keeps their props the same between keys: ONE draft object for every untouched line, each line's worked-out state cached by its item and draft, one `update` per line made once, the totals and the seller kept while their values stay; the courier's card takes the page's state setters. The confirm's figures needed nothing: the closed dialog draws no content. The screen, every test id and every behaviour are unchanged. **After, on the same build and machine, back to back on a quiet machine** (`e2e_report/frontend_audit/20261213-083830` before → `20261213-083341` after, the baseline): still 1 commit a key; **491** components (broken — the line and the summary) / **733** (line note — the line alone, its rack picker included) / **245** (courier note — the courier's card and the page's header); **~13 / ~20 / ~8 ms a key** of work against 130–181 / 127–130 / 91–96 before (~33–49 ms to the two frames — two frames alone are ~33 ms — against 116–216); a busy machine read ~36 / ~46 / ~18 against 237–302. The baseline's `return-accept` entry is new (`--baseline`, no full run live): 7 screen requests (+4 shell), no duplicate, chain 2 (OrderDetail → the products, racks and names), usable 864 ms median (848–948; the old code 1231 ms) — and `returns`' entry is re-taken for the seed's row: 8 screen requests (+4), chain 2 (OrderList → the row's names), usable 715 ms. The other screens reading orders (orders, warehouse-orders, home, statement, liability-list, settlement) ask the same as their baselines on the new seed (`20261213-082825`). Pinned by `pages/order-return-accept/stories/Renders.stories.tsx` (a broken key draws its line and the summary; a note key its line alone; the courier's note and its amount the courier's card alone — read from React's fibers, as Terima's), each of its 10 mutants caught.

🔄 *(2026-12-22, applied under this rule — not a new question)* **Biaya's Toko filter joins it too.** `expenses` loads with **7** screen requests, not 5, since #460: [the-expenses-list-takes-the-list-shape](technical/frontend/financial_accounts_decision.md#the-expenses-list-takes-the-list-shape) gave Biaya the order list's filter bar with a **Toko** filter, and that filter is the same shop picker as the drafts page's above (`ShopSelect` `asFilter`, `frontend/src/pages/expenses/index.tsx`), which reads the open and the closed shops as two `ShopList` calls side by side in the first wave — no duplicate, no chain. The page itself asks no `ShopList` (its rows' shop names come from `ShopByIds`), so there is no second read the picker could share: backlog #512's premise (*make the page and the picker share one ShopList query*) was false. #506's speed audit flagged it (`e2e_report/tester/20261222-063753-506-hutang-piutang-live.md`); the revamp_dev chat applied this decision instead of asking the owner. Not taken: one call fetching open and closed shops together (every page with the shop filter one call fewer, a shared picker changed). The baseline takes 7 (backlog #512 re-takes that one screen).

✅ **Built 2026-12-22** (backlog #512) — **Biaya's baseline takes the shop filter's two reads: `expenses` 7 screen requests (+3 shell).** `go run ./tools/san audit frontend --screen expenses --baseline` (`e2e_report/frontend_audit/20261222-065211/`, no local full run live — a tester's partial run was on the e2e PC), compared with the entry it replaces (2026-12-11, 5): requests per method the same except `ShopList` 0 → 2 — the shop picker's open and closed reads, both in the first wave — no duplicate, the chain still 2 deep in both dependency passes (`FinancialAccountByIds` and `UserByIDs` each wait on `ExpenseList`; `audit_deps.py`: 0 impossible links), counts agreeing across the 5 warm loads; usable 583 ms median (574–600) against 568 ms. Only the `expenses` entry of `audits/frontend/baseline.json` and `audits/frontend/expenses.md` changed; no app code.

🔄 *(2026-12-27, applied under the two 2026-12-12 Terima / Terima Retur answers above — not a new question)* **On the shared accept body a key still draws only its own line; what grew is the owner's newer line and the summary cards, and no key lags — so nothing is changed and the baselines take the new figures.** Since hfrada's e2c30970 ([terima-retur-is-terimas-own-body](technical/frontend/returns_decision.md#terima-retur-is-terimas-own-body)) both pages draw `frontend/src/features/receiving/ReceiveBoxView.tsx`, and the speed audit's typing pass (production build, the seed's 8-line box) read more components a key: Terima's line count 835 (2026-12-12) → **951**, Terima Retur's broken count 491 (2026-12-13) → **661**; the notes fell, 803 / 733 → **129**, and the courier's note 245 → **141**, now that they are typed in dialogs. **Why**, from a probe of the audit's own render walk that also counted each part of the body (a temporary edit of `frontend/scripts/speed-audit/run.mjs`, restored byte for byte, never queued; `e2e_report/frontend_audit/20261227-000231/` in the card's worktree): every key commits once and draws ONE line card of the eight, never the others, plus what shows the key's result. Terima's 951 = the typed line **667** (its put-away panel 310, of which the rack picker 188; its three count boxes 138; the card's own fields and labels 129; the three outcome pills 45; the product 41; its pcs mark 4) + the five box stat cards **113** + the ready line **109** + the header's count **50** + the closed confirm **12**. Terima Retur's 661 = the typed line **373** + its summary cards **117** + the ready line **109** + the header's count **50** + the confirm **12**. The growth came with decided designs, not with work spread over the lines: Terima's line grew on the old page already, 855 (2026-12-15) → 977 (2026-12-19), with the owner's redrawn line ([a-terima-line-is-drawn-after-the-owners-picture](technical/frontend/restock_decision.md#a-terima-line-is-drawn-after-the-owners-picture): the Kurang box of [received-and-missing-set-each-other](technical/frontend/restock_decision.md#received-and-missing-set-each-other), *Semua Tiba*, the outcome pills, the over-count warning), and the shared body drew fewer (966 on 2026-12-21, 951 now); Terima Retur took that same line (one more count box, *Semua Tiba*, the problem block), and its summary cards ([the-return-accept-keeps-its-summary-on-top](technical/frontend/returns_decision.md#the-return-accept-keeps-its-summary-on-top)) now redraw with the broken count they show. **Time a key** (keydown → React's commit, median per pass, this machine): Terima **18–20 ms** (19–24 ms on 2026-12-15 at 855), the key on screen ~49 ms after it as before; Terima Retur **13–16 ms** (11–12 ms before), on screen ~48 ms after it in most passes (~32 ms before — one frame later); a note 3–5 ms (13–18 before), the courier's note 3–5 ms (6–7). No key lags, so under the owner's *fix only if typing lags* no code changes. Not built — written down for if a key ever lags: the ready line could keep its list while the same thing is missing (109 a key on both pages), and Terima's rack picker (188) and the line's product (41) could be skipped by a key that changes neither — about 160 (Terima Retur) to 350 (Terima) components fewer, an estimated 3–7 ms of work a key (from the measured work per component), the screen the same. **Reads:** Terima Retur asks **9** screen requests, not 7 — `ProductPlaces` (*Pernah ditaruh di*, the shared body's put-away suggestions) and `StockPickLocations` (*Diambil dari*, [a-returned-line-offers-its-old-racks](technical/frontend/returns_decision.md#a-returned-line-offers-its-old-racks)), both in the first wave after `OrderDetail`, no duplicate, the chain still 2 deep; Terima's are unchanged (10). The baselines take them (backlog #555).

✅ **Built 2026-12-27** (backlog #555) — **Terima's and Terima Retur's baselines are re-taken on the shared body: `restock-accept` 10 screen requests (+4 shell), a count key 951 components, a note 129; `return-accept` 9 (+4), a broken key 661, the line's note 129, the courier's note 141.** `go run ./tools/san audit frontend --screen restock-accept,return-accept --baseline` in the card's worktree (`e2e_report/frontend_audit/20261227-000736/`, no full run live, the owner's dev stack and another card's Go test beside it). Compared with the entries they replace (2026-12-12 / 2026-12-13, the old pages): `restock-accept` the same requests per method, no duplicate, the chain 2 deep in both dependency passes (it now names `RestockRequestNoteList` — the later-ending of the reads that wait on `RestockRequestDetail`), counts agreeing over the 5 warm loads, usable 978 ms (936–1021) against 1483; `return-accept` + `ProductPlaces` + `StockPickLocations` (above), no duplicate, the chain 2 deep in both passes, counts agreeing, usable 844 ms (662–936) against 864. Its warm loads spread 32 % of the median, so it was re-taken alone twice (`…/20261227-001030/`: 914 ms, 731–1091; `…/20261227-001305/`: 1009 ms, 918–1234 — the machine as busy, the same counts and chain each time); the first reading is kept (`audit_restore_entry.py`), so each History holds one 2026-12-27 row. Only these two entries of `audits/frontend/baseline.json` and their `.md` changed; no app code, no test id.

🔄 *(2026-12-29, applied under this rule — not a new question)* **The count page's product pictures and Retur's products and late card join it too.** Two screens load one request more than their baselines since hfrada's 2026-12-26 merges (#561's `--files` runs flagged both as `FIX`, `e2e_report/frontend_audit/20261229-185834/` in its card's worktree; no slice of that day caused them). Each new read is a decided feature's, asked once, and nothing else on its screen reads the same thing — so no cheap change removes a request without changing what the screen shows:

- **`opname-session-detail` 6 → 7 — `ProductByIds`**, once `OpnameRowList` answers (wave 2, beside the rows' `TeamByIds`). hfrada's b689fc87f redrew the count's page ([a-counts-page-watches-and-sends-back](technical/frontend/opname_decision.md#a-counts-page-watches-and-sends-back)): each row's product is now drawn with its picture (`ProductListItem` in `frontend/src/pages/opname-session-detail/components/OpnameRows.tsx`, and the product card of the *Hitung Ulang* dialog). An `OpnameRow` carries the product's code and name, never its picture, so this is the one read [a-product-line-shows-its-picture](technical/frontend/context_decision.md#a-product-line-shows-its-picture) asks for — one `ProductByIds` for the page's products (`useProductsByIds`, `frontend/src/pages/opname-session-detail/index.tsx`).
- **`returns` 8 → 9 — `+ OrderPickLines`, `+ OrderStat`, `− ShopByIds`**, from hfrada's e2c309702 ([the-retur-lists-columns](technical/frontend/returns_decision.md#the-retur-lists-columns)): the *Produk* cell reads `OrderPickLines` once `OrderList` answers (wave 2; `OrderList` says how many pieces a return holds, never which — `frontend/src/pages/returns/returnProducts.ts`); the two cards read `OrderStat` — *Retur menunggu* over every return, the same query key as the tabs' counts while no filter is set, so it is sent once, and *Lewat 7 hari*, whose date window is its own read; and no shop is named any more, so its `ShopByIds` is gone.

No duplicate on either screen, and the waiting chain stays 2 deep in both dependency passes. *Not taken:* one call answering both cards, or the products inside `OrderList`'s own answer — each a new server read, which [the-speed-audits-old-findings-are-fixed-smallest-first](#the-speed-audits-old-findings-are-fixed-smallest-first) makes a measured question to the owner first, and nothing lags (the two pages usable in about 0.5 s and 0.7 s). The baselines take 7 and 9 (backlog #565).

✅ **Built 2026-12-29** (backlog #565) — **the two screens' baselines take their decided reads, and restock-edit's line note is measured again: `opname-session-detail` 7 screen requests (+4 shell), `returns` 9 (+4), `restock-edit` 9 (+3) with its save and both typing fields.** Since hfrada's d2b5f644c (2026-12-22) an empty line note sits behind its *+ Catatan produk* button ([a-line-shows-its-total-and-a-note-on-request](technical/frontend/restock_decision.md#a-line-shows-its-total-and-a-note-on-request)), so the audit's restock-edit save — it fills the first line's note — went out *NOT SENT* and the note's typing read *not measured*, its textarea never on screen. The screen's save and the note's typing field now press `restock-line-0-note-open` first (`tools/san/audit_frontend_screens.go`, as #554 did for Terima's problem note; the typing pass runs before the save, so the seeded line's note is still empty there), and the two screens' notes name their new reads (`tools/san/audit_frontend_screens_daily.go`). `go run ./tools/san audit frontend --screen restock-edit,opname-session-detail,returns --baseline` (`e2e_report/frontend_audit/20261229-220012/` in the card's worktree, no full run live, another card's checks beside it), compared with the entries it replaces: **restock-edit** (2026-12-11) — the same requests per method, no duplicate, the chain 2 deep in both passes, the save sent with the same 11 requests after it, counts agreeing over the 5 warm loads, usable 1,228 ms (1,173–1,408) against 1,429; a key 1 commit and 0 trailing, the line quantity 3,139 → 3,044 components and the note 3,139 → 3,081, every re-render still starting at `RestockForm` (the form's old finding, still only reported — the *Not asked* line of [the-speed-audits-old-findings-are-fixed-smallest-first](#the-speed-audits-old-findings-are-fixed-smallest-first)); its ProductPicker probe 5 → 4 requests — the picker shell stopped naming owner teams in d2b5f644c (`useProductPickerTeamNames` dropped), so no `TeamByIds`. **opname-session-detail** (2026-12-11) — `+ ProductByIds` and nothing else, the chain 2 in both passes, usable 498 ms (430–520) against 474. **returns** (2026-12-13) — `+ OrderPickLines`, `+ OrderStat`, `− ShopByIds` and nothing else, the chain 2 in both passes (4 slow held loads re-run, 1 impossible link dropped), usable 699 ms (676–836) against 715. A first reading without `--baseline` (`20261229-215350/`) was not kept: its reference load was slow (2,320 ms), which hid restock-edit's wait on `RestockRequestDetail` (chain 1·1). Proof: `--files frontend/src/pages/opname-session-detail/index.tsx,frontend/src/pages/returns/index.tsx,frontend/src/pages/restock-form/components/LineCard.tsx` (`20261229-220346/`) — 4 screens judged (restock-edit, restock-new, opname-session-detail, returns), 0 counts worse, none *not measured*, restock-edit's save sent and both its fields typed; one *noisy* timing line (restock-edit usable 2,287 ms on a busy machine). Only these three entries of `audits/frontend/baseline.json` and their `.md` changed; no app code, no test id.

🔄 *(2026-12-29, owner A in revamp_dev's Telegram chat)* **Settled — a screen's extra read that a DECIDED design needs joins the baseline without asking him.** The verdict's last clause (*a screen whose requests GREW beyond these three is still reported, not baked in*) is narrowed: a grown screen joins its baseline when the audit shows every extra request is a read a named decision's feature needs, with no duplicate request, no deeper waiting chain and no slower load, and the slice records it here as a ✅ line naming the decision. Anything else — a duplicate, a cause the audit cannot name, a deeper chain, a slower screen — is still reported to him as a finding (A accept / B fix). Asked after #565's tester noted that three slices had already applied it so (#512 Biaya 2026-12-22, #555 Terima Retur 2026-12-27, #565 opname-session-detail and Retur 2026-12-29); those three stand. A (recommended) over B, *every grown screen comes to him* (the three past ones brought back).

✅ **Built 2026-12-31** (backlog #577, applied under the 🔄 2026-12-29 settlement above — not a new question) — **the pick page's two decided reads join its baseline: `warehouse-order` 6 screen requests (+2 shell), was 4.** #576's `--files` run (`e2e_report/frontend_audit/20261231-090918/` in its card's worktree) flagged `warehouse-order` 4 → 6 (`+ ProductByIds`, `+ ProductCodesByIds`); no slice of that day caused it. hfrada's 61b116a70 (merged by #574) widened which orders the pick takes — Perlu konfirmasi, Pengambilan and Pengemasan ([picked-stands-between-confirmed-and-packed](technical/frontend/warehouse_order_list_decision.md#picked-stands-between-confirmed-and-packed); `PICK_STATUSES`, `frontend/src/features/picking/pickable.ts`) — and the audit's seeded order is placed (Perlu konfirmasi): the pick page listed it left out until then, and now draws its products as cards. Neither read is new code — both were asked before for Dikonfirmasi orders only — and each is a decided feature's:

- **`ProductByIds`** — the cards' pictures (*the pictures* row of [the-pick-page-takes-any-number-of-orders](technical/frontend/warehouse_order_pick_decision.md#the-pick-page-takes-any-number-of-orders), [a-product-line-shows-its-picture](technical/frontend/context_decision.md#a-product-line-shows-its-picture)): `useProductsByIds` in `frontend/src/features/picking/OrderPick.tsx`, asked from the lines the moment `OrderPickLines` answers (#328's `ahead`).
- **`ProductCodesByIds`** — the codes a scan matches, now and former ([the-scan-matches-the-sku](technical/frontend/warehouse_order_pick_decision.md#the-scan-matches-the-sku), backlog #152): `readScanCodes` (`frontend/src/features/picking/scanCodes.ts`) inside the pick read (`bulkPickQuery`, `frontend/src/features/picking/queries.ts`), beside `StockPickLocations`.

No duplicate — the screen asks no other product read, and `ProductByIds` carries no former code. The chain is still 2 deep in both dependency passes: `StockPickLocations`, `ProductCodesByIds` and `ProductByIds` each wait on `OrderPickLines` alone (`audit_deps.py`: 0 impossible links). Counts agree over the 5 warm loads; usable 344 ms (335–368) against 564 ms. `go run ./tools/san audit frontend --screen warehouse-order --baseline` (`e2e_report/frontend_audit/20261231-093233/` in the card's worktree, no full run live, the owner's dev stack beside it); the screen's note in `tools/san/audit_frontend_screens_daily.go` now names the two reads (it said the seeded order was left out). The `--files` proof run over `features/picking/queries.ts` and `scanCodes.ts` (`…/20261231-093453/`): 3 screens, 0 counts worse, 0 timing, 3 unchanged. Only the `warehouse-order` entry of `audits/frontend/baseline.json`, `audits/frontend/warehouse-order.md` and that note changed; no app code, no test id. *Not taken:* the former codes inside `ProductByIds`'s answer — one read fewer, but a new server read, which [the-speed-audits-old-findings-are-fixed-smallest-first](#the-speed-audits-old-findings-are-fixed-smallest-first) makes a measured question to the owner first, and nothing lags.

---

## the-list-searches-settle-in-their-box-warehouse-first

> Owner (Heri), in `revamp_dev`'s desktop chat (2026-12-21): *"A"*, **as recommended** — to #490's question, *"Which
> slowness from #490 gets fixed? A (recommended) the search box on list pages, warehouse pages first (pick queue,
> inbound restock, transfers, returns, batches, stock, parcels, racks), then My Products and the selling lists — about
> 0.7–1.8 s a key today on a slow phone with 20 rows (My Products 2.1 s); one shared search box built once, each page a
> small swap, low risk; visible change: results and the address follow 250 ms after you stop typing instead of at the
> first key, as on Discover since #483 · B all three in order: the search box, then My Products' Change Lock / Archive /
> Tags dialogs (1.1–1.7 s each way, medium size and risk), then the order form (small, safe, about 0.7–1 s less per
> order) · C only the order form"*. Not in any option: the six searches with no pause at all.

**The verdict.** The list pages' search box holds what is typed and hands the page the word once typing pauses — #483's
Discover fix ([the-speed-audits-old-findings-are-fixed-smallest-first](#the-speed-audits-old-findings-are-fixed-smallest-first),
its 🔄 2026-12-19) made ONE shared component. The warehouse lists first, then My Products and the selling / every-team
lists. Measured by #490 (`D:/hermes/profiles/revamp_dev/accepts/490/speed.md`, Finding 1): the page holds the word
(`useUrlState("q")`), so each key draws the whole page twice and no row is memoised.

| | |
| --- | --- |
| first | the shared box + the 8 warehouse lists: pick queue, inbound restock, transfers, returns, batches, products (stock), parcels to ship, racks |
| then | My Products, and every selling / every-team list that already has a pause |
| the one visible change | the address, *Hapus Filter* and the chips follow the word 250 ms after the last key |
| each slice | measured before → after with #490's probe (components a key, ms at 1× and 3.5×, words read) |

*(Not asked, so not built — they stay reported in #490's speed.md: My Products' row dialogs (Finding 2), the order
form's picks (Finding 3), and the six searches with no pause — Accounts, Stock Opname session, Selling › Transfers,
Categories, Batch detail's rack search, Selling › Batches — where adding a pause is its own question.)*

⛔ Not built — backlog #500 (the shared box + the warehouse lists), #501 (My Products + the selling lists, after #500's green).

✅ Built 2026-12-21 (#500) — **the shared box**: `SettledSearch` beside `FilterSearch` (`frontend/src/components/chrome/FilterBar.tsx`) — FilterSearch holding the typed word itself and handing the page the word once typing pauses, 250 ms; its rules in `frontend/src/lib/useSettlingWord.ts` (#483's hook, moved out of Discover — #487's settled-vs-typed guard with it: a word the page sets, Hapus Filter or Back, is shown at once and never handed back). The strip finds it by type as it finds FilterSearch, so a phone keeps it in the row. **The 8 warehouse lists swapped to it**, each a few lines (the box, and the page's own `useDebounced` dropped — its `q` is settled already): Warehouse › Orders (pick queue), Restock (inbound), Transfers, Returns, Batches, Products (stock — `features/inventory/WarehouseStockList.tsx`, the warehouse's Products page too), Parcels to Ship (`pages/custom-shipment-warehouse`, its pause 300 → 250 ms like the rest), Racks; Discover's box now renders the same component. **Measured** with #490's probe (each page's Default and Mobile story under a React Profiler, the first row's 4-letter word typed key by key, 2 rounds at 1× and 3.5×, medians — `D:/hermes/profiles/revamp_dev/accepts/500/speed.md`): components a key 709–3,038 (phone) and 1,029–5,107 (desktop) → **30 on every page, at any row count** (the box); ms a key at 1× 50–198 → 33 (two frames); at 3.5× 192–1,277 → **33–46**, the slowest key 0.2–3.2 s → 37–79 ms; words read at 3.5× 2–3 → **1** (Racks 1 → 1). The word still costs one page draw when it settles — once a word instead of twice a key. **What moved in time, by the decision**: the address, Hapus Filter / Reset, the chips line and the phone's Filter count follow the word 250 ms after the last key; the address is written with the read, so it can land a beat after the rows; a word typed on page N keeps page N until it settles, then opens page 1 of its answer. Kept: every test id, i18n key and read. Pinned by *A typed word is one read* on each of the 8 lists (`components/chrome/settledSearchStory.ts`: the keys draw the box alone — not the strip, so not the page or a row — and each of the list's reads asks the whole word once), FilterBar's three *Settled search* stories (the word goes to the page once paused; a word the page sets is shown, not handed back; on a phone it stays in the row) and Discover's phone *Renders* story, which now expects the box alone (the strip no longer redraws). Five mutants red: the box wired straight to the page, the pause dropped, the guard dropped, the page's word not shown, the strip missing it by type. Three stories that read the address the instant the rows narrowed now wait for it (inventory *Search Narrows*, the warehouse Products' *Search narrows* and *Search, a former code*). Next: #501, My Products and the selling lists.

✅ Built 2026-12-21 (#501) — **My Products and the selling / every-team lists swapped to `SettledSearch`**, each a few lines (the box, and the page's own `useDebounced` dropped — its word is settled already): Selling › My Products (`pages/products`), Orders (`pages/orders/SellerOrders.tsx`), Restock (`pages/restock-selling`), Custom Shipments (`pages/custom-shipments`, its pause 300 → 250 ms like the rest), Order Drafts, My Suppliers, Supplier Report, Shops, Bundles (its word in the page's state, not the address), Accounts › Expenses, Liability › list (*Receivable & Payable* — the phone's strip and the desktop's row, two boxes), Settlement › Shop Entries, the supplier page's Products and Stores tabs (`features/suppliers/ProductBrowser.tsx`, `ChannelBrowser.tsx`), and ⚠ my spec **Selling › Discover Supplier** (`pages/supplier-discover`): the card's *NOT: Discover (#483)* is Discover Products, which #483 fixed; Discover Supplier is a selling list with a pause in #490's table, still drawing the whole page a key (3,441 / 4,605 components), so the verdict's *every selling / every-team list that already has a pause* covers it. Not swapped, as the card says: Settlement › list (no row in its draw, already cheap) and the six searches with no pause. Shop Entries' own `useSearchRead` (#350) is gone — the box settles the word, and Clear Filters (the page setting the empty word) still asks one read; see the 🔄 under [shop-entries-search-the-reference](technical/frontend/settlement_report_decision.md#shop-entries-search-the-reference). **Measured** with #490's probe, as #500 (2 rounds at 1× and 3.5×, phone and desktop — `D:/hermes/profiles/revamp_dev/accepts/501/speed.md`): components a key 379–11,085 (phone) and 611–15,387 (desktop) → **30 on every page**; ms a key at 3.5× 86–1,746 → **33–34**, the slowest key 0.1–4.0 s → 34–67 ms (My Products' desktop 4.0 s → 67 ms); words read at 3.5× 2–3 → **1** on the seven lists that read prefixes (My Products, Orders, Restock, Custom Shipments, Expenses, Shop Entries, Discover Supplier). **What moved in time, by the decision** — as on the warehouse lists: the address, Hapus Filter / Reset, the chips and the phone's Filter count follow the word 250 ms after the last key; an emptied box (× or Backspace) settles after the same pause. Kept: every test id, i18n key and read. Pinned by *A typed word is one read* on each of the 15 lists (Liability twice: the desktop row, whose page is the strip, and the phone's strip) — `components/chrome/settledSearchStory.ts` now takes a read's count a word (Order Drafts: the list and the Tertua card; Supplier Report: the ranking's two reads and the headline) and a strip that is not a FilterBar. Four mutants on the shared box, all red: the box wired straight to the page, and the pause dropped, each turn all 16 *A typed word is one read* red; the settled-vs-typed guard dropped, and the page's word not shown, each turn Shop Entries' *Clear Filters asks one read* red. 123 story files of the touched pages: 962 passed; no story needed a new wait.
