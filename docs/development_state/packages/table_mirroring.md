# State — `packages/table_mirroring`

Written for the next agent. Sources:
[technical/packages/table_mirroring/context.md](../../technical/packages/table_mirroring/context.md) (owner) and its
[decisions](../../technical/packages/table_mirroring/context_decision.md) (19: nine of 2026-11-04, nine of 2026-12-22 — `a-table-is-started-over-with-tracktablereset`, `a-run-stays-one-transaction` and the seven of tracked queries — and `the-tracked-query-build-defaults-are-confirmed` of 2026-12-26).

⚠ The owner's [context.md](../../technical/packages/table_mirroring/context.md) still names the column `table_name` (its lines 22–24); his later [a-query-is-tracked-like-a-table](../../technical/packages/table_mirroring/context_decision.md#a-query-is-tracked-like-a-table) renamed it `name`, and the code follows the decision.

## What exists

| | |
| --- | --- |
| [san_table_mirroring.go](../../../backend/pkgs/san_table_mirroring/san_table_mirroring.go) | ✅ package doc, `ChangeType`, `Change[T]` (`ID` for a table, `Key []any` for a query), `Ack`, `AckAll` (tables and queries mixed; a query's deletions by its key tuple; statements kept under Postgres's 65,535 parameters), the errors (`ErrStillRunning`, `ErrUnsupportedTable`, `ErrUnsupportedQuery`, `ErrTableNotFound`, `ErrTooManyDeletes` + `*TooManyDeletesError`, `ErrNotFromTrackTable`) |
| [track_table.go](../../../backend/pkgs/san_table_mirroring/track_table.go) | ✅ `TrackTable[T]`: lock → pinned settings → delete guard → new/modified pages → deleted pages; `changedQuery`, `deletedQuery`; `tryRunLock(tx, "schema.name")`, the per-name run lock shared by `TrackTable`, `TrackTableReset`, `TrackWithQuery` and `TrackWithQueryDrop`; `checkDeletes`, the guard both kinds use |
| [track_table_reset.go](../../../backend/pkgs/san_table_mirroring/track_table_reset.go) | ✅ `TrackTableReset(ctx, db, "schema.table")` (2026-12-22): `resolveTable`'s refusals first; then, in one transaction, the run lock tried without waiting (held → `ErrStillRunning`, nothing emptied), and a `DELETE` of every row of `<schema>_track.<table>_track` (not `TRUNCATE`, which would wait for every open reader). Keeps the `tracked_tables` row; a table with no track table yet → `nil`, nothing created |
| [setup.go](../../../backend/pkgs/san_table_mirroring/setup.go) | ✅ `resolveTable` (refusals), `ensureTrack` (a table's track table, its `tracked_tables` row `table` / `''`, refused when the name or `_track` table is a query's), `ensureTrackSchema` (the schema, `configurations`, `tracked_tables` as `id, name, type, query_hash`, and the upgrade of an earlier `id, table_name`), `lookState` / `trackedRows`, `idReader` (reads the key out of a `T`) |
| [track_query.go](../../../backend/pkgs/san_table_mirroring/track_query.go) | ✅ (2026-12-26, #533) `TrackedQuery`, `TrackWithQuery[T]`: `resolveQuery` (name, query, identifier — nothing of the query run) → `ensureQuery` (hash differs or objects missing → under the setup lock and the query's run lock, `makeQuery` drops and makes the view `<name>_view` and the track table `<name>_view_track`, checking the view's columns: an identifier missing, `san_tm_…` names, a column twice → `ErrUnsupportedQuery`, rolled back) → `runQuery` (lock, the hash re-read under it, pinned settings, the deleted cursor whose first fetch carries the guard's counts, then the changed cursor, `FETCH 1000` each; FETCH texts carry the view's and track table's oids so the driver's statement cache never meets a re-made view's old columns) |
| [track_query_drop.go](../../../backend/pkgs/san_table_mirroring/track_query_drop.go) | ✅ `TrackWithQueryDrop(ctx, db, name)`: under the run lock (held → `ErrStillRunning`), drops the view, the track table and the row; unknown name or untracked schema → `nil`, nothing created; a name tracked as a table → `ErrUnsupportedQuery` |
| [track_table_list.go](../../../backend/pkgs/san_table_mirroring/track_table_list.go) | ✅ `TrackTableList(ctx, db, schema)` → `[]TrackedTable{Name, Type, QueryHash, Rows, LastAck}` ordered by name; no lock, creates nothing; an earlier-shape `tracked_tables` is listed as tables, unchanged |
| [track_table_test.go](../../../backend/pkgs/san_table_mirroring/track_table_test.go) | ✅ 15 tests, real Postgres via `san_testdb.Pool`, each in its own `stm_<random>` schema, dropped at the end |
| [track_table_reset_test.go](../../../backend/pkgs/san_table_mirroring/track_table_reset_test.go) | ✅ 3 tests, same harness: a reset then a run sends every row `new` and the guard does not trip (its control: 60 of 120 deleted stops the run before the reset); a reset while a run holds the lock → `ErrStillRunning` naming the table, every track row kept, then goes through once the run ends; the refused tables, and a never-tracked table → `nil` with no track schema created |
| [track_query_test.go](../../../backend/pkgs/san_table_mirroring/track_query_test.go) | ✅ 15 tests, same harness: first run all `new` then nothing; modified, a row leaving the `WHERE` → `deleted` (Key only), back → `new`; a two-column identifier over a join table (`Ack` and `AckAll`); text / `timestamptz` / uuid identifiers; a changed query (text, spacing, `IdentifierField`) starts over; drop (and the old system's `DROP COLUMN` failing until it); the lock against a run, a drop and a change; every refusal creating and changing nothing; table/query name clashes; the delete guard; fetches of 2 covering every row once and a handler error; the session time zone; a `NULL` identifier; a bare name on the `search_path`; a view made again on one connection reading its new columns |
| [track_table_list_test.go](../../../backend/pkgs/san_table_mirroring/track_table_list_test.go) | ✅ 2 tests: tables and a query listed with hash, rows and last ack (a dropped track table → 0 rows; untracked schemas → empty, nothing created); an earlier-shape track schema listed as it is, then brought up by the next run to exactly today's shape, every ack kept, and a query tracked in it |
| [example_test.go](../../../backend/pkgs/san_table_mirroring/example_test.go) | ✅ `ExampleTrackWithQuery`, `ExampleTrackWithQueryDrop`, `ExampleTrackTableList` (compiled, not run) |
| [perf_test.go](../../../backend/pkgs/san_table_mirroring/perf_test.go), [perf_query_test.go](../../../backend/pkgs/san_table_mirroring/perf_query_test.go) | ✅ `TestPerf_TrackTable` (200.000 rows, timings and both page plans) and `TestPerf_TrackWithQuery` (a window function over 50.000 orders: fetches of 100 against 1.000, both cursor plans) — `-tags perfaudit` |
| [README.md](../../../backend/pkgs/san_table_mirroring/README.md) | ✅ usage, what it does in each schema, how a run works, `Change` (`ID` / `Key`), `Ack` vs `AckAll`, *Tracking a query*, the errors and what a scheduler does with each, which tables, what it creates, operator steps (grants, letting a purge through, `TrackTableList`, `TrackTableReset` with the `DROP TABLE` fallback, `TrackWithQueryDrop` before the old system alters what a view reads, starting a query over), performance, limits |
| [examples/](../../../backend/pkgs/san_table_mirroring/examples/) | ✅ three `go run` programs on the local docker Postgres — `basic` (one change at a time), `batched` (`AckAll` + the final flush), `scheduled` (a ticker and the error `switch`, with a mass delete stopped and let through) — and their real output in [examples/README.md](../../../backend/pkgs/san_table_mirroring/examples/README.md). They refuse any host but this machine. Tables only |

Caller: the owner's `tools/data_migrate` (his own, agents do not edit it) calls `TrackTable` on `public.users`. Nothing calls `TrackWithQuery` yet.

## How it is used

```go
var batch []san_table_mirroring.Change[*User]

err = san_table_mirroring.TrackTable[*User](ctx, oldDB, "public.users",
	func(ctx context.Context, change san_table_mirroring.Change[*User]) error {
		// upsert change.Data by change.ID on the revamp side (or remove it when deleted), then
		return change.Ack(oldDB) // or collect into batch and AckAll(oldDB, batch) every N
	})

q := &san_table_mirroring.TrackedQuery{
	Name:            "public.memberships",
	Query:           `SELECT user_id, team_id, role FROM public.user_teams`,
	IdentifierField: []string{"user_id", "team_id"},
}

err = san_table_mirroring.TrackWithQuery[*Membership](ctx, oldDB, q,
	func(ctx context.Context, change san_table_mirroring.Change[*Membership]) error {
		// change.Key = [user_id, team_id]; change.ID is 0
		return change.Ack(oldDB)
	})
```

## Behaviour worth knowing

- **At least once.** The handler writes elsewhere and `Ack` writes to the old database, so a crash between them resends the change. Handlers must be safe to repeat.
- **One run is one READ COMMITTED transaction that only reads.** It holds the per-table lock; no snapshot is kept between its statements. A row deleted between a page's hash and its data read is skipped (reported deleted next run); a row edited in between arrives with newer `Data` and the older `CurrentHash`, so it is resent next run. A handler error stops the run; earlier acks stay.
- **A tracked query is read once per run** through two cursors (deleted first, carrying the guard's counts; then new/modified), each one snapshot for the whole run: the old database's vacuum waits for the run. A row leaving the query's `WHERE` is sent `deleted`. A changed query (text, spacing, `IdentifierField`) is dropped and made again: every row `new`, and rows only the old query returned are never sent `deleted`.
- **A tracked query's view holds its tables:** the old system's `ALTER COLUMN … TYPE` / `DROP COLUMN` of a column it reads, and `DROP TABLE` of a table it reads, fail until `TrackWithQueryDrop`. A view keeps the column list it was made with (`SELECT *` too), so a column added later is not seen until the query changes.
- **Whole-table resends** (every row `modified` once — a resend, not a loss, and the delete guard does not stop it): a column added or dropped in a source table (a table, not a query), a change to a pinned setting, a Postgres major upgrade that changes `hashtext`.
- **The track tables live in the TRACKED database**, not in revamp's, so they are not in [database-schema.md](../../database-schema.md). The role the job connects with must be allowed to create a schema there — an operations step.
- `max_delete_percent` is read and checked on EVERY run (2026-11-05), so a typo fails the next run of every table in that schema instead of waiting for the one mass delete it was meant to stop.
- `tracked_tables` (`id, name, type, query_hash`) is written on setup and read by `TrackTableList` and by a query's run; `TrackTableReset` keeps a table's row, `TrackWithQueryDrop` removes a query's. A table and a query never share a name or a track table in one schema. `last_change` is the time of the ack, not of the source edit.
- **A reset is undone by a late ack.** `TrackTableReset` holds the run lock only while it empties the track table; an `Ack` / `AckAll` landing after it (a caller's final flush, after `TrackTable` returned) writes its row back, and that row is not sent `new`. Reset while no job runs on the table (README, *Operations*).
- **A query's result columns are checked on the made view, never by a probe run of the query**: the driver (pgx) caches a statement's result columns by its text per connection, so the same text over a table that gained a column fails with *cached plan must not change result type*. The run's `FETCH` texts carry the view's oid for the same reason.
- Postgres only (`hashtext`, `to_regclass`, advisory locks, cursors).

## Measured (`go test -tags perfaudit -run TestPerf_ ./backend/pkgs/san_table_mirroring/`, local Docker Postgres 17)

| 200.000 rows | |
| --- | --- |
| first run, `AckAll` per 1.000 | 15.2 s |
| nothing changed | 0.6 s |
| 1% changed, `Ack` one by one | 2.7 s (≈1 ms per `Ack`) |
| 1% deleted, `Ack` one by one | 3.1 s |

Both page plans probe by key (`Index Scan … rows_track_pkey`, `Index Only Scan … rows_pkey`) under a `Limit` on the key's index — no seq scan. The first draft joined instead and hashed the whole track table once per page (2.8 s for an unchanged run, growing with the square of the table).

| A window-function query (`rank() OVER (PARTITION BY shop_id …)`), 50.000 orders, 2026-12-26 | |
| --- | --- |
| first run, fetches of 1.000, `AckAll` per 1.000 | 3.7 s |
| first run, fetches of 100 | 4.0 s — ten times the fetches, no per-fetch cost |
| nothing changed | 0.09 s (paged by identifier it was ≈3.7 s: the window per page) |
| 1% changed, `Ack` one by one | 0.45 s |
| 1% deleted, `Ack` one by one | 1.9 s (500 deleted + 1.994 whose rank moved) |

The changed cursor's plan: the view's `WindowAgg` once, `Hash Left Join` to the track table, no SubPlan. The deleted one: `Hash Anti Join` (Postgres drops the view's unused `rank()` there).

## Checks run

`go build ./... && go vet ./...`, `go vet -tags perfaudit|raceaudit` on the package, `go test -count=1 -p 1 ./...` (repo-wide, green), the package's 15 tests, the perf probe, and a mutation check: with the settings pin removed, `TestTheHashDoesNotFollowTheSessionTimeZone` fails (the Asia/Jakarta run re-sent both rows).

`TrackTableReset` (2026-12-22): `go build` + `go vet` (also `-tags perfaudit`) and gofmt on the package, the package's 18 tests green (`go test -count=1 -v`), and a mutation check — 3 of 3 killed: the run lock removed from the reset → `TestAResetDuringARunReturnsErrStillRunningAndEmptiesNothing` fails (the reset emptied the table under the run, err nil); the `DELETE` made a `SELECT` → `TestAResetSendsEveryRowNewAndTheGuardDoesNotTrip` fails (120 track rows left); the no-track-table check removed → `TestAResetRefusesWhatTrackTableRefusesAndCreatesNothing` fails (the `DELETE` hits a missing relation).

Tracked queries and `TrackTableList` (2026-12-26, #533): `go build ./... && go vet ./...` (also `-tags perfaudit`), gofmt on the package, the package's 35 tests green (`go test -count=1 -p 1 -v`), both perf probes, and a mutation check — 23 of 23 killed (the changed filter, the anti-join, the guard, the identifier / prefix / twice refusals, the hash over `IdentifierField`, the track table dropped on a change, the `NULL` check, the settings pin, the FETCH oid tag, both name clashes, the schema upgrade and its dropped default, `Ack` by key, `AckAll`'s key-tuple delete, the list's max / name / order / no-create, and the drop's row and table refusal). The run lock has no mutant: without it a drop or a change blocks on the run's lock on the view instead of failing, so the mutant hangs rather than goes red; `TestAQueryRunHoldsItsLockAgainstARunADropAndAChange` pins it.
