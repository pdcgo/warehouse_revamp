# Decisions — `table_mirroring/context.md`

What the owner decided about [context.md](./context.md), recorded before it was acted on.
**Append-only.** Each entry carries what it decided and why.

| Decision | |
| --- | --- |
| [the-track-schema-lives-in-the-old-database](#the-track-schema-lives-in-the-old-database) | `<schema>_track` is created inside the database being tracked, so the diff is one SQL join and only changed rows leave it |
| [the-mirror-runs-on-a-schedule](#the-mirror-runs-on-a-schedule) | the package is called again and again by a scheduled job, not once for a cut-over, so the cost of one run is paid every run |
| [the-caller-keeps-the-before](#the-caller-keeps-the-before) | the package hands over the row as it is NOW (`Data`); whoever needs the earlier version records it on their own side |
| [deletes-are-reported-and-a-mass-delete-stops-the-run](#deletes-are-reported-and-a-mass-delete-stops-the-run) | a row gone from the source is reported as `deleted` (ID only), and a run whose deletions pass a limit in `configurations` sends nothing and fails |
| [hashtext-stays-and-the-settings-are-pinned](#hashtext-stays-and-the-settings-are-pinned) | the row hash stays `hashtext(t::text)` (32-bit), and the scan pins the session settings that change how a row prints |
| [only-single-column-keys-are-supported](#only-single-column-keys-are-supported) | a table is tracked only if its primary key is one integer column (`ID uint64`); any other table is refused, join tables included |
| [the-delete-guard-is-ten-percent-over-fifty](#the-delete-guard-is-ten-percent-over-fifty) | the run stops only when its deletions are over 50 AND over `max_delete_percent` (default 10) of the table's tracked rows; a purge goes through by raising the value |
| [an-overlapping-run-skips-the-table](#an-overlapping-run-skips-the-table) | a per-table advisory lock; a run that finds it held scans nothing and returns `ErrStillRunning` |
| [the-package-creates-its-track-schema](#the-package-creates-its-track-schema) | the first `TrackTable` call creates `<schema>_track` and its tables itself — no separate setup step |
| [a-table-is-started-over-with-tracktablereset](#a-table-is-started-over-with-tracktablereset) | one table's tracking is started over with `TrackTableReset` under the run's per-table lock; the next run sends every row `new` |
| [a-run-stays-one-transaction](#a-run-stays-one-transaction) | a run stays one transaction; the owner handles how it meets the old system's migrations with his own transactions |
| [a-query-is-tracked-like-a-table](#a-query-is-tracked-like-a-table) | his proposal: tracked_tables gains name, type (table or view) and query_hash; TrackWithQuery / TrackWithQueryDrop track a named query's rows |
| [a-tracked-query-is-a-stored-view](#a-tracked-query-is-a-stored-view) | TrackWithQuery stores its query as the view <schema>_track.<name>_view, so cleanup stays inside the track schema |
| [a-tracked-query-has-a-several-column-identifier](#a-tracked-query-has-a-several-column-identifier) | a tracked query's identifier is one or more columns of any type; its changes carry Key []any; tables keep their one integer key |
| [a-changed-query-starts-over-fresh](#a-changed-query-starts-over-fresh) | a tracked query whose hash differs is dropped and made again (view and track table); every row comes new on the next run |
| [the-caller-keeps-a-query-identifier-unique](#the-caller-keeps-a-query-identifier-unique) | the package does not check a tracked query's identifier for repeats; the query's author keeps it unique |
| [a-tracked-query-is-read-once-per-run](#a-tracked-query-is-read-once-per-run) | a run over a tracked query reads it once, in identifier order, through a cursor; tables keep their pages by key |
| [the-tracked-list-is-read-with-tracktablelist](#the-tracked-list-is-read-with-tracktablelist) | TrackTableList lists a schema's tracked tables and queries with type, hash, rows tracked and last ack |
| [the-tracked-query-build-defaults-are-confirmed](#the-tracked-query-build-defaults-are-confirmed) | the owner confirmed #533's eleven build defaults as sent; the card is released |

---

## the-track-schema-lives-in-the-old-database

> Owner (2026-11-04), asked as *"where does the track state live — A: in the old database, as drafted (only changed
> rows cross the network, needs permission to create a schema on production), or B: in the revamp database (old
> database stays read-only, every run streams every row's id and hash)?"* — **"for 1, old database"**, as recommended.

**The verdict.** The track schema (`public_track` for `public`) is created in the same database as the tables it
tracks, as `context.md` §Core Concepts draws it. Finding new and changed rows is one query that joins the source
table to its `_track` table, so only the rows that differ are sent to the caller.

```mermaid
flowchart LR
  subgraph OLD["old database"]
    SRC["public.users"]
    TRK["public_track.users_track"]
  end
  SRC -->|"hash each row, join on id"| DIFF["new, modified and deleted rows"]
  TRK --> DIFF
  DIFF -->|"only the changes"| CALLER["caller's handler"]
  CALLER -->|"Ack writes the hash"| TRK
```

| | |
| --- | --- |
| Where the track tables live | a `<schema>_track` schema in the tracked database |
| What leaves that database per run | only the changed rows |
| What is given up | the old database is no longer read-only to the package: it needs a role allowed to create one schema and write to it |

**What it does NOT settle.** Which database role creates and owns the track schema, and whether the package creates
it on first run or a one-off setup step does.

⛔ Not built. Nothing exists yet; there is no `backend/pkgs` package for table mirroring.

🔄 *(2026-11-04)* **Settled by [the-package-creates-its-track-schema](#the-package-creates-its-track-schema)**: the package creates the schema on its first call. Which role it connects with is still an operations step.

✅ **Built 2026-11-04.** In [backend/pkgs/san_table_mirroring](../../../../backend/pkgs/san_table_mirroring/). `changedQuery` hashes ONE page of source rows (the next 1.000 keys, an index range) and returns only the new and differing ones; each row looks its track row up by key in a correlated subquery. As a join the planner hashed the whole track table once per page (measured on 200.000 rows), so a run cost a pass per page. `TestPerf_TrackTable` (`-tags perfaudit`) refuses a seq scan in either page plan: 200.000 rows with nothing changed take 0.6 s.

---

## the-mirror-runs-on-a-schedule

> Owner (2026-11-04), asked as *"is this a one-time migration that runs until switch-over, or a long-running
> sync?"* — **"later we used this package in scheduled"**.

**The verdict.** The package is a building block for a job that runs on a schedule, again and again. It is not a
one-shot copy. Every run hashes every row of every tracked table, so what one run costs is paid on every run.

| | |
| --- | --- |
| How it is called | repeatedly, by a scheduled job |
| What this makes necessary | reading the table in pages (`id > last ORDER BY id LIMIT n`) instead of all at once; writing acks in batches; a per-table lock so two overlapping runs cannot process the same rows twice |

**What it does NOT settle.** The schedule interval, the page size, and what a run does when the previous run is
still going (skip, or wait).

⛔ Not built.

🔄 *(2026-11-04)* **Settled by [an-overlapping-run-skips-the-table](#an-overlapping-run-skips-the-table)**: a run that finds the previous one still going skips the table with `ErrStillRunning`. The interval stays the scheduler's choice; the page size is a build detail (1,000 rows).

✅ **Built 2026-11-04.** Pages of 1.000 keys behind a cursor; the overlap lock is [an-overlapping-run-skips-the-table](#an-overlapping-run-skips-the-table). Besides `Ack` (one round trip, ≈1 ms here) there is `AckAll(db, changes)`, which writes a batch in a few statements: 200.000 rows acked per 1.000 took 15 s. `TestPagesCoverEveryRowOnce`, `TestAckAllWritesWhatAckWould`, `TestPerf_TrackTable`.

---

## the-caller-keeps-the-before

> Owner (2026-11-04), asked as *"what is `Before` for — the track table stores only a hash, so either drop it or
> store a copy of every row"* — **"sorry, we cant get before data, let who using this package record before in
> their own."** The owner's own edit of `context.md` the same day replaced `Before` / `After` with one `Data T`
> and added `ChangeTypeDeleted`.

**The verdict.** The package never stores row contents, only each row's id, last hash and last change time.
`Change.Data` is the row as it is now. A caller that needs the previous version (to diff, or to audit) keeps its
own copy, for example the mirrored row it already wrote on the revamp side.

| | |
| --- | --- |
| What a change carries | `ID`, `Change`, `CurrentHash`, `LastHash`, `Data` (the row now) |
| What the track table stores | id, last hash, last change time — no row contents |
| What is given up | the package cannot say WHAT changed in a row, only THAT it changed |

**What it does NOT settle.** What `Data` holds for a `deleted` change. The row no longer exists in the source, so
there is nothing to read; the caller has only the `ID`.

⛔ Not built.

🔄 *(2026-11-04)* **Settled by [deletes-are-reported-and-a-mass-delete-stops-the-run](#deletes-are-reported-and-a-mass-delete-stops-the-run)**: a `deleted` change carries `ID` and `LastHash` only, and `Data` is the zero value of `T`. The caller finds the old row in its own copy by `ID`.

✅ **Built 2026-11-04.** `Change[T]{ID, Change, CurrentHash, LastHash, Data}` as in `context.md`; a deleted change carries the zero `T`. `TestAHardDeleteIsSentAsDeletedAndItsAckForgetsTheRow`.

---

## deletes-are-reported-and-a-mass-delete-stops-the-run

> Owner (2026-11-04), asked as *"deleted rows — A: report `deleted` (ID only), `Ack` removes the track row, and a run
> stops before sending anything if its deletions pass a limit stored in `configurations`; B: report `deleted` with no
> guard; C: no delete detection, only soft deletes reach the caller"* — **"yes A"**, as recommended. It builds on the
> owner's own edit of `context.md` the same day, which added `ChangeTypeDeleted`.

**The verdict.** A hard delete in the source (`DELETE FROM users WHERE id = 7`) leaves a track row with no source row.
Every run finds those with the reverse join and reports each one as `deleted`. A soft delete needs nothing new: the
row stays, its hash changes, and it arrives as `modified` with its `deleted_at` filled in.

Because the mirror runs on a schedule ([the-mirror-runs-on-a-schedule](#the-mirror-runs-on-a-schedule)), one run
can catch the source half-empty, for example while a table is being truncated and refilled or restored. Without a
guard, that run would report every row deleted, and a caller that mirrors deletes would empty its copy. So the run
counts its deletions BEFORE it hands over any change. Over the limit, it sends nothing at all (no `new`, no
`modified`, no `deleted`) and returns an error naming the table, the count and the limit.

```mermaid
flowchart TD
  RUN["run for one table"] --> COUNT["count track rows with no source row"]
  COUNT --> CHECK{"deletions over the limit in configurations?"}
  CHECK -->|"yes"| STOP["send nothing, return an error with table, count and limit"]
  CHECK -->|"no"| SEND["send new, modified and deleted changes"]
  SEND --> ACK["Ack: new or modified upserts the hash, deleted removes the track row"]
```

| | |
| --- | --- |
| How a hard delete is found | `_track` rows whose id has no row in the source table (LEFT JOIN, source id IS NULL) |
| What a `deleted` change carries | `ID`, `LastHash`; `Data` is the zero value |
| What `Ack` does on `deleted` | removes the track row, so the same id coming back later arrives as `new` |
| The guard | checked before anything is sent; the limit lives in `configurations` (named in the discussion as `max_delete_percent`, e.g. 10) |
| Over the limit | nothing is sent for that table, the run returns an error |
| What is given up | a genuine large purge in the old system halts that table's mirror until someone lets it through |

**What it does NOT settle.**
- The default limit, and whether it is one value for every table or one per table (`configurations` is name → value).
- Small tables: on a 3-row table, 1 deletion is 33%. A floor (e.g. "never stop for fewer than N deletions") may be needed.
- How an operator lets a genuine purge through: raise the limit for one run, or a force flag on the call.
- Tables whose key is two columns (join tables, where GORM hard-deletes on `Replace` / `Delete`), which `ID uint64` cannot carry.

⛔ Not built.

🔄 *(2026-11-04)* **Settled by [the-delete-guard-is-ten-percent-over-fifty](#the-delete-guard-is-ten-percent-over-fifty)**: one `max_delete_percent` for every table (default 10), a floor of 50 deletions, and a purge goes through by raising the value. Two-column keys: settled by [only-single-column-keys-are-supported](#only-single-column-keys-are-supported) (refused).

✅ **Built 2026-11-04.** `guardDeletes` counts before anything is sent; `sendDeleted` pages over the track table and probes the source by key; `Ack` of a deleted change removes its track row. `TestAHardDeleteIsSentAsDeletedAndItsAckForgetsTheRow`, `TestAMassDeleteStopsTheRunBeforeAnythingIsSent` (the stopped run sends not even its new and modified rows).

---

## hashtext-stays-and-the-settings-are-pinned

> Owner (2026-11-04), asked as *"the hash — A: `md5(t::text)::uuid` with the session settings pinned; B: keep
> `hashtext` and pin the same settings (32-bit, so a real change is missed about once in 4 billion changes); C: as
> drafted, nothing pinned"* — **"B is okay, because is row context"**, against my recommendation (A).

**The owner's reason, and it holds.** A hash is only ever compared with the SAME row's previous hash, never with other
rows, so there is no birthday effect across a table. The risk is the per-change one: an edit that happens to keep
the same 32-bit value, about 1 in 4.3 billion edits.

**The verdict.** The row hash stays `hashtext(t::text)` as drafted in `context.md` §How We Track Tables, so
`last_hash` is a 4-byte `integer`. What changes is the session: a row's text form depends on connection settings
(checked on the local Postgres 17: one `timestamptz` row printed `2026-11-04 03:00:00+00` under `TimeZone=UTC` and
`2026-11-04 10:00:00+07` under `Asia/Jakarta`, with two different hashes). So the scan transaction pins them with
`SET LOCAL` before it hashes anything.

| | |
| --- | --- |
| Hash | `hashtext(t::text)`, `integer`; `last_hash integer` in every `_track` table |
| Pinned in the scan transaction | `TimeZone`, `DateStyle`, `IntervalStyle`, `extra_float_digits`, `bytea_output` (`SET LOCAL`, to fixed values) |
| What is given up | a changed row whose new hash equals its old one is never sent, with no sign it was missed (about 1 in 4.3 billion edits) |
| What resends a whole table once | changing one of the pinned values; a column added to or dropped from the source table; a Postgres major upgrade that changes `hashtext`'s output (it is undocumented, so no promise covers it). Each reports every row `modified` once — a resend, not a loss — and the delete guard does not stop it |

**What it does NOT settle.** The exact pinned values. Any fixed set works; they only have to stay the same for the
life of the track tables.

⛔ Not built.

🔄 *(2026-11-04)* **Pinned values, as a build detail**: `TimeZone=UTC`, `DateStyle=ISO, MDY`, `IntervalStyle=postgres`, `extra_float_digits=1`, `bytea_output=hex` — changing any later resends every table once.

✅ **Built 2026-11-04.** `pinnedSettings` (`set_config(…, true)` in the run's transaction). One addition beyond the five listed: `lc_monetary = 'C'`, because a `money` column prints its currency symbol from it. `TestTheHashDoesNotFollowTheSessionTimeZone` runs once in UTC and once in Asia/Jakarta; its control proves the unpinned hash differs, and with the pin removed the Jakarta run re-sent both rows.

---

## only-single-column-keys-are-supported

> Owner (2026-11-04), asked as *"tables whose key is not one `id` (e.g. a join table keyed on `user_id, team_id`) —
> A: single-column keys only, as drafted, others refused; B: the track table copies the source's key columns and
> `Change` carries `Key []any`; C: one text key for every table"* — **"leave it, so our package not supported that
> table"**, against my recommendation (B).

**The verdict.** The draft's shape stands: a `_track` table is keyed on the source's one `id`, and `Change.ID` is a
`uint64`. A table whose primary key is not a single integer column is not supported. `TrackTable` refuses it with an
error naming the table, before it creates or scans anything.

| | |
| --- | --- |
| Supported | a table whose primary key is ONE integer column |
| Refused, with an error naming the table | a two-or-more-column key (join tables such as `user_teams`), a single non-integer key (text, uuid), no primary key |
| What is given up | the package cannot mirror those tables. A join table's rows (memberships, roles) are invisible to it, and so are its hard deletes; changing one does not change the parent row's hash either |

**What it does NOT settle.** How the migration gets the refused tables, if it needs them. That is the caller's
concern, outside this package.

⛔ Not built.

✅ **Built 2026-11-04.** `resolveTable` refuses a two-column key, a text or uuid key, no key, and a schema or table name too long for its `_track` name (Postgres cuts at 63 bytes), all with `ErrUnsupportedTable` and before anything is created; a `T` with no field for the key column is refused too. `TestUnsupportedTablesAreRefusedBeforeAnythingIsCreated`.

🔄 *(2026-12-22)* **Tables unchanged; a query is not bound by it**: [a-tracked-query-has-a-several-column-identifier](#a-tracked-query-has-a-several-column-identifier) lets a tracked query carry a several-column identifier, so a join table can be tracked through a query.

---

## the-delete-guard-is-ten-percent-over-fifty

> Owner (2026-11-04), asked three small defaults at once — *"1. delete guard: one `max_delete_percent = 10` in
> `configurations`, never stop for 50 deletions or fewer, raise the value to let a purge through; 2. overlapping runs:
> per-table advisory lock, a run that finds it held skips the table with `ErrStillRunning`; 3. the package creates the
> track schema on its first run"* — **"ok"**, as recommended. This entry is item 1.

**The verdict.** The limit of [deletes-are-reported-and-a-mass-delete-stops-the-run](#deletes-are-reported-and-a-mass-delete-stops-the-run)
is one value for every table, `max_delete_percent` in `configurations`, read at the start of each run. A run stops
(sends nothing, returns an error naming table, count and limit) only when BOTH hold: more than 50 deletions, and more
than `max_delete_percent` of that table's tracked rows (counted before the run).

| | |
| --- | --- |
| Setting | `configurations` row `max_delete_percent`; 10 when the row is absent |
| Scope | one value for every tracked table |
| Floor | 50 deletions or fewer never stop a run, so a small table cannot trip it; fixed in the package |
| Example | 1,000 tracked rows: 80 deletions pass (8%); 120 stop it (12%). 200 tracked rows: 40 deletions pass (under the floor) |
| Letting a real purge through | raise `max_delete_percent`, run once, set it back |
| What is given up | between raising and resetting the value, every table runs unguarded |

⛔ Not built.

✅ **Built 2026-11-04.** `deleteFloor = 50`; `max_delete_percent` is seeded as `10` and read as 10 when absent. A build choice: a value that is not a number from 0 up is an ERROR, never the default, so a typo cannot switch the guard off. `*TooManyDeletesError{Table, Deletions, Tracked, LimitPercent, ConfigTable}` matches `ErrTooManyDeletes`. `TestTheGuardsFloorAndItsExactLimit` (30 of 40 passes; exactly 10% passes), `TestAMissingOrBadLimit`.

🔄 *(2026-11-05)* **Built detail changed:** the limit is now read and checked on EVERY run, not only when a run has more than 50 deletions. A typo then fails the next run of every table in that schema, instead of surfacing at the one mass delete it was meant to stop. `TestAMissingOrBadLimit` runs a table with no deletions under a bad value.

---

## an-overlapping-run-skips-the-table

> Owner (2026-11-04), asked three small defaults at once — *"1. delete guard: one `max_delete_percent = 10` in
> `configurations`, never stop for 50 deletions or fewer, raise the value to let a purge through; 2. overlapping runs:
> per-table advisory lock, a run that finds it held skips the table with `ErrStillRunning`; 3. the package creates the
> track schema on its first run"* — **"ok"**, as recommended. This entry is item 2.

**The verdict.** Because the mirror runs on a schedule ([the-mirror-runs-on-a-schedule](#the-mirror-runs-on-a-schedule)),
a slow run can still be going when the next one starts. Each run takes a Postgres advisory lock keyed on the tracked
table's schema and name. A run that finds it held does not scan, send or ack anything; it returns `ErrStillRunning`,
a distinct error the scheduler can log as a skip rather than a failure.

| | |
| --- | --- |
| Lock | Postgres advisory lock, one per tracked table (schema + name), tried without waiting |
| Lock held | nothing is scanned; `TrackTable` returns `ErrStillRunning` |
| Released | when the run ends, or when its connection drops, so a crashed run never blocks the next |
| What is given up | a table whose run always outlasts the interval is skipped every other time; the scheduler's log shows it |

⛔ Not built.

✅ **Built 2026-11-04.** `pg_try_advisory_xact_lock(hashtext('san_table_mirroring/run'), hashtext('<schema>.<table>'))` in the run's transaction, which only reads; `ErrStillRunning` is wrapped with the table name. `TestAnOverlappingRunSkipsTheTable`.

---

## the-package-creates-its-track-schema

> Owner (2026-11-04), asked three small defaults at once — *"1. delete guard: one `max_delete_percent = 10` in
> `configurations`, never stop for 50 deletions or fewer, raise the value to let a purge through; 2. overlapping runs:
> per-table advisory lock, a run that finds it held skips the table with `ErrStillRunning`; 3. the package creates the
> track schema on its first run"* — **"ok"**, as recommended. This entry is item 3.

**The verdict.** The first `TrackTable` call for a schema creates what [the-track-schema-lives-in-the-old-database](#the-track-schema-lives-in-the-old-database)
needs: `<schema>_track`, its `configurations` and `tracked_tables`, and the `<table>_track` table, all with
`IF NOT EXISTS`, and registers the table in `tracked_tables`. Later calls find them and go straight to the scan. A table
the package refuses ([only-single-column-keys-are-supported](#only-single-column-keys-are-supported)) is refused before
anything is created.

| | |
| --- | --- |
| Who creates the track schema | the package, on its first call |
| Separate setup step | none |
| What is given up | the database role the package connects with must be allowed to create a schema on the old database |

**What it does NOT settle.** Which role that is, and who grants it — an operations step on the old database.

⛔ Not built.

✅ **Built 2026-11-04.** `ensureTrack` runs in its own committed transaction (an `Ack` on another connection must see the tables), serialised by an advisory lock per track schema, and seeds `max_delete_percent`. `TestFirstRunSendsEveryRowNewThenNothing` checks all four tables.

---

## a-table-is-started-over-with-tracktablereset

> Owner (2026-12-22), asked as *"is there a function to reset tracking?"* — none (only the README's `DROP TABLE`
> recipe) — then *"should the package have one — A: add `ResetTable(ctx, db, "public.users")`: it takes the same
> per-table lock as a run (`ErrStillRunning` instead of resetting mid-run), empties `users_track`, and the next run
> sends every row as `new`; B: A plus `StopTracking`, which also removes the table from `tracked_tables`; C: keep it
> as SQL in the README"* — **"dont name ResetTable, TrackTableReset"**: A, as recommended, under his name.

**The verdict.** The package gains `TrackTableReset(ctx, db, "schema.table")`, which starts one table's tracking over.
It takes the per-table lock of [an-overlapping-run-skips-the-table](#an-overlapping-run-skips-the-table), so it never
empties a table under a running run, and the next `TrackTable` sends every row as `new`.

| | |
| --- | --- |
| Name | `TrackTableReset` (the owner's name; not `ResetTable`) |
| Lock held by a run | nothing is emptied; returns `ErrStillRunning` |
| What it empties | `<schema>_track.<table>_track` |
| Next run | every row `new`, so the caller's writes must be upserts; nothing counts as deleted, so the delete guard does not trip |
| Not in it | removing the table from `tracked_tables` (option B, not picked) |

*(Not asked — the build's defaults: the same refusals as `TrackTable` before anything is touched; a table with no
track table yet returns nil; the README's `DROP TABLE` recipe stays as the by-hand fallback.)*

⛔ Not built — backlog #532 (card `t_378d03d2`).

✅ **Built 2026-12-22** (#532). `TrackTableReset(ctx, db, tablename) error` in `track_table_reset.go`: `resolveTable` first (`ErrTableNotFound` / `ErrUnsupportedTable`, nothing touched), then ONE transaction that tries the run's lock — `tryRunLock`, now shared by `TrackTable` and the reset, so both take `pg_try_advisory_xact_lock(hashtext('san_table_mirroring/run'), hashtext('<schema>.<table>'))` — held → `ErrStillRunning` wrapped with the table, nothing emptied; then `DELETE FROM <schema>_track.<table>_track` (a build choice: `DELETE`, not `TRUNCATE`, which would wait for every open reader of the track table). No track table yet → nil, nothing created. The `tracked_tables` row stays. The README's *Start a table over* is now the call, with the `DROP TABLE` kept as the by-hand fallback and the warning that an `Ack` landing after the reset (a caller's final `AckAll` flush) writes its row back, so a reset is done while no job runs. `TestAResetSendsEveryRowNewAndTheGuardDoesNotTrip`, `TestAResetDuringARunReturnsErrStillRunningAndEmptiesNothing`, `TestAResetRefusesWhatTrackTableRefusesAndCreatesNothing`; mutation check 3 of 3 killed (the lock removed from the reset fails the lock test).

---

## a-run-stays-one-transaction

> Owner (2026-12-22), asked as *"a run is one transaction and the handler runs inside it, so each tracked table's
> read lock is held for the whole run; a schema change on that table (the old system's own `AutoMigrate` adding a
> column) waits for the run, and the app's queries on that table queue behind it — A: each page of 1,000 rows its own
> short transaction, the overlap lock on the connection; B: keep the code, a README rule to pause the mirror during
> deploys that change a tracked table; C: leave it"* — **"leave it, im used that with manual transaction by me"**:
> C, against my recommendation (A).

**The verdict.** A run stays one transaction, as built in
[an-overlapping-run-skips-the-table](#an-overlapping-run-skips-the-table). The package only ever `SELECT`s the watched
schema; its own `CREATE` and writes stay in `<schema>_track`. Managing how a run meets the old system's migrations is
the owner's, through the transactions he opens around it.

| | |
| --- | --- |
| Lock on a tracked table | `ACCESS SHARE` (what any `SELECT` takes), held until the run ends, handler time included |
| Blocks | only schema changes (`ALTER TABLE`, `DROP`, `TRUNCATE`, `VACUUM FULL`, `CLUSTER`, plain `REINDEX`) — and, once one waits, the queries queued behind it |
| Does not block | the old app's `SELECT`, `INSERT`, `UPDATE`, `DELETE` |
| Measured (local Docker Postgres 17, a throwaway table, 2026-12-22) | a run held 10 s: with no migration, the app's `SELECT` and `UPDATE` finished in 0.2 s; with an `ALTER TABLE` at 1.1 s, the `ALTER` and the app's `SELECT` and `UPDATE` (started at 2.1 s) all finished only at the run's commit, 10.2 s |
| Code change | none |

---

## a-query-is-tracked-like-a-table

> Owner (2026-12-22), his proposal in chat, after the track tables' fields were shown — *"can tracked table have
> this"*:
>
> ```
> tracked_tables {
>     id
>     name
>     type <-- can table and view
>     query_hash
> }
> ```
>
> *"and we have new feature"*:
>
> ```go
> type TrackedQuery struct {
>     identifierField []string,
>     query string
>     name string
> }
>
> TrackWithQuery(ctx context.Context, oldDB *gorm.DB, tracked *TrackedQuery, func(ctx context.Context, change san_table_mirroring.Change[T]) error)
> TrackWithQueryDrop(ctx context.Context, oldDB *gorm.DB, name string)
> ```
>
> *"so, the flow is 1. hash the query 2. get it in tracked table. - if not exist, create it with name type `view` and
> fill query hash and create view in [schema]_track.[queryname]_view - if exist, but query hash different, create
> view in [schema]_track.[queryname]_view 3. and in further, we can track from the view table that created."*

**The proposal.** Besides a table, the package tracks the rows of a QUERY the caller names. `tracked_tables` becomes
`id`, `name`, `type` (`table` or `view`) and `query_hash`. `TrackWithQuery` hashes the query, finds its row by name,
creates it (type `view`, the hash) and the view `<schema>_track.<name>_view` when absent, re-creates the view when the
hash differs, and then tracks that view's rows the way `TrackTable` tracks a table's. `TrackWithQueryDrop` removes a
tracked query by name. The identifier may be several columns (`identifierField []string`).

**Measured before asking (local Docker Postgres 17, throwaway schemas, 2026-12-22).** A view stored in
`<schema>_track` over a watched table makes that table depend on it:

| The old system's migration on a table the view reads | With the view | Without it |
| --- | --- | --- |
| `ADD COLUMN` | works; a `SELECT *` view keeps its old column list | works |
| `RENAME COLUMN` | works; the view follows the new name | works |
| `ALTER COLUMN … TYPE` (a column the view reads) | **fails**: *cannot alter type of a column used by a view or rule* | works |
| `DROP COLUMN` (a column the view reads) | **fails**: *other objects depend on it* | works |
| `DROP TABLE` | **fails**: *view … depends on table* | works |

**What it does NOT settle** (asked one at a time):
1. Whether the view is stored in `<schema>_track`, given the table above, or the query is run in place each run.
2. A several-column identifier: `Change.ID` is one `uint64` and the track table is keyed on one `bigint`
   ([only-single-column-keys-are-supported](#only-single-column-keys-are-supported) refused other keys for tables).
3. What a changed query does to the rows already tracked under its name (kept, or started over), and whether a
   changed `identifierField` counts as a changed query.
4. A query whose result repeats an identifier.
5. The cost of paging a query with joins or grouping (each page of 1,000 re-runs the query).

⛔ Not built.

🔄 *(2026-12-22)* **Point 1 settled by [a-tracked-query-is-a-stored-view](#a-tracked-query-is-a-stored-view)**: the view is stored, as drawn.

🔄 *(2026-12-22)* **Point 2 settled by [a-tracked-query-has-a-several-column-identifier](#a-tracked-query-has-a-several-column-identifier)**: one or more columns of any type, `Change.Key []any`.

🔄 *(2026-12-22)* **Point 3 settled by [a-changed-query-starts-over-fresh](#a-changed-query-starts-over-fresh)**: a changed query (text or `identifierField`) is cleaned up and started over; every row comes `new`.

🔄 *(2026-12-22)* **Point 4 settled by [the-caller-keeps-a-query-identifier-unique](#the-caller-keeps-a-query-identifier-unique)**: no check; the query's author keeps the identifier unique.

🔄 *(2026-12-22)* **Point 5 settled by [a-tracked-query-is-read-once-per-run](#a-tracked-query-is-read-once-per-run)**: one pass per run through a cursor, not pages. All five points are settled; the build defaults go to the owner as one list.

⛔ Not built — backlog #533 (card `t_e99506fe`), released 2026-12-26 ([the-tracked-query-build-defaults-are-confirmed](#the-tracked-query-build-defaults-are-confirmed)).

🔄 *(2026-12-22)* **Built with it: [the-tracked-list-is-read-with-tracktablelist](#the-tracked-list-is-read-with-tracktablelist)**, `TrackTableList`, which reads the reshaped `tracked_tables`.

✅ **Built 2026-12-26** (#533). `tracked_tables` is `id`, `name` (unique), `type` (`table` / `view`, a CHECK), `query_hash` (`''` for a table); `TrackTable` registers `table` with an empty hash, and a track schema made by an earlier version (`table_name`) is brought up to it by the next call that sets anything up (`ensureTrackSchema`, setup.go: the column renamed, `type` added as `table`, `query_hash` as `''`, the unique constraint renamed — every ack kept; `TestAnEarlierTrackSchemaIsBroughtUpToToday` compares it with a schema made today). `TrackedQuery{Name, Query string; IdentifierField []string}`, `TrackWithQuery[T]` (track_query.go) and `TrackWithQueryDrop` (track_query_drop.go): the query's hash is sha256 over the query as given and `IdentifierField`; its row absent or the hash different → the view `<schema>_track.<name>_view` and its track table are dropped and made again in one transaction under the schema's setup lock and the query's run lock, then the view's rows are tracked. ⚠ *my spec*: a table and a query never share a name in one schema, nor a track table (a table `x_view` against a query `x`): the second is refused (`ErrUnsupportedTable` / `ErrUnsupportedQuery`), so the two never share a run lock either; `TrackWithQueryDrop` of a name tracked as a table is refused with `ErrUnsupportedQuery`. README *Tracking a query*; `ExampleTrackWithQuery`, `ExampleTrackWithQueryDrop`.

---

## a-tracked-query-is-a-stored-view

> Owner (2026-12-22), asked as *"Q1 of 5: store the view, or run the query in place? A: no stored view, the
> `tracked_tables` row stays as drawn and each run runs the saved query in place (`SELECT … FROM (<query>) AS q`), so
> the old tables get no dependency; B: store `public_track.<name>_view` as drawn, and the old system's
> `ALTER COLUMN … TYPE`, `DROP COLUMN` and `DROP TABLE` on what it reads fail until `TrackWithQueryDrop` is called;
> C: a view stored only while a run is going"* — **"i choose B, why not A, because later we cleanup track table
> easily"**: B, against my recommendation (A).

**The verdict.** [a-query-is-tracked-like-a-table](#a-query-is-tracked-like-a-table) keeps its view as drawn:
`TrackWithQuery` stores `<schema>_track.<name>_view` and tracks that view's rows. Everything the package makes stays
inside `<schema>_track`, so dropping that schema cleans it all up.

| | |
| --- | --- |
| Where the query lives | a view, `<schema>_track.<name>_view` |
| `tracked_tables` row | `name`, `type` = `view`, `query_hash` |
| Query hash differs | the view is made again from the new query |
| What is given up | the watched tables depend on the view: the old system's `ALTER COLUMN … TYPE` or `DROP COLUMN` of a column the view reads, and `DROP TABLE` of a table it reads, fail until `TrackWithQueryDrop` removes the view (measured in [a-query-is-tracked-like-a-table](#a-query-is-tracked-like-a-table)) |

*(Not asked — the build's defaults: the view is made again with `DROP VIEW` + `CREATE VIEW` in one transaction,
because `CREATE OR REPLACE VIEW` refuses a changed column list; a `SELECT *` view keeps the column list it had when
made, so a column the old system adds later appears only once the query, and so its hash, changes; the README's
Operations says to call `TrackWithQueryDrop` before such a migration.)*

⛔ Not built.

🔄 *(2026-12-22)* **When the hash differs, the track table goes too**: [a-changed-query-starts-over-fresh](#a-changed-query-starts-over-fresh) drops and makes again both the view and the query's track table.

⛔ Not built — backlog #533 (card `t_e99506fe`), released 2026-12-26 ([the-tracked-query-build-defaults-are-confirmed](#the-tracked-query-build-defaults-are-confirmed)).

✅ **Built 2026-12-26** (#533). The view is `<schema>_track.<name>_view`, made again with `DROP VIEW` + `CREATE VIEW` in one transaction when the hash differs. The README's *Operations* says to call `TrackWithQueryDrop` before the old system retypes or drops a column the view reads or drops a table it reads, and *What it does in each schema* names the dependency; `TestTrackWithQueryDropRemovesTheQuery` shows the old system's `DROP COLUMN` failing while the view exists and going through after the drop.

---

## a-tracked-query-has-a-several-column-identifier

> Owner (2026-12-22), asked as *"Q2 of 5: the identifier — A: several columns of any type, as drawn; the query's
> track table is keyed on those columns with their real types, `Change` gains `Key []any` (the values in
> `identifierField` order), `ID` stays for tables; it also lets a query cover the join tables the package refuses
> (`SELECT user_id, team_id, role FROM user_teams`, `identifierField: {"user_id", "team_id"}`); B: one integer column
> only, like tables; C: several columns folded into one text key (`"7|12"`), `Change` gains `Key string`"* —
> **"A"**, as recommended.

**The verdict.** A tracked query's identifier is the one or more columns `identifierField` names, of whatever type the
query returns them as. Its track table is keyed on those columns, and each change carries their values.

| | |
| --- | --- |
| `identifierField` | one or more column names of the query's result |
| The query's track table | keyed on those columns, each with its type in the query's result; plus `last_hash`, `last_change` |
| `Change` | gains `Key []any`, the identifier's values in `identifierField` order; `ID uint64` stays for tables |
| Tables | unchanged: [only-single-column-keys-are-supported](#only-single-column-keys-are-supported) still refuses them |
| What it opens | a join table (`user_teams`, keyed on `user_id, team_id`) can be tracked through a query |

*(Not asked — the build's defaults: what `ID` holds on a query's change, the zero value; how `Ack` / `AckAll` /
`TrackWithQueryDrop` find the query's track table, from the change itself, as for tables.)*

⛔ Not built.

⛔ Not built — backlog #533 (card `t_e99506fe`), released 2026-12-26 ([the-tracked-query-build-defaults-are-confirmed](#the-tracked-query-build-defaults-are-confirmed)).

✅ **Built 2026-12-26** (#533). The track table `<name>_view_track` is keyed on the `IdentifierField` columns, each with its type in the view (`format_type` of the view's column), plus `last_hash`, `last_change`. `Change.Key []any` carries their values in `IdentifierField` order as the driver returns them (`int64`, `string`, `time.Time`, …), `ID` is 0; `Ack` and `AckAll` find the track table and its key columns from the change itself (`AckAll` mixes tables and queries, the later of a repeated row wins, and a statement stays under Postgres's 65,535 parameters). `TestAQueryWithATwoColumnIdentifierOverAJoinTable` (a join table keyed `user_id, team_id`), `TestAQueryIdentifierCanBeTextTimeAndUUID`.

---

## a-changed-query-starts-over-fresh

> Owner (2026-12-22), asked as *"Q3 of 5: when a query's text changes, what happens to the rows already tracked
> under its name? A: keep them — the view is made again and each row meets its last hash as usual (a new column sends
> every row `modified` once, a stricter `WHERE` sends the rows that fell out as `deleted`); a changed
> `identifierField` starts the track table over; B: start over on any change — the track table is emptied, every row
> arrives `new` on the next run, and rows the new query no longer returns are never sent as `deleted`; C: refuse,
> `TrackWithQueryDrop` first"* — **"B, clean up and start over like fresh"**, against my recommendation (A).

**The verdict.** When a tracked query's hash differs from its `tracked_tables` row, `TrackWithQuery` cleans that query
up and starts it over as if it were new: its view and its track table are dropped and made again from the new query,
and the row gets the new hash. The next run sends every row of the new query as `new`.

| | |
| --- | --- |
| What counts as a change | the hash differs: the query text, or `identifierField` |
| What is dropped and made again | the query's view and its track table |
| Next run | every row `new`; the caller's writes must be upserts |
| Delete guard | not involved: nothing is tracked, so nothing counts as deleted |
| What is given up | rows the old query returned and the new one does not are never sent as `deleted`; a caller that must remove them clears its own copy for that query |

*(Not asked — the build's defaults: the hash is taken over the query text exactly as given plus `identifierField`, so
an edit of spacing alone also starts the query over; the clean-up runs under the query's per-name lock, so it never
happens under a running run.)*

⛔ Not built.

⛔ Not built — backlog #533 (card `t_e99506fe`), released 2026-12-26 ([the-tracked-query-build-defaults-are-confirmed](#the-tracked-query-build-defaults-are-confirmed)).

✅ **Built 2026-12-26** (#533). A hash that differs (the query's text, spacing included, or `IdentifierField`) drops and makes again the view and the track table under the query's run lock (`ErrStillRunning` while a run holds it); the next run sends every row `new`, and rows only the old query returned are not sent `deleted`. A changed query that is refused rolls back: its view, hash and acks stay as they were. `TestAChangedQueryStartsOverFresh`, `TestARefusedQueryCreatesAndChangesNothing`.

---

## the-caller-keeps-a-query-identifier-unique

> Owner (2026-12-22), asked as *"Q4 of 5: a query that returns the same identifier twice — A: the run stops with an
> error naming the query and the repeated identifier, checked while paging (rows come in identifier order, no extra
> pass); B: checked before anything is sent, with one extra pass over the query; C: no check, the caller keeps the
> identifier unique, and a repeat is sent as `modified` on every run"* — **"A"**, then at once **"sorry, C is enough"**
> and **"i ensure query no duplicate in my own"**: C, against my recommendation (A). The first "A" was never recorded.

**The verdict.** The package does not check that a tracked query's identifier is unique. Whoever writes the query
makes sure each identifier appears once in its result (the owner does so in his own queries).

| | |
| --- | --- |
| Check in the package | none |
| Who keeps the identifier unique | the query's author |
| If a query repeats one anyway | the repeated rows share one track row: that identifier is sent as `modified` on every run, and the caller's copy alternates between the rows. Paging by identifier can also skip a repeated row that falls on a page edge |

⛔ Not built.

⛔ Not built — backlog #533 (card `t_e99506fe`), released 2026-12-26 ([the-tracked-query-build-defaults-are-confirmed](#the-tracked-query-build-defaults-are-confirmed)).

✅ **Built 2026-12-26** (#533). No uniqueness check. ⚠ *my spec*: a `NULL` in an identifier column stops the run with an error naming the column (a `NULL` can never be acknowledged into the track table's primary key); what was sent before it stays sent (`TestANullIdentifierStopsTheRun`). README *Tracking a query*.

---

## a-tracked-query-is-read-once-per-run

> Owner (2026-12-22), asked as *"Q5 of 5: how a run reads a tracked query — A: read each query once per run, in
> identifier order, through a cursor 1,000 rows at a time, with one more statement for the deleted; any query shape
> costs about one run of itself, and Postgres's clean-up (vacuum) of rows changed meanwhile waits until the run ends;
> B: read in pages by identifier like tables, so a query the identifier cannot narrow (window functions,
> `DISTINCT ON`, `UNION`, `LIMIT`) is recomputed for every page; C: B, and refuse such a query"* — after *"whats the
> problem ?"* was answered, **"A"**, as recommended.

**The verdict.** A run over a tracked query reads the query ONCE: one statement over the view, in identifier order,
joined to the query's track table, fetched through a cursor 1,000 rows at a time, and one more statement for the
identifiers that are tracked but no longer returned. Tables keep their pages by key
([the-mirror-runs-on-a-schedule](#the-mirror-runs-on-a-schedule)).

**Measured before asking (local Docker Postgres 17, throwaway schemas, 2026-12-22).** Paged = one page from the middle
times the pages.

| Query | Rows | Paged by identifier | Whole query once |
| --- | --- | --- | --- |
| one table + `WHERE` | 49,000 | ≈0.17 s (3.5 ms × 49) | 0.02 s |
| join table, two-column identifier | 200,000 | ≈0.47 s (2.3 ms × 200) | 0.06 s |
| `GROUP BY shop_id` over 1,000,000 orders | 40,000 | ≈1.0 s (24 ms × 40) | 0.75 s |
| window function (`rank() over …`) | 50,000 | ≈3.7 s (75 ms × 50): the filter cannot go inside, the plan is `WindowAgg` over a `Seq Scan` on every page | 0.10 s |

| | |
| --- | --- |
| Cost of a run | about one run of the query, whatever its shape |
| What is given up | the open cursor holds its snapshot for the whole run, so vacuum on the old database cannot remove row versions changed meanwhile until the run ends: seconds normally, minutes on a first run |

⛔ Not built.

⛔ Not built — backlog #533 (card `t_e99506fe`), released 2026-12-26 ([the-tracked-query-build-defaults-are-confirmed](#the-tracked-query-build-defaults-are-confirmed)).

✅ **Built 2026-12-26** (#533). Two cursors per run, in its one transaction: the deleted identifiers (`NOT EXISTS` over the view, planned as an anti-join; its first fetch also carries the delete guard's two counts, so the guard is checked before anything is sent), then every new or changed row (the view hashed and `LEFT JOIN`ed to the track table by the identifier — a join, never a lookup per row), in identifier order, `FETCH 1000` at a time. `TestPerf_TrackWithQuery` (`-tags perfaudit`), a `rank() OVER (PARTITION BY …)` query over 50,000 orders on the local Docker Postgres 17: first run 3.7 s with fetches of 1,000 and 4.0 s with fetches of 100 (ten times the fetches, no per-fetch cost), nothing changed 0.09 s (paged: ≈3.7 s, above), 1% changed 0.45 s, 1% deleted 1.9 s; the plans compute the window once and run no subquery per row.

---

## the-tracked-list-is-read-with-tracktablelist

> Owner (2026-12-22), asked *"is san_table_mirroring have TrackTableList ?"* — it had none (`tracked_tables` was
> written and read by nothing) — then *"A: `TrackTableList(ctx, db, "public") ([]TrackedTable, error)`, each entry
> `Name`, `Type` (`table` / `view`), `QueryHash`, `Rows` (how many rows are tracked) and `LastAck` (the newest
> acknowledgement); a schema never tracked returns an empty list; B: the same with only the `tracked_tables` columns;
> C: no function, the README shows the SQL"* — **"A"**, as recommended, built with #533 (which reshapes
> `tracked_tables`).

**The verdict.** The package lists what it tracks in a schema.

| | |
| --- | --- |
| Call | `TrackTableList(ctx, db, "public") ([]TrackedTable, error)` |
| Each entry | `Name`, `Type` (`table` / `view`), `QueryHash`, `Rows` (the rows in its track table), `LastAck` (the newest `last_change`) |
| A schema never tracked | an empty list, no error; nothing is created |
| Built with | the tracked queries ([a-query-is-tracked-like-a-table](#a-query-is-tracked-like-a-table)), card #533 |

*(Not asked — the build's defaults: the list is ordered by `Name`; `LastAck` is zero for an entry with no acknowledged
row; it takes no lock, so it may show a run half-way.)*

⛔ Not built — backlog #533 (card `t_e99506fe`), released 2026-12-26 ([the-tracked-query-build-defaults-are-confirmed](#the-tracked-query-build-defaults-are-confirmed)).

✅ **Built 2026-12-26** (#533). `TrackTableList(ctx, db, schema) ([]TrackedTable, error)` (track_table_list.go): `Name`, `Type`, `QueryHash`, `Rows` (its track table's count), `LastAck` (its newest `last_change`, zero when none), ordered by `Name`; a schema never tracked → an empty list, nothing created; no lock. ⚠ *my spec*: a track table dropped by hand lists with 0 rows; a track schema of the earlier shape lists its tables as it is, unchanged. `TestTrackTableListShowsTablesAndQueries`; README *Operations*; `ExampleTrackTableList`.

---

## the-tracked-query-build-defaults-are-confirmed

> Owner (2026-12-26), asked *"need my decission?"* and shown #533's build defaults (1–10 as sent on 2026-12-22, plus
> 11, `TrackTableList`) — *"A: ok all 11, #533 starts now; B: change some; C: keep #533 on hold"* — **"A"**, as
> recommended.

**The verdict.** Backlog #533 is built on these defaults, as sent:

| # | Default |
| --- | --- |
| 1 | `tracked_tables` becomes `id`, `name` (was `table_name`), `type` (`table` / `view`), `query_hash`; `TrackTable` registers `table` with an empty hash; a track schema made before is brought up to it by the package |
| 2 | `TrackedQuery{Name, Query string; IdentifierField []string}`, exported fields; `Name` is `schema.name` or bare (the search_path, as tables); the view is `<schema>_track.<name>_view`, its track table `<schema>_track.<name>_view_track`, keyed on the identifier columns with their types in the view |
| 3 | `TrackWithQuery[T any](ctx, db, q, handler) error`, like `TrackTable`; `T` maps the query's columns and needs no `ID` |
| 4 | `TrackWithQueryDrop(ctx, db, name) error`: under the query's lock (`ErrStillRunning` while a run holds it) drops the view, the track table and the `tracked_tables` row; an unknown name returns nil |
| 5 | the same per-name lock, pinned settings and delete guard as tables |
| 6 | a query's change carries `Key []any` and `ID` 0; `Ack` / `AckAll` work for both kinds |
| 7 | an `IdentifierField` column missing from the query's result: an error naming it, before anything is created |
| 8 | a row that stops matching the query's `WHERE` arrives `deleted` (`Key` only, zero `Data`) |
| 9 | `TrackTableReset` stays for tables; a query starts over through `TrackWithQueryDrop` + `TrackWithQuery` |
| 10 | a README section and an `Example` func per new export; the README's Operations rule to call `TrackWithQueryDrop` before the old system alters or drops a column or table the view reads; the perf probe gains a window-function query at volume |
| 11 | `TrackTableList`, per [the-tracked-list-is-read-with-tracktablelist](#the-tracked-list-is-read-with-tracktablelist) |

⛔ Not built — backlog #533 (card `t_e99506fe`), released 2026-12-26.

✅ **Built 2026-12-26** (#533), all eleven, with these build notes: (7) the identifier columns are checked on the view once it is made, inside the transaction that makes it, which rolls back on a refusal — nothing remains, as the default asks (a `LIMIT 0` run of the query beforehand was dropped: the driver caches a statement's result columns by its text, and the same probe over a table that had gained a column failed with *cached plan must not change result type*); ⚠ *my spec* refusals beside it: a column returned twice, a column named `san_tm_…` (the package's own), a schema that does not exist. (5) a run re-reads the query's row under its lock and stops with an error, nothing sent, if another caller changed or dropped it in between. Checks: `go build ./... && go vet ./...`, gofmt, the package's 35 tests on real Postgres (each in its own `stm_` schema), the perf probe, and a mutation check — 23 of 23 killed. The lock itself is pinned by `TestAQueryRunHoldsItsLockAgainstARunADropAndAChange` and has no mutant: without it a drop or a change waits on the run's lock on the view instead of failing, so the mutant hangs rather than goes red.
