# `san` — the operations CLI

`san` is the tool for **acting on real data by hand**: the things an operator does to a running
system, not the things a developer does to a codebase. It lives at the **repository root** —
[tools/san/](../../tools/san/), not under `backend/`, because it is a tool of the repo rather than a
part of the server — and runs from there.

```sh
go run ./tools/san user reset-password --username ani
```

> ⚠ This tool can act on **production**. Every run picks a database first, and choosing Production
> makes you type the word `production` before anything happens.

---

## One CLI, seven jobs

`san` covers the whole life of the project's data and the environment around it.

| | Commands | |
| --- | --- | --- |
| **the schema** | [`migrate`](#migrate) | goose, per service (HARD RULE 3) |
| **the fixtures** | [`seed`](#seed) · [`db`](#db) · [`region`](#region) | dev data, the test database, reference data |
| **operations** | [`user reset-password`](#user-reset-password) · [`user root add` / `remove`](#user-root-add--remove) · [`product recompose-codes`](#product-recompose-codes) · [`expense import-capital`](#expense-import-capital) · [`shop grant-current-cs`](#shop-grant-current-cs) | acts on real data, through the real services |
| **the workspace** | [`remote`](#remote) · [`remote mcp`](#remote-mcp) · [`remote refresh-token`](#remote-refresh-token) | serve this checkout to a coding agent |
| **the local stack** | [`dev setup`](#dev-setup) · [`dev run`](#dev-run) · [`extension build`](#extension-build) | make a checkout runnable, then run the containers, the API and the UI in one terminal; build the Chrome extensions |
| **the tests** | [`test measure`](#test-measure) · [`test affected`](#test-affected) · [`test smoke`](#test-smoke) · [`test full`](#test-full) · [`test accept-run`](#test-accept-run) · [`test report` · `test slice`](#test-report--test-slice) | measured testing: measure the change against the last green full run, run what it reaches, run the full suites only when due |
| **the deployment** | [`deploy`](#deploy) · [`pipeline run`](#pipeline-run) | ship one service to Cloud Run — built by Cloud Build, never migrated · run a pipeline file, e.g. the local stable build |

```mermaid
flowchart LR
    subgraph san["tools/san — one binary"]
        M["migrate"]
        S["seed · db · region"]
        U["user reset-password · user root"]
        R["remote · remote mcp · refresh-token"]
        V["dev setup · dev run"]
        T["test measure · affected · smoke · full"]
        D["deploy"]
    end
    M -->|"shapes the schema"| DB[(Postgres)]
    S -->|"puts rows in it"| DB
    U -->|"changes what is IN it, through the services"| DB
    R -->|"runs shell commands in the checkout"| WS[/"the working tree"/]
    V -->|"starts the API and the UI from"| WS
    V -->|"setup migrates and seeds the LOCAL one"| DB
    T -->|"fingerprints, and runs the tests of"| WS
    T -->|"records into e2e_report/"| WS
    D -->|"uploads backend/ from"| WS
    D -->|"Cloud Build, then a new revision"| CR["Cloud Run"]
```

> **This used to be two binaries.** `migrate`, `seed`, `db` and `region` lived in
> `backend/cmd/tool`, split from `san` on the argument that a developer's tool and an operator's
> tool are used at different moments by different people. That is true of the **commands** and was
> never true of the **binary**: the moment matters to whoever is typing, and a `--help` line carries
> it — whereas *"which of our two programs owns `migrate`"* is a fact every new person has to be
> told and nothing in the tree reveals. The split also had no seat for `deploy`, which belongs to
> neither half.
>
> What the merge does **not** collapse is the guard rails. Every command that touches a database
> still resolves it through [`san_dbtarget`](../../backend/pkgs/san_dbtarget/), so the
> `type "production" to continue` prompt protects all of them rather than one binary's worth.

**Run it from anywhere in the checkout.** `migrate` and `seed` used to require standing in
`./backend` — the services directory was a bare relative path, and the error message for getting it
wrong had to say so out loud. `san` now walks up from the working directory to find the checkout,
so these are all the same command:

```sh
go run ./tools/san migrate up --service user_service        # from the repo root
cd backend  && go run ../tools/san migrate up               # from backend/
cd frontend && go run ../tools/san migrate up               # from frontend/
```

Outside a checkout it says so, rather than quietly looking in the wrong place.

---

## Commands

| Command | What it does |
| --- | --- |
| [`migrate`](#migrate) | Run goose migrations for one service, or `up-all` for every service |
| [`seed`](#seed) | Development fixtures — `root`, `dev`, `categories` |
| [`db`](#db) | Create, reset and drop the **test** database (`warehouse_test`) |
| [`region`](#region) | Build region_service's reference data and the seed migration generated from it — a new edition as the next-numbered diff migration; load a test database's fixture in its place |
| [`dev setup`](#dev-setup) | Make a checkout runnable: submodules, containers, every migration, the dev logins, the warehouse fees, categories, regions, `npm install`. Safe to re-run |
| [`dev run`](#dev-run) | Start the containers, the API and the UI in one terminal — Ctrl-C stops all of it |
| [`extension build`](#extension-build) | Build the repo's Chrome extensions — `dev_extension` (the PDC Developer Extension, `typescripts/dev_extension` → its `dist/`) and `san_warehouse_extension` (San Warehouse Extension, `frontend/`'s second build → `build/extension/san_warehouse_extension/`); no name builds both. `npm install` first when needed (in `frontend/` only when `node_modules` is missing), pack each as `build/extension/<name>.zip`, and print both |
| [`test measure`](#test-measure) | Fingerprint the source files against the last green full run (`e2e_report/last_green.json`): the areas changed, their risk, whether the full run is **due** or **overdue**, and the one-line ask |
| [`test affected`](#test-affected) | The e2e specs that call a changed RPC, open a changed page or use a changed component, and the smoke set. `--run` runs them |
| [`test smoke`](#test-smoke) | Run the smoke set — five key flows from `frontend/e2e/smoke.txt`, under 5 minutes. `--dry-run` checks every entry still names one test. With `development.yaml` `type: ssh` it runs wholly on another PC ([`test` on another PC](#test-on-another-pc)) |
| [`test full`](#test-full) | The full go test, Storybook and e2e on a **frozen copy** of the folder; `last_green.json` moves only when all of it is green. The e2e runs on **ONE worker** by default (`--workers N` for more, on request) — its own database, ports and events project, so the live tree's Go DB tests, smoke and Storybook go on beside it. Run it when measured due and the owner said yes. `--dry-run` prints the plan. A story or spec file that only failed to **load** is re-run once, by itself, in the same run |
| [`test accept-run`](#test-accept-run) | Make an ENDED full run the green baseline when its only failures were load failures: re-run each such file once now, in this tree; `last_green.json` moves to **that run's** fingerprint. Refuses while any failed check remains |
| [`test report` · `test slice`](#test-report--test-slice) | Print `e2e_report/latest.md` and the recent runs · log the files a slice changed |
| [`test report-html`](#test-report-html) | Open the **one** Playwright HTML report — the last `san test` run's (smoke, `affected --run`, `full`, `accept-run`; whoever ran it, here or on the e2e PC), the main checkout's `e2e_report/html/`: print its `run.txt`, serve it and open the browser. `--port N`. No report yet → says so (exit 1) |
| [`audit frontend`](#audit-frontend) | Open each audited screen of a PRODUCTION build in one headless Chromium, on a seat of its own (`warehouse_test_audit`, :8251/:5251, events `warehouse-audit`), and count per screen: requests per load, the same RPC asked twice, CORS pre-checks, calls waiting on each other (measured), time until usable, requests one save fires, and what React re-renders per keystroke in its forms. Asserts nothing. `--baseline` writes `audits/frontend/`; `--files a,b` measures only the screens a slice's files reach and prints the Level 2 verdict against the baseline; `--dry-run` prints the seat |
| [`user reset-password`](#user-reset-password) | Set a user's password without knowing the old one |
| [`user root add` / `remove`](#user-root-add--remove) | Make an account a Root, or take Root from one — never the last |
| [`supplier backfill-figures`](#supplier-backfill-figures) | Fold the restocks accepted before *Restock Accepted* existed into the supplier figures. Once — a second run folds nothing |
| [`supplier backfill-links`](#supplier-backfill-links) | Link every accepted restock line's product to its supplier and store, and re-fold the figures a restock mixing suppliers never got. `--dry-run` first. Repeatable — a second run writes nothing |
| [`supplier backfill-warehouses`](#supplier-backfill-warehouses) | Re-fold both supplier daily reports into the warehouse each figure came from, and print every supplier's totals BEFORE == AFTER. `--dry-run` first. Repeatable — a second run finds nothing |
| [`product recompose-codes`](#product-recompose-codes) | Put each team's code in front of the product codes written before codes were composed on write. Safe to re-run — a second run changes nothing; a code under one its team held once is left alone |
| [`expense import-capital`](#expense-import-capital) | Bring a selling team's Setor / Tarik Modal made on the account page before capital's second door into Biaya — Setoran modal / Prive, linked to the account row. `--dry-run` first. Safe to re-run — a second run imports nothing |
| [`shop grant-current-cs`](#shop-grant-current-cs) | The shop write gate's rollout: grant every current CS every live shop of their team, through `ShopUserAdd`. `--dry-run` prints it first. Safe to re-run — a second run adds nothing |
| [`document sweep-generated`](#document-sweep-generated) | Delete the generated downloads older than 7 days — merged label PDFs, table exports, order exports — now, as the server's daily sweep does. Uploads never. `--dry-run` counts first. Safe to re-run — a second run finds nothing |
| [`report refold`](#report-refold) | Rebuild ONE scope's day of an EVENT-FED report from its log — a shop's or a person's settlement day (every later day's carry follows), a seller team's order metrics or expense metrics, a supplier's restock figures or Penjualan — the repair for a day that is wrong while the log is right. `--dry-run` prints it first. Safe to re-run — a second run changes nothing |
| [`pubsub ensure`](#pubsub-ensure) | Make every declared event topic and subscription exist, with the safe defaults |
| [`pubsub redrive`](#pubsub-redrive) | Re-publish everything sitting in a dead-letter queue back to its topic |
| [`pubsub drop-backlog`](#pubsub-drop-backlog) | The emulator only: delete every subscription and topic of a project with every message they hold — an e2e project's old events (undelivered, and the history a topic retains), an emulator busy retrying pushes to closed ports. Every e2e batch does it to its own project before and after it runs |
| [`pubsub releases`](#pubsub-releases) | List and replay the dead-lettered stock releases (`InventoryTxCancel`, `OrderCancelled`) through inventory's own listener |
| [`remote`](#remote) | Serve this checkout to a coding agent — shell commands, streamed, behind a bearer token kept per workspace |
| [`remote mcp`](#remote-mcp) | Serve this checkout as **MCP tools** — the command for Claude Web and any other client we did not write, behind a tunnel |
| [`remote refresh-token`](#remote-refresh-token) | Push the stored token's deadline out — same token, so nothing has to be re-pasted |
| [`remote exec`](#remote-exec) | The client: run one command on a `remote` server and stream its output |
| [`remote get` · `remote put`](#remote-get--remote-put) | The client: move a file to or from the server, byte for byte |
| [`deploy`](#deploy) | Build one service with Cloud Build and deploy it to Cloud Run — today `shipment_service`. Never migrates |
| [`pipeline run`](#pipeline-run) | Run one pipeline file (san_ops_pipeline): its jobs one at a time, a log per job in `.san_ops_pipeline_cache/`, exit 1 when a job fails. `pipeline/stable.yaml` builds and starts the [stable exe](#the-stable-build--pipelinestableyaml) — `build/staging/bin/app_development.exe` with the screens inside, from a commit, on its own port, database and events project; never migrates |

*(Every new one is added to this table — see [Adding a command](#adding-a-command).)*

**`remote`, `pubsub`, `dev run`, `test` and `deploy` touch no database**, so they never ask Local/Production and need
no Postgres running (`dev run` starts the containers, and that is all; the e2e that `test` runs uses its own
`warehouse_test` through Playwright's setup, as it always did). `--dsn` is meaningless to all
five. `pubsub` has its own target flags instead — `--project`, and `--emulator` for the local broker;
`deploy` has `--project` and `--region`. The one exception is **`pubsub releases replay`** (without `--dry-run`): it
releases stock in inventory's tables, so it asks Local/Production (or takes `--dsn`) like any command that writes.

**`dev setup` touches only the local one, and never asks.** It refuses to run at all when `--dsn` or
`DATABASE_URL` is set — see [local only](#dev-setup).

---

## Global options

| Flag | Env | Meaning |
| --- | --- | --- |
| `--dsn` | `DATABASE_URL` | Postgres DSN. **Skips the Local/Production prompt** — the non-interactive path for scripts and CI. It must carry `TimeZone=Asia/Jakarta`, the session's calendar ([the-system-runs-on-jakarta-time](../technical/architecture/context_decision.md#the-system-runs-on-jakarta-time)) — nothing adds it; the Local choice's DSN does. |

It is a persistent flag, so it reads the same on either side of the subcommand:

```sh
go run ./tools/san --dsn "$DSN" user reset-password --username ani
go run ./tools/san user reset-password --username ani --dsn "$DSN"
```

With no `--dsn`, the tool asks:

```
Database:  ▸ Database Local          → POSTGRES_HOST/PORT/USER/PASSWORD/DB, defaults matching docker-compose
             Database Production     → PRODUCTION_DATABASE_URL, and you must type "production" to continue
```

Environment used when a command builds its services:

| Env | Default | Why it matters |
| --- | --- | --- |
| `REDIS_ADDR` | *(empty — in-process cache)* | ⚠ **Set it when acting on a deployment.** A reset evicts the user's cached roles; with no Redis the tool evicts a cache only it can see, and running servers keep serving that user's cached roles for up to ~1 minute. The password change itself is immediate either way. |
| `JWT_SECRET`, `TOKEN_TTL` | dev values | Build the signer. No command mints a token today. |
| `INTERNAL_BASE_URL` | `http://localhost:8080` | Where cross-service clients point. No command reaches that path today. |
| `DOCUMENT_STORAGE_DIR` | *(empty — the same temp-dir default as the server)* | The server's document store. [`document sweep-generated`](#document-sweep-generated) deletes objects there, so point it at the store the server writes to — the server reads the same variable. |

---

## `migrate`

Runs goose against **one service's** migrations. Migrations are per-service (HARD RULE 3): files
live in `backend/services/<service>/db_migrations/`, and applied state is tracked in that service's
own `<service>_version` table — which is what keeps services independently migratable.

```sh
go run ./tools/san migrate create add_users --service user_service   # writes a .sql file, no DB
go run ./tools/san migrate up                                        # prompts: database, then service
go run ./tools/san migrate up-all                                    # every service, dependency order
go run ./tools/san migrate status --service user_service
```

| Flag | Notes |
| --- | --- |
| `--service` / `-s` | Which service. **Prompts when omitted.** Discovered from the filesystem, so the list never goes stale — every `backend/services/*` with a `db_migrations` of its own; a service that owns no table (`mcp_service`) has nothing to migrate and is not offered |
| `--dsn` | The [global flag](#global-options). Skips the Local/Production prompt. Not needed for `create` |

**Two prompts, in this order: database, then service.** The dangerous choice comes first, so
Production is answered before anything else is decided rather than after.

```mermaid
sequenceDiagram
    actor Op as Operator
    participant CLI as san migrate
    participant Target as san_dbtarget
    participant Goose as goose
    participant DB as Postgres

    Op->>CLI: san migrate up
    alt create — writes a file, touches no database
        CLI->>Op: which service?
        CLI->>Goose: create <name> sql
        Goose-->>Op: a new .sql under the service's db_migrations
    else anything else
        CLI->>Target: Resolve(--dsn)
        Target-->>Op: Database Local or Database Production
        Op-->>Target: types "production" if that is the choice
        CLI->>Op: which service?
        CLI->>Goose: SetTableName(<service>_version), SetDialect(postgres)
        CLI->>Goose: run against that service's db_migrations
        Goose->>DB: apply
        Goose-->>Op: the migration log, with the target named
    end
```

**`up-all` is the fresh-database shortcut.** It migrates every service that has migrations, in
dependency order, asking only for the database. The order is a **contract, not a preference**:
`team_service` seeds team 1 and `user_service`'s root-user seed puts `ROLE_ROOT` *in team 1*. There
is no cross-service foreign key to enforce it — a service owns its own tables — so the wrong order
produces a role pointing at a team that does not exist yet. `inventory_service` comes third: its `00023`
renames its old supplier tables to `legacy_*`, freeing the names `supplier_service`'s `00001` creates —
every service shares one database ([the-supplier-gets-its-own-service](../business/supplier/context_decision.md#the-supplier-gets-its-own-service)).
Its `00046` drops those legacy tables — and on a fresh database, where they are empty, it never looks at
supplier_service's tables (not created yet at that point); see [`supplier move`](#supplier-move), retired.
A test pins the order (`TestMigrationOrderPinsTheDependencies`).

### Errors you should expect

| Message | Cause |
| --- | --- |
| `unknown service "x" — have: [...]` | Typo — or a service with no `db_migrations` (`mcp_service`). The list is the filesystem, so anything missing from it does not exist |
| `not inside a warehouse_revamp checkout: no go.mod beside backend/services …` | Run from outside the repo |
| `a goose command is required (up, down, status, create, ...)` | `san migrate` with no goose verb |
| `create needs a name: migrate create <name> --service <svc>` | `create` with no migration name |
| `restocks of one team already share a reference (team 89 resi 'asdasd': restocks 5 accepted, 14 accepted) — a resi or an Order ID is held by one restock that is not cancelled (a-reference-in-use-stops-the-restock-form): change all but one of each on this (local) database, then migrate again` | inventory_service `00048`'s guard ([a-reference-in-use-stops-the-restock-form](../technical/frontend/restock_decision.md#a-reference-in-use-stops-the-restock-form)): two restocks of one team, neither cancelled, already hold one resi or one Order ID (letter case and the spaces around it aside), so its unique indexes cannot be made. Nothing created, the version not recorded. Change all but one of each listed restock's reference on that (local) database by hand — which one keeps it is the owner's call — then migrate again |

---

## `seed`

Development fixtures. **Never production data**, and deliberately not a migration — a migration runs
everywhere, including production, and anything inside one *will* eventually execute there. ⚠ The one exception is
decided: root's development password is written by a migration, and production replaces it with `seed root`.

```sh
go run ./tools/san seed root --password <secret>   # the root account, nothing else
go run ./tools/san seed dev  --password <secret>   # teams + several accounts (development)
go run ./tools/san seed categories                 # the product taxonomy
go run ./tools/san seed categories -f other.json
```

| Sub-command | | |
| --- | --- | --- |
| `root` | Sets the root account's password | A migration (`00010`) gives root the **development** password `root1234` while it has none ([the-migration-writes-the-dev-root-password](../business/user/context_decision.md#the-migration-writes-the-dev-root-password)). It is public in this repository, so **a production database runs this right after its first migration** |
| `dev` | Teams, several logins, and Dev Warehouse's fee | Development only. The fee is written only while Dev Warehouse has none: the decisions' worked example — 2.5%, floor 2.000, cap 20.000 ([the-fee-has-a-floor-and-a-cap](../business/teams/warehouse/context_decision.md#the-fee-has-a-floor-and-a-cap)). Without a rate, a warehouse takes no orders ([a-warehouse-with-no-rate-takes-no-orders](../business/teams/warehouse/context_decision.md#a-warehouse-with-no-rate-takes-no-orders)) |
| `categories` | The product taxonomy from JSON | `-f` to point at another file |

`seed dev` finds each of its teams by the code it **holds or once held** (team_service's `team_former_codes`, backlog
#149): after the owner edits *Dev Selling*'s code in the app, the next `seed dev` or `dev setup` finds that same team —
it never creates a second *Dev Selling*, whose code would be the first one's former code, which is never given to
another team.

---

## `db`

Manages **`warehouse_test`** — the database every automated test runs against. It is a *separate*
database from the development one (`postgres`) the owner reviews on, on the same Postgres instance,
so a test run can never read or corrupt review data.

```sh
go run ./tools/san db ensure-test    # create it if absent — never drops
go run ./tools/san db reset-test     # drop and recreate it empty
go run ./tools/san db drop-test      # clean up after a run

# a full run's e2e worker's own database, and the template it is cloned from (test full)
go run ./tools/san db reset-test --name warehouse_test_w1 --template warehouse_test_tpl
go run ./tools/san db drop-test --name warehouse_test_w1
```

| Flag | |
| --- | --- |
| `--name` | Which test database (default `warehouse_test`). Only `warehouse_test` or `warehouse_test_<suffix>` — anything else (the development `postgres`) is refused |
| `--template` | `reset-test` only: create it as a **copy** of this database (`CREATE DATABASE … TEMPLATE …`, about a second) instead of empty. Same name rule. Postgres refuses while anything is connected to the template |

> ⚠ **This command's flag is `--admin-dsn`, not `--dsn`.**
>
> You cannot drop the database you are connected to, so these commands need a connection to a
> *different* (maintenance) database — by default the local Postgres on `dbname=postgres`.
>
> While these lived in their own binary the flag could safely be called `--dsn`, because there was
> no root flag to inherit from. `san`'s root `--dsn` reads `DATABASE_URL`, which during a test run
> points at **`warehouse_test` itself** — the exact database `reset-test` is about to drop. The
> rename is what stops that collision from being silent.

`ensure-test` exists for a Playwright ordering problem: Playwright may start the backend web server
*before* global-setup runs, and the backend would otherwise crash on a missing database. It creates
and never drops, so it is safe to run beside a live suite; global-setup still resets and migrates.

---

## `region`

`region_service`'s reference data: Indonesia's administrative regions and their postcodes. **Every migrated
database has them**: region_service's `00003_seed_regions.sql` inserts all 91,599 rows, generated from the CSV
([the-regions-are-seeded-by-a-migration](../technical/development/workflow_decision.md#the-regions-are-seeded-by-a-migration)),
and each later edition is a generated diff migration after it
([a-new-region-edition-is-a-diff-migration](../technical/development/workflow_decision.md#a-new-region-edition-is-a-diff-migration)),
so `migrate up-all` is the whole step — dev, stable, production and the test templates alike.

```sh
go run ./tools/san region build-seed   # download the PINNED sources, write regions.csv AND the migration generated from it
go run ./tools/san region build-seed --from-csv <edition.csv>   # the same, from a CSV of the seed's shape instead of a download
go run ./tools/san region load-seed --file <fixture.csv> --replace --dsn …   # a test database: its fixture instead of the country
```

| Sub-command | Flags | |
| --- | --- | --- |
| `build-seed` | `--out`, `--migration`, `--from-csv`, `--wilayah-sha`, `--kodepos-sha` | Reproducible: same SHAs (or the same CSV) in, the same CSV and migration out, byte for byte. `--from-csv` skips the download: that file's rows, checked as a download is, are the edition |
| `load-seed` | `--file`, `--replace`, `--dsn` | An idempotent upsert that skips a row already holding its values — on a migrated database the checked-in CSV writes nothing. `--replace` empties `regions` first, in the same transaction: how a test template swaps the migrated country for its fixture. It refuses Production |

**The migrations are generated, never hand-edited.** `build-seed` writes them from the CSV it has just written, read
back — so they are exactly what `TestRegionSeedMigrationIsTheCSVInTheTree` renders for the checked-in CSV: it walks
`00003` and every diff migration after it, checks each byte for byte against its render, and fails when the edition
they hold together is not the CSV. The seed migration (6.3 MB, one row a line):

- a header saying it is generated, by which command, and from which CSV, with the rows per level;
- batched `INSERT … ON CONFLICT (code) DO UPDATE … WHERE` the row differs, 1,000 rows a statement — a database whose
  rows `load-seed` loaded before the migration existed (the dev database) changes nothing;
- a `-- +goose Down` deleting exactly the codes it inserts, children first. 00001's down still drops the table.

**A new edition is a diff migration** — a migration never changes once applied, so `00003` is never rewritten. When
the CSV is another edition than the generated migrations hold (`00003`, then every `*_seed_regions_diff.sql` after it,
replayed in order — read from the files, so no database is needed), `build-seed` writes the **next-numbered**
`<n>_seed_regions_diff.sql` (the number after every migration in the folder, as `migrate create` counts) with only the
difference:

| | |
| --- | --- |
| up | the added and changed rows upserted — one statement per level, provinsi first, so a new kecamatan is there before its new desa; a row already holding its values is skipped — then the removed codes deleted, children first |
| down | the edition before, exactly: the removed rows and the changed rows' old values upserted the same way, then the added codes deleted, children first |
| a row whose parent is not in the table | skipped (`WHERE … EXISTS` the parent) — a test database holding only its fixture migrates up and down cleanly; on every other database each parent is there |

The same CSV again writes no migration (*unchanged — the migrations … already hold this edition*); a diff migration is
created exclusively, never over an existing file. After writing one, `build-seed` reports the removed codes the **local
dev database** still names: every column called `provinsi_code`, `kabupaten_code`, `kecamatan_code`, `desa_code` or
`region_code` outside `regions`, counted per table — today none exists (an address is names,
[an-address-is-plain-names](../business/order/context_decision.md#an-address-is-plain-names)). The delete is written
either way; an unreachable dev database is said in one line, never an error. `--migration ""` writes the CSV only (a
review copy, with `--out` somewhere else).

**Pinned by commit SHA, never a branch.** Upstream `master` moves whenever the government revises
the wilayah (roughly yearly), and an unpinned fetch would silently change the country under us.
Bumping the edition is a deliberate act: change the SHA constants in
[`tools/san/region.go`](../../tools/san/region.go), re-run, review the diff migration it writes.

**The test databases keep only their fixture.** They migrate as every database does, then empty `regions`, so no Go
test or e2e spec sees 91,599 regions it did not ask for: `san test full`'s template (`warehouse_test_tpl`) and the speed
audit's load their five-row fixture with `--replace`, and [`san_testdb`](../../backend/pkgs/san_testdb/testdb.go)
truncates the table after migrating (each Go test inserts the regions it asserts on). ⚠ `frontend/e2e/global-setup.ts`'s
single-run path (`npm run e2e`, `test smoke`, `test affected`) still loads its fixture without `--replace` — its one-line
edit is the e2e lane's; until it lands that path's specs see the whole country with the fixture's five rows on top.

The old reason for keeping the rows out of a migration — Postgres in Docker cannot read a host file — does not touch a
migration that carries the rows as SQL.

```mermaid
sequenceDiagram
    participant S as san region build-seed
    participant GH as raw.githubusercontent
    participant T as the checkout
    participant D as the local dev database
    alt --from-csv
        S->>T: read that CSV, sorted by code
    else a download
        S->>GH: wilayah.sql and wilayah_kodepos.sql at the pinned commits
        S->>S: parse, join each kode pos onto its desa
    end
    S->>S: check the tree
    S->>T: read 00003_seed_regions.sql and every later *_seed_regions_diff.sql
    S->>S: replay their Up sections — the edition the migrations hold
    S->>T: write db_migrations/seed/regions.csv
    S->>T: read the CSV back and plan again — must be the same migration, byte for byte
    alt no seed migration yet
        S->>T: write 00003_seed_regions.sql, the whole edition
    else the migrations hold this edition
        S-->>T: nothing written — unchanged
    else another edition
        S->>T: create the next-numbered n_seed_regions_diff.sql, only the difference
        S->>D: count rows naming a removed code, per region-code column
        D-->>S: the counts, or unreachable — said, never an error
    end
```

Both `--file` and `--out` (and `--migration`) default to the checked-in files, resolved **against the repository
root**, so they find them wherever the command is run from. An explicit relative path is still relative to your
working directory.

### Errors you should expect

| Message | Cause |
| --- | --- |
| `… does not open with the generated header …` | A file of the chain (`00003`, or a `*_seed_regions_diff.sql`) was written or edited by hand. Nothing was written |
| `… comes before the seed migration …` | A diff migration numbered at or below `00003` |
| `the edition after … does not hang together` | Replaying the chain leaves an orphan, a duplicate or a wrong level — a hand edit |
| `… does not read back as the rows it was written from …` | The CSV did not round-trip; the migration is not written |
| `writing the new edition's migration: … exists` | The next-numbered file appeared meanwhile — a diff migration is never overwritten |
| `fetching wilayah: …` / `fetching kodepos: …` | No network, or the pinned commit is gone upstream |
| `parsed N wilayah rows but the dump has M tuple lines` | Upstream changed how it quotes a name; the seed would have holes |
| `region value … holds a line break or a NUL` | A value the one-row-a-line migration cannot carry |
| `region load-seed --replace empties regions — it refuses Production …` | `--replace` on the Production target |
| `seed header is …, expected …` | `--file` is not a `build-seed` CSV |

---

## `dev setup`

Makes a checkout runnable: everything [`dev run`](#dev-run) assumes is already there. Run it on a new
machine, and **again after a pull** that brings migrations or changed seeds. Every step is
idempotent, so there is no separate "update" command.

```sh
go run ./tools/san dev setup               # all of it
go run ./tools/san dev setup --no-docker   # the containers are already up
```

| | Step | The same as |
| --- | --- | --- |
| 1 | check out a submodule a plain `git clone` left empty | `git submodule update --init` |
| 2 | `docker compose --profile pubsub up -d --wait` — Postgres, Redis and the Pub/Sub emulator | |
| 3 | the emulator's topics, and subscriptions that PUSH to the dev API ([the-emulator-pushes-locally](../technical/event_architecture/context_decision.md#the-emulator-pushes-locally)) | [`pubsub ensure --project warehouse-dev --emulator --push-base-url http://host.docker.internal:8080`](#pubsub-ensure) — `PUBSUB_PUSH_BASE_URL` overrides the URL |
| 4 | migrate every service, in dependency order | [`migrate up-all`](#migrate) |
| 5 | *retired* — the supplier move; inventory_service `00046` dropped the tables it read | ~~[`supplier move`](#supplier-move)~~ |
| 6 | the supplier figures of every restock accepted before the event existed — once | [`supplier backfill-figures`](#supplier-backfill-figures) |
| 6a | every accepted line's product linked to its supplier and store, and a mixed restock's figures re-folded — repeatable | [`supplier backfill-links`](#supplier-backfill-links) |
| 6a′ | the supplier figures folded before the reports carried the warehouse, re-folded into it — repeatable | [`supplier backfill-warehouses`](#supplier-backfill-warehouses) |
| 6b | the product codes written before a code was composed — each team's code put in front, once; a code under one its team held once (after a team code change) left alone | [`product recompose-codes`](#product-recompose-codes) |
| 6c | a selling team's Setor / Tarik Modal made on the account page before capital's second door, brought into Biaya — repeatable | [`expense import-capital`](#expense-import-capital) |
| 7 | the dev logins: `dev`, `wh_owner`, `wh_staff`, `seller`, and Dev Warehouse's fee while it has none | [`seed dev`](#seed) |
| 8 | the product-category tree | [`seed categories`](#seed) |
| 9 | Indonesia's 91,599 regions — a no-op on a migrated database: step 4 already inserted them (region_service `00003`), so the upsert writes nothing unless a region was changed by hand | [`region load-seed`](#region) |
| 10 | `npm install` in `frontend/` | |

Steps 3–9 call **the same function** as their own command, so setup cannot drift from running them
one at a time. Steps 2 and 3 are the same ones [`dev run`](#dev-run) starts with — see
[the emulator and its topics](#the-emulator-and-its-topics).

| Flag | |
| --- | --- |
| `--no-docker` | Skip `docker compose up`. The topics are still made if the emulator answers, and a missing one is only a warning |
| `--password` | The password of every dev account. Default `devpassword123`, env `DEV_PASSWORD` |

```mermaid
flowchart TD
    G{"--dsn or DATABASE_URL set?"} -->|"yes"| X["refuse — nothing has run"]
    G -->|"no"| R["read the seed files"]
    R --> S["submodules — only an EMPTY one"]
    S --> D["docker compose --profile pubsub up -d --wait"]
    D --> E["pubsub ensure — the emulator's topics"]
    E --> M["migrate up-all"]
    M --> SB["supplier backfill-figures"]
    SB --> SL["supplier backfill-links"]
    SL --> SW["supplier backfill-warehouses"]
    SW --> PR["product recompose-codes"]
    PR --> IC["expense import-capital"]
    IC --> SD["seed dev"]
    SD --> SC["seed categories"]
    SC --> RG["region load-seed"]
    RG --> N["npm install"]
    N --> OK["✓ next: dev run, log in as dev"]
```

**Local only, and it never asks.** It acts on the docker database (`POSTGRES_*` env, the same database
the prompt calls *Database Local*), which is the one the API uses by default. `seed dev` creates
superusers with a known password, so pointing it anywhere else has to be a deliberate act. When
`--dsn` or `DATABASE_URL` is set, setup **refuses** instead of guessing which database you meant. To
set up a different database, run the steps one by one against it.

**Re-running resets the fixture**, which is usually what you want:

- every dev account's password goes back to `--password`;
- a category you deleted or archived from the seeded tree is inserted again;
- rows you created yourself (teams, products, orders) are left alone;
- a warehouse fee is never reset: Dev Warehouse's, once written, is yours to change on its Settings screen.

**Only an EMPTY submodule is checked out.** `git submodule update` would also move an initialised one
back to the commit this repo records, under somebody who is working in it. Neither `san` nor the dev
servers import a submodule. Step 1 is for `go build ./...` and `go test ./...`, which do.

A re-run takes about 15 s on a warm machine. Most of it is step 9's regions upsert, about 6 s even though it writes
nothing (it still sends and compares 91,599 rows). The **first** run's `migrate up-all` inserts the regions — about
7 s more — and also pulls the emulator's image, about 1.1 GB.

### Errors you should expect

| Message | Cause |
| --- | --- |
| `dev setup acts only on the local docker database` | `--dsn` or `DATABASE_URL` is set. Unset it, or run the steps by hand |
| `the dev password must be at least 8 characters` | `--password` is too short |
| `docker compose up: exit status 1 — is Docker running?` | Docker Desktop is not running. Start it, or pass `--no-docker` |
| `the Pub/Sub emulator is not answering on localhost:8085 although docker started it` | The container is up but not serving. `docker compose logs pubsub` says why |
| `pubsub ensure: …` | The emulator refused a topic or subscription. Same causes as [`pubsub ensure`](#pubsub-ensure)'s errors |
| `connecting to Database Local: …` | Postgres is not up. Drop `--no-docker`, or start it |
| `migrating <service>: …` | A broken migration. The services before it are applied, so re-run once it is fixed |
| `npm install: … is Node installed?` | Node is not installed or not on `PATH` |

---

## `dev run`

The whole local stack in **one terminal**, replacing the two terminals in the getting-started steps.
Every line of output is prefixed with the process that wrote it.

```sh
go run ./tools/san dev run               # the containers and the emulator's topics, then the API and the UI
go run ./tools/san dev run --no-docker   # the containers are already up
```

```
→ docker compose --profile pubsub up -d --wait
→ pubsub ensure --project warehouse-dev --emulator
topics ensured
subscriptions ensured
→ api  go run ./cmd/app_development   (in backend)
→ ui   npm run dev   (in frontend)
ui  |   VITE v6.4.3  ready in 401 ms
ui  |   ➜  Local:   http://localhost:5174/
api | … listening on localhost:8080
```

| Flag | |
| --- | --- |
| `--no-docker` | Skip `docker compose up`, because the containers are already running. The topics are still made if the emulator answers; a missing emulator is a warning, not an error |

It is a **machine** command ([two shapes](#two-shapes-and-which-rules-apply)): it picks no database
and builds no Wire graph. Each server runs in the directory a person would `cd` into, so the API
still finds an optional `backend/config.yaml`.

### What it does

```mermaid
sequenceDiagram
    actor P as you
    participant S as san dev run
    participant D as docker compose
    participant E as the emulator
    participant A as api, go run
    participant U as ui, npm run dev
    P->>S: go run ./tools/san dev run
    S->>S: frontend/node_modules present?
    S->>D: --profile pubsub up -d --wait
    D-->>S: postgres, redis and the emulator healthy
    S->>E: pubsub ensure — on every start, it forgets them
    E-->>S: topics and subscriptions ensured
    par
        S->>A: start, in backend/
    and
        S->>U: start, in frontend/
    end
    alt Ctrl-C, or the terminal closes
        P->>S: Ctrl-C
        S->>A: kill the whole process tree
        S->>U: kill the whole process tree
        S-->>P: ✓ stopped, exit 0
    else one server exits on its own
        A-->>S: exited
        S->>U: kill the whole process tree
        S-->>P: api exited — stopped the rest, exit 1
    end
```

**It stops as one thing.** Half a stack is the confusing case: a UI whose API died a minute ago shows
every screen failing, and nothing on the screen says the server is gone. So any server that exits,
even with code 0, takes the other one down with it, and the error names the server that exited.

**It kills the tree, not the process.** `go run` is go.exe → the toolchain's go.exe → the built
server, and `npm run dev` is cmd.exe → npm → vite. Killing the outer process leaves the inner one
holding :8080 or :5174. Each server is started in its own process group and stopped as a group:
`kill(-pgid)` on Unix, `taskkill /T` on Windows. The code is
[`proctree`](../../tools/san/proctree/), shared with [`remote`](#remote). Having its own group also
means Ctrl-C reaches only `san`. On Windows that keeps cmd.exe from stopping at *"Terminate batch job
(Y/N)?"*.

The stop is a **hard kill**. The API does not drain its requests, which is fine for a dev server.

### The emulator and its topics

The dev server publishes to the Pub/Sub emulator
([dev-runs-the-emulator](../technical/event_architecture/context_decision.md#dev-runs-the-emulator)), and
without it a publish does not fail — it **waits about a minute**, so placing an order hangs on a form with
nothing wrong with it. So `dev run` and `dev setup` both:

| | why |
| --- | --- |
| turn on the compose `pubsub` profile | the emulator is behind it, so a plain `docker compose up` leaves it out |
| wait for it to be **healthy** | its healthcheck asks it to answer. Running is not enough: the JVM starts seconds before it serves |
| run [`pubsub ensure`](#pubsub-ensure) on **every** start | ⚠ the emulator keeps topics in MEMORY. A restarted container (Docker Desktop restarting is enough) has none, and a publish to a missing topic hangs the same way. Ensuring is idempotent and takes a second |

Under `--no-docker` it still makes the topics when the emulator answers, and only **warns** when it does not:
every screen but placing an order works without it.

### Traces — Jaeger

The same `docker compose up` starts **Jaeger** (no profile), and `dev run` starts the API with
`OTLP_ENDPOINT=http://localhost:4317`, so every RPC and every event the dev server handles lands in ONE trace
([a-trace-runs-from-the-click-to-the-listener](../technical/architecture/context_decision.md#a-trace-runs-from-the-click-to-the-listener)).
Read them at **http://localhost:16686** — service `app_development`; search a person's calls by the tag
`identity.id=<user id>`. The web app and San Warehouse Extension record a trace per PAGE VISIT (below, *The browser's
own spans*): every call of the visit carries its `traceparent`, so the server's spans hang under the call that asked,
and an unexpected error's toast shows its code — *Kode: 4bf92f35*, the trace id's first 8 characters; its copy button
gives the whole id: paste it into Jaeger's *Lookup by Trace ID* to open that visit's trace, the failed call red in it.

| | |
| --- | --- |
| only `dev run` points the API there | the server's own default is no address (tracing off), so the e2e's servers, the speed audit's and a bare `go run ./cmd/app_development` export nothing |
| an `OTLP_ENDPOINT` of your own wins | `dev run` adds it only when the variable is unset — `OTLP_ENDPOINT=` (empty) turns tracing off for that run |
| Jaeger down | the API still serves; the spans it could not send are dropped, with an error in its log |
| kept | in Jaeger's memory only — restarting the container empties it |
| deployed (`san deploy`) | not Jaeger: **Google Cloud Trace**, signed as the revision's own service account — [The deployed service](#the-deployed-service) |

The stable build sends to the same Jaeger under service `app_stable` (its `config.yaml`'s `tracing` block, written by
`pipeline/stable/write_config.sh`).

**The browser's own spans** ([the-browser-records-and-exports-its-own-spans](../technical/architecture/context_decision.md#the-browser-records-and-exports-its-own-spans))
come in through the API itself: `POST /v1/traces` on `app_development` (dev and the stable exe), OTLP/HTTP in
protobuf or JSON — the OpenTelemetry web SDK's exporter needs only the API's address. The API forwards them the way
its own spans go (the same endpoint and credentials), so they show in Jaeger under service **`app_web`** (San
Warehouse Extension's under `app_extension`), in the same trace as the server's spans of each call.

| | |
| --- | --- |
| who may send | a signed-in person only: no token, a bad or an expired one, or an AI agent's credential → 401, nothing forwarded. The sign-in page's spans wait in the browser for the token |
| who it says sent them | the token's person — the five `identity.*` tags written onto every span, over any the browser wrote |
| what a span keeps | only its list (`browserKeys` in [`san_tracing/receive.go`](../../backend/pkgs/san_tracing/receive.go)): `page.route` + `page.param.<name>`, the call's `rpc.*` / `http.*` name and status, an error's `exception.*`, `browser.*` / `user_agent.original`, `service.version`, a click's `click.test_id`. A URL keeps no query (`url.full`, `http.url` and the span's own name are cut at `?`); any other key is dropped and counted in the span's *dropped attributes* |
| how big | at most 1 MiB per request — more is refused whole (413) |
| tracing off (no `OTLP_ENDPOINT`) | the spans are accepted and dropped — the browser sees a success, nothing fails |
| Jaeger down | the browser still hears a success, with its spans counted as rejected (so it does not resend them); the API logs the loss after 5 s at most |

A key the browser starts sending that is not on the list arrives dropped — add it to `browserKeys` with a test, never
a key carrying a query, a body or screen text.

**What the browser sends** (#357, [`frontend/src/telemetry/`](../../frontend/src/telemetry/)): one trace per page
VISIT — its root span named by the route pattern (`/orders/:orderId`), each call of the page a child span
(`warehouse.<pkg>.v1.<Service>/<Method>`, with the server's spans under it), a click a `click` moment on the visit
(`click.test_id`), a browser error an `exception` moment. A visit ends when the path changes, the tab is hidden or
closed (sent then), or 15 minutes after it began; a refresh of a polled read (the bell's count every 60 s, a running
import's progress) is a short trace of its own. In Jaeger: service `app_web`, search by the tag `page.route`. The SDK
loads after the page has (its own `telemetry` chunk) and sends every 5 s.

### What it does NOT do

| | Do it yourself |
| --- | --- |
| Migrate, seed the logins, `npm install` | [`dev setup`](#dev-setup). `dev run` never changes the database you review on |
| Survive `kill -9` / `taskkill /F` of `san` itself | Cannot. The servers outlive it. Stop it with Ctrl-C |

### Errors you should expect

| Message | Cause |
| --- | --- |
| `docker compose up: exit status 1 — is Docker running?` | Docker Desktop is not running. Start it, or pass `--no-docker` |
| `the Pub/Sub emulator is not answering on localhost:8085 although docker started it` | The container is up but not serving. `docker compose logs pubsub` says why |
| `⚠ the Pub/Sub emulator is not answering …` | Not an error — `--no-docker` with no emulator. The stack starts. Start the emulator before placing an order |
| `frontend/node_modules is missing` | Run [`dev setup`](#dev-setup), or `cd frontend && npm install` |
| `api exited (exit status 1) — stopped the rest` | Read the `api \|` lines above it. `failed to connect … :5433` means Postgres is down. A bind error on :8080 means the stack is already running somewhere |
| `ui exited (exit status 1) — stopped the rest` | Read the `ui \|` lines. `Port 5174 is already in use` comes from vite's `strictPort` |
| `start ui: exec: "npm": executable file not found` | Node is not installed or not on `PATH` |

---

## The e2e layout `san test` reads

Every `san test` part that lists or names e2e specs — `measure`, `affected`, `smoke`, `full`, `accept-run`, the
fingerprint — reads one layout (backlog #161,
[the-e2e-specs-sit-in-the-acceptances-folders](../development_lifecycle_decision.md#the-e2e-specs-sit-in-the-acceptances-folders)),
so the tester can move the specs into feature folders (#162) and today's flat folder keeps working until then:

| Under `frontend/e2e/` | What `san` makes of it |
| --- | --- |
| `**/*.spec.ts` | a spec, wherever it sits — **keyed by its path under `e2e/`** with `/`: `inventory/order_selling_wants_to_cancel.spec.ts`; a flat spec's key stays `orders.spec.ts`. The key is what batches pass to Playwright, what run lists name, and what reports and records (`run.json`, `latest.md`) carry |
| `shared/`, `fixtures/` | no specs: a `*.spec.ts` there is **refused** (`shared/ holds no specs …`) — no batch would ever name it, so it would silently never run |
| any other `*.ts` | a helper module — at the root or in `shared/`. A spec's import resolves from the importing file's own folder (`../shared/pickers` from `inventory/x.spec.ts`, `./pickers` from `shared/restock_helpers.ts`) |
| `smoke.txt`, `affected.txt`, `coupled.txt` | the run lists, at `e2e/`'s root, naming each spec by its key (`<folder>/<file>.spec.ts`, or `<file>.spec.ts` while it is flat). A line naming a spec by a path it no longer has, while a spec of that file name sits elsewhere, is **refused** with the new path |
| `.auth/` | the setup's saved sign-ins — not read |

**Run order** is Playwright's walk of the folder: a folder's specs together, where its name sorts among the names beside
it (`inventory/…` before `inventory.spec.ts`). Inside one folder names compare byte by byte — on the flat tree exactly
the order `san` always batched in. **The name rules match the file name in any folder**: the
restock family (`restock.spec.ts`, `restock_*.spec.ts`) together, a split spec's parent beside it — so they hold through
the move. **No key may end another** (`TestNoSpecNameEndsAnother`): Playwright reads a file argument as a
case-insensitive regular expression searched in the path, so naming `orders.spec.ts` would also run
`inventory/orders.spec.ts`.

How Playwright (1.61) writes a spec in a folder, and how `san` reads it back as the key: a file argument names it as is
(on Windows matched against the file's URL, which has `/`); its JSON report's `file` is the key (posix, relative to
`e2e/`); its `--list` lines and the title a `--grep` matches write it with the OS's separator (`inventory\x.spec.ts` on
Windows) — the smoke set's `--grep` matches either separator; a load error's `location.file` is absolute, read as the
batch's key it ends with.

---

## `test measure`

**Measured testing** — the rule is
[the-full-e2e-waits-for-a-measured-yes](../development_lifecycle_decision.md#the-full-e2e-waits-for-a-measured-yes):
tests run cheap to expensive; the full suites (the full `go test ./...`, the full Storybook run, the full
e2e — about 25 minutes together on 3 parallel e2e workers, 45 as one) wait until a MEASUREMENT of the change says they are due, and then the
owner is asked in one line. The measurement compares FILES — never a commit, never git — with what the last
green full run tested, kept in `e2e_report/` at the repo root (gitignored).

```sh
go run ./tools/san test measure                  # the files now against the last green full run
go run ./tools/san test measure --ready          # about to report work ready: any change makes it due
go run ./tools/san test measure --end-of-day     # a due run still unanswered at the day's end is overdue
go run ./tools/san test measure --since "2026-11-13 15:38"   # no baseline yet: files modified after a time
```

| Flag | |
| --- | --- |
| `--ready` | Work is about to be reported ready — any change since the last green run makes the full run due |
| `--end-of-day` | The day is ending — a due full run still unanswered is **overdue** |
| `--since` | Only while there is no `last_green.json`: count the files modified after this time instead. `"2006-01-02 15:04"`, RFC 3339, or a file whose modification time is used (an old run's `summary.txt`) |

### What it reads

**The fingerprint** is every source file and a hash of its content (CRLF read as LF, so a checkout's
line endings are not a change): `backend/`, `proto/`, `tools/`, `frontend/src/`, `frontend/e2e/`,
`frontend/.storybook/`, the migrations (inside `backend/`), plus `go.mod`, `go.sum` and the frontend's
`package.json`, lock file and build/test configs. Skipped: `gen/` (regenerated from the `.proto` files,
which ARE fingerprinted), `node_modules`, `dist`, `bin`, `e2e_report`, test output, `*.exe`.

Each changed, added or deleted file goes into an **area** (a backend service — its `.proto` counts with
it —, a page, a feature, the shared components, the layout and menu, sign-in, the e2e setup …) and gets a
**risk**:

| Risk | What | Counts toward "3+ areas"? |
| --- | --- | --- |
| **wide** | the list below — due on its own | yes |
| normal | app code | yes |
| low | tests only: `*_test.go`, `*.stories.tsx`, `*.test.ts`, `.storybook/`, an e2e spec, `smoke.txt`/`affected.txt` — and story code no app file imports: anything under a `stories/` folder (a page's `kit.tsx`), a shared story kit by its name (`layerStory.ts`, `numberInputStory.ts`) — the [`test affected`](#test-affected) test (#432), in its page's or the shared components' area (#435) | no |

**The wide-change list, as built** (the decision's list; a path heuristic, grown each time a full run
catches a break it rated low):

| The decision says | Built as |
| --- | --- |
| a shared component | `frontend/src/components/**` — not its story code (`components/chrome/layerStory.ts`, `components/inputs/numberInputStory.ts`: tests, low — #435) |
| the layout or the menu | `frontend/src/layouts/**` (`nav.ts` is the menu); the app shell every page renders through — `router.tsx`, `main.tsx`, `theme.ts`, `transport.ts`, `api/**` |
| sign-in or permissions (`request_policy`) | `user_service/access_interceptors/**`, `user_v1/{login,logout,check_access,role_resolve,team_access_list}.go`, `backend/pkgs/san_auth/**`, `proto/warehouse/role_base/**`, `frontend/src/features/auth/**`, `frontend/src/pages/login/**` — **and** any `.proto` whose request message's `request_policy` (or another `role_base` option) changed, read against the copy of the `.proto` files kept with the last green run |
| an existing field made required | a field present in the last green `.proto` that gains `required = true`, `gt`, `min_len ≥ 1`, `min_items ≥ 1`, `min_bytes ≥ 1` or `not_in`. Also a **new** field carrying one of them on a message that already existed — it breaks every caller the same way |
| a migration that alters an existing table | a migration whose Up half runs `ALTER TABLE`, `DROP TABLE`, `TRUNCATE` or `CREATE UNIQUE INDEX` on a table the same file does not create; a migration the last green run had that now reads differently (an applied migration edited); a removed migration |
| an event's contents | in `proto/warehouse/events/**`, an existing event message with a field added, removed, or of another type or number (a new event — a new message and a new arm of `Event` — is not) |
| the e2e setup or helpers | `frontend/e2e/**` except the specs (in any folder) and the run lists — so the helpers at the root and in `e2e/shared/` and the fixtures in `e2e/fixtures/` ([the layout](#the-e2e-layout-san-test-reads)) —, `frontend/playwright.config.ts`, and the `tools/san` files the e2e's global setup runs (`db.go`, `migrate.go`, `seed.go`, `region.go`, `pubsub.go`, `services.go`) |

**Not wide: a dependency bump.** `go.mod` / `go.sum` and the frontend's `package.json` / lock file count as one ordinary
area (normal risk), not a wide change — the owner's call
([a-dependency-bump-is-one-area](../development_lifecycle_decision.md#a-dependency-bump-is-one-area)).

**Not an area: story code (#435).** A changed file that is story code by its path (a story, anything under a
`stories/` folder, a shared kit by its name — the rule [`test affected`](#test-affected) uses, #432) and that no app
file imports, directly or through other story code, is a test: low in its page's or the shared components' area, so it
adds nothing to "3+ areas" and is never wide. A file under `stories/` that the page itself imports stays the page's. Only
a change holding story code reads `frontend/src`'s imports (once, about 2 s on this tree); a measurement without story
code reads as before. Measured on the real slices (each slice's own diff against its parent):

| Slice | Its files | Before #435 | Since |
| --- | --- | --- | --- |
| #411 | `order-create/stories/kit.tsx` + 3 of its stories | 1 area (page order-create) · NOT DUE | 0 areas (+1 tests only) · NOT DUE |
| #414 | `restock-accept/stories/kit.tsx` + `Accept.stories.tsx` | 1 area (page restock-accept) · NOT DUE | 0 areas (+1 tests only) · NOT DUE |
| #418 | `components/inputs/numberInputStory.ts` (new), `restock-labels/stories/kit.tsx`, 4 stories | 2 areas, **WIDE** (a shared component — `numberInputStory.ts`) · **DUE** | 0 areas (+6 tests only) · NOT DUE |
| a page diff | `order-create/index.tsx`, `restock-accept/index.tsx`, `components/inputs/QuantityInput.tsx` | 3 areas, WIDE · DUE | the same, word for word |

### Due and overdue

| | When |
| --- | --- |
| **due** | there is no green baseline yet · or a wide change · or 3+ areas with a non-test change · or `--ready` and anything changed |
| **overdue** | due, and 5+ areas · or due since an earlier day (kept in `e2e_report/state.json`) · or `--end-of-day` |
| covered | no file differs from the last green full run |

When due it prints **one line** to put to the owner — what changed, why it is due, about how long (the last
full run's length, 25 min before any is recorded). It also rewrites `e2e_report/latest.md`.

```
measure — the files now against e2e_report/last_green.json (green 2026-11-13 18:40, run 20261113-175502)
  3214 source files fingerprinted (0c70d9235664)
  9 changed · 0 added · 0 deleted · 3 areas (+1 tests only)

  feature restock                normal  sideBySide.ts
  page restock-selling-detail    normal  ProductsPanel.tsx, index.tsx
  page restock-warehouse-detail  normal  LinesCard.tsx, index.tsx
  storybook                      low     pageStory.tsx, preview.tsx

DUE — 3 areas changed
ASK: full run due — 9 files in 3 areas (feature restock, page restock-selling-detail, page restock-warehouse-detail) changed since the last green run (13 Nov 18:40); why: 3 areas changed; about 25 min on a frozen copy, work goes on. Run it now?
```

With no `last_green.json` it says so and the full run is due: `no green baseline — a full run is due`.
Asking stops no work; work is never reported ready while the full run is due.

---

## `test affected`

The **level-2** e2e for a slice: the specs the change reaches, plus the smoke set.

```sh
go run ./tools/san test affected                       # the change since the last green full run
go run ./tools/san test affected --files a.go,b.tsx    # trace these files
go run ./tools/san test affected --run                 # …and run them here (affected specs whole + the smoke set)
go run ./tools/san test affected --run --dry-run       # print the Playwright batches only
```

| Flag | |
| --- | --- |
| `--files` | Trace these repo-relative files (comma-separated) instead of the measured change |
| `--since` | No green baseline yet: the files modified after a time (as for `measure`) |
| `--run` | Run the affected specs (whole) and the smoke set in this working tree, batched like the full run (the restock family — `restock.spec.ts`, `restock_*.spec.ts` — together on its own when whole), each batch capped like the full run's: three times the estimate of the specs it runs whole, at least its fixed cap ([the caps](#the-batches-and-their-caps)). Recorded in `e2e_report/level2/` |
| `--dry-run` | With `--run`: print the batches and run nothing |
| `--isolated` | With `--run`: run them as worker w1 in place, not on `warehouse_test` — [below](#--isolated--a-level-2-run-on-a-worker-of-its-own) |

**How it traces** — by reading the code, not a list someone keeps:

| A changed… | reaches |
| --- | --- |
| Go file in a service | the RPC handlers whose code reaches its functions and types (a name graph over the service's packages — a local variable or a field read named like a function does not count) → the specs naming the RPC (`"inventory.v1.RackService/RackCreate"`) and the pages calling it. No handler reached (a listener, `register.go`) → every RPC of the service |
| `backend/pkgs/x` | every service importing it, service-wide |
| `backend/cmd/…` | the services the file imports, service-wide |
| `.proto` | its RPCs; a `.proto` without services → its service |
| frontend file | the pages that import **what it exports**, by name (a hook module imported for another hook is not reached) → their routes in `router.tsx` → the specs visiting them (`page.goto`, `toHaveURL`), and the specs using its test ids (`getByTestId`, `[data-testid^=…]`, a literal passed to a helper). It does not climb past the app shell: a hook the sidebar happens to import would otherwise make every route affected — a change to the shell itself is wide, and the full run is due for it anyway. Nor does it climb into story code: a page's story kit importing a shared component does not make that page affected |
| RPC called by the frontend | the hook or function making the call (`rackClient.rackList(…)` in `useRackList`) → the pages taking that name |
| e2e spec / helper | the spec itself / the specs importing the helper — each import resolved from the importing file's own folder (`../shared/x`, `./x`), a spec's own helper (`restock_helpers.ts`) read as part of the spec; the suite setup (`global-setup`, `env`, `session`, `db`, `lock`, `pubsub`) is never read into a spec, by file name wherever it sits ([the layout](#the-e2e-layout-san-test-reads)) |
| story code (#432) — a story (`*.stories.tsx`), anything under a `stories/` folder (a page's `kit.tsx`, `samples.ts`), a shared story kit by its name (`layerStory.ts`, `pickerDialogStory.tsx`, `goodsMissingStoryKit.tsx`, `storyKit.tsx`, `storyNotes.ts`) | **no spec** — not by its page's folder, its test ids or an `affected.txt` glob over that folder: Storybook runs it, the app never renders it. Listed as *tests only*, with **the story files importing it** (directly or through another kit) and the command that runs them. A file under `stories/` that app code imports is the page's, traced as above |
| Go test, unit test, story-only helper (a file only stories and tests import) | no spec — not even by an `affected.txt` glob over its folder (`backend/pkgs/event_source/**`) or ending `*.go` (`…/metric_*.go`: a `metric_x_test.go` matches it — #435) — listed as *tests only* (a helper outside the page folders, with the stories importing it) |
| `tools/san` file outside the e2e setup | no spec — listed as *no e2e path runs these* |

**What reading cannot tell** is in `frontend/e2e/affected.txt`, a checked-in mapping:
`<glob> -> spec, spec   # why` (`*` within a folder, `**` across; each spec by its path under `e2e/`). It adds specs; a matching line also
stands in for the service-wide fallback. Story code under a glob's folder never takes its specs (#432), nor does a test
(a `_test.go`, a `*.test.ts`) a glob matches (#435: `event_source/event_source_test.go` took 57 specs through
`backend/pkgs/event_source/**`, `expense_v1/metric_data_test.go` 7 through `…/metric_*.go`, `i18n/keys.test.ts` 2 —
now none, listed as tests only; `metric_data.go` beside it keeps its 9). Today: the event contract and `event_source` (no RPC or page leads
to them — the specs that wait on a listener), and `i18n` (a spec finds buttons by their words). A file
nothing reaches is listed as *not traced*: the smoke set covers it, and a line may be added.

```
affected — 22 changed files (modified since 2026-11-13 15:38, no green baseline yet)

  3 affected specs:
    orders.spec.ts
        opens /inventories/restock/:requestId (page restock-selling-detail) ← sideBySide.ts, ProductsPanel.tsx, index.tsx
        opens /inventories/restock/:requestId (page restock-warehouse-detail) ← sideBySide.ts, LinesCard.tsx, index.tsx
        uses test id restock-detail-page ← index.tsx, index.tsx
    restock.spec.ts
        …
    the_received_count_is_corrected.spec.ts
        uses test id restock-detail-adjustment-… ← ProductsPanel.tsx
        uses test id restock-detail-received-… ← LinesCard.tsx

  tests only — run them where they live (go test, the story's vitest file): pageStory.tsx, preview.tsx, …

  the smoke set (frontend/e2e/smoke.txt):
    sign in
        auth.spec.ts › root logs in, lands in the app, and sees the root team
    …
```

A change to **story code only** — #411's and #414's story kits (`pages/order-create/stories/kit.tsx`,
`pages/restock-accept/stories/kit.tsx`) and four of their stories — reads as 91 affected specs before #432 (the kits
were taken for the order form's and Terima's pages) and as none since, with the stories to run instead:

```
affected — 6 changed files (--files)

  no e2e spec is traced to these files

  tests only — run them where they live (go test, the story's vitest file): Dates.stories.tsx, FormLock.stories.tsx, …

  27 story files import the changed story code — Storybook runs them, no e2e spec does:
    frontend/src/pages/order-create/index.stories.tsx
    …
    frontend/src/pages/restock-accept/stories/States.stories.tsx
  run them: cd frontend && npm run test:stories -- src/pages/order-create/index.stories.tsx …

  the smoke set (frontend/e2e/smoke.txt):
    …
```

---

## `test smoke`

The **smoke set**: about five key flows, kept under 5 minutes, run with the affected specs after every
slice. The flows are the decision's — sign in, place an order, accept a restock, a transfer, accept a
return — and the tests are a checked-in list of real test titles, `frontend/e2e/smoke.txt`:

| Flow | Tests (`smoke.txt`) |
| --- | --- |
| sign in | `auth.spec.ts` › root logs in, lands in the app, and sees the root team |
| place an order (and the Team Balance it posts) | `the_order_keeps_exact_figures.spec.ts` — its 3 tests: the setup, the form places the order, Team Balance posts the fee |
| accept a restock | `restock_warehouse_wants_to_accept.spec.ts` › warehouse:all wants to accept a restock › warehouse:owner accept restock (status: arrived · all received · new product · no COD · 1 supplier) |
| a transfer | `transfers.spec.ts` — the first 4: setup, the team opens it, A ships, B counts it in |
| accept a return | `the_return_goes_back_on_the_shelf.spec.ts` — the setup and the Accept |

11 tests, one Playwright run (`--grep` built from the titles); measured **1 min 23 s** wall-clock on
2026-11-13, server start and database reset included.

```sh
go run ./tools/san test smoke             # run it here; recorded in e2e_report/level2/<stamp>-smoke/
go run ./tools/san test smoke --dry-run   # the flows, the command, and a check that every line names one test
go run ./tools/san test smoke --isolated  # as worker w1 — the tester's worktree (below)
```

With `development.yaml` saying `e2e_test.type: ssh` the same command runs on another PC, on a commit — [`test` on
another PC](#test-on-another-pc).

`smoke.txt`: one flow per `## ` heading; each line is `<spec> › [<describe> › …] <test title>`, the spec by its
path under `e2e/` (`orders.spec.ts`, `inventory/order_selling_wants_to_cancel.spec.ts`), the title as Playwright
shows it. A serial spec's later test needs the earlier tests it builds on, so
those are listed too. `--dry-run` asks Playwright to `--list` the selection (no server starts) and fails
when a line matches no test or more than one — a renamed test cannot silently drop a flow.

```
→ b1 auth.spec.ts restock.spec.ts the_order_keeps_exact_figures.spec.ts the_return_goes_back_on_the_shelf.spec.ts transfers.spec.ts
[1/11] [chromium] › e2e\auth.spec.ts:58:1 › root logs in, lands in the app, and sees the root team
…
  11 passed (1.4m)

smoke 2026-11-13 17:05 · GREEN · 1m23s · e2e 11 passed · `level2/20261113-170553-smoke`
```

### How a level-2 run treats the ports and the database

The e2e has ONE test database and ONE pair of ports (API :8081, UI :5175), and its setup drops that
database, so two runs at once destroy each other ([e2e/lock.ts](../../frontend/e2e/lock.ts)). Before
anything starts, `smoke` and `affected --run`:

| | |
| --- | --- |
| refuse | while another Playwright run holds `frontend/.e2e-lock`, or a `--shared-db` full run is live (it uses the same database and ports). A full run on its own worker — the default — shares nothing with them and never stops them ([While it runs](#test-full)) |
| clean | a dead run's `.e2e-lock`, and THIS checkout's leftover servers on :8081/:5175 (`app_development`, or a vite started from this `frontend/`) — killed with their whole tree |
| never touch | another program on those ports (another project's dev server): it stops with `STOP: :5175 is held by pid …` |
| check | Docker is running and `warehouse_revamp_postgres` is healthy |

Playwright runs through `node …/@playwright/test/cli.js`, not `npx` — `npx.cmd` goes through cmd.exe,
which would read a `--grep`'s `|` as a pipe.

### `--isolated` — a level-2 run on a worker of its own

`smoke --isolated` and `affected --run --isolated` run the same batches **as worker w1**, in place, instead of on
`warehouse_test` and :8081/:5175 — for a checkout that is not where development happens: the e2e tester's worktree
([the-tester-works-in-its-own-worktree](../development_lifecycle_decision.md#the-tester-works-in-its-own-worktree)),
where each dev snapshot is checked out and tested while the dev checkout keeps `warehouse_test` for its own Go DB tests.

```sh
go run ./tools/san test smoke --isolated                                  # the smoke set as w1
go run ./tools/san test affected --files a.go,b.tsx --run --isolated      # the specs those files reach + the smoke set, as w1
go run ./tools/san test smoke --isolated --dry-run                        # the plan, the seat, and whether it could start now
```

| | |
| --- | --- |
| database | `warehouse_test_w1`, a fresh clone per batch of `warehouse_test_tpl` — the template migrated and seeded once per run **from this tree** (a snapshot's new migration is in it), dropped afterwards |
| ports | the first free worker pair from :8181/:5181 — a port another program holds is skipped, never killed |
| events | the emulator project `warehouse-e2e-w1` |
| copy | none — the worktree holds exactly the snapshot and nothing edits it during the run |
| locks | `e2e_report/.full_run.lock` (kind `smoke` / `affected`) for the whole run, and `frontend/.e2e-lock.w1` per batch |
| refuses | while a full run or another `--isolated` run is live — in this checkout **or any other worktree of the repo** (one Postgres: the template and `warehouse_test_w1` are shared) — or a Playwright run there holds `.e2e-lock.w1` |
| records | `e2e_report/level2/<stamp>-smoke/` (or `-affected`), the worker in its summary; it never moves `last_green.json` |

`affected --isolated` without `--run` is refused (`--isolated says where the specs run: add --run`).

---

## `test` on another PC

`san test smoke`, `affected --run`, `full` and `accept-run` run their e2e **on this machine** (as above) or **wholly on
another PC** — the server, the database and the browsers there (for `full` also its `go test` and its Storybook run),
inside Docker Compose, so the run takes none of this machine's CPU
([e2e-runs-locally-or-on-another-pc](../technical/development/workflow_decision.md#e2e-runs-locally-or-on-another-pc)).
Which one is set by ONE `development.yaml`, the main checkout's (`D:/pdcgo/warehouse_revamp/development.yaml`) —
**gitignored, never committed** (it holds the other PC's password). A linked git worktree — the tester's
`D:/pdcgo/warehouse_revamp_e2e` — reads the main checkout's file too: san finds it through the worktree's `.git` file
(`gitdir: …/.git/worktrees/<name>`) and that folder's `commondir`, no git command; a worktree's own copy is ignored. A
folder that is no git worktree (a frozen copy) reads its own:

```yaml
e2e_test:
  type: ssh          # 'ssh' or 'local' — names the section used below
  headless: false    # false: the browsers show on the screen of the machine that runs them
  ask_first: false   # false: a full run `san test measure` finds due is started, not asked (below)
  ssh:
    worker_test: 4   # san test full's --workers on that PC: 1 to 16 (below)
    host: 192.168.1.100
    user: pdc
    password: …      # read by san for the SSH login only
    # port: 22         optional
    # display: ":0"    optional — the other PC's X display for headless: false
    # dir: warehouse_revamp_e2e   optional — the folder in that user's home
  local:
    worker_test: 1   # this machine's: 1 to 6
```

| `development.yaml` | the run |
| --- | --- |
| no file, or `type: local` | here, exactly as always (`local.worker_test`, default 1); `headless: false` adds Playwright's `--headed` |
| `type: ssh` | `smoke`, `affected --run`, `full` and `accept-run` run on the other PC, on a commit. `--isolated` (smoke, affected) and `full`'s `--copy-dir` / `--times` are accepted and ignored there, each with one line; `full --shared-db` is refused. `--dry-run` stays here and says where a real run goes |
| `type: ssh`, that PC unreachable | **nothing runs, there or here** — one line and exit **69** ([below](#an-unreachable-e2e-pc-stops-the-run)); running here is `type: local` |
| a missing `host`/`user`/`password`, another `type` | refused, naming the key — a YAML error never quotes the file (its line may be the password) |
| a `worker_test` outside its place's cap | refused, by every `san test` command: `e2e_test.ssh.worker_test 17 — want 1 to 16`, `e2e_test.local.worker_test 7 — want 1 to 6` ([workers on the e2e PC](#workers-on-the-e2e-pc)) |

```sh
go run ./tools/san test smoke                      # type: ssh → on the other PC, testing HEAD
go run ./tools/san test smoke --commit <rev>       # another commit (a snapshot)
go run ./tools/san test smoke --dry-run            # still local: lists the flows, says where a real run goes
go run ./tools/san test affected --run             # the change measured HERE (last_green.json), traced and run there
go run ./tools/san test full                       # the whole Level 3 there, on ssh.worker_test's 4 workers
go run ./tools/san test full --skip go --skip stories --spec a.spec.ts --spec b.spec.ts   # a partial run there
go run ./tools/san test accept-run <stamp>         # a remote full run's load-failed files, re-run there
```

`affected --run` measures the change in THIS checkout (its `last_green.json`, or `--files` / `--since`) and sends it as
`--files a,b,…` — the other PC traces those files to specs on the commit and runs them with the smoke set (no changed
file → `--files ,`, the smoke set alone).

**The run tests a COMMIT** (`--commit`, default `HEAD`) — never uncommitted files: san warns when tracked files here
differ from it. What travels, all over the one SSH connection (password auth with the file's password — never on a
command line; the host key must match `~/.ssh/known_hosts` or `.san/known_hosts`, an unknown host is trusted once and
written to `.san/known_hosts`, a CHANGED key is refused):

| what | how | after the first run |
| --- | --- | --- |
| the commit | a git bundle with ONE ref named by the sender and the SHA (`refs/san-send/<sender>/<sha>`, a local ref deleted once the bundle is written — per sender, since a git worktree shares its refs with the main checkout) | only what the other PC lacks: the bundle leaves out every commit it already holds; nothing when it has the commit |
| the submodules | `git archive` of each gitlink the commit pins (`backend/pkgs/san_receipt_readers`, `san_pgpartition`) | one tar per pinned commit, kept |
| san itself | THIS checkout's `tools/san` (its working tree), built for linux/amd64 and gzipped — the runner runs this san, the commit supplies only the code under test | kept by content hash |
| the runner | this checkout's `docker-compose.yaml` + `docker/e2e-runner/Dockerfile` | per run (small) |
| the spec times (`full`, `affected --run`) | every `run.json` of this checkout that holds the newest recorded time of some spec (an e2e timed on at most 3 workers, or on a count with a measured slowdown — [a run on more workers feeds the times](#a-run-on-more-than-3-workers-feeds-the-times)), into the run's report folder there ([why](#how-long-a-run-there-may-take)) | per run; never come back |

On the other PC, under `~/warehouse_revamp_e2e/`:

```
repo/            one git checkout, detached at the commit of the run in progress
runs/<run id>/   run.sh, inner.sh, info.json, run.log, exit, e2e_report/ (this run's own report), runner/
bundles/  subs/  bin/  cache/ (the runner's Go, npm and home folders, kept between runs)
run.lock         flock — one run at a time; run.lock.json names the holder
```

`<run id>` = `<stamp>-<kind>-<machine>-<checkout folder>`. The job starts **detached** (`setsid`), so a dropped
connection does not stop it (san reconnects and goes on following its log); Ctrl-C here stops it there.

```mermaid
sequenceDiagram
    participant S as san (this machine)
    participant P as the other PC
    participant D as Docker there
    S->>P: SSH (password) and docker info, within 10 s
    Note over S,P: unreachable - one line, exit 69, nothing built or sent
    S->>S: git rev-parse the commit, build san for Linux
    S->>P: what commits do you hold?
    S->>P: the bundle, the submodule tars, san, the runner files, run.sh
    S->>P: setsid run.sh
    P->>P: flock run.lock (a second run waits and says so), prune old runs
    P->>P: fetch the bundle to refs/san/commits/sha, checkout --detach sha
    P->>D: compose up postgres, redis, pubsub (the commit's compose file)
    P->>D: build the runner image once per Dockerfile and versions
    P->>D: compose run e2e-runner under the plan's cap, npm ci when the lock file changed, san test kind
    S->>P: poll run.log until the exit file appears
    S->>P: tar of runs/id/e2e_report/level2 or runs
    S->>S: e2e_report/level2/ or runs/stamp/, the verdict line
```

**Two checkouts, one PC** (owner, 2026-11-27 — the builder's and the tester's both send runs there):

| | |
| --- | --- |
| one at a time | the job holds `flock` on `run.lock` for its whole life — fetch, checkout, compose, run, collect. A second run's job waits and prints `⏳ waiting: another e2e run holds this PC — {"run":…,"sender":…,"kind":…,"commit":…,"started":…}` (again every 5 min); san shows it |
| a stale lock | flock goes with the processes holding it — the job and the children it started — so a lock with no live run never blocks (proved 2026-11-27: a holder's process group killed with `kill -9`, the waiting run started at once); the next holder overwrites `run.lock.json` and removes any `san-e2e-*` container a dead run left, and a dead full run's frozen copy and e2e locks in the checkout. A job whose shell alone died while its `docker compose run` goes on still holds it: that run is still live |
| commits never mix | the job fetches the bundle's one ref to `refs/san/commits/<sha>`, checks that ref IS the SHA and checks out `--detach <sha>` — no branch name is ever fetched or checked out, so one sender can never move what another runs; the sender's own temporary ref is keyed by sender too (`refs/san-send/<sender>/<sha>`), so the tester's worktree and the main checkout never share one. The fetch never recurses into submodules (`--no-recurse-submodules`): the checkout holds them as plain copies from `subs/`, and git's on-demand recursion into a commit that moves a gitlink stopped it at `Could not access submodule` (#360) |
| reports never mix | the runner gets `runs/<run id>/e2e_report` mounted over the checkout's `e2e_report/`; traces and videos (`frontend/test-results/`) are copied beside the report there; only that run's report comes back — into the `e2e_report/` of the checkout that sent it |
| pruning per sender | each run prunes only its own sender's old run folders (below) — another checkout's runs are its own |

**The report comes back** to the same path a local run writes — `e2e_report/level2/<stamp>-<kind>/` for smoke and
affected, `e2e_report/runs/<stamp>/` for `full` (`summary.md`, `run.json`, the logs, `test-results/` with each failed
test's trace and video, `failures/` for `--isolated`) — plus `remote.json` (where, which commit, headed, how long, the
exit) and `remote-run.log` (the job's log); the same two also in `e2e_report/remote/<run id>/`, which is all that comes
back when the job stops before san could report. The verdict line and exit code are a local run's: red → exit 1.

### How long a run there may take

The job runs the runner under `timeout <cap>`; a run that reaches it is stopped there (exit **124**, its report cut
short). Since backlog #168 that cap **follows the plan of the run that is sent**, made here as the dry run makes it
(`tools/san/test_remote_cap.go`) — until then `affected --run` and `accept-run` had a fixed 3 h, so a snapshot whose
affected set was nearly the suite (a migration in inventory: 194 specs, about 4 h on the runner's one seat) was cut at
exit 124 every time and could never turn green; `full` had 24 h, a guess.

| kind | the cap there |
| --- | --- |
| `smoke` | 30 min 45 s: its own 10 min budget + the template (45 s — [measured](#parallel-workers---workers-n) for #170; 30 min 20 s from #154 until then) + a cold first run — the least cap of every kind |
| `affected --run` | its batches' caps added up — they run one after another on the runner's one seat, each under its own ([the caps](#the-batches-and-their-caps)) — + the template + the HTML report's merge (10 min) + a cold first run + the margin |
| `full` | go test's 30 min and Storybook's 20 min (the parts it runs) + the template + the SLOWEST worker's batch caps added up (the workers run at once) + the merge + a cold first run + the margin |
| `accept-run <stamp>` | 10 min for each story file re-run + each load-failed batch's fresh batches under that batch's cap + the merge + a cold first run + the margin; with the hidden `--there` (no plan made here) the old 3 h |

A cold first run is the runner's `npm ci` and cold Go build — 20 min (the runner image's build is outside the cap);
the margin is a tenth of the planned time, at least 10 min (the steps between batches, the copy, the fingerprint, a
load re-run). Each batch's cap is already max(3, N) times its estimate beside N workers, so a run that stays inside its
batches' caps never reaches the run's: the cap only stops a run that never ends. `--dry-run` prints it with its parts, and a real run prints
it as it starts there (`→ capped there at …`) — `affected --run --dry-run --files
backend/services/inventory_service/db_migrations/00066_supplier_sold_totals.sql` on 2026-11-30, 208 specs:

```
(development.yaml e2e_test.type ssh: a real run goes to pdc@192.168.1.100:22, on the commit — these batches one after another
 on its one seat; capped there at 13h9m5s = 11h28m25s 35 batches' caps one after another + 45s the template + 10m0s the HTML report's merge + 20m0s a cold npm ci and Go build + 1h9m55s margin, a tenth, at least 10m)
```

and `full --dry-run` on the owner's 6 workers there: `capped there at 3h49m20s = 30m0s go test's cap + 20m0s Storybook's
cap + 45s the template + 2h9m33s w2's 7 batch caps (the most of 6 workers) + 10m0s the HTML report's merge + 20m0s a
cold npm ci and Go build + 19m2s margin, a tenth, at least 10m`. With each batch at 6× its estimate there since #269, the
same dry run on 2026-12-05 reads `capped there at 4h10m13s = … + 2h28m32s w3's 8 batch caps (the most of 6 workers) + … +
20m56s margin` (3h11m18s with the 3× caps, the same tree and times).

**The plan there reads the very spec times a plan here reads.** `full` and `affected --run` send every `run.json` of
this checkout that holds the newest recorded time of some spec (an e2e timed on at most 3 workers, or since #271 on a
count whose slowdown is measured — 6 — the runs
[the estimate](#the-batches-and-their-caps) takes each spec's time from), so the batches there, their caps and the
run's cap are the ones the dry run here prints. Until #168 only the newest 8 such runs travelled, and only with `full`:
for the tester's 6-worker full run `20261129-090520` six of the eight were one-spec re-runs, the whole run that had
timed the rest stayed here, 138 of 196 specs were estimated at 6.5 s a test, and three batches planned at 572, 455 and
318 s (caps 1716, 1365 and 955 s) — where the recorded times said 914, 823 and 611 s — were cut at their caps with no
failure. An `affected --run` there had no times at all: its batches were capped by test counts.

### `full` on the other PC

The whole Level 3 on the commit there — its `go test`, its Storybook run and its e2e, with `--skip`, `--spec`, `--story`,
`--go` and `--keep-copy` as here. The e2e runs on `ssh.worker_test` workers (the owner's 10; 1 to 16 there —
[workers on the e2e PC](#workers-on-the-e2e-pc)) unless `--workers` is given,
each with its own server and database there, as here; with `headless: false` that many browsers show on that PC's screen
at once (intended). The frozen copy is `/work/.san/frozen/copy` inside the runner's checkout — on the checkout's own
mount, so `node_modules` hard-links (on Linux its `.bin/` entries are symlinks; san re-creates the ones that stay inside
`node_modules`). `--copy-dir` names a folder on THIS machine, so it is ignored with one line; so is `--times` (the
other PC gets this checkout's recorded spec times instead); `--shared-db` is refused.

**`last_green.json` here** moves only when the run moved its own there — go, Storybook and every e2e batch green, not
partial — to the fingerprint the runner took of the commit's checkout (its tracked files and submodule trees, CRLF read
as LF), copied back as the report's `fingerprint.json`; it equals this checkout's whenever the files here are that
commit's. Then `measure` is recorded, as after a local green.

### Workers on the e2e PC

**The cap is per place** (backlog #164,
[e2e-runs-locally-or-on-another-pc](../technical/development/workflow_decision.md#e2e-runs-locally-or-on-another-pc),
owner 2026-11-28: *"B"*): the e2e PC takes **1 to 16** workers — `ssh.worker_test` (the owner's 10) and a `--workers N`
sent there; 16 is a typo guard, not a measured limit. This machine keeps **1 to 6** — `local.worker_test` and a local
`san test full --workers N` (the owner works on it beside the run; 3 is the most measured here). `development.yaml`
checks each section against its own place's cap, whichever `type` is chosen, so a typo in either refuses every `san
test` command. The san the e2e PC's runner starts (`san test full --workers 10 …`) has no `development.yaml` in its
checkout: `SAN_E2E_IN_RUNNER` (set by `docker-compose.yaml`'s `e2e-runner`) is how it knows it runs there, so it
checks the number it is handed against the same 16 — the place travels, the local cap is never lifted.

What 10 workers need there, read from the code and the Compose file (the runner is `network_mode: host`, so every
port, database and project below is the e2e PC's own):

| | 10 workers | the limit |
| --- | --- | --- |
| ports | API 8181–8190, UI 5181–5190 when free | the first free pairs in 8181–8220 / 5181–5220 (`workerPortSpan` 40): 16 fit with 24 to skip |
| databases | `warehouse_test_w1` … `_w10`, each cloned from `warehouse_test_tpl` per batch | none — a name only (`san db` takes any `warehouse_test*`) |
| events | emulator projects `warehouse-e2e-w1` … `-w10`, each pushing to its own API port | none known |
| Postgres connections | one API per worker: one `database/sql` pool, no `SetMaxOpenConns` anywhere in `backend/` (unbounded; 2 kept idle) + a batch's short `db ensure-test` / `db reset-test` (one each) | the Compose `postgres` sets no `max_connections`, so Postgres's 100 — about 10 a worker at once. Not measured: the peak per worker is the in-flight queries of one browser's page and its event handlers. A hit fails the batch red (`too many clients already`), never green |
| memory | about 1.5 GB a worker (measured on THIS machine, 2026-11-14) — about 15 GB, plus Postgres, the emulator and the Go build | the e2e PC's RAM is recorded nowhere in the repo |
| time | the plan's `×1.2 for the shared CPU` is measured on 3 workers. Measured there (#168, the tester's runs of 2026-11-28/29, against this machine's one-worker times of the same specs): one worker ×0.91; 6 workers a spec ×1.8 headless (p90 ×2.1) and ×2.3 headed — a batch up to ×2.3 / ×2.6 its estimate; 8 workers a batch up to ×3.95 | each batch is capped at max(3, N)× its estimate (at least 590 s) — 6× at 6 workers, 8× at 8 since #269 (the owner's *"B — N workers × its estimate"*, 2026-12-04); at 3× (until #269) it was enough at 6 workers once the estimate is the recorded times ([why](#how-long-a-run-there-may-take)), not at 8 (16 of 38 batches cut, 2026-11-28); since #271 a run on 6 workers feeds later plans' times, each spec's time ÷ 1.8 headless / ÷ 2.3 headed — the figures live in ONE Go table, `measuredSlowdowns` in `tools/san/test_workers.go` ([a run on more than 3 workers feeds the times](#a-run-on-more-than-3-workers-feeds-the-times)); a run on 4, 5 or 7+ workers (nothing measured) still never does |

**Worker numbers are per machine.** `w9` on the e2e PC (`warehouse_test_w9`, :8189/:5189, `warehouse-e2e-w9`) and the
dev bot's repro `w9` on THIS machine live on different Postgres, ports and emulators, so they never meet (and this
machine's cap of 6 keeps its own full runs off `w9`, the worker san's "a Playwright run … runs as worker" refusal tells
a repro to take). Only a
`full --dry-run` under `type: ssh` reads THIS machine — its ports and run locks — for the plan it prints, so while the
repro holds `w9` here that dry run says *it would not start now*; the run sent there is not blocked by it.

### `accept-run` on the other PC

`accept-run <stamp>` for a run that came back with a `remote.json`: the rules are checked HERE on that report — a
refusal (a partial run, no load-failed file, already accepted) sends nothing; `--dry-run` prints the plan. Then the
load-failed files re-run THERE, on the run's commit, in the run's own folder (its `e2e_report/` mounted again); its
`run.json`, `summary.md` and `accept-*` logs come back with `remote-accept.json` and `remote-accept-run.log`. A green
accept moves `last_green.json` here as a green full does. A run of THIS machine is accepted here (`type: local`); a
run whose folder was pruned there stops: *run … 's folder is gone from the other PC* (exit 7 of the job).

### Pruning on the other PC

Each run, holding the lock, keeps the newest **10** of its own sender's run folders (never the running one, nor the
run an `accept-run` re-opens), the newest 10 san builds and submodule tars (never this run's), the runner image of this
run plus the 2 newest other tags, and deletes bundles and `.tmp` files over a day old. Its log line names what went and
the disk before and after (`df -h ~`).

### The tester's command forms

The tester runs from its own worktree (`D:/pdcgo/warehouse_revamp_e2e`, reading the main checkout's `development.yaml`); its forms run
there unchanged: `affected --files <list> --run --isolated` and `smoke --isolated` (`--isolated` ignored with a line —
on the other PC the run holds the PC's lock, nothing shares its database or ports), `full --copy-dir <new dir>` with
`--skip` / `--spec` (`--copy-dir` ignored with a line, nothing copied here), and `accept-run <stamp>`. Each report lands
in THAT worktree's `e2e_report/`.

### `ask_first`

`e2e_test.ask_first: false` (owner, 2026-11-28) drops the owner's yes before a due full run: `san test measure`'s due
or overdue line then reads `ask_first: false — start the full run on <the place>: <what changed>; why: …; about N min
(go run ./tools/san test full).` instead of the one-line `ASK: … Run it now?`. `true`, no key, or no file: the ask as
always. A measurement that is not due reads the same either way; the measurement still decides WHEN a full run is due.
The key holds for whichever place `type` names — with `type: local` that is a full run on this machine, unasked.

### An unreachable e2e PC stops the run

Owner, 2026-11-28: under `type: ssh` a run **never falls back** to this machine. Before anything is built or sent, san
dials the PC (10 s for the TCP dial, 10 s more for the SSH handshake and login) and asks its docker for its version
(`docker info`, 20 s); when any of these fails, `smoke`, `affected --run`, `full` and `accept-run` run nothing and print
one line, then exit **69** (sysexits' `EX_UNAVAILABLE` — a red run is 1):

```
the e2e PC pdc@192.168.1.100:22 is not reachable: no answer within 10s (dial timeout) — nothing ran; type: local in development.yaml runs here
```

The reason is one of: `connection refused (nothing answers SSH on that port)`, `no answer within 10s (dial timeout)`,
`it took the connection but its SSH did not answer within 10s`, `the login was refused (e2e_test.ssh.user / password in
development.yaml)`, `the host key of … CHANGED …`, `docker does not answer there for <user> (…)` (with `sudo usermod
-aG docker <user>` when it is a permission). The job's own docker check (its first step) failing is the same line and
code. A connection lost DURING a run is not this: the run goes on there (san reconnects; after 10 failed tries it stops
following and names the log there).

**What the other PC needs, once**: Linux with Docker and the compose plugin, git, flock/setsid (util-linux), coreutils'
`timeout`, an SSH login for the file's user — and that user in the `docker` group (`sudo usermod -aG docker <user>`; a
new SSH login has it). Everything else (Go, Node, the browsers, npm packages, Go modules) lives in the runner image and
its cache. The first run is slow — the images (Postgres, Redis, the Pub/Sub emulator, Playwright) are pulled, the runner
built, `npm ci` and the Go modules fetched; later runs reuse all of it.

| Error | Means |
| --- | --- |
| `the e2e PC … is not reachable: …` (exit 69) | the PC is off, its SSH or login failed, or its docker does not answer — nothing ran |
| `the host key of … CHANGED` | the other PC's SSH key differs from the one recorded — reinstalled, or not that PC (exit 69) |
| `the commit is not here and no bundle came` / `git fetch from the bundle failed` | the commit did not arrive (exit 4 of the job) |
| `run … 's folder is gone from the other PC` | `accept-run` of a run pruned there (exit 7 of the job) |
| `--shared-db is this machine's old single-database e2e` | `full --shared-db` under `type: ssh` |
| `… ran on THIS machine, not on the other PC` | `accept-run` under `type: ssh` of a local run — set `type: local` |
| `--commit names what the other PC tests` | `--commit` without `type: ssh` (on `affected`, also without `--run`) |
| `the run on the other PC stopped before san reported` | the job ended before a report — its log is in `e2e_report/remote/<run id>/run.log` |

---

## `test full`

**Level 3**: the full `go test -count=1 ./...`, the full Storybook run and the full e2e — on a **frozen
copy** of the folder, so the files tested are exactly the files fingerprinted and work goes on in the real
folder while it runs. Run it when [`test measure`](#test-measure) says due **and the owner said yes**.

```sh
go run ./tools/san test full --dry-run     # the plan: the copy, every step, each worker's batches and the estimate
go run ./tools/san test full               # ~45 min (go, Storybook, then the e2e on ONE worker — the default); in the background — development goes on beside it
go run ./tools/san test full --workers 3   # faster (~27 min) but heavy on the CPU — only when the owner asks
go run ./tools/san test full --spec restock.spec.ts --skip go --skip stories   # a partial run — never moves last_green
```

| Flag | |
| --- | --- |
| `--dry-run` | Print the plan and run nothing |
| `--keep-copy` | Keep the frozen copy afterwards, to debug a failure in the files tested |
| `--copy-dir` | Where the copy goes. Default `<the checkout's parent>/.san_frozen/<name>-<stamp>/` — beside the checkout, on its volume |
| `--spec`, `--story`, `--go` | Only these e2e specs / story files (from `frontend/`) / go packages — a **partial** run |
| `--skip` | `go`, `stories` or `e2e` — partial |
| `--workers` | e2e workers — 1–6 on this machine, 1–16 sent to the e2e PC ([workers on the e2e PC](#workers-on-the-e2e-pc)) — default **1** ([the-full-e2e-runs-on-one-worker](../development_lifecycle_decision.md#the-full-e2e-runs-on-one-worker)). Every worker — the one too — has its own database, ports and events project ([below](#parallel-workers---workers-n)); `3` (~27 min) only when the owner asks |
| `--shared-db` | Hidden. The old e2e: the same batches on the live tree's `warehouse_test`, :8081/:5175 — it then blocks `smoke`, `affected --run` and Go DB tests in the live tree, as every full run did before 2026-11-14. Only to compare against a run on the worker |
| `--times` | An old `e2e_batches.sh` `summary.txt` (its `b<N>.log` files beside it) to read per-spec times from, for specs no recorded full run has timed yet — used for the balancing and the estimate |

A partial run is recorded like any other and **never moves `last_green.json`**.

```mermaid
sequenceDiagram
    actor P as you
    participant S as san test full
    participant R as e2e_report/
    participant C as the frozen copy
    participant G as go test
    participant V as vitest (Storybook)
    participant W as Playwright, per batch
    P->>S: go run ./tools/san test full
    S->>S: refuse if another full run is live (or a live-tree run as its worker, frontend/.e2e-lock.w1)
    S->>R: .full_run.lock, and the live frontend/.e2e-lock.w1 — never the live tree's own .e2e-lock
    S->>R: runs/<stamp>/fingerprint.json — the files tested
    S->>C: copy the checkout (no .git, no build output), node_modules hard-linked
    S->>G: go test -count=1 ./... in the copy, on its own warehouse_test_go (cap 30 min)
    S->>V: vitest run --project=storybook --testTimeout=30000 in the copy, on its own browser port 6116+ (cap 20 min, 30 s a story)
    opt only LOAD failures (a-file-that-fails-to-load-is-re-run-once)
        S->>V: each load-failed story file once more, by itself, in the copy
    end
    S->>S: the template warehouse_test_tpl — db reset-test, migrate up-all, region load-seed --replace, seed root
    par each worker (w1 alone by default, w1…w3 with --workers 3) — its own database, API and UI ports, events project
        loop its batches, name-ordered, up to 6 specs (on one worker the restock family together)
            S->>S: stop that worker's own leftover servers on its two ports, check Docker and Postgres
            S->>W: the batch, in the copy — global-setup clones warehouse_test_wN from the template
            W-->>S: pass/fail and time per spec (JSON reporter), a failure's traces → runs/<stamp>/failures/wN-bM/
        end
    end
    opt a batch failed only because a spec failed to LOAD
        S->>W: that spec alone, then the batch's other specs, once each, in fresh batches on the same worker
    end
    S->>S: drop the template (each worker's teardown dropped its own database)
    Note over S,W: --shared-db instead: the same batches on the live tree's warehouse_test, :8081/:5175
    S->>R: the .proto files tested → runs/<stamp>/proto/
    S->>C: delete the copy
    alt go, Storybook and every batch green (a load failure counting by its re-run), and not partial
        S->>R: last_green.json ← this fingerprint, last_green_proto/ ← its .proto files
    end
    S->>R: run.json, summary.md, latest.md, then remove the locks
```

**The frozen copy** is everything a test reads minus what is built: no `.git`, `bin`, `dist`, test output,
`e2e_report`, `.env` or `*.exe`; generated code is kept. `frontend/node_modules` is **hard-linked** file by
file (about 33,000 files, copied instead if the copy is on another volume), so nothing is installed twice and
an `npm install` in the real folder mid-run does not reach the copy; Vite's and Vitest's caches (`.vite`,
`.vitest`, `.cache`) start empty in the copy, so a running dev server's cache is never rewritten. Not
junctions: a junctioned package resolves to its real path in the live folder, and Vite's `server.fs.allow`
refuses to serve it to the Storybook test browser — tried on 2026-11-13, the Storybook part failed. The copy
is deleted afterwards (`--keep-copy` keeps it); the delete refuses a folder without the copy's marker file or
holding any junction or symlink.

**While it runs, development goes on.** The run shares nothing with the live tree's own tests — even on ONE worker:

| | the full run (the copy) | the live tree's own tests |
| --- | --- | --- |
| go test | `warehouse_test_go` (`TEST_DATABASE_URL`; dropped before and after) | `warehouse_test` (`san_testdb`'s default) |
| Storybook (vitest browser) | port 6116, or the next free one up to 6155 (`STORIES_BROWSER_PORT`, read by `frontend/vitest.config.ts`) | 6106 |
| e2e database | `warehouse_test_w1`, a fresh clone of `warehouse_test_tpl` per batch | `warehouse_test` |
| e2e API / UI | :8181 / :5181 (the next free pair if another program holds one) | :8081 / :5175 |
| events (Pub/Sub emulator project) | `warehouse-e2e-w1` | `warehouse-e2e` |
| run lock, output, Vite cache, sign-ins | the copy's `frontend/.e2e-lock.w1`, `test-results/w1/`, `node_modules/.vite-e2e-w1`, `e2e/.auth/w1/` | `frontend/.e2e-lock`, `test-results/`, `node_modules/.vite`, `e2e/.auth/single/` |

So, meanwhile, the live tree may run **Go DB tests**, **`test smoke` / `affected --run`** and **Storybook** (a vitest
run, or `npm run storybook` on 6006) — the live tree's Go DB tests and its e2e still share `warehouse_test` with **each
other**, so those two go one after the other, as always. Proved 2026-11-14 with three partial full runs on
`warehouse_test_w1`, :8181/:5181 (all green): beside the first and second, the live tree's smoke passed on
`warehouse_test`, :8081/:5175 (`netstat` showed all four ports listening and Postgres held connections to both databases
at once); beside the third, the live tree's Go DB tests (product_service + expense_service, 164 passed, none skipped)
passed on `warehouse_test` while the worker's servers were up; and a Storybook-only partial on :6116 passed while a
live-tree vitest run held :6106.

What still refuses — only what truly collides:

| Started while a full run is live | |
| --- | --- |
| a second `test full` | refuses: two full runs share the template `warehouse_test_tpl`, the worker databases and their ports — also when the other run is in another worktree of the repo (the e2e tester's), or is an [`--isolated`](#--isolated--a-level-2-run-on-a-worker-of-its-own) level-2 run |
| a Playwright run in the live tree **as worker w1** (`E2E_WORKER=w1 …`) | refuses: the full run holds the live `frontend/.e2e-lock.w1` (the same `warehouse_test_w1`). Run such a repro as `w9` (`E2E_WORKER=w9 E2E_DB_NAME=warehouse_test_w9 E2E_API_PORT=8189 E2E_UI_PORT=5189 E2E_PUBSUB_PROJECT=warehouse-e2e-w9`) |
| `test accept-run` | refuses: the full run moves `last_green.json` when it ends; an older run accepted meanwhile could take it back (an `--isolated` level-2 run moves nothing and does not stop it) |
| `test smoke`, `affected --run`, a plain `npx playwright test`, Go DB tests, Storybook | run — unless the full run was started with `--shared-db` (then they refuse, as before) |

The live tree's CPU is shared, of course: a Storybook or e2e run beside the full run slows both a little.

**Its programs are copied, not linked.** `frontend/node_modules` is hard-linked into the copy, except the five files a
process LOADS (`esbuild.exe`, rollup's and oxc's `.node` — ~18 MB): Windows refuses to delete any link of a loaded file,
so a Vite running in the live tree (its smoke, a dev server) pinned the copy's links and the copy could not be removed
(seen on the first run beside a live smoke).

**The batches** (one worker, the default — and `--shared-db`) are the old `e2e_batches.sh` ported: name-ordered (in
folders: [run order](#the-e2e-layout-san-test-reads)), 6 specs each, and the **restock
family** (by file name, in any folder) — `restock.spec.ts` and every `restock_*.spec.ts` split
from it (backlog #51) or added since (the acceptance specs) — together in one batch of its own, as the one file was. On
the worker each batch starts on a fresh clone of the template, so the sort-order rules hold inside the batch exactly as
on the old single database. Before each batch it stops only its own leftover servers on its two ports, never another
program's.

#### The batches and their caps

Each batch runs under a time cap — a cap hit kills the batch (Playwright's own per-test timeout has not fired: the batch
is simply longer than its cap) and turns the run red with no failed check. **A batch's cap is three times its estimated
spec time — N times beside N > 3 workers, max(3, N) (#269) — never less than its fixed cap** — 590 s, or 1500 s for a
restock-family batch — the estimate being the one
the plan prints (the newest recorded run's per-spec times — a run on more than 3 workers ÷ its measured slowdown
([#271](#a-run-on-more-than-3-workers-feeds-the-times)) —, else the record of a path the spec had — git's rename, else
its file name in another folder ([#220](#a-moved-spec-keeps-its-recorded-time)) —, else the rate of the spec a file was
split from, else the rate of the spec(s) deleted in the commit that added it
([#271](#a-split-git-did-not-pair-reads-the-spec-it-deleted)), else 6.5 s a test). That is the rule a parallel worker's batch has had since #51 (there at least 590 s); since backlog #75 it is every
batch's — on one worker, with `--shared-db`, and in [`affected --run`](#test-affected), where only the specs a batch runs
WHOLE count (a smoke entry's few tests stay under the fixed cap). A run sent to the other PC is capped by the same
estimates — the spec times travel with it — and its own cap there is these caps added up
([how long a run there may take](#how-long-a-run-there-may-take)).

| Why | |
| --- | --- |
| fixed caps went stale | the restock acceptance specs brought the family's batch to ~1680 s of spec time (tester, 2026-11-17: edit 646 s, accept 361, raise 245, cancel 157, lost 121, correct count 88, receive 62) — over its 1500 s before `restock.spec.ts` and `restock_references_in_use.spec.ts` were added; the order acceptance specs' ordinary batch was estimated at 663 s against 590 s; one spec alone (the edit spec) already took more than 590 s |
| why not split the family | it would not have helped: a name-ordered six-spec restock batch is still ~1200 s and the edit spec alone ~650 s — both over 590 s — so the cap must follow the estimate either way. The family's grouping keeps only the one-worker batches as they were (nothing reads another member's data — each seeds its own ground, `frontend/e2e/coupled.txt`), so it stays |
| why three times | the estimate can lag: a spec no full run has timed yet is estimated from its test count (the acceptance specs ran 3–6× longer than that). A batch that hangs is still stopped |
| why N times beside N > 3 workers | the workers share the CPU: on the e2e PC the worst batch ran ×2.3–2.6 its estimate beside 6 workers and ×3.95 beside 8 — 3× cut 16 of 38 batches of `20261128-164739`, a CAP HIT with no failed check. The owner's pick, 2026-12-04 (*"B — N workers × its estimate"*, [e2e-runs-locally-or-on-another-pc](../technical/development/workflow_decision.md#e2e-runs-locally-or-on-another-pc)): max(3, N), so 1–3 workers keep 3× and the floors stay; `capHeadroomFor` in `tools/san/test_workers.go`. The run's own cap on the e2e PC adds these caps up as before ([how long a run there may take](#how-long-a-run-there-may-take)) |

The dry run prints each batch's estimate and cap (`· about 1218s · cap 1h0m52s`), so a batch nearing its cap is visible
before the run.

#### A story gets 30 s in a full run

Backlog #545 ([a-file-that-fails-to-load-is-re-run-once](../development_lifecycle_decision.md#a-file-that-fails-to-load-is-re-run-once),
🔄 2026-12-23). Vitest caps each story at **15 s** in browser mode — its own default; `frontend/vitest.config.ts` sets
none. A full run raises it to **30 s** from its command line: `san test full`'s Storybook part runs `vitest run
--project=storybook --testTimeout=30000`, and so does each story file it re-runs after a load failure and each story file
[`san test accept-run`](#test-accept-run) re-runs to judge a run. Every other story run — a builder's `npx vitest run
--project=storybook <files>`, `npm run test:stories` — keeps 15 s, so a slow story still shows early.

| Why | |
| --- | --- |
| a lone spike reds the gate | in two of the three full runs before (`20261222-202357`, `20261223-001148` — the gates of #531 and #540) ONE story ran past 15 s on the busy e2e PC while nothing else ran past 9 s (*Summary › A filter leaves the cards*, *warehouse_hours 3*); each was steadied after (#537, #544), then the next spike landed on another story |
| still a failed check | a timeout inside a story is a CHECK failure, never re-run ([below](#a-file-that-fails-to-load-is-re-run-once)) — a story that hangs still fails, after 30 s |
| the flag reaches the stories | proved 2026-12-23 on vitest 4.1.10: `ConfirmDialog.stories.tsx` with `--testTimeout=1` — all 14 stories *Test timed out in 1ms*; with `--testTimeout=30000` — 14 passed |

The run record names the cap: `story_cap_secs` on the Storybook part and on each story re-run in `run.json`; *Each
story capped at 30 s* in `summary.md`'s Storybook section and *Each story re-run capped at 30 s* under its *Re-run once*
table. The plan (`--dry-run`) prints it beside the part's 20-min cap, and `accept-run`'s plan below its files. The
constant is `fullStoryTimeout` in `tools/san/test_full.go`; `tools/san/test_story_cap_test.go` pins the argument
building, the record, and that `frontend/vitest.config.ts` sets no cap of its own.

### A file that fails to load is re-run once

The rule is [a-file-that-fails-to-load-is-re-run-once](../development_lifecycle_decision.md#a-file-that-fails-to-load-is-re-run-once):
a story or spec **file** that never ran a check because it failed to load is re-run **once, by itself**, inside the same
full run, and green on the re-run counts as green; a failed check — an assertion, a timeout inside a test, a crash after
the file loaded — is **never** re-run; the same file failing to load again is red. The first full run on a frozen copy
(`runs/20261114-100420`) is why: 10 story files failed to load (all passed alone). It was first blamed on the copy's cold
Vite dependency cache; measured 2026-11-14 (`DEBUG=vite:deps`), the cold copy pre-bundles once at startup and never
re-bundles. The real cause was the test browser refusing requests — Chromium's `net::ERR_INSUFFICIENT_RESOURCES`, when
every story file's new iframe re-requested its whole module graph (~86,000 requests a run, 78,000 of them 304s); since
then `frontend/.storybook/runCachePlugin.ts` lets the browser cache modules for one `vitest run` (~8,000 requests). A unit test's `vi.mock` does not
turn it off — it runs in Node, never in the browser; read as one, `pickerBadges.test.ts` kept it off from 2026-12-02
until #390.

Failures are sorted **per file**, conservatively — only these exact signatures make a load failure; anything else,
an unknown message, a failure no file can be named for, or a file with one load failure and one failed check, is red:

| Part | A load failure is | Read from |
| --- | --- | --- |
| Storybook | a FAIL'd **suite** (`FAIL \|storybook (chromium)\| <file> [ <file> ]`) whose error says `Failed to import test file` or `Failed to fetch dynamically imported module` | `stories.log` |
| Storybook | a FAIL'd **story** (`FAIL \|…\| <file> > <story>`) whose error is ONLY `Failed to fetch dynamically imported module: <url>` — beside the empty `TypeError:` header, the "Click to debug" link and stack frames. The import failed; no check ran | `stories.log` |
| Storybook | an **unhandled error** `Failed to run the test <file>.` caused by `Cannot connect to the iframe` | `stories.log` |
| e2e | Playwright (1.61) stops the WHOLE run when a spec fails to load: the batch's JSON report loaded no suite and counted no test, and every one of its top-level `errors` names a spec of the batch — by `location.file` (an absolute path, read as the batch's spec key it ends with; a
SyntaxError, a throw while the file is evaluated) or by `Cannot find module '…' imported from <spec>`. An error in the global setup (its location is `global-setup.ts`), a web server that never started, a missing import in a helper — not a spec's load failure; since #269 the batch is re-run once whole when it ran no test ([a batch that stopped before any test](#a-batch-that-stopped-before-any-test-is-re-run-once)), else red | `w<K>-b<N>.json` |

The vitest counts must agree too: more failed files (`Test Files N failed`) or errors (`Errors N`) than the log names is
red — something went unread. And **every file it counted must have run**: `Test Files a failed | b passed | c skipped (T)`
with a + b + c < T is red, nothing re-run. Vitest's browser pool stops the whole run at the first file that errors (an
iframe that never loaded, a dropped browser), and the files still queued are in the total but in no count — re-running
the load-failed ones would leave those untested and call the run green. `runs/20261114-100420` (accepted) and
`-131538` (its Storybook part counted green) left 29 and 32 files unrun; `accept-run` now refuses such a run.

A **coloured** log reads as an uncoloured one (#406). The e2e PC's runner makes vitest colour its output (it takes it for a terminal): the summary titles are dimmed and the project label is a coloured badge, not `|storybook (chromium)|`. Read raw, every such run's *Per file* named its file `storybook (chromium)  src/…` and added a false *no `Test Files` summary — the run did not finish* (14 runs, 2026-11-28 to 2026-12-12; the verdict was right). `tools/san/test_retry.go` `plainVitest` turns the badge back into `|name|` and drops every other control code before any match — the per-file sort, the counts, the files-ran check and `accept-run` all read through it.

The **why** on a *Per file* line is the error's first MESSAGE line (#407). Vitest prints the error's class alone on its line (`AssertionError: `, `TestingLibraryElementError: `) with the message below it; every such bare `<Name>Error:` is skipped — before, 11 of those 14 runs read just the class. A jest-dom matcher line (`expect(element).toHaveValue(1)`) adds what it compared, as jest-dom labels it: *— Expected the element to have value: 1 · Received: 8* (an empty value reads *(empty)*; testing-library's DOM dump is never read). A message ending in `:` adds the line that names its subject — the element a click could not reach after *Unable to perform pointer interaction …:*. The why is cut at 240 bytes, on a character.

| | Storybook | e2e |
| --- | --- | --- |
| re-run | each load-failed file by itself: `vitest run --project=storybook --testTimeout=30000 <file>` in the copy (cap 10 min, [30 s a story](#a-story-gets-30-s-in-a-full-run)), after the full Storybook run | each load-failed spec alone, then the batch's other specs (they never ran) together — fresh batches on the same worker's database, ports and events project, before the template is dropped (`--shared-db`: on `warehouse_test`) |
| only when | every Storybook failure is a load failure — a failed check makes the part red, nothing is re-run | no e2e batch failed a test or hit its cap |
| green | the re-run ran tests and none failed | the fresh batch passed with tests run |
| logs | `stories-rerun-<n>.log` | `w<K>-rerun<n>.log` / `.json` |

The run record names every file re-run, why (the signature matched) and its result: `reruns` in `run.json`, a
*Re-run once* table in `summary.md`, the failures per file (load / check) under the Storybook section, and a *re-run
after a load failure N/M green* note in the run's one-line verdict. A run that ended before this was built — or one
whose load failures could not be re-run — is made the baseline with [`test accept-run`](#test-accept-run).

#### A batch that stopped before any test is re-run once

Backlog #269. In 2 of 3 multi-worker runs on the e2e PC one worker's first batch died in 2–3 s with 0 tests: `Error:
e2e/global-setup.ts: file must export a single function.` (w4 of `runs/20261204-220023` and `-231012`), which no row of
the table above sorts as a load failure — it names no spec — so the run was RED with no failed test. The cause, read in
Playwright 1.61's source: the workers start together on ONE frozen copy, and Playwright keeps the TypeScript it
compiles in one transform cache (`<os temp>/playwright-transform-cache-<uid>`, or `PWTEST_CACHE_DIR`), one file per
source file, written in place — the old entry removed, then the file truncated and written. A worker that reads
`global-setup.ts`'s entry between another's truncate and its write gets an EMPTY module, so no default export. Not
reproduced at its natural speed here (some 900 Playwright starts on Windows and in a Linux container); reproduced in a
Linux container whose own copy of Playwright waited 40 ms between the truncate and the write — a writer descheduled on a
loaded CPU: 17 of 154 runs sharing one cache died with exactly that error, none of 154 with a cache each. Two fixes:

| | |
| --- | --- |
| a cache per worker | every worker's Playwright gets `PWTEST_CACHE_DIR=<os temp>/san-playwright-cache/w<N>` (`e2eWorker.env`, `playwrightCacheDir`) — one batch at a time on it (its run lock); entries are keyed by the file's absolute path, so another checkout's `w1` never reads them. A test pins that the installed Playwright still reads that variable |
| the safety net | an e2e batch that exited non-zero (no cap hit) while its JSON report counted no test at all — on an error that names no spec of it: its global setup read empty, threw, or a web server never started — re-runs **once, whole**, as one fresh batch on the same worker (`BatchResult.no_tests`, re-run kind `no-tests`). No check ran, so none is re-run; stopping before any test again is red. Like a load failure: only when no batch failed a test or hit its cap, and named in the run's *Re-run once* table, its batch row (*stopped before any test — re-run once, whole*) and its one-line verdict (*re-run once (a load failure, or a batch that stopped before any test) N/M green*). `accept-run` plans such a batch of an ended run the same way. A batch whose tests ran and then exited non-zero (a global teardown that threw) stays red |

### Parallel workers (`--workers N`)

**The default is ONE worker** — the name-ordered batches above, one after another, ~33–35 min — the owner's call, so the
machine's CPU is not heavy ([the-full-e2e-runs-on-one-worker](../development_lifecycle_decision.md#the-full-e2e-runs-on-one-worker)).
It is a worker like any other: `w1` below, its own database, ports and events project, so it never meets the live
tree's runs. With `--workers N` (N > 1, on request) it runs as N
whole Playwright runs **at once** from the frozen copy, and each worker has its own of everything a run touches — so
no worker can see, reset or be pushed another's data ([frontend/playwright.config.ts](../../frontend/playwright.config.ts),
[frontend/e2e/env.ts](../../frontend/e2e/env.ts)):

| | w1 | w2 | w3 | how |
| --- | --- | --- | --- | --- |
| database | `warehouse_test_w1` | `warehouse_test_w2` | `warehouse_test_w3` | each batch's global-setup **clones** `warehouse_test_tpl` (`db reset-test --template`, ~1 s); the worker's teardown drops it |
| API port | 8181 | 8182 | 8183 | `E2E_API_PORT` — the backend's `ADDR`, `INTERNAL_BASE_URL`, `DOCUMENT_BASE_URL`; specs call `API_URL` |
| UI port | 5181 | 5182 | 5183 | `E2E_UI_PORT` — Vite, `ALLOWED_ORIGINS`, Playwright's `baseURL` |
| events | `warehouse-e2e-w1` | `warehouse-e2e-w2` | `warehouse-e2e-w3` | `E2E_PUBSUB_PROJECT` — the emulator project; `pubsub ensure` points its push subscriptions at the worker's own API port. Before and after every batch san deletes the project's subscriptions and topics with every message they hold, and the batch's `pubsub ensure` makes them again, empty — so a fresh clone never receives an older database's events ([`pubsub drop-backlog`](#pubsub-drop-backlog)) |
| the rest | | | | its run lock `frontend/.e2e-lock.wN`, output `test-results/wN/`, Vite cache `node_modules/.vite-e2e-wN`, saved sign-ins `e2e/.auth/wN/`, Playwright's transform cache `<temp>/san-playwright-cache/wN` (`PWTEST_CACHE_DIR`, [why](#a-batch-that-stopped-before-any-test-is-re-run-once)) |

A port another program holds is **skipped** for the next free pair (8184/5184, …) and named in the plan — never
killed; 8080/8081/5174/5175 are never used. The dev servers and the dev database are not touched.

**The template.** `warehouse_test_tpl` is made once per run with the steps `e2e/global-setup.ts` takes — `db
reset-test`, `migrate up-all` (the same service order — region_service's `00003` inserts the whole country), `region
load-seed --replace` of `e2e/fixtures/regions.csv` (the country out, its five rows in), `seed root` with the password
read from `global-setup.ts`; then every batch of every worker clones it instead of migrating. It is dropped at the end.
It costs **45 s** in the plan (`templateCost`) — measured for backlog #170 on 2026-11-30, three runs each: 30–37 s in a
run's fresh copy (a new folder per run, where the first `go run` compiles the main module, 18–22 s), 11–13 s on the live
tree (`--isolated`), region_service's `00003` taking ~4.5 s of either; on the e2e PC 8 s (the copy there sits at one
path and its Go cache stays, so nothing compiles) — so the figure measured here covers that PC. Before #170 it was
20 s, from 15 s measured on 2026-11-14.

**Sharing out** (N > 1). The specs are placed **longest first**, each on the worker with the least work so far (LPT), by the
per-spec times the newest recorded full runs hold (`e2e_report/runs/*/run.json` — a run on more than 3 workers only ÷
its measured slowdown, [below](#a-run-on-more-than-3-workers-feeds-the-times)), else an old `summary.txt`
(`--times`, each batch's time shared by the tests its `b<N>.log` ran), else the record of a path the spec had — [a moved
spec keeps its recorded time](#a-moved-spec-keeps-its-recorded-time) —, else the per-test rate of the spec a file was
split from (`restock_x.spec.ts` ← `restock.spec.ts`), else the per-test rate of the spec(s) deleted in the commit that
added it ([a split git did not pair](#a-split-git-did-not-pair-reads-the-spec-it-deleted)), else 6.5 s a test
(Playwright `--list` counts them). Inside a
worker the specs run in **name order**, in batches of up to 6, each batch on a fresh clone — so every
"named to sort after `orders.spec.ts`" rule still holds where two such specs meet. Each batch is capped at max(3, N)
times its estimate beside N workers — three up to three workers — at least 590 s ([the caps](#the-batches-and-their-caps)).

**Coupled specs.** Specs that must share one database — one READS what an earlier one wrote — are listed in
[frontend/e2e/coupled.txt](../../frontend/e2e/coupled.txt), one group per line, each spec by its path under `e2e/`,
and travel as one unit (same worker,
same batch, name order). None today: every spec seeds its own ground; the couplings found (polluters that must sort
after `orders.spec.ts`/`statement.spec.ts`; `settlement_imports.spec.ts` before `the_closed_shop.spec.ts`, which
import the same fixture) are of the sort-after kind, which name order keeps and separate databases cannot break.

**Sign in once per role.** Each batch's setup signs root in once through the real Login RPC and saves it as a
Playwright storageState (`e2e/.auth/<worker>/root.json`); a test's first sign-in as root loads it instead of typing
the form ([frontend/e2e/session.ts](../../frontend/e2e/session.ts)). `auth`, `profile` and `users` still type it —
signing in is what they test — and so does any second sign-in inside a test.

**Why 3.** Measured on this machine on 2026-11-14 (31.8 GB RAM, i7-11700F 8 cores / 16 threads): 19.1 GB free
idle, 14.2 GB at the 3-worker peak — a worker (Go API, Vite, Playwright, Chromium) takes about 1.6 GB. Memory
would carry more; 3 is the decision's "2–3 to start", and each extra worker adds a server start per batch and CPU
contention for every spec.

**What it records** — `e2e_report/runs/<stamp>/`:

| File | |
| --- | --- |
| `run.json` | everything below, machine-readable |
| `summary.md` | the verdict; go and Storybook with their failures; one row per batch (exit, time, counts); **pass/fail and time per spec**; the failures |
| `fingerprint.json` | the fingerprint tested (its 12-character sum is in the summary) |
| — | the areas changed since the previous run, and the slices logged since it ([`test slice`](#test-report--test-slice)) |
| `go.log`, `stories.log`, `b<N>.log`, `b<N>.json` | the logs, and Playwright's JSON report per batch (`b<N>` only for `--shared-db`); the go and Storybook sections of `summary.md` say where each ran (*Ran on database warehouse_test_go* / *vitest browser port :6116*) |
| `failures/b<N>/` | a failing batch's traces, screenshots and videos (Playwright clears them at its next run); a worker's are `failures/w<K>-b<N>/` |
| `w<K>-b<N>.log`, `w<K>-b<N>.json`, `template-<n>.log` | each worker's batch logs (`w1-b<N>` on one worker), and the template's four steps |
| — | the workers (database, ports, events project, batches, time) — a table in `summary.md`, `workers` in `run.json` |
| `proto/` | the `.proto` files tested — become `last_green_proto/` when green |
| `stories-rerun-<n>.log`, `w<K>-rerun<n>.log` | a load-failed file's one re-run ([above](#a-file-that-fails-to-load-is-re-run-once)); `reruns` in `run.json` and a table in `summary.md` say which, why, and how each went |
| `accept-<stamp>/` | the logs of a later [`test accept-run`](#test-accept-run); `acceptances` in `run.json` |

The plan on one worker (`go run ./tools/san test full --dry-run`, 2026-11-18 — each batch's estimate and cap at the end
of its line):

```
(dry run: nothing is copied or run)
full run — the plan

  fingerprint  3466 source files (6921abd25057) — 369 changed since the last green run
  copy         D:\pdcgo\warehouse_revamp → D:\pdcgo\.san_frozen\warehouse_revamp-20261118-115423
               without .git, build output, e2e_report; generated code kept;
               frontend/node_modules hard-linked file by file (its .vite/.vitest/.cache the copy's own, empty)
  locks        e2e_report/.full_run.lock (a second full run refuses), and the live frontend/.e2e-lock.w1 (a live-tree run as that worker refuses)
  meanwhile    the live tree's Go DB tests and smoke / affected --run (warehouse_test, :8081/:5175 — still one of those at a time) and its Storybook (:6106) share nothing with this run and may go on
  1 go         go test -count=1 ./...   (in the copy, on its own database warehouse_test_go — not warehouse_test; cap 30m0s)
  2 stories    node node_modules\vitest\vitest.mjs run --project=storybook   (in the copy's frontend, vitest browser port :6116 — not the live tree's :6106; cap 20m0s)
  3 e2e        76 specs on ONE worker
               ONE worker with its OWN database (a clone of warehouse_test_tpl), API and UI ports and events project — nothing the live tree's runs use (warehouse_test, :8081/:5175);
               name order, batches of up to 6 specs, the restock family (restock*.spec.ts) together; each on a fresh clone, capped at 3× its estimate, at least 9m50s (restock 25m0s)
       tpl  warehouse_test_tpl — migrated + seeded once (db reset-test, migrate up-all, region load-seed, seed root), about 45s
       w1  db warehouse_test_w1 · API :8181 · UI :5181 · events warehouse-e2e-w1 · 76 specs in 14 batches · about 62 min
           b1  a_warehouse_picker_needs_no_two_letters.spec.ts (6s) auth.spec.ts (19s) bundles.spec.ts (18s) expenses.spec.ts (19s) finance_metrics.spec.ts (11s) financial_accounts.spec.ts (42s)  · about 116s · cap 9m50s
           b2  found_requests.spec.ts (29s) inventory.spec.ts (4s) language.spec.ts (4s) liability.spec.ts (19s) opname_sessions.spec.ts (23s) order_drafts.spec.ts (20s)  · about 98s · cap 9m50s
           b3  order_selling_wants_to_create.spec.ts (136s) order_selling_wants_to_create_debt_limit.spec.ts (98s) order_selling_wants_to_create_return_and_stock.spec.ts (78s) order_warehouse_wants_to_confirm.spec.ts (39s) order_warehouse_wants_to_hand_over.spec.ts (214s) order_warehouse_wants_to_pick.spec.ts (98s)  · about 663s · cap 33m9s
           b4  orders.spec.ts (243s)  · about 243s · cap 12m7s
           b5  products.spec.ts (27s) profile.spec.ts (7s) racks.spec.ts (11s)  · about 45s · cap 9m50s
           b6  restock.spec.ts (36s) restock_references_in_use.spec.ts (13s) restock_selling_wants_to_cancel.spec.ts (27s) restock_selling_wants_to_edit.spec.ts (591s) restock_selling_wants_to_raise.spec.ts (199s) restock_selling_wants_to_report_lost.spec.ts (18s) restock_warehouse_wants_to_accept.spec.ts (274s) restock_warehouse_wants_to_correct_count.spec.ts (18s) restock_warehouse_wants_to_receive.spec.ts (41s)  · about 1218s · cap 1h0m52s
           …   (b7–b13: six specs each, name order, 77–166s, cap 9m50s)
           b14  users.spec.ts (76s) warehouses.spec.ts (11s) writes_need_a_shop_grant.spec.ts (9s)  · about 96s · cap 9m50s
       coupled      none listed (frontend/e2e/coupled.txt) — every spec is placed on its own
       e2e wall     about 62 min on one worker (the template, then its batches one after another)
       times        18 from its test count, 4 from the rate of the spec it was split from, 54 from a recorded full run
               before each batch: stop that worker's own leftover servers on its two ports (never another program's), check Docker and Postgres; afterwards the template is dropped
  load retry   a story or spec file that only failed to LOAD is re-run once, by itself, in the copy; a failed check never is (a-file-that-fails-to-load-is-re-run-once)
  record       e2e_report/runs/<stamp>/ (run.json, summary.md, fingerprint.json, logs, failures/), latest.md
  last green   e2e_report/last_green.json moves only when go, Storybook and every e2e batch are green
  estimate     about 68 min
```

Before #75 the same plan capped b3 at 9m50s (its 663 s estimate already over it) and b6 at 25m0s (the tester measured
the family at ~1740 s on w1).

#### A moved spec keeps its recorded time

A run records each spec's time under its path under `e2e/`, so a spec moved since — #162 put every spec in a feature
folder, most renamed on the way — had no record of its own and was planned at 6.5 s a test, which mis-plans the
batches and their caps (backlog #220). Before that, the estimate reads the record of a path the spec **had**
(`tools/san/test_spec_moves.go`):

| step | where the path comes from |
| --- | --- |
| 1. the path git renamed it from | `git diff -M --diff-filter=R HEAD` (a `git mv` not yet committed), then `git log -M --diff-filter=R` — both run in `frontend/e2e` with `--relative`, so a path is already a spec key; followed back step by step (a → b → c: c reads b's record, else a's) |
| 2. the same file name in another folder | a move git did not pair (a plain copy, a file edited past git's rename threshold) — the newest run's record when several folders hold the name |

A path some spec has **now** is never borrowed — its record is that spec's own. A split file's parent
(`restock_x.spec.ts` ← `restock.spec.ts`) is looked up the same way, so a parent that moved still gives its rate. The
record keeps its time and test count (scaled to the tests the file holds now) and its source names the path read
(`run 20261204-… as orders.spec.ts (git renamed it)`); the plan's `times` line counts each step apart. No git, or a
root that is not a checkout, gives no renames — the file name still applies.

Measured 2026-12-05 (`san test full --dry-run`, 260 specs): in the tester's worktree (its records — partial runs on at
most 3 workers) `11 from a recorded full run, 2 from the rate of the spec it was split from, 247 from its test count` →
11 recorded, 134 git's rename, 38 its file name, 9 split rate, 68 test count (the `times` line, shortened), 175 estimates
changed, the one-worker wall 168 → 156 min; in the dev checkout (records from 2026-11-16) `260 from its test count` → 52
git's rename, 28 split rate, 180 test count.

#### A run on more than 3 workers feeds the times

The estimate used to read only runs on at most 3 workers: more share the CPU too thinly for a spec's time to plan with
as it is, so the tester's 6-worker full runs on the e2e PC — every whole-suite run since 2026-11-28 but one on 5 and
one on 8 workers — never refreshed a
record, and 68 specs still planned at 6.5 s a test after #220 (backlog #271). Since then a run on more workers feeds
the records too, each spec's time **divided by the slowdown measured at its worker count** — the one Go table
`measuredSlowdowns` in `tools/san/test_workers.go` that the [*time* row](#workers-on-the-e2e-pc) cites:

| workers | a spec's time ÷ | measured |
| --- | --- | --- |
| 1 | 1 (as it is) | the unit — this machine's one worker; the e2e PC's one worker ran ×0.91, not applied (a `run.json` does not say which PC timed it) |
| 2–3 | 1.2 (`parallelSlowdown`, as before) | this machine, the 3-worker subset run of 2026-11-14 |
| 6 | 1.8 headless, 2.3 headed | the e2e PC, #168 (the tester's runs of 2026-11-28/29 against this machine's one-worker times of the same specs) |
| 4, 5, 7+ | — the run is **skipped** | nothing measured |

**An unmeasured count is skipped, never interpolated**: between 3 (this machine, headless) and 6 (the e2e PC) a line
would join two places and two screens; past 6 nothing is measured (8 workers' ×3.95 is the worst batch against its
estimate, not a spec's slowdown); and a guessed figure would replace an older measured record of the same spec. Of the
tester's 531 runs, three are on such a count (5, 5 and 8 workers), each older than the 6-worker runs that time the same
specs. A new count is measured the #168 way and added to the table before a run on it feeds anything — until then
`ssh.worker_test` moved off 6 brings back today's staleness.

**Headed or headless** comes from the run's own `run.json` (`headed`, written since #271 by every full run whose
browsers showed — `SAN_E2E_HEADED`), else, for a run before it, from the `remote.json` it came back from the e2e PC with
(38 of the tester's 6-worker runs were headed, the last on 2026-11-30). A run sent there carries its spec times as
before ([the plan there](#how-long-a-run-there-may-take)); a 6-worker run whose `headed` stood only in its `remote.json`
travels with `headed` written into the copy sent, so the plan there divides by the same figure.

**The newest run still wins**, whatever its worker count: a one-worker re-run of a spec newer than the 6-worker run
replaces its scaled time, and the other way round. The source reads `run 20261205-005302 (6 workers, ÷1.8)`, and the
plan's `times` line counts these apart (`from a recorded full run on more than 3 workers (÷ its measured slowdown)`).

**Where the e2e PC's runs land:** the sender's own `e2e_report/runs/<stamp>/` (`run.json`, `summary.md`,
`fingerprint.json`, `remote.json`) — for the tester, its worktree's `D:/pdcgo/warehouse_revamp_e2e/e2e_report/runs/`,
the very folder a `san test` run there reads (`reportDir` of the checkout it runs in), so nothing is copied.

#### A split git did not pair reads the spec it deleted

The 13 files split from `orders.spec.ts` (#163) have no rename git pairs (each holds a few of its 31 tests) and no
matching file name. A spec still without a time — no record of its own or of a path it had, and no parent its name
points to — reads the spec(s) **deleted in the commit that added it** (`splitRecords`, `tools/san/test_spec_moves.go`):
their record's per-test rate × the tests this spec holds. Several deleted in that commit give their pooled rate (all
their seconds over all their tests); each deleted spec's record is read as a moved one's — its own path's, else a path
git renamed it from before (`inventory/orders.spec.ts` ← `orders.spec.ts`), else its file name's; a deleted spec with
no test count in its record (an old `summary.txt`) is not read. The commits come from `git log -M --diff-filter=ADR` in
`frontend/e2e` (plus the working tree's own diff against HEAD, a split staged but not committed), walked newest first
from the spec's path through its renames to the commit that added it.

It comes **after** the parent the name points to (`restock_x.spec.ts` ← `restock.spec.ts`): a file's name is a direct
claim, a commit's deletions are circumstantial — #162's move (`4d5708ee`) deleted 84 specs git did not pair while
adding 92, and read first, their pooled rate (the suite's average, about 6 s a test) took the place of the restock
family's own parent rate for 9 specs. Specs added in such a commit still read that average before falling to 6.5 s.

Measured 2026-12-05 in the tester's worktree (`san test full --dry-run`, 260 specs, its HEAD `3be702f5`; `san.exe`
built from the live tree, nothing written there):

| | specs at 6.5 s a test | the `times` line | wall, 6 workers / 1 worker |
| --- | --- | --- | --- |
| before #271 | 68 | 11 recorded, 134 git's rename, 38 file name, 9 split rate, 68 test count | 32 / 156 min |
| the split alone (no 6-worker runs read) | 13 | … 9 split rate, 55 the spec deleted in the commit that added it (14 from `orders.spec.ts`'s record, 41 from #162's pooled rate), 13 test count | 32 / 155 min |
| #271 | **0** | 260 from a recorded full run on more than 3 workers (the newest, `20261205-005302`, timed all 260) | 32 / 154 min |

232 of the 260 estimates changed; the cap of a run sent there went from 4h7m31s to 4h8m24s.

### Errors you should expect

| Message | Cause |
| --- | --- |
| `a full run is live (pid …) — two full runs at once share the template …` | Another `test full` holds `e2e_report/.full_run.lock`. Wait — `test report` shows it. (`smoke`, `affected --run` and Go DB tests are NOT refused by it) |
| `a Playwright run in this folder runs as worker w1 (frontend/.e2e-lock.w1, …)` | A live-tree repro running as worker `w1` — the full run's database. Wait for it, or run the repro as `w9` |
| `another e2e run is live (frontend/.e2e-lock, pid …)` | Only with `--shared-db`: a Playwright run in this folder on `warehouse_test`. Wait for it |
| `no free port for the copy's Storybook run in 6116–6155` | Other programs hold every candidate — stop some |
| `--shared-db runs the e2e on the one warehouse_test — it takes no --workers N` | `--shared-db` is the single-database run; drop one of the two |
| `STOP: :5175 is held by pid … (…)` | Another program holds an e2e port. It is never killed: stop it, or run Playwright with a temporary config on a free port |
| `STOP: Docker is not running` / `warehouse_revamp_postgres is not healthy` | Start Docker Desktop, wait for Postgres, `go run ./tools/san dev setup --no-docker` |
| `the copy folder … already exists` | A `--copy-dir` in use. Pick another, or remove it |
| `frontend/node_modules is missing` | `go run ./tools/san dev setup` (or `npm install`) first |
| `the full run is not green — e2e_report/runs/<stamp>/summary.md` | Exit 1. Read the summary; `last_green.json` did not move |
| `--workers N: want 1 to 6 on this machine` | Pick 1 (the default, the owner's) to 6; 3 is the measured most — more only on the e2e PC (`type: ssh`) |
| `--workers N: want 1 to 16 on the e2e PC` | Past the e2e PC's typo guard — the owner's count there is 10 ([workers on the e2e PC](#workers-on-the-e2e-pc)) |
| `no free port pair for N workers in 8181–8220 / 5181–5220` | Other programs hold every candidate pair — stop some, or run fewer workers |
| `the template step "migrate up-all" failed` / `cloning … from the template …` | The template could not be made or copied — `runs/<stamp>/template-<n>.log`; a clone fails while anything is connected to `warehouse_test_tpl` |
| `smoke.txt names tests Playwright does not list exactly once` | A smoke test was renamed or moved — fix `frontend/e2e/smoke.txt` |
| `frontend/e2e/<list> names a spec by a path it no longer has — … line N: x.spec.ts — it is inventory/x.spec.ts now` | A run list (`smoke.txt`, `affected.txt`, `coupled.txt`) still names a moved spec by its old path — name it by the new one ([the layout](#the-e2e-layout-san-test-reads)) |
| `frontend/e2e/shared/x.spec.ts: shared/ holds no specs, so no batch would ever run it` | A spec in `shared/` or `fixtures/` — move it into its feature folder |

---

## `test accept-run`

Makes an **ended** full run the green baseline when its only failures were **load** failures
([a-file-that-fails-to-load-is-re-run-once](../development_lifecycle_decision.md#a-file-that-fails-to-load-is-re-run-once))
— a run that ended before the in-run re-run was built (the first one, `20261114-100420`), or one whose load failures
could not be re-run then.

```sh
go run ./tools/san test accept-run 20261114-100420 --dry-run    # check the run, list what would be re-run
go run ./tools/san test accept-run 20261114-100420              # re-run them now; on all green, move last_green.json
go run ./tools/san test accept-run 20261114-100420 --rerun src/pages/product-discover/stories/Search.stories.tsx \
    --reason "<the owner's words making this run the baseline>"
```

| Flag | |
| --- | --- |
| `--rerun <file>` (alias `--rerun-passed`) | Also re-run this **Storybook** file (from `frontend/`) although its failure is a CHECK failure — **only on the owner's word** that this run is the baseline. Repeatable; only a file that failed in the run; needs `--reason`. An e2e test that failed is never accepted |
| `--reason` | Why the `--rerun` files may be re-run — recorded in `run.json`, `summary.md` and `latest.md` |
| `--dry-run` | Check the run and print what would be re-run; re-run nothing, move nothing |

**What it checks — it refuses, changing nothing, when any fails:** the run is a whole `full` run (not partial, not
stopped, not already green, not already accepted, no earlier red acceptance — a file is re-run once, a second failure is
red); `go test` green; the e2e has **0 failed tests**, and a red batch is one that failed only to load (the e2e
signature [above](#a-file-that-fails-to-load-is-re-run-once), read from its JSON report) or one that stopped before any
test ([#269](#a-batch-that-stopped-before-any-test-is-re-run-once) — re-run whole, its specs together); every Storybook failure in
`stories.log` is a load failure by the same classifier — or a file named with `--rerun` and `--reason`; none
unattributed; no in-run re-run red.

**What it does:** re-runs each of those files **once, by itself, now, in the live tree** — a story file with `vitest run
--project=storybook --testTimeout=30000 <file>` (a full run's [30 s a story](#a-story-gets-30-s-in-a-full-run)), a load-failed e2e batch as its load-failed spec alone and then its other specs, on :8081/:5175
like a level-2 run (it refuses while any full run is live — that run moves `last_green.json` when it ends — or
another e2e run holds `frontend/.e2e-lock`). When every re-run is green, it moves
`e2e_report/last_green.json` to **that run's** fingerprint (`runs/<stamp>/fingerprint.json` — never today's tree; the
files changed since then stay *changed since the last green run*) and its `.proto` files to `last_green_proto/`. It
records the acceptance — every file, why (`load`, `never-ran`, or `named` with the reason), its result, and whether the
file still reads as the run tested it — as `acceptances` in `run.json`, an *Accepted* section in `summary.md` (the run's
verdict then reads `GREEN (accepted …)`), and a line under *The last green full run* in `latest.md`. A red re-run is
recorded too (*Not accepted*) and moves nothing; logs in `runs/<stamp>/accept-<stamp>/`.

The first run, accepted for real on 2026-11-14 (`--rerun` for the Search story: a 15 s timeout is a CHECK failure by
the rule — its log does not tie it to the re-bundle — re-run only because the owner made this run the first baseline;
long lines cut here with …):

```
accept-run 20261114-100420 — full 2026-11-14 10:04 · RED · 23m24s · go ✓ 47 passed · stories ✗ 4 failed (exit 1) · e2e 312 passed, 2 skipped · `runs/…
  fingerprint  8dcc80678c5c (3239 files) — what last_green.json would become
  go           ✓ 47 passed
  e2e          312 passed, 2 skipped
  stories      ✗ 4 failed (exit 1) — per file: 10 failed to load, 1 failed a check
    load   src/components/badges/SettlementSourceBadge.stories.tsx — Failed to import test file (SettlementSourceBadge.stories.tsx) — Failed to fetch…
    load   src/components/chrome/ColorModeToggle.stories.tsx — Failed to import test file (setup-file-with-project-annotations.js) — Failed to fetch …
    load   src/components/chrome/Logo.stories.tsx — Failed to import test file (setup-file-with-project-annotations.js) — Failed to fetch dynamically…
    load   src/pages/restock-form/index.stories.tsx — Failed to import test file (setup-file-with-project-annotations.js) — Failed to fetch dynamical…
    load   src/pages/supplier-discover-detail/index.stories.tsx — Failed to import test file (setup-file-with-project-annotations.js) — Failed to fet…
    load   src/components/chrome/StatsToggle.stories.tsx — Failed to import test file (StatsToggle.stories.tsx) — Failed to fetch dynamically importe…
    load   src/pages/products/index.stories.tsx — Failed to import test file (setup-file.js) — Failed to fetch dynamically imported module (setup-fil…
    load   src/features/orders/form/WarehouseBand.stories.tsx — Failed to import test file (WarehouseBand.stories.tsx) — Failed to fetch dynamically …
    load   src/components/feedback/EmptyHint.stories.tsx — Failed to fetch dynamically imported module (@storybook_react-dom-shim.js) — the story's o…
    load   src/pages/supplier-discover/index.stories.tsx — unhandled: Failed to run the test — Cannot connect to the iframe
    named  src/pages/product-discover/stories/Search.stories.tsx — named with --rerun: the owner made run 20261114-100420 the first green baseline (d…
  re-run       11 files, each ONCE by itself, now, in the live tree (D:\pdcgo\warehouse_revamp\frontend)

→ re-running in the live tree (fingerprint now 5f1d4786ce5b; the run tested 8dcc80678c5c)
  ✓ 3 passed src/components/badges/SettlementSourceBadge.stories.tsx
  ✓ 3 passed src/components/chrome/ColorModeToggle.stories.tsx
  ✓ 5 passed src/components/chrome/Logo.stories.tsx
  ✓ 2 passed src/pages/restock-form/index.stories.tsx
  ✓ 2 passed src/pages/supplier-discover-detail/index.stories.tsx
  ✓ 5 passed src/components/chrome/StatsToggle.stories.tsx
  ✓ 2 passed src/pages/products/index.stories.tsx
  ✓ 3 passed src/features/orders/form/WarehouseBand.stories.tsx
  ✓ 3 passed src/components/feedback/EmptyHint.stories.tsx
  ✓ 2 passed src/pages/supplier-discover/index.stories.tsx
  ✓ 4 passed src/pages/product-discover/stories/Search.stories.tsx

**Accepted** 2026-11-14 11:10 by `san test accept-run`: 11 files re-run once each in the live tree, all green — 10 load failures, 1 named with --reru…
```

Then `test measure` compares with that run: only the files changed since it (`8dcc80678c5c`) count.

---

## `test report` · `test slice`

```sh
go run ./tools/san test report                 # latest.md, then the recent full and level-2 runs
go run ./tools/san test slice "restock layout pass"   # log the files changed since the last mark
```

`report` prints `e2e_report/latest.md` — the last full result, the last green one, **whether today's files
are covered**, the due/overdue line, the last smoke/affected run — and one line per recent run (`--runs`,
default 5).

`slice` appends to `e2e_report/slice_log.md` the files changed since the previous mark (or the last green
run), under the time and the name given, and keeps the fingerprint as the next mark. A full run's summary
lists the slices logged since the previous run, so a failure is traced to the slice that changed its files —
without git.

### `e2e_report/`

At the repo root, gitignored — nothing in it is committed:

| | |
| --- | --- |
| `latest.md` | the last result, and whether today's files are covered (rewritten by every `test` command that measures) |
| `last_green.json` | the fingerprint the last all-green, non-partial full run tested — or the run a [`test accept-run`](#test-accept-run) accepted |
| `last_green_proto/` | that run's `.proto` files — what `measure` diffs a `.proto` against |
| `runs/<stamp>/` | one full run (above); `accept-<stamp>/` inside it — a [`test accept-run`](#test-accept-run)'s logs |
| `level2/<stamp>-smoke/`, `level2/<stamp>-affected/` | one smoke or affected run: `run.json`, `summary.md`, the logs |
| `html/` | THE Playwright HTML report — the last run's, any kind, whoever ran it ([`test report-html`](#test-report-html)); `run.txt` in it names the run. The MAIN checkout's: a run from the tester's worktree writes here too |
| `html.new/`, `html.old/`, `html.lock` | a merge in progress, the report it replaces (for the instant of the swap) and their lock — none outlives a run |
| `slice_log.md`, `slice_mark.json` | the slice log and its last mark |
| `state.json` | since when the full run has been due (the overdue rule) |
| `.full_run.lock` | a live full run |
| `frontend_audit/` | [`audit frontend`](#audit-frontend): `<stamp>/` per run, `build/<hash>/` the cached production builds, `bin/` its API binary, `template.json` a log of this checkout's last template build (the state itself lives on the template database) |
| `.frontend_audit.lock` | a live frontend audit |

---

## `test report-html`

```sh
go run ./tools/san test report-html              # which run it is (run.txt), then the report on http://localhost:9323
go run ./tools/san test report-html --port 9400  # on another port
```

**One report for the repo — the last run's**
([san-test-keeps-one-html-report-the-last-runs](../development_lifecycle_decision.md#san-test-keeps-one-html-report-the-last-runs),
#165). `san test` keeps ONE Playwright HTML report and nothing per run (the owner: *"it taking much space"*):

| | |
| --- | --- |
| every batch | of every kind — smoke, `affected --run`, `full`, `accept-run`; the live tree, `--isolated`, parallel workers and the e2e PC alike — adds the **blob** reporter: `--reporter=line,json,blob`, its blob `blob/<batch>.zip` in the run's folder (`w1-b2.zip`, named as its log), through `PLAYWRIGHT_BLOB_OUTPUT_FILE` — the installed Playwright's (1.61.1) `PLAYWRIGHT_BLOB_OUTPUT_DIR` empties its folder first, so each batch would delete the blobs before it |
| the run's end | green, red or a cap hit: `playwright merge-reports --reporter html` of the run's blobs into `e2e_report/html.new/` (`PLAYWRIGHT_HTML_OUTPUT_DIR`, `PLAYWRIGHT_HTML_OPEN=never`; a full run merges in its frozen copy, before the copy goes, so the report quotes the files it tested), `run.txt` written in it, then swapped in whole: `html` → `html.old`, `html.new` → `html`, `html.old` deleted. The blobs are deleted either way |
| where | the **main checkout's** `e2e_report/html/` — the tester's worktree finds it as it finds `development.yaml` (`mainCheckout`), so a builder's smoke replaces the tester's full run's report, and the other way round |
| on the e2e PC | the run merges there (the san in its runner), and its `html/` is copied back into this repo's `html.new/` and swapped in the same way (a `sent` line added to its `run.txt`), then deleted there |
| what it holds | the run's tests; a failed test's trace and video (`retain-on-failure`, `frontend/playwright.config.ts`) — a green run's report stays small |
| `run.txt` | `run` (its id), `kind`, `result` (GREEN / RED / STOPPED and the counts), `commit` (HEAD, and how many tracked files differed from it), `when` (merged), `where` (the machine and the checkout), a `missing` line per batch that wrote no blob (its cap hit) — and `sent` for a run from the e2e PC |

**Never half a report.** The merge writes `html.new/`; only a whole one (its `index.html` written) is swapped in, under
`e2e_report/html.lock` — two runs ending together take turns, and the later swap wins. A merge that fails, an
`html.new/` without `index.html`, a run interrupted (Ctrl+C) or one with no blob at all (every batch hit its cap) leave
the last good `html/` and say so in one `⚠` line; the run's own verdict and exit code never change. A run killed
mid-way (a power cut) leaves at most a half `html.new/` (removed by the next merge) or — between the swap's two renames
— the last good report as `html.old/`: `report-html` shows it there, and the next merge puts it back first. A run with
no Playwright batch (`full --skip e2e`, an `accept-run` of story files only) leaves the report as it was, silently.

`report-html` prints `run.txt`, then runs `playwright show-report <main checkout>/e2e_report/html --port N` from
`frontend/` (the trace viewer needs http, not `file://`), which opens the browser; **Ctrl+C** stops it. `--port`
(default 9323, Playwright's own) is its only flag.

```mermaid
sequenceDiagram
    participant R as a san test run (here, the tester's worktree, or the e2e PC's runner)
    participant P as Playwright
    participant E as the main checkout's e2e_report/
    R->>P: each batch --reporter=line,json,blob, PLAYWRIGHT_BLOB_OUTPUT_FILE=<run folder>/blob/<batch>.zip
    R->>E: take html.lock (wait while another run merges)
    R->>P: merge-reports --reporter html <run folder>/blob → html.new/
    alt index.html written
        R->>E: run.txt into html.new · html → html.old · html.new → html · delete html.old
    else the merge failed, or left no index.html
        R->>E: delete html.new — html stays (one ⚠ line)
    end
    R->>R: delete <run folder>/blob, release html.lock
    Note over R,E: a run on the e2e PC: merged there, its html/ copied into html.new here, the same swap
    Note over R,E: report-html: print html/run.txt, then playwright show-report html --port N
```

### Errors you should expect

| Message | Meaning |
| --- | --- |
| `no HTML report yet: …/e2e_report/html has none — the next san test smoke, affected --run, full or accept-run writes it` | no run has merged one yet (exit 1) |
| `--port N: want 1 to 65535` | the port is out of range |
| `⚠ HTML report not replaced: the merge exited 1 (…/html_merge.log) — e2e_report/html keeps the last good report (run …)` | at a run's end: the merge failed — its log is in the run's folder; the run's result stands |
| `⚠ HTML report: no batch wrote its blob …` · `⚠ HTML report: the run was interrupted, nothing merged …` | at a run's end: nothing to merge; the last report stays |
| `⚠ HTML report not copied back: …` | a run on the e2e PC: its report did not come back whole; the last report stays |

---

## `audit frontend`

```sh
go run ./tools/san audit frontend --dry-run                 # the seat, the screens, the caches, whether it can start
go run ./tools/san audit frontend --screen rack-detail      # one screen (repeatable, or a,b)
go run ./tools/san audit frontend --baseline                # every screen; writes audits/frontend/*.md + baseline.json
go run ./tools/san audit frontend --files a.tsx,b.go        # the Level 2 line: the screens these files reach + the verdict
```

The frontend speed audit ([frontend-speed-is-measured-by-a-dev-tool](../development_lifecycle_decision.md#frontend-speed-is-measured-by-a-dev-tool),
backlog #119). It opens each audited screen of a **production build** in one headless Chromium, one page at a time, as
the role whose daily work it is, and counts — it **asserts nothing** (a measurement, not a test, so its group is
`audit`, not `test`, and it never moves `last_green.json`):

| measure | how |
| --- | --- |
| requests per load | every Connect POST of a warm load; the **shell**'s (CheckAccess, TeamAccessList, the sidebar's two one-row badge reads — `layouts/desktop/Sidebar.tsx`) apart from the **screen**'s own. Every warm load must ask the same — a count that differs is itself a finding (a race) |
| the same RPC asked twice | same method, same body, inside one load |
| CORS pre-checks | the `OPTIONS` requests (seen through the DevTools protocol), informative. The API keeps a pre-check 7200 s (`Access-Control-Max-Age`, backlog #127 — Chromium's own cap; it kept one 5 s before), so a warm load asks none; the cold load opens a fresh browser context per screen and still pays one per request shape |
| calls waiting on each other | **measured**, not guessed from timings: one more load per screen request holds THAT request's answer back 1 s; every request that then starts ≥ 0.5 s later waits on it. The chain depth is the longest path; every chain that deep is listed. The pass runs **twice** (`auditDepPasses`): the depth each pass read is kept (`chain_depths`), so a chain is judged only when it holds in both (the unstable-chain rule, below). A **slow held load** is not a reading ([below](#a-slow-held-load-is-not-a-dependency)) |
| time until usable | in the page (a `requestAnimationFrame` loop): the first frame with the screen's ready element shown, no loading marker in it (`[role="status"]`, `.chakra-spinner`, `[data-busy="true"]`) and no Connect request in flight — held 500 ms with no new request; capped at 15 s ("never usable"). Warm median and min–max |
| requests after one save | the screen's one representative write done through the UI on a warm load; every Connect POST from its answer until 1 s quiet. A read the screen lists missing reads *stale?*; one asked twice or more than listed + 2 reads *storm*. A write the API **refused** (its answer 4xx/5xx — the driver keeps the answer's first 400 bytes) reads *refused*: nothing after it is a refresh, so it is never compared |
| re-renders while typing | per form field the screen lists (P2, [below](#typing--re-renders-per-keystroke)): React **commits** and **components** rendered per keystroke (the median over the keys), the **trailing** commits after the typing stops, and the components named — where each re-render starts, the app's own rendered most, every component rendered most. On a load of its own, apart from the timed ones |

Plus, per screen, read-only **probes** (opening a picker), counted the same way from their first step; a probe's
`setup` steps (order-create's ProductPicker opens only once a warehouse is picked) run first and are not counted.

**Flags:** `--screen <name>` (repeatable or comma-separated; default every screen) · `--runs N` warm loads after one
cold load (default 5) · `--baseline` writes `audits/frontend/<screen>.md` and `audits/frontend/baseline.json` (without
it a run writes only its folder) · `--dry-run` prints the seat, the screens, the template and build caches and whether
it can start, and touches nothing. `--files a,b` (comma-separated, repo-relative — as `san test affected --files`)
measures only the screens those files reach and prints the Level 2 verdict ([below](#--files--the-level-2-line));
it refuses `--screen` (it picks the screens itself) and `--baseline` (it compares, never writes).

**The screens** (`tools/san/audit_frontend_screens.go`, P1 = the scoping's first ten): `rack-detail` (wh owner, save
RackMove 1 unit A→B) · `restock-edit` (seller, save the first line's note — opened by its *+ Catatan produk* button first, `restock-line-0-note-open`, #565; types the first line's quantity and that note) ·
`restock-new` (seller, probes ProductPicker and the supplier picker) · `product-edit` (seller, save unchanged, probe
CategorySelect; types the name) · `liability-detail` (the WAREHOUSE owner on its ledger with the seller — "request
payment" is the creditor's button) · `profile` · `warehouse-edit` (root) · `shop-detail` (seller, ShopUserSetPrimary) ·
`order-create` (seller; P2: save the whole OrderCreate — the warehouse, a shop, a courier, the seed's newest product,
today, a price, the ref and a 1×1 PNG receipt — which opens the order it made; probe ProductPicker, the warehouse
picked first; types the buyer name, the address and the first line's quantity, a product picked first) ·
`team-detail` (root). A step reaches an element by its test id, or — where the app gives it none — by a CSS selector
over the app's own attributes (the date picker's `[data-today]` cell, the receipt's file input): the audit never edits
`frontend/src`; a form it cannot reach either way is reported, not patched.

**P4 — the daily screens** (`tools/san/audit_frontend_screens_daily.go`, backlog #126): the main lists and the other
screens a person works on every day, one role each — the one whose daily work it is (`layouts/nav.ts`'s menu per team
type and role). **56 screens in all** (`--dry-run` lists them; 55 until #431 added `return-accept`):

| role | screens |
| --- | --- |
| seller (the selling team's owner) | `home` · `products` · `product-detail` · `orders` · `order-detail` (save: a note, OrderNoteCreate) · `order-drafts` · `restock-selling` · `restock-selling-detail` · `suppliers` · `supplier-detail` · `shops` · `financial-accounts` · `financial-account-detail` · `expenses` · `settlement` · `settlement-report` · `settlement-imports` · `analytic` (opened on a report — orders created, by shop, 7 days: the bare `/analytic` asks nothing until a metric is picked) · `users` · `user-detail` · `transfers-selling` · `custom-shipments-selling` · `notifications` (the Notifikasi page, #353 — 30 items, all unread; audited since #362) · `apps` (Aplikasi — two rows, the built-in Agen AI (MCP) app and the seed's uploaded app (#392), AppList answering every row in one read; audited since #387) · `app-detail` (the MCP app's own page, `/apps/{id}` — the id the seed reads back by its key `mcp`; usable on `app-detail-page` shown with its connector grid, never its loading or not-found state; Agen saya empty; #387) · `app-detail-upload` (the uploaded app's page — the download page, `/apps/{id}` with AppCreate's own answer as the id; usable on `app-detail-page` shown holding Unduh (`app-detail-download`) and the history's rows (`apps-history-list`), never its loading or not-found state nor the connector's page; no save — Unduh asks its link on the click; #392) |
| the warehouse crew (staff) | `warehouse-orders` (the order queue) · `warehouse-order` (one order's pick page, `pages/warehouse-order-pick`; no save — the seeded order is placed, which the pick page lists left out; its next step is the list row's) · `warehouse-order-detail` (the same order's own page, `/warehouse-orders/{id}/detail`, `pages/warehouse-order-detail`, usable on its root `warehouse-order-page`; save: a note the warehouse writes as itself, OrderNoteCreate — #255) |
| the warehouse owner | `restock-warehouse` · `restock-warehouse-detail` · `restock-accept` · `racks` · `batches` · `batch-detail` · `warehouse-products` (`/products`, its warehouse branch) · `warehouse-product` · `opname-sessions` · `opname-session-detail` · `found-stock` · `returns` (the seed's one return since #431 — until then an empty list) · `return-accept` (Terima Retur, `pages/order-return-accept`, on the seed's 8-line returned parcel — since #554 on Terima's own body (`features/receiving/ReceiveBoxView`), usable on its lines' column `accept-lines`, since the page's root id is drawn by its refused and already-accepted states too; no save — the accept is the return's one-way step; typed: the first line's broken count (`accept-broken-{return_product}` — the body keys a line by its product), its note and the courier's note, each in the dialog its Tambah opens — #431, #554) · `statement` · `liability-list` |
| root | `teams` · `inventory` (`?warehouse=` the audit's) |

A save is a cheap, repeatable write of the screen's daily work; a list whose writes are creates in a dialog measures
none. Usable waits on the page's root test id, or — a page with none of its own (`home`, `orders`, `order-drafts`,
`expenses`, `settlement-imports`, `warehouse-orders`, `warehouse-order`, `users`, `transfers-selling`,
`custom-shipments-selling`, `statement`, `teams`) — on the best stable element it already draws: its table, its team
line, or the shell's `main` (the lazy page's spinner, a list's skeleton and any request in flight hold it unusable).

**Routes not audited, each for a reason:** `/login` (the audit signs in by token) · `/connect-agent` (an OAuth
hand-off) · `warehouse-orders/print`, `inventories/restock/labels` (print pages — a PDF built in the browser) ·
`products/archived` (the products page with its archive flag) · `products/new` (product-edit's create mode) ·
`inventories/stock` (a forwarder to `/products` or `/inventory`) · every loader redirect · the setup screens
(`categories`, `shipping`, `settings`, the bundles) · the cross-team discover pages and the reports read now and then
(supplier report, account report, shop entries) · the screens needing a state the seed does not make (a transfer
between two warehouses, a parcel, an import file, a count in progress, a restock resolution). A return is seeded since
#431 (Terima Retur's typing).

**The table is checked against the app** (`TestAuditScreenTableMatchesTheApp`, over the real checkout): every page
directory exists under `frontend/src/pages/`, every address is a route `router.tsx` renders THAT page on (read by
`san test affected`'s own route reader — `RestockRoute`'s two pages included), every role is one the seed signs in,
every name is its own, and every test id a usable rule waits on is one `frontend/src` draws (a literal, or a literal of
a `data-testid={…}` expression). Since #556 every test id a step or typing field finds is checked too — the save's
and each probe's setup and steps, each typing field and its setup, a selector's `[data-testid="…"]` — so a field's id
renamed in the app fails the test instead of timing out in a run: it must be an id the app DRAWS. Only the files
`main.tsx` loads count (its imports, the router's lazy pages, re-exports — so `legacy/`, the extension, stories and
story kits draw nothing here). A `data-testid` or an object's test-id key is drawn as written (a template's
interpolation stands for a value, written in the table as a `{placeholder}` or a number, never a word:
`accept-broken-${pid}` matches `accept-broken-{return_product}`). An id HANDED to a component — a prop
(`testId="accept-courier"`), a component's own default (`idPrefix = "order-line"`), a ``const id = `restock-line-${index}` ``,
a page's helper (`picker("restock-pick-products")`) — is drawn only as THAT component draws it: as it is, or with the
suffixes it builds on that very prop (`${testId}-note`), through every component it hands it on to (the component is
found through the file's imports, as `san test affected` resolves them). Another component's `-note` never makes
`accept-courier-note`; a component the check cannot find (a library's) draws nothing it can read.
`TestAuditFilesReachEveryScreenThroughItsPage` proves `--files` reaches each screen
through its own page.

### Its own seat

It shares nothing with the tester (worker w1, `warehouse_test_tpl`, `.full_run.lock`), the dev bot's Go DB tests
(`warehouse_test`, :8081/:5175) or the owner's dev stack (`postgres`, :8080/:5174):

| | |
| --- | --- |
| database | `warehouse_test_audit`, cloned per run from `warehouse_test_audit_tpl` (`db reset-test --template`), dropped at the end |
| template | **kept** between runs; rebuilt only when its fingerprint moves — every service's `db_migrations/**`, the seed's Go files `tools/san/audit_frontend_seed*.go` (P1's ground and P4's daily one — never a `_test.go`), `frontend/scripts/speed-audit/fixtures/**` (CRLF read as LF). State: ON the template database itself (`COMMENT ON DATABASE warehouse_test_audit_tpl`: the fingerprint, the seed's ids, when and from which checkout it was built), written as its build's last step — the template is one database for the machine, so any checkout's audit may rebuild it, and a checkout keeps it only when the database says it holds THAT checkout's fingerprint (else *REBUILT — it holds fingerprint X (… by <other checkout>) — this checkout's is Y*). A build cut short leaves no state, so the next run rebuilds. `e2e_report/frontend_audit/template.json` is only a log of this checkout's last build (#369) |
| ports | the first free pair from **:8251/:5251** (20 pairs; a port another program holds is skipped, never killed) |
| events | the emulator project `warehouse-audit`, push subscriptions to the audit's own API (`pubsub ensure`, every run) |
| API | `e2e_report/frontend_audit/bin/app_development_audit.exe` (`go build`), with the e2e's environment pointed at the audit's database, origin and project |
| UI | `vite build --config frontend/scripts/speed-audit/vite.audit.config.mjs` into `e2e_report/frontend_audit/build/<hash>` — cached by `frontend/src` (stories and unit tests left out), `index.html`, both vite configs, `package-lock.json` and the API URL; the newest three kept — served by `vite preview`. The audit's config is the app's `vite.config.ts` with **one** change, `esbuild.keepNames` — so the typing pass can name components ([the keepNames proof](#typing--re-renders-per-keystroke)) |
| lock | `e2e_report/.frontend_audit.lock` — a second audit in **any** checkout of the repo refuses (the template is one database for the machine). A dead lock's servers are stopped on the ports it recorded, only if they are ours (`app_development`, or this checkout's `frontend/`) |

**A dependency that holds only sometimes flips a chain between runs**: a call fired by a timer OR an answer, whichever comes later, waits on the answer in one run and not in the next. order-create's `WarehouseReceivingStatus` read depth 2 (after the warehouse `TeamList`) in four 2026-11-21 runs and 1 in a fifth — P1's baseline. `--files` never calls such a flip a regression: see *the unstable-chain rule* below.

#### A slow held load is not a dependency

Nothing waits on an answer that has not come. When a held load moves a request by half the hold although that request
started **before** the held answer arrived, the whole load was slow — a busy machine (run `20261208-201214` measured
order create beside a full run's local Go and Storybook steps: every request moved whenever one was held, 25 links read
a request "waiting" on an answer that came after it started, the two passes read 4·3, and #321 was filed for a chain
that is 2). Backlog #323 reads it out at two places:

- **The driver** (`frontend/scripts/speed-audit/deps.mjs` `heldMoves`, used by `run.mjs`) re-runs such a held load, up
  to `auditDepRetries` (2) times — a screen re-runs at most as many held loads as it has requests — and prints
  `<screen>: slow load — re-run (holding <Method>: <the requests> moved, but started before its answer)`. A load still
  slow after that keeps only its possible links (`slow load — dropped N impossible link(s) on <Method> (…)`; a shell
  read that moved early counts as evidence, never as a link). The
  reference load records both (`dep_reruns`, `dep_dropped`). *Before the answer* is read by the ORDER the driver saw
  the requests start and finish in, never by the held request's timing: Playwright restarts a request's timing when its
  route lets it go, so a held request's `end` counts the hold twice (order create's held `TeamList` "answered" at
  2534 ms although it finished at 1488, and the `WarehouseReceivingStatus` it fired at 1503 would have read as early).
- **Go** (`chainFromDeps`, `waitedPossible`) never follows a link whose request started before that answer in the
  reference load (`auditDepSlackMS` = 2 ms either side — a start is the browser's wall time, an end its monotonic one),
  so a results.json measured before #323 reads the same way.

A screen whose pass set something aside says so after its chain — in the summary line and its md's *waiting chain*
row: `· slow loads: 9 held load(s) re-run, 31 impossible link(s) dropped`. The chain stands; read the screen's other
runs before acting on a change. Measured 2026-12-08: order create on a quiet machine reads chain 2 (`TeamList →
WarehouseReceivingStatus`) with nothing set aside, as before (`e2e_report/frontend_audit/20261208-220846`); with 15 of
the 16 cores kept busy it re-ran 9 held loads, dropped 31 impossible links and still read 2 in both passes
(`20261208-221340`). Over every
`results.json` on disk (2026-11-21 → 2026-12-08, 1,459 screen readings) the Go rule lowered 82 readings of a busy
machine (`restock-accept` 8 → 2, `order-detail` 7 → 2, `201214`'s order create 4·3 → 2·2) and changed no other.

**Beside a full run** (a live `.full_run.lock` in any checkout) it does not refuse — nothing is shared — but runs
**counts only**: one warm load per screen, its times recorded as *noisy* and never judged.

**The audit builds the app's own `vite.config.ts`**, its `manualChunks` vendor split included — the bundle a person
downloads. (Until #128 its split made the `react` and `chakra` chunks import each other and the production page drew
blank, *"Cannot read properties of undefined (reading 'createContext')"*; P1's first baseline was taken on Rollup's
own chunking — request counts do not depend on the split, load times a little.)

**The seed** (`tools/san/audit_frontend_seed.go`) goes **through the audit's own API** with the generated Connect
clients, as root — every row validated and written by its real handler, the events delivered by the real push: a
warehouse (info, fee) and a selling team, five users (warehouse owner and staff, seller, two CS), 15 suppliers, two
accounts, 60 products, 10 racks — rack A holding 45 product lines, with moves and samples —, 30 restocks
accepted (each with a courier charge at the door → 30 liability entries, waited for) and 10 open (each with a courier
and a resi; the first with 8 lines), two shops (the first with three users), and the selling team's return warehouse
(TeamReturnConfigurationSet — an order is refused without one). 184 API calls (186 until #248 dropped the two
operational marks). **P4's daily ground**
(`tools/san/audit_frontend_seed_daily.go`, #126), on top: 25 orders on shop 1 from the warehouse's ready stock
(products 46–58, one unit each — never rack A's, product 54 or product 60, which the P1 screens and the count stand
on), one **returned parcel** (#431: an order of 8 lines, six units each of products 46–53, walked to the courier by the
warehouse — OrderStatusChange processed → packed → shipping — and claimed back by the seller — return; this warehouse
is the selling team's return warehouse, so it waits here, never accepted: the `returns` list's row and `return-accept`'s
parcel), 25 order drafts (OrderDraftPush — pushed as the **seller**, not root: a draft is its author's own and the drafts
screen opens as the seller, #314 — each with a courier and a resi), a capital deposit and 24 running costs on the first account, 3 found reports on
rack C, one open count of rack J (last: an open count locks its rack's stock), the newest batch's id read back, and
the built-in Agen AI (MCP) app's id read back — AppList as the selling team, found by its key `mcp` (app_service's
migration 00003 makes the app — the `apps` and `app-detail` screens, #387), and one uploaded app published as root on
Aplikasi (#392): AppCreate (shown to the warehouse and selling teams, a Cara pakai guide, no icon), then two versions
(1.0.0, 1.1.0), each file a ~48 KiB `.zip` uploaded as the root team's APP_FILE (RequestUpload → PUT to the audit API's
local storage → ConfirmUpload) and named by AppVersionCreate — its id is AppCreate's own answer (the
`app-detail-upload` screen).
Its events settle before the template's API stops — the ledger's 56 entries (30 courier charges + 26 order fees, the
returned parcel's included), a
settlement account per order, the first account's log, the selling team's 30 notifications (one per accepted restock —
the Notifikasi screen's items, #362) — and the order metrics' fold, which no list reads back, gets
3 s after them. **277 API calls (272 before #431's returned parcel — one OrderCreate and four status moves —, 265 before #392's uploaded app, 264 before #387's AppList read-back, 266 before #248); the template rebuild 22 s (the seed 11 s)**. The only SQL is what
`db reset-test`, `migrate up-all`, `region load-seed --replace` (its own five-row chain in place of the country region_service's
`00003` seeds), `seed root` (its own password) and
`seed categories` already do — run in process, the same commands.

```mermaid
sequenceDiagram
    participant S as san audit frontend
    participant PG as Postgres
    participant API as audit API :8251
    participant UI as vite preview :5251
    participant N as run.mjs (Chromium)
    S->>S: lock (refuse a live audit in any checkout) · pick ports · full run beside? → counts only
    S->>S: go build the API binary
    alt the template's fingerprint moved
        S->>PG: reset _tpl · migrate up-all · regions · seed root · categories
        S->>API: start on _tpl
        S->>API: the seed (Connect clients, as root) · wait for its events (the ledger's entries, the settlement accounts, the account log, the notifications)
        S->>API: stop (a template cannot be cloned while connected)
    end
    S->>PG: clone warehouse_test_audit from _tpl
    S->>S: vite build (or the cached build for this tree)
    S->>API: start on the clone · pubsub ensure warehouse-audit
    S->>UI: vite preview of the build
    S->>API: Login per role → tokens into plan.json
    S->>N: node run.mjs --plan plan.json --out results.json
    loop each screen
        N->>UI: cold load, then the warm loads (token + team in storage)
        N->>UI: the dependency pass (one held-back answer per load)
        N->>UI: the typing pass (a fresh context with the render hook, a load per field and pass)
        N->>UI: the save, then the probes
    end
    N-->>S: results.json
    S->>S: the figures (audit_frontend_measure.go) → summary.md · --baseline: audits/frontend/
    S->>API: stop both servers · drop the clone
```

### Output

`e2e_report/frontend_audit/<stamp>/` (gitignored): `plan.json`, `results.json` (the raw loads), `measures.json`,
`costs.json`, `summary.md` (one line a screen, the costs, and — listed, not judged — what moved against the committed
baseline), the servers' logs, and a screenshot of a screen that never became usable. With `--baseline`:
`audits/frontend/<screen>.md` (Verdict · Measured · the measures · Requests · Typing · Findings · History) and
`audits/frontend/baseline.json` — the screens measured are replaced, the others kept, each screen's History gaining a
row. What moved past a threshold is listed by ONE pure function, `frontendChanges`, each change tagged **COUNT**
(requests, duplicates, chain depth, requests after the save, the typing counts) or **TIMING** (usable) — what a slice
does about it is
[a-slice-fixes-the-speed-regression-it-caused](../development_lifecycle_decision.md#a-slice-fixes-the-speed-regression-it-caused),
judged by `--files` (`verdict.txt` and `verdict.json` in the run folder).

**Measured cost** (2026-11-21, beside a live full run): the API binary 1.2 s (Go cache warm) · the template 18 s
(seed 185 calls, 4 s) — else kept, 0 s · the clone 3–4 s · the production build 17–19 s — else cached · the servers
1.2 s · per screen, counts only, 7–36 s (the dependency pass is most of it) · all ten screens about 3 min.
Since #124 the dependency pass runs twice: rack-detail 23 s → 44 s a screen on a quiet machine (1 cold + 5 warm
loads, its 7 screen requests held back twice); all ten, counts only beside an isolated run, 4 min.
Since #125 the typing pass adds a load and ten keys per field and pass (two passes) — a screen, counts only beside an
isolated run: order-create (three fields) 79 s, restock-edit (two) 58 s, product-edit (one) 23 s; all ten 5 min 17 s.
The driver's limit grows with it (`auditDriverLimit`: per screen 1 min + 25 s a load + 30 s a typed field and pass,
and since #323 30 s a screen for re-running slow held loads).
Since #126 (P4, 50 screens): P4's 40 daily screens, counts only beside an isolated run, **17 min** (16 min 56 s and
17 min 9 s in two runs; 3–70 s a screen — `warehouse-product`'s 17 screen requests, each held back twice, the
longest); the ten 6 min; all 50 about 23 min counts only. A run with 5 warm loads on a quiet machine adds four loads a screen (≈ 1 s each).

### Typing — re-renders per keystroke

The scoping's P2 (backlog #125): what React draws while a person types into the forms — order-create, the restock
form, product-edit, and since #421 Terima (`restock-accept`: a line's count and its missing units' note, on the
seed's 8-line open restock) and since #431 Terima Retur (`return-accept`: a line's broken count, its note — once the
line holds 1 broken — and the courier's note, on the seed's 8-line returned parcel) (`Typing` in `tools/san/audit_frontend_screens.go` and `audit_frontend_screens_daily.go`).
Each field is typed **twice**
(`auditTypingPasses`), each time on a **fresh load** in a browser context of its own: the render hook below walks the
whole tree on every commit, so it never runs where loads are timed. A field's `setup` steps run first (the quantity
needs a product picked); then it is clicked, emptied, and its ten keys (`auditTextKeys` — `audit text`; a quantity's
`auditQtyKeys`) are pressed one by one, two animation frames after each, then **500 ms of quiet**
(`auditTypingWaitMS`).

**The hook.** `run.mjs` installs a stub `__REACT_DEVTOOLS_GLOBAL_HOOK__` before the app's code: react-dom's production
build attaches to any hook that says `supportsFiber`, and calls `onCommitFiberRoot` on every commit. The stub walks the
committed tree and counts a component (function, class, `forwardRef`, `memo`) whose **PerformedWork** flag is set — it
rendered this commit; a subtree whose child list is its previous one's is skipped (React reused it: DevTools' own
rule). It also notes where each re-render **starts** — a component that rendered while its nearest component above did
not: its own state, or a context it reads, changed. The page records only raw times (each keydown, each key's frames,
the end of the quiet) and the commits; the windows and the figures are Go's (`tools/san/audit_frontend_typing.go`).

| figure | what |
| --- | --- |
| commits/key | the commits from a key's keydown up to the next one (the last key: up to its two frames) — the median over the keys |
| components/key | the components those commits rendered — the median |
| trailing | the commits after the last key's frames, up to the end of the quiet: a debounced read and its answer (a quote, a picker search) — or a re-render nothing asked for |
| re-renders start at | the starts summed over the keys and the quiet, the widest first: `OrderCreatePage ×10 (3826 a time)` — ten re-renders started at the page, each drawing 3826 components |
| the app's, most / every, most | the components rendered most: those `frontend/src` declares in a `.tsx` (stories and tests left out — `appComponentNames`), then every one, Chakra's and emotion's internals included |

**Thresholds**: commits/key **+1** and components/key **+25 %** (the scoping's §6), trailing **+1** *(build default)*
— COUNTs, so a slice that crosses one fixes it (`FIX`). The **every-pass rule** as for the chains: *worse* only when every pass now
is worse than every baseline pass by the threshold, *better* the mirror, a move the passes straddle `unstable`; a
field the baseline lacks reads `no base`.

**Names need `esbuild.keepNames`** — a minified production build calls every component `t` or `n`. The audit's build
config (`frontend/scripts/speed-audit/vite.audit.config.mjs`) is the app's `vite.config.ts` with that one change: the
build then wraps each declaration in a (minified) `__name(fn, "OrderCreatePage")` call — 4.51 → 4.73 MB of
JavaScript, uncompressed (+4.9 %), and no request. **Counts** do not move with it; **times** may a little, so a
usable-time move across the first baseline taken after #125 is the build's, not a slice's.
**The keepNames proof** (2026-11-21, counts only, the same tree): `--files frontend/scripts/speed-audit/vite.audit.config.mjs`
measured all ten screens against the baseline taken without it — 0 `FIX`, every screen's request lists the
baseline's but warehouse-edit's 3 → 2 (an uncommitted #122 edit to that page, newer than the baseline); warehouse-edit
measured on a build without keepNames (`115e005f…`) and with it (`f0367406…`) read the same: screen 2, shell 2, after
the save 3. The config is therefore a build file: a change to it reaches every audited screen.

**What it found** (2026-11-21, P2's first readings): every key re-renders the whole form — order-create 3826–4213
components a key, each re-render starting at `OrderCreatePage` (30 `useState`s, #123); restock-edit 3268, starting at
`RestockFormPage`; product-edit 934, at `ProductEditPage`. The quantity's 2 trailing commits (330–530 ms after the last
key, each the whole page again) are most likely the two quotes keyed by the lines answering (`useStockTakeQuote`,
`useWarehouseFeeQuote`) — the typing pass does not record requests.

### `--files` — the Level 2 line

```sh
go run ./tools/san audit frontend --files frontend/src/pages/rack-detail/index.tsx
go run ./tools/san audit frontend --files <the slice's files> --dry-run      # which screens, and why — measures nothing
```

The dev bot's Level 2 check for a slice that changes what a screen reads (backlog #124,
[a-slice-fixes-the-speed-regression-it-caused](../development_lifecycle_decision.md#a-slice-fixes-the-speed-regression-it-caused)).
It measures **only the audited screens the files reach**, compares them with `audits/frontend/baseline.json` and
prints the owner's verdict. It **never writes the baseline** — the slice ends with `--screen <s> --baseline` once its
counts are right — and **exits 0 whenever the measurement completed**, whatever the verdict *(build default)*: the
tool asserts nothing, the dev bot acts on the lines.

**Which screens a file reaches** is `san test affected`'s page mapping, called (`tools/san/audit_frontend_files.go`):

| the file | reaches |
| --- | --- |
| a frontend file | up the imports **by name** (`reachedFiles`) to its pages (`pagesOf`) → the screens whose page directory it is — every audited screen holding a shared component (`CategorySelect.tsx` → `product-edit`; the other pages holding it are not audited) |
| the app shell — `router.tsx`, `main.tsx`, `theme.ts`, `transport.ts`, `layouts/`, `api/` — or a file the layouts take (the sidebar's badge hooks) or the router mounts outside any page (`AuthGate`, `TeamContext`) | **every** audited screen. The router reached only *through* a page it imports is that page |
| the build — `index.html`, `vite.config.ts`, `package.json`, `package-lock.json`, the audit's own `frontend/scripts/speed-audit/vite.audit.config.mjs` (`keepNames`, #125) | every audited screen |
| a backend service file | the RPCs whose handlers reach it (`indexGoService` → `reachedRPCs`; nothing traced, or a migration: every RPC of the service) → the screens whose **measured requests** call one — the baseline's lists (the screen's, the shell's, after the save, the probes') and the screen's save. A `.proto` → its RPCs; a `backend/pkgs/` package → every RPC of the services importing it; `backend/cmd/app_development/` → every RPC of the services the file imports (`service_api.go`: all) |
| tests and stories, `tools/`, `docs/`, `frontend/e2e/`, another binary's `backend/cmd/`, the audit's driver `frontend/scripts/speed-audit/run.mjs` | nothing |

Since P4 a shell or build file reaches **all 50** screens — about 23 min counts only, the run's longest case.

It prints one line for the list (`audit --files: 2 file(s) reach 1 audited screen(s): product-edit`, or `… reach no
audited screen — nothing measured`, and then it stops) and one line per file with how it got there; `--dry-run` stops
after them and the seat.

**The verdict** — one summary line first, then one line per change:

```
audit: 3 screen(s) · 1 count(s) worse (fix) · 0 timing · 1 unstable · 1 unchanged
  FIX       rack-detail · requests 7 → 9 · RPCs RackHistory ×3 — a count this slice made worse: fix it in this slice, before its snapshot
  unstable  order-create · chain 1 → 2 · RPCs TeamList → WarehouseReceivingStatus — through a link this screen declares unstable — …
  FIX       order-create · typing quantity · commits/key 1 → 3 · re-renders start at OrderCreatePage ×30 (4079 a time); most … — a count this slice made worse: …
```

| line | when | the dev bot |
| --- | --- | --- |
| `FIX` | a COUNT the slice made worse: screen requests per load +1, a new duplicate, a deeper waiting chain, after the save a listed read missing or 2+ more requests, typing into a field +1 commit or +25 % components a keystroke or +1 trailing commit — the screen, the measure, before → after and the RPCs (typing: where its re-renders start) | fixes it in the slice, before its snapshot; the hand-off note names it |
| `timing` | time until usable +25 % and +150 ms on a quiet machine, counts unchanged | reports it, never fixes it — timings move with the CPU |
| `noisy` | slower, but beside a full run or with a spread over 30 % of the median | nothing — not a change |
| `already` | a problem the baseline already has, still there and no worse: a duplicate, a chain 3+ deep, a save that reads *stale?* or *storm*, counts that differ between warm loads | reports it, never fixes it unasked ([audits/README.md](../../audits/README.md)) |
| `better` | a count that went down: requests, duplicates, chain depth, listed reads missing after the save, 2+ fewer requests after it, a typing count down past its threshold | names it in the hand-off note |
| `unstable` | a count that does not hold in every run of the measurement (below) | nothing — not judged, not to fix |
| `no base` / `not measured` | the screen (or a typed field) has no baseline entry yet / no warm load (or no typing pass) was measured | takes a baseline / reads `results.json` |

The summary's first four are changes (lines); *unchanged* is the screens with no line but `already` or `noisy`.

**The unstable-chain rule — a count is judged only when it holds in every run of the measurement.**

- A **waiting chain** is judged on every dependency pass: *worse* only when every pass now reads deeper than every
  pass of the baseline, *better* only when every pass reads shallower; a move some passes read and others do not is
  `unstable`. A baseline taken with one pass (P1's) is one reading.
- A move of **one level** whose deeper side's every chain runs through a link the screen **declares** unstable
  (`UnstableLinks` in `tools/san/audit_frontend_screens.go`) is `unstable` however the passes agree — two passes
  agree by chance one run in two on a link that holds half the time. Declared: order-create's `TeamList →
  WarehouseReceivingStatus`. Declare one only after reading the flip in two runs' `results.json` `after` lists.
- **Requests per load** are judged on every warm load: a method that grew but whose count differs between the warm
  loads (the measure's *counts differ*) is `unstable`.
- **Typing** counts are judged on every typing pass, as the chains ([above](#typing--re-renders-per-keystroke)).

```mermaid
sequenceDiagram
    participant S as san audit frontend --files
    participant IX as the affected index (test_affected.go)
    participant B as audits/frontend/baseline.json
    participant R as the run (seat, servers, run.mjs)
    S->>IX: each file → its pages, the shell, or its RPCs
    S->>B: the RPCs each screen was measured calling
    S->>S: the audited screens reached, one line per file
    alt no audited screen
        S-->>S: one line, nothing measured, exit 0
    else some
        S->>R: measure only those screens (two dependency passes each)
        R-->>S: measures.json
        S->>B: compare (read only — never written)
        S-->>S: the summary line, a line per change, verdict.txt, exit 0
    end
```

### Errors you should expect

| error | meaning |
| --- | --- |
| `--files picks the screens itself: give --files or --screen, not both` | `--files` with `--screen` |
| `--files compares with audits/frontend/baseline.json and never writes it …` | `--files` with `--baseline` — re-take a screen with `--screen <s> --baseline` |
| `a frontend audit is live in <checkout> (pid …)` | another audit holds the lock — wait for it |
| `STOP: :8251 is held by pid … — another program holds an e2e port` | a foreign listener appeared on the picked port between the pick and the start |
| `no free port pair for 1 workers in 8251–8270 / 5251–5270` | every pair is held |
| `STOP: Docker is not running` / `warehouse_revamp_postgres is not healthy` | start Docker Desktop |
| `the template step "…": …` | a migration or a seed command failed — `setup.log` in the run folder |
| `CreateUser …` / `RestockRequestAccept …` (any seed RPC) | the API refused the seed — a handler's rule changed; fix the seed |
| `the courier-charge events did not settle: n of 55` | the emulator is not pushing to the audit API (30 courier charges + 25 order fees) |
| `the settlement accounts the orders open did not settle: …` / `the first account's log … did not settle: …` / `the selling team's notifications (one per accepted restock) did not settle: …` | P4's daily ground: the emulator is not pushing the order-placed, expense-created or restock-accepted events to the audit API |
| `OrderCreate …` / `OrderDraftPush …` / `ExpenseCreate …` / `OpnameSessionCreate …` | the API refused P4's daily seed — a handler's rule changed; fix `audit_frontend_seed_daily.go` |
| `the production build failed` | `vite-build.log` in the run folder |
| a screen *never usable* | its ready element or a loading marker stayed past 15 s — `results.json`'s `page_errors` and `<screen>-never-usable.png` |
| *The save was refused* — `the write was refused (400): …` | the API answered the scripted save with an error (its first 400 bytes follow): the script or the seed gives the write something it rejects — order-create's first run, before the seed set the team's return warehouse |
| *Typing into the … was not measured* — `React never attached to the audit's hook` | the page loaded no react-dom that reads `__REACT_DEVTOOLS_GLOBAL_HOOK__` (a React that drops the hook) — `run.mjs`, `installRenderHook` |
| … `not measured: pass 1: locator.click: Timeout …` | a typed field's test id (or its setup's) is gone from the page — the screen's `Typing` in `audit_frontend_screens.go` |

---

## `supplier move`

**Retired** with inventory_service's `00046_drop_legacy_suppliers` ([existing-suppliers-move-with-their-ids](../business/supplier/context_decision.md#existing-suppliers-move-with-their-ids)).
It copied every supplier and store out of inventory_service's `legacy_suppliers` / `legacy_supplier_channels` into
supplier_service, **keeping each id** (restocks and batches hold those ids), folding an offline store into its supplier.
It had run on every database, so `00046` drops the two legacy tables, and the command and its [`dev setup`](#dev-setup)
step went with them — nothing is left for it to read.

**The migration's guard.** `00046` refuses — nothing dropped, the version not recorded — on a database holding a
legacy row that is not in supplier_service as the move wrote it: a supplier under its id with the same team and
`created_at`, an **online** store under its id with the same supplier and `created_at` (an offline store was folded,
never a row). It looks only when a legacy row exists, so a fresh database — whose `up-all` runs inventory_service
before supplier_service even has its tables — passes.

| Error (from `migrate up` / `up-all` / `dev setup`) | What to do |
| --- | --- |
| `the legacy suppliers were never moved (legacy suppliers 7, legacy stores 4 are not in supplier_service) — run san supplier move first (retired with inventory_service 00046: run it from a checkout before this migration), then migrate again` | Check out a commit before `00046` (e.g. `28faecde`), run `go run ./tools/san supplier move` against that database, come back and migrate. A clash it reports (an unrelated row under a moving id) is re-numbered or removed by hand — decide which with the owner |
| `the legacy suppliers were never moved: supplier_service has no suppliers table yet — migrate supplier_service, then run san supplier move first …` | A database stopped between the two services: `migrate up --service supplier_service` first, then the move as above |

---

## `supplier backfill-figures`

Folds every restock accepted before *Restock Accepted* existed into the supplier figures, through supplier_service's
own fold ([past-accepts-are-backfilled-once](../business/supplier/context_decision.md#past-accepts-are-backfilled-once)).
**Once**: a second run folds nothing and says so. [`dev setup`](#dev-setup) runs it right after migrating.

```sh
go run ./tools/san supplier backfill-figures                     # prompts: Local or Production
go run ./tools/san supplier backfill-figures --dsn "$DATABASE_URL"
```

| Flag | |
| --- | --- |
| `--dsn` | The [global flag](#global-options). Skips the Local/Production prompt |

It calls the fold, never a hand-written INSERT ([HARD RULE 3b](../../CLAUDE.md)), with the event the accept itself builds
(`inventory_v1.RestockAcceptedEvent`) — so a backfilled restock is folded exactly as a live one would have been.

### What it does

```mermaid
sequenceDiagram
  participant SAN as san supplier backfill-figures
  participant INV as restocks, their lines and problem rows
  participant SUP as supplier_service fold
  SAN->>SUP: figures_backfilled set? then stop — already backfilled
  SAN->>SUP: read figures_live_since — the earliest accept the webhook folded
  loop 500 accepted restocks naming a supplier at a time, oldest first
    SAN->>INV: the restocks, their lines, their problem rows
    SAN->>SUP: fold each — skipped when accepted at or after figures_live_since, or already claimed
  end
  SAN->>SUP: set figures_backfilled
```

| guard | stops |
| --- | --- |
| `figures_live_since` | folding a restock the broker carried — the live fold's dedup rows are pruned after 45 days, this key is not |
| the dedup claim, `restock-accepted:<id>` | folding one restock twice, live and backfilled, in the days they overlap |
| `figures_backfilled` | a second run. Written LAST, so a run that failed half way is simply run again |

⚠ **A replay cannot rebuild the backfilled past** — those accepts were never on the broker. `AnalyticReplayCompute`
therefore refuses any start on or before the live fold's first day.

### Output

```
[Database Local] supplier figures: 312 accepted restocks folded, 0 skipped (already folded, or the live fold's)
[Database Local] supplier figures: already backfilled — nothing folded
```

### Errors you should expect

| Error | Cause |
| --- | --- |
| `supplier: event processing is locked (process_event_lock)` | A replay is running — the fold refuses while it holds the lock. Run the backfill after it finishes |
| `relation "supplier_product_daily_reports" does not exist` | The database is behind. Run [`migrate up-all`](#migrate) first |

---

## `supplier backfill-links`

Rebuilds a supplier's products — `supplier_channel_products`, one link per product per store it was bought from, or
under the supplier with no store ([restock-accepted-links-the-product-to-its-channel](../business/supplier/context_decision.md#restock-accepted-links-the-product-to-its-channel),
[a-line-with-no-store-links-under-the-supplier](../business/supplier/context_decision.md#a-line-with-no-store-links-under-the-supplier))
— from every accepted restock, and re-folds the restock figures the fold's switch to each LINE's supplier changes
([the-supplier-comes-from-the-restock-until-lines-name-a-store](../business/supplier/context_decision.md#the-supplier-comes-from-the-restock-until-lines-name-a-store)).
**Repeatable**: every write is the fold's own, so a second run writes nothing. [`dev setup`](#dev-setup) runs it after the
figures backfill.

```sh
go run ./tools/san supplier backfill-links --dry-run --dsn "$DATABASE_URL"   # print it all, write nothing
go run ./tools/san supplier backfill-links                                   # prompts: Local or Production
```

| Flag | |
| --- | --- |
| `--dry-run` | Compute and print everything — the links each batch would write and every re-fold — inside transactions that are rolled back |
| `--dsn` | The [global flag](#global-options). Skips the Local/Production prompt |

It calls supplier_service, never a hand-written INSERT ([HARD RULE 3b](../../CLAUDE.md)): the links through the fold's
link write (`LinkBackfill` → `upsertLinks`), the figures through the day re-fold (`DayRefold`, the method of
[`report refold --report supplier-restock-daily`](#a-suppliers-figures--supplier-restock-daily--supplier-sale-daily)), each
accept as the event it builds (`inventory_v1.RestockAcceptedEvent`).

### What it does

```mermaid
sequenceDiagram
  participant SAN as san supplier backfill-links
  participant INV as inventory - accepted restocks, their lines, corrections
  participant SUP as supplier_service
  loop 500 accepted restocks naming a supplier on a line at a time, oldest first
    SAN->>INV: the restocks and their lines
    SAN->>SUP: each line naming a supplier - its link, merged - earliest and latest accept
  end
  SAN->>SUP: write the links, 500 per transaction, in key order - first LEAST, last GREATEST
  SAN->>INV: the days each MIXED restock's received count was corrected
  loop each supplier day a mixed restock touched - its accept day and correction days
    SAN->>SUP: DayRefold supplier-restock-daily - claims the accept nobody folded, counts that supplier's lines
  end
```

| | |
| --- | --- |
| which lines link | every accepted line naming a supplier — broken and short ones included — under its store, or the supplier with no store; a line naming none links nothing |
| a link's dates | `first_restocked_at` the earliest accept naming it, `last_restocked_at` + `last_restock_id` the latest — never lowered, so a run beside the live fold writes what the fold would |
| a mixed restock | lines naming a supplier while the restock as a whole named none (lines disagree, or one names none): the fold before the switch credited NOBODY. Each of its suppliers' days is re-folded — the accept is claimed there, so its late redelivery folds nothing |
| never | claims an event or writes a figure itself — the links only; the figures go through the re-fold |

### Output

```
[Database Local] supplier backfill-links · DRY RUN — nothing written
  accepted restocks 7 · lines naming a supplier 12 · links 5
  links: 5 new · 0 dates moved · 0 already right
  restocks mixing suppliers: none — the line-supplier switch changes no figure
```

With a mixed restock, one line per supplier day re-folded:

```
  restocks mixing suppliers: 1 — their suppliers' restock figures, 2 supplier day(s) re-folded:
    supplier 31 · 2026-11-11: events counted 1 · lost and now claimed 1 · in flight 0 · rows changed 1
    supplier 32 · 2026-11-11: events counted 1 · lost and now claimed 0 · in flight 0 · rows changed 1
```

`in flight` is an accept under an hour old, left to the live fold.

### Errors you should expect

| Error | Cause |
| --- | --- |
| `re-fold supplier N on D: a replay holds the fold's lock` | A replay is running. The links are written; run it again after the replay — the second run re-folds only |
| `relation "supplier_channel_products" does not exist` | The database is behind. Run [`migrate up-all`](#migrate) first |

---

## `supplier backfill-warehouses`

Since supplier_service `00006` both supplier daily reports — restock figures and Penjualan — are keyed by the WAREHOUSE
([the-supplier-reports-carry-the-warehouse](../technical/frontend/suppliers_decision.md#the-supplier-reports-carry-the-warehouse)):
a restock line's receiving warehouse, an order line's taking warehouse. The migration adds the column at **0** and
never truncates — the claims a refold reads are pruned after 45 days and the sale parts need inventory's take — so every
row folded before it sits under warehouse 0: still counted with no chip, under no warehouse's chip. This command files
that history under its warehouses. **Repeatable**: a second run finds no row under 0 and writes nothing.
[`dev setup`](#dev-setup) runs it after `supplier backfill-links`.

```sh
go run ./tools/san supplier backfill-warehouses --dry-run --dsn "$DATABASE_URL"   # print it all, write nothing
go run ./tools/san supplier backfill-warehouses                                   # prompts: Local or Production
```

| Flag | |
| --- | --- |
| `--dry-run` | Run it all in ONE transaction and roll it back — the AFTER it prints is what a real run writes. The transaction holds both reports' fold lock until it ends, so live folds wait for it |
| `--dsn` | The [global flag](#global-options). Skips the Local/Production prompt |

It calls supplier_service, never a hand-written INSERT ([HARD RULE 3b](../../CLAUDE.md)): the parts through
`SalePartWarehouses`, the rows through the day re-fold (`DayRefold`, the method of
[`report refold`](#a-suppliers-figures--supplier-restock-daily--supplier-sale-daily)), the totals through `ReportTotals`.

### What it does

```mermaid
sequenceDiagram
  participant SAN as san supplier backfill-warehouses
  participant SUP as supplier_service
  participant INV as inventory and selling - the takes, the placements, the accepts
  SAN->>SUP: ReportTotals - every supplier, every day and warehouse - BEFORE
  SAN->>SUP: SalePartWarehouses - each order with a part under 0
  SUP->>INV: the order's take - its batches and the warehouse it drew in
  SUP->>SUP: the part re-filed under that warehouse, else under the warehouse the order shipped from
  SAN->>SUP: UnplacedReportDays - every supplier day of either report still holding a 0 row
  loop each such day, and every other supplier day a re-fold leaves short
    SAN->>SUP: DayRefold - the fold's claims and lock, rows keyed by warehouse
  end
  SAN->>SUP: ReportTotals - AFTER, compared supplier by supplier
```

| | |
| --- | --- |
| a restock row | re-folded from its claim: the accept's `warehouse_id`; a received-count correction its own `warehouse_id` (the receiving warehouse) |
| a Penjualan part | the warehouse inventory's take drew in (one per order); a take that no longer adds up to the part keeps the part's figures under `OrderPlaced.warehouse_id`; neither — the part stays at 0 |
| the totals | every supplier's restock, lost, broken and sales units and values over every day and warehouse, BEFORE and AFTER — equal, unless a re-fold claimed an event the fold never received (named in the output) |
| never | changes a value — the line prices stay; only the warehouse a figure is filed under |

### Output

The dev database (2026-11-14), right after `migrate up` applied `00006`:

```
[explicit --dsn] supplier backfill-warehouses · DRY RUN — one transaction, rolled back
  Penjualan parts under no warehouse: none
  supplier days re-folded: 5
    supplier-restock-daily · supplier 1 · 2026-10-15: events 2 · lost and now claimed 0 · rows 1 → 2 (1 under no warehouse before)
    supplier-restock-daily · supplier 1 · 2026-10-21: events 1 · lost and now claimed 0 · rows 1 → 1 (1 under no warehouse before)
    supplier-restock-daily · supplier 2 · 2026-07-21: events 1 · lost and now claimed 0 · rows 2 → 2 (2 under no warehouse before)
    supplier-restock-daily · supplier 2 · 2026-07-24: events 1 · lost and now claimed 0 · rows 1 → 1 (1 under no warehouse before)
    supplier-restock-daily · supplier 2 · 2026-07-30: events 2 · lost and now claimed 0 · rows 2 → 2 (2 under no warehouse before)
  every supplier's totals, every day and warehouse — BEFORE → AFTER:
    supplier 1  = unchanged
      before  restock 374 · Rp 11650000  lost 110 · Rp 3850000  broken 17 · Rp 500000  sales 0 · Rp 0 · rows under no warehouse 2
      after   restock 374 · Rp 11650000  lost 110 · Rp 3850000  broken 17 · Rp 500000  sales 0 · Rp 0 · rows under no warehouse 0
    supplier 2  = unchanged
      before  restock 114 · Rp 3960000  lost 0 · Rp 0  broken 0 · Rp 0  sales 0 · Rp 0 · rows under no warehouse 5
      after   restock 114 · Rp 3960000  lost 0 · Rp 0  broken 0 · Rp 0  sales 0 · Rp 0 · rows under no warehouse 0
  ✓ every supplier's totals are unchanged — with no warehouse chip, Statistik reads what it read before
```

The real run printed the same with `· written`; a second run: `supplier days with a row under no warehouse: none —
nothing to re-fold`. The supplier-1 day 2026-10-15 split in two — 288 units received at warehouse 13, 1 at warehouse 90.

| line | means |
| --- | --- |
| `supplier N  ≠ MOVED` + `⚠ … the re-folds claimed K event(s) the fold never received` | a repair, not the backfill: the re-folds counted events the fold had lost; the re-fold lines above say which |
| `✗ … moved with no event claimed` | the report did not match its claims — read the rows above before trusting the figures |
| `(K under no warehouse before)` | the day's rows under 0 the re-fold replaced |

### Errors you should expect

| Error | Cause |
| --- | --- |
| `re-fold supplier N on D: a replay holds the fold's lock` | A replay is running. Run it again after the replay |
| `column "warehouse_id" does not exist` | The database is behind. Run [`migrate up-all`](#migrate) first |

---

## `product recompose-codes`

Puts each team's code in front of the product codes written before a code was **composed on write**
([the-field-is-product-code-composed-on-write](../business/product/context_decision.md#the-field-is-product-code-composed-on-write)):
`SHOE-42` of team `ABC` becomes `ABC-SHOE-42`. Archived products too — they keep their code. **Safe to re-run**: a code
that already begins with its team's code and a dash is left alone. [`dev setup`](#dev-setup) runs it after the supplier
steps.

**A team code can change** now (backlog #149, [a-team-code-change-recomposes-its-product-codes](../business/product/context_decision.md#a-team-code-change-recomposes-its-product-codes)):
`TeamCodeUpdate` recomposes the team's products itself, in its own transaction. So a code that begins with one of its
team's **former** codes and a dash (`ABC-SHOE-42` of a team now `XYZ`) is **not a bare part** — it is left as it is and
named, never given a second prefix (`XYZ-ABC-SHOE-42`). The former codes are read through team_service's own
`team_v1.FormerCodesOf` (its `team_former_codes` table, one read for every team).

```sh
go run ./tools/san product recompose-codes                      # prompts: Local or Production
go run ./tools/san product recompose-codes --dsn "$DATABASE_URL"
```

| Flag | |
| --- | --- |
| `--dsn` | The [global flag](#global-options). Skips the Local/Production prompt |

The team codes are read through **team_service's `TeamByIds` handler**, validated as the interceptor would — never its
table, and no migration could have done it (HARD RULE 3). The write is product_service's own
`product_v1.RecomposeProductCodes`, so the composition (`<team_code>-<part>`) is the one ProductCreate uses.

### What it does

```mermaid
sequenceDiagram
  participant SAN as san product recompose-codes
  participant PROD as product_service — RecomposeProductCodes
  participant TEAM as team_service — TeamByIds handler
  SAN->>PROD: run, in ONE transaction
  PROD->>PROD: every product, locked, oldest first
  PROD->>TEAM: the owning teams' codes, 200 ids a call
  TEAM-->>PROD: id to team_code — a deleted or unknown team is omitted
  PROD->>TEAM: the teams' former codes — team_v1.FormerCodesOf, one read
  TEAM-->>PROD: id to the codes each held once — a team that never changed its code is omitted
  PROD->>PROD: per row — no team code, leave it and name it, already prefixed, leave it, under a former code, leave it and name it, else compose
  PROD->>PROD: a code two rows would share, refuse the whole run and name both
  PROD->>PROD: park each changed row on a placeholder unique by id, then set its composed code
  PROD-->>SAN: recomposed, already composed, left without a team code
```

| guard | stops |
| --- | --- |
| `<team_code>-` prefix check | a second run prefixing twice (`ABC-ABC-SHOE-42`) |
| the former-code check | a row a team code change left behind (none should be) given today's code on top of its old one (`XYZ-ABC-SHOE-42`) |
| the collision check, before any write | two products ending up on one code — the run is refused with both named, nothing written |
| the placeholder step | two rows trading codes tripping the unique index half way through |

⚠ **Order, restock and transfer lines keep the code they were written under** — they are snapshots, and the command
does not touch them. ⚠ A code a person typed with the team's prefix already, before composition existed, reads as
composed and is left as it is — it is exactly the string composition would have produced.

### Output

```
[Database Local] product codes: 12 recomposed, 0 already composed
[Database Local] product codes: 1 left as they were — their team has no code: products [57]
[Database Local] product codes: 1 left as they were — under a code their team held once, not a bare part: products [61]
```

### Errors you should expect

| Error | Cause |
| --- | --- |
| `two products would carry one code: product 9 would become "ABC-SHOE-42", which product 4 already carries …` | Two of today's rows compose to one code. Rename one in the product form, then run it again |
| `column "product_code" does not exist` | The database is behind. Run [`migrate up-all`](#migrate) first — product `00008` renames the column |

---

## `expense import-capital`

Brings a SELLING team's Setor / Tarik Modal made on the account page BEFORE capital's second door into Biaya, once
([prive-and-deposit-on-pengeluaran-are-the-accounts-capital](../business/financial_account/context_decision.md#prive-and-deposit-on-pengeluaran-are-the-accounts-capital),
[the-expense-types-prototype-is-accepted](../business/financial_account/context_decision.md#the-expense-types-prototype-is-accepted)
— *old rows: brought into Biaya once, exact type, linked so nothing posts twice*). Each by-hand capital row becomes ONE
Biaya row: money put in → **Setoran modal**, taken out → **Prive**, origin *account page* (*Dicatat di halaman akun*),
the row's amount, day, note, who and account, linked to it (`expense_records.account_log_id`). **Safe to re-run**: a
row already on Biaya — brought by the live door or an earlier run — is counted, never written twice. A warehouse
team's rows are left on the account page. [`dev setup`](#dev-setup) runs it after `product recompose-codes`.

```sh
go run ./tools/san expense import-capital --dry-run             # count first — writes nothing
go run ./tools/san expense import-capital                       # prompts: Local or Production
go run ./tools/san expense import-capital --dsn "$DATABASE_URL"
```

| Flag | |
| --- | --- |
| `--dry-run` | Run it all in one transaction and roll it back — the counts, nothing written |
| `--dsn` | The [global flag](#global-options). Skips the Local/Production prompt |

The account rows are read by **financial_account_service's own** `HandCapitalEvents` — every `capital` row with no
`expense_id` (a row the expense listener posted from Biaya is not one), each built into the very
`FinancialAccountCapitalRecorded` the account page publishes since the door — and written by **expense_service's own**
`ImportCapital`, the capital listener's write without the claim. A team's side is asked of **team_service's `TeamByIds`
handler**, validated as the interceptor would. No migration could have done it: the rows are another service's
(HARD RULE 3). Nothing posts to the account — the row is the act's own.

### What it does

```mermaid
sequenceDiagram
  participant SAN as san expense import-capital
  participant FA as financial_account_service — HandCapitalEvents
  participant EX as expense_service — ImportCapital
  participant TEAM as team_service — TeamByIds handler
  SAN->>SAN: ONE transaction (rolled back on --dry-run)
  loop 500 account rows at a time, oldest first
    SAN->>FA: by-hand capital rows after the last id
    FA-->>SAN: each as FinancialAccountCapitalRecorded
    SAN->>EX: import the batch
    EX->>TEAM: each team's side, once per team
    EX->>EX: selling — INSERT Setoran modal or Prive ON CONFLICT (account_log_id) DO NOTHING, fold the metric
    EX->>EX: warehouse or neither — leave it
  end
  SAN-->>SAN: imported, already on Biaya, left on the account page
```

### Output

```
[Database Local] capital: imported 3, 0 already on Biaya, 1 left on the account page (not a selling team's)
[Database Local] capital: would import (dry run — nothing written) 3, 0 already on Biaya, 1 left on the account page (not a selling team's)
```

### Errors you should expect

| Error | Cause |
| --- | --- |
| `column "account_log_id" does not exist` / `relation "expense_event_logs" does not exist` | The database is behind. Run [`migrate up-all`](#migrate) first — expense `00008` |
| `account row N: a capital event names its account row and a change that is not 0` | A capital row of 0 — none is ever written by Setor / Tarik Modal; look at the row before re-running |

---

## `shop grant-current-cs`

The rollout of [a-write-needs-a-grant-or-a-manager](../business/shop/context_decision.md#a-write-needs-a-grant-or-a-manager):
*"in the release that turns the gate on, every current CS is granted every shop of their team — nobody loses order-taking
on day one, and the owner trims afterwards."* **Run it in the release that ships the gate** (`selling_v1/shop_write_gate.go`)
— dry first, then for real. **Safe to re-run**: a grant that exists is skipped, so a second run adds nothing.

```sh
go run ./tools/san shop grant-current-cs --dry-run                  # prompts: Local or Production — writes nothing
go run ./tools/san shop grant-current-cs                            # the real run
go run ./tools/san shop grant-current-cs --dsn "$DATABASE_URL" --dry-run
```

| Flag | |
| --- | --- |
| `--dry-run` | Walk everything and print each grant it **would** add, and the summary — write nothing |
| `--dsn` | The [global flag](#global-options). Skips the Local/Production prompt |

| who | gets |
| --- | --- |
| a **current CS** — role `SELLING_CS` in a live selling team, not suspended, not erased | every live shop of that team they do not hold yet |
| the team's owner and admin | nothing — they write on every shop without a grant |
| a suspended or erased CS | nothing — the grant picker never offers them (a-suspended-user-is-never-picked) |
| a closed shop (`status = closed`, since selling `00043`) · another team's shop · a deleted team | nothing |

Every read and the write go through the **owning service's handler**, validated first as the interceptor would — team_service
`TeamList` (live selling teams), user_service `UserList` (members, `exclude_suspended`, with their role), selling_service
`ShopList` (open shops — `status` OPEN, each with its primary) and `ShopUserList` (who already holds it), then **`ShopUserAdd`** for each missing
pair. No migration could do it: CS roles are user_service's tables, grants are selling_service's (HARD RULE 3). Going through
`ShopUserAdd` keeps its own rules: membership and suspension are checked again (`refuseUngrantable`), and **the primary rule
applies** — a shop's existing primary is never touched; a shop with **none** gets the first CS granted, lowest user id, as its
primary ([the-primary-cs-is-a-flag-on-a-grant](../business/shop/context_decision.md#the-primary-cs-is-a-flag-on-a-grant)). The
line says so (`— becomes its primary CS`).

### What it does

```mermaid
sequenceDiagram
  participant SAN as san shop grant-current-cs
  participant TEAM as team_service — TeamList
  participant USER as user_service — UserList
  participant SELL as selling_service — ShopList, ShopUserList, ShopUserAdd
  SAN->>SAN: refuse a database without teams, user_team_roles, shops, shop_users
  SAN->>TEAM: live selling teams, 200 a page, by id
  loop each team
    SAN->>USER: members, not suspended, with their role — keep role CS, lowest id first
    SAN->>SELL: ShopList — the team's live shops, each with its primary
    loop each shop
      SAN->>SELL: ShopUserList — who already holds it
      SAN->>SAN: a CS already granted, skipped
      SAN->>SELL: ShopUserAdd for each CS missing — unless --dry-run
      SELL-->>SAN: granted — the first grant on a shop with no primary becomes it
    end
  end
  SAN-->>SAN: one line per grant, then the summary
```

### Output

The dev database's first dry run (2026-11-05):

```
team 14 Dev Selling: 0 CS, 1 live shops
team 89 Selling Srengat: 0 CS, 2 live shops
team 91 Selling Developer: 1 CS, 1 live shops
  would grant sutoni (#254) on shoshoseee (#4) — becomes its primary CS
[explicit --dsn] shop grant-current-cs DRY RUN, nothing written: 3 teams, 1 CS users, 4 live shops — 1 grants would be added (1 would become a shop's primary CS), 0 skipped (already granted)
```

The real run prints `granted …` and `… — 1 grants added (1 became a shop's primary CS), 0 skipped`. A CS in two teams is
counted in each. Each grant line is printed as it is written, so an interrupted run still says what it did — and simply
runs again.

### Errors you should expect

| Error | Cause |
| --- | --- |
| `no database selected (use --dsn to run non-interactively)` | No `--dsn` / `DATABASE_URL` and no terminal to prompt on — nothing is run |
| ``this database has no selling/user/team schema — wrong --dsn, or run `san migrate up-all` first (no teams table)`` | The DSN points at a database without the services' tables. Refused, rather than "succeeding" with 0 teams |
| `grant <user> (#id) on <shop> (#id): … is not a member of this shop's team` / `… is suspended` | `ShopUserAdd` refused one between the list and the write — someone changed the team meanwhile. The grants before it are written; run it again |

---

## `warehouse carry-over-fees`

⛔ **Removed** *(2026-10-29)*, with the column it read. It was step 2 of
[the-flat-rate-is-dropped-last](../business/teams/warehouse/context_decision.md#the-flat-rate-is-dropped-last): each
warehouse's default flat `handling_fee` became its rate in warehouse_service (0%, floor = cap = the fee). Step 5 dropped
`liability_terms.handling_fee`, so there is nothing left to carry. A database must have run it **before** liability
`00011` — after that the flat fees are gone, and a warehouse without a rate takes no orders until it sets one.

---

## `user reset-password`

Sets a user's password **without knowing the old one** — the operator's equivalent of what an admin
does in the UI.

```sh
# interactive: pick the database, then type the password twice, hidden
go run ./tools/san user reset-password --username ani

# non-interactive (CI, scripts)
SAN_PASSWORD='…' go run ./tools/san user reset-password --user-id 57 --dsn "$DSN"
```

| Flag | Env | Notes |
| --- | --- | --- |
| `--username` | | |
| `--email` | | Matched case-insensitively, on `LOWER(email)` |
| `--user-id` | | The unambiguous selector |
| `--password` | `SAN_PASSWORD` | **Prompted (hidden, twice) when omitted** |

**Exactly one** of `--username` / `--email` / `--user-id` is required. Two is an error, not a
precedence rule — a script passing a stale `--username` beside a correct `--user-id` would
otherwise reset the wrong account in silence.

### What actually happens

```mermaid
sequenceDiagram
    actor Op as Operator
    participant CLI as san
    participant Target as san_dbtarget
    participant Wire as InitializeSan
    participant Svc as user_v1.AdminResetPassword
    participant DB as Postgres
    participant Cache as role cache

    Op->>CLI: user reset-password --username ani
    Note over CLI: flags checked BEFORE any database is touched — exactly one identifier, password typed twice
    CLI->>Target: Resolve(--dsn)
    Target-->>Op: Database Local or Database Production
    Op-->>Target: types "production" if that is the choice
    Target-->>CLI: dsn, label
    CLI->>Wire: InitializeSan(dsn)
    Wire-->>CLI: San — db + user_service
    CLI->>DB: find the ONE account matching the selector
    DB-->>CLI: user 57
    CLI->>CLI: protovalidate the request against the proto's own rules
    CLI->>Svc: AdminResetPassword(57, new password)
    Svc->>DB: store bcrypt hash, stamp last_password_reset
    Svc->>Cache: invalidate cached roles for 57
    Svc-->>CLI: ok
    CLI-->>Op: password reset — every existing session for this account is now dead
```

**The reset is three things, not one.** That is the whole reason this command calls the RPC handler
instead of writing an `UPDATE`:

| Step | If it were skipped |
| --- | --- |
| bcrypt hash stored | — |
| `last_password_reset` stamped | The account's **existing tokens keep working**. An operator who "locked down" a compromised account would have changed nothing for whoever holds its session. |
| cached roles evicted | Stale authorization survives a security event. |

### Output

```
password reset: dev (id=57) on Database Local — every existing session for this account is now dead
```

The database label is always in the line, so the record of what happened says **where** it happened.

### Errors you should expect

| Message | Cause |
| --- | --- |
| `name the account: --username, --email or --user-id` | No identifier given |
| `give exactly ONE of --username, --email or --user-id` | More than one given |
| `no user matches username ani` | Typo, or the account is on another database |
| `more than one user matches … — select by --user-id` | Ambiguous data — select by id |
| `validation error: new_password: must be at least 8 characters` | The **proto's** rule, applied by the CLI |

---

## `user root add` / `remove`

Adds and removes a **Root** ([root-can-be-several](../business/user/context_decision.md#root-can-be-several)). This is the only way:
no RPC gives or takes Root ([root-is-granted-only-through-san](../business/user/context_decision.md#root-is-granted-only-through-san)), and the app's own
membership write refuses to.

```sh
go run ./tools/san user root add    --username fajar
go run ./tools/san user root remove --user-id 66 --dsn "$DSN"
```

| Flag | Notes |
| --- | --- |
| `--username` · `--email` · `--user-id` | **Exactly one**, as for `user reset-password` |

### What actually happens

```mermaid
sequenceDiagram
    actor Op as Operator
    participant CLI as san
    participant Svc as user_v1.GrantRoot or RevokeRoot
    participant DB as Postgres
    participant Cache as role cache

    Op->>CLI: user root remove --username fajar
    CLI->>CLI: the database chosen — Local, or Production after typing production
    CLI->>DB: find the ONE account matching the selector
    CLI->>Svc: RevokeRoot(user, agent san)
    Svc->>DB: BEGIN, lock the account's users row
    Svc->>DB: lock EVERY Root's membership row, then count them
    alt the last Root
        Svc-->>CLI: refused — add another first
    else another Root remains
        Svc->>DB: delete the root-team membership, log it with actor san, COMMIT
        Svc->>Cache: invalidate the account's cached roles
        Svc-->>CLI: ok
    end
```

- **The lock and the history live in user_service**, not here: `GrantRoot` and `RevokeRoot` are in-process methods of
  `user_v1.Service` with no RPC in front of them. The history row names `san` as who did it
  ([every-role-change-is-logged](../business/user/context_decision.md#every-role-change-is-logged)).
- **"The last" is counted under a lock on every Root's row**, so two removals of the last two Roots run one after the
  other and the second is refused — proved by `TestInterleave_RevokeRoot_TheSecondCountsAfterTheFirst`.
- `add` turns a System Administrator into Root (one role per team) and changes nothing for an existing Root.

### Errors you should expect

| Error | Cause |
| --- | --- |
| `the last Root is never removed — add another first` | `remove` on the only Root |
| `this account is not a Root` | `remove` on anybody else |
| `a suspended or erased account is never made Root` | `add` on a suspended or erased account |
| `name the account: --username, --email or --user-id` | No selector, or more than one |

## `document sweep-generated`

[generated-files-are-kept-seven-days](../technical/architecture/context_decision.md#generated-files-are-kept-seven-days): a
file the system **made for a download** — a merged label PDF (`order_labels`), a table export (`table_export`), an order
export (`order_export`) — is kept **7 days** from when it was made. The server sweeps them **daily** on its own (a ticker
in its process: the first run a minute after it starts, then every `GENERATED_FILE_SWEEP_EVERY`, default `24h`; `0` turns
it off). This command runs the same sweep once, by hand. **Safe to re-run**: a second run finds nothing.

```sh
go run ./tools/san document sweep-generated --dry-run     # prompts Local/Production; counts, deletes nothing
go run ./tools/san document sweep-generated               # the real run, at most 1000 files
go run ./tools/san document sweep-generated --limit 5000  # a bigger run
```

| Flag | |
| --- | --- |
| `--dry-run` | Count the files a run would delete (oldest first, at most `--limit`) and their size. Deletes nothing |
| `--limit` | The most files this run deletes, oldest first. Default `1000`. A run that stops at it says so — run it again |
| `--dsn` | The [global flag](#global-options). Skips the Local/Production prompt |

**Never swept:** an uploaded file — a label, a receipt, a statement, a proof of payment, a photo — and a generated file
somebody **shared** (a share row keeps it). The objects are deleted from `DOCUMENT_STORAGE_DIR` — see
[the environment](#global-options).

It calls document_service's own `SweepGeneratedFiles` (`document_v1/generated_file_sweep.go`) — the server's lock, its
predicate, its store — never a hand-written DELETE. Two sweeps never run at once: the one that finds the lock taken stops.

### What it does

```mermaid
sequenceDiagram
  participant SAN as san document sweep-generated
  participant DOC as document_service — SweepGeneratedFiles
  participant DB as Postgres
  participant ST as the document store
  SAN->>DOC: dry-run, limit
  loop a transaction per 100 files, until the limit or nothing is left
    DOC->>DB: pg_try_advisory_xact_lock — taken means another sweep runs, stop
    DOC->>DB: the oldest generated rows made over 7 days ago, unshared, FOR UPDATE SKIP LOCKED
    DOC->>DB: delete them, re-checking for a share
    DOC->>ST: delete each object and thumbnail — a missing one is fine
    DOC->>DB: commit — a failed object delete rolls its rows back for the next run
  end
  DOC-->>SAN: swept, bytes, the cutoff, more left
  SAN-->>SAN: print it
```

### Output

The dev database (2026-11-11), which has no generated file older than a week:

```
$ san document sweep-generated --dry-run --dsn …
[explicit --dsn] DRY RUN — would sweep 0 generated file(s), 0.0 MB, made before 2026-11-04 22:17 +07
```

A run that stops at its limit adds `[…] stopped at --limit 1000: older generated files are left — run it again`.

### Errors

| Error | Cause |
| --- | --- |
| `--limit must be at least 1` | `--limit 0` or below. Checked before any database is asked for |
| `[Database Local] another generated-file sweep is running — this one stopped, the other one is doing the work` | The server's daily sweep (or another `san`) holds the sweep's lock. Nothing was deleted; run it again later, or leave it — the other one is sweeping |
| `deleting generated file <id>: …` | The store refused a delete. That batch's rows were rolled back, so the next run tries them again |

---

## `report refold`

[a-wrong-day-is-refolded-from-the-log](../business/settlement/context_decision.md#a-wrong-day-is-refolded-from-the-log):
*"one report, one shop, one date — re-read that day's log rows and rewrite that day's report row."* The repair for a
report day that is wrong while the log is right — a lost event, a fold that did not run. It **adds no log row**; the broker
replay stays for range rebuilds. **Run it when a person notices a wrong day** — nothing detects one
([a-report-is-fed-by-events-only-for-now](../business/analytic/context_decision.md#a-report-is-fed-by-events-only-for-now)).
Dry first, then for real. **Safe to re-run**: a row that already matches the log is left as it is, and a second run
changes nothing.

### Which reports it rebuilds — the fed-by table

Only an **event-fed** report can lose an event: one folded by a Pub/Sub subscriber. A report folded **inside its writer's
own transaction** is equal to its rows by construction and needs no re-fold. Every report and figure table in every
service's `db_migrations`:

| Report table (service) | Fed by | Topic → handler | Its log | Key — scope × Jakarta day | Claim (dedup) | `--report` |
| --- | --- | --- | --- | --- | --- | --- |
| `shop_settlement_daily_reports` + state `shop_settlement_reports` (settlement) | **event** | `settlement-log-posted` → `settlement_v1` `FoldHandler` (sub `settlement-fold`) | `settlement_logs` | (shop, team, day) + carried balance | `settlement_event_logs` (`settlement-log:<id>`) | **`settlement-shop-daily --shop`** |
| `user_settlement_daily_reports` + state `user_settlement_reports` (settlement) | **event** | the same fold | `settlement_logs` | (person, team, day) + carried balance | `settlement_event_logs` — shared with the shop report | **`settlement-user-daily --user`** |
| `order_daily_reports` (selling) | **event** | `order-placed` · `order-cancelled` · `order-status-changed` · `order-return-accepted` → `selling_v1` `Analytic.FoldHandler` (subs `selling-order-fold-*`) | `orders.created_at` + `order_timeline_logs` (the rows INTO cancel, return, lost, return_completed, and every other move — Order status moves) | (day, metric, **seller team**, shop, warehouse, creator) | `order_event_logs` (`order-placed:<o>`, `order-cancelled:<o>`, `order-status-changed:<row>`, `order-return-accepted:<o>`) | **`order-daily --team`** |
| `supplier_product_daily_reports` (supplier) | **event** | `restock-accepted` → `supplier_v1` `FoldHandler` (sub `supplier-fold`); `restock-received-count-corrected` → the same (sub `supplier-count-corrected`) | inventory's accepted restocks (`inventory_v1.RestockAcceptedEventsOn` — the accept's own event builder) and received-count corrections (`RestockCountCorrectionEventsOn`) | (day, **supplier**, product, restocking team) | `supplier_event_logs` (`restock-accepted:<r>`) | **`supplier-restock-daily --supplier`** |
| `supplier_sale_daily_reports` (supplier) | **event** | `order-placed` · `order-cancelled` → `supplier_v1` `SalesFoldHandler` (subs `supplier-order-placed`, `-cancelled`) | selling's orders (`selling_v1.OrderSaleEventsOn`) and inventory's take (`OrderTakeSuppliers`) | (day, **supplier**, product, owning team) | `supplier_sale_orders` (`placed_day`, `cancelled_day` per order) + `supplier_sale_order_parts` | **`supplier-sale-daily --supplier`** |
| `expense_metric_daily_reports` (expense) | in the expense row's transaction (`metric_fold.go`) | — | `expense_records` | (day, kind, flow, type, team, shop, person) | — | **`expense-daily --team`** — never for a lost event (the fold rides the writer's transaction): for the rows from before the key gained `type` (00009, backlog #107), [below](#a-teams-expense-metrics--expense-daily) |
| `financial_account_daily_reports` (financial_account) | in the log row's transaction (`ledger.go` `post` → `foldDay`, under the account lock) | its listeners write the LOG row; the report rides that transaction | `financial_account_logs` | (account, day) + carried balance | `financial_account_event_logs` dedups the log write | not needed |
| `inventory_lost_daily_reports` (inventory) | in the loss's transaction (`fold_lost.go`) | — | `warehouse_stock_problems` (lost) | (day, warehouse, team, product, …) | — | not needed |
| `inventory_stock_daily_changes` · `inventory_door_daily_reports` (inventory) | in the stock transaction (`inventory_ledgers/stock_report.go`, [ready-stock-is-folded-in-the-stock-changes-own-step](../business/analytic/rpc_provide_decision.md#ready-stock-is-folded-in-the-stock-changes-own-step)) | — | `batch_logs`, the door rows | (day, warehouse, owner, product, supplier, type) | — | not needed |
| `liability_balances` (liability) | in the entry's transaction (`post_entry.go`) — a running position, not a daily report | its listeners write ENTRIES (a log) | `liability_entries` | (team, counterparty) | per entry | not a report |
| `inventory_ongoing_returns` (inventory) — a position, not a daily report | **event** | `order-status-changed` · `order-return-accepted` → `inventory_v1` `OrderStatusChanged` / `OrderReturnAccepted` (subs `inventory-order-moved`, `inventory-order-return-accepted`) | selling's `order_timeline_logs` (the rows INTO return, return → lost, INTO return_completed) | one row per order — its mark and its end | — the order's row is the claim (each column filled once) | **none yet** — a lost mark or end is not re-folded |

```sh
go run ./tools/san report refold --report settlement-shop-daily --shop 57 --date 2026-10-10 --dry-run   # prompts Local/Production
go run ./tools/san report refold --report settlement-shop-daily --shop 57 --date 2026-10-10             # the real run
go run ./tools/san report refold --report settlement-user-daily --user 7 --date 2026-10-10 --dry-run    # one person's day
go run ./tools/san report refold --report order-daily --team 89 --date 2026-10-30 --dry-run             # a seller team's order metrics
go run ./tools/san report refold --report expense-daily --team 89 --date 2026-11-10 --dry-run           # a team's expense metrics
go run ./tools/san report refold --report supplier-restock-daily --supplier 2 --date 2026-07-21 --dry-run
go run ./tools/san report refold --report supplier-sale-daily --supplier 2 --date 2026-10-30 --dry-run
```

| Flag | |
| --- | --- |
| `--report` | **`settlement-shop-daily`** · **`settlement-user-daily`** · **`order-daily`** · **`supplier-restock-daily`** · **`supplier-sale-daily`** — the table above |
| `--shop` | The shop id — `settlement-shop-daily`'s scope, and only its |
| `--user` | The person's user id — `settlement-user-daily`'s scope, and only its. `--user 0` is the person report's row of "not recorded" |
| `--team` | The seller team id — `order-daily`'s scope, and only its: every metric, shop, warehouse and creator row of the team's day |
| `--supplier` | The supplier id — the two supplier reports' scope: every product and team row of the supplier's day |
| `--date` | The **Jakarta** day, `yyyy-mm-dd` — the day the report files a fact on (settlement: the rows' `posted_on`; the others: the event's instant in WIB) |
| `--dry-run` | Compute and write everything inside the transaction, print it, **roll it back** |
| `--dsn` | The [global flag](#global-options). Skips the Local/Production prompt |

A flag that is not the report's own scope is refused before any database is asked for.

Each report is rebuilt by its OWN service's method, reached through that service's package — the fold's lock, its claim
table, its statements — never a hand-written UPDATE: settlement_service's `DayRefold` (`settlement_v1/day_refold.go`),
selling_service's `Analytic.DayRefold` (`selling_v1/order_analytic_refold.go`), supplier_service's `DayRefold`
(`supplier_v1/day_refold.go`, `day_refold_sales.go`). A log another service owns is read through that service's own
function (`inventory_v1.RestockAcceptedEventsOn`, `selling_v1.OrderSaleEventsOn`, inventory's `OrderTakeSuppliers`),
handed in by san's composition root.

### Settlement — `settlement-shop-daily` · `settlement-user-daily`

[the-person-report-refolds-too](../business/settlement/context_decision.md#the-person-report-refolds-too).

| a log row of the day | counted? |
| --- | --- |
| its event is claimed in `settlement_event_logs` — by the fold, or by the other report's re-fold | ✅ — rebuilt from the log, either way |
| never claimed, written **over an hour ago** | ✅ — its event was lost. The re-fold **claims** it, so a late redelivery folds nothing |
| never claimed, written **within the hour** | ❌ — in flight. Left to the fold, which adds it after the re-fold commits |

**Whose rows a person's day holds** — the person the fold counts each row for: an order row's **creator** (stamped on the
order's account when it opened), an imported shop row's **primary CS** (`user_id`), else the row's **actor**.

The day's row is REPLACED: each type column, `change`, `open_balance` (the scope's last row before the day, as the fold
opens a day) and `close_balance` = open + change. A day the log holds nothing countable on has no row — a stray one is
removed. Then **every later day of the scope shifts** its `open_balance` and `close_balance` by exactly how far the day's
close moved ([a-refold-shifts-the-later-days](../business/settlement/context_decision.md#a-refold-shifts-the-later-days))
— the fold's own shift for a late event; their movement columns are not touched. The state row (`shop_settlement_reports`
/ `user_settlement_reports`, with the person's `last_day`) is re-derived from the newest daily row after the shift; a scope
left with no row at all reads 0 (and no `last_day`).

⚠ **One claim feeds two reports.** A lost row the re-fold claims is in its own report now, and its redelivery folds nothing
— so the **other** report is still short by it. The output names the other report's scopes and prints the command for
each; run it. That re-fold counts the claimed row like any other.

### What it does

```mermaid
sequenceDiagram
  participant SAN as san report refold
  participant SET as settlement_service — DayRefold, one transaction
  participant DB as Postgres
  SAN->>SET: report, a shop or a person, day, dry-run
  SET->>DB: process_event_lock FOR SHARE — a running replay refuses it
  SET->>DB: the scope's settlement_logs rows of the day, each with its claim, its age, its key in the other report
  SET->>DB: claim every lost row — before any advisory lock, as the fold claims before its locks
  SET->>DB: advisory lock settlement-shop or settlement-user per team, in team order — the fold's own key
  SET->>DB: re-read the claims — what is claimed now counts, the rest is in flight
  SET->>DB: replace the day's row, or remove it
  SET->>DB: shift every later day's open and close by how far the day's close moved
  SET->>DB: re-derive the state row — close, and the person's last_day
  SET-->>SAN: before and after per team, the shift, counted, claimed, in flight, the other report's short scopes
  SAN-->>SAN: print it — a dry run rolls the transaction back
```

### Output

The dev database (2026-11-05), every report day it holds, dry run then the real run — the log and both reports already
agree, so nothing moves:

```
$ san report refold --report settlement-shop-daily --shop 3 --date 2026-10-30 --dry-run
[explicit --dsn] settlement-shop-daily · shop 3 · 2026-10-30 · DRY RUN — nothing written
  log rows counted 2 · lost and now claimed 0 · in flight, left to the fold 0
  team 89: unchanged
    column                           before          after
    initial_total                   -123333        -123333
    marketplace_adjustment           100000         100000
    change                           -23333         -23333
    close_balance                    -23333         -23333
$ san report refold --report settlement-shop-daily --shop 3 --date 2026-10-30
[explicit --dsn] settlement-shop-daily · shop 3 · 2026-10-30 · re-folded
  log rows counted 2 · lost and now claimed 0 · in flight, left to the fold 0
  team 89: unchanged
    (the same table)
$ san report refold --report settlement-user-daily --user 1 --date 2026-10-30 --dry-run
[explicit --dsn] settlement-user-daily · user 1 · 2026-10-30 · DRY RUN — nothing written
  log rows counted 2 · lost and now claimed 0 · in flight, left to the fold 0
  team 89: unchanged
    column                           before          after
    initial_total                   -123333        -123333
    marketplace_adjustment           100000         100000
    change                           -23333         -23333
    close_balance                    -23333         -23333
$ san report refold --report settlement-user-daily --user 1 --date 2026-10-30
[explicit --dsn] settlement-user-daily · user 1 · 2026-10-30 · re-folded
  log rows counted 2 · lost and now claimed 0 · in flight, left to the fold 0
  team 89: unchanged
    (the same table)
$ san report refold --report settlement-user-daily --user 1 --date 2026-10-26 --dry-run
[explicit --dsn] settlement-user-daily · user 1 · 2026-10-26 · DRY RUN — nothing written
  log rows counted 1 · lost and now claimed 0 · in flight, left to the fold 0
  team 91: unchanged
    column                           before          after
    initial_total                   -123323        -123323
    change                          -123323        -123323
    close_balance                   -123323        -123323
$ san report refold --report settlement-user-daily --user 1 --date 2026-10-26
[explicit --dsn] settlement-user-daily · user 1 · 2026-10-26 · re-folded
  (the same lines)
```

A repair — a lost row on a shop's day (`tools/san/report_test.go`, the test database), then the person re-fold it names:

```
[test] settlement-shop-daily · shop 41 · 2026-02-03 · re-folded
  log rows counted 1 · lost and now claimed 1 · in flight, left to the fold 0
  team 9: row added
    column                           before          after
    fund                                  0          25000  ←
    change                                0          25000  ←
    close_balance                         0          25000  ←
    later days: none — the close moved by +25000
  ⚠ 1 row(s) were never folded: settlement-user-daily is still short by them — a redelivery no longer folds them. Run:
      go run ./tools/san report refold --report settlement-user-daily --user 3 --date 2026-02-03
[test] settlement-user-daily · user 3 · 2026-02-03 · re-folded
  log rows counted 1 · lost and now claimed 0 · in flight, left to the fold 0
  team 9: row added
    ...
```

| line | means |
| --- | --- |
| `later days: N shifted by +X — open/close only, their movement untouched` | the day's close moved by X, and so did every later day's carry |
| `⚠ the next day, D, opens +X off this day's close — its carry was off before this re-fold; re-fold D to close it` | the next row's carry was already broken (a shift keeps a break). Re-folding D re-opens it from this day's close |
| `⚠ N row(s) were never folded: <other report> is still short by them … Run:` | the lost rows are claimed now; run each printed command so the other report counts them too |

### Order metrics — `order-daily`

selling_service's `Analytic.DayRefold`. The log is the team's orders and their timeline — the very rows each event was
built from, one event per move — and every figure is the order's own frozen one, as the fold reads it:

| Move on the day | Its event (the claim's id) | Row |
| --- | --- | --- |
| an order placed (`orders.created_at`) | `order-placed:<order>` | `created` +1, `total_cost`, `platform_total` — and `warehouse_fee` +1, the fee, for an order with one |
| the timeline row INTO `cancel` | `order-cancelled:<order>` | `cancelled` +1 … — and `warehouse_fee` −1, −the fee |
| a timeline row INTO `return` / `lost` | `order-status-changed:<timeline row>` | `return_created` / `lost_created` |
| the timeline row INTO `return_completed` | `order-return-accepted:<order>` | `return_arrived` |
| a timeline row INTO `processed` · `pending` (after the placement's own row) · `packed` · `shipping` · `shipped` · `problem` · `completed` | `order-status-changed:<timeline row>` | Order status moves: `moves_confirmed` · `moves_back_to_pending` · `moves_packed` · `moves_handed_over` · `moves_shipped` · `moves_problem` · `moves_completed` +1, no money — a row into `completed` whose previous status row is `problem` (a resolve) also `moves_disputes_resolved` +1, from the same event |

### A supplier's figures — `supplier-restock-daily` · `supplier-sale-daily`

supplier_service's `DayRefold`. Supplier owns no source rows — only its claims — so a day is rebuilt from **what its
claims hold** (exactly what the fold folded: the claimed event's `raw`, or the order's parts), and the other services' log
is asked only for the events nobody claimed:

| Report | Counted from the claims | A lost event, claimed the fold's way |
| --- | --- | --- |
| `supplier-restock-daily` | every `supplier_event_logs` row of the day whose `RestockAccepted` names the supplier — its lines, by the fold's arithmetic | the accept's event, rebuilt by inventory's own builder, inserted as its claim |
| `supplier-sale-daily` | the supplier's parts of every order with `placed_day` = the day, added, and of every order with `cancelled_day` = the day whose placement was folded, taken back | a placement: its `placed_day` and its parts, priced by the fold's `saleParts` from inventory's take · a cancel: its `cancelled_day` |

⚠ **One order feeds several suppliers, and its cancel another day.** A lost placement the Penjualan re-fold claims counts
for this supplier's day only; every other supplier its parts name — and the cancel's day, when the late placement had been
cancelled already — is then short by it. The output names each and prints its command; run them.

A claimed restock event is counted **as it was folded**: a restock edited after its accept leaves the folded day alone.
Claims older than 45 days are pruned (`AnalyticMaintenanceRun`), so an older day's accepts read as never claimed — they are
rebuilt from inventory and claimed again, which is the same figure. A replay holding `process_event_lock` refuses the
restock re-fold, as it refuses the fold.

### The lock — the three reports with no advisory key

The order and supplier folds take no advisory lock: each claims, then upserts — and the upsert holds ROW EXCLUSIVE on the
report until it commits. So the re-fold claims the lost events first (the fold's order), then takes the report in
**SHARE ROW EXCLUSIVE**: it waits for every fold that already wrote, and every fold that has not yet written waits for it.
Reads are not blocked. Under the lock the claims are re-read, so a fold still waiting — its claim invisible — is not
counted and adds its event after the replace. None of the three carries a balance, so no later day moves.

```mermaid
sequenceDiagram
  participant SAN as san report refold
  participant SVC as the report's service — DayRefold, one transaction
  participant LOG as the log's service — its own function, read before
  participant DB as Postgres
  SAN->>SVC: report, a team or a supplier, day, dry-run
  SVC->>LOG: the day's moves — orders and timeline, accepts, or orders and their takes
  SVC->>DB: process_event_lock FOR SHARE — supplier-restock-daily only
  SVC->>DB: claim every lost event — older than an hour, never claimed — the fold's own claim
  SVC->>DB: LOCK TABLE the report IN SHARE ROW EXCLUSIVE — waits for every fold that already wrote
  SVC->>DB: re-read the claims — what is claimed now counts, the rest is in flight
  SVC->>DB: replace each row that differs, remove the rows the log does not hold
  SVC-->>SAN: before and after per row, counted, claimed, in flight, the other scopes left short
  SAN-->>SAN: print it — a dry run rolls the transaction back
```

The dev database (2026-11-12), dry runs only:

```
$ san report refold --report order-daily --team 89 --date 2026-10-30 --dry-run
[explicit --dsn] order-daily · team 89 · 2026-10-30 · DRY RUN — nothing written
  moves counted 1 · lost and now claimed 0 · in flight, left to the fold 0
  created · shop 3 · warehouse 13 · user 1: unchanged
    column                             before          after
    order_count                             1              1
    total                              25.836         25.836
    mp_total                          123.333        123.333
  warehouse_fee · shop 3 · warehouse 13 · user 1: row added
    column                             before          after
    order_count                             0              1  ←
    total                                   0         15.000  ←
$ san report refold --report order-daily --team 89 --date 2026-08-14 --dry-run
[explicit --dsn] order-daily · team 89 · 2026-08-14 · DRY RUN — nothing written
  moves counted 2 · lost and now claimed 2 · in flight, left to the fold 0
  created · shop 1 · warehouse 2 · user 0: row added
    column                             before          after
    order_count                             0              2  ←
    total                                   0        100.036  ←
    mp_total                                0         12.333  ←
$ san report refold --report supplier-restock-daily --supplier 2 --date 2026-07-21 --dry-run
[explicit --dsn] supplier-restock-daily · supplier 2 · 2026-07-21 · DRY RUN — nothing written
  events counted 1 · lost and now claimed 0 · in flight, left to the fold 0
  product 1 · team 89 · warehouse 2: unchanged
    column                             before          after
    restock_count                          50             50
    restock_valuation               2.500.000      2.500.000
  product 2 · team 89 · warehouse 2: unchanged
    column                             before          after
    restock_count                          23             23
    restock_valuation                 200.000        200.000
```

The first two are real gaps on the dev data, left as they are: order 6's placement is claimed but its Warehouse Fee row is
missing (the fee row joined the fold on 2026-11-05, after the order), and orders 3–4 were never folded (no claim). A real
run repairs each.

A Penjualan repair (`tools/san/report_test.go`, the test database) — a lost placement priced from inventory's take:

```
[test] supplier-sale-daily · supplier 77 · 2026-02-03 · re-folded
  events counted 1 · lost and now claimed 1 · in flight, left to the fold 0
  product 901 · team 12 · warehouse 5: row added
    column                             before          after
    sales_count                             0              3  ←
    sales_value                             0         45.000  ←
```

| line | means |
| --- | --- |
| `⚠ the lost sales claimed here also count for N other supplier day(s) … Run:` | the lost placements or cancels are claimed now; run each printed command so the other suppliers' days — and a cancel's own day — count them too |

### A team's expense metrics — `expense-daily`

[a-wrong-day-is-refolded-from-the-log](../business/settlement/context_decision.md#a-wrong-day-is-refolded-from-the-log),
backlog #107 ([analytic/expense_metric.md](../acceptances/analytic/expense_metric.md) givens 6–22). The rows of
`expense_metric_daily_reports` written before expense 00009 carry **type 0** — Analytic's *Expenses* counts them in their
group and the total, in no type field. This re-fold gives a team's day its types: expense_service's `MetricDayRefold`
(`expense_v1/metric_refold.go`) reads the team's `expense_records` of the day — the day's expenses by `occurred_at`, the
corrections MADE that day by `created_at` in WIB, as the fold dates them — and rebuilds every row through the fold's own
`metricEntryOf`, so a re-fold equals the fold. A row that matches is left; a different amount is set; a row the records no
longer hold (the untyped row whose expenses now sit under their types) is removed. Write-offs (`STOCK_LOSS`) are not in
this report (Lost stock's, [stock-loss-stays-out-of-analytic-expenses](../business/analytic/rpc_provide_decision.md#stock-loss-stays-out-of-analytic-expenses)).

It takes the report in `SHARE ROW EXCLUSIVE` **before** reading the records: a create or correction that reaches its fold
meanwhile waits for the re-fold to commit, then adds on top of the rebuilt row
(`TestInterleave_MetricDayRefold_AFoldInTheGapWaitsForTheReplace`, raceaudit).

```
[test] expense-daily · team 390 · 2026-11-10 · DRY RUN — nothing written
  expense records counted 1
  kind 2 · flow 0 · type 0 · shop 0 · user 61: row removed — its records now sit under their types, or hold nothing there
    column                             before          after
    amount                            600.000              0  ←
  kind 2 · flow 0 · type 4 · shop 0 · user 61: row added
    column                             before          after
    amount                                  0        600.000  ←
```

(`TestReportRefold_ExpenseDailyGivesOldRowsTheirTypes`, the test database: a payroll row from before the types.) A day
already right prints each row `unchanged`; a day with no record and no row, `nothing to do`.

### Errors you should expect

| Error | Cause |
| --- | --- |
| `the re-fold rebuilds settlement-shop-daily, settlement-user-daily, order-daily, supplier-restock-daily, supplier-sale-daily, expense-daily` | another `--report` |
| `expense-daily re-folds one team: a team id is required` | `expense-daily` with no `--team` |
| `--report order-daily re-folds one seller team: give --team, not --shop` (and every report's mirror) | another report's scope flag |
| `order-daily re-folds one seller team: a team id is required` | `order-daily` with no `--team` |
| `a supplier re-fold names one supplier: a supplier id is required` | a supplier report with no `--supplier` |
| `a replay holds the fold's lock (process_event_lock) — run the re-fold after it` (supplier) | supplier's `AnalyticReplayCompute` is running — `supplier-restock-daily` only |
| `settlement-shop-daily re-folds one shop: a shop id is required` | the shop report with no `--shop` (or `--shop 0`) |
| `settlement-user-daily re-folds one person: a user id is required` | the person report with no `--user` |
| `--report settlement-shop-daily re-folds one shop: give --shop, not --user` (and the person report's mirror) | both scopes, or the other report's flag |
| `date must be YYYY-MM-DD` | `--date` is not a day |
| `a replay holds the fold's lock (process_event_lock) — run the re-fold after it` | `AnalyticReplayCompute` is running. Wait for it (the lease is a minute) and run again |
| `settlement re-fold: log row N has settlement_type "x", which has no report column` | a type the fold cannot file either — the fold dead-letters the same row |

---

## `pubsub ensure`

```sh
# dev, against the local emulator — dev run, dev setup and the e2e setup run this for you
go run ./tools/san pubsub ensure --project warehouse-dev --emulator

# production: the grants need the NUMERIC project id, and push needs the base URL
go run ./tools/san pubsub ensure --project warehouse-prod --project-number 123456789012   --push-base-url https://api.example.com
```

**Nothing creates topics or subscriptions except this command.** No service checks its setup at
startup ([services-do-not-verify-setup-at-boot](../technical/event_architecture/context_decision.md#services-do-not-verify-setup-at-boot)),
which is what keeps admin permissions out of the server — and the trade it accepts: a push route whose
subscription nobody created receives nothing and says nothing.

**It ENSURES, so run it as often as you like** — creating what is missing, updating what may change, and
REFUSING what Pub/Sub cannot change. It never deletes
([setup-ensures-safe-defaults-never-deletes](../technical/event_architecture/context_decision.md#setup-ensures-safe-defaults-never-deletes)).

**An unchanged subscription gets no write.** Only the settings that DIFFER go in the update. It used to send
all five every run, and the emulator refuses any update naming `expiration_policy` — so every SECOND run
failed, which is exactly what `dev run` and the e2e setup do on each start.

**The topics come from the PROTO**, not from a list here: every variant of `warehouse.events.v1.Event`
declares its own topic, and the command walks the descriptor. Add a variant, re-run, and its topic
exists — there is no list to forget.

| flag | |
| --- | --- |
| `--project` | required — the GCP project id, or any stable id against the emulator |
| `--emulator` | talk to the local emulator (`PUBSUB_EMULATOR_HOST`, default `localhost:8085`) |
| `--push-base-url` | base URL for PUSH subscriptions. Omit for pull |
| `--project-number` | the NUMERIC project id, which names the Pub/Sub service agent the dead-letter grants go to. Omit against the emulator, which has no IAM |
| `--topics-only` | stop after the topics, their DLQs and the triage subscriptions |

```mermaid
sequenceDiagram
    participant P as the proto
    participant S as san pubsub ensure
    participant G as Pub/Sub
    S->>P: walk every Event variant
    P-->>S: order-placed, order-cancelled, settlement-log-posted
    S->>G: topic + 31-day retention
    S->>G: topic.dlq
    S->>G: topic.dlq.triage — never expires
    S->>G: each declared subscription, every default
    G-->>S: one already exists and its filter differs
    S-->>S: REFUSE, naming the subscription and the field
```

**The subscriptions it declares** (`declaredSubscriptions` in `tools/san/pubsub.go`, each mirroring a
constant beside the handler that serves it):

| id | topic | consumer |
| --- | --- | --- |
| `liability-order-placed` | `order-placed` | liability charges an order's fees |
| `liability-order-cancelled` | `order-cancelled` | liability reverses them |
| `settlement-order-placed` | `order-placed` | settlement opens the order's account — its `initial_total` ([settlement-opens-the-sale-from-the-order-event](../business/settlement/context_decision.md#settlement-opens-the-sale-from-the-order-event)) — push route `/event/settlement-order-placed/push` |
| `settlement-order-cancelled` | `order-cancelled` | settlement cancels that sale — its `initial_total_cancel` — push route `/event/settlement-order-cancelled/push` |
| `settlement-fold` | `settlement-log-posted` | settlement's reports fold — push route `/event/settlement-fold/push` |
| `financial-account-withdrawal` | `settlement-log-posted` | a shop's withdrawals post into its financial account — push route `/event/financial-account-withdrawal/push` |
| `supplier-fold` | `restock-accepted` | a supplier's figures fold — push route `/event/supplier-fold/push` ([the-report-is-processed-like-settlement](../business/supplier/context_decision.md#the-report-is-processed-like-settlement)) |
| `supplier-count-corrected` | `restock-received-count-corrected` | the same fold, from a received-count correction, on its own day — push route `/event/supplier-count-corrected/push` ([a-received-count-correction-counts-on-its-own-day](../business/inventory/adjustment_decision.md#a-received-count-correction-counts-on-its-own-day)) |
| `supplier-order-placed` | `order-placed` | Penjualan — the sales fold adds an order's sale of each supplier's goods on its Jakarta day ([penjualan-is-the-selling-value-on-the-order-day](../technical/frontend/suppliers_decision.md#penjualan-is-the-selling-value-on-the-order-day)) — push route `/event/supplier-order-placed/push`. Not seeked by any replay |
| `supplier-order-cancelled` | `order-cancelled` | Penjualan — the same fold takes the sale back on the cancel's own day — push route `/event/supplier-order-cancelled/push` |
| `liability-restock-accepted` | `restock-accepted` | the selling team owes the warehouse the courier's charge at a restock's door, posted once per restock ([balance-posts-the-couriers-debt-from-the-event](../business/inventory/restock_decision.md#balance-posts-the-couriers-debt-from-the-event)) — push route `/event/liability-restock-accepted/push` |
| `liability-order-return-accepted` | `order-return-accepted` | the selling team owes the warehouse the courier's charge at a return's door, posted once per order as a `return_incidental_fee` ([a-return-may-carry-the-couriers-ask](../business/balance/context_decision.md#a-return-may-carry-the-couriers-ask)) — push route `/event/liability-order-return-accepted/push` |
| `selling-order-fold-return-accepted` | `order-return-accepted` | the order metrics count Return Arrived from the warehouse's accept ([the-accept-is-the-status-return-completed](../business/order/context_decision.md#the-accept-is-the-status-return-completed)) — push route `/event/selling-order-fold-return-accepted/push` |
| `selling-order-fold-shop-changed` | `order-shop-changed` | the order metrics count a fix of an order's shop on the day of the fix — every metric the order had counted, −1 under the old shop and +1 under the new ([an-orders-shop-is-fixed-and-counted-on-the-day](../business/order/context_decision.md#an-orders-shop-is-fixed-and-counted-on-the-day)) — push route `/event/selling-order-fold-shop-changed/push` |
| `settlement-order-shop-changed` | `order-shop-changed` | settlement moves the fixed order's account to its new shop — the account's shop, and a pair of rows per settlement type out of the old shop and into the new — so the new shop's statement imports ([an-orders-shop-is-fixed-and-counted-on-the-day](../business/order/context_decision.md#an-orders-shop-is-fixed-and-counted-on-the-day)) — push route `/event/settlement-order-shop-changed/push` |
| `selling-member-removed` | `member-removed` | a person removed from a team loses their grants on its shops ([removing-a-member-drops-their-shop-access](../business/user/context_decision.md#removing-a-member-drops-their-shop-access)) — push route `/event/selling-member-removed/push` |
| `financial-account-team-payment` | `liability-payment-accepted` | an accepted team payment posts out of the payer's account and into the creditor's ([a-team-payment-posts-on-accept](../business/financial_account/context_decision.md#a-team-payment-posts-on-accept)) — push route `/event/financial-account-team-payment/push` |
| `financial-account-restock-created` | `restock-created` | a restock's payment, goods plus shipping, out of the account it names ([a-created-restock-tells-the-financial-account](../business/inventory/restock_decision.md#a-created-restock-tells-the-financial-account)) — push route `/event/financial-account-restock-created/push` |
| `financial-account-restock-updated` | `restock-updated` | an edit's difference, or the whole payment moved to another account ([an-edit-sends-the-difference](../business/inventory/restock_decision.md#an-edit-sends-the-difference), [an-edit-may-move-the-payment-to-another-account](../business/inventory/restock_decision.md#an-edit-may-move-the-payment-to-another-account)) — push route `/event/financial-account-restock-updated/push` |
| `financial-account-restock-cancelled` | `restock-cancelled` | the refund when the money came back ([a-restock-names-its-paying-account](../business/inventory/restock_decision.md#a-restock-names-its-paying-account)) — push route `/event/financial-account-restock-cancelled/push` |
| `financial-account-restock-refunded` | `restock-refunded` | a restock REFUND resolution's money INTO the account it names (backlog #101, [a-restock-problem-is-settled-by-resolution-rows](../business/inventory/restock_decision.md#a-restock-problem-is-settled-by-resolution-rows)) — push route `/event/financial-account-restock-refunded/push` |
| `financial-account-expense-created` | `expense-created` | an expense out of the account that paid it — `ads_expense` for an ADS expense, `expense` for the rest; nothing for a STOCK_LOSS or an expense with no account ([an-expense-must-name-the-account-that-paid](../business/financial_account/context_decision.md#an-expense-must-name-the-account-that-paid), [ads-expense-joins-the-types](../business/financial_account/context_decision.md#ads-expense-joins-the-types)) — push route `/event/financial-account-expense-created/push` |
| `expense-financial-account-capital-recorded` | `financial-account-capital-recorded` | a Setor / Tarik Modal made on the account page — a SELLING team's recorded on Biaya as the same one record, Setoran modal / Prive; a warehouse team's dropped ([prive-and-deposit-on-pengeluaran-are-the-accounts-capital](../business/financial_account/context_decision.md#prive-and-deposit-on-pengeluaran-are-the-accounts-capital)) — push route `/event/expense-financial-account-capital-recorded/push` |
| `financial-account-expense-adjusted` | `expense-adjusted` | an expense's correction — its signed difference on the ORIGINAL expense's account, a cancel giving the net back ([a-correction-follows-the-expenses-account](../business/financial_account/context_decision.md#a-correction-follows-the-expenses-account)) — push route `/event/financial-account-expense-adjusted/push` |
| `liability-warehouse-transfer-accepted` | `warehouse-transfer-accepted` | the selling team owes the receiving warehouse the courier's charge at its door, posted once per transfer as a `transfer_fee` ([a-transfer-charge-is-a-transfer-fee](../business/balance/context_decision.md#a-transfer-charge-is-a-transfer-fee)) — push route `/event/liability-warehouse-transfer-accepted/push` |
| `financial-account-warehouse-transfer-created` | `warehouse-transfer-created` | a warehouse transfer's shipping cost, as `expense`, out of the account it names ([a-transfers-shipping-posts-as-an-expense](../business/financial_account/context_decision.md#a-transfers-shipping-posts-as-an-expense)) — push route `/event/financial-account-warehouse-transfer-created/push` |
| `financial-account-warehouse-transfer-updated` | `warehouse-transfer-updated` | a cost edit's difference, or the whole cost moved to another account ([the-shipping-expense-reaches-the-account-by-event](../business/inventory/warehouse_transfer_decision.md#the-shipping-expense-reaches-the-account-by-event)) — push route `/event/financial-account-warehouse-transfer-updated/push` |
| `financial-account-warehouse-transfer-cancelled` | `warehouse-transfer-cancelled` | the refund of whatever was posted for the trip — push route `/event/financial-account-warehouse-transfer-cancelled/push` |
| `financial-account-custom-shipment-created` | `custom-shipment-created` | a *Kami bayar* custom shipment's courier cost, as `expense`, out of the team's account it names ([the-courier-is-paid-by-the-team-or-by-the-warehouse](../business/custom_shipments/context_decision.md#the-courier-is-paid-by-the-team-or-by-the-warehouse)) — push route `/event/financial-account-custom-shipment-created/push` |
| `financial-account-custom-shipment-cost-updated` | `custom-shipment-cost-updated` | *Ubah Ongkir*'s difference, or the whole cost moved to another account — push route `/event/financial-account-custom-shipment-cost-updated/push` |
| `financial-account-custom-shipment-cancelled` | `custom-shipment-cancelled` | the refund of whatever was posted for the parcel's courier — push route `/event/financial-account-custom-shipment-cancelled/push` |
| `liability-custom-shipment-handed-over` | `custom-shipment-handed-over` | a *Gudang bayar* parcel: the selling team owes the warehouse it shipped from what it paid the courier, posted once per parcel as a `custom_shipment_fee` — push route `/event/liability-custom-shipment-handed-over/push` |
| `liability-custom-shipment-received` | `custom-shipment-received` | an INBOUND parcel's courier charge at the door, final at its Terima (backlog #101): the selling team owes the warehouse it came to, a `custom_shipment_fee` once per parcel — push route `/event/liability-custom-shipment-received/push` |
| `inventory-tx-cancel` | `inventory-tx-cancel` | inventory releases the stock take of an order create that failed after it, by the order's key — the backup of the order's direct release ([the-compensation-event-is-inventory-tx-cancel](../business/order/context_decision.md#the-compensation-event-is-inventory-tx-cancel), [the-release-is-direct-then-the-event](../business/order/context_decision.md#the-release-is-direct-then-the-event)). A cancel that meets a stock count is NACKed on purpose and redelivered until the count ends, so its dead-letter holds the ones that outlasted the retry limit — give them back with [`pubsub releases replay`](#pubsub-releases) ([a-stuck-release-is-replayed-by-san](../business/order/context_decision.md#a-stuck-release-is-replayed-by-san), [a-cancel-still-meets-the-count-first](../business/order/context_decision.md#a-cancel-still-meets-the-count-first)) — push route `/event/inventory-tx-cancel/push` |
| `inventory-order-cancelled` | `order-cancelled` | inventory releases a cancelled order's stock take by the order's key — the cancel no longer releases inside its own flow ([inventory-returns-stock-on-order-cancelled](../business/order/context_decision.md#inventory-returns-stock-on-order-cancelled), [every-release-goes-by-the-key](../business/order/context_decision.md#every-release-goes-by-the-key)). A release that meets a stock count (a cancel that slipped past the order's count check) is NACKed on purpose and redelivered until the count ends; the dead-letter holds the ones that outlasted the retry limit — give them back with [`pubsub releases replay`](#pubsub-releases) once the count is over, which leaves the other consumers' dead-letters on the same `.dlq` alone ([a-stuck-release-is-replayed-by-san](../business/order/context_decision.md#a-stuck-release-is-replayed-by-san), [a-cancel-still-meets-the-count-first](../business/order/context_decision.md#a-cancel-still-meets-the-count-first)) — push route `/event/inventory-order-cancelled/push` |
| `inventory-order-moved` | `order-status-changed` | inventory keeps a RETURN ON THE WAY for Analytic's Ongoing Stock: a move into `return` marks the order's row (its take and the selling team's return warehouse, named by the event), `return → lost` ends it, every other move is ACKed and writes nothing ([analytic-gains-an-assets-category](../business/analytic/rpc_provide_decision.md#analytic-gains-an-assets-category)) — push route `/event/inventory-order-moved/push` |
| `inventory-order-return-accepted` | `order-return-accepted` | the same row ended by the return warehouse's accept — push route `/event/inventory-order-return-accepted/push` |
| `notification-restock-created` | `restock-created` | notification_service: the restock's warehouse is told a box is on its way — one item, the selling team as its actor ([the-bell-is-a-teams-notification-feed](../business/notification/context_decision.md#the-bell-is-a-teams-notification-feed), its ⚠ topic → team table; backlog #331 P1b — the 14 topics that notify nobody have none) — push route `/event/notification-restock-created/push` |
| `notification-restock-cancelled` | `restock-cancelled` | notification_service: the restock's warehouse — read from the restock, the event names none — is told it is called off — push route `/event/notification-restock-cancelled/push` |
| `notification-restock-accepted` | `restock-accepted` | notification_service: the selling team is told its goods were counted in, the warehouse as its actor — push route `/event/notification-restock-accepted/push` |
| `notification-restock-received-count-corrected` | `restock-received-count-corrected` | notification_service: the selling team is told the count it was given changed — push route `/event/notification-restock-received-count-corrected/push` |
| `notification-warehouse-transfer-created` | `warehouse-transfer-created` | notification_service: warehouse A AND warehouse B are told — one item each, each naming the other — push route `/event/notification-warehouse-transfer-created/push` |
| `notification-warehouse-transfer-cancelled` | `warehouse-transfer-cancelled` | notification_service: A and B — read from the transfer, the event names neither — are told the move is off — push route `/event/notification-warehouse-transfer-cancelled/push` |
| `notification-warehouse-transfer-accepted` | `warehouse-transfer-accepted` | notification_service: the selling team is told its goods arrived at B, B as its actor, naming A — push route `/event/notification-warehouse-transfer-accepted/push` |
| `notification-custom-shipment-created` | `custom-shipment-created` | notification_service: the warehouse it ships from is told of a parcel to send — push route `/event/notification-custom-shipment-created/push` |
| `notification-custom-shipment-cancelled` | `custom-shipment-cancelled` | notification_service: that warehouse is told the parcel is off — push route `/event/notification-custom-shipment-cancelled/push` |
| `notification-custom-shipment-handed-over` | `custom-shipment-handed-over` | notification_service: the selling team is told its parcel left with the courier — push route `/event/notification-custom-shipment-handed-over/push` |
| `notification-custom-shipment-received` | `custom-shipment-received` | notification_service: the selling team is told an inbound parcel (a supplier's reship) was counted in — push route `/event/notification-custom-shipment-received/push` |
| `notification-order-return-accepted` | `order-return-accepted` | notification_service: the selling team is told its returned parcel is back in stock — push route `/event/notification-order-return-accepted/push` |
| `notification-liability-payment-accepted` | `liability-payment-accepted` | notification_service: the payer team is told the creditor confirmed its payment — push route `/event/notification-liability-payment-accepted/push` |

⚠ **`settlement-fold` and `supplier-fold` (with `supplier-count-corrected`) are SEEKED by their service's `AnalyticReplayCompute`**, which reaches back as far as the topic's
31-day retention. The replay reads that reach from Pub/Sub itself, so a topic created by anything other
than this command — with a shorter retention — shortens the replay rather than breaking it.

**What every subscription gets, and why each one matters:**

| default | what its absence does, silently |
| --- | --- |
| dead-letter policy → `<topic>.dlq`, 5 attempts | a failing message redelivers forever, and every delivery attempt reads 0 |
| the two IAM grants | without them nothing dead-letters and no error says so |
| `expiration_policy` with no TTL | deleted after 31 idle days — quiet exactly when things are healthy |
| `enable_message_ordering` on | fixed at creation. Off, adding an ordering key later means recreating every subscription |
| retry backoff 10s → 600s | unset, Pub/Sub retries "as soon as possible": a 30-second outage burns all five attempts |
| push ack deadline 60s | it is also the HTTP timeout, and the default is 10 — a slower fold is cancelled and dead-lettered |
| a filter on `event_type` | a variant this consumer has not regenerated arrives as a recorded rejection. ⚠ IMMUTABLE — it cannot be added later |

**Errors it can return:**

| | |
| --- | --- |
| `subscription %q names topic %q, which no event variant declares` | a typo. Creating it would be silence that looks like health |
| `... Pub/Sub cannot change it, and this tool never deletes` | the topic, filter or ordering of an existing subscription moved. Declare a NEW id and retire the old one once it is drained |
| `⚠ not declared here, left alone: ...` | not an error. A subscription nobody here declares — usually someone else's consumer, or a rename mid-flight |

---

## `pubsub redrive`

```sh
go run ./tools/san pubsub redrive --project warehouse-dev --topic order-placed --emulator
```

Pulls everything from `<topic>.dlq.triage`, re-publishes it to `<topic>` unchanged, and acks it. It
stops after 15 seconds of quiet — Pub/Sub has no "is it empty".

**Run it once the cause is FIXED, and never on a schedule.** A message that still fails would loop back
into the DLQ and out again forever. Running it twice is safe: every consumer claims on `event_id`, so
anything that did get through the first time is a duplicate the second.

⚠ **What reaches a DLQ is a message whose HANDLER kept failing** — five attempts. A message that could
not be decoded never gets there: the receiver records it and acks
([reject-never-nacks](../../guidelines/architectures/event_library.md#reject-never-nacks)), so redrive
is not where you look for those.

## `pubsub drop-backlog`

```sh
go run ./tools/san pubsub --project warehouse-e2e-w1 --emulator drop-backlog
```

**The emulator only** (it refuses without `--emulator`): deletes EVERY subscription of the project — push and pull, the `.dlq.triage` ones too — with every message they had not delivered, then EVERY topic of the project (the DLQs too) with the history it retains. `pubsub ensure` makes both again, empty; a subscription made on a topic made anew receives only what is published after it. A whole e2e project (78 subscriptions, 54 topics) drops in ~0.3 s.

```mermaid
sequenceDiagram
    participant R as san (runPlaywrightBatch)
    participant E as emulator — the batch's project
    participant P as Playwright (e2e/global-setup.ts)
    R->>E: delete every subscription, then every topic
    R->>P: run the batch
    P->>E: pubsub ensure — topics and subscriptions made again, empty
    P->>E: the tests publish, and receive only their own events
    P-->>R: the batch ends (passed, failed or stopped)
    R->>E: delete every subscription, then every topic, again
```

| Error | |
| --- | --- |
| *drop-backlog … runs against the emulator only (--emulator)* | without `--emulator` — real Pub/Sub is never touched |
| *listing the subscriptions / topics of `<project>`*, *deleting `<name>`* | the emulator refused a call; what was deleted before it stays deleted, and a second run finishes the rest |

⚠ **Why the topics too?** `pubsub ensure` gives every topic 31 days of retention ([no-archive-events-live-31-days](../technical/event_architecture/context_decision.md#no-archive-events-live-31-days)), and on the emulator a subscription MADE on a topic that retains messages — a new name, or a deleted one's made again — is handed every message the topic still holds, acked ones included (real Pub/Sub starts a new subscription at its making). The first version deleted only the subscriptions, and its gate run on the e2e PC (runs/20261209-192541) replayed each worker's whole history into the next batch: ~600 old events in 6 s into a fresh API, `too many clients already`, 41 of 48 batches stopped before their first test. Pinned by `TestDropEventBacklogDeliversNothingTheTopicsHeld`, on the topics `pubsub ensure` itself makes.

**Why it exists (backlog #338).** The emulator keeps each subscription's undelivered messages in memory and keeps PUSHING them, with back-off, to the subscription's URL for as long as the container is up. An e2e worker's project outlives every batch's database, so the next batch's server — on a fresh clone — was handed the events an earlier database published (#331's first run on the e2e PC wrote 99+ notifications of transfers made three hours before), and between runs the retries go to API ports nobody listens on. Measured on this machine (2026-12-09): 4,000 messages on a probe project pushing to a closed port held the emulator at **~10.5 cores** (1,034–1,068 % over 10 samples); 20 s after `drop-backlog` it was back at its idle 0.3–0.7 cores, and its threads at their idle count within a minute.

**Every e2e batch does it itself.** `runPlaywrightBatch` (`tools/san/test_runner.go`) drops the batch's own project (`E2E_PUBSUB_PROJECT`, else `warehouse-e2e` — what `frontend/e2e/env.ts` reads) **before** Playwright starts — so the first batch of a run is the run's start — and **after** it ends (also when the batch failed or the run was stopped: that drop runs on a context the stop does not cancel), when no server of that project is up, so no event of a batch is lost. `e2e/global-setup.ts`'s `pubsub ensure` (the first thing every Playwright run does after checking the emulator) makes the topics and subscriptions again before any test publishes — nothing publishes before it: an event is sent only from a request, and no test has run yet. Each drop is ~0.3 s, and ensure making them anew well under a second: about a second a batch. The batch log ends with one `events:` line for each (a `⚠ events:` line when the emulator did not answer — the batch goes on, and global-setup names the fix). Only projects starting `warehouse-e2e` are dropped, never `warehouse-dev`, whose backlog is the dev database's own events.

⚠ **Why not a seek to now?** The emulator answers `Seek` with *Unimplemented* (`gcr.io/google.com/cloudsdktool/google-cloud-cli:emulators`, 2026-12-09); deleting the subscriptions and topics is its equivalent there. Real Pub/Sub is never touched: setup there never deletes ([`pubsub ensure`](#pubsub-ensure)).

## `pubsub releases`

```sh
# what is stuck — touches nothing
go run ./tools/san pubsub --project warehouse-dev --emulator releases list
# what a replay would give back — touches nothing
go run ./tools/san pubsub --project warehouse-dev --emulator releases replay --dry-run
# give it back: asks Local/Production (or takes --dsn), then releases through inventory's own listener
go run ./tools/san pubsub --project warehouse-dev --emulator releases replay
```

A **stuck release** is a stock release that kept failing and was dead-lettered, so the stock stays taken
([a-stuck-release-is-replayed-by-san](../business/order/context_decision.md#a-stuck-release-is-replayed-by-san)).
Inventory gives an order's stock back from two events — `InventoryTxCancel` (a create that failed after its take) and
`OrderCancelled` (a cancelled order) — and a release that meets a stock count past the retry limit, or a database outage
longer than the backoff, ends in `inventory-tx-cancel.dlq` / `order-cancelled.dlq`. This command reads both triage
subscriptions and gives those releases back.

| Flag | |
| --- | --- |
| `--project`, `--emulator` | on `pubsub`, as for every `pubsub` command |
| `--quiet` | stop reading a dead-letter after this long with no NEW message (default `5s`) — Pub/Sub has no "is it empty" |
| `--dry-run` (`replay`) | print what would be replayed; release nothing, remove nothing, ask for no database |
| `--dsn` (root) | the database `replay` writes to; without it the Local/Production prompt (`san_dbtarget`) |

**The replay calls INVENTORY'S OWN LISTENER in-process** — `inventory_service.NewInventoryPushHandler`, the handler behind
`/event/inventory-tx-cancel/push` and `/event/inventory-order-cancelled/push` — so a replay is judged exactly as the
delivery that failed (HARD RULE 3b: a command calls the handler, never a hand-written UPDATE).

- **Safe to run twice.** The release goes by the order's key, and a key is released once
  ([a-used-key-is-never-cancelled](../business/order/context_decision.md#a-used-key-is-never-cancelled)): a second replay
  of the same event finds it released (or claimed) and does nothing.
- **Acked only on success.** A message leaves the dead-letter only when the release answered nil; one that still fails
  (the count is still open) is left where it was, said `STILL FAILS`, and the command exits non-zero.
- **Only inventory's dead-letters.** `order-cancelled` has four subscribers sharing one `.dlq`. Pub/Sub stamps each
  dead-letter with `CloudPubSubDeadLetterSourceSubscription` (the short id) and `…SubscriptionProject`; a message from
  settlement, liability or the order fold is **left untouched** for that consumer's own [`pubsub redrive`](#pubsub-redrive).
  A message with no source named was put there by hand and is taken as a release.
- **Not `pubsub redrive`**, which republishes to the SOURCE topic and so redelivers an `OrderCancelled` to every
  subscriber. This command only ever releases stock.

```mermaid
sequenceDiagram
    participant P as operator
    participant S as san pubsub releases
    participant Q as topic.dlq.triage
    participant I as inventory listener, in-process
    P->>S: list, replay --dry-run, or replay
    S->>Q: pull inventory-tx-cancel.dlq.triage, then order-cancelled.dlq.triage
    Q-->>S: each dead-letter once, until quiet
    alt another consumer's dead-letter, or not a release
        S->>Q: NACK - left
    else list or dry-run
        S->>Q: NACK - left, printed
    else replay
        S->>I: the event, as the push route hands it
        alt released, or already released
            I-->>S: nil
            S->>Q: ACK - removed
        else still fails
            I-->>S: the error
            S->>Q: NACK - left, said
        end
    end
```

### Output — a real run against the dev emulator (2026-11-05)

Two releases were made to fail for real: an `InventoryTxCancel` and an `OrderCancelled` published while the dev API
was down, so every push failed and the emulator dead-lettered them after five attempts — the `OrderCancelled` from all
four of its subscribers.

```text
$ go run ./tools/san pubsub --project warehouse-dev --emulator releases list
inventory-tx-cancel.dlq (inventory's inventory-tx-cancel):
  3  InventoryTxCancel key=dev-stuck-tx-1793865195 team=2 warehouse=3 (inventory-tx-cancel:dev-stuck-tx-1793865195) · 0 attempts
order-cancelled.dlq (inventory's inventory-order-cancelled):
  4  dead-lettered by selling-order-fold-cancelled — not a release, left for that consumer's redrive
  7  dead-lettered by liability-order-cancelled — not a release, left for that consumer's redrive
  5  dead-lettered by settlement-order-cancelled — not a release, left for that consumer's redrive
  6  OrderCancelled order=9001 key=dev-stuck-cancel-1793865195 team=2 warehouse=3 (order-cancelled:9001) · 0 attempts
2 stuck releases, nothing replayed; 3 other messages left

$ go run ./tools/san pubsub --project warehouse-dev --emulator releases replay --dry-run
…the same two · would replay — 2 stuck releases, nothing replayed; 3 other messages left

$ go run ./tools/san --dsn "<local>" pubsub --project warehouse-dev --emulator releases replay
replaying into explicit --dsn
inventory-tx-cancel.dlq (inventory's inventory-tx-cancel):
INFO InventoryTxCancel handled idempotency_key=dev-stuck-tx-1793865195 team_id=2 transaction_id=0 released=false
  3  InventoryTxCancel key=dev-stuck-tx-1793865195 … · replayed, removed from the dead-letter
order-cancelled.dlq (inventory's inventory-order-cancelled):
  4  dead-lettered by selling-order-fold-cancelled — not a release, left for that consumer's redrive
  7  dead-lettered by liability-order-cancelled — not a release, left for that consumer's redrive
INFO OrderCancelled handled order_id=9001 idempotency_key=dev-stuck-cancel-1793865195 team_id=2 transaction_id=0 released=false
  6  OrderCancelled order=9001 key=dev-stuck-cancel-1793865195 … · replayed, removed from the dead-letter
  5  dead-lettered by settlement-order-cancelled — not a release, left for that consumer's redrive
2 stuck releases: 2 replayed, 0 still failing; 3 other messages left
```

Both keys had no take behind them (`released=false`, `transaction_id=0`), so inventory **claimed** each with none — a
take arriving late under either key is refused. The same `InventoryTxCancel` put back into the dead-letter by hand and
replayed again was handled once more as a no-op, and inventory still holds ONE claim per key. (`0 attempts` there is
from before the count was read off `CloudPubSubDeadLetterSourceDeliveryCount`; the triage subscription itself never
sets a delivery attempt.)

### Errors you should expect

| Message | Meaning |
| --- | --- |
| `reading <topic>.dlq.triage: … Subscription does not exist` | the topics were never ensured on this broker — run [`pubsub ensure`](#pubsub-ensure) (the emulator forgets them on a restart) |
| `STILL FAILS, left in the dead-letter: … waits for the stock count` | the count holding the rack is still open; finish it, then replay again |
| `N releases still fail — fix the cause … and run again` | the exit error after a replay that left any failure |
| `cannot be decoded … — left` | not an event this build reads; nothing is done with it |

---

## `remote`

Serves this checkout to an **AI coding agent working from somewhere else**: it runs shell commands
in the working tree and **streams the output as it is produced**, so the agent sees a build fail on
line 40 instead of waiting for the whole run to come back at once.

```sh
# from the repo root — serves the current directory on 127.0.0.1:8099
go run ./tools/san remote

# `serve` is the explicit spelling of the same thing
go run ./tools/san remote serve --root . --addr 127.0.0.1:8099
```

It prints a banner and then stays in the foreground:

```
san remote — serving D:\pdcgo\warehouse_revamp
  address    127.0.0.1:8099
  shell      pwsh -NoProfile -NonInteractive -Command
  token      cjcVOGn-sVONkQzIvgVRWzjcMjQl1q_QtJYxzKmZNG0
  expires    2026-09-19T17:06:19+07:00
  stored     D:\pdcgo\warehouse_revamp\.san\remote-token.json
             ↳ REUSED from the store — clients holding it still work

  try it:    go run ./tools/san remote exec -- "go build ./..."
```

> ⚠ **This is not a sandbox.** Whoever holds the token can run whatever you can run — the workspace
> root stops a mistyped path, not a determined caller, because the command itself can `cd` anywhere.
> The protection is the **token** and the **bind address**. Every command that runs is printed on
> your terminal, which is the other half of the deal: you can watch what the agent does.

### The token belongs to the workspace

There is no shared secret and no hand-edited credential. `san remote` generates **256 bits of
randomness**, prints it once, and that token is the only thing that authorizes a caller.

**It is kept, and reused.** The credential lives in `.san/remote-token.json` under the workspace
root, so restarting the server does **not** invalidate it — see
[below](#persistence-and-rotation) for the store, the 30-day deadline and `--new-token`.
`--no-persist-token` goes back to a token that dies with the process.

```mermaid
sequenceDiagram
    actor Op as Operator
    participant CLI as san remote
    participant Store as .san/remote-token.json
    participant Svc as RemoteService
    actor Agent as coding agent

    Op->>CLI: go run ./tools/san remote
    CLI->>Store: read
    alt stored and still valid
        Store-->>CLI: the same token as last run
    else missing, expired or --new-token
        CLI->>CLI: mint 256 random bits, base64url
        CLI->>Store: write 0600, with its expiry
    end
    CLI-->>Op: banner — address, shell, TOKEN, reused or minted
    Op->>Agent: hands over the token, once
    Agent->>Svc: Info + Authorization Bearer token
    Svc-->>Agent: workspace root, shell, expiry
    Agent->>Svc: Exec + Authorization Bearer token
    Note over Svc: token verified BEFORE the first message is read
    Svc-->>Agent: stream of stdout / stderr frames
    Svc-->>Agent: final frame — exit code, timed_out, duration
    Op->>CLI: Ctrl-C, then start it again
    Note over CLI,Agent: same token — the agent's URL still works
```

**Why not the warehouse's own token?** The caller is a program, not a person with roles in a team,
so there is no identity to carry and no role to look up — and minting a fake user would put a shell
behind the credential the login screen also accepts.

It also guards streams the warehouse interceptor cannot. The
[access interceptor](../../backend/services/user_service/access_interceptors/) reads its team scope
from the request **body**, so it authorizes a server stream on its one request and **refuses client
and bidi streams**, which carry many. A bearer token is a **header** — it is there before the first
message — so `remote`'s own interceptor guards unary and every kind of stream alike.

### Persistence and rotation

A fresh token per run is right when the token is pasted into a terminal. It is **wrong when it is
pasted into a settings screen** — and that is the case this server exists to serve: a hosted MCP
connector holds `https://…/mcp/<token>` as configuration, so a token that changed on every restart
would silently break a URL somebody has to go and edit. **So the token persists by default.**

```
  token      aFNbeU7uYEePUxPr8oZnnVh9jm-BcRgvX5k07Z1FMRw
  expires    2026-09-19T17:06:19+07:00
  stored     D:\pdcgo\warehouse_revamp\.san\remote-token.json
             ↳ REUSED from the store — clients holding it still work
```

That second line is the point: `REUSED` versus `minted and stored` answers "do I have to re-paste
this?" without comparing two 43-character strings.

| | |
| --- | --- |
| Where | `.san/remote-token.json` under the **workspace root**, `0600` in a `0700` directory, written atomically. `.gitignore`d |
| What is in it | the token, when it was issued, and **when it expires** — the expiry travels with the value, or nothing can tell a live store from a dead one |
| Move it | `--token-store <path>` / `SAN_REMOTE_TOKEN_STORE`. A relative path resolves against `--root`, not against your shell's directory, so the same workspace means the same token |
| Rotate | `--new-token` mints over the stored one, and says so — after a rotation every client holding the old token must be re-pasted |
| Turn it off | `--no-persist-token` — nothing is read, nothing is written, and the token dies with the process. Pairing it with `--token-store` is refused rather than silently resolved |

**A persisted token gets a 30-day deadline.** A run-lifetime token needs no expiry — Ctrl-C *is* the
expiry — but a stored one has none, and without a TTL the default would leave a permanent shell
credential in a file. `--token-ttl` overrides it. The stored deadline is **absolute**: reusing a
token keeps the expiry it was written with, because re-stamping it as `now + ttl` on each start
would mean a server restarted daily carried one token forever.

When the deadline passes, the next start mints a new token **and says why** on the banner, so a URL
that stopped working has an explanation on screen.

```mermaid
flowchart TD
    S["san remote"] --> T{"--token given?"}
    T -->|yes| U["use it — the store is neither read nor written"]
    T -->|no| P{"--no-persist-token?"}
    P -->|yes| E["mint for this run only — dies with the process"]
    P -->|no| N{"--new-token?"}
    N -->|yes| M["mint, store, warn: re-paste your clients"]
    N -->|no| L{"store readable and still valid?"}
    L -->|yes| R["REUSE it — the URL an agent holds still works"]
    L -->|expired| M2["mint, store, say the old one expired"]
    L -->|missing| M3["mint and store — the first run here"]
    L -->|unreadable| M4["mint, replace it, say so — never a failed startup"]
```

⚠ **`--token-file` is a different thing**: a bare token written out for a supervisor to read,
rewritten every run, never read back. The store carries the expiry and *is* read back.

The client commands (`remote exec`, `remote get`, `remote put`) read the store too, so `--token` is
optional locally:

```sh
go run ./tools/san remote exec -- "go build ./..."     # finds .san/remote-token.json itself
```

### Flags

| Flag | Env | Default | Notes |
| --- | --- | --- | --- |
| `--addr` | | `127.0.0.1:8099` | Anything that is not loopback prints a loud warning |
| `--root` | | the current directory | The workspace. Every `working_dir` resolves inside it |
| `--shell` | | `sh -c`, or PowerShell on Windows | e.g. `"bash -lc"`. Split on spaces |
| `--token` | `SAN_REMOTE_TOKEN` | *minted* | Supply your own instead of minting one |
| `--token-file` | | | Also write the token here, `0600`. Write-only — the [store](#persistence-and-rotation) is the one that is read back |
| `--token-store` | `SAN_REMOTE_TOKEN_STORE` | `.san/remote-token.json` | Where the token is [kept between runs](#persistence-and-rotation); relative to `--root` |
| `--no-persist-token` | | off | Do not keep it — mint for this run only, dying with the process |
| `--new-token` | | off | Mint over the stored token — the rotation |
| `--token-ttl` | | **30d**, or *none* under `--no-persist-token` | Expire the token |
| `--exec-timeout` | | `10m` | Used when a request does not name one |
| `--max-exec-timeout` | | `1h` | The ceiling. A request asking for more is **capped, not refused** |
| `--mcp-path` | | `/mcp` | Where the [MCP endpoint](#remote-mcp) is mounted. Shared by `san remote` and `san remote mcp` |
| `--no-mcp` | | off | Serve the Connect RPCs only |
| `--public-url` | `SAN_REMOTE_PUBLIC_URL` | | The tunnel's URL. **Required when tunnelling** — without it MCP answers 403 to everything |

### The contract

[`proto/san/remote/v1/remote.proto`](../../proto/san/remote/v1/remote.proto) — package
`san.remote.v1`, deliberately **not** under `warehouse/`: it is a tool contract, and nothing the
warehouse serves belongs in it.

| RPC | |
| --- | --- |
| `Info` | The handshake — workspace root, the shell your command will be parsed by, when the token dies. Also the cheapest possible token check |
| `Exec` | Runs one command, `returns (stream ExecResponse)` |
| `FileRead` | One file, byte for byte |
| `FileWrite` | Replaces one file with exactly the bytes given |

`ExecResponse` follows [the long-running-task guideline](../../guidelines/code-implementation-guideline.md):
every frame carries a `message`, and the server's own narration is logged through `slog` bound to
the stream.

| Field | |
| --- | --- |
| `message` | The text of this frame. Forced to valid UTF-8 — proto3 strings must be, and command output is under no such obligation |
| `stream` | `STDOUT` / `STDERR` / `SYSTEM`. SYSTEM is the server talking about the run, not the command talking |
| `result` | **Final frame only** — `exit_code`, `timed_out`, `duration_ms`. Its arrival is how a caller knows the run is over rather than merely quiet |

**A non-zero exit is a RESULT, not an RPC error.** The run happened, and the output of a failing
command is the output a caller most needs. An error comes back only when *nothing ran* — a
`working_dir` outside the root (`invalid_argument`), a shell that will not start (`internal`), a bad
token (`unauthenticated`).

### Files: why `Exec` is not enough

An agent could in principle do everything through the shell. It should not do **files** that way,
and both RPCs exist for one reason: **a shell is a parser, and content is not a program.**

```mermaid
flowchart LR
    A["agent has source containing<br/>a dollar sign and a backtick"] --> B{how does it get there?}
    B -->|"Exec plus a heredoc"| C["a shell PARSES it first"]
    C --> D["the variable is interpolated,<br/>the backtick is eaten,<br/>the line endings are rewritten"]
    D --> E["a file that is not what was sent"]
    B -->|FileWrite| F["the bytes go straight to disk"]
    F --> G["byte-identical"]
```

The same applies coming back: `Exec("cat x.go")` hands the bytes to a program with opinions about
encoding, and on Windows redirection re-encodes on the way past. `FileRead` returns `bytes`, not
`string`, so a fixture, an image, or a file mid-edit survives too — proto3 would reject a `string`
that is not valid UTF-8.

| | |
| --- | --- |
| **Both cap at 8MB** | These move *source*. A file bigger than that is an artefact or a dump, and the error says to use `Exec` and a shell for it |
| **A write REPLACES** | No append, no partial write — a half-applied edit is the failure worth designing out |
| **A write is ATOMIC** | Written to a temp file beside the target and renamed into place. A connection dropped mid-write leaves the **original** intact, not a truncated file — an agent whose network blipped would otherwise corrupt a source file and not find out until the next build |
| **`create_dirs` is off by default** | So a typo in a path fails loudly instead of quietly creating a tree nobody asked for |
| **`replaced` comes back** | The cheapest way for an agent to notice it clobbered something it did not mean to |
| **Same containment as `working_dir`** | One `contain()` shared by every RPC that takes a path — a rule tightened for one cannot be looser for another |

Error codes are the ones an agent can act on, and they are deliberately distinct:

| Code | Means |
| --- | --- |
| `not_found` | The file is not there — *create it* |
| `invalid_argument` | **The caller built the path wrong** — outside the root, absolute, or a directory |
| `permission_denied` | Stop and tell the operator |
| `resource_exhausted` | Over the 8MB cap |
| `internal` | A real filesystem failure. Never a path mistake — an agent that saw `invalid_argument` here would go off rewriting a path that was fine |

---

### What a run actually does

```mermaid
flowchart TD
    A[Exec request] --> B{token valid?}
    B -->|no| Z1[unauthenticated]
    B -->|yes| C{protovalidate}
    C -->|fails| Z2[invalid_argument — the PROTO's rule, not a hand-written if]
    C -->|passes| D{working_dir inside the root?}
    D -->|no| Z2
    D -->|yes| E[audit line on the operator's terminal]
    E --> F[start the shell in its own process group]
    F --> G[stdout and stderr pumped as bytes arrive]
    G --> H{how did it end?}
    H -->|exited| I[final frame — exit code]
    H -->|timeout| J[kill the whole process TREE]
    H -->|caller hung up| K[kill the tree, return canceled]
    J --> I
```

Three things in there are not obvious and each exists because the naive version is wrong:

| | |
| --- | --- |
| **The process TREE is killed, not the shell** | `sh -c "go build ./..."` is a shell whose *child* does the work. Killing the shell alone leaves the compiler running with nothing left to report to. Unix uses a process group, Windows `taskkill /T` |
| **Output is read in fixed-size chunks, not lines** | A `bufio.Scanner` waits for a newline, so a progress bar or a prompt would look frozen until the command finished. A rune the read cut in half is held back for the next one |
| **The deadline hangs off the REQUEST context** | So the command dies both when it overruns *and* when the caller hangs up. An agent that crashes mid-build does not leave the build running |

### Errors you should expect

| Message | Cause |
| --- | --- |
| `unauthenticated: remote: invalid token` | Wrong token, or none. Deliberately the same code for missing, wrong and expired |
| `invalid_argument: working_dir escapes the workspace root: "../.."` | A path climbing out of `--root` |
| `invalid_argument: … command: value length must be at least 1` | The **proto's** `min_len`, applied by the validation interceptor |
| `internal: exec: "sh": executable file not found` | `--shell` names something that is not installed |

---

## `remote mcp`

The Connect RPCs above are for a client **we write**. The MCP endpoint is for the clients we
**don't**: Claude on the web, a browser agent, somebody else's harness. None of those will grow a
hand-written client for a proto contract that lives in this repo — but all of them speak MCP, so
the same four capabilities become reachable with **no code on the far side**.

```sh
# the tunnelled case — MCP and NOTHING else, which is all a hosted agent can use
go run ./tools/san remote mcp --public-url https://devel.example.com

# both faces on one port, for a local agent that also wants the RPCs
go run ./tools/san remote
```

**Which command, and why it matters:**

| | Serves | For |
| --- | --- | --- |
| `san remote mcp` | MCP only — no RPCs, no gRPC reflection | The tunnelled case. That address is deliberately reachable from the internet, and a second unused surface on it is a second surface to get wrong |
| `san remote` | **both**, on one port | A local agent, one server, one tunnel |
| `san remote --no-mcp` | the RPCs only | The mirror image |

MCP is mounted at `/mcp` (`--mcp-path`) either way.

```mermaid
flowchart TB
    subgraph outside["outside — clients we did not write"]
        W["Claude Web"]
        B["Claude Browser"]
        A["other AI agent"]
    end

    URI["https://devel.example.com/mcp"]

    subgraph local["the operator's machine"]
        T["tunnel daemon — cloudflared, ngrok"]
        S["san remote  ·  127.0.0.1:8099"]
        WS[/"the working tree"/]
    end

    W --> URI
    B --> URI
    A --> URI
    URI --> T
    T -->|"Host: devel.example.com, from 127.0.0.1"| S
    S --> WS
```

### The tools

Four, mirroring the four RPCs exactly — the MCP face adds no capability the contract does not
already have.

| Tool | | |
| --- | --- | --- |
| `workspace_info` | read-only | The handshake: root, **which shell**, the timeout ceiling, token expiry, `max_file_bytes` |
| `run_command` | ⚠ destructive | One command, its output, its exit code |
| `read_file` | read-only | One file, byte for byte |
| `write_file` | ⚠ destructive | Replaces one file with exactly these bytes |

**Every tool builds the same proto request the RPC takes and validates it with `protovalidate`
before calling the same handler.** The limits — `min_len` on a command, `max_len` on a path,
`MaxFileBytes`, the timeout ceiling — are therefore read from
[`remote.proto`](../../proto/san/remote/v1/remote.proto) by both faces. A limit re-typed as an `if`
per transport is a limit free to drift, which is the whole reason this is not a second server.

Two places the MCP face necessarily differs from the RPC, and why:

| | RPC | MCP | Why |
| --- | --- | --- | --- |
| Exec output | **streamed**, frame by frame | **buffered**, one result | A tool call has no reader watching. Its result lands in a model's context once, at the end |
| File content | `bytes` | `content` + `encoding` | MCP is JSON and JSON has no bytes. A non-UTF-8 file comes back **base64 with `encoding` saying so** — never silently repaired, because an agent handed replaced bytes would write them back corrupted |

Both go through the **same runner** ([`runner.go`](../../tools/san/remote/runner.go)), so the
process-tree kill, the timeout ceiling and the UTF-8 repair are one implementation with two sinks.

`run_command` output over **128 KB** is truncated **in the middle** — the head holds the first
error, usually the only real one, and the tail holds the verdict. `truncated` and `dropped_bytes`
say so, and the gap is marked in the text rather than being silently absent.

### Connecting a client

Two shapes, and the client decides which you need.

**A client that can send headers** — Claude Code, Claude Desktop, Cursor. This is the right one
whenever it is available:

```json
{
  "mcpServers": {
    "san-remote": {
      "type": "http",
      "url": "http://127.0.0.1:8099/mcp",
      "headers": { "Authorization": "Bearer <the token from the banner>" }
    }
  }
}
```

**A client with only a URL box** — a hosted connector, where there is nowhere to type a header. The
token becomes a **path segment**:

```
https://devel.example.com/mcp/<the token from the banner>
```

> ⚠ **A token in a URL is genuinely weaker.** It lands in browser history, in your tunnel
> provider's access log, and in any screenshot of the settings screen it was pasted into — and
> whoever reads it has a shell on your machine. It is acceptable here only because the credential
> is minted per run and dies when you press Ctrl-C. Use `--token-ttl` to bound it further, and
> prefer the header form whenever the client supports it.

The header **wins** when both are present, so a stale token in a bookmarked URL cannot lock out a
client that is sending the right one.

### Putting a tunnel in front

⚠ **`--public-url` is required when you tunnel.** Without it every MCP request is refused with
**403**, and nothing in the error says why.

```sh
# terminal 1 — the server, told that a tunnel is in front of it
go run ./tools/san remote --public-url https://devel.example.com

# terminal 2 — the tunnel
cloudflared tunnel --url http://127.0.0.1:8099        # or: ngrok http 8099
```

The reason is worth knowing, because the symptom is so unhelpful. The MCP SDK carries a
**DNS-rebinding guard**: a request that *arrives on loopback* while carrying a *non-loopback `Host`
header* is rejected. That is exactly the shape of every tunnelled request — `cloudflared` connects
to `127.0.0.1` and forwards `Host: devel.example.com`. The guard is right for a server only ever
spoken to locally and wrong for the one case this endpoint exists to serve, so **the operator
declares which they are running** rather than the server guessing from a header any caller can set.

The banner prints both URLs, and warns when no public URL was given:

```
  mcp        http://127.0.0.1:8099/mcp
             ↳ with a header:  Authorization: Bearer cjcVOGn-sVONkQzIvgVRWzjcMjQl1q_QtJYxzKmZNG0
             ↳ url only:       https://devel.example.com/mcp/cjcVOGn-sVONkQzIvgVRWzjcMjQl1q_QtJYxzKmZNG0
```

### Errors you should expect

| Symptom | Cause |
| --- | --- |
| `401` + `WWW-Authenticate: Bearer` | No token, wrong token, or an expired one. Same answer for all three |
| `403` on **every** request, through a tunnel | `--public-url` was not given — see above |
| `404` on `/mcp/<token>/something` | A deeper path is not a token with extra segments, and is refused |
| A tool result with `isError` and a readable message | The **tool** failed — a bad path, an unknown `encoding`, a value the proto refuses. Deliberately a tool error rather than a protocol one, so the model can see it and fix it |
| `413` | The request body exceeded the transport cap, which is set **above** `MaxFileBytes` plus base64 overhead so a legal `write_file` never hits it first |

---

## `remote refresh-token`

Moves the stored token's **deadline**, not the token.

```sh
go run ./tools/san remote refresh-token                  # +30 days, same token
go run ./tools/san remote refresh-token --token-ttl 2160h  # +90 days
go run ./tools/san remote refresh-token --rotate         # a NEW token — for a leak
```

```
san remote refresh-token — D:\pdcgo\warehouse_revamp\.san\remote-token.json
  token      rIqPy30KBQSrQsqcqwsKk72Dk7aQG_U1WAUI2rMsLUU
  expires    2026-11-18T17:24:51+07:00
             ↳ was 2026-09-19T17:24:51+07:00
  unchanged  every client holding this token keeps working
```

**Why extending beats rotating.** Rotation is the easy operation — mint, overwrite, done — but it
costs a trip to every client's settings screen, and the token most likely to reach its deadline is
the one pasted into a connector *precisely because* nobody wants to go back there. A refresh keeps
the credential and moves only the date, so there is nothing to re-paste.

| | |
| --- | --- |
| `--rotate` | A new value. The answer to a **leak**, not to a deadline — every client holding the old one must be re-pasted |
| `--token-ttl` | How far out to push it. Same default as a server start: **30 days** |
| `--token-store`, `--root` | The same [store](#persistence-and-rotation) the server reads |
| An **expired** token | Extended anyway, and the output says it was revived. Lapsing is the ordinary reason to run this, and refusing would leave rotation as the only cure for the case rotation is least wanted |
| An **unreadable** store | Reported, never overwritten. Unlike a server start there is nothing here that must keep running, so a mangled file is left for you to look at |
| `--no-persist-token` | Refused — there is no stored token to refresh |

⚠ **A server that is already running does not pick this up.** It read the store when it started and
holds that deadline in memory, so restart it for the new expiry to take effect. The command says so
every time.

```mermaid
sequenceDiagram
    actor Op as Operator
    participant CLI as san remote refresh-token
    participant Store as .san/remote-token.json
    participant Srv as a running san remote

    Op->>CLI: refresh-token
    CLI->>Store: read the value, ignoring its expiry
    alt --rotate
        CLI->>CLI: mint a new value
    else the ordinary case
        Note over CLI: the value is kept as it is
    end
    CLI->>Store: write — same value, expiry = now + ttl
    CLI-->>Op: token, new expiry, what changed
    Note over Srv: still serving the OLD deadline from memory
    Op->>Srv: Ctrl-C and start it again
    Srv->>Store: read
    Note over Srv,Store: now the refreshed deadline is in force
```

**Why this is a CLI command and not an RPC.** The caller here is an operator at a terminal. Exposed
over HTTP it would let anything holding the token renew its own access indefinitely, which turns a
30-day credential into a permanent one for exactly the caller you would least want to grant that to.

## `remote exec`

The client — one command, streamed, **exiting with the remote command's own status**. It exists so
a server can be checked by hand, and as a reference consumer of the streaming contract: an agent
writing its own client can read [`remote_exec.go`](../../tools/san/remote_exec.go) and see exactly
which frames matter.

```sh
export SAN_REMOTE_TOKEN=…                       # the token the server printed

go run ./tools/san remote exec --info           # the handshake
go run ./tools/san remote exec -- "go build ./..."
go run ./tools/san remote exec --dir backend -- "go test ./..."
```

| Flag | Env | Default | |
| --- | --- | --- | --- |
| `--url` | | `http://127.0.0.1:8099` | Base URL of the server |
| `--token` | `SAN_REMOTE_TOKEN` | | Required |
| `--dir` | | the root | Relative to the server's workspace root |
| `--timeout` | | the server's own | |
| `--info` | | | Print `Info` and run nothing |

stdout goes to stdout, stderr to stderr, and the server's narration to stderr with a **`san:`**
prefix so a script parsing the output can never mistake it for the command's own. The exit status is
the remote command's, and **124** means it timed out — the same convention `timeout(1)` uses.

> ⚠ Under `go run` the status is masked: `go run` prints `exit status 7` and exits **1** itself.
> Build the binary if a script needs to branch on the code.

---

## `remote get` · `remote put`

The file half of the client. Both move **raw bytes** through stdout/stdin, so a redirect produces
an identical copy — every message they print of their own goes to **stderr** for that reason.

```sh
export SAN_REMOTE_TOKEN=…

go run ./tools/san remote get src/main.go                    # bytes to stdout
go run ./tools/san remote get src/main.go --out ./local.go

go run ./tools/san remote put src/main.go --from ./local.go --create-dirs
echo "package main" | go run ./tools/san remote put src/main.go
```

| Flag | | |
| --- | --- | --- |
| `--url` | both | Base URL of the server (`http://127.0.0.1:8099`) |
| `--token` / `SAN_REMOTE_TOKEN` | both | Required |
| `--out` | `get` | Write to this local file instead of stdout |
| `--from` | `put` | Local file to send. Omitted = read stdin |
| `--create-dirs` | `put` | Create missing parent directories on the server |

---

## `deploy`

Ship **one service** to Cloud Run: Cloud Build compiles its own entry point from source, and Cloud Run serves it
([san-deploy-ships-one-service-to-cloud-run](../technical/development/workflow_decision.md#san-deploy-ships-one-service-to-cloud-run)).

```sh
go run ./tools/san deploy                                   # pick the service, check, confirm, deploy
go run ./tools/san deploy --service shipment_service
go run ./tools/san deploy --service shipment_service --dry-run   # the plan and the gcloud commands; runs nothing
```

> ⚠ **This acts on production.** It shows the whole plan, checks it, and makes you type `production` before
> anything is built.

**Deployable today: `shipment_service` only** — the one service with an entry point of its own
([backend/cmd/shipment_service](../../backend/cmd/shipment_service/)). Every other service still runs only inside
the dev server, which mounts them all.

| service | entry point | Cloud Run service | secrets (env ← Secret Manager, `:latest`) |
| --- | --- | --- | --- |
| `shipment_service` | `./backend/cmd/shipment_service` | `revamp-shipment-service` | `DATABASE_URL` ← `revamp-database-url` · `JWT_SECRET` ← `revamp-jwt-secret` |

```mermaid
flowchart TD
    P["pick the service"] --> T["project and region: flags, else the active gcloud config"]
    T --> G{"uncommitted changes?"}
    G -->|"yes, no --allow-dirty"| X["refuse"]
    G -->|"no, or --allow-dirty"| S["print the plan"]
    S --> D{"--dry-run?"}
    D -->|"yes"| C["print the gcloud commands, stop"]
    D -->|"no"| F["preflight: every secret exists, the Cloud Run service is ours, the Telemetry API is on (a warning only)"]
    F --> Y["type production"]
    Y --> B["gcloud run deploy --source . — Cloud Build compiles backend/cmd/service"]
    B --> H["GET the new URL /healthz"]
```

### What it does

1. **Picks the service** — `--service`, or a picker. A service with no entry point of its own is refused by name.
2. **Reads the target** — `--project` / `SAN_DEPLOY_PROJECT` and `--region` / `SAN_DEPLOY_REGION`, else the active
   gcloud config (`gcloud config get-value project`, `run/region`). Nothing about the target is written in this
   repository: it is public.
3. **Refuses a dirty tree** unless `--allow-dirty`. `--source .` uploads the **working tree**, so a dirty deploy runs
   code no commit holds; with the flag the revision is labelled `<commit>-dirty`.
4. **Prints the plan**, then with `--dry-run` the exact gcloud commands, and stops there.
5. **Preflight**, before the confirmation:
   - every secret in the service's row exists (`gcloud secrets describe`) — all missing ones named at once;
   - the Cloud Run service is **ours**: it does not exist yet, or carries the label `app=warehouse-revamp`. The
     project is **shared with other systems**, a deploy replaces the service it names, so a same-named service
     without our label is refused;
   - the **Telemetry API** (`telemetry.googleapis.com`, Google Cloud Trace's OTLP endpoint) is enabled — a ⚠ WARNING
     only, never a stop: the service runs and serves either way, but Cloud Trace refuses its spans until
     `gcloud services enable telemetry.googleapis.com --project=<project>`.
6. **Confirms** — type `production` (the same guard `san_dbtarget` puts on every database command).
7. **Deploys** — `gcloud run deploy <name> --source=.` with buildpacks: `GOOGLE_BUILDABLE` is the service's entry
   point, `GOOGLE_GO_VERSION` is go.mod's `go` line (not the buildpack's "latest"). The secrets are mapped to env
   by `--set-secrets`, the revision labelled `app`, `service`, `commit`. Its **spans go to Google Cloud Trace**
   ([a-trace-runs-from-the-click-to-the-listener](../technical/architecture/context_decision.md#a-trace-runs-from-the-click-to-the-listener)):
   `OTLP_ENDPOINT=https://telemetry.googleapis.com`, `OTLP_CREDENTIALS=google`, `TRACE_PROJECT_ID=<the project>` —
   by `--update-env-vars` (the rest of the plain environment stays as deployed), or inside the env file when
   `--allowed-origins` is given, since that file replaces the whole plain environment. gcloud runs on san's console,
   so it may ask to create the `cloud-run-source-deploy` repository or enable an API on a first run.
8. **Checks** `GET <url>/healthz` and prints the URL. A deploy that already succeeded is not failed by this.

**What goes up** is decided by [.gcloudignore](../../.gcloudignore) — a whitelist of `go.mod`, `go.sum` and
`backend/` (no binaries, no test files, no PDFs, no `examples/` — nothing the build does not read). Check the list
with `gcloud meta list-files-for-upload` (≈ 830 files, ≈ 10 MB).

### Flags

| Flag | Env | |
| --- | --- | --- |
| `--service` | | the service; omitted = a picker |
| `--project` | `SAN_DEPLOY_PROJECT` | default: the gcloud config's `project` |
| `--region` | `SAN_DEPLOY_REGION` | default: the gcloud config's `run/region` |
| `--cloudsql-instance` | `SAN_DEPLOY_CLOUDSQL_INSTANCE` | `project:region:instance`, mounted at `/cloudsql/<it>` — the DSN in the secret then uses `host=/cloudsql/<it>` |
| `--allowed-origins` | `SAN_DEPLOY_ALLOWED_ORIGINS` | comma-separated CORS origins (`ALLOWED_ORIGINS`). Omitted = left as deployed |
| `--allow-dirty` | | deploy uncommitted changes, labelled `<commit>-dirty` |
| `--dry-run` | | the plan and the commands; nothing runs, nothing is asked |

### What it does NOT do

- **Migrate.** Migrations stay their own manual step (owner, 2026-11-03): run
  `go run ./tools/san migrate up --service shipment_service` against that database first — and **user_service**'s,
  because the access interceptor reads `user_team_roles` from the same database.
- **Create secrets or grant IAM.** Once, per project:
  `gcloud secrets create revamp-database-url --data-file=-` (and `revamp-jwt-secret`), and the Cloud Run runtime
  service account needs *Secret Manager Secret Accessor*, for the socket *Cloud SQL Client*, and for its spans
  *Cloud Telemetry Traces Writer* (`roles/telemetry.tracesWriter`) — with the Telemetry API enabled in the project
  (`gcloud services enable telemetry.googleapis.com`, which preflight checks).
- **Touch a database.** It never asks Local/Production, and `--dsn` means nothing to it.

### The deployed service

`backend/cmd/shipment_service` is shipment_service **alone** — `ShipmentChannelService` and `ReceiptService` behind
the dev server's own chain (protovalidate, then the access interceptor), on `PORT` (Cloud Run's), `/healthz` for
the probe. Run it locally with `go run ./backend/cmd/shipment_service` (`:8090`, the docker-compose database).

- **It refuses to start on Cloud Run with a dev default** for `JWT_SECRET` or `DATABASE_URL` (`K_SERVICE` set): a
  missing secret would otherwise make every signed-in call Unauthenticated. Cloud Run keeps the old revision.
- **`JWT_SECRET` must be user_service's**: this service verifies tokens it does not mint.
- **Its spans go to Google Cloud Trace**, service `shipment_service` — every export signed with the revision's OWN
  service account (Application Default Credentials, from Cloud Run's metadata server: no key file anywhere, scope
  `trace.append`), filed under the deploy's project (`gcp.project_id`, which Google's endpoint requires). Read them in
  the Cloud console's *Trace explorer*. A missing role or API never stops the service: each refused batch is logged and
  dropped. Locally `go run ./backend/cmd/shipment_service` exports nothing unless given `OTLP_ENDPOINT` (Jaeger:
  `http://localhost:4317`, no credentials); `tracing.credentials: google` with any other https endpoint signs with the
  account `gcloud auth application-default login` stored.
- ⚠ **No sign-in is deployed yet.** The channel reads are public and work; the label check and the channel writes
  need a token from user_service, which still runs only in the dev server.
- ⚠ **No agent verifier, no team kinds**: an AI-agent bearer (`wha_…`) answers Unauthenticated here.
- ⚠ **Cache is in-process** unless `REDIS_ADDR` is set: with more than one instance, a revoked role stays cached on
  the others until its TTL lapses. `ReceiptCheck`'s two-at-once limit is per instance too.

### Errors you should expect

| Message | Meaning |
| --- | --- |
| `the working tree has uncommitted changes` | commit, or `--allow-dirty` |
| `"x" cannot be deployed — deployable: …` | that service has no entry point of its own yet |
| `gcloud is not on PATH` | install the Google Cloud CLI, `gcloud auth login` |
| `no project` / `no region` | pass the flag, or set it in the gcloud config |
| `secrets missing (or not readable) in <project>: …` | create them — or the account lacks access |
| `the Cloud Run service … is NOT labelled app=warehouse-revamp` | a same-named service belongs to something else; refused |
| `deployed with a dev default for JWT_SECRET` (in Cloud Run's log) | the revision would not start; check the secret mapping |
| `⚠ the Telemetry API is not enabled in <project>` (preflight) | the deploy goes on; enable it once — the command is in the message — or Cloud Trace refuses the spans |
| `tracing.credentials "google": no Application Default Credentials` (the service's start) | it found no account to sign with — on a laptop, `gcloud auth application-default login`; on Cloud Run the metadata server always answers |
| an export error naming `PermissionDenied` (in Cloud Run's log) | the runtime service account lacks `roles/telemetry.tracesWriter`; the service still serves |

---

## `extension build`

Build the repo's **Chrome extensions**, each into its folder and its one zip under `build/extension/`:

| name | the extension | its project | the folder to load unpacked | its zip |
| --- | --- | --- | --- | --- |
| `dev_extension` | **PDC Developer Extension** — developer tools ([its README](../../typescripts/dev_extension/README.md); [the-developer-extension-pushes-test-drafts](../technical/development/workflow_decision.md#the-developer-extension-pushes-test-drafts)) | `typescripts/dev_extension` | `typescripts/dev_extension/dist` | `build/extension/dev_extension.zip` |
| `san_warehouse_extension` | **San Warehouse Extension** — helps Customer Service; a second build of the web app's project ([the-san-warehouse-extension-is-a-second-build-of-the-frontend](../technical/frontend/san_warehouse_extension_decision.md#the-san-warehouse-extension-is-a-second-build-of-the-frontend)) | `frontend/` (`vite.extension.config.ts`) | `build/extension/san_warehouse_extension` | `build/extension/san_warehouse_extension.zip` |

```sh
go run ./tools/san extension build                           # both, dev_extension first — stops at the first that fails
go run ./tools/san extension build dev_extension             # the PDC Developer Extension only
go run ./tools/san extension build san_warehouse_extension   # San Warehouse Extension only (about a minute: the typecheck is the frontend's whole)
go run ./tools/san extension build --install [name]          # npm install even when the packages look up to date
go run ./tools/san extension build san_warehouse_extension --api http://localhost:8095   # against another server (here staging)
go run ./tools/san extension build san_warehouse_extension --api https://api.example --web https://app.example
```

```
── San Warehouse Extension (san_warehouse_extension)
→ node node_modules/typescript/bin/tsc --noEmit
API: http://localhost:8080 (the dev API) · Open the draft: http://localhost:5174 (the dev web app)
→ node node_modules/vite/bin/vite.js build --config vite.extension.config.ts
…
✓ built:  D:\pdcgo\warehouse_revamp\build\extension\san_warehouse_extension
✓ packed: D:\pdcgo\warehouse_revamp\build\extension\san_warehouse_extension.zip
  first time: chrome://extensions → Developer mode → Load unpacked → the san_warehouse_extension folder
  after that: press the extension's reload button on chrome://extensions
  another PC: unzip the zip into a folder and Load unpacked that folder (Chrome loads a folder, not a zip)
```

`dev_extension` prints the same under `── PDC Developer Extension (dev_extension)`, with `→ npm run build` and its
`dist` folder.

| Step | |
| --- | --- |
| the name | none builds both — `dev_extension`, then `san_warehouse_extension` — and stops at the first that fails; one name builds that one alone; any other name (or two) is refused, naming the two. Each build starts with a `── <title> (<name>)` line |
| `npm install` — dev_extension | only when `node_modules` is missing, or `package.json` / `package-lock.json` is newer than the last install (npm's `node_modules/.package-lock.json`) — or with `--install` |
| `npm run build` — dev_extension | `tsc --noEmit && vite build` into `typescripts/dev_extension/dist`. The extension imports the web app's generated API code (`frontend/src/gen`), so a changed `.proto` needs `cd proto && buf generate` first |
| `npm install` — san_warehouse_extension | in `frontend/` **only when `frontend/node_modules` is missing** — or with `--install`. Never because a package file is newer than the last install: `frontend/node_modules` is shared by the dev server, every builder's checks and the tester's runs, and an install rewriting it under them breaks those runs. A stale tree is brought up to date on purpose — [`dev setup`](#dev-setup) or `--install` |
| typecheck — san_warehouse_extension | `node node_modules/typescript/bin/tsc --noEmit` in `frontend/` — the frontend's own `npm run typecheck`, since the extension's code is `frontend/src/extension/`. A TypeScript error anywhere in `frontend/src` stops the build before vite runs |
| vite — san_warehouse_extension | `node node_modules/vite/bin/vite.js build --config vite.extension.config.ts` in `frontend/` (through node: a terminal tool refuses `npx vite build -c …` as a watch-like process) into `build/extension/san_warehouse_extension/`; the web app's `vite.config.ts` and `frontend/dist` are untouched |
| `--api` / `--web` — san_warehouse_extension | which server the built extension talks to. **None: the dev API** `http://localhost:8080`, and *Open the draft* opens the dev web app `http://localhost:5174` (owner: the default stays the dev API; `--api` picks another). `--api <address>` builds it against that API, and the draft link follows it unless `--web <address>` names the web app (a server that serves both, as the staging exe on `:8095` does, needs only `--api`). They ride into the vite build as `VITE_API_URL` / `VITE_WEB_URL` (the step line shows them), and a NON-local API's origin joins the manifest's `host_permissions` so the panel reaches it without CORS. The line `API: … · Open the draft: …` says which servers a build has. Refused with `dev_extension` alone (it sets its API in its own popup); with no name they reach San Warehouse Extension only |
| pack | the folder's contents into the extension's zip at the repo root — `manifest.json` at the zip's top, so the unzipped folder loads as it is. **One copy** per extension, replaced on every build (written beside it and renamed over it, so a failed pack keeps the last good zip); `build/` is gitignored. Chrome loads a FOLDER: the zip is for another PC — unzip, then *Load unpacked* |

A **machine** command ([Two shapes](#two-shapes-and-which-rules-apply)): it never asks which database, and `--dsn`
means nothing to it.

### Errors you should expect

A build's error starts with its name (`dev_extension: …`, `san_warehouse_extension: …`).

| Message | Meaning |
| --- | --- |
| `unknown extension "…" — the names are dev_extension and san_warehouse_extension` | a name the command does not know; `extension build takes one name at most` — two names given (none builds both) |
| `typescripts/dev_extension has no package.json` | the checkout is incomplete, or `san` is run from another repo |
| `frontend has no vite.extension.config.ts` | the checkout predates San Warehouse Extension, or is incomplete |
| `npm install: … — is Node installed?` | `npm` is not on PATH, or the registry was unreachable |
| `npm run build: … — the typecheck or the bundle failed` | dev_extension: a TypeScript error or a missing import; the output above names the file and line |
| `typecheck: … — a TypeScript error in frontend/src` | san_warehouse_extension: the frontend's typecheck failed — in the extension's own code or in any web-app file (they share `src/`); the output above names the file and line |
| `vite build: … — the bundle failed` | san_warehouse_extension: vite could not bundle a page; its output is above |
| `--api and --web build San Warehouse Extension only` | `--api` / `--web` given with `dev_extension` alone — that one sets its API in its own popup |
| `--api "…": want an http(s) address with a host` | the address has no `http://` / `https://` or no host (`localhost:8095` → `http://localhost:8095`); the same for `--web` |
| `packing build/extension/<name>.zip: … has no manifest.json` | the build wrote no `manifest.json` (dev_extension's comes from its `public/manifest.json`, San Warehouse Extension's from `frontend/extension/public/manifest.json`); the last zip is kept |

## `pipeline run`

Run **one pipeline file** — our own CI/CD, [san_ops_pipeline](../../backend/pkgs/san_ops_pipeline/)
([san-runs-a-pipeline-file-later](../technical/packages/san_ops_pipeline/context_decision.md#san-runs-a-pipeline-file-later)).
A pipeline file is YAML in GitHub Actions' words — `jobs`, `steps`, `run`, `needs`, `env`, `uses`
([a-pipeline-file-uses-github-actions-words](../technical/packages/san_ops_pipeline/context_decision.md#a-pipeline-file-uses-github-actions-words))
— and sits in `pipeline/` at the repo root, one file per pipeline. The format, the run rules and the live view are the
library's: its [README](../../backend/pkgs/san_ops_pipeline/README.md).

```sh
go run ./tools/san pipeline run ./pipeline/stable.yaml             # a live view in a terminal, plain lines anywhere else
go run ./tools/san pipeline run --verbose ./pipeline/stable.yaml   # every line the steps print, the job's name in front
```

A **machine** command ([Two shapes](#two-shapes-and-which-rules-apply)): it never asks which database, and `--dsn`
means nothing to it — a step that needs a database names it in its own command line.

```mermaid
sequenceDiagram
    participant O as operator
    participant S as san pipeline run
    participant L as san_ops_pipeline
    participant B as bash -c, one step at a time
    O->>S: pipeline run ./pipeline/stable.yaml
    S->>S: find the repo root, go.mod beside backend/services
    S->>L: Load(root, the file) - it and every file its jobs import, checked
    L-->>S: or refused - every problem as file and line, nothing runs
    S->>L: Run(ctx, the terminal, verbose)
    L->>B: each job's steps, in needs order, then the file's
    B-->>L: exit codes - the output goes into the job's log
    L-->>S: the Result - passed, failed or interrupted
    S-->>O: run folder .san_ops_pipeline_cache/stamp-name/, exit 0 or 1
```

| | |
| --- | --- |
| the file | read from the **working directory**, as the shell names it; the paths **inside** it (`uses:`, `dir:`) are read from the repo root, where every step starts |
| what it shows | a live view, redrawn in place, in an interactive terminal (cmd, PowerShell, Windows Terminal); plain lines anywhere else — Git Bash's mintty and a bot's shell hand programs a pipe; `--verbose`: plain lines with every step line |
| the run folder | `<root>/.san_ops_pipeline_cache/<stamp>-<name>/` — a log per job and `summary.md` ([each-run-gets-its-own-folder](../technical/packages/san_ops_pipeline/context_decision.md#each-run-gets-its-own-folder)), printed at the end as `run folder: <absolute path>`; gitignored |
| exit code | **0** when every job passed; **1** when a job failed, the run was interrupted (Ctrl-C) or the file was refused |
| what starts it | only this command — nothing schedules a pipeline |

### Flags

| Flag | |
| --- | --- |
| `--verbose` | plain lines with every line the steps print, the job's name in front (`[build] …`) — in a terminal too |

### The stable build — `pipeline/stable.yaml`

One `app_development.exe` in `build/staging/bin/` with the frontend's production build **inside it**, serving the API, `/mcp`,
the documents and the screens on its **own port** beside the dev server
([a-stable-build-is-app-development-exe-in-bin](../technical/development/workflow_decision.md#a-stable-build-is-app-development-exe-in-bin)).
It is built from a **commit** exported out of git — `HEAD` by default, never the working tree's edits — and rebuilt
only when this command runs. It **never creates, migrates or seeds** its database.

```sh
go run ./tools/san pipeline run ./pipeline/stable.yaml                        # HEAD
STABLE_COMMIT=<sha> go run ./tools/san pipeline run ./pipeline/stable.yaml    # another commit
```

| job | what it does |
| --- | --- |
| `export` | resolves the settings below into `build/staging/bin/run_settings.sh`; refuses a commit without `backend/cmd/app_development/stable/` (one that predates the stable build); empties `build/staging/bin/.build/` — any `node_modules` junction first — and `git archive`s the commit into `build/staging/bin/.build/<sha>/`, then fills every `.gitmodules` folder from its own repo at the gitlink that commit records (the archive leaves them empty) |
| `preflight` | read-only, through `docker exec … psql` on the compose Postgres: the database must exist and hold every migration file the **commit** carries (each service's `<service>_version`). Otherwise it stops — before anything is swapped — and prints the commands below |
| `frontend` | `node_modules` = a junction to the live `frontend/node_modules` when the commit's `package-lock.json` is the live one, else `npm ci`; `npm run build` with `VITE_API_URL=same-origin` (the screens call the server that loaded them); the junction is taken away; `dist/` is copied into the export's `backend/cmd/app_development/stable/web/` |
| `build` | from the export's root: `go build -tags stable -trimpath -ldflags "-X …/stable.Commit=<sha>" -o build/staging/bin/app_development.new.exe ./backend/cmd/app_development`, and the commit's own `san.exe` |
| `events` | `san pubsub ensure --project warehouse-stable --emulator --push-base-url http://host.docker.internal:8095` — its own topics and push subscriptions; idempotent, not a migration |
| `swap` | writes `build/staging/bin/config.yaml`, the exe's settings ([`pipeline/stable/write_config.sh`](../../pipeline/stable/write_config.sh), below), then [`pipeline/stable/swap.ps1`](../../pipeline/stable/swap.ps1): refuses when another program holds the port; stops the running stable exe — **only** the process whose image is `build\staging\bin\app_development.exe`, by `app.pid` and then by that path; moves it (and its `COMMIT`) into `build/staging/bin/prev/`; puts the new one in place; writes `start.cmd`, which **sets nothing**, and removes a `stable.env` an older run left; starts it **detached** through `start.cmd` |
| `health` | waits for `GET /healthz` to answer `{"commit":"<sha>"}` and prints the URL — or the end of `app.log` |

**Settings** — each can be set by the caller:

| env | default | |
| --- | --- | --- |
| `STABLE_COMMIT` | `HEAD` | the commit to build |
| `STABLE_PORT` | `8095` | free beside dev `:8080`, shipment_service `:8090`, the e2e `:8081`/`:8181+`, the audit `:8251+`, vite and Storybook |
| `STABLE_DATABASE` | `warehouse_stable` | on the docker-compose Postgres (`POSTGRES_HOST`/`PORT`/`USER`/`PASSWORD`, san's defaults); `postgres` and `warehouse_test*` are refused |
| `STABLE_PUBSUB_PROJECT` | `warehouse-stable` | its own emulator project, pushing to its own port: no dev event reaches it, none of its reaches the dev server |

**Its settings are `build/staging/bin/config.yaml`, not environment variables**
([🔄 2026-11-30](../technical/development/workflow_decision.md#a-stable-build-is-app-development-exe-in-bin)). The swap
step writes it on every run ([`pipeline/stable/write_config.sh`](../../pipeline/stable/write_config.sh) — each value a
single-quoted YAML scalar, so a password holding `#`, `:`, `'` or `\` reads back as given). The stable exe
(`-tags stable`) reads it from **its own folder** — found by the exe's path, whatever folder it is started from — and
**nothing else**: a window's `ADDR`, `DATABASE_URL`, `PUBSUB_EMULATOR_HOST` … are never read. The keys are the `yaml:`
tags of [`Config`](../../backend/cmd/app_development/config.go):

| key | value | |
| --- | --- | --- |
| `addr` | `localhost:8095` | the API, `/mcp`, the documents and the screens |
| `database_url` | the stable database's DSN | `dbname=warehouse_stable` |
| `allowed_origins` | `[http://localhost:8095]` | a list |
| `internal_base_url` · `public_url` · `app_url` | `http://localhost:8095` | |
| `document_base_url` | `http://localhost:8095/local-storage` | |
| `document_storage_dir` | `…\build\staging\bin\data\documents` | a full Windows path |
| `pubsub_project` | `warehouse-stable` | |
| `pubsub_emulator_host` | `localhost:8085` | the pipeline's `PUBSUB_EMULATOR_HOST`, else the emulator's port. Handed to the Pub/Sub client as its connection, so a shell's `PUBSUB_EMULATOR_HOST` changes nothing |
| `redis_addr` | empty | the in-process cache, so no keyspace is shared with dev |

Every key but `redis_addr` is **required**: a `config.yaml` missing, unreadable or leaving one out stops the exe at start,
with the file's path (and the key) in `app.log` — never a fall back to the dev defaults, which are the dev server's port,
database and project. JWT and document secrets are not in it: the dev defaults (local only; the browser keeps the
stable app's sign-in apart from dev's — another origin). A hand edit of `config.yaml` holds until the next pipeline run,
which writes it again — restart the exe to read it. The **dev** build is unchanged: its defaults, then `./config.yaml`
when there is one, then the environment.

**The first time**, by hand — the pipeline prints the same when the database is missing:

```sh
docker exec -i warehouse_revamp_postgres psql -U user -d postgres -c "CREATE DATABASE warehouse_stable"
go run ./tools/san migrate up-all --dsn "host=localhost port=5433 user=user password=password dbname=warehouse_stable sslmode=disable TimeZone=Asia/Jakarta"
go run ./tools/san seed dev --dsn "host=localhost port=5433 user=user password=password dbname=warehouse_stable sslmode=disable TimeZone=Asia/Jakarta"
go run ./tools/san seed categories --dsn "host=localhost port=5433 user=user password=password dbname=warehouse_stable sslmode=disable TimeZone=Asia/Jakarta"
go run ./tools/san pipeline run ./pipeline/stable.yaml
```

Its first data is the dev fixtures, seeded once — never a copy of the dev database. The root account signs in with the
migration's dev password; `seed root --password <yours> --dsn …` sets another. After a commit that adds a migration, the
preflight stops with `go run ./tools/san migrate up-all --dsn …` to run first.

**What it leaves in `build/staging/bin/`** (gitignored): `app_development.exe` running detached (it outlives the pipeline run
— a step's own processes are stopped when the step ends, so the launcher is started through WMI, outside them),
`COMMIT`, `app.pid`, `app.log` (appended, a `---- <time> start commit <sha>` line per start), `config.yaml` +
`start.cmd`, `data/documents/`, `prev/` (the exe it replaced, with its `COMMIT`) and `.build/<sha>/` (the export).

- **Stop it:** `taskkill /PID <the number in build\staging\bin\app.pid> /F`.
- **Roll back:** stop it, `move /Y build\staging\bin\prev\app_development.exe build\staging\bin\app_development.exe`, then
  `build\staging\bin\start.cmd` (it runs in that window). The exe in `prev\` reads the same `config.yaml`; one built before
  2026-11-30 reads it too, as the `./config.yaml` of the folder `start.cmd` moves into — but lets that window's
  environment override it, as it always did.
- **Start it by hand:** `build\staging\bin\start.cmd`. It sets no variable, and `setlocal` keeps its `cd` inside it, so the
  window is left as it was: a `san dev run` there afterwards is the dev server on `:8080` and the dev database. (Before
  2026-11-30 its `set` lines stayed in the window, and the next `san dev run` came up on `:8095` against
  `warehouse_stable`.)
- **Tests:** `go test ./backend/cmd/app_development/ -run 'TestTheStable|TestTheDevBuild|TestThePubsubClient|TestThePipelines'`
  — both loaders, and `write_config.sh` run and read back into `Config`. The tag's own pick needs `-tags stable`, and
  that build needs the `web/` folder only an export holds: hand it a stub through an overlay — `go test -tags stable
  -overlay <a JSON mapping backend/cmd/app_development/stable/web/index.html to any file>
  ./backend/cmd/app_development/stable/` (the same overlay lets `go vet -tags stable` and `go build -tags stable` run
  in the live tree).
- ⚠ **The emulator keeps topics in memory**: after Docker restarts, the stable exe publishes into nothing until the
  pipeline runs again (or `pubsub ensure --project warehouse-stable --emulator --push-base-url http://host.docker.internal:8095`).

### Errors you should expect

| Message | Meaning |
| --- | --- |
| `pipeline run takes one pipeline file` | no file, or more than one |
| `<file>: cannot read the pipeline file: no such file` | the path, read from the working directory, names nothing; nothing ran |
| `<file>:<line>: …` / `N problems in the pipeline files:` | the library refused the file — an unknown key, a `needs` to a missing job, a loop; nothing ran |
| `pipeline <name>: failed — …` | a job failed: its last lines are printed above, the full output is in its log |
| `san_ops_pipeline: no bash found` | Git for Windows is missing — steps run in its bash |
| `not inside a warehouse_revamp checkout` | run it from inside the checkout |
| `✗ commit … has no stable build` | (stable) the commit predates `backend/cmd/app_development/stable/` |
| `✗ the stable database … does not exist` | (stable) the first time — the commands above |
| `✗ … lacks N migration(s) that commit … carries` | (stable) `migrate up-all --dsn …` by hand, then run it again |
| `port 8095 is held by …` | (stable) another program has the port — it is never stopped; free it or set `STABLE_PORT` |
| `/healthz never answered commit …` | (stable) the new exe did not come up: the end of `app.log` is printed — roll back as above |
| `the stable build reads its settings only from the config.yaml beside its exe … cannot find the file` | (stable, in `app.log`) no `config.yaml` beside the exe — the pipeline's swap step writes it; never copy in one that names the dev database |
| `the stable build reads its settings only … config.yaml does not set <key>` | (stable, in `app.log`) a hand-edited `config.yaml` lost a key — every key of the table above but `redis_addr` is required; run the pipeline to write it again |
| `✗ the stable setting <key> holds a line break …` | (stable) a `STABLE_*` / `POSTGRES_*` value holds a line break or another control character; `config.yaml` was not written |
| `no …\config.yaml - the swap step writes it first` | (stable) `swap.ps1` was run without the step that writes `config.yaml` |

---

## Adding a command

```mermaid
flowchart TD
    A["a new file in tools/san/<group>_<verb>.go"] --> B["a cli.Command — flags, Usage, Description"]
    B --> C["a METHOD on *San that calls the service handler"]
    C --> D["protovalidate.Validate before the handler"]
    D --> E["a unit test beside it, on san_testdb"]
    E --> F["a row in the Commands table of THIS file, same commit"]
    C -.->|"needs a new dependency"| W["add the provider to wire.go, then go tool wire ./tools/san"]
```

The rules, and why each exists:

| Rule | Why |
| --- | --- |
| **Drive the service, never the table.** A command calls an RPC handler through `*San`. | An operation is rarely one statement — a password reset is three. A hand-written `UPDATE` is a second copy of that sequence, free to fall behind the first. |
| **`protovalidate.Validate` the request first.** | A handler called directly gets **no validation interceptor**. Re-typing the constraint as an `if len(…) < 8` creates a second minimum that can drift from the proto. |
| **Wire, never hand-wiring** — [`wire.go`](../../tools/san/wire.go), then `go tool wire ./tools/san`. | Same rule as the server (HARD RULE 4). `wire_gen.go` is generated and never hand-edited. |
| **The DSN stays an injector parameter.** | Which database to act on is a per-invocation, guarded, interactive choice. A provider reading it from config would hide that. |
| **Resolve the target through `san_dbtarget`.** | The `type "production" to continue` guard is shared with `cmd/tool` so it cannot protect one CLI and not the other. |
| **A unit test beside the command**, on `san_testdb`. | Same bar as an RPC. Build the `San` directly in the test — Wire would open its own pool and escape the rollback. |
| **Document it here, in the same commit.** | A CLI whose commands are only discoverable by reading `main.go` is a CLI nobody uses. |

Prompt for anything destructive and irreversible, and prefer prompting for a secret over taking it
as a flag — an argument is recorded in shell history and readable from the process list.

### Two shapes, and which rules apply

Those rules are about a command that **acts on data**. [`remote`](#remote) does not, and applying
them to it would be cargo cult — so be explicit about which shape a new command is:

| | a **data** command (`user reset-password`) | a **machine** command (`remote`) |
| --- | --- | --- |
| Picks a database | yes, through `san_dbtarget` | **no** — it would ask a question with no bearing on what happens |
| Goes through `withSan` / Wire | yes — the graph IS "the services for the chosen database" | no; its one dependency is a config built from flags |
| `protovalidate` | before calling the handler by hand | done by the **validation interceptor**, because it really is served over RPC |
| Test harness | `san_testdb`, per-test transaction | a real server + the generated client, so the interceptor is tested too |

[`dev run`](#dev-run) is a machine command that serves nothing, so it has no request to validate. Its
tests start **the test binary itself** as the child processes, so they need no go, npm or docker. A
kill that misses a child shows up as a test that never returns.

[`dev setup`](#dev-setup) is neither shape. It acts on data but never picks a database (it is local
by construction), and it calls the data commands' own functions instead of a service handler. Its
test creates a **throwaway database** and runs every data step twice against it, which proves the
re-run is safe. It cannot use `san_testdb`, because migrations do not run inside the per-test
transaction.

What does **not** change either way: a unit test beside the file, and a row in the Commands table of
this document in the same commit.

---

## Where the code is

| File | |
| --- | --- |
| [`main.go`](../../tools/san/main.go) | the root command and `--dsn` |
| [`san.go`](../../tools/san/san.go) | `San` — what every command is handed — and `withSan` |
| [`wire.go`](../../tools/san/wire.go) | the composition root (`wire_gen.go` is generated) |
| [`deps.go`](../../tools/san/deps.go) | the providers: db, cache, signer, role resolver, the team and document clients `user_v1` is built with, and an event sender that validates and drops — san removes no member, so it announces nothing |
| [`config.go`](../../tools/san/config.go) | env/yaml configuration |
| [`user.go`](../../tools/san/user.go) | the `user` group and the account selector |
| [`user_reset_password.go`](../../tools/san/user_reset_password.go) | the command |
| [`remote.go`](../../tools/san/remote.go) | the `remote` group, the serve command, the token banner |
| [`remote_exec.go`](../../tools/san/remote_exec.go) | the `remote exec` client |
| [`remote_file.go`](../../tools/san/remote_file.go) | the `remote get` / `remote put` clients, and the shared authenticated client |
| [`remote/`](../../tools/san/remote/) | the service: `exec.go`, `info.go`, `file_read.go`, `file_write.go`, `auth.go`, `workspace.go`, `shell.go`, one test per file |
| [`dev.go`](../../tools/san/dev.go) | the `dev` group, and what both commands share: `--no-docker`, `docker compose up`, running one step |
| [`dev_setup.go`](../../tools/san/dev_setup.go) | `dev setup`: the local-only guard, the submodule check, the data steps in order |
| [`dev_run.go`](../../tools/san/dev_run.go) | `dev run`: the stack, the supervisor, the line prefixer |
| [`proctree/`](../../tools/san/proctree/) | start a child in its own group, kill its whole tree. Shared by `remote`, `dev run` and `test` |
| [`test.go`](../../tools/san/test.go) | the `test` group and its six commands' flags |
| [`test_fingerprint.go`](../../tools/san/test_fingerprint.go) | the fingerprint: what is walked, what is skipped, the diff |
| [`test_measure.go`](../../tools/san/test_measure.go) | areas, risk, the wide-change list, due/overdue, the one-line ask |
| [`test_proto.go`](../../tools/san/test_proto.go) | the small `.proto` reader (field made required, `request_policy`, event contents) and the migration reader |
| [`test_specs.go`](../../tools/san/test_specs.go) | the e2e layout: listing the specs by key, run order, the name rules' file name, Playwright's paths read back as keys, helper modules and their imports, run lists naming a moved spec |
| [`test_affected.go`](../../tools/san/test_affected.go) | the affected-spec finder: the frontend import graph by name, routes, test ids, RPC callers, the Go name graph, `affected.txt` |
| [`test_smoke.go`](../../tools/san/test_smoke.go) | `smoke.txt`, its `--grep`, the level-2 runner |
| [`test_full.go`](../../tools/san/test_full.go) | the frozen copy, the full run, moving `last_green.json` |
| [`test_runner.go`](../../tools/san/test_runner.go) | batches and caps, ports and locks, running Playwright/vitest/go test, reading their reports |
| [`test_report.go`](../../tools/san/test_report.go) | `e2e_report/`: run records, `latest.md`, the slice log |
| [`frontend/e2e/smoke.txt`](../../frontend/e2e/smoke.txt) · [`affected.txt`](../../frontend/e2e/affected.txt) | the smoke set, and the finder's mapping |
| [`deploy.go`](../../tools/san/deploy.go) | `deploy`: the deployable services, the plan, the preflight, the gcloud calls |
| [`pipeline.go`](../../tools/san/pipeline.go) | `pipeline run`: the root, the file, `san_ops_pipeline`'s Load and Run, the run folder line, the exit code |
| [`pipeline/stable.yaml`](../../pipeline/stable.yaml) · [`pipeline/stable/swap.ps1`](../../pipeline/stable/swap.ps1) · [`pipeline/stable/write_config.sh`](../../pipeline/stable/write_config.sh) | the stable build's pipeline, its swap (stop, prev/, start detached through a `start.cmd` that sets nothing) and the writer of its `config.yaml` |
| [`backend/cmd/app_development/stable`](../../backend/cmd/app_development/stable/) | the stable build's part of the server: the screens handler, `/healthz` with the commit, the `stable`-tagged embed, and where `Config` is read from (`config.go`: the `config.yaml` beside the exe alone with the tag, `./config.yaml` + the environment without) |
| [`backend/cmd/shipment_service`](../../backend/cmd/shipment_service/) | the entry point `deploy` builds for shipment_service — its own Wire, config and chain |
| [`.gcloudignore`](../../.gcloudignore) | what `deploy` uploads: `go.mod`, `go.sum`, `backend/` |
| [`pkgs/san_dbtarget`](../../backend/pkgs/san_dbtarget/) | the Local/Production choice, shared with `cmd/tool` |
| [`deps.go`](../../tools/san/deps.go) `NewDatabase` · [`sql_target.go`](../../tools/san/sql_target.go) `openDatabase` | open the database with plain GORM (`gorm.Open(postgres.Open(dsn))`) and `sql.Open("pgx", dsn)`; the session is on **Jakarta time** through the DSN's `TimeZone=Asia/Jakarta` ([the-system-runs-on-jakarta-time](../technical/architecture/context_decision.md#the-system-runs-on-jakarta-time)), the server's and the tests' calendar — nothing adds the zone to a DSN that lacks it |
| [`report.go`](../../tools/san/report.go) | `report refold` — the shop and the person report, through settlement_service's `DayRefold` |

**`remote/` is a Connect service that deliberately does NOT live in `backend/services/`.** Every
warehouse service does, and is mounted into the application mux by `service_api.go` — this one must
never be, because a shell belongs nowhere near the process serving customers. Keeping it inside the
operations tool makes that structural instead of a rule somebody has to remember: mounting it on the
app would take an import from `backend/` up into `tools/`, which is exactly the kind of line that
stops a reviewer.

A top-level directory can import `backend/…` because the **Go module is rooted at the repository**
(`module github.com/pdcgo/warehouse_revamp`) — one module covering both trees, so `san` needs no
`go.mod` and no `replace` of its own. The consequence to remember: `go build|vet|test ./...` belongs
at the root, since running it inside `backend/` skips this tool entirely.
