# Decisions — `workflow.md`

What the owner decided about [workflow.md](./workflow.md), recorded before it is acted on. **Append-only** — the
opposite lifecycle to [workflow_clarify.md](./workflow_clarify.md), which holds only what is still open.

| | |
| --- | --- |
| [the-workflow-lives-in-the-development-lifecycle](#the-workflow-lives-in-the-development-lifecycle) | the workflow is [development_lifecycle.md](../../development_lifecycle.md); `workflow.md` folds into nothing, and CLAUDE.md derives from the lifecycle |
| [san-deploy-ships-one-service-to-cloud-run](#san-deploy-ships-one-service-to-cloud-run) | `san deploy` picks one service and ships it to Cloud Run, built from source by Cloud Build; shipment_service first, from its own entry point; the DSN lives in Secret Manager; a deploy never migrates |
| [a-stable-build-is-app-development-exe-in-bin](#a-stable-build-is-app-development-exe-in-bin) | a stable whole-app build runs locally: one `app_development.exe` in `./bin` with the frontend inside, made by a pipeline (frontend build → into app_development → exe → bin), rebuilt only on the owner's command |
| [the-regions-are-seeded-by-a-migration](#the-regions-are-seeded-by-a-migration) | Indonesia's regions are seeded by a generated goose migration of region_service, so every migrated database has them; a new edition is a new migration (owner B, against my recommendation) |
| [e2e-runs-locally-or-on-another-pc](#e2e-runs-locally-or-on-another-pc) | an e2e run happens on this machine or wholly on another PC over SSH, chosen in the gitignored `development.yaml` (`type: local` / `ssh`, `headless`) |
| [the-developer-extension-pushes-test-drafts](#the-developer-extension-pushes-test-drafts) | `typescripts/dev_extension` is a new project — **PDC Developer Extension**, a Chrome extension built with Chakra UI; its first tool pushes a fake but realistic draft order through `OrderDraftPush` |
| [a-new-region-edition-is-a-diff-migration](#a-new-region-edition-is-a-diff-migration) | a new edition of the regions CSV ships as a NEXT-numbered diff migration (added, changed, removed rows), its down restoring the previous edition — not the whole edition again |

---

## the-workflow-lives-in-the-development-lifecycle

> Owner, in chat (2026-11-02): *"i follow your recomendation"* — confirming the overtaken list, which named [Q1](./workflow_clarify.md#question), *fold into
> level.md, or keep separate?*, and [Q2](./workflow_clarify.md#question), *is CLAUDE.md the derived projection of this doc?*

**The verdict.** The development workflow lives in [development_lifecycle.md](../../development_lifecycle.md).
[workflow.md](./workflow.md) is one heading (2026-08-27), so there is nothing to fold into [level.md](./level.md) or out of
it. CLAUDE.md derives from the lifecycle — its *Development lifecycle* section says so — not from workflow.md.

```mermaid
flowchart LR
  L["development_lifecycle.md, the flow"] --> C["CLAUDE.md, its Development lifecycle section"]
  W["workflow.md, one heading"] -.->|"nothing derives from it"| C
```

| | |
| --- | --- |
| Q1, fold into level.md | nothing to fold — the stub stays yours |
| Q2, CLAUDE.md's source | development_lifecycle.md |
| Q3, how many build on `dev` | answered by [each-developer-works-on-their-own-branch](../../business/project/member_decision.md#each-developer-works-on-their-own-branch) |
| ✅ built | nothing to build |

---

## san-deploy-ships-one-service-to-cloud-run

> Owner, in chat (2026-11-03): *"can we have `go run .\tools\san deploy` and choose service, for now the service can
> deploy is shipment service"* — then, of the options put to them: Cloud Run in the project and region of the active
> gcloud config · a new standalone entry point `backend/cmd/shipment_service` · `gcloud run deploy --source` (Cloud
> Build builds it, no local Docker) · a new `warehouse_revamp` database on an existing Cloud SQL instance, its DSN in
> Secret Manager · **no** migration inside the deploy — `san migrate` stays its own manual step.

**The verdict.** `deploy` is the tool requirement [level.md](./level.md) lists, and the deploy step
[G2](./workflow_clarify.md#what-is-genuinely-missing--not-covered-by-any-of-the-four) found missing.
`go run ./tools/san deploy` picks one service, shows the plan, checks it, asks for `production`, and runs
`gcloud run deploy --source .`: Cloud Build compiles that service's own entry point with buildpacks, Cloud Run serves
it. A service is deployable once it has an entry point of its own — today only shipment_service.

```mermaid
flowchart LR
  S["san deploy, pick a service"] --> C["plan, preflight, type production"]
  C --> B["Cloud Build compiles backend/cmd/service"]
  B --> R["Cloud Run revision, secrets mapped from Secret Manager"]
  M["san migrate, a separate manual step"] -.->|"before, by hand"| DB[("the warehouse_revamp database")]
  R --> DB
```

| | |
| --- | --- |
| where | Cloud Run, the project and region of the active gcloud config — or `--project` / `--region`. Never written in the repo: it is public |
| what runs | `backend/cmd/shipment_service`: shipment_service alone, behind the dev server's chain (protovalidate, the access interceptor) |
| build | `gcloud run deploy --source .` with buildpacks — `GOOGLE_BUILDABLE` the entry point, `GOOGLE_GO_VERSION` go.mod's line. `.gcloudignore` uploads only `go.mod`, `go.sum`, `backend/` — nothing the build does not read |
| database | a new `warehouse_revamp` database on an existing Cloud SQL instance; the DSN in Secret Manager (`revamp-database-url`), the JWT secret beside it (`revamp-jwt-secret`), mapped to env by `--set-secrets` |
| migrations | NOT in the deploy. `san migrate up --service shipment_service` (and user_service, whose roles the interceptor reads) by hand, first |
| the shared project | the Cloud Run service is `revamp-shipment-service`, labelled `app=warehouse-revamp`; a same-named service without that label is refused, never replaced |
| ✅ built | 2026-11-03 — [docs/tools/san.md#deploy](../../tools/san.md#deploy). Not yet run against the cloud |

---

## a-stable-build-is-app-development-exe-in-bin

> Owner, in chat (2026-11-26): *"after e2e test, can we have stable docker image that running ?"* — then, of an image
> or an exe: *"what about just exe builded in ./bin"*, *"frontend is builded as one"*, *"oh its like app_development"*,
> *"can we have pipeline build frontend -> use in app_development.exe -> build app_development.exe -> place in bin"*.
> When it is rebuilt — A after each commit (recommended) · B only on the owner's command · C after every slice's green:
> *"B"*, against my recommendation. Whether the pipeline also applies that commit's migrations to the stable database —
> A it migrates, then starts the exe (recommended) · B the owner runs `san migrate` himself first · C an empty, re-seeded
> stable database on every build: *"B"*, against my recommendation. How the stable database gets its first data — A seeded
> once with the dev fixtures, `san seed` (recommended) · B a one-time copy of the dev database · C the root login only:
> *"A"*.

**The verdict.** A stable build of the whole app runs on this machine beside development: one
`app_development.exe` in `./bin` — not a Docker image. The frontend's production build is inside the exe, served on the
same port as the API. A pipeline makes it: build the frontend → put it into app_development → build
`app_development.exe` → place it in `bin`. It is rebuilt **only when the owner runs the command** — never on its own
after a commit or a green. The pipeline never migrates: the owner runs `san migrate` on the stable database by hand
first, as for [`san deploy`](#san-deploy-ships-one-service-to-cloud-run).

| | |
| --- | --- |
| what runs | the same entry point as the dev server, `backend/cmd/app_development` — every service — plus the screens |
| when it is rebuilt | only on the owner's command (B). A commit or a tester green changes nothing in `bin` |
| *(Not asked — the build's defaults)* | built from a commit exported out of git, never the live tree · the commit's SHA stamped into the exe · the frontend embedded behind a build tag, so the dev build stays as it is · the frontend calls the server that loaded it (today's default, `http://localhost:8080`, is the dev server) · its own port, database and Pub/Sub project · the previous exe kept in `bin/stable/prev/` · `/bin/` gitignored |
| migrations | NOT in the pipeline (B) — `san migrate up-all --dsn <the stable database>` by hand, before the run |
| first data | seeded ONCE with the dev fixtures — `san seed` (root, dev logins, categories) on the stable database (A); never a copy of the dev database. *(Not asked — the build's default: the owner runs it by hand with the first-time setup, like the migrations; the pipeline never seeds)* |
| the pipeline | a pipeline file run by `go run ./tools/san pipeline run ./pipeline/<file>.yaml` — applying [san-runs-a-pipeline-file-later](../packages/san_ops_pipeline/context_decision.md#san-runs-a-pipeline-file-later); `san pipeline run` itself is not built yet (that decision's later step), so the build starts there |
| sibling | [san-deploy-ships-one-service-to-cloud-run](#san-deploy-ships-one-service-to-cloud-run) ships to the cloud; this one runs locally |
| ⛔ Not built | 2026-11-26 |

✅ **Built 2026-11-26** (uncommitted) — `go run ./tools/san pipeline run ./pipeline/stable.yaml`: exports a commit (`HEAD`, or `STABLE_COMMIT`) into `bin/stable/.build/<sha>/` with its submodules; a read-only preflight (the database must exist and hold every migration the commit carries, else it stops before the swap and prints the commands); the frontend built with `VITE_API_URL=same-origin` and embedded behind `-tags stable` ([backend/cmd/app_development/stable](../../../backend/cmd/app_development/stable/)); `go build -tags stable -trimpath` with the SHA stamped (`/healthz` answers `{"commit":"<sha>"}`; the dev build's answer is unchanged); `pubsub ensure` on `warehouse-stable` pushing to :8095; only the stable exe stopped, the previous kept in `bin/stable/prev/`, the new one started detached (outside the pipeline's job) and its `/healthz` awaited. Port :8095, database `warehouse_stable`, in-process cache, documents in `bin/stable/data/`. Proved end to end on a throwaway `warehouse_stable_probe` (migrated, `seed dev` + `seed categories`): `/healthz` with the commit, `/` and `/orders` = the app, a bundle as `text/javascript`, a dev sign-in from the same origin, the refusal of a missing migration, a second run's swap into `prev/`. The defaults it had to pick wait for the owner's confirm (slice 137 report).

🔄 *(2026-11-30, owner in revamp_dev's desktop chat: *"make staging have yaml config, not env"* — after his `san dev run` came up on `:8095` against `warehouse_stable`, because `bin/stable/start.cmd` `set` the stable's `ADDR`, `DATABASE_URL` … into his cmd window and they outlived it)* **The stable build is configured by a YAML file, not by environment variables.** The pipeline writes `bin/stable/config.yaml` (the port, database, origins, URLs, documents, Pub/Sub — what `stable.env` held) and `start.cmd` sets nothing; the dev build keeps its defaults + optional `config.yaml` + env. ⚠ My reading of *"not env"*: the stable exe reads its settings from the `config.yaml` beside the exe (found by the exe's own path, not the working folder) and the shell's environment does not override them — so no window can redirect it, and it leaks nothing. ⛔ Not built — backlog #172.

✅ **Built 2026-11-30** (uncommitted, backlog #172) — the pipeline's swap step writes `bin/stable/config.yaml` ([pipeline/stable/write_config.sh](../../../pipeline/stable/write_config.sh): every setting `stable.env` held, the same values, each a single-quoted YAML scalar so the DSN reads back exactly) instead of `stable.env`, and `start.cmd` sets nothing (`setlocal` + `cd`, so a window that runs it keeps its own variables and folder); a `stable.env` an older run left is removed by the next swap. The `-tags stable` exe reads the `config.yaml` beside `os.Executable()` and nothing else ([stable/config.go](../../../backend/cmd/app_development/stable/config.go), on `san_config`'s YAML provider): no file, an unreadable one, or one leaving out a setting that names a place (port, database, origins, URLs, documents, Pub/Sub) stops it at start, naming the file and the key — *(Not asked — the build's default: those keys are required, since each one's default is the dev server's)*. `PUBSUB_EMULATOR_HOST` became a Config field (`pubsub_emulator_host`) handed to the Pub/Sub client as its connection, so a shell's variable is never followed; the dev build still reads that variable, through Config. The dev build is otherwise unchanged (defaults → optional `./config.yaml` → env). Proved in a scratch folder on a throwaway database: `swap.ps1` on a scratch `bin`, then a window holding `ADDR=localhost:9999` and a wrong `DATABASE_URL` ran `start.cmd` → the exe answered `/healthz` on config.yaml's port against config.yaml's database, and the window's variables and folder were unchanged after; a missing or incomplete `config.yaml` was refused; an exe from before this change, started by the new `start.cmd`, read the same file through its folder (a roll back still works). The owner's switch is one pipeline run.

---

🔄 *(2026-12-01)* **The stable build lives in `build/staging/bin/`, not `bin/stable/`.** Owner, in revamp_dev's desktop chat, right after `san extension build` started packing into `build/extension/`: *"can staging inside build too, its before in ./bin, so ./build/staging/bin"*. So `pipeline/stable.yaml` writes everything it left in `bin/stable/` — the exe, `prev/`, `config.yaml`, `start.cmd`, `app.log`, `app.pid`, `COMMIT`, `data/documents/`, `run_settings.sh`, `.build/<sha>/` — into `build/staging/bin/`; `build/` is gitignored (and `/bin/` stays ignored for an old copy). The existing `bin/stable/` was moved there as it was (the stable exe was not running), so its documents and `prev/` exe stay. ⚠ my spec — only the folder moves: the names stay *stable* (`pipeline/stable.yaml`, `warehouse_stable`, `warehouse-stable`, port 8095) and this entry keeps its name; the decision text above keeps the old path as it was decided.

## the-regions-are-seeded-by-a-migration

> Owner (Heri), in `default`'s desktop chat (2026-11-27): *"B"*, **against my recommendation** — after *"is region service has automatically seeded ?"* (no: only `san region load-seed`, run by `san dev setup` step 9 and the test template; no migration inserts a row, and the stable database `warehouse_stable` read **0** regions and **0** `warehouse_infos` rows) and *"can it part of migration ?"* — to: A (recommended): `san migrate` loads the region seed itself right after region_service's migrations (`up` and `up-all`), the same code as `load-seed` reading the checkout's CSV, the test databases skipping it to keep their five-row fixture; B: a real migration — a generated `00003_seed_regions.sql` holding all 91,599 rows (~6–8 MB); every new edition another large migration, every test database carrying the 91k rows, clashing with the five-row e2e fixture; C: keep it a separate step, the stable build's preflight catching an empty `regions` and printing the command.

**The verdict.** Indonesia's regions are **seeded by a goose migration** of `region_service`: a SQL file generated from `db_migrations/seed/regions.csv`, holding every row. Any database that runs `san migrate up-all` — dev, stable, production, the test template — has the regions, with no separate step to forget. It reverses *the ROWS are not loaded here* (`00001_create_regions.sql`, [`san region`](../../tools/san.md#region)): the reason given — Postgres in Docker cannot read a host file — does not touch a migration that carries the rows as SQL.

| | |
| --- | --- |
| the file | `region_service/db_migrations/00003_seed_regions.sql`, generated — never hand-edited — by `san region build-seed` from the CSV it writes: batched `INSERT … ON CONFLICT (code) DO UPDATE`, so a database that already has the rows (dev, by `load-seed`) changes nothing |
| ⚠ my spec — a new edition | a NEW generated migration (the next number), the old one left as it was — a migration never changes once applied |
| ⚠ my spec — the down | deletes the rows it inserted; `00001`'s down still drops the table |
| ⚠ my spec — the test databases | the template migrates as every database does, then empties `regions` and loads its own five-row fixture as today, so no Go test or e2e spec sees 91k regions it did not ask for |
| stays | `san region load-seed` (the fixtures, a re-load by hand); `san dev setup` step 9 becomes a no-op on a migrated database |
| the stable database | its regions arrive with the next `san migrate up-all --dsn …/warehouse_stable` once this is built |

⛔ Not built — backlog #153.

✅ Built 2026-11-30 (#153, uncommitted): `san region build-seed` also writes `region_service/db_migrations/00003_seed_regions.sql` from `seed/regions.csv` — a header saying it is generated and by which command, 92 batched `INSERT … ON CONFLICT (code) DO UPDATE` statements that skip a row already holding its values (over a database `load-seed` filled, no row is rewritten), and a `-- +goose Down` deleting exactly its 91,599 codes, children first; 6,294,350 bytes, the same bytes on a second run. It is written once and never rewritten: a CSV of another edition is refused with nothing written (generating a new edition's next-number migration is not built). `region load-seed --replace` (empty, then load, one transaction; refuses Production) is how `san test full`'s template and the speed audit's keep their five-row fixture; `san_testdb` truncates `regions` after migrating (refusing a database not named `warehouse_test…`); `dev setup` step 9 writes nothing on a migrated database. Proved on a database of its own (`TestRegionSeedMigrationOnARealDatabase`): `migrate up-all` holds the CSV's 91,599 rows value for value, a second run rewrites nothing, the down leaves 0, the migration over `load-seed`'s rows rewrites nothing; `TestRegionSeedMigrationIsTheCSVInTheTree` pins the file to the CSV in the tree. A fresh template's database steps went from about 6 s to 12–13 s (`migrate up-all` +5–6 s). ⚠ `frontend/e2e/global-setup.ts`'s single-run path still loads its fixture without `--replace` — the e2e lane's one-line edit. Docs: [`san region`](../../tools/san.md#region).

🔄 *(2026-12-08)* **A new edition is a diff migration** (owner A) — [a-new-region-edition-is-a-diff-migration](#a-new-region-edition-is-a-diff-migration) replaces the *⚠ my spec — a new edition* row above (the whole edition again) and the build's "a CSV of another edition is refused".

---

## e2e-runs-locally-or-on-another-pc

> Owner (Heri), in `default`'s desktop chat (2026-11-27): *"i have new configuration called development.yaml"* — a gitignored file at the repo root:
>
> ```yaml
> e2e_test:
>   type: ssh # can be 'ssh' 'local'
>   headless: false
>   ssh: { host: 192.168.1.100, user: pdc, password: … }
> ```
>
> — then, asked what `type: ssh` should run there (A, recommended: the WHOLE run on that PC — server, database and browser — `san test` sending the commit and copying the report back; B: only the browser there, the server and database staying here; C: something else): *"we can run e2e test in local or in another pc"*. Read as **A**.

**The verdict.** An e2e run happens either **on this machine** (`type: local`, as today) or **wholly on another PC** (`type: ssh`) — its server, its database and its browsers there, so the run takes none of this machine's CPU. `development.yaml` at the repo root says which, and is never committed (`.gitignore`). `headless: false` opens the browsers on the screen of the machine that runs them.

| | |
| --- | --- |
| who reads it | `san test` — affected, smoke, full and accept runs alike, the tester's and a builder's |
| the other PC, today | `pdc@192.168.1.100` answers SSH; it takes a password and no key yet (`Permission denied (publickey,password)`). What it has installed (Go, Node, Docker, a checkout) not read yet |
| *(Not asked yet)* | how the commit reaches the other PC; how `san` logs in (the file's password, or a key); the tester's own checkout reading the file; what the other PC needs installed |

⛔ Not built — backlog #154.

🔄 *(2026-11-27)* **Settled in chat — `san` logs in with the file's password.** Owner: *"password is okay, i gitignored it"* — against my recommendation (A: an SSH key, `ssh-copy-id` once, the `password:` line removed; B: the password from `development.yaml`, read by `san` on every run; C: a key, its path in the file). So `san test` logs in to the other PC with `e2e_test.ssh.password` from `development.yaml`; the file stays gitignored, and no key is set up.

🔄 *(2026-11-27)* **Settled in chat — the commit travels over SSH, and the run is in Docker.** Owner: *"A, and can it when ssh run in docker ? in other pc the docker is installed"* — A, as recommended: `san test` sends the exact commit as a git bundle over the same SSH connection; the other PC keeps its own checkout and switches to that commit — nothing is pushed, and after the first run only what changed travels (B: the other PC pulls from GitHub, every snapshot pushed first; C: a shared network folder). And on the other PC the whole run happens **inside Docker**, which is installed there: one image carrying Go, Node and Playwright's browsers beside the Postgres, Redis and Pub/Sub containers it already uses, so that PC needs nothing else installed. ⚠ To scope when built: `san test` was built on Windows — 8 Windows-only spots in `tools/san/test_*.go` (`.exe`, `powershell`, `taskkill` …) need a Linux path inside the container. *(Asked next: what `headless: false` means in a container, which has no screen.)*

🔄 *(2026-11-27)* **Settled in chat — Docker Compose; the browsers show in Docker too.** Owner: *"with docker compose ? can in docker headless true ?"*, then, a moment later, *"sorry i mean headless false"* — to: a container has no screen, so what does `headless: false` do there? (A, my recommendation: always headless in Docker, `headless: false` for `type: local` only, a failed test's trace and video seen in the report; B: a virtual screen with noVNC, watched live from a browser; C: the other PC's real screen, Linux only). So on the other PC the run is **`docker compose`**: the repo's `docker-compose.yaml` (`postgres`, `redis`, `pubsub` under its profile) gains the e2e runner as one more service under its own profile, and `san test` starts them together there. And **`headless: false` holds in Docker too** — the browsers are shown, not A. *(Asked next: where they are watched — B or C.)*

🔄 *(2026-11-27)* **Settled in chat — the browsers show on the other PC's own screen.** Owner: *"no need pipe to my computer, just it showing in remote computer"* — C, against my recommendation (B: a virtual screen with noVNC, watched from this PC's browser). So with `headless: false` the runner container draws the browsers on the other PC's real display — nothing is streamed back to this machine. ⚠ That needs a display the container can reach: on a Linux desktop the X11 socket shared into the container (`DISPLAY`, `/tmp/.X11-unix`, `xhost +local:` once on that PC); on Windows, WSLg or an X server there. *(Asked next: the other PC's OS.)*

🔄 *(2026-11-27)* **Settled in chat — the other PC runs Linux.** Owner: *"my remote pc is running on linux"*. So the runner container shares that PC's X display (`DISPLAY`, `/tmp/.X11-unix` mounted; `xhost +local:` once in its desktop session) for `headless: false`. *(Not asked — the build's defaults: `san test` reads `development.yaml` at the root of the checkout it runs in, so the tester's own checkout `D:/pdcgo/warehouse_revamp_e2e` gets its own copy of the file; no file, or `type: local`, is today's run; the report and every failed test's trace and video are copied back to the same `e2e_report/` paths as a local run, so the tester reads them as it does today; one run at a time on the other PC.)*

🔄 *(2026-11-27)* **The owner edited `development.yaml` — a worker count per place.** *"check the config, i edited it"*: `e2e_test` now has `active: ssh` beside `type: ssh`, and one section per place — `ssh:` (`worker_test: 4`, with `host`, `user`, `password`) and `local:` (`worker_test: 1`). So a run on the other PC uses **4 workers** and a run on this machine **1** (his standing *one worker here, so my CPU isn't heavy*). ⚠ my reading — `worker_test` is `san test`'s `--workers N`: N whole Playwright runs at once, each with its own server and database; with `headless: false`, 4 sets of browsers on the other PC's screen. *(Asked: `type` and `active` both name `ssh` — which one picks the place.)*

🔄 *(2026-11-27)* **Settled in chat — `type` picks the place.** Owner: *"i remove active, type is enough"* — B (my recommendation was A, `active`). The file now reads `e2e_test.type` (`ssh` / `local`) — which names the section `san test` uses, `ssh:` or `local:`, each with its own `worker_test` — and `headless`; `active` is gone.

🔄 *(2026-11-27)* **Settled in chat — the other PC becomes the primary place for e2e.** Owner: *"if its okay, later all e2e test primarily use remote pc, include revamp tester bot too"*. Once the remote run is proven, **every e2e run uses the other PC first** — the `revamp_tester` bot's runs included (its checkout `D:/pdcgo/warehouse_revamp_e2e` gets its own `development.yaml` with `type: ssh`); `type: local` stays the fallback when that PC is off or unreachable. ⚠ my spec — two checkouts (a builder's and the tester's) then send runs to ONE PC, so the other PC runs one at a time behind a lock there, and a second run waits. *(Not asked yet — asked at the switch: whether the tester still asks before a full run once full runs no longer load this machine; whether a run falls back to local by itself when the PC is unreachable, or stops and says so.)*

🔄 *(2026-11-27, 18:0x)* **The other PC, read.** Ubuntu 26.04, 16 cores, 30 GB RAM, 851 GB free; git 2.53, Docker Compose v5.8.0, Docker running; GNOME on Wayland with Xwayland on `:0` (pdc logged in on seat0; its auth file `/run/user/1000/.mutter-Xwaylandauth.*`, renamed at every login), never sleeping on AC. ⚠ `pdc` is **not in the `docker` group** (`permission denied` on `/var/run/docker.sock`) — the one sudo step: `sudo usermod -aG docker pdc`, asked of the owner. For `headless: false` the runner mounts `/tmp/.X11-unix` and that auth file (`DISPLAY=:0`) — no `xhost` step after all.

🔄 *(2026-11-27)* The owner ran `sudo usermod -aG docker pdc`; a fresh SSH login reads `973(docker)` and reaches Docker 29.10.1. The PC reaches mcr.microsoft.com, proxy.golang.org and registry.npmjs.org (200 each), so the runner image builds there.

✅ **Built 2026-11-27 (backlog #154 — phase 1, and `affected --run` of phase 2; from `default`'s chat).** `development.yaml` is read by `tools/san/devconfig.go` (no file, or `type: local`: the run as always). With `type: ssh`, `san test smoke` and `san test affected --run` run wholly on the other PC (`tools/san/test_remote.go`, `test_remote_job.go`): the COMMIT (default HEAD, `--commit <rev>`) travels as a git bundle over the SSH login with the file's password — only what that PC lacks —, a job starts there detached and holds a lock for the whole run (one run at a time; a second waits and says so; a dead run's lock never blocks), fetches and checks out the commit by its SHA only (never a branch name a second sender could move), writes the report into its own `runs/<run id>/` folder, and the report comes back to `e2e_report/level2/` with `remote.json`. The runner is `docker-compose.yaml`'s `e2e-runner` under its own profile `e2e-remote` (`docker/e2e-runner/Dockerfile`: Playwright's image at the commit's version + Go). `headless: false` mounts that PC's desktop display and its cookie into the runner — no `xhost` change. First trial: `san test smoke` on HEAD `742e5e9a`, GREEN there — 11 passed in 1.0 min, the browsers on that PC's screen (the whole first run 15 min 48 s: images pulled, the runner built, `npm ci`, the Go modules). `full` and `accept-run` under `type: ssh` refuse for now (*set type: local*) — phase 2. Docs: [docs/tools/san.md](../../tools/san.md#test-on-another-pc).

🔄 *(2026-11-28)* **Settled in chat — the first whole full on the other PC is the tester's.** Owner: *"A"* — A, as recommended, to: which code should the first whole full test? (A: the tester's run, on its newest snapshot with its specs — the green that lets the slices waiting on the tester be committed — once the tester is switched; B: a full from the main checkout on `HEAD`, half an hour sooner, whose green commits nothing). So after phase 2 is green the tester is switched first — its checkout `D:/pdcgo/warehouse_revamp_e2e` gets its own `development.yaml` (`type: ssh`) and a snapshot carrying #154 — and its full run is the first whole one there. *(Asked next: the two switch questions — whether the tester still asks before a full run there, and what a run does when that PC is unreachable.)*

🔄 *(2026-11-28)* **Settled in chat — `ask_first`: a due full run starts without asking.** To: once full runs happen on the other PC, should the tester still ask before each one? (A, my recommendation: it measures, and a due full on the other PC starts by itself and is reported, while a full on this machine still asks; B: it asks every time, as now; C: one yes a day covers that day's due runs there.) The owner answered in the file: *"i edited development.yaml, i add ask_first: false"* — `e2e_test.ask_first: false`, beside `type` and `headless`. So with `ask_first: false` the tester **starts a due full run without the owner's yes** and reports its result in its chat; `true`, or no key, is the ask as today. It sits at `e2e_test`'s top, so it holds for whichever place `type` names — ⚠ with `type: local` that is a full run of 3+ h on this machine, unasked. *(Not asked — the build's default: the measurement still decides WHEN a full is due — `san test measure` — `ask_first` drops only the yes.)* Reverses, for this file's setting, [the-full-e2e-waits-for-a-measured-yes](../../development_lifecycle_decision.md#the-full-e2e-waits-for-a-measured-yes)'s ask and [the-tester-asks-for-the-full-run](../../development_lifecycle_decision.md#the-tester-asks-for-the-full-run).

🔄 *(2026-11-28)* **Settled in chat — an unreachable e2e PC stops the run and says so.** Owner: *"report it"* — read as B, against my recommendation, to: what does a run do when the other PC is off or unreachable? (A, my recommendation: smoke and affected fall back to this machine on 1 worker, a full stops and says so; B: every run stops and says so, until the PC is back or the owner sets `type: local`; C: everything falls back here, the full too). So under `type: ssh` no run ever falls back to this machine: `smoke`, `affected --run`, `full` and `accept-run` all stop before running anything, name the PC and why it was not reached, and the tester reports that in its chat; running here again is the owner's `type: local`.

✅ **Built 2026-11-28 (backlog #154 — phase 2; from `default`'s chat, uncommitted).** With `type: ssh`, `san test full` and `san test accept-run` run on the other PC too (`tools/san/test_remote_full.go`): `full` is the whole Level 3 on the commit there — its go test, its Storybook run and its e2e, with `--skip` / `--spec` / `--story` / `--go` — the e2e on `ssh.worker_test`'s 4 workers unless `--workers` is given, the frozen copy inside the runner's checkout; the report comes back to `e2e_report/runs/<stamp>/`, and `last_green.json` here moves only when the run moved its own there (a whole full, all green), to the fingerprint the runner took of the commit's checkout. `accept-run <stamp>` of a remote run is checked here on the returned report (a refusal sends nothing), then re-runs the load-failed files there, on that run's commit, in its own folder. Each run prunes, under the lock, its own sender's run folders past the newest 10, old san builds, submodule tars and runner images. The tester's forms (`affected --files … --run --isolated`, `smoke --isolated`, `full --copy-dir …`, `accept-run <stamp>`) run there unchanged — `--isolated` and `--copy-dir` ignored with one line — and two senders never share a ref, a run folder or a report (`refs/san-send/<sender>/<sha>`). `e2e_test.ask_first: false` turns `san test measure`'s due line into *ask_first: false — start the full run on <place>: …* (`true` or no key: the ask). An unreachable PC — the SSH dial (10 s), the login, or its docker — stops `smoke`, `affected --run`, `full` and `accept-run` before anything is built or sent, with one line naming the PC and why, and **exit 69** (a red run exits 1). Trials on the other PC: T1 `affected --run` (13 passed); T2 a partial full on 4 workers (12 passed, after a fix for Linux's `node_modules/.bin` symlinks); T3 `accept-run` (the refusal, here and there); T4 a narrowed go + Storybook full (go 1 passed, stories 5 passed — after a fix for vitest's coloured summary, which had read 0). The first WHOLE full there is the tester's (the owner's "A" above). Docs: [docs/tools/san.md](../../tools/san.md#test-on-another-pc).

🔄 *(2026-11-28, the tester's desktop chat, 11:52)* **The tester's switch, and how it reads `ask_first`.** Owner: *"A"*, as recommended, to the tester's *"move the tester's runs to the remote PC now?"* (A: #154 in a snapshot, the tester copies `development.yaml` into its worktree and proves a remote `affected --run` on one snapshot, then its snapshot and acceptance runs go to the PC, full runs here until phase 2; B: wait for phase 2 and switch all at once). Its worktree has held a copy of the owner's file since 11:51; since `1e63a94c` (13:12, phase 1 in it) its `affected` runs go to the PC. On `ask_first` the owner said there *"its for configuration to ask before e2e test or not"*, and the tester told him its reading, unanswered since: **no ask for a due full on the PC; a full that can only run on this machine still asks** — the line above (*"it holds for whichever place `type` names"*) is narrowed to that reading, which `measure`'s line supports by naming the place. Phase 2 reaches the tester in snapshot `20261128-133451-154-p2-full-and-accept-run-on-the-e2e-pc` (6bafc3c0): from it, its full and accept runs go to the PC too, and `full_run_after.sh` stops setting the file aside.

🔄 *(2026-11-28)* **Settled in chat — one `development.yaml`: the main checkout's.** Owner: *"true configuration in D:/pdcgo/warehouse_revamp/development.yaml right ?"*, then *"A"*, as recommended, to: how does his file reach the tester? (A: `san` reads it directly — from a git worktree such as the tester's it finds the main checkout and reads ITS file; the tester's copy is deleted; B: the tester copies it at the start of every check; C: two files kept in step by hand). So `san` reads `D:/pdcgo/warehouse_revamp/development.yaml` from every checkout of this repo; a worktree's own copy is ignored. *(Not asked — the build's default: a folder that is no git checkout — a frozen copy, a test's temp folder — reads its own file, as before.)*

⛔ *(2026-11-28, minutes later)* **The line above is withdrawn — B instead.** Owner, during the build of A: *"sorry B is better"* — B, against my recommendation (A). The `san` change for A was undone before anything ran (`tools/san/devconfig.go` is back to snapshot 6bafc3c0). 🔄 **Settled: the tester copies the owner's file at the start of every check.** Before any `san test` — every wake of its routine, and any run from its own chat — it copies `D:/pdcgo/warehouse_revamp/development.yaml` over its worktree's `D:/pdcgo/warehouse_revamp_e2e/development.yaml` when they differ (`cmp -s` — never printed), so the main checkout's file stays the one the owner edits; `san` still reads the file at the root of the checkout it runs in. *(Not asked — the build's default: the owner's file gone → the worktree's copy is removed too, and the run is local.)*

⛔ *(2026-11-28, minutes later)* **B is withdrawn — back to A.** Owner: *"what about A option before ? we rely on git ?"* — answered: A runs no git command and puts nothing in git; `san` reads two small files git wrote when the tester's worktree was made (its `.git` file's `gitdir:` line, that folder's `commondir`) to find the main checkout — and then *"switch A"*, as recommended. 🔄 **Settled: `san` reads the main checkout's `development.yaml` from every checkout of this repo** — the tester's worktree included; a worktree's own copy is ignored, and the tester's copy is deleted once its san has this. *(Not asked — the build's default: a folder that is no git worktree — a frozen copy, a temp folder, a separate clone — reads its own file, as before.)*

🔄 *(2026-11-28)* **Settled in chat — the e2e PC may run 10 workers.** The owner set `e2e_test.ssh.worker_test` to 8, then 10, in `development.yaml`; `san` allows 1 to 6 (`maxWorkers`, `tools/san/test_workers.go` — 3 is the most measured, on THIS PC), so every `san test` command refused (`worker_test 10 — want 1 to 6`), the tester's next run included. To: A (my recommendation): set it to 6 or less for now, a raised cap later as a measured slice; B: raise `san`'s cap so the e2e PC can run 10 — a change in the files #161 edits, so after it, and until then no test run starts. Owner: *"B"*. **The verdict:** the cap is per place — the e2e PC (`ssh:`) takes the owner's `worker_test` up to a typo guard well above 10; this PC (`local:`, `--workers` on a local `san test full`) keeps 1 to 6. *(Not asked — the build's defaults:)* the e2e PC's guard is 16; the e2e PC's own `san` (the one its Docker Compose runs) accepts the same number; what 10 workers need there — ports, databases, Postgres connections, memory — is checked and reported, not assumed. ⛔ Not built — backlog #164.

✅ Built 2026-11-28 (#164, `san` only: the worker cap is per place — the e2e PC 1 to 16 (`ssh.worker_test`, a `--workers N` sent there, and the san its runner starts, which knows its place by `SAN_E2E_IN_RUNNER` — no `development.yaml` in its checkout), this machine 1 to 6 (`local.worker_test`, a local `san test full --workers N`), each `worker_test` checked against its own place; the owner's 10 plans as w1…w10 on :8181–8190 / :5181–5190 and `warehouse_test_w1`…`_w10`. Checked, not measured: ports fit 16 of 40 pairs; Postgres there has its default 100 connections for 10 unbounded API pools; about 15 GB at THIS machine's 1.5 GB a worker, against a RAM no file records; a remote `w9` never meets this machine's repro `w9` — [workers on the e2e PC](../../tools/san.md#workers-on-the-e2e-pc))

✅ Built 2026-11-30 (#168, `san` only — from the Bot Chat, uncommitted): **a run sent to the e2e PC is capped by its plan**, never a fixed figure — the job's `timeout` there is the plan made here as the dry run makes it (`tools/san/test_remote_cap.go`): an `affected --run`'s batch caps one after another on the runner's one seat, a `full` run's go test and Storybook caps plus its slowest worker's batch caps, an `accept-run`'s re-run caps — each + the template, the HTML report's merge, a cold first run (20 min) and a margin (a tenth, at least 10 min); smoke keeps its 30 min 20 s, the least of every kind. Until then `affected` and `accept-run` had 3 h — a 194-spec affected set (about 4 h there) was killed at exit 124 every time — and `full` 24 h, a guess. The dry runs print it (2026-11-30: the inventory migration's 208-spec `affected --run` 13 h 9 min; the full on 6 workers 3 h 49 min). And the plan there now reads exactly this checkout's spec times: every `run.json` holding a spec's newest time travels with `full` and `affected --run` (before, the newest 8, with `full` only) — the reason 3 of the 37 batches of the 6-worker full run `20261129-090520` were cut at their own caps with no failure: 138 of 196 specs had been estimated from test counts, those three batches at 572 / 455 / 318 s where the recorded times said 914 / 823 / 611 s. Not built: a batch's cap beside many workers (8 there ran a batch up to 3.95× its estimate, past the 3×) — open. Docs: [how long a run there may take](../../tools/san.md#how-long-a-run-there-may-take).

🔄 *(2026-11-30, backlog #170)* The template's cost in every cap is **45 s**, measured (30.0–36.9 s in a fresh copy folder, the Go code recompiled there; was 20 s): smoke's cap on the e2e PC is **30 min 45 s**, the 208-spec `affected --run` example 13 h 9 min, a 6-worker full run 3 h 49 min ([san.md](../../tools/san.md)).

🔄 *(2026-12-04, ~23:38, the tester's Telegram chat)* **Settled — beside more than 6 workers a batch may run N × its estimate.** Owner: *"B — N workers × its estimate"* — B, as recommended, to the tester's *"With more than 6 workers on the e2e PC, how long may one batch run before it's cut?"* (B: N workers × its estimate; A: 3 × the estimate × the PC's measured slowdown at that count; C: keep 3×, fine at 6 workers). At 6 workers the worst batch ran ×2.3–2.6 its estimate, at 8 ×3.95 (16 of 38 batches cut in `20261128-164739`). So a batch's cap is max(3, N) × its estimate (N = the run's worker count; the floors 9m50s / restock 25m0s stay), and the run's own cap follows that plan (#168). ⛔ Not built — backlog #269.

✅ **Built 2026-12-05 (backlog #269, `san` only — from revamp_dev, uncommitted):** beside N workers a batch's cap is max(3, N) × its estimate (`capHeadroomFor`, `tools/san/test_workers.go`) — 3× on 1–3 workers as before, 6× at the owner's 6, 8× at 8; the floors stay (9m50s beside other workers; on one worker 9m50s / restock 25m0s). The run's own cap on the e2e PC still adds up the slowest worker's batch caps (#168): `full --dry-run` on 6 workers, 2026-12-05, 3h11m18s → 4h10m13s (w3's 8 batch caps 1h34m59s → 2h28m32s). The dry run prints *capped at 6× its estimate (max(3, workers))* and `--workers`' help says it. Docs: [the batches and their caps](../../tools/san.md#the-batches-and-their-caps).

## the-developer-extension-pushes-test-drafts

> Owner (Heri), in revamp_dev's desktop chat (2026-12-01): *"can we have new project typescripts inside that, name it "PDC Developer Extension", its use chakra ui, first functionality is test create draft order"*, then *"folder name is dev_extension"* — and, asked what *test create draft order* should do (A, recommended: a popup form — team, shop, warehouse, how many lines — that fills realistic fake data, pushes it through `OrderDraftPush` and links to the new draft; B: read the marketplace order page open in the browser and push that; C: A now, B as the next tool): *"A"*.

**The verdict.** `typescripts/dev_extension` is a new project in this repo: **PDC Developer Extension**, a Chrome extension built with Chakra UI. Its first tool pushes a **test draft order** — fake but realistic — through the same `OrderDraftPush` the third-party app uses ([drafts-exist-only-for-the-third-party-app](../../business/order/context_decision.md#drafts-exist-only-for-the-third-party-app)), so a developer makes drafts without that app.

| | |
| --- | --- |
| ⚠ my spec — the stack | Manifest V3, a popup; Vite + React 18 + TypeScript + Chakra UI v3 on `frontend/`'s versions, in its own `package.json` |
| ⚠ my spec — the generated code | it imports `frontend/src/gen` — no second buf output, `proto/buf.gen.yaml` unchanged |
| ⚠ my spec — signing in | the web app's own login (`AuthService.Login`, renewed by `CheckAccess`) in the popup; the token in the extension's storage; the API address a setting (`http://localhost:8080` by default) |
| ⚠ my spec — what it sends | `source = "pdc-dev-extension"`; `external_id = DEV-<yymmdd>-<6 characters>`; *Push again* re-sends the same id, so the update path (`created = false`) is testable too |
| ⚠ my spec — its checks | typecheck, build, unit tests of the fake-data builder; no e2e — a developer tool, outside the tester's lane |

These defaults were stated with the question; the owner's *"A"* left them standing.

⛔ Not built — backlog #197.

✅ *(2026-12-01)* **Built** — backlog #197, `typescripts/dev_extension` ([its README](../../../typescripts/dev_extension/README.md)). The tool reads the draft back after the push (`OrderDraftDetail`) and shows the lines the server stored and whether the address matched one region (the order form's pre-fill); the address is a random real place read down region_service's four levels. Teams offered: the person's selling teams, plus every selling team for Root or the Administrator in the root team (an override push); shops: the team's open shops the person may write on (`writable`). Smoke-run as `seller` against a throwaway API on the dev database: create (3 lines, region matched), *Push again* → updated, minimal → created; the four test drafts deleted after.

🔄 *(2026-12-01)* **`san` builds it.** Owner, in the same chat: *"can we get in san, san extension build ?"*. So `go run ./tools/san extension build` ([tools/san/extension.go](../../../tools/san/extension.go), [docs/tools/san.md](../../tools/san.md#extension-build)) runs `npm install` in `typescripts/dev_extension` when its packages are missing or older than `package.json` / `package-lock.json` (`--install` forces it), then `npm run build`, and prints the `dist` folder to load unpacked. ⚠ my spec — a command of its own under a new `extension` group, not a pipeline file: the owner named the command; a machine command (no database).

🔄 *(2026-12-01)* **It also packs a zip.** Owner: *"when build extension with san, can it place to root project/build/extension/dev_extension.zip"*. So `san extension build` packs `dist`'s contents into `build/extension/dev_extension.zip` at the repo root after the build — `manifest.json` at the zip's top, **one copy** replaced on every build (written beside it, renamed over it; a failed pack keeps the last good zip). ⚠ my spec — `dist/` stays (Chrome's *Load unpacked* takes a folder, never a zip: the zip is for another PC, unzipped then loaded); `/build/` added to `.gitignore`.

🔄 *(2026-12-02)* **`san extension build` now names the extension.** San Warehouse Extension (the CS extension built from
`frontend/` — [the-san-warehouse-extension-is-a-second-build-of-the-frontend](../frontend/san_warehouse_extension_decision.md#the-san-warehouse-extension-is-a-second-build-of-the-frontend))
is built by the same command: `san extension build dev_extension` builds this one alone, with its steps unchanged; no
name builds both.

---

## a-new-region-edition-is-a-diff-migration

> Owner (Heri), in chat (2026-12-08, `revamp_dev` desktop chat): *"A"*, as recommended — to *"6 of 8: the next region edition. Indonesia's regions (91,599 rows, provinsi down to desa) are loaded into every database by a generated migration, as you decided on 27 Nov. A migration can never change once it has run, so when a new official edition of the region list comes out, `san region build-seed` refuses it. How should a new edition load? **A** (recommended): the next migration holds only the difference: rows added, changed or removed since the last edition. Its down restores the previous edition. This keeps each migration small. **B**: the next migration holds the whole edition again (about 6 MB each time), plus deletes for removed codes. **C**: keep refusing, and write that migration by hand when a new edition arrives."* (asked first in the backlog's *Waiting on the owner* after #153, 2026-11-30).

**The verdict.** A new edition of `db_migrations/seed/regions.csv` is shipped as a **diff migration**: `san region build-seed` compares the new CSV with the edition the migrations already hold and writes the NEXT-numbered `region_service` migration with only the rows that changed. It replaces [the-regions-are-seeded-by-a-migration](#the-regions-are-seeded-by-a-migration)'s *⚠ my spec — a new edition* (the whole edition again) and its *refuses a different CSV edition for now*.

| | |
| --- | --- |
| up | inserts the added codes, updates the changed ones (`ON CONFLICT (code) DO UPDATE`, skipping a row already holding its values), deletes the removed ones (children first) |
| down | restores the previous edition exactly: re-inserts the removed rows, puts the changed rows' old values back, deletes the added codes |
| stays | `00003_seed_regions.sql` and every applied migration — never rewritten; the same CSV twice writes nothing; the test databases' five-row fixture as today |
| ⚠ my spec — "the edition the migrations hold" | read from the generated migrations themselves (00003 + every diff after it, applied in order), not from a database — the command needs no DSN |
| ⚠ my spec — a removed code still used | a removed desa/kecamatan code an order, address or warehouse still names is reported by the command (counts per table, from the dev DB when one is reachable) and the delete is still written (the builder checks first which tables hold a region code and how) |

⛔ Not built — the build card is filed on the board (`kanban_backlog.py new`, tier 4).

✅ **Built 2026-12-08** (#315, `san` only, uncommitted): `san region build-seed` reads the edition the generated migrations hold — `00003_seed_regions.sql`, then every `<n>_seed_regions_diff.sql` after it, their Up sections replayed in version order (`regionEditionChain`, [tools/san/region_edition.go](../../../tools/san/region_edition.go)); another edition in the CSV is written as the next-numbered `<n>_seed_regions_diff.sql` (the number after every migration in the folder, created exclusively — never over a file). Up: the added and changed rows by `INSERT … ON CONFLICT (code) DO UPDATE` skipping a row already holding its values, one statement per level (provinsi first, so a new kecamatan is there before its new desa), then the removed codes deleted, children first; down: the removed rows and the changed rows' old values the same way, then the added codes deleted. The same CSV again writes no migration; `00003` is never rewritten. `TestRegionSeedMigrationIsTheCSVInTheTree` now walks the chain — each file byte for byte its render, and the edition they hold together the CSV. Proved on a scratch CSV pair (6 kept, 3 changed, 4 removed, 4 added): the diff sorts every code; up over the old edition is the new one and down over the new one the old, in Go and on a scratch database (value for value, a second up rewriting nothing); over `load-seed`'s rows of the new edition the diff rewrites none; a fixture database migrates up and down without an error; `--from-csv` twice writes one migration; 7 mutants killed. *(Not asked — the build's defaults:)* `--from-csv <file>` takes the edition from a CSV of the seed's shape instead of the download; a row whose parent is not in the table is skipped (`WHERE … EXISTS` the parent) — what lets `san_testdb`'s emptied `warehouse_test`, which is migrated in place, take a diff without a foreign-key error, while on every other database each parent is there. ⚠ my spec — *a removed code still used*, checked: **no table holds a region code today** — an order's and a draft's address are names ([an-address-is-plain-names](../../business/order/context_decision.md#an-address-is-plain-names); `selling_service` 00045/00046 dropped the four `_code` columns), and `warehouse_infos.location` is text. So the report reads the local dev database's columns named `provinsi_code` / `kabupaten_code` / `kecamatan_code` / `desa_code` / `region_code` (outside `regions`) and counts the rows naming a removed code per table — today it says none exists; an unreachable dev database is one line, never an error. Docs: [`san region`](../../tools/san.md#region), [the seed's README](../../../backend/services/region_service/db_migrations/seed/README.md).
