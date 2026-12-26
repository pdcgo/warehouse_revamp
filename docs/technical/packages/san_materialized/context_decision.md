# Decisions — `san_materialized`

What the owner decided about `san_materialized` — his library in its own repo (`pdcgo/san_materialized`), checked
out as the submodule `backend/pkgs/san_materialized`. **Append-only.** Each entry carries what it decided and why.

> ⚠ **Its words are its own.** This package's `Metric` (an interface: `MetricID()` + `Build(ctx, ex)`), `MetricExecution`
> and `MetricID` are the package's terms for a unit of batch work. They are NOT the project's Analytic metrics (the proto
> messages carrying the `(metric)` option, `metric_id`, `MetricSearch` / `MetricData`, `san_metric`, `san_analytic`)
> and no rule about those applies to them (owner, 2026-12-21: *"dont confuse metric in this package and metric term in
> our projetc"*).

| Decision | |
| --- | --- |
| [san-materialized-is-a-batch-runner-for-now](#san-materialized-is-a-batch-runner-for-now) | For now `san_materialized` is used for batch processing — units of work run dependencies first, each once; its `Metric` is the package's own term, not the project's Analytic metric |
| [san-materialized-is-unstable-do-not-use-it](#san-materialized-is-unstable-do-not-use-it) | UNSTABLE: nothing in revamp imports or builds on `san_materialized` until the owner says it is stable |

---

## san-materialized-is-a-batch-runner-for-now

> Owner (2026-12-21), in revamp_dev's desktop chat: *"see at san_materialized"*, then *"what do you think about that
> package ?"*, then **"for now its used for batch processing"**, and, correcting the review — which had read the
> package's `Metric` as the project's Analytic metric and tied it to composite metrics — **"dont confuse metric in this
> package and metric term in our projetc"**.

**The verdict.** `san_materialized` is, for now, a BATCH runner. A run is given units of work (the package's own
`Metric`); each unit's `Build` names the units it depends on (`ctx.Depend`), every unit is built once, and each unit's
work (`ex.Exec`) runs after the work it depends on. The package's `Metric` is its own term, unrelated to the project's
Analytic metrics.

```mermaid
flowchart LR
  R["Compute - the batch's units"] --> D["each unit's Build - Depend on what it needs"]
  D --> O["every unit once, dependencies first"]
  O --> E["each unit's Exec work, in that order"]
```

| Point | Settled as |
| --- | --- |
| what it is for, now | batch processing |
| its `Metric` | the package's own name for a unit of batch work — never the project's Analytic metric; no Analytic decision applies to it |
| the code | the owner's, in his repo; the review's probe findings (2026-12-21, a scratch copy, nothing in his repo touched) were told in chat: a unit's work runs BEFORE the work it depends on (`Compute` pops a stack), a dependency cycle crashes (`goroutine stack exceeds`), a cancelled context returns nil, a second `Compute` on one context runs nothing, `Depend` returns the instance passed in, a stray `func main` in `stack.go` |

**Not decided:** the first batch job, when a batch runs (a `tools/san` command, a schedule), what a run's scope is
(teams, days), and how a unit's write stays whole when a run fails halfway.

⛔ Nothing built in revamp; nothing imports it.

🔄 *(2026-12-21)* **Marked unstable** — not used until the owner calls it stable: [san-materialized-is-unstable-do-not-use-it](#san-materialized-is-unstable-do-not-use-it).

---

## san-materialized-is-unstable-do-not-use-it

> Owner (2026-12-21), in revamp_dev's desktop chat, while he writes the package himself (`CreateTableFromQuery`, plain
> `CREATE TABLE … AS` and upsert SQL asked in the same talk): **"mark san_materialized unstable package, so dont use it
> until stable"**.

**The verdict.** `san_materialized` is UNSTABLE. Nothing in revamp uses it — no import, no `replace` in the root
`go.mod`, no batch job built on it, no card planned on it — until the owner says it is stable. Its API changes while he
writes it (`CreateTableFromQuery` gained `values ...interface{}` the same day).

```mermaid
flowchart LR
  P["san_materialized - unstable, the owner's work in progress"] -.->|"no import until he calls it stable"| R["revamp backend"]
```

| Point | Settled as |
| --- | --- |
| its status | unstable — the owner's work in progress, in his repo |
| revamp code | never imports it; the root `go.mod` gets no `require` / `replace` for it |
| a batch job revamp needs meanwhile | built the way revamp builds jobs today, not on this package |
| the submodule | stays checked out as it is (`backend/pkgs/san_materialized`, its own module — root `./...` never enters it) |
| who edits it | the owner; a bot only when he asks for a change in it |
| when it ends | when the owner says it is stable — a 🔄 line here then |

⛔ Nothing to build.
