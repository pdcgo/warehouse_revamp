# `san_table_mirroring`

Finds the rows of a Postgres table — or of a query you name — that changed since you last handled them (new,
modified or deleted), so a scheduled job can copy only those into another database. It is built to mirror the old
system's database into revamp during the migration.

| | |
| --- | --- |
| `TrackTable` | a table whose primary key is one integer column ([Quick start](#quick-start)) |
| `TrackWithQuery` | the rows of a query, keyed on one or more columns you name: a join table, a filter, a join, a window ([Tracking a query](#tracking-a-query-trackwithquery)) |
| `TrackTableList` | what a schema tracks ([Operations](#operations)) |
| `TrackTableReset` / `TrackWithQueryDrop` | start a table over / stop tracking a query ([Operations](#operations)) |

- **Spec:** [docs/technical/packages/table_mirroring/context.md](../../../docs/technical/packages/table_mirroring/context.md) (owner-written)
- **Decisions:** [context_decision.md](../../../docs/technical/packages/table_mirroring/context_decision.md), 19 of them
- **State:** [docs/development_state/packages/table_mirroring.md](../../../docs/development_state/packages/table_mirroring.md)
- **Runnable examples:** [examples/](examples/). `go build ./...` compiles them, and they run against the local docker Postgres

```go
import "github.com/pdcgo/warehouse_revamp/backend/pkgs/san_table_mirroring"
```

---

## Quick start

```go
type User struct {
    ID       uint64 // must map the table's primary key column
    Name     string
    Username string
}

err := san_table_mirroring.TrackTable[*User](ctx, oldDB, "public.users",
    func(ctx context.Context, change san_table_mirroring.Change[*User]) error {
        // 1. write the change on your side: upsert change.Data by change.ID,
        //    or delete change.ID when change.Change is ChangeTypeDeleted
        err := writeToRevamp(ctx, change)
        if err != nil {
            return err // not acknowledged: the run stops, and this change comes again next run
        }

        // 2. only then acknowledge it, on the OLD database, where the track tables live
        return change.Ack(oldDB)
    })
```

The first run sends every row as `new`. After that, a run sends only what changed since each row's last `Ack`,
and a run with nothing changed sends nothing. [examples/basic](examples/basic/main.go) shows exactly this.

---

## What it does in each schema

The package works in two schemas of the same (tracked) database: the **watched schema**, which holds your tables
(`public`), and its **track schema**, the package's own bookkeeping (`public_track`).

| | Watched schema (`public`) | Track schema (`public_track`) |
| --- | --- | --- |
| What it is | your tables, the ones being mirrored | the package's own tables ([what it creates](#what-it-creates-in-the-tracked-database)) |
| Reads | `SELECT` only: each run hashes every row and reads the changed ones | `SELECT`: each run reads `configurations` and the `_track` rows |
| Writes | **none**: no `INSERT`, `UPDATE` or `DELETE` | `INSERT … ON CONFLICT` and `DELETE` on `<table>_track` and `<query>_view_track` (`Ack`, `AckAll`); `DELETE` of every row (`TrackTableReset`) |
| Schema changes | **none**: no `ALTER`, trigger, function, index or column. The old app sees nothing new — except that a **tracked query's view** reads its tables, so the old system cannot retype or drop a column it reads, nor drop such a table, until `TrackWithQueryDrop` ([Tracking a query](#tracking-a-query-trackwithquery)) | the first call creates the schema and its tables (`CREATE … IF NOT EXISTS`) and seeds `max_delete_percent`; a tracked query's `<query>_view` and `<query>_view_track` are created, and dropped and made again when the query changes |
| Locks | the lock every `SELECT` takes (`ACCESS SHARE`), on each table it read, until the run ends | the rows an ack writes |
| Grants | `USAGE` on the schema, `SELECT` on its tables | `CREATE` on the database, for the first call ([Operations](#operations)) |

The overlap lock is a Postgres **advisory** lock: a named lock that is not on any table, so it waits for nothing and
nothing waits for it except another run or reset of the same table (or another run or drop of the same query). To find
a table's key the package also reads the system catalog (`pg_index`, `pg_attribute`), as any client does.

**What the `SELECT` lock means for the watched tables.** It blocks none of the old app's reads or writes. A run is one
transaction and your handler runs inside it, so the lock lasts the whole run, handler time included. A schema change
on that table (`ALTER TABLE`, `DROP`, `TRUNCATE`, `VACUUM FULL`, `CLUSTER`, plain `REINDEX`), such as the old
system's own migration adding a column, waits until the run ends. While it waits, the app's queries on that table
queue behind it. That is kept on purpose: you handle it with your own transactions around the run (decision
[a-run-stays-one-transaction](../../../docs/technical/packages/table_mirroring/context_decision.md#a-run-stays-one-transaction),
with the figures measured).

---

## How it finds changes

Every row is hashed with `hashtext(row::text)`. That hash is compared with the one stored when the row was last
acknowledged, in `<schema>_track.<table>_track`. The hash covers **every column** of the row, including columns your
`T` doesn't map, so an edit to any column sends the row:

| The row | Is sent as |
| --- | --- |
| is not in the track table | `new` |
| has a different hash | `modified`. A **soft delete** (setting `deleted_at`) is an edit, so it arrives as this |
| is in the track table but gone from the source (a **hard delete**) | `deleted` |

One `TrackTable` call (one **run**) does this, in order:

1. **First call for a table:** creates its track tables, in their own committed transaction.
2. **Per-table lock:** if an earlier run still holds it, returns `ErrStillRunning` and touches nothing.
3. **Pins the session settings that change how a row prints:** `TimeZone`, `DateStyle`, `IntervalStyle`,
   `extra_float_digits`, `bytea_output`, `lc_monetary`. Without this, a connection with another time zone would
   see every `timestamptz` row as changed.
4. **Delete guard:** counts the deleted rows *before sending anything* (see [Errors](#errors--what-a-scheduler-does)).
5. **New and modified rows:** in pages of 1,000 keys, in ID order.
6. **Deleted rows:** in ID order.

A run is one READ COMMITTED transaction on `db` that only reads. The lock lives in that transaction, so a crashed
run never blocks the next one.

---

## What the handler gets: `Change[T]`

| Field | |
| --- | --- |
| `ID uint64` | the source row's primary key; `0` on a tracked query's change |
| `Key []any` | a tracked query's identifier: its `IdentifierField` values, in that order, as the database returned them (`int64`, `string`, `time.Time`, …); `nil` on a table's change |
| `Change` | `ChangeTypeNew`, `ChangeTypeModified` or `ChangeTypeDeleted` |
| `CurrentHash int` | the row's hash now; `0` for deleted |
| `LastHash int` | the hash stored by the last `Ack`; `0` for new |
| `Data T` | **the row as it is now**; the zero `T` for deleted |

The package keeps **no earlier version** of a row: only its id, hash and time. If you need the "before" (to diff or
to audit), keep your own copy. Usually that's the mirrored row you already wrote on your side. For a deleted change,
`ID` (or a query's `Key`) is all there is.

---

## Acknowledging

- **Ack only after your write succeeded.** Return the error without acking and the change is sent again next run.
- **Ack on the tracked (old) database**, the one you gave `TrackTable`, or a transaction on it.
- **Delivery is at least once.** Your write and the `Ack` go to different databases, so a crash between them sends
  the change again. Write so that repeating is harmless: an upsert by ID, and a delete by ID that ignores
  "already gone".
- `Ack` stores the hash read **when the change was sent**, never a fresh one. A row edited while your handler ran
  still differs next time, so it is sent again rather than lost.

### `Ack` or `AckAll`

`Ack` is one round trip per change (≈1 ms on the local docker). That's fine for a run with a few thousand changes.
A **first run over a big table** sends every row, and one-by-one acks would take about 17 minutes for a million rows.
For that, collect the changes, write each batch on your side, then acknowledge it with one `AckAll`:

```go
var pending []san_table_mirroring.Change[*User]

flush := func() error {
    if len(pending) == 0 {
        return nil
    }
    err := writeBatchToRevamp(ctx, pending) // one transaction on your side
    if err == nil {
        err = san_table_mirroring.AckAll(oldDB, pending)
    }
    pending = pending[:0]
    return err
}

err := san_table_mirroring.TrackTable[*User](ctx, oldDB, "public.users",
    func(ctx context.Context, change san_table_mirroring.Change[*User]) error {
        pending = append(pending, change)
        if len(pending) < 1000 {
            return nil
        }
        return flush()
    })

// The LAST, partial batch is still pending here. Flush it, or those changes come again next run.
err = errors.Join(err, flush())
```

`AckAll` takes changes from several tables and queries at once. If the same row appears twice, the later change wins.
The full program is [examples/batched](examples/batched/main.go): 50,000 rows mirrored in about 5 s on the local docker.

---

## Tracking a query: `TrackWithQuery`

A table the package refuses (a join table keyed on two columns), only some rows of a table, a join, a `GROUP BY` or a
window function: name a query, and the package tracks its rows the way it tracks a table's.

```go
type Membership struct { // maps the query's columns, as GORM maps a table's; no ID needed
    UserID int64
    TeamID int64
    Role   string
}

q := &san_table_mirroring.TrackedQuery{
    Name:            "public.memberships", // "schema.name", or a bare "name" (the search_path)
    Query:           `SELECT user_id, team_id, role FROM public.user_teams WHERE deleted_at IS NULL`,
    IdentifierField: []string{"user_id", "team_id"},
}

err := san_table_mirroring.TrackWithQuery[*Membership](ctx, oldDB, q,
    func(ctx context.Context, change san_table_mirroring.Change[*Membership]) error {
        userID, teamID := change.Key[0], change.Key[1] // int64, in IdentifierField order
        // upsert change.Data by (userID, teamID), or remove it when change.Change is ChangeTypeDeleted
        ...
        return change.Ack(oldDB) // or collect and AckAll, as for tables
    })
```

| | A query | A table |
| --- | --- | --- |
| Where it lives | the view `public_track.memberships_view`, made from `Query` on the first call | the table itself |
| Its track table | `public_track.memberships_view_track`, keyed on the `IdentifierField` columns with their types in the view (any type: text, uuid, `timestamptz`, …) | `<table>_track`, keyed on `id bigint` |
| A change carries | `Key []any` (the identifier's values), `ID` 0 | `ID` |
| `deleted` | a row gone from the query's result: hard-deleted, **or no longer matching its `WHERE`** (a soft delete under `WHERE deleted_at IS NULL`). `Key` only, the zero `Data` | a row gone from the table |
| How a run reads | the whole query **once**, in identifier order, through a cursor, 1,000 rows per fetch; one more statement for the deleted | pages of 1,000 keys |
| Lock, pinned settings, delete guard | the same, per query name | per table |

- **A changed query starts over.** The hash is taken over `Query` exactly as given (spacing too) and
  `IdentifierField`. When it differs from the stored one, the view and its track table are dropped and made again,
  and the next run sends **every row `new`**. Rows the old query returned and the new one does not are **never sent
  as `deleted`**: if your copy must lose them, clear it yourself for that query.
- **The identifier is yours to keep unique** and never `NULL`. The package does not check uniqueness: a repeated
  identifier is sent `modified` on every run. A `NULL` in an identifier column stops the run with an error naming it.
- **Refused** with `ErrUnsupportedQuery`, and nothing created or changed: no `Name`, `Query` or `IdentifierField`; an
  `IdentifierField` column the query's result lacks; a column returned twice, or named `san_tm_…` (the package's
  own); a name too long for `<name>_view_track` (63 bytes) or already a tracked table's; a schema that does not exist.
  SQL Postgres itself refuses comes back as Postgres's error.
- **The view holds its tables.** While it exists, the old system's `ALTER COLUMN … TYPE` or `DROP COLUMN` of a
  column it reads, and `DROP TABLE` of a table it reads, fail. Call `TrackWithQueryDrop` first ([Operations](#operations)).
- **A view keeps the column list it was made with**, `SELECT *` included: a column the old system adds later is not
  seen (and sends nothing) until the query changes, or it is dropped and tracked again.
- **The cursor holds its snapshot for the whole run**, so the old database's vacuum cannot clear rows changed
  meanwhile until the run ends: seconds normally, minutes on a first run.

---

## Errors — what a scheduler does

| `TrackTable` / `TrackWithQuery` returns | It means | The scheduler should |
| --- | --- | --- |
| `nil` | everything changed was sent | nothing |
| `ErrStillRunning` | the previous run on this table (or query) hasn't finished (a slow run, or two instances or crons at once), or a `TrackTableReset` is emptying it (a `TrackWithQueryDrop` is dropping it). Nothing was touched | **skip**: log it, the next tick picks it up. Not a failure |
| `*TooManyDeletesError` (matches `ErrTooManyDeletes`) | more than **50** rows AND more than **`max_delete_percent`** (default 10) of the tracked rows are gone. **Nothing at all was sent**, not even the new and modified rows | **alert a person**. Usually the table was caught half-empty (being truncated and refilled, or restored) and the next tick is fine. A real purge is let through by hand ([Operations](#operations)). The error has `Table`, `Deletions`, `Tracked`, `LimitPercent` and `ConfigTable` |
| `ErrUnsupportedTable`, `ErrTableNotFound` | the table can never be tracked as listed (see [Which tables](#which-tables)). Nothing was created | **fix the job's table list**. Retrying won't help |
| `ErrUnsupportedQuery` | the query can never be tracked as given (see [Tracking a query](#tracking-a-query-trackwithquery)). Nothing was created or changed: a query tracked before keeps its view and acks | **fix the query**. Retrying won't help |
| your handler's error (wrapped: `errors.Is` works) | your write failed. The run stopped at that change | log it. What was acked stays acked; the rest comes next tick |
| any other error | the old database failed, or `max_delete_percent` isn't a number | log it, retry next tick |

The guard examples: 30 of 40 deleted passes (under the floor of 50); 60 of 600 passes (exactly 10% is not *over*
10%); 60 of 120 stops the run.

[examples/scheduled](examples/scheduled/main.go) is a ticker over a list of tables with this `switch`, and plays a
mass delete, the alert, and an operator letting it through.

---

## Which tables

| | |
| --- | --- |
| **Supported** | a table whose primary key is **one** `smallint`, `integer` or `bigint` column |
| **Refused** (`ErrUnsupportedTable`) | a key of two or more columns (join tables such as `user_teams`), a text or uuid key, no primary key, and a schema or table name longer than 57 bytes (its `_track` name would pass Postgres's 63-byte limit) |
| **The name** | `"schema.table"`, or a bare `"table"` found through the connection's `search_path` |
| **`T`** | a struct, or a pointer to one, with a field GORM maps to the key column (`ID` → `id`). Other columns are optional; columns `T` doesn't have are ignored |

A join table's rows are invisible to `TrackTable`: neither its memberships nor its hard deletes are seen, and they
don't change the parent row's hash either (decision
[only-single-column-keys-are-supported](../../../docs/technical/packages/table_mirroring/context_decision.md#only-single-column-keys-are-supported)).
Track it through a query keyed on its columns instead ([Tracking a query](#tracking-a-query-trackwithquery)).

---

## What it creates in the tracked database

For a tracked schema `S`, inside the same database, on the first call for each table or query:

| Table | Columns | |
| --- | --- | --- |
| `S_track.configurations` | `id`, `name` (unique), `value` | holds `max_delete_percent`, seeded as `10` |
| `S_track.tracked_tables` | `id`, `name` (unique), `type` (`table` / `view`), `query_hash` | one row per table or query tracked; a table's `query_hash` is `''`. Read by `TrackTableList`. A track schema made by an earlier version (`id`, `table_name`) is brought up to these columns by the next call that sets anything up, every ack kept |
| `S_track.<table>_track` | `id` (the source row's id), `last_hash integer`, `last_change timestamptz` | one row per acknowledged row. `last_change` is the time of the **ack**, not of the source edit |
| `S_track.<query>_view` | the query's columns | a tracked query, stored as a view |
| `S_track.<query>_view_track` | the `IdentifierField` columns (their types in the view; the primary key), `last_hash`, `last_change` | one row per acknowledged row of the query |

A table and a query never share a name in one schema, nor a track table (a table `x_view` and a query `x` would both
want `x_view_track`): the second is refused.

These live in the tracked database, not in revamp's, so they are not in
[docs/database-schema.md](../../../docs/database-schema.md).

---

## Operations

**The database role** the job connects with needs to read the tracked tables, and to create the track schema on the
first call:

```sql
GRANT CREATE ON DATABASE <old_db> TO <mirror_role>;   -- creates S_track on the first call
GRANT USAGE ON SCHEMA public TO <mirror_role>;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO <mirror_role>;
```

**Let a real purge through** (after a `TooManyDeletesError` you have checked):

```sql
UPDATE public_track.configurations SET value = '100' WHERE name = 'max_delete_percent';
-- wait for ONE run, then:
UPDATE public_track.configurations SET value = '10' WHERE name = 'max_delete_percent';
```

The value is a percentage from 0 up. If the row is absent, the limit is 10. Every run reads and checks the value, so
a typo (`'ten'`) fails the very next run of every table in that schema. It never silently turns the guard off.

**See what a schema tracks:** `TrackTableList` lists its tables and tracked queries, ordered by name. It creates and
locks nothing (so it may show a run half-way), and a schema never tracked gives an empty list.

```go
list, err := san_table_mirroring.TrackTableList(ctx, oldDB, "public")
for _, t := range list {
    // t.Name, t.Type (TrackedTypeTable / TrackedTypeView), t.QueryHash ("" for a table),
    // t.Rows (rows in its track table), t.LastAck (its newest last_change; zero when it holds none)
}
```

The same for one table, by hand:

```sql
SELECT count(*) AS tracked, max(last_change) AS last_ack FROM public_track.users_track;
```

**Start a table over** (every row is sent as `new` on the next run, so your writes must be upserts):

```go
err := san_table_mirroring.TrackTableReset(ctx, oldDB, "public.users")
```

It empties `public_track.users_track` under the same per-table lock a run takes, so it never empties a table under a
running run. While a run holds the lock it returns `ErrStillRunning` and empties nothing: try again once the run has
ended. On the next run nothing counts as deleted, so the delete guard doesn't stop it. The table keeps its
`tracked_tables` row. It refuses the same tables `TrackTable` does (`ErrUnsupportedTable`, `ErrTableNotFound`), and a
table that was never tracked has nothing to empty (`nil`).

**Reset while no job runs on the table.** An `Ack` that lands after the reset writes its row back, and that row is
then not sent as `new`. The usual case is a caller's final `AckAll` flush, which runs after `TrackTable` has returned
and so after the lock is gone.

By hand, when the job is stopped (this takes no lock; the next run creates the table again):

```sql
DROP TABLE public_track.users_track;
```

**Stop tracking a table:** drop its `_track` table and delete its row from `tracked_tables` (`WHERE name = 'users'`).

**Before the old system alters or drops what a tracked query reads, drop the query.** Its view holds every column
and table it reads: the old system's `ALTER COLUMN … TYPE` or `DROP COLUMN` of such a column, or `DROP TABLE` of such
a table, fails while the view exists. So, before that migration:

```go
err := san_table_mirroring.TrackWithQueryDrop(ctx, oldDB, "public.memberships")
```

It drops `public_track.memberships_view`, `memberships_view_track` and the query's `tracked_tables` row, under the
same per-query lock a run takes: while a run holds it, it returns `ErrStillRunning` and drops nothing (try again once
the run has ended). A name nothing tracks returns `nil`; a name tracked as a table is refused (`ErrUnsupportedQuery`).
After the migration, the next `TrackWithQuery` makes the view again and sends every row `new`.

**Start a query over:** `TrackWithQueryDrop`, then `TrackWithQuery` (`TrackTableReset` is for tables). Changing the
query's text or `IdentifierField` does the same by itself ([Tracking a query](#tracking-a-query-trackwithquery)).

**Expect a whole-table resend**, where every row arrives `modified` once, when:
- a column is added to or dropped from a source table (a tracked query: never — its view keeps its columns);
- one of the pinned settings is changed in the package;
- the old database moves to a Postgres major version that changes `hashtext`.

Nothing is lost, and the delete guard doesn't stop it, but it costs a first-run's worth of writes.

---

## Performance

`TestPerf_TrackTable` (`-tags perfaudit`), one table of 200,000 rows on the local docker Postgres 17:

| | |
| --- | --- |
| first run, acked with `AckAll` per 1,000 | 15.2 s |
| nothing changed | 0.6 s |
| 1% changed, `Ack` one by one | 2.7 s |
| 1% deleted, `Ack` one by one | 3.1 s |

A run is one pass over the table. Each page of 1,000 keys walks the primary key index, and each row looks up its
track row by key. The probe fails if either page query's plan contains a seq scan: an earlier version used a join,
which re-read the whole track table for every page.

`TestPerf_TrackWithQuery`, a tracked query no identifier can narrow — a window function, `rank() OVER (PARTITION BY
shop_id ORDER BY amount DESC, id)`, over 50,000 orders:

| | |
| --- | --- |
| first run, fetches of 1,000, acked with `AckAll` per 1,000 | 3.7 s |
| the same first run with fetches of 100 (ten times the fetches) | 4.0 s |
| nothing changed | 0.09 s |
| 1% of amounts changed (500 rows), `Ack` one by one | 0.45 s |
| 1% deleted, `Ack` one by one (500 deleted, and 1,994 rows whose rank moved) | 1.9 s |

The query is read once per run, so ten times the fetches cost about the same: read in pages by identifier, as tables
are, the window is computed again for every page (measured at ≈3.7 s for an unchanged run of this shape, decision
[a-tracked-query-is-read-once-per-run](../../../docs/technical/packages/table_mirroring/context_decision.md#a-tracked-query-is-read-once-per-run)).
The probe fails if the two first runs drift apart by more than three times, or if either cursor's plan computes the
window more than once or runs a subquery per row.

---

## Limits

- **Postgres only** (`hashtext`, `to_regclass`, advisory locks).
- **The hash is 32-bit.** It is only ever compared with the same row's previous hash, so the one risk is an edit that
  keeps the same hash: about 1 in 4.3 billion edits, missed without a sign (decision
  [hashtext-stays-and-the-settings-are-pinned](../../../docs/technical/packages/table_mirroring/context_decision.md#hashtext-stays-and-the-settings-are-pinned)).
- **Rows changing during a run:**
  - a row deleted between its page's hash and its data read is skipped, and reported deleted next run;
  - a row edited in between arrives with newer `Data` and the older hash, so it is sent again next run.
  - a tracked query reads one snapshot per cursor, so it sees no change made during the run; the next run does.

---

## Tests

```bash
go test ./backend/pkgs/san_table_mirroring/                       # 35 tests, real Postgres (skips without one)
go test -tags perfaudit -run TestPerf_ -v ./backend/pkgs/san_table_mirroring/
go run ./backend/pkgs/san_table_mirroring/examples/basic           # and batched, scheduled
```

`example_test.go` holds an `Example` for `TrackWithQuery`, `TrackWithQueryDrop` and `TrackTableList` (compiled, not
run: each needs the old database).

The tests COMMIT. Locks and `Ack` on another connection only behave for real across independent connections, so
each test works in its own `stm_<random>` schema and drops it, and its `_track` twin, at the end.
