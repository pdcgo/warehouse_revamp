# CLAUDE.md

Guidance for Claude Code (claude.ai/code) when working in this repository.

## What this is

`warehouse_revamp` is a **new warehouse system, built from scratch**. Not a refactor, not a
port, not a migration.

It is at the **design stage** — almost nothing is decided. The business truth is
**[docs/business/](docs/business/)** and the technical truth is **[docs/technical/](docs/technical/)**
— both owner-written. How a requirement becomes working software is
**[docs/development_lifecycle.md](docs/development_lifecycle.md)**. Read them before proposing
anything.

> **This repository is PUBLIC.** Keep credentials, secrets, and the names of unrelated internal
> systems out of anything committed — code, comments, docs, and commit messages alike.

---

## HARD RULES

### 1. Clean slate — do not borrow from other projects

Other repos exist on this machine (siblings under `d:\pdcgo`). They are **not a design
input**. Do **not** read them, cite them, compare against them, or reuse their models, status
enums, service boundaries, table designs, or screens — **unless the owner explicitly asks for
that reference in the current message**.

Never justify a proposal with "that's how the existing system does it". Argue it from:

1. what physically happens in the warehouse,
2. who the person is and what task they are trying to finish,
3. what the business must know,
4. the intrinsic trade-offs of the option itself.

The point of building new is to escape an accumulated design, not to re-derive it.

### 2. Every service lives in `./backend/services/<service_name>/`, and the name ends in `_service`

One directory per service. **The folder name always carries the `_service` suffix** —
`hello_service`, not `hello`; `user_service`, not `user`. The Go package matches the folder.

Inside a service, handlers live in a **versioned handler sub-package** named after the proto
iface version (`warehouse.team.v1` → `team_v1`). **One file per RPC**, the constructor in
`service.go`, and a **unit test per RPC** beside it (`<rpc>_test.go`).

```
tools/san/                   the OPERATIONS CLI — top-level, acts on real data (HARD RULE 3b)
backend/
  cmd/app_development/       the dev server — wires services into the mux
  gen/                       generated code (never hand-edited)
  pkgs/                      shared, non-service packages (e.g. san_config, san_testdb)
  packages/                  OTHER REPOS, checked out as git submodules, each its own Go module
                             (san_receipt_readers) — the root go.mod `replace`s them with these folders
  services/
    team_service/            ← one dir per service (folder ends in _service)
      team_v1/               handler sub-package (matches warehouse.team.v1)
        service.go           NewService / NewTeamService + shared helpers
        team_create.go       one file per RPC …
        team_create_test.go  … and a unit test beside each (see Testing)
        mapper.go
      team_service_models/   db models — one file per model (HARD RULE 3)
      db_migrations/         goose migrations, owned by this service (HARD RULE 3)
```

**Testing.** Test in priority order: **unit → integration → e2e**. **Write a unit test for each
RPC as it's implemented** (`<rpc>_test.go` beside the handler). Unit tests run against a real
Postgres through [backend/pkgs/san_testdb/](backend/pkgs/san_testdb/) — a per-test transaction
that rolls back, so tests are isolated and need no cleanup (it *skips* when no DB is reachable).
This is an **adaptation** of the reference project's scenario/seed harness, not an import of it.

**Performance-audit each RPC once it's implemented.** (owner) A working RPC is not a finished
one — measure its latency, its query count and its query plans before moving on. The procedure,
the thresholds and the report template are the **`audit-rpc-performance` skill**; the probe is
[backend/pkgs/san_perf/](backend/pkgs/san_perf/). **Only a HEAVY result gets written up** —
`audits/services/<service_name>/performances/<RpcName>.md`, each finding carrying its own fix
recommendation for later discussion. A fast RPC produces a one-line answer and no file, so
`audits/` stays a list of problems rather than a log. The audit **never applies the fix** — the
report is input to a discussion, and an index migration belongs to the owning service and the
owner's decision (HARD RULE 3, HARD RULE 8).

**Concurrency-audit each WRITE RPC too — fast is not the same as correct.** The people using this
system work in pairs on one stock level, so two callers at the same second is the normal case. The
procedure is the **`audit-sql` skill**; the harness is [backend/pkgs/san_race/](backend/pkgs/san_race/).
Same rules as the performance audit: only an UNSAFE result is written up
(`audits/services/<service_name>/concurrency/<RpcName>.md`), and it never applies the fix.

> ⚠ A concurrency test **cannot** use `san_testdb.DB(t)` — that is one transaction, and two
> goroutines inside one transaction never block on each other's locks, never deadlock, and never
> lose an update. It uses `san_testdb.Pool` through `san_race.New`, and is build-tagged `raceaudit`
> so a committing test never runs beside the rolling-back ones.

**Tests use a SEPARATE database — never the dev one.** All automated tests run against
`warehouse_test`, never the development database (`postgres`) the owner reviews on: same Postgres
instance (`:5433`), a different database, so a test run can never read or corrupt review data.
`san_testdb` creates `warehouse_test` on demand and rolls back per test; the e2e resets it fresh
each run and drops it after (`go run ./tools/san db reset-test|drop-test`), and runs its own API/UI
on **dedicated ports (8081 / 5175)** so it cannot reuse — or pollute — the dev servers, and can run
while they're up. Override the target with `TEST_DATABASE_URL`.

### 3. Models and migrations are **per service** — services stay independent

A service owns its own data. There is **no shared model package and no global migration set**.

```
backend/services/<service_name>/
  <service_name>_models/<model>.go    ← the service's db models
  db_migrations/                      ← the service's goose migrations
```

- Migrations are **goose** (Go), and they are **separate per service** — this is what keeps
  services independent. Never add a migration for service A from service B.
- Applied state is tracked per service in its own `<service_name>_version` table.
- A model belongs to exactly one service. If two services need the same data, that is a
  contract question (an RPC), not a reason to share a model package.
- **A mermaid diagram must PARSE — run `npm run lint:mermaid` after writing one.** (owner, #152)
  Characters that are ordinary in prose are syntax to mermaid, and the worst of them is **`;`**: in a
  `sequenceDiagram` message or `Note` it ends the statement, and the whole diagram renders as an error
  box instead of a picture. A broken diagram is invisible in review — the markdown looks fine in the
  diff — so it is checked, not eyeballed.
  - **Do not grep for the dangerous characters; parse the diagram.** Whether `;` breaks anything
    depends on where it sits: inside a QUOTED `erDiagram` comment it is harmless, in a sequence
    message it is fatal. When this check was introduced, a grep flagged 24 lines of which 5 were real,
    and it missed a broken `subgraph` title that contained no semicolon at all.
  - In sequence messages and notes, use **`—`** or **`,`** where you would naturally write `;`.
  - A `subgraph` title containing punctuation (`—`, `§`, `(`) must be **quoted**:
    `subgraph "warehouse side — undesigned §1"`.
- **Document every schema change.** A migration that changes the schema updates
  [docs/database-schema.md](docs/database-schema.md) **in the same commit** — one section per
  service, each with a **mermaid** `erDiagram` of the tables and their relations. The migrations
  are authoritative; the doc mirrors them for humans and must not drift.
- **Document complex / cross-service RPC flows.** Any RPC with a non-trivial flow (multi-step,
  saga, compensation) or a dependency on another service goes in
  `docs/services/<service_name>/rpc.md`, with a **mermaid** sequence/flow diagram. Update it in the
  same commit as any refactor, flow change, or code change that touches the flow — the doc must not
  drift. Simple single-table CRUD RPCs do not need an entry.

Migrations are driven by the **unified CLI** at [tools/san/](tools/san/) (`urfave/cli/v3`, HARD
RULE 3b). It finds the checkout by walking up from your working directory, so it runs from
anywhere in the repo:

```sh
go run ./tools/san migrate create add_users --service user_service   # writes a .sql file, no DB
go run ./tools/san migrate up                                        # prompts: database, then service
go run ./tools/san migrate status --service user_service
```

Run interactively and it asks **two things, in this order**: which **database**
(`Database Local` / `Database Production`), then which **service**. Selecting Production
additionally requires typing `production` to confirm — a `migrate down` on prod must not be one
arrow-key away from a local one.

- `--service <name>` skips the service prompt. Services are **discovered from the filesystem**
  (`backend/services/*`) — there is no hardcoded list to go stale.
- `migrate up-all` migrates **every** service, in dependency order (`team_service` then
  `user_service` first — team 1 must exist before the root role references it — then
  `inventory_service`, whose `00023` frees the supplier table names `supplier_service` creates), asking
  only for the database. That is the one-command path for a fresh database.
- `--dsn` (or `DATABASE_URL`) skips the database prompt — the non-interactive path for CI.
- `create` touches no database, so it never prompts for one.

The local database is [docker-compose.yaml](docker-compose.yaml) — `docker compose up -d`.
Data is bind-mounted to `./development_data/postgres` (gitignored).

Local connection defaults come from env and match the compose file, so a fresh checkout works
with no config: `POSTGRES_HOST` (localhost), **`POSTGRES_PORT` (5433)**, `POSTGRES_USER`
(user), `POSTGRES_PASSWORD` (password), `POSTGRES_DB` (postgres). Production has **no
default** — it reads `PRODUCTION_DATABASE_URL` and fails if unset.

> Postgres is on **5433, not 5432** — another project on this machine already runs a Postgres
> on 5432, and this system must not share its database.

### 3b. `tools/san` is THE CLI — one binary for schema, fixtures, operations and the workspace

**One tool, not two** (owner, `docs/technical/development/level.md`). [tools/san/](tools/san/)
owns the **schema** (`migrate`), the **fixtures** (`seed`, `db`, `region`), the **actions an
operator performs on real data** (`user reset-password`), and **serving the checkout to a coding
agent** (`remote`, `remote mcp`).

> ⚠ **`backend/cmd/tool` is GONE.** It held migrate/seed/db/region and was split from `san` on the
> argument that a developer's tool and an operator's tool are used at different moments by different
> people. That is true of the COMMANDS and was never true of the BINARY — and the split had no seat
> for `deploy` at all. Anything still saying `go run ./cmd/tool …` is stale; the command is
> `go run ./tools/san …`.

What the merge does **not** collapse is the guard rails: every command that touches a database
resolves it through [backend/pkgs/san_dbtarget/](backend/pkgs/san_dbtarget/), so the Local/Production
prompt and the `type "production" to continue` confirmation protect all of them.

⚠ **`san db` uses `--admin-dsn`, not `--dsn`.** It creates and drops the test database, which needs
a connection to a DIFFERENT database — and the root `--dsn` reads `DATABASE_URL`, which during a
test run points at the very database being dropped. The flag was renamed when the two CLIs merged,
because until then there was no root flag to collide with.

**It lives at the REPO ROOT, not under `backend/`** (owner). It is not a part of the server: it is
the tool a human reaches for when something has to be done to a running system, and it should read
that way in the tree. Run it from the root:

```sh
go run ./tools/san user reset-password --username ani        # prompts for the password, twice, hidden
go run ./tools/san user reset-password --user-id 57 --dsn …  # non-interactive
```

> The Go module is rooted at the **repository** (`module github.com/pdcgo/warehouse_revamp`), which
> is what lets a top-level tool import `backend/…` without a second module and a `replace`. Import
> paths are unchanged by that — the packages still live under `backend/`, so
> `github.com/pdcgo/warehouse_revamp/backend/pkgs/…` resolves exactly as before.
>
> ⚠ **`go build|vet|test ./...` belongs at the ROOT now.** Run from `backend/` it still works, but
> it covers only the server subtree and silently skips `tools/`.

- **A command calls the RPC handler, never a hand-written `UPDATE`.** Setting a password is a
  hash *plus* a `last_password_reset` stamp (which kills the account's existing tokens) *plus* a
  cache eviction. A second copy of that sequence is a copy that falls behind the first — which is
  exactly what `san seed root`'s raw UPDATE already is.
- **It is wired with Google Wire** ([tools/san/wire.go](tools/san/wire.go)), same
  rule as HARD RULE 4 — `go tool wire ./tools/san`. The **DSN is an injector parameter**, not a
  provider: which database to act on is an operator's per-invocation choice.
- **The Local/Production prompt is shared**, not copied —
  [backend/pkgs/san_dbtarget/](backend/pkgs/san_dbtarget/) serves both CLIs, so the "type
  `production` to continue" guard cannot exist in one and not the other.
- **A handler called directly gets no validation interceptor**, so a command validates the request
  with `protovalidate.Validate` before calling it. Never re-type the constraint as an `if`.
- **Every change to the tool updates [docs/tools/san.md](docs/tools/san.md) in the same commit** —
  a new command gets a row in its Commands table and its own section (flags, a mermaid sequence of
  what the command actually does, and the errors it can return). A CLI whose commands are only
  discoverable by reading `main.go` is a CLI nobody uses. Same rule as a schema change updating
  `docs/database-schema.md`.

The general service guideline lives in
[guidelines/service-guideline.md](guidelines/service-guideline.md) — it is programmer-authoritative
(RULE 7); treat it as such and keep this section in sync with it.

### 4. Wiring is **Google Wire**. Never hand-wire dependencies.

The composition root is [backend/cmd/app_development/wire.go](backend/cmd/app_development/wire.go);
`wire_gen.go` is **generated — never hand-edit it**. After changing providers:

```sh
cd backend && go tool wire ./cmd/app_development
```

Wire is registered as a `tool` directive in `go.mod`, so `go tool wire` survives `go mod tidy`
(a plain `go run github.com/google/wire/cmd/wire` does not — tidy prunes the tool's own deps).

A service exposes a `New<X>Service(deps...)` constructor; add it to the `wire.Build` set. To
**mount** it, give the service a `register.go` (`func NewRegister(mux, service, opts)
san_grpc.RegisterHandler`) that mounts its handler(s) and returns the proto service names it
exposes, then add one line to `service_api.go`'s `san_grpc.Register(mux, …)` call. Mounting and
gRPC reflection come from the same call ([backend/pkgs/san_grpc/](backend/pkgs/san_grpc/)), so a
service can't be served without also appearing in reflection, or vice-versa.

CLI entrypoints use **`urfave/cli/v3`** (`cmd/app_development`, `tools/san`).

`tools/san` has its own composition root ([tools/san/wire.go](tools/san/wire.go),
`go tool wire ./tools/san`) — see HARD RULE 3b.

### 5. Do not use `h2c` — it is deprecated

`golang.org/x/net/http2/h2c` is deprecated. `net/http` speaks unencrypted HTTP/2 natively
since Go 1.24 — use `http.Protocols`:

```go
protocols := new(http.Protocols)
protocols.SetHTTP1(true)
protocols.SetUnencryptedHTTP2(true)

srv := &http.Server{Addr: addr, Handler: handler, Protocols: protocols}
```

### 6. Design order: jobs → screens → API → data model

**Frontend first.** The experience is designed first; the proto and the schema are derived
*from the screens* — never the reverse. If a screen can't be tied to a person doing a task, it
doesn't get built.

### 7. Requirements live in `docs/business/` and `docs/technical/` — one shape, three trees

Every context has the same coordinates in three trees, so *what the business needs*, *how it is
designed* and *how far it has got* are one lookup in three files:

```
docs/business/<big_context>/<small_context>.md          what the business needs — HUMAN-WRITTEN
docs/technical/<big_context>/<small_context>.md         how it gets built     — HUMAN-WRITTEN
docs/development_state/<big_context>/<small_context>.md how far it has got    — AGENT-WRITTEN
```

- **`docs/business/` and `docs/technical/` are the owner's.** They are the source of truth; read
  them before proposing anything (see RULE 7b for what you may and may not write there).
- **`docs/development_state/`** is a summary of the state of development, written by the agent at the
  end of a pass so the next agent starts oriented. Never hand-maintained as prose to be read by
  people — it exists to be read by the next agent.
- `<small_context>` is deliberately loose: the smallest slice that can go through the lifecycle.
- `guidelines/` still holds the programmer-authoritative service and code guidelines
  ([guidelines/service-guideline.md](guidelines/service-guideline.md)) — do not rewrite anything in
  it without an explicit ask.

> ⚠ **`disscuss/` is GONE.** Design is no longer argued out in a separate folder and promoted; it is
> written in `docs/technical/` and questioned in a `_clarify.md` beside it. Anything still referring
> to `disscuss/` — or to `docs/requirements/` — is stale.

### 7b. The owner's doc is THEIRS — your response goes in `<name>_clarify.md` beside it (owner)

A requirement doc in `docs/business/` or `docs/technical/` is written by the owner. **Never edit it,
never rewrite it, never "tidy" it, never append a section to it.** Not a heading, not a typo, not a
broken diagram.

**You may create exactly two files beside it, and nothing else:**

```
docs/technical/ledger/mutation_and_ledger.md           ← the owner's. READ-ONLY to you.
docs/technical/ledger/mutation_and_ledger_clarify.md   ← everything you have to say about it.
docs/technical/ledger/mutation_and_ledger_decision.md  ← what the owner decided, recorded.
```

- **`<filename>_clarify.md`** — same directory, same basename, `_clarify` suffix. One clarify file
  per doc, never a shared one. It is the **current open set**: a point the owner has since answered
  is **deleted**, not left standing with a strikethrough.
- **`<filename>_decision.md`** — the opposite lifecycle: **append-only**. When the owner answers,
  the answer is written here before it is acted on, each entry carrying what it decided (RULE 12 —
  named, not numbered) and its reasoning. A decision that lives only in chat is a decision the next
  agent will re-litigate.
- **That two-file allowance is the whole allowance.** Anything else in the owner's trees is theirs
  to create.
- **When the owner updates the doc, RE-EXAMINE and UPDATE the clarify file.** It tracks the doc, so
  it is always the current open set — while `_decision.md` keeps the record of what was settled.
- **A question goes in the clarify file of the doc that can ANSWER it.** (owner) A template doc
  cannot decide its implementer's column types, and an implementer's doc cannot decide the template's
  shape. Before writing a question, ask *which doc's author settles this?* — and put it there.
  Asking in the wrong file makes the owner answer it twice, or answer it somewhere it will not be
  found. When a doc gains a downstream doc, **re-route** anything already misfiled and leave a one-line
  pointer saying where it went.
  ```
  ledger/mutation_and_ledger.md   the TEMPLATE   → "one change column, or one per measure?"
  stock/design.md                 the INSTANCE   → "is valuation numeric or integer rupiah?"
  ```
- **Something wrong in the owner's file is REPORTED, not fixed.** A mermaid diagram that fails
  `npm run lint:mermaid` (RULE 3), a contradiction (RULE 11), a schema that can't work — all of it
  is a clarify entry naming the line, never an edit to the doc.
- The clarify file follows RULE 8b in full: short, visualised, every critique carrying its own
  `**→ Recommend:**` inline.

> This exists because the alternative was tried and failed. The owner deleted 14 discussion docs
> (~8,300 lines) that had my argument, my critique and my decision-log braided into the design — the
> plan was no longer previewable, and no longer the owner's. Separating the two files is what keeps
> the plan readable as a plan.

### 8. Don't settle open questions unilaterally

This is a collaborative design. When a decision is needed, put it in the relevant
clarity file as an option with its trade-offs and **ask** — do not quietly pick one and build on
it.

### 8b. How we discuss (owner)

Applies to the owner's requirement trees (`docs/business/`, `docs/technical/`) and to replies in chat.

1. **Write LESS markdown.** The owner previews these docs — a wall of prose is not reviewable.
   Short sections, tight tables, no restating. Prefer a table or a list over a paragraph.
2. **Always propose a recommendation.** Never lay out options and stop; say which one you would
   pick, in a line or two. This does not override RULE 8 — recommend, then let the owner decide.
3. **When the owner proposes a plan / architecture / idea, answer in this shape:**

   ```
   ## Critique
   ### Recommendation
   ## Question
   ```

   Critique names the weakness, Recommendation says what to do instead, Question is what you need
   back. The owner answers and clarifies — that is the loop. **That shape is the
   shape of the `_clarify.md` file** (RULE 7b) — it never goes in the owner's doc.
4. **The owner's doc is not yours to edit** (RULE 7b) — your response is the `_clarify.md` beside it.
5. **Do not lean on what this project already does.** Existing architecture, models and concepts are
   a **reference for discussion, never a justification**. Analyse them freely for weakness,
   trade-off and bug potential — "it is already built that way" is not an argument. This is RULE 1
   turned inward.
6. **When the owner decides, RECORD IT** in the `_decision.md` beside the doc, and delete the
   answered question from the `_clarify.md`.
7. **Always visualise.** We discuss to DESIGN, so every design doc carries diagrams — grains, flows,
   states, sequences, before/after. A picture is how the owner reads it. Mermaid, and it must parse
   (RULE 3: `npm run lint:mermaid`).
8. **Write the RESULTING DESIGN, not just the argument.** A response that is all critique and
   questions leaves the owner nothing to preview. Carry a **`## Proposed Design`** — the concrete
   outcome: tables, schema, components, flow. Critique says what is wrong, Recommendation says what
   to do, Proposed Design says **what it IS**. This lives in the `_clarify.md`
   (RULE 7b) as a proposal *for* the owner's doc — you never write it into the doc yourself.
9. **We are DIALECTIC — brainstorming together, not delivering verdicts.** The owner argues back and
   so should you: hold a position, defend it with the warehouse and the trade-offs, and change it when
   the counter-argument is better. Say "I think X because Y — what breaks?" rather than presenting a
   finished answer. The doc records the *current state of the argument*, so **prune it as points get
   settled** — a doc that only ever grows stops being previewable (RULE 8b.1).
10. **Every critique carries its own recommendation, inline.** A problem stated without a proposed fix
    beside it makes the owner scroll to a distant list and re-pair them. One `**→ Recommend:**` line
    under each point — or a `→ Recommend` column when the critique is a table. The standalone
    `## Recommendation` then holds only the CROSS-CUTTING decision, not a re-list.
11. **A decision is recorded with its VISUALISATION and SPEC — never as a bare verdict.** A closed
    decision carries the diagram and the concrete specification that makes it buildable, so it can be
    read on its own without mining the argument that produced it. This is what a `## Proposed Design`
    in a `_clarify.md` (RULE 8b.8) and an entry in a `_decision.md` both owe the reader.
    ⚠ **There is no decided/open split to maintain** — the owner's own doc IS the
    proposal (RULE 7b), and an empty heading there means "not designed yet", not "open question".

### 9. A list RPC over data that can grow MUST paginate

Any RPC returning a `repeated` result whose size **grows with the data** takes a required
`warehouse.common.v1.PageFilter page` and returns a `warehouse.common.v1.PageInfo page_info`. An
unpaginated growing list is a latent slow-query / out-of-memory bug that only bites once the table
is full — so the default is: **when in doubt, paginate.** Removing a page filter later is a
breaking change; adding one to a list that already hurts is an incident.

- **Complies today:** `TeamList`, `UserList`, `ProductList`, `TeamAccessList`, `UserTeams`. A
  capped typeahead like `SearchUser` (a `limit` of 1–20) satisfies the intent without a page
  cursor — it can never return "everything". `TeamAccessList` / `UserTeams` return one person's
  memberships (a handful in practice) but page anyway, for consistency — the bar is "returns a
  list", not "is currently large". A caller that needs the whole set (the team switcher) asks for
  a large first page.
- **Exempt — bounded reference data, and the proto says so.** There is none today: the courier
  catalogue that was the example (`ShippingList`) was replaced by `ShipmentChannelList`, which pages
  like every guideline List and whose picker asks for a large first page. An exemption is argued in
  the proto the day it is taken, and lapses the moment the data can grow unbounded.
- **The tree exception:** a picker that needs the WHOLE tree at once — `CategoryList` backing
  `CategorySelect` — cannot page, because a page is a flat window and a tree needs every node to
  assemble. A full-tree read is allowed ONLY as a deliberate, documented **picker feed**. A
  *browse / management* screen over the same growing data must still paginate (load a level's
  children by `parent_id`, which is naturally small). Never let a "load everything" read quietly
  become the backing for a growing management list.

### 10. The frontend is ALWAYS FRESH — and never blanks while it refreshes

`staleTime: 0` in [frontend/src/api/queryClient.ts](frontend/src/api/queryClient.ts). Every read
refetches on every mount, tab switch, page turn and filter change. (owner)

The people using this app work in pairs on a shared stock level, from a scanner and a phone at the
same shelf. "The number I am reading was true half a minute ago" is not a property a stock count can
have — **freshness here is correctness, not polish.** This reverses an earlier 30s window that
optimised for request count; that argument was answering a different question.

**The two halves are a PAIR. Never adopt one without the other:**

| | |
| --- | --- |
| `staleTime: 0` | *whether* we refetch → always |
| `placeholderData: keepPreviousData` | *what is on screen while it runs* → the previous rows |

Always-fresh **without** keeping the previous rows trades a stale screen for a flickering one — the
table tears down on every interaction instead of only on uncached ones. That is strictly worse than
what it replaced.

So, three requirements on any list:

1. **A paginated or filtered list spreads `listQuery`.** Not the raw option — the preset, so the
   reason travels with the setting and every list is findable by one name.
2. **It wraps its table in [`RefreshOverlay`](frontend/src/components/feedback/RefreshOverlay.tsx)**, with
   `busy={query.isFetching && !query.isPending}`. Kept rows with no indicator are a screen that
   silently lies about how current it is. The overlay waits 150ms before showing, so a fast refetch
   never flickers — that delay is the component's job, not the caller's.
3. **`isPending` is excluded from `busy`, always.** A genuine first load has no rows to keep and
   shows the page's own spinner; dimming an empty table behind a progress bar is two loading
   indicators for one wait.

⚠ **`listQuery` is NOT a global default, and must not become one.** It is right when a key change
*refines the same question* (page 2, the Fulfilled tab, supplier = Ani) and wrong when the key change
picks a *different subject*. A by-id detail hook keyed on product 5 would spend a beat rendering
product 5 under a URL that already says product 9 — which reads as the wrong record having loaded.
The two dozen by-id hooks stay on the plain default.

**The one buy-out is `referenceQuery`** — a picker feed or a name lookup (`TeamSelect`'s options, a
debounced product search, a team's shops). That data is read to LABEL something, not to work from; it
is re-read every time a dropdown mounts, several times per screen, and a stale courier name is
cosmetic where a stale stock count is not. Buy out **by name**, never by hand-writing a `staleTime`.
`useTeams` carries a `reference` flag because it is the one hook with callers on both sides.

Every picker reads through a query hook — no picker keeps a `useEffect` fetch or a session cache of its own:
`RackSelect` (`useRacks`, on the plain default) and, since #121, `CategorySelect`, `SupplierSelect`, the four
product pickers on `ProductPickerShell` and the courier catalogue (`useShipmentChannelCatalogue`) on
`referenceQuery`. Two picker reads are deliberately NOT bought out: the product pickers' READY/ONGOING figures and
the stocked pickers' pages are stock, and stay always fresh
([features/products/pickerQueries.ts](frontend/src/features/products/pickerQueries.ts)).

No page reads from its own `useEffect` either (#122) — what still calls a client directly is an ACTION (a download link
minted on click, an upload, an import stream, a password change). ⚠ **A form seeded from a read takes it ONCE per
record** ([lib/useSeedOnce.ts](frontend/src/lib/useSeedOnce.ts)), from the answer given since the screen mounted
(`isFetchedAfterMount`, never a cached one): always-fresh means the read answers again under the open form — an
invalidation, a closure saved beside it — and copying each answer into the fields would throw away what the person
typed. An edit form's reads also sit still while its own save runs (`enabled` as a function over
`isMutating({ mutationKey })`), so the save's invalidation does not re-read a form that is about to leave.

`refetchOnWindowFocus: false` **survives** this change and is not an inconsistency — it answers a
third question. The app is used with a scanner and a spreadsheet beside it, so focus is lost and
regained constantly; a refetch per alt-tab is a request storm, and staleness is already handled by
refetching whenever the screen actually asks something.

**One buy-out, by name:** a picker with NOTHING to offer whose helper opens the page that fills it in a new tab re-reads
its list when the person comes back, and only while it is still empty (the supplier popup: only its My Supplier tab,
while that is empty) — `rereadOnReturnWhileEmpty`
([api/rereadOnReturn.ts](frontend/src/api/rereadOnReturn.ts),
[a-helper-link-opens-a-new-tab](docs/business/inventory/restock_decision.md#a-helper-link-opens-a-new-tab)): the restock
form's supplier popup and account box, the accept page's placement picker. A picker with something in it never re-reads
on a tab switch. ⚠ Storybook's per-story QueryClient (`.storybook/preview.tsx`) leaves the rule at TanStack's default
(`true` — every stale query re-reads on a tab switch), so a story about what a return re-reads mounts
`withTheAppsFocusRule` (`.storybook/appFocusRule.tsx`), or an opt-in proves nothing.

### 11. A contradiction found in a design doc is RECORDED, not just fixed

Every design doc carries a **`# Contradiction`** section. When a decision is found to contradict
something already written, **fix it AND write it there** — with the example, the recommendation, and a
diagram (RULE 8b.7: everything is visualised). In a `guidelines/` doc that means fixing the text and
recording what went stale.

⚠ **`# Contradiction` lives in the `_clarify.md`, and nothing is fixed** (RULE 7b).
A contradiction inside the owner's plan doc is reported — quote both lines, say which one you think
is wrong, recommend — and the owner resolves it in their own file.

```
# Contradiction
## <what contradicted what>
   the EXAMPLE — the two statements, quoted, and which one was wrong
   → RECOMMEND — what to do, and what stops it recurring
   a mermaid diagram of the ripple
```

**Why this is a rule and not a habit.** A decision changes one paragraph and leaves five others
asserting the old answer — and stale text in a settled section is *worse* than an open question,
because it reads as authoritative. In practice one decision has repeatedly left several contradictions
behind, and the same places keep going stale: **any table where every case appears together** is where
they collect, because it is the only place a changed rule has to be restated N times.

- **Fixing silently is not enough.** The next decision will ripple the same way, and the record is what
  makes the pattern visible instead of feeling like bad luck each time.
- **Group by CAUSE, not by symptom.** Seven stale rows from one decision is **one** contradiction with
  seven sites — not seven entries.
- **Re-examine after every decision that touches a shared table**, and say plainly what was found. "No
  contradictions" is a real and useful answer; silence is not.

### 12. A decision is NAMED and LINKED, never numbered

In the requirement trees and `guidelines/`, every decision carries a **kebab-case name that says what it
decided** — `mint-per-layer`, not `F2` — and **every reference to it is a markdown link to the section
that defines it**, so the owner can click through and read it instead of scrolling to look it up. (owner)

```markdown
| [mint-per-layer](#mint-per-layer) | A transfer receipt mints ONE BATCH PER SOURCE LAYER in B |
…later, in prose…
⚠ [mint-per-layer](#mint-per-layer) removed the average, so a `nil` layer now stays `nil`.
…and across docs…
See [rack-order](fifo.md#rack-order) — the transfer out-leg has no rack rule yet.
```

An ordinal is a **label with no content**. It has to be looked up, it cannot be clicked, and it collides
the moment two sibling docs both reach their seventh decision — **`P7` already means the ledger's write
protocol in one doc and the transfer-FIFO rule in another**, which is why references had to be written
"ledger P7" / "batch_selection P7" to stay unambiguous.

- **The heading IS the name — alone, unpunctuated.** `## mint-per-layer`, so the anchor is exactly
  `#mint-per-layer` and never has to be guessed. A decorated heading like ``## `mint-per-layer` · the
  spec`` anchors to `#mint-per-layer--the-spec`, and that is how a link rots.
- **A bare name is an incomplete reference.** Writing the name without the link is the same lookup cost
  as a number, just friendlier — the link is the point.
- **Name the VERDICT, not the topic.** `mint-per-layer` beats `batch-minting`: the reference should read
  as a sentence — *"per `facts-travel`, `expires_on` copies verbatim"*.
- ⚠ **If a decision REVERSES, rename it and grep every reference.** That is the price of a name carrying
  its verdict, and it is the discipline HARD RULE 11 already requires.
- **The decided list at the top links; it does not restate.** One row per decision, its name linked to
  the section that holds the diagram and the spec (RULE 8b.11).

---

## Layout

```
go.mod       the Go module — rooted HERE, so backend/ and tools/ are one module (HARD RULE 3b)
proto/       the API contract — ONE place, one buf module, one generate
backend/     Go server (Connect RPC) — services/<service_name>/ (HARD RULE 2)
tools/san/   the operations CLI — a tool of the repo, not of the server (HARD RULE 3b)
frontend/    React + TypeScript (Vite), Connect RPC client
typescripts/ other TypeScript projects, each with its own package.json — dev_extension/: the PDC Developer Extension (Chrome, developer tools; its README); packages/connectrpc-service-worker/: the owner's @wargasipil/connectrpc-service-worker (a git submodule — his own repo, never edited here), read by San Warehouse Extension from its source
docs/business/    what the business needs — owner-written (HARD RULE 7)
docs/technical/   how it gets built — owner-written (HARD RULE 7)
docs/development_state/  how far each context has got — agent-written (HARD RULE 7)
docs/acceptances/  the owner's Given-When-Then checklist per small feature (see Development lifecycle)
guidelines/  programmer-authoritative service + code guidelines
docs/faq/    the team FAQ — every question already asked, with its answer (see below)
```

Generated code is committed (`backend/gen/`, `frontend/src/gen/`) but **never hand-edited** —
regenerate instead.

## The FAQ — record an answer once

Several people build this and people join. The same questions get asked, answered in chat, and
lost — and the second answer differs slightly from the first. [docs/faq/](docs/faq/) is where the
answer goes instead.

- **Answer a question that could be asked again → write it into `docs/faq/` the same day**, and add
  its row to [docs/faq/readme.md](docs/faq/readme.md) in the same commit. The `faq-create` skill does
  both.
- **The FAQ explains and points — it is never a second source of truth.** The authority stays
  `CLAUDE.md`, `guidelines/`, the code and the other `docs/`; an entry gives the short answer and
  links there.
- **"Not decided yet" is a valid entry** — say so and link the `_clarify.md` holding the open question (or say
  plainly that nothing has been written yet). Never settle an open design question in the FAQ
  (HARD RULE 8).
- **When a rule changes, grep `docs/faq/` in the same commit.** A wrong FAQ entry is worse than a
  missing one: it is confidently wrong and the reader has no reason to doubt it.

## The proto contract

One buf module at [proto/](proto/) serves both sides. A single `buf generate` emits the Go
server stubs and the TypeScript client together, so a contract change is one edit and one
command — no publish step in the middle of the design loop.

- Domain separation comes from **directories** (`proto/warehouse/<domain>/v1/`); evolution
  comes from **proto package versions** (`v1` → `v2`) — not from splitting the module.
- The proto package must match the directory (`warehouse.hello.v1` ⇢
  `proto/warehouse/hello/v1/`) — buf's `STANDARD` lint enforces it.
- After **any** `.proto` edit, run `buf generate` from `proto/` before building either side.
- **The plugins are `local:`, and they need NO Buf account.** They were `remote:` BSR plugins, which
  meant a token nobody's checkout had — and with `clean: true` a failed run **deletes `backend/gen`
  and `frontend/src/gen` before failing**, so the documented command was destructive on a fresh
  machine. Now `protoc-gen-go` and `protoc-gen-connect-go` are `tool` directives in the root
  [go.mod](go.mod) and `protoc-gen-es` is a devDependency in
  [frontend/package.json](frontend/package.json).
  - **`metric_generate` is the fourth plugin** — a `tool` directive too, `replace`d into
    [backend/pkgs/san_analytic](backend/pkgs/san_analytic/) (a folder of this repo with its own module, which imports
    nothing from the root). For every proto file holding a `(warehouse.analytic_base.v1.metric)` message it writes
    `<name>v1metric/<file>.metric.go` beside the connect package: one interface per metric, the request checks, the
    sort, the page and the answer ([san_analytic's decisions](docs/technical/packages/san_analytic/context_decision.md)).
    A service serving metrics writes only `New<Metric>Query` and the query behind it; never edit the generated file.
  - **Prerequisite: `cd frontend && npm install` must have run** — the TS plugin lives in
    `frontend/node_modules`, so generation fails without it.
  - **Run it from `proto/`.** Two plugin paths are relative to the working directory.
  - ⚠ **Never `go install` the plugins onto PATH instead.** A global `protoc-gen-go` is whatever
    another project needed, and generating with it rewrites every file with a different version
    stamp — exactly the drift CI checks for. **A generator and the runtime it generates against must
    be the same version**, which is what pinning them as dependencies enforces.

**A refusal is typed** ([each-service-declares-its-refusals-as-one-error-oneof](docs/technical/architecture/context_decision.md#each-service-declares-its-refusals-as-one-error-oneof)).
Every service declares the refusals a person can meet (InvalidArgument, FailedPrecondition, NotFound, AlreadyExists,
Aborted, OutOfRange, ResourceExhausted) as one `<Service>Error { oneof err }` in its proto, and sends each through
its error helper in `refusals.go` — `san_refusal.New`: the code as before, the English sentence as the message, the
wrapper as the detail; the frontend says the case in id / en. A fault (Internal, Unavailable, …) stays a bare
`connect.NewError`. `san_refusal`'s guard test fails a bare `connect.NewError` with a refusal code in every service on
its list. How to add one: [How does a service refuse a request?](docs/faq/contract.md#how-does-a-service-refuse-a-request).

`HelloService` is scaffolding — it exists only to prove the pipeline works end to end. Delete
it once a real domain service replaces it.

## Commands

| Task | Command |
| --- | --- |
| Start local Postgres (`:5433`) | `docker compose up -d` |
| Lint the contract | `cd proto && buf lint` |
| Regenerate Go + TS | `cd proto && buf generate` — needs Go and `frontend/node_modules`; **no Buf account** |
| Set up a checkout (fresh, or after a pull) | `go run ./tools/san dev setup` — submodules, docker, every migration, the supplier figures backfill, dev logins, categories, regions, npm install; idempotent, LOCAL database only |
| Run the whole dev stack (docker + API + UI) | `go run ./tools/san dev run` — one terminal, output prefixed per server, Ctrl-C stops all of it. Starts the Pub/Sub emulator too, and makes its topics and its PUSH subscriptions to the API (:8080) on every start, so every event consumer runs locally; and Jaeger, with the API's traces at http://localhost:16686 |
| Run the API (`:8080`) | `cd backend && go run ./cmd/app_development` |
| Build / vet / test Go | `go build ./... && go vet ./... && go test ./...` — **from the repo root**, so it covers `tools/` too |
| Fetch / test a submodule package | `git submodule update --init` after a clone (the build needs it), then `cd backend/pkgs/san_receipt_readers && go test ./...` — root `./...` never enters a nested module. A change there is committed and pushed **in the submodule first**, then committed here as a pointer move |
| Test the metric generator | `cd backend/pkgs/san_analytic && go vet ./... && go test ./...` — its own module, not a submodule, so root `./...` never enters it (CI runs it as `go test (san_analytic)`). After editing a test proto: `cd metricgen && buf build testdata/proto -o testdata/image.binpb`, then `go test -update` to rewrite the golden file — read its diff first |
| Migrations | `go run ./tools/san migrate <cmd> --service <svc>` |
| Operations CLI (`san`) | `go run ./tools/san user reset-password --username <u>` — from the repo root |
| Create the event topics + subscriptions | `go run ./tools/san pubsub ensure --project warehouse-dev --emulator` — **nothing else creates them** |
| Serve this checkout to a coding agent | `go run ./tools/san remote` — Connect RPC **and** MCP at `/mcp`; prints a token kept in `.san/remote-token.json` and REUSED across restarts (`--no-persist-token` for one run only); loopback by default |
| Serve it to a hosted agent (Claude Web) | `go run ./tools/san remote mcp --public-url https://<tunnel>` + a tunnel to `:8099` — MCP only. **Without `--public-url` it answers 403 to everything** |
| Run the UI (`:5174`) | `cd frontend && npm run dev` |
| Typecheck the UI | `cd frontend && npm run typecheck` |
| Build the UI | `cd frontend && npm run build` |
| E2E (starts both servers) | `cd frontend && npm run e2e` — needs Postgres **and** the Pub/Sub emulator (`docker compose --profile pubsub up -d`); its setup refuses to start without it and creates its OWN project's topics and push subscriptions (`warehouse-e2e` → :8081), so it never touches the dev server's events |
| Component workbench (`:6006`) | `cd frontend && npm run storybook` |
| Run every story's `play()` as a test | `cd frontend && npm run test:stories` |
| Build the static Storybook | `cd frontend && npm run build-storybook` |
| Build the Chrome extensions | `go run ./tools/san extension build [dev_extension\|san_warehouse_extension]` — no name builds both, dev_extension first. `dev_extension`: `npm install` when its packages are missing or stale, then typecheck + build into `typescripts/dev_extension/dist` ([its README](typescripts/dev_extension/README.md)); `san_warehouse_extension`: the frontend's typecheck + `vite.extension.config.ts` into `build/extension/san_warehouse_extension/` (`npm install` in `frontend/` only when `node_modules` is missing, or `--install`), built against the dev API unless `--api <address>` (and `--web <address>`) names another server. Each packed as `build/extension/<name>.zip`; load the folder unpacked in Chrome ([docs/tools/san.md](docs/tools/san.md#extension-build)) |
| Check every mermaid diagram parses | `cd frontend && npm run lint:mermaid` |

Both must run for the UI to reach the API. The server allows CORS from
`http://localhost:5174`; the client base URL is overridable via `VITE_API_URL`.

> The UI dev server is on **5174, not 5173** — another project on this machine dev-serves on
> 5173, and `strictPort` makes a collision fail loudly instead of silently drifting.

Smoke-test the API without the UI:

```sh
curl -X POST http://localhost:8080/warehouse.hello.v1.HelloService/SayHello \
  -H "Content-Type: application/json" -d '{"name":"world"}'
```

## Authorization — the "roling" system

**The ACL of the entire system lives in the `.proto` files.** A request *message* declares who
may call its RPC; one of its fields declares which team the call is scoped to. The access
interceptor reads both by reflection at request time. There is no policy table.

```proto
message TeamInfoUpdateRequest {
  option (warehouse.role_base.v1.request_policy) = {
    roles: [ROLE_ROOT, ROLE_ADMINISTRATOR, ROLE_SELLING_OWNER]
  };
  uint64 team_id = 1 [(warehouse.role_base.v1.use_scope) = true];
}
```

- **`request_policy` extends `MessageOptions`, not `MethodOptions`** — it goes on the REQUEST
  MESSAGE, not the `rpc`.
- **A message with no policy is DENIED.** Deny by default.
- The token carries **identity only, never a role**. Roles are read from the database per
  request (cached ~1 min, invalidated on every membership change), so revoking a role takes
  effect without reissuing tokens.
- **ROOT/ADMINISTRATOR in team 1** (the root team) bypass every scope check.
- **The admin team MONITORS, read-only** — `ROLE_ADMIN_OWNER`/`ROLE_ADMIN_ADMINISTRATOR`, in a team they hold no role in,
  pass only an RPC marked `option idempotency_level = NO_SIDE_EFFECTS` — in a WAREHOUSE or SELLING team only
  (`TeamKinds`, never the root or an admin team), never as an AI agent; `san_auth.IsMonitor`). It is the ONE read marker — an agent's credential is held to it too — so a new RPC is marked
  a read by reading its handler (no row, no event, no file), never by its name; an unmarked read fails closed for both.
- **The admin team's ONE write outside itself** — a request whose `request_policy` sets `admin_team_manages_selling: true`
  passes for those two roles in a SELLING team they hold no role in (step 8c, `TeamKinds.Selling`; never the root, an
  admin team or a warehouse, never an agent; `san_auth.IsAdminTeamWrite`, which `IsOverride` does not count). It is set on
  the ten supplier and store writes alone — create, update, delete, archive and unarchive of each
  ([the-admin-team-manages-every-teams-suppliers](docs/business/supplier/context_decision.md#the-admin-team-manages-every-teams-suppliers)),
  pinned by `TestAdminTeamManagesSelling_OnlyTheSupplierWrites` — adding it to any other write needs an owner decision.

**Where it lives:** [backend/services/user_service/access_interceptors/](backend/services/user_service/access_interceptors/)
— user_service owns identity and roles, so it owns the enforcement. Other services import it.
The generic primitives (JWT, reading the proto options, descriptor validation) are in
[backend/pkgs/san_auth/](backend/pkgs/san_auth/).

### Rules that are easy to get wrong

- **Never put a team-level role (`SELLING_OWNER`, `WAREHOUSE_ADMIN`, …) on a message with no
  `use_scope` field.** An unscoped roles-policy is evaluated against the root team, so those
  entries become **dead letters** — the proto claims something the system does not do. Either
  give it a scope, or narrow the policy to `[ROOT, ADMINISTRATOR]`.
- **Team scope is a message FIELD, never a header.** The frontend puts `team_id` in each request
  body; no interceptor can supply it.
- **Every guarded handler must get the interceptor.** It is built once in `service_api.go` and
  applied to all of them — mounting it per-handler is how policies end up as decoration.
- **`ValidateDescriptors()` runs at startup** and refuses to boot on a `use_scope` tag that is
  non-uint, nested, or duplicated. Each of those is silent at runtime otherwise.
- **Server streams are authorized on their request; client and bidi streams are refused.** A server
  stream's token is checked from its headers before the handler runs, and its one request is checked
  — policy, then scope — as connect-go reads it, before the handler's body sees it. Its ctx carries the
  identity and bearer from the start, and the scope, caller role and monitor mark once that request is
  authorized — a `san_auth.StreamScope` the read fills — so `GetScope` / `GetCallerRole` / `IsOverride`
  answer in a stream's body as in a unary call's.
  Client and bidi streams carry many messages and no one request, so they stay `Unimplemented`.
- **An AI agent's bearer (`wha_…`) only calls a READ** — an RPC declared `option idempotency_level = NO_SIDE_EFFECTS;`
  ([an-agent-only-reads-for-now](docs/business/mcp/context_decision.md#an-agent-only-reads-for-now)); anything else is refused
  before the handler, and a one-team credential is held to its team's scope. ⚠ Offering a new read to agents (a tool in
  [mcp_service](backend/services/mcp_service/)) means marking it — **and every RPC its handler calls with the forwarded
  bearer**, or the tool fails for agents only. The OAuth that mints the bearer is `user_service/agent_oauth`
  ([docs/services/mcp_service/rpc.md](docs/services/mcp_service/rpc.md)).
- The role lookup uses **`.Find()`, never `.First()`** — `First` returns `ErrRecordNotFound` for
  a non-member, and every request resolves the root team, where almost nobody is a member.

## Proto options carry policy — five of them so far

A recurring pattern in this system: **behaviour is declared on the proto message and read by
reflection at runtime**, so the contract is readable from the `.proto` alone.

| Option | Extends | Field | Declares |
| --- | --- | --- | --- |
| `warehouse.events.v1.event_config` | `MessageOptions` | 50001 | which Pub/Sub topic an event VARIANT belongs to |
| `warehouse.role_base.v1.request_policy` *(planned)* | `MessageOptions` | 50002 | who may call an RPC (see the roling section above) |
| `warehouse.analytic_base.v1.metric` | `MessageOptions` | 50003 | that a message is an analytic METRIC — its id, filters and groups (`docs/business/analytic/rpc_provide.md`); checked at startup by `san_metric.ValidateDescriptors` |
| `warehouse.analytic_base.v1.metric_sort` | `FieldOptions` | 50003 | that a metric's number field can sort a report, a rate's minimum sample, and what that sample counts (`rank_sample_field` — a field of the metric, or a column its query carries); checked at startup by `san_metric.ValidateDescriptors` |
| `warehouse.analytic_base.v1.field_stat_type` | `FieldOptions` | 50004 | what kind of number a metric's field is — `QTY`, `CURRENCY`, `RATIO` or `POSITION` (a balance, never summed over time). Required on every number field, checked at startup; the screen formats by it and draws one graph per type |

**The generated option package must be linked into the binary**, or `proto.HasExtension`
silently returns false and the option appears absent. It reads as a logic bug; it is a linking
bug.

### Events — [backend/pkgs/event_source/](backend/pkgs/event_source/)

An event names its own topic; a publisher never does:

```proto
message OrderPlaced {
  option (warehouse.events.v1.event_config).topic = "order-placed";
}
```

`TopicName(event)` unwraps the envelope's `oneof` and reads the SET VARIANT's topic,
`NewPubsubEventSender(client)` publishes there, and `NewMuxPushHandler` receives on an HTTP push
subscription, handing the handler a DECODED `*eventsv1.Event` (trace context rides in the message
attributes both ways). `EmptySender` validates and drops — use it in tests instead of a broker.

The sender takes the caller's identity as a PARAMETER, never from `ctx`; `SystemIdentity(agent)` is
what a caller with no user passes. Topics and subscriptions are created by
`go run ./tools/san pubsub ensure` and by nothing else — no service checks its setup at boot.

Local broker: `docker compose --profile pubsub up -d` (emulator on `:8085`, honours
`PUBSUB_EMULATOR_HOST`). `san dev run` and `dev setup` start it and run `pubsub ensure` for you — the emulator
keeps topics in memory, so they are re-made on every start.

> **Push subscriptions must have a dead-letter policy.** Pub/Sub treats any non-2xx as a NACK,
> so a permanently malformed message is redelivered forever. The handler cannot distinguish
> poison from transient, and silently ACKing bad payloads would lose them.

### Tracing — [backend/pkgs/san_tracing/](backend/pkgs/san_tracing/)

One OpenTelemetry trace runs from the browser's call through every RPC and every event to the listener
([a-trace-runs-from-the-click-to-the-listener](docs/technical/architecture/context_decision.md#a-trace-runs-from-the-click-to-the-listener)).
The browser records spans of its own — ONE TRACE PER PAGE VISIT, its calls, clicks (by `data-testid`) and browser
errors in it — and sends them to `POST /v1/traces` on `app_development`
([the-browser-records-and-exports-its-own-spans](docs/technical/architecture/context_decision.md#the-browser-records-and-exports-its-own-spans)):
`frontend/src/telemetry/` (the record loads with the page; the OpenTelemetry SDK after it, its own `telemetry` chunk),
the call span in `frontend/src/api/trace.ts` (`traceInterceptor`). A polled read passes `timerCall(context)` as its
call options so its refreshes are short traces of their own — a new `refetchInterval` read does the same.
`san_tracing.Setup` runs once at start (a Wire provider, before the mux): the W3C propagator always, the exporter only
when the config's `tracing.otlp_endpoint` (env `OTLP_ENDPOINT`) is set — empty = off, nothing fails.

- **The handler chain is trace → protovalidate → access**, built in ONE place (`handlerInterceptors` in
  `cmd/app_development/service_api.go`): `HandlerInterceptor()` (otelconnect, trusting the remote parent) must stay
  FIRST, or the access interceptor's `san_tracing.TagIdentity` has no span to write the caller onto.
- **A span carries ids, names, the status, the error text and the caller's identity — never a request body**, never a
  successful event's body (a failed event's `event.payload`, written by `event_source`'s push handler, is kept). Do
  not add a request message, a header value or a URL query to a span.
- Services call each other through the internal client, whose `san_tracing.Transport` carries `traceparent` — a new
  service-to-service client built on another `http.Client` drops the trace at that hop.
- **The browser's own spans come in at `POST /v1/traces`** (`san_tracing.Receiver`, mounted by `mountBrowserSpans` in
  `cmd/app_development/browser_spans.go` —
  [the-browser-records-and-exports-its-own-spans](docs/technical/architecture/context_decision.md#the-browser-records-and-exports-its-own-spans)):
  a valid session token or 401, the token's identity written over any the browser sent, only the `browserKeys`
  allow-list kept (never a URL query), 1 MiB per request, forwarded with the exporter's own options. A key the browser
  needs is added to `browserKeys` with a test — never one carrying a query, a body or screen text.
- Locally: Jaeger in `docker-compose.yaml` (viewer `http://localhost:16686`); `san dev run` points the API at it, and
  every other server (e2e, speed audit, a bare `go run`) exports nothing — [san.md](docs/tools/san.md#traces--jaeger).
- **Every call carries its page visit's trace**: `traceInterceptor` ([frontend/src/api/trace.ts](frontend/src/api/trace.ts)),
  first in `src/transport.ts`'s interceptor list (the web app and San Warehouse Extension alike), opens the call's span
  as a child of the visit and sends its `traceparent`. ⚠ `traceparent` + `tracestate` are on every server's CORS
  allow-list (`withCORS` in `cmd/app_development` and `cmd/shipment_service`): a new server the browser calls adds them,
  or every call dies at the pre-check.
- **An UNEXPECTED error shows its code** — Internal, Unknown, DataLoss, Unavailable, DeadlineExceeded (no answer is
  Unknown): a toast saying `rpcError(err)` draws *Kode: <first 8 of the trace id>* under its message, a copy button
  giving the full id. The toast host's wrapped `toaster.create` (`components/feedback/Toaster.tsx`) does it ONCE —
  never add a code at a call site; a refusal in words shows none, and an error drawn inline (not in a toast) shows none.

### Caching — [backend/pkgs/san_caches/](backend/pkgs/san_caches/)

One `CacheManager` interface, three implementations, one shared codec (proto → protobuf,
everything else → JSON), so they cannot disagree about what a cached value looks like.

| | Use for | |
| --- | --- | --- |
| `NewRedisCacheManager` | production | shared across processes — an eviction on one instance is seen by all |
| `NewMemoryCacheManager` | local dev, tests | ⚠ **per-process eviction.** Revoke on instance A and instance B serves stale until its TTL lapses. Anything whose freshness is a *correctness* property (authorization) needs Redis in production. |
| `NewSkipCacheManager` | tests, debugging | every Get is a miss |

- A miss returns **`ErrCacheMiss`**, never a bare error — a caller must be able to tell "not
  cached" (normal) from "the cache is broken" (alert-worthy).
- **`DelNamespace` matches a literal prefix.** Delimit it: `"role:1"` would also evict
  `"role:11"`. End the namespace with a separator — `"role:1:"`.
- Redis runs on **`:6380`** (`docker compose up -d redis`). Run the conformance suite against
  it with `REDIS_ADDR=localhost:6380 go test ./pkgs/san_caches/...` — the same suite runs
  against both implementations.

## Stack

- **Contract** — protobuf + [buf](https://buf.build) v2 (single module), Connect RPC.
- **Backend** — Go 1.25, `connectrpc.com/connect`, h2c, plain `net/http` mux.
  Dev CLI: `urfave/cli/v3`. Migrations: `pressly/goose/v3` (Postgres via `pgx`).
- **Frontend** — React 18, TypeScript, Vite, **Chakra UI v3**, react-router-dom v7,
  `@connectrpc/connect-web`, Playwright for e2e, Storybook 10 + Vitest browser mode for components.
  Connect-ES v2 needs no separate service plugin: `protoc-gen-es` emits the service
  descriptor, and the client is `createClient(HelloService, transport)`.

### Frontend structure — `layouts/`, `pages/`, `features/` (owner, #199)

```
frontend/
  .storybook/         the workbench: main/preview config, the stub transport, the fixtures
  extension/          San Warehouse Extension's HTML pages (sidepanel.html, options.html) + public/ (manifest.json, icons)
  vite.extension.config.ts  its build → build/extension/san_warehouse_extension/ (load unpacked)
  src/
    layouts/          the shell — TWO of them, and exactly one mounts (see below)
      Layout.tsx      the picker: a breakpoint chooses desktop or mobile
      shell.ts        the breakpoint — both shells read it
      nav.ts          the menu, the "where am I" match, the bottom bar — SHARED
      pageTitle.ts    the browser tab's title — the rule; PageTitleProvider.tsx writes it (ShellPageTitle, usePageTitle)
      TeamSwitcher.tsx  shared: the sidebar's card, and the phone tab bar's centre bubble
      desktop/        DesktopLayout (sidebar beside the page, no top bar), Sidebar
      mobile/         MobileLayout (the page and a bottom tab bar, no top bar), BottomNav, MenuSheet
    pages/<page>/
      index.tsx       THE page component — one directory per SCREEN
      components/     used by THIS page and nothing else
    features/<domain>/  queries + anything shared by SEVERAL pages of one domain
    components/<group>/ the design system (see below) — shared app-wide, grouped
                      by KIND, each with its <Component>.stories.tsx beside it
    api/ lib/ i18n/ gen/ theme.ts router.tsx
    telemetry/        the browser's own spans — one trace per page visit (recorder.ts, first paint) and the
                      OpenTelemetry SDK + exporter loaded after the page (sdk.ts, exporter.ts) → POST /v1/traces
    extension/        San Warehouse Extension's code — entries/ (sidepanel, options, background: main.ts the CS build's
                      service worker, dev.ts the dev copy's = main.ts + San Remote; content/: the wallet page's
                      filter scripts — both builds — and the DEV copy's page-client scripts), pages/<screen>/,
                      shopee/, i18n/ (its own `swx` namespace), platform.ts (every chrome.* call), chrome.d.ts,
                      servers.ts (its API / web-app addresses — the settings page), services/ (the Connect services
                      its service worker serves — served.ts the ONE list, routes.ts their routes — and the pages' one
                      transport seam to them), sanRemote/ (the DEV copy's link to San Remote's hub), serviceClients/
                      (the DEV copy's page clients, `window.shopeeOrderServiceClient`: the clients, the bridge, their
                      message protocol), walletFilter/ (the wallet page's own filter: the MAIN-world hook, the bridge,
                      their messages, the panel's `useWalletPageFollow`)
```

**The extension is a second build of this project, and the web app never imports it**
([the-san-warehouse-extension-is-a-second-build-of-the-frontend](docs/technical/frontend/san_warehouse_extension_decision.md#the-san-warehouse-extension-is-a-second-build-of-the-frontend)).
`src/extension/` reuses `components/`, `features/`, the login and `gen/` as they are; its screens mount main.tsx's
providers themselves (`entries/mount.tsx`, a MemoryRouter) and keep their team in the extension's localStorage
(`team.tsx` → TeamProvider's `teamId`). Its server addresses too: the settings page (options.html — the panel's ⚙, the
icon's Opsi) saves an API and a web-app address there (`servers.ts` — empty = the build's, the web app follows the API,
as `san extension build --api/--web`), and `src/api/apiBase.ts` lets the saved API win ONLY when the extension's build
defines `VITE_SWX` (`vite.extension.config.ts`) — the web app, Storybook and vitest keep the build's address; its key
lives in apiBase.ts so the web app never imports `src/extension/`. The toolbar icon has no popup: a click opens the side
panel on that tab and again closes it (`entries/background/main.ts` → `platform.ts` `toggleSidePanel`); the settings
page signs out and saves the server, and every open panel follows through the shared localStorage's `storage` event
(`sharedStore.ts`)
([the-icon-opens-the-panel-and-settings-is-the-extensions-page](docs/technical/frontend/san_warehouse_extension_decision.md#the-icon-opens-the-panel-and-settings-is-the-extensions-page)).
Its text is the `swx` namespace in `src/extension/i18n/{en,id}.json`, read as `t("swx:<key>")` — the app's
`keys.test.ts` does not see those keys; `src/extension/i18n/keys.test.ts` checks them.
Its parts talk through the owner's `@wargasipil/connectrpc-service-worker`
([its-parts-talk-through-connectrpc-service-worker](docs/technical/frontend/san_warehouse_extension_decision.md#its-parts-talk-through-connectrpc-service-worker)):
the service worker serves Connect services (`services/`, contracts in `proto/san_warehouse_extension/` — never mounted on
the app server), the side panel calls them through `services/serviceWorkerTransport.tsx` (stories and tests pass
`createRouterTransport` over the same routes) — `ShopeeOrderService.OrderInfo` for an active Seller Centre order page,
`ExtractOrderList` for the order LIST page (`pages/sidepanel/queries.ts` `usePanelPage`, a query keyed by the tab's
address; the list's rows open their order through OrderInfo,
[the-panel-lists-the-shopee-order-list](docs/technical/frontend/san_warehouse_extension_decision.md#the-panel-lists-the-shopee-order-list)).
Both are on the panel's **Pesanan** tab: under its header the panel has two tabs — Pesanan, every state it shows (signed
out, not an order, the order with Send To, the list), and **Penyelesaian**, Seller Centre's wallet transactions (*Saldo
Saya* — `ShopeeSettlementService.ExtractSettlementList`, `services/shopeeSettlement.ts`; `pages/sidepanel/components/SettlementList.tsx`:
Semua / Masuk / Keluar over Bulan Ini / Minggu Ini / 30 Hari, Muat Lagi by Shopee's cursor; it mounts the first time its tab is
picked and reads only while picked; each row is named in Shopee's own words — by Shopee's own `txn_title` when it carries
one (a KEY of the wallet page's catalogue: the table below when it names that key, else the words the wallet reader finds
for it in the Indonesian catalogue files the Seller Centre tab has loaded — `…/id.col<n>.json` resource entries, no address
in the code; a failure there never fails the read), else by its `transaction_type` from ONE static table,
`shopee/walletLabels.ts` (derived from the wallet page's catalogue, each title with its catalogue key — a type Shopee adds is
a line there; 478 479 483 484 are not resolved), Shopee's `comment` is never drawn raw (`walletNoteOf`: a JSON note's
labelled fields only), Shopee's `reason` shows as *Alasan Penyesuaian*, and a tap opens
the transaction's detail in place; while Seller Centre's wallet page is the active tab it follows THAT PAGE's own filter
instead — its time and types sent verbatim (`ExtractSettlementListRequest.transaction_types` / `begin_time` / `end_time`),
its own direction and period hidden, a new read at each of the page's list requests — through the wallet page's content
scripts below (`walletFilter/follow.tsx`),
[penyelesaian-lists-shopees-income](docs/technical/frontend/san_warehouse_extension_decision.md#penyelesaian-lists-shopees-income));
signed in to the warehouse it also syncs rows to OUR settlement BY HAND (`components/WalletSync.tsx` — a shop picker at its
top, opening as Kirim's does (below: the remembered shop, else the team's only Shopee shop); a mark per row from `SettlementImporterService.ShopeeWalletSyncState`, ONE call
per page of rows — a read that fails says so under the picker, `rpcError`'s words + Coba lagi, its page's rows unmarked and
unoffered (#284); a checkbox on each syncable row + #274's sticky bar, a row's own Sinkronkan in its detail, a confirm naming
the shop and the count, then `ShopeeWalletSync` at most 200 a call — each row in the panel's words, its `title` (the row's
label) and its note readable (`syncNoteOf` over `settlementNoteOf`, never Shopee's raw `comment`; the server stores
`title · note`, [a-synced-row-reads-as-the-panel-shows-it](docs/business/settlement/settlement_importer_decision.md#a-synced-row-reads-as-the-panel-shows-it))
— the answer in place and the marks read again — rules in
`pages/sidepanel/walletSync.ts`, calls in `queries.ts` through the app's own importer client, never the service worker;
signed out the tab lists as before with one line;
[the-extension-syncs-shopee-wallet-transactions](docs/business/settlement/settlement_importer_decision.md#the-extension-syncs-shopee-wallet-transactions));
the pick is React state in `SidePanel` (Pesanan on every open, kept across a page change) and both panels stay mounted
([the-panel-has-two-tabs-pesanan-and-penyelesaian](docs/technical/frontend/san_warehouse_extension_decision.md#the-panel-has-two-tabs-pesanan-and-penyelesaian)).
OrderInfo always reads in a background tab it opens and closes; ExtractOrderList reads in a tab already showing that
address when there is one (`platform.ts` `BackgroundTabs.find` — every fake `BackgroundTabs` in tests and stories
carries it), else the same way; `ShopUsername` (the signed-in shop's Shopee username, id and name — the panel's header
shows the username: `pages/sidepanel/shopUsername.ts` `useShopUsername`, one query read when the panel opens and again
when the active tab becomes a Seller Centre page, drawn by `components/ShopTitle.tsx`, the extension's name while it is
not known; it is also the DETECTED shop both shop pickers — Kirim's and Sinkron ke toko's — remember a person's pick for,
in chrome.storage.local (`pages/sidepanel/shopMemory.ts` `useShopPick`, the ONE module both use; keyed by Shopee's shop id,
else the username; through `platform.ts` `extensionLocalStore`): each starts on the person's pick → the remembered shop
when its own list holds it → the team's only writable Shopee shop → empty, a dim *Diingat untuk {username}* under a
remembered start,
[the-panel-has-two-tabs-pesanan-and-penyelesaian](docs/technical/frontend/san_warehouse_extension_decision.md#the-panel-has-two-tabs-pesanan-and-penyelesaian);
every story of the live panel `SidePanelForTab` wraps its transport in the story kit's
`answeringShopUsername`, so its own fake tabs and request log never see that read) reads in ANY open Seller Centre page
(`find`'s site form, `https://seller.shopee.co.id/*`), else in a background
tab of Seller Centre's home — both through ONE helper, `services/shopeeOrder.ts` `readWhereShownElseNewTab` (exported; ExtractSettlementList reads ShopUsername's way through it). ⚠ Seller Centre's `get_order_list_card_list` takes at most 5 ids a call (6+ →
code 120410353): `services/shopeeOrder.ts` `orderListPage.cardBatch`. The package comes from the submodule's SOURCE — an alias + `resolve.dedupe:
["@connectrpc/connect", "@bufbuild/protobuf"]` in `vite.extension.config.ts` and `vitest.unit.config.ts`, and tsconfig
`paths` (which also pin the package's own Connect/protobuf imports to `frontend/node_modules`'s ESM types); only
`src/extension/` imports it (the background and side-panel entries, the dev copy's `sanRemote/hubLink.ts` and its page-client bridge, and unit tests), so the web app's bundle never carries it. ⚠ `platform.ts` imports nothing: the service
worker loads it, and `api/apiBase.ts` reads `window` when it loads.
Build: `go run ./tools/san extension build san_warehouse_extension` — the frontend's typecheck, then `node node_modules/vite/bin/vite.js build --config vite.extension.config.ts`, packed as `build/extension/san_warehouse_extension.zip`; that folder is the **staging** copy. **`npm run dev` also rebuilds the DEV copy** on every save (`extensionDevWatch` in `vite.config.ts`, a `--mode development --watch` child) into `frontend/dist-extension/`, named *San Warehouse Extension (dev)* — only on a plain `npm run dev` / `san dev run` (`src/extension/devWatch.ts`: e2e dev servers set `VITE_API_URL` and skip it, Storybook and vitest skip it, `SWX_WATCH=0` turns it off); the web app's dev server ignores that folder.
**The dev copy also carries San Remote** ([the-dev-copy-carries-san-remote](docs/technical/frontend/san_warehouse_extension_decision.md#the-dev-copy-carries-san-remote)):
`--mode development` builds `entries/background/dev.ts` — main.ts as it is (the ONE `serveServiceWorker`) plus
`sanRemote/hubLink.ts`, San Remote's attach loop around our routes, so the hub's tab / `exec` commands run in that
browser and `ShopeeOrderService` is a hub worker service — and its manifest adds `userScripts`, `alarms` and
`<all_urls>`; the CS build stays main.ts alone, its manifest the public file (`buildManifest.ts` `isDevCopy` /
`backgroundEntry` / `devManifest`). San Remote's modules come from the submodule's SOURCE (`@san_remote/extension` →
`backend/pkgs/san_remote/extension/src`, the same alias + `dedupe` + tsconfig `paths` recipe, `react/jsx-runtime` pinned too);
never import its `background/index.ts` (it starts its own `serveServiceWorker`) and never edit the submodule. To drive
it: `san_remote serve --extension-id <the dev copy's id> --extension-id kmlmiiljeiakjbilabmpdiegmoagkmkg` (the hub
address is San Remote's own setting, default `http://127.0.0.1:7476`; a builder's smoke runs its own `serve --listen
127.0.0.1:<port>` and sets `server` in the copy's chrome.storage.local), **Allow User Scripts** on the copy's card for
`exec`; `san_remote browsers` then lists it with its worker services. A config change reaches the dev copy only after
`npm run dev` restarts.
**The dev copy also puts a page client per served service in Seller Centre and localhost pages** ([the-dev-copy-puts-serviceclient-in-the-page](docs/technical/frontend/san_warehouse_extension_decision.md#the-dev-copy-puts-serviceclient-in-the-page)),
for debugging from that page's DevTools console: `window.<service name in lowerCamel>Client`, derived from the
descriptor — `await shopeeOrderServiceClient.OrderInfo()` on an order page, `await shopeeOrderServiceClient.ExtractOrderList()`
on the order list page, `await shopeeOrderServiceClient.ShopUsername()` on any of them (no argument = this page's URL
for an RPC whose request has a `url`, else `{}`; each RPC by its proto name,
each call one `console.groupCollapsed`); there is no `window.serviceclient`. Two content scripts only the dev manifest
lists (`buildManifest.ts` `DEV_CONTENT_SCRIPTS`, on `seller.shopee.co.id`, `seller-id.tokopedia.com`, `localhost`, `127.0.0.1`):
`entries/content/serviceClientsMain.ts` in the page's MAIN world defines the globals, `serviceClientsBridge.ts` in the
isolated world forwards ONLY served RPCs from the page's own window to the worker (`createServiceWorkerTransport()` +
`createClient`, `fromJson`/`toJson`). A new service goes into `services/served.ts` `SERVED_SERVICES` — the ONE list the
worker serves (`servedRoutes()`, which San Remote's hub link announces) and the page clients read, so it gets its own
`<name>Client` by itself (today `ShopeeOrderService` and `ShopeeSettlementService` → `window.shopeeSettlementServiceClient`, then TikTok Shop's `TiktokOrderService` / `TiktokSettlementService` → `window.tiktokOrderServiceClient` / `window.tiktokSettlementServiceClient` — `ShopIdentity` reads the open TikTok shop (#307, the panel's header), `OrderInfo` / `ExtractOrderList` its orders (#308, Pesanan on a TikTok tab: the same `OrderCard` / `OrderList` with a `marketplace` prop, `pages/sidepanel/components/TiktokOrders.tsx`), `ExtractSettlementList` / `ExtractSettlementDetail` its settlements (#311, Seller Center's Transaksi page) — the panel picks its view by `src/extension/marketplace.ts` `marketplaceOfUrl`, [the-panel-also-reads-tiktok-shop](docs/technical/frontend/san_warehouse_extension_decision.md#the-panel-also-reads-tiktok-shop)); two served
services must never map to one global name (a unit test). Each content script is its own IIFE build
(`contentScriptsPlugin` in `vite.extension.config.ts` — Chrome cannot load a content script's `import`s), in every mode,
for the list `buildManifest.ts` `contentScriptsOf(dev)` names: the CS build gets ONLY the wallet page's pair (minified, no
maps), so its manifest is the public file plus that one `content_scripts` key. **Both builds carry two content scripts on
the wallet page** (`https://seller.shopee.co.id/portal/finance/wallet/*`, `WALLET_CONTENT_SCRIPTS`, at `document_start`):
`entries/content/walletFilterMain.ts` (MAIN world, `walletFilter/pageHook.ts`) READS — never changes — the page's own
`get_wallet_transactions` body through its wrapped `fetch` / `XMLHttpRequest` (a body with a `cursor` is the same filter,
not a new one); `walletFilterBridge.ts` (isolated, `walletFilter/bridge.ts`; its Chrome calls are `platform.ts`
`walletPageRuntime`) keeps the last filter, sends each new one (`chrome.runtime.sendMessage`, kind `swx-wallet-filter`) and
answers the panel's `chrome.tabs.sendMessage` ask; the panel follows only its active tab's messages (`sender.tab.id`).

**A phone gets a DIFFERENT SHELL, not the desktop one squeezed.** `Layout` reads one media query
(`useIsMobile`, Chakra's `md`) and mounts `DesktopLayout` — a persistent 258px sidebar beside the page,
no top bar — or `MobileLayout`: the page with **no top bar either**, and navigation moved to a **bottom
tab bar** the thumb reaches, carrying this team's destinations, the workspace bubble in its centre, and
**More**, which opens the full menu as a sheet from the bottom. There is no hamburger on a phone. Neither
shell names the screen over the page: the page's own title does, and the lit menu item or tab says where you are
([the-desktop-shell-has-no-top-bar](docs/technical/frontend/context_decision.md#the-desktop-shell-has-no-top-bar),
[the-phone-shell-has-no-top-bar](docs/technical/frontend/context_decision.md#the-phone-shell-has-no-top-bar)).
The BROWSER TAB names it as well — `<the lit item's name> · PDC Warehouse`, a detail page adding its record
([the-browser-tab-names-the-page-and-its-record](docs/technical/frontend/context_decision.md#the-browser-tab-names-the-page-and-its-record)):
`ShellPageTitle` (Layout, above both shells) writes it from nav.ts `activeTitle`, a page adds its part with
`usePageTitle({ record, heading })`, and only a frame writes — the extension's pages keep their own title.

- ⚠ **Exactly ONE shell mounts** — a JS breakpoint, never `hideFrom`/`hideBelow`. Hiding one with CSS
  renders both: two `<Outlet/>`s (every page mounted twice), two `navigation` landmarks, and two of
  every `data-testid` the e2e reach for.
- **Everything that THINKS is shared**: `nav.ts` builds the menu from the team's type and your role,
  answers "where am I" (longest-prefix), and decides the bottom bar; `shell.ts` owns the breakpoint. No page
  has a background of its own ([every-page-is-on-one-canvas](docs/technical/frontend/context_decision.md#every-page-is-on-one-canvas)).
  A rule living in one shell is a rule the other one breaks.
- **The bottom bar's three tabs are a DECISION, filtered against the real menu** (`bottomBarFor`) — a
  tab is never offered for a screen this team's menu does not contain.
- Each shell is reviewed and tested directly in Storybook (`Layouts/Desktop/*`, `Layouts/Mobile/*`);
  `Layout` itself has no story, because the runner has one fixed viewport.

**One directory per PAGE, named for the screen** — `pages/order-create/`, not
`pages/orders/new/`. Flat and route-descriptive, so every directory has exactly one `index.tsx` and
the `components/` beside it can only mean that one page. A nested tree mirroring the URLs makes
`components/` ambiguous the moment a parent and a child both have one.

**The test for where a file goes is HOW MANY PAGES USE IT:**

| Used by | Goes in |
| --- | --- |
| one page | `pages/<page>/components/` |
| several pages of one domain | `features/<domain>/` |
| the whole app, and it is a UI primitive | `components/` (the design system) |

A `queries.ts` is almost always `features/`, because a domain's reads are shared by its list, its
detail and its form. Two of the pickers (`CategorySelect`, `ShippingSelect`) had been living in domain
folders while being curated gallery components — if a component exports a `description`, it belongs in
`components/`.

> ⚠ **`pages/<page>/components/` means ONLY THIS PAGE.** The moment a second page imports one, it has
> become a domain component and belongs in `features/`. Leaving it where it was is how a page
> directory quietly turns into a domain module and the rule stops meaning anything.

### The design system

**A NEW SCREEN STARTS FROM [context_decision.md](docs/technical/frontend/context_decision.md)** — the owner's rules for
EVERY screen (bold table headings and no row hover — bands only on the Analytic page, example placeholders, icons on actions, the growing pager, a Mobile story, …). Read its index
before building or reworking a screen, and apply every row. (owner, 2026-10-10) These rules used to be recorded only in
the file of the screen they were first said on, so the next screen never read them and the owner had to ask again.
⚠ **A rule the owner gives on a second screen is a rule for every screen** — record it in `context_decision.md`, not in
the page's own `_decision.md`.

**BEFORE writing any frontend, look for a shared component that already does it.** (owner, #143)
`frontend/src/components/` holds 39 of them, **grouped by kind**, every one with a **Storybook**
story beside it (`<Component>.stories.tsx`). `cd frontend && npm run storybook` is the fastest way
to see what exists; `graphify query "what shared components exist for <the thing>"` works too.

| `components/<group>/` | | |
| --- | --- | --- |
| `pickers/` | 16 | choose a thing — every `*Select`, `ProductPicker`, `AddressPicker`; `SelectSheet`, a select's drawer on a phone ([a-phones-pickers-are-drawers](docs/technical/frontend/context_decision.md#a-phones-pickers-are-drawers)) |
| `datetime/` | 6 | the date/time family — the pickers, plus `PeriodGrainPicker`, the resolution a range is read at |
| `entity/` | 5 | show a product / a team / a shop / a person the same way everywhere |
| `badges/` | 10 | a status or a kind, in its ONE standard colour — and `BrandLogo`, a marketplace's or a courier's logo before its name |
| `feedback/` | 8 | what the app says back — `ConfirmDialog` (a third way out with `extraAction`), `EmptyHint`, `IconHint` (an icon's words on hover, in Chakra's tooltip — [an-icons-words-are-chakras-tooltip](docs/technical/frontend/context_decision.md#an-icons-words-are-chakras-tooltip)), `ImagePreview` (a small picture opened big — [a-small-picture-opens-its-preview](docs/technical/frontend/context_decision.md#a-small-picture-opens-its-preview)), `ListSkeleton`, `ReadyLine` (by a save button: the first thing missing, or ✓ ready), `RefreshOverlay`, `Toaster` |
| `chrome/` | 31 | app furniture — `DialogSheet` (a picker's frame: a dialog on a desktop, a drawer on a phone), `IdentityCard` (which record a dialog acts on, at its top — each domain's card fills it: `RestockIdentityCard`, `OrderIdentityCard`, … — [an-act-names-its-record-and-its-status-move](docs/technical/frontend/context_decision.md#an-act-names-its-record-and-its-status-move)), `BulkBar` (what is done to a list's TICKED rows: one card above the table: its icon and title stay, the line under them an instruction until a tick, then the count, and the list's actions stand at the right — [a-lists-ticked-rows-act-from-the-bulk-card](docs/technical/frontend/context_decision.md#a-lists-ticked-rows-act-from-the-bulk-card); on a phone no card: from the first pick on it is at the screen's foot, in the tab bar's place, so a page draws it LAST in a root carrying `FILLS_PHONE` — [a-phones-bulk-bar-is-at-the-foot](docs/technical/frontend/context_decision.md#a-phones-bulk-bar-is-at-the-foot)), `PickAllLine` (the line over such a phone list: how a card is picked, then *Pilih semua*), `HoldHint` (the line over a phone list whose cards open their record on a tap and their acts on a HOLD — `useHold` + `RowMenuSheet`, no ⋯ on the card — [a-phone-card-with-acts-is-held-for-them](docs/technical/frontend/context_decision.md#a-phone-card-with-acts-is-held-for-them)), `FilterBar` (with `FilterMore`: the lesser filters behind one Filter button on a desktop — a draft panel with Reset and Terapkan on its right; and `applied`: a small line under the strip naming each of the panel's filters as a chip with its ×, while the strip's Clear becomes Reset — there from the start, disabled while nothing narrows), `FilterSearch` (`fill`: all the room the strip leaves), `FilterChips` (and `FilterChipSet`, several at once), `FilterPanel`, `StatsToggle`, `DetailSection`, `SectionNav`, `GrowingPager`, `SortableHeader`, `HeaderActions` (a header's actions from one list — three at most on a desktop, [a-desktop-header-shows-three-actions](docs/technical/frontend/context_decision.md#a-desktop-header-shows-three-actions)), `CompactActions` (a phone header's actions), `RowMenu` (a list row's not-crucial actions: `RowMenuDots`, the ⋯ in the desktop row's last cell, a dropdown under it; `RowMenuButton`'s ⋯ + bottom sheet on a phone's block), `RowStepButton` (a row's ONE crucial step: a short label, the full name in its tooltip), `RowTagsPopup` (what a row menu's *Ubah Tag* opens on every tagged list: a dialog as the menu's other edits, a bottom sheet on a phone, the domain's Tag box `compact` inside), `CopyText`, `SearchMark` (what a list's search matched, in yellow, only where that search really reads — [a-search-marks-what-it-found](docs/technical/frontend/context_decision.md#a-search-marks-what-it-found)), `FootActions` (a phone page's acts at the screen's foot; `outlined` when the act is not the record's next step), `Logo`, `Pagination`, `ColorModeToggle`, `TimelineHead` (a timeline step's first line: its date — *16 Desember 2026 11:11* on a wide timeline, *16 Des 11:11* on a narrow one, by the timeline's own width — and who did it, their card in a popover — [a-timeline-step-is-headed-by-its-date-and-person](docs/technical/frontend/context_decision.md#a-timeline-step-is-headed-by-its-date-and-person)), `FoldSection` (a page laid out as Settings — Settings, Profile: a card that folds from its title, the fold remembered under the page's own key) |
| `inputs/` | 3 | a typed value, formatted or masked — money, a password, a file (`FileDropField`: dropped or picked into a box across the form, refused on the field — [a-file-is-refused-on-the-field](docs/technical/frontend/context_decision.md#a-file-is-refused-on-the-field); `FilesDropField` the same box for several; only the uploads the owner names take it — [an-upload-the-owner-names-is-a-drop-box](docs/technical/frontend/context_decision.md#an-upload-the-owner-names-is-a-drop-box)), a quantity (`QuantityInput`'s `fill`: one box across the form, − and + round and 4px off the figure, at its two ends on a phone, `boxed` the same box in a row, `size="sm"` either a size down — [a-count-at-the-door-is-a-box-across-the-form](docs/technical/frontend/restock_decision.md#a-count-at-the-door-is-a-box-across-the-form)) |
| `charts/` | 1 | a graph — `LineGraph`, on Chakra's `@chakra-ui/charts` ([a-chart-is-chakras-chart](docs/technical/frontend/context_decision.md#a-chart-is-chakras-chart)); a screen never draws Recharts itself |

The **Storybook sidebar mirrors these folders one-for-one**, so "where does this live?" and "where do
I find it?" have the same answer. A new component goes in the group it belongs to and its story's
`title` is `Components/<Group>/<Name>` — if neither is obvious, the component is probably two things.

**A `features/<domain>/` component stories as `Features/<Domain>/<Name>`**, by the same mirror. It is
not design-system furniture — it knows a domain — so it does not belong under `Components/`, and a
domain component shared by several pages is exactly the thing that needs a story most: nothing else
pins its rules. `Features/Orders/OrderSummary` is the first.

This is not only about saving effort — **a re-implementation is how two screens start disagreeing.**
The pickers carry rules learned the hard way and invisible from the outside: `RackSelect` keeps
"unplaced" *selectable* while its placeholder stays disabled, because a place is not an absence
(#136/#139); `SupplierSelect` and `ShippingSelect` had that exact bug and were fixed in #131;
`ProductListItem`'s stock badge is shown even at ZERO, because out-of-stock is the case worth seeing
(#138). A fresh `<select>` gets none of that — and each of those rules is now a story that fails if
somebody removes it.

If nothing fits, prefer **extending the shared component over forking it** — and if you do add one,
it needs an `export const description` and a story file in the same change (see below).

**Build UI from Chakra UI v3 components — reach for a raw native element only on explicit
request.** A control, a layout, a piece of chrome should be a Chakra component (`Button`, `Field`,
`Select`/`NativeSelect`, `Table`, `Dialog`, `Stack`, …), never a hand-rolled `<button>`, `<input>`,
`<select>`, or a bare `<div>` styled by hand — Chakra components carry the theme's sizing, spacing,
colours, and a11y wiring, and skipping them is how an app drifts off its design system. For a rich
picker (searchable, multi-level) prefer Chakra's composable `Select` over `NativeSelect`. If a
native element is genuinely needed, get an explicit ask first.

**Two controls are NEVER the native one** (owner):

- **A date is [`DatePicker`](frontend/src/components/datetime/DatePicker.tsx)** — Chakra's DatePicker
  with a **button trigger** showing the date in the app's format, a day → month → year calendar, and
  `withTime` for a time row under it (`DateTimePicker` is that flag with its own name). A native
  `<input type="date">` looks different in every browser, offers no month jump and has nowhere to put
  a clock. ⚠ It emits `yyyy-mm-dd` (or `yyyy-mm-ddThh:mm`) from `value[0].toString()`, never Ark's
  `valueAsString`, which is formatted for the LOCALE.
- **A quantity is [`QuantityInput`](frontend/src/components/inputs/QuantityInput.tsx)** — Chakra's
  NumberInput with a − and a + flanking the box. `<input type="number">` draws the browser's own 15px
  spinners, **changes its value when somebody scrolls past it**, and accepts `1e3`. The value stays a
  STRING, so a cleared box is empty rather than 0 — and an empty box SHOWS its minimum (0 or 1) as the
  placeholder ([a-quantity-field-shows-its-minimum-until-typed](docs/technical/frontend/context_decision.md#a-quantity-field-shows-its-minimum-until-typed)).

**A picker over data that GROWS is a SEARCH SELECT** (owner). Chakra's `Combobox` — a field you type
into — not a `Select` you scroll. The exception is a set that is **static AND small**: it stays a plain
list, because searching seven options you can already see in full is a keystroke tax.

| | | |
| --- | --- | --- |
| **search select** | the set grows with the business | `TeamSelect` (warehouses, sellers), `UserSelect`, `ShopSelect`, `ProductSelect`, `SupplierSelect` |
| **plain list** | static and small, changed by a code edit | `MarketplaceSelect`, `RoleSelect`, `TeamTypeSelect`, `ExpenseKindSelect`, `PaymentTypeSelect` |

- **"Few TODAY" is not the test — "bounded FOREVER" is.** A team runs four shops now and there is no
  ceiling on that, so `ShopSelect` searches; a marketplace enum only grows when the company enters a
  new country, so it does not. Getting this wrong is silent until the data arrives, and by then the
  screen is one somebody scrolls.
- **Where the search RUNS depends on the size, not on the control.** A bounded-ish list loads whole and
  filters in the field (`ShopSelect`, `TeamSelect`); an unbounded one searches the server, debounced,
  with a minimum term (`UserSelect` over everyone, `ProductSelect`). Both are the same control to the person using it.
  A `UserSelect` scoped to a TEAM is the exception: its members are bounded, so a click shows the first page with
  nothing typed and typing narrows it on the server (owner, on a shop's access panel).
- ⚠ **A combobox whose collection fills in LATE renders BLANK when it was prefilled.** Zag derives the
  input's text at machine init and thereafter only when `value` changes — so a value already set while
  the list is still in flight resolves against an empty collection and never recovers. Every search
  select fixes it the same way: `<ComboboxTextOnFill filled={…}>` inside the Root
  ([components/pickers/ComboboxTextOnFill.tsx](frontend/src/components/pickers/ComboboxTextOnFill.tsx)) reads the text
  again in place once the list has filled. Never a `key` (loading → ready) on the Root: the remount throws the field
  away, and with it the focus a dialog started on it (#388, #394, #398). Copy that with the list, not the day it breaks.
- ⚠ **A search select searches ONLY what is typed** — spread `searchOnlyWhatIsTyped(filter)`
  ([lib/comboboxSearch.ts](frontend/src/lib/comboboxSearch.ts)) on the Root. Filtering on every `onInputValueChange`
  also filters on the picked label the machine writes into the field, so the panel reopens with one option
  ([a-search-select-reopens-whole](docs/technical/frontend/context_decision.md#a-search-select-reopens-whole)). That is EVERY
  combobox, and an unbounded one opens on its first page — `ProductSelect` does
  ([every-combobox-reopens-whole](docs/technical/frontend/context_decision.md#every-combobox-reopens-whole)).
- **Clearing emits the "none" sentinel** (`0n`, or `undefined`) — never nothing. #131 again: a field
  that empties while the parent still holds the old id filters on a shop the screen no longer shows.

**A screen built AHEAD of its backend says so, on itself** — [features/pending/](frontend/src/features/pending/),
not a comment and not a sentence typed into each card. The screen declares a `PendingList` (`{ns, parts}`,
one `pending.ts` per page); `<NotImplementedSummary list>` renders the folded strip at the top and
`<NotImplemented list id>` the ⚠ + NUMBER on the control it belongs to. **The number is the position
in the list**, so a badge and its row cannot drift, and removing an entry removes both. Five kinds,
and they cost the reader different things: `dropped` (typed and thrown away), `sample` (invented
figures), `derived` (real figures, unsettled rule), `missing` (not on screen at all, and a total is
short because of it), `interim` (true and working, but read the long way — one call per row until a read for all
exists, [an-interim-read-is-marked](docs/technical/frontend/context_decision.md#an-interim-read-is-marked)). The shared copy is the `pending.*` i18n namespace; each screen's own labels are
`<ns>.pending.<id>.label|reason`. A part that goes **against a written business decision** says so in its mark — `conflict: true`, the decision
in plain words at `<ns>.pending.<id>.conflict` ([a-conflict-with-a-business-decision-is-said-in-its-mark](docs/technical/frontend/context_decision.md#a-conflict-with-a-business-decision-is-said-in-its-mark)).

**The marks can be switched off — in STORYBOOK ONLY** (owner, 2026-09-29). The toolbar's *Pending
marks* global hides the badges and the strip together, so a layout is reviewable without the
scaffolding on it. `PendingMarksContext` defaults to **`true`**, so a screen with no provider — every
screen in the real app — shows them. ⚠ **Never add a switch for this to a page.** A mark says a figure
is invented or a typed value is thrown away; the person using the warehouse must not be able to turn
that off, and the audience for the switch is whoever is reviewing the design.

More UI rules:

- **A row's actions are two groups** (owner, 2026-12-01 —
  [a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click](docs/technical/frontend/context_decision.md#a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click)). **Crucial** ones (the
  row's next step, ONE short-labelled [`RowStepButton`](frontend/src/components/chrome/RowStepButton.tsx), the full name in its tooltip) sit at the row's **right end**. **Everything else** is a Chakra
  [`Menu`](https://chakra-ui.com/docs/components/menu) opened from a **⋯ right after it** (🔄 2026-12-01 — the owner
  moved it back from right-click only; a right-click opens nothing of ours, the browser's menu shows) — no ✎ inside a cell
  — and by a ⋯ on each block on a phone, as a bottom sheet. **Every menu item
  carries a leading icon** (lucide via `<Icon>`). The
  component is [`RowMenu`](frontend/src/components/chrome/RowMenu.tsx) — `RowMenuDots` is the desktop row's ⋯ in its last
  cell (a dropdown under it), `RowMenuButton` the phone block's ⋯; mount an item's dialog BESIDE the row, never inside
  it, or a click in the portalled dialog bubbles to the row's own click and opens the record (#207: the custom-shipment
  lists; the rest are #208). A tagged list's *Ubah Tag* opens [`RowTagsPopup`](frontend/src/components/chrome/RowTagsPopup.tsx)
  with the domain's own Tag box `compact` — never a second tagging component (#233,
  ubah-tag-is-in-every-tagged-lists-row-menu); mounted inside the row it stops its own clicks and gives the focus back
  to the row's ⋯, mounted beside the rows it is given `returnFocus`. A closing `RowMenu` lets go of the focus
  (`useClosingMenuLetsGoOfTheFocus`, #240): any dialog an item opens returns it to the row's ⋯ by itself — never a
  per-list `setTimeout` + `.focus()` fallback; a page's own ⋯ `Menu` whose items open a dialog spreads the same hook
  (`CompactActions` does; a menu drawn in a `.map` wraps itself in `<ClosingMenuLetsGoOfTheFocus>`). The phone sheet
  (`RowMenuButton`) hands the focus to its ⋯ in the microtasks right after a pick (#245), so the item's dialog returns
  there too. A dialog holding a field gives it the focus with `initialFocusEl`, never the field's `autoFocus` (it takes
  the focus before the dialog records where it was opened from — `ScanInput` takes an `inputRef` for that, #246); a
  popover a menu item opens (no trigger of its own) names the row's ⋯ as its `finalFocusEl` (`rowDotsOf`). Pin each
  with `dialogGivesTheFocusBack` (a phone block: `sheetDots`), `menuDialogGivesTheFocusBack` or
  `buttonDialogGivesTheFocusBack` (rowMenuStory.ts): 3 round trips, one is not enough.
  ⚠ **A disabled `Menu.Item` still fires its `onClick`** — Zag only skips *selecting* it, the DOM click goes through
  (owner: *"hapus disabled masih bisa ku klik"*). Act through the menu's `onSelect`, or give a disabled item no
  handler (`onClick={disabled ? undefined : …}`), and pin it with a story that clicks the disabled item.
- **Destructive actions always confirm.** Delete, suspend, remove, reset — anything not trivially
  reversible — goes through a [`ConfirmDialog`](frontend/src/components/feedback/ConfirmDialog.tsx) (Chakra
  `Dialog`) before it runs. Never a bare one-click destructive button.
- **Titles AND actions are Title Case** (owner). A dialog title, a page or card title, a **button**, a
  **menu item**: "Delete Product", "Reset Password for …", "New Category", "Add Line", "Sign Out",
  "Post Count". This includes the `title` passed to `ConfirmDialog`. Small words stay lowercase unless
  they open the label — `a, an, the, and, or, of, to, for, in, on, by, as, at, from, with`, and in
  Indonesian `dan, atau, di, ke, dari, untuk, yang, pada` — so "Save as Draft", "Remove from Team".

  **Sentence case everywhere else**, because none of it is a title: placeholders ("Select a category"),
  `aria-label`s (they are spoken), toast titles and descriptions (sentences), field labels, column
  headers, stat labels and helper text. Both catalogues follow the same split.
- **A detail view is a PAGE, not a dialog.** "See the full record" — user detail, team detail,
  warehouse detail, and every one that follows — is a dedicated route (`/users/:id`,
  `/teams/:id`, …), reached by clicking the row. A dialog is for a focused *action* (create, edit,
  confirm), not for *reading* an entity. Only use a dialog for a detail view on an explicit ask.
- **One table look, set once** (owner, 2026-12-01 —
  [a-statistic-table-is-banded-and-its-headings-bold](docs/technical/frontend/context_decision.md#a-statistic-table-is-banded-and-its-headings-bold)).
  On **every** table every column heading is **bold** and the heading the list is sorted by — its label AND its arrow —
  is rose (`brand.fg`, the picked tab's colour), the others keep a quiet ⇅. **Bands only where a table opts in** (owner,
  2026-12-02: *"dont use banded row in operational data, like order, restock and other, for now use just in page
  analytic"*): `<Table.Root striped>` — Chakra's own switch, restyled in [theme.ts](frontend/src/theme.ts)'s `table`
  recipe to every second BODY row on the palest main tone, rose (`table.band`: rose-50 light, rose-950 dark), always,
  not by hover (Chakra's grey odd-row stripe is dropped). Today only the Analytic page's table sets it
  ([ReportTable](frontend/src/pages/analytic/components/ReportTable.tsx)); every other table — the operational lists and
  the other reports — has plain rows. It lives in theme.ts's `table` recipe and
  [`SortableHeader`](frontend/src/components/chrome/SortableHeader.tsx) — never a heading weight, a band colour or a
  second switch per page. On a banded table the band is the ROW's ground and every cell inherits it, so a row that
  paints its own ground (`bg=` on the `Table.Row`, Chakra's `_selected`) keeps it, and a held (sticky) cell painting
  `bg` carries its row's band. Header and footer rows are never banded — a total row belongs in `Table.Footer`, not as
  the last row of `Table.Body`. A phone's block per row is not a table row and is not banded.
  **Only a row that opens its record lights up under the pointer** (owner, 2026-12-16: *"semua tabel yang bisa buka
  detail nantinya hoverable"* — [a-row-that-opens-its-record-lights-up](docs/technical/frontend/context_decision.md#a-row-that-opens-its-record-lights-up)):
  spread `ROW_OPENS` (`lib/motion.ts` — the hand, every cell `bg.muted`) on that `Table.Row`; a table built before takes it
  when its screen is reworked. A row that opens nothing does not light up (*"i change my mind, no hover"*,
  [a-table-row-lights-up](docs/technical/frontend/context_decision.md#a-table-row-lights-up)): never a `LIGHTS_UP`, a
  per-page row `_hover` or Chakra's `interactive` on a `Table.Root`; a phone block that opens something keeps its PRESS
  tone (`PRESSABLE`).
  Pinned by *Components/Chrome/Table look* (`TableLook.stories.tsx`: a default table plain, a `striped` one banded) and
  *Pages/Analytic/Banded table*.
- **A table cell is at most TWO lines, and ONE context** (owner). Pairing is only for one fact read
  twice (the marketplace's date and the deadline that runs from it), never two questions sharing a cell
  (shop and warehouse were paired and that was wrong). A row's status sits UNDER its reference, so the
  badges line up down the page. The cells are
  [OrderRowCells](frontend/src/features/orders/OrderRowCells.tsx) — reuse them, and see
  [one-context-per-column-and-never-three-lines](docs/technical/frontend/context_decision.md#one-context-per-column-and-never-three-lines).
- **A phone gets its own arrangement, not the desktop's squeezed** (owner) — three rules, each a JS
  breakpoint (never CSS hiding):
  - a **header is ONE row** — back, the title, the status, the actions. Actions are their **icons**, and
    past two they all fold into `⋯` ([`CompactActions`](frontend/src/components/chrome/CompactActions.tsx),
    [a-phone-header-action-is-an-icon](docs/technical/frontend/context_decision.md#a-phone-header-action-is-an-icon));
    anything else (a deadline, a mark) moves to the first line under it;
  - a **wide table becomes one block per row** — names at full width, the arithmetic as a line
    (`Rp 48.000 × 2 · Toko Melati … Rp 96.000`), never five clamped columns in a scroll box;
  - a **filter strip is the search plus a Filter button** opening a bottom sheet of full-width controls
    — [`FilterBar`](frontend/src/components/chrome/FilterBar.tsx) does it for you.
  See [the-phone-header-is-one-row](docs/technical/frontend/context_decision.md#the-phone-header-is-one-row),
  [a-phone-reads-each-line-as-a-block](docs/technical/frontend/context_decision.md#a-phone-reads-each-line-as-a-block),
  [a-phone-filters-from-a-sheet](docs/technical/frontend/context_decision.md#a-phone-filters-from-a-sheet).
- **Never a card inside a card** (owner). When a panel that draws its own card is placed inside a
  section that is already one, it renders **bare** — no border, no second title, its actions moved to
  its foot. [`OrderLedgerPanel`](frontend/src/pages/order-settlement/components/OrderLedgerPanel.tsx)'s
  `bare` prop is the pattern; give a panel the same prop rather than nesting its card.
- **Every shared component has a STORY beside it, and the story is the documentation.** (owner)
  `frontend/src/components/<Component>.stories.tsx`, in the same commit as the component. It carries
  the states worth reviewing AND a `play()` function per behavioural rule — see *Storybook* below.
  A component exporting `description` feeds it straight into the story's docs page
  (`parameters.docs.description.component`), so the sentence lives once, in the component.

  > This replaced a hand-written gallery page at `/components` — 1238 lines of JSX that rendered
  > each component beside its `description`. It documented but never *checked*: every rule in those
  > descriptions could be broken without anything failing, and the page had to be edited by hand for
  > each new component. The stories cover the same ground and fail when a rule is broken.

### Storybook — the component workbench, and the third test layer

Every shared component is developed and documented in **Storybook 10**, and every story is also a
**test**: Vitest renders it in a real Chromium and runs its `play()` as the test body. One
definition is both the thing the owner reviews in the sidebar and the thing CI fails on.

```sh
cd frontend
npm run storybook        # the workbench, on :6006
npm run test:stories     # every story's play() headlessly — the one to run after a component change
npm run build-storybook  # the static site (storybook-static/, gitignored)
```

**Where the layers sit.** This does not replace Playwright: `npm run e2e` drives the whole app
against a real Go server and a real Postgres, while a story pins ONE component with the API stubbed.
A regression in `RackSelect` should fail here in a second, naming the component — not as a mysterious
timeout in an order-flow spec.

**A big page's stories are folders by the part of the screen** (owner) — `index.stories.tsx` holds Default and Mobile,
`stories/<Part>.stories.tsx` one part each, `stories/kit.tsx` what they share; every story a short `name`
([stories-are-grouped-by-the-part-of-the-screen](docs/technical/frontend/context_decision.md#stories-are-grouped-by-the-part-of-the-screen)) — every page over
15 stories. ⚠ `title` AND `tags` are read statically: write both in each file, never only in the kit's spread.

**Only `Pages/*` stories get the page gutter** (owner) — the shell's own gutter, applied by `preview.tsx` to
those and to nothing else: `card` (12px) on a phone viewport, as `MobileLayout` has it, and `page` (20px) from
`md` up, as `DesktopLayout` has it. A page story is framed the way the app frames it while a component
story stays flush against the canvas and can be judged on its own edges. ⚠ A page story never sets
`layout: "padded"` — that is Storybook's 16px ON TOP of the gutter (it made a phone story 36px a side).

**The API is stubbed at the TRANSPORT**, not per hook — [.storybook/stubTransport.ts](frontend/.storybook/stubTransport.ts)
is a `createRouterTransport` fake that replaces `src/transport.ts` at build time
([stubTransportPlugin.ts](frontend/.storybook/stubTransportPlugin.ts)). That module has exactly ONE
importer (`src/api/clients.ts`), so all ~106 client consumers are stubbed at a single seam and no
component needs a Storybook-only prop. The component then runs its REAL query hook, adapter, loading
and error states. Fixtures are [.storybook/fixtures.ts](frontend/.storybook/fixtures.ts), imported by
the stories too, so a story asserts on the same values the stub served.

- ⚠ **The swap is a `resolve.alias`, not a `resolveId` hook.** Storybook and the Vitest browser
  runner pre-bundle `clients.ts` as an optimized dep, and that scan does not run project `resolveId`
  hooks — it fails OPEN, serving the real transport, and the only symptom is pickers that never fill.
- **An unstubbed method throws `unimplemented`**, which shows up as a visible error rather than an
  empty dropdown that reads as a styling bug. Add the method to the router when a component needs it.
- **`parameters: { signedIn: true }`** wraps a story in `AuthProvider` + `TeamProvider`. Opt-in, and
  only `ProductPicker` needs it (it reads `useTeam()`, which throws outside the provider).

**Things that will bite when writing a story:**

| | |
| --- | --- |
| `Select.HiddenSelect` renders a native `<option>` per item | query by **role**, not text, or every `getByText` matches twice |
| Popovers/listboxes animate in | `await waitFor(() => expect(el).toBeVisible())` before clicking — until then `pointer-events: none` rejects the click |
| Some pickers portal, some deliberately do not | `screen` for portalled (TeamSelect, RoleSelect); `within(canvasElement)` for the inline ones (RackSelect, ShopSelect, MarketplaceSelect, CategorySelect — they must work inside modal Dialogs) |
| A click, a hover, a pick, an upload, a paste | import `userEvent` from [`userEventStory.ts`](frontend/src/lib/userEventStory.ts), never from `storybook/test` (`userEventStory.test.ts` names a file that does). Its click is two calls with no timer of user-event's — the move, then press and release — where `storybook/test`'s waits a timer between the move, the press and the release and one after: on a busy full run each timer waits behind the other story files, and two clicks took a story past vitest's 15 s (#537, #540). The turn between its two calls is the one a zag menu needs to draw the item under the pointer before the press. `hover`, `unhover`, `upload`, the picks and `paste` go at once too; typing (`type`, `keyboard`) keeps user-event's pace. A part that needs user-event's timers gets `{ delay: 0 }` on its call, with the reason beside it |
| A controlled input needs real state | a story pinning `value` to a constant re-renders the field back after every keystroke, so typing tests nothing. `userEvent.type(el, "…", { delay: 40 })` too — at machine speed a controlled input drops characters |
| Text whose keys are not the story's point (a name, a note, a resi, an amount, a search word) | give it in ONE input event: `fillIn(field, text)` from [`fillInStory.ts`](frontend/src/components/inputs/fillInStory.ts) (clear, then paste). Typed key by key, every key draws the page again — seconds per word on a busy full run, and a debounced search reads every prefix (#481, #482, #484). Keys stay typed only where they ARE the point: a debounce's own story (one burst, `delay: null`), a count into a number box (`typeNumber`), a combobox's search-as-you-type |
| An option of a picker that asks the SERVER (ProductSelect, UserSelect, SupplierSearchSelect), read or clicked after a search word | put the word in with `searchFor(input, word)` from [`serverSearchStory.ts`](frontend/src/components/pickers/serverSearchStory.ts) — the word in one go, then its answer (every option drawn names the word) — and read the option afresh at every read and click (`const option = () => screen.getByTestId(…)`), never a node held from `findByTestId`. The answer draws the list again with NEW nodes (the new search has no rows yet): an option found on the first page the picker opens on, or in a prefix's answer, leaves the document under the read or the click (#581, #583). A picker that filters the list it already has (TeamSelect, ShopSelect, RoleSelect) keeps its option nodes |
| A page's draw — the page a story opens, or the one a save or a link lands on | wait with `drawn(container, testId)` from [`drawnStory.ts`](frontend/src/lib/drawnStory.ts), never `findByTestId(…, { timeout })`: a find that misses dumps the WHOLE page into its error on every DOM change and every 50 ms, and on a busy run those dumps held back the very draw it waited for (#482, #484) |
| A number box takes 2+ digits (QuantityInput, MeasureInput — zag's NumberInput) | a delay is not enough: the box writes each key back a frame later and puts the caret back, so on a loaded PC a later digit lands first ("57" for 75). Type it with `typeNumber(box, "75")` from [`numberInputStory.ts`](frontend/src/components/inputs/numberInputStory.ts) — a key at a time, the box settled after each (#410, #418) — and read a box a page reset with `waitFor`, not a one-shot `expect` |
| A layer takes the focus or leaves IN A FRAME (zag's `setInitialFocus`, a dialog's trap, presence) | a `waitFor` counting the clock from the act runs out when a loaded PC draws no frame for that long while timers run on (#414, #420). Open a layer through the kits — `layerHears` / `pickOption` / `escapeList` ([`layerStory.ts`](frontend/src/components/chrome/layerStory.ts)), `openRowMenu` / `openRowSheet` / `openMenuFrom` ([`rowMenuStory.ts`](frontend/src/components/chrome/rowMenuStory.ts)) — and wait for a layer's focus or leaving yourself with `nextFrame()` first, then the clock (`layerTakesTheFocus(layer)` for a focus, #428) |
| A toast SHOWS in a frame, but its time runs from its creation (zag: mounted in a requestAnimationFrame; a success lasts 2 s) | a `waitFor(() => expect(screen.getByText("…")).toBeVisible())` goes red when a loaded PC draws no frame for longer than the toast's time — zag shuts it in its first frame, unseen, and it leaves the page 200 ms later (#437); a `findByText("…")` of it too, when it is found while shutting and gone before the `expect` runs (#441). Read EVERY toast with `toastSays(text)` ([`toastStory.ts`](frontend/src/components/feedback/toastStory.ts)) — never `screen.getByText` / `findByText` / `findAllByText` of a toast's words: its frame first, then the clock; a toast zag shut after a frame over a second late counts as said, one shut at a normal speed does not; several toasts with the words (an earlier story's still up) — one of them showing is enough. A read that a toast is NOT up (`queryByText(…)).toBeNull()`) stays as it is |
| A story repeats an act and a wait per item (six days ticked, twelve times set) | act on every item, then ONE `waitFor` that reads them all back: every `waitFor` costs a timer even when it passes at once, and on a busy full run each timer waits behind the other story files — Settings' *warehouse_hours 3* (tick, wait, set, wait, six days over) ran past vitest's 15 s; one wait per step holds to ~650 ms late timers, the old rounds to ~430 (#544). Clicks in a row need no wait between them when each click's update is drawn in its own event (a switch, a checkbox) — an item lost to a too-early click shows up red in that one wait |
| Module-level caches survive between stories | the color-mode/token storage are reset in `preview.tsx`'s `beforeEach`; server data needs no reset — every story gets a fresh QueryClient (the courier catalogue is a query since #121) |

[frontend/src/theme.ts](frontend/src/theme.ts) is the **only** place density, spacing and colour
are set. Three things are centralised there on purpose:

- **Control sizing** defaults to `sm` for button/input/textarea/select. Do **not** sprinkle
  `size="sm"` through the app — an explicit size on a control is an override, and should be
  rare (e.g. `size="xs"` on a table row action).
- **Semantic spacing tokens** — `field` / `card` / `section` / `page`. Components reference
  those, never raw spacing values, so the whole app's density is retuned in one place.
- **A phone's card pads 16px, not 24px** (owner) — the card recipe's `md` size, below `md`
  ([a-phone-card-is-padded-less](docs/technical/frontend/context_decision.md#a-phone-card-is-padded-less)). Never
  re-pad a `Card.Body` per screen to get there.
- **The palette is seven TONES, each a Tailwind colour** (owner): main **rose** (`brand`), primary
  **indigo** (`primary`), success **emerald**, warning **amber**, info **sky**, error **red**,
  plain **gray**. Each tone is a `colorPalette` of its own name, defined once in theme.ts.

  ⚠ **A status is written as its ROLE, never as a hue** — `colorPalette="success"`,
  `color="warning.fg"`, not `"green"` / `"orange.fg"`. A hue name (`green`, `orange`, `purple`, …) is
  only for **categorical** colour, where the colour tells things apart rather than saying good or bad:
  a team type, an order's lifecycle step. Written as a hue, a status is a colour that a
  palette change silently misses.
- **The TYPE SCALE is four sizes and one weight** (owner). Lato ships no 500/600, so the levels are
  told apart by SIZE and COLOUR with bold as the single strong weight: page title 22, card title 18,
  section 15, **field label 13 bold in `fg.label` with a red `*` when required**, helper text 12
  `fg.muted`. It is set on the `heading`, `card` and `field` recipes — ⚠ under `variants.size`, never
  `sizes`, which Chakra v3 silently ignores. **On a phone every title is 20** — the page title (`md`) and a detail
  page's larger one (`lg`, 26 from `md`) alike ([every-phone-title-is-20px](docs/technical/frontend/context_decision.md#every-phone-title-is-20px)).
- **Fields react in the main tone, thinly** (owner): hover and focus change the BORDER to
  `border.fieldHover` / `brand.focusRing`, with `focusVisibleRing: "none"` — Chakra's own ring plus a
  border reads as a 2px double line. `FIELD_OUTLINE` is applied by NAME to every recipe that draws a
  box (input, textarea, select trigger, combobox input, nativeSelect field, datePicker trigger);
  `nativeSelect` copies `select`'s styles at import time, so overriding one does NOT reach the other.
- **An option row is padded like the combobox's** (owner) — `OPTION_PY`, shared by select, combobox
  and menu: comfortable on a desktop and **44px on a phone**, which is the thumb target the people
  using this app at a shelf actually need.
- **The scrollbar is the app's, in both modes** (owner): a transparent track and a thumb in
  `border.emphasized`, written BOTH as `scrollbar-width`/`scrollbar-color` (Firefox) and
  `::-webkit-scrollbar` (Blink/WebKit), on `*` so every scroll area is covered at once.

  ⚠ **`color-scheme` is set on `html` and must stay set**, or the browser paints its own widgets LIGHT
  over a dark page — the scrollbar and every still-native control (the date picker's time input,
  autofill). It is written as two selectors (`html` and `html.dark`), because Chakra's `_dark`
  compiles to `.dark &` and the class is ON `html`, so `_dark` there matches nothing.
- **A scrolling list keeps away from its scrollbar** (owner) — `layerStyle="scrollList"`, which is
  `overflowY: auto` + `pe: 2` + `scrollbar-gutter: stable`. In a dialog (the product picker is the
  case that prompted it) rows ran flush to the right edge, so the bar was drawn ON the list and the
  last column and the thumb shared the same pixels.

  ⚠ **The gutter is the half that stops a JUMP**: without it a list is one scrollbar wider while it
  fits on one page, and every row shifts sideways the moment a search narrows it to something that
  scrolls. Say the layerStyle rather than copying the two numbers.

  ⚠ **AND THE BAR RIDES THE PANEL'S EDGE** (owner). Inside a padded container the scroller is pulled
  out through that padding and given the same amount back as its own — in a dialog body,
  `me="-6" pe="6"`. The scrollbar then sits on the dialog's right edge while every row stays where
  it was; left inside the padding it floats in the middle of the white margin, which is what reads
  as unfinished.
- **Marketplaces carry their BRAND colour**, adapted per colour mode: `marketplace.<name>.bg` / `.fg` in
  theme.ts, read only by `MarketplaceBadge`. A new marketplace gets its own pair there, not a hue.
- **A marketplace and a courier carry their LOGO before their name** — [`BrandLogo`](frontend/src/components/badges/BrandLogo.tsx),
  drawn by the marketplace and courier badges and by a `FilterChips` option's `leading`. A courier's badge is GRAY —
  its logo is its only colour; a marketplace's keeps its brand colour, which matches its logo; the files and their sources are
  [frontend/src/assets/brands/](frontend/src/assets/brands/CREDITS.md). A new one is a file, a line in the map (a courier
  by its CODE) and a row in `CREDITS.md` ([a-marketplace-and-a-courier-carry-their-logo](docs/technical/frontend/context_decision.md#a-marketplace-and-a-courier-carry-their-logo)).
- **Team types carry their own colour too**: `teamType.<type>.badge` / `.avatar` / `.fg` in theme.ts,
  read only by [`TeamTypeBadge`](frontend/src/components/badges/TeamTypeBadge.tsx) — which also exports
  the avatar tint (`teamTypeAvatar`) and the name (`teamTypeLabel`). TeamItem, TeamSelect, TeamSwitcher,
  TeamTypeSelect and the legacy badge all go through it; never re-type the mapping in a screen.

**Icons come from [lucide-react](https://lucide.dev), rendered through Chakra's `<Icon>` wrapper.**
Import the named icon, then wrap it: `import { Pencil } from "lucide-react"` →
`<Icon as={Pencil} boxSize="4" />`. lucide is the only icon source (a brand's LOGO is not an icon — it is `BrandLogo`); `<Icon>` is what makes the
icon obey Chakra's sizing/colour tokens, so **size is a `boxSize` token, not a raw pixel prop**
(`"4"` = 16px, the size for an `xs` row action). Do **not** import lucide icons bare
(`<Pencil size={16} />`), and do **not** use emoji or ad-hoc unicode glyphs (`✎`, `🔑`, `⏸`) as
icons — they render differently on every platform. Keep the button's `aria-label` — the icon is
decorative, the label is the name. Chakra's own `CloseButton` is a primitive, not an icon, and
stays.

Auth is deliberately **not wired** into the frontend shell: it is still being designed.

## Go style

Assign the error, then check it on its own line — don't fold the call into the `if`:

```go
err = execution()
if err != nil {
    return err
}
```

Break long method chains across lines, one step per line. One handler method per file as
services grow.

---

## Development lifecycle

**[docs/development_lifecycle.md](docs/development_lifecycle.md) is the development flow.** A
requirement is defined by the owner, analysed, questioned if unclear, implemented frontend-first,
tested, and summarised into `docs/development_state/`. Read it before picking up work.

The two entry lanes and where their docs live (HARD RULE 7):

| lane | the owner writes | you write beside it |
| --- | --- | --- |
| business | `docs/business/<big>/<small>.md` | `<small>_clarify.md`, `<small>_decision.md` |
| technical | `docs/technical/<big>/<small>.md` | `<small>_clarify.md`, `<small>_decision.md` |

**`implementation_analysis` is frontend-first and previewable** — pages and components are built in
Storybook with mock wiring so the screen can be looked at *before* the backend exists. That is HARD
RULE 6 made concrete: the contract is derived from what a page must show and do, not the reverse.

**When the analysis raises a question, it goes in the `_clarify.md` and the answer comes back as a
`_decision.md` entry** (HARD RULE 7b). Do not settle it yourself (HARD RULE 8).

**Whenever you write or change a `_clarify.md`, rebuild [docs/biggest_question.md](docs/biggest_question.md)** —
the rollup of every open question, ranked by what is BLOCKED. It is derived: never hand-edited, built
from `_clarify.md` only (never `_decision.md`), and the seven shown are a display cap, so it always
says how many are not shown and where they live.

**At the end of a pass, write the state report** — `docs/development_state/<big>/<small>.md`. It is
written for the next agent, not for a person: what exists, what does not, what was decided.

**Acceptances are made semi-automatically, and nothing outside that loop changes them** (owner) —
[docs/acceptances/guide.md](docs/acceptances/guide.md). A row is written only by discussing one given + when with the
owner, and a then's status is set by revamp_tester from its green test results — ✅ / ❌ / 🚧 — the owner's own word always
winning ([the-tester-sets-a-thens-status-from-its-green-results](docs/development_lifecycle_decision.md#the-tester-sets-a-thens-status-from-its-green-results)). A code change, a refactor, or an edit to a business or
technical doc never rewrites a row. When the code disagrees with a then, report it in chat and leave the row alone.
**An acceptance has no test file of its own:** the agent's check for a then goes in the regression spec of the WHEN's
feature (create restock → `frontend/e2e/inventory/restock.spec.ts`).

## Git workflow

**Each developer works on a long-lived branch of their own** — Heri on `backup/inventory`, Toni on `thoni`
([each-developer-works-on-their-own-branch](docs/business/project/member_decision.md#each-developer-works-on-their-own-branch)).
Commit on the branch that is checked out, and **only when the owner says so** — finish the work, show what changed,
ask. Do **not** create a branch or a PR per task. `dev` is no longer the shared branch (idle since 2026-10-12).

- Keep the branch green: `buf lint`, `go build/vet/test`, frontend typecheck, and the Playwright spec for
  the work in hand should pass at each commit. CI runs the full suite.
- Work moves between branches by a merge, **when the owner asks**. Never force-push `main`; never push
  `main` or merge into it without an explicit ask.

CI (`.github/workflows/ci.yml`) runs on push-to-`main` and every PR: buf lint + generated-drift
check, `go build/vet/test`, frontend build, and Playwright e2e against Postgres + Redis service
containers and the Pub/Sub emulator (started with `docker compose`, its topics made by `san pubsub
ensure` — without it every publish waits out a 60 s ack timeout, past Playwright's test timeout).

## graphify

This project uses [graphify](https://pypi.org/project/graphifyy/) to turn the codebase into a
queryable knowledge graph.

**Status: the graph is BUILT and ACTIVE** (`graphify-out/graph.json` exists; the `PreToolUse`
hook fires the query-before-grep hint). Real modules have landed, so the rules below apply. Keep
it current: run `graphify update .` after landing code changes (AST-only, no API cost). The
semantic pass is skipped unless `GEMINI_API_KEY` / `GOOGLE_API_KEY` is set — the AST graph alone
answers structural queries, which is the no-cost default.

### Invoking it

graphify is not on PATH. It lives in this repo's venv:

```sh
.venv/Scripts/graphify.exe --help        # direct (Windows)
source .venv/Scripts/activate            # or activate, then bare `graphify`
```

### Building and keeping it current

```sh
graphify .                # full rebuild (semantic pass; costs API tokens)
graphify update .         # after changing code — AST-only, no API cost (the routine one)
```

### Rules (apply once `graphify-out/graph.json` exists)

- For codebase questions, run `graphify query "<question>"` **before** grep/rg or reading
  source files. It returns a scoped subgraph — usually far smaller than raw grep output.
- `graphify explain "<concept>"` for a focused concept; `graphify path "<A>" "<B>"` for how
  two things relate; `graphify affected "<X>"` for blast radius before a change.
- Read `graphify-out/GRAPH_REPORT.md` only for broad architecture review, or when
  query/explain/path don't surface enough.
- Read raw files once graphify has oriented you, or to modify/debug specific lines.
- This applies to subagents too — carry the rule into their prompts.

A `PreToolUse` hook ([.claude/hooks/graphify-guard.js](.claude/hooks/graphify-guard.js))
enforces this. It is self-guarding: it stays silent until `graphify-out/graph.json` exists, so
it makes no noise while the repo is empty.

> It is written in **Node, not python3** — `python3` does not exist on this machine.

`graphify-out/` and `.venv/` are gitignored — both are large and rebuildable.
