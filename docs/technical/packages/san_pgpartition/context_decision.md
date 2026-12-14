# Decisions — `san_pgpartition/context.md`

What the owner decided about [context.md](./context.md), recorded before it was acted on.
**Append-only.** Each entry carries what it decided and why.

| Decision | |
| --- | --- |
| [the-already-partitioned-check-reads-partitioned-tables](#the-already-partitioned-check-reads-partitioned-tables) | Flow step 1 (*already partitioned → error*) is a lookup in the manager schema's `partitioned_tables` |
| [partitionexisttable-is-the-conversion](#partitionexisttable-is-the-conversion) | The draft’s `manager.PartitionExistTable` is the conversion (copy and swap); the built read-only check loses that name |
| [an-empty-table-is-swapped-too](#an-empty-table-is-swapped-too) | An empty table goes through the same two renames (no seed) — it ends partitioned with an empty `_old` |
| [the-row-is-saved-last-in-the-same-transaction](#the-row-is-saved-last-in-the-same-transaction) | The whole conversion is one transaction; its last step writes the row into `partitioned_tables` |
| [the-new-table-gets-the-indexes-and-foreign-keys](#the-new-table-gets-the-indexes-and-foreign-keys) | The conversion re-creates the indexes (unique too) and foreign keys on `<table>_new` before the seed |
| [the-primary-key-gains-the-partition-key-other-unique-keys-stop-it](#the-primary-key-gains-the-partition-key-other-unique-keys-stop-it) | A primary key without the partition key becomes `(id, <Key>)`; any other unique key without it stops the conversion with an error |
| [the-old-tables-own-foreign-keys-move-after-the-renames](#the-old-tables-own-foreign-keys-move-after-the-renames) | The old table’s own foreign keys are dropped from it and added to the new table after the renames; the seed runs after them |
| [superseded-a-foreign-key-pointing-in-stops-the-conversion](#superseded-a-foreign-key-pointing-in-stops-the-conversion) | ⛔ reversed — see [foreign-keys-pointing-in-are-reshaped](#foreign-keys-pointing-in-are-reshaped) · Any other table’s foreign key pointing at the table stops the conversion with an error naming each one; nothing is created |
| [the-table-is-closed-to-reads-and-writes-during-the-copy](#the-table-is-closed-to-reads-and-writes-during-the-copy) | The renames run before the seed: reads and writes of the table wait until the commit, nothing is lost |
| [the-registry-row-keeps-the-whole-config](#the-registry-row-keeps-the-whole-config) | `partitioned_tables` keeps each table with its whole config (key, range type, location by name) and when it was converted |
| [children-up-front-maintain-provisions-ahead-and-empties-default](#children-up-front-maintain-provisions-ahead-and-empties-default) | Children for the existing rows at conversion, plus a DEFAULT; `MaintainPartitionTableProvision` creates children ahead, `MaintainPartition` moves any DEFAULT rows out — owner, against my recommendation (scenario 2 alone) |
| [default-rows-outside-the-range-stay-and-are-reported](#default-rows-outside-the-range-stay-and-are-reported) | `MaintainPartition` moves only DEFAULT rows between the oldest child and the horizon; the rest stay in DEFAULT and are reported every run — owner, against my recommendation |
| [the-old-table-is-kept-the-caller-drops-it](#the-old-table-is-kept-the-caller-drops-it) | `<table>_old` is kept after the swap; the caller drops it later — the id sequence moves to the new table so the drop works |
| [the-range-types-are-daily-month-year-and-fixed](#the-range-types-are-daily-month-year-and-fixed) | Four range types: `daily`, `month`, `year` (dates, in `Location`) and `fixed` (numbers) — the size of a `fixed` block is still open |
| [fixed-ranges-take-a-blocksize](#fixed-ranges-take-a-blocksize) | `fixed` stays: `PartitionRangeConfig.BlockSize int` sets the block, `[0, BlockSize)`, `[BlockSize, 2·BlockSize)`, … |
| [superseded-each-table-sets-its-own-futurehorizon](#superseded-each-table-sets-its-own-futurehorizon) | ⛔ WITHDRAWN — see [the-cron-gives-one-horizon-to-provision](#the-cron-gives-one-horizon-to-provision) · Each table keeps its own `PartitionRangeConfig.FutureHorizon int` in its row — owner, against my recommendation (one built-in horizon) |
| [the-cron-gives-one-horizon-to-provision](#the-cron-gives-one-horizon-to-provision) | The cron passes one horizon to `MaintainPartitionTableProvision(ctx, …)`; every table gets the same — owner, against my recommendation (one built-in horizon) |
| [the-horizon-counts-each-tables-own-periods](#the-horizon-counts-each-tables-own-periods) | `MaintainPartitionTableProvision(ctx, n int)`: the cron’s one number counts each table’s own periods — 6 months, 6 blocks (6 days, 6 years ⚠ my reading) |
| [the-build-defaults-are-confirmed](#the-build-defaults-are-confirmed) | Seven build defaults confirmed: `PartitionAttached`, the catalog check too, DEFAULT rows moved on provision, fixed names, setup on first call, call order + report, index names |
| [only-a-sequence-fed-primary-key-is-extended](#only-a-sequence-fed-primary-key-is-extended) | Only a single-column, sequence-fed primary key is extended to `(id, <Key>)`; any other primary key without the partition key stops the conversion |
| [a-generic-library-first-no-table-converted-yet](#a-generic-library-first-no-table-converted-yet) | The build is the generic library only — no revamp table converted yet; tests on throwaway tables shaped like revamp’s logs and refusal cases |
| [superseded-retention-drops-whole-old-children-for-opted-in-tables](#superseded-retention-drops-whole-old-children-for-opted-in-tables) | ⛔ WITHDRAWN — see [retention-is-not-in-this-build](#retention-is-not-in-this-build) · `MaintainPartitionRetention(ctx, n)` drops whole children older than n periods, only for opted-in tables, with a dry-run — owner, against my recommendation (not now) |
| [retention-is-not-in-this-build](#retention-is-not-in-this-build) | No retention in this build — dropping old children by age is decided when a table needs it (withdraws the B answered minutes earlier) |
| [the-builds-own-choices-are-confirmed](#the-builds-own-choices-are-confirmed) | The 8 choices the build made on its own are kept (extra refusals, NULL keys, continuous children, Location, fixed provisioning, per-table transactions, no-children maintain, TEMP) |
| [foreign-keys-pointing-in-are-reshaped](#foreign-keys-pointing-in-are-reshaped) | A foreign key pointing in is reshaped, not refused: the referencing table gets a key column, filled, and a key on `(fk, new column)` — owner, against my recommendation |
| [a-trigger-fills-the-new-column-on-later-writes](#a-trigger-fills-the-new-column-on-later-writes) | A trigger on each reshaped referencing table fills the new column on later writes and refuses a missing id — app unchanged |
| [a-referenced-rows-key-change-cascades](#a-referenced-rows-key-change-cascades) | Re-created keys are `ON UPDATE CASCADE`; the old key’s `ON DELETE` action is kept |
| [the-new-column-is-named-after-the-foreign-key](#the-new-column-is-named-after-the-foreign-key) | The added column is `<fk column minus _id>_<Key>` (`user_created_at`); a clash or an over-long name stops the conversion |
| [a-move-out-of-default-lifts-the-keys-pointing-in](#a-move-out-of-default-lifts-the-keys-pointing-in) | A move out of DEFAULT drops the keys pointing in, moves, and adds them back — fixes cascade deletes in `edefe45` |
| [the-fill-function-runs-with-its-owners-rights](#the-fill-function-runs-with-its-owners-rights) | The fill function is `SECURITY DEFINER` (pinned search_path) — writes need no new privilege; confirms Phase 3 choice 1 |
| [the-fill-names-follow-the-key](#the-fill-names-follow-the-key) | Fill trigger and function are `<key>_fill`; any clash stops the conversion — confirms Phase 3 choice 2 |
| [orphans-under-a-not-valid-key-stop-the-conversion](#orphans-under-a-not-valid-key-stop-the-conversion) | Orphans under an old `NOT VALID` key stop the conversion, naming the key and an id — confirms Phase 3 choice 3 |
| [maintenance-locks-referencing-tables-only-as-hard-as-needed](#maintenance-locks-referencing-tables-only-as-hard-as-needed) | Maintenance locks referencing tables `SHARE ROW EXCLUSIVE` when only creating children, `ACCESS EXCLUSIVE` for moves and conversions — order unchanged |
| [a-move-lifts-the-tables-keys-to-itself-too](#a-move-lifts-the-tables-keys-to-itself-too) | A move also lifts the table’s own keys to itself — every key pointing at the table, no exception |

---

## the-already-partitioned-check-reads-partitioned-tables

> Owner (2026-11-17), in chat, while Q1 (*does `PartitionExistTable` keep its built meaning — a read-only check that a
> child is attached to a parent?*) was asked: **"checking is just check in configuration schema"**, then **"look again
> ## What inside Partition Manager Schema"** — the section the owner had just added to [context.md](./context.md):
> *"1. Configuration san postgress partition 2. Information of Table that been partitioned. it in table
> `partitioned_tables`"*.

**The verdict.** Step 1 of the conversion flow — *check already partitioned, if already partitioned, return error* — is
answered from the manager's own schema (the `schema` given to `NewManager(db, schema)`): the table is already
partitioned when it has a row in `<schema>.partitioned_tables`.

```mermaid
flowchart LR
  C["manager.PartitionExistTable(ctx, table, pconf)"] --> L{"row in schema.partitioned_tables?"}
  L -- yes --> E["return error"]
  L -- no --> F["steps 2 to 5 - copy and swap"]
```

| Point | Settled as |
| --- | --- |
| where step 1 looks | `<schema>.partitioned_tables`, the manager's list of tables it has partitioned |
| what the manager schema holds | the package's configuration, and `partitioned_tables` (per [context.md](./context.md)) |

**What it does NOT settle**
- Q1 itself: whether the built package function `PartitionExistTable(ctx, db, parent, child) (bool, error)` keeps that
  name now that the draft uses it for the conversion.
- A table partitioned outside the manager (by hand, in a migration) has no row in `partitioned_tables`. Whether step 1
  also asks PostgreSQL (`pg_class.relkind = 'p'`) is open — *(Not asked — the build's default would be: refuse it too)*.
- The columns of `partitioned_tables` (does it keep each table's `PartitionRangeConfig`?) and what *configuration*
  the schema holds.

⛔ Not built. The package today has no manager, no manager schema and no conversion; nothing reads `partitioned_tables`.

🔄 *(2026-11-17)* **Q1 settled in chat** — the conversion takes the name: [partitionexisttable-is-the-conversion](#partitionexisttable-is-the-conversion).

🔄 *(2026-11-17)* **The owner renamed the parameter, in chat** — *"i edited "manager := san_pgpartition.NewManager(db *gorm.DB, schemaconf string)" schema conf is containing table configuration and all information about partitioning. it is not schema that contain table that we partitioned"*. Read `<schema>` above as `<schemaconf>`: the manager’s own schema, holding its configuration and `partitioned_tables`. The tables being partitioned live wherever their `TableName{Schema, Name}` says.

✅ **Built 2026-11-17** — `pdcgo/san_pgpartition@edefe45`: `convert.go` (`registered`, `checkRelation`); `TestManagerPartitionExistTableRefusesATableAlreadyPartitioned`, `…ConcurrentCallersConvertOnce`. 71 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## partitionexisttable-is-the-conversion

> Owner (2026-11-17), in chat, answering Q1 (*what happens to the built `PartitionExistTable(ctx, db, parent,
> child)` — A: the draft gets the name, the built check is renamed and stays public; B: the draft gets the name, the
> built check becomes internal; C: the built check keeps the name*): **"check context again"** — [context.md](./context.md)
> now titles its flow diagram *"## Flow PartitionExistTable."*. The name part matches A and B, *as recommended*.

**The verdict.** `manager.PartitionExistTable(ctx, table, pconf) error` is the method that turns an existing plain table
into a partitioned one (check `partitioned_tables` → create `<table>_new` → seed → rename the old to `<table>_old` →
rename `<table>_new` to `<table>`), as drawn in [context.md](./context.md).

**It reverses** the meaning built on 2026-11-17 and written in the package's `README.md` and `exist.go` doc comment:
*"`PartitionExistTable(ctx, db, parent, child)` reports whether child is a partition attached directly to parent"*
(a read-only `(bool, error)` check, called by the owner's `examples/ensure/main.go`). **What is given up:** that name for
the check — the check itself stays.

**What it does NOT settle**
- Whether the built check stays public under a new name (A) or becomes internal to the manager (B) — the answer settled
  only the name. *(The build's default, to confirm: renamed `PartitionAttached`, kept public.)*

⛔ Not built. The package still exports `PartitionExistTable(ctx, db, parent, child) (bool, error)` as the check; the
rename changes `exist.go`, its tests, `example_test.go`, `README.md` and the owner's `examples/ensure/main.go` (the
owner's file — he edits it, or says so).

✅ **Built 2026-11-17** — `pdcgo/san_pgpartition@edefe45`: `convert.go` `(*Manager).PartitionExistTable`; the check is `PartitionAttached` in `attached.go` (`TestPartitionAttached`). 71 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## an-empty-table-is-swapped-too

> Owner (2026-11-17), in chat, answering Q7 (*P8: on "is old table have data? → no" the flow ended right after creating
> `<table>_new`, so an empty table was never swapped; P9: no step writes `partitioned_tables` — A: the "no" branch goes on
> to the same two renames and both branches write the row, one transaction; B: an empty original is dropped instead
> of kept as `_old`*): **"im edited again"** — [context.md](./context.md)'s flow now reads
> `haved-->|no|rename_old["rename [tablename] to [tablename]_old"]`. Matches A's first half, *as recommended*.

**The verdict.** An empty table takes the same path as one with rows, minus the seed: create `<table>_new` → rename
`<table>` to `<table>_old` → rename `<table>_new` to `<table>`. It always ends partitioned, with an (empty)
`<table>_old` beside it.

```mermaid
flowchart LR
  N["create table_new"] --> D{"old table has data?"}
  D -- yes --> S["seed"] --> R1
  D -- no --> R1["rename table to table_old"]
  R1 --> R2["rename table_new to table"]
```

**What it does NOT settle**
- P9: the diagram still has no step that writes the table's row into `partitioned_tables`, so step 1 would not see it
  on the next call.
- What happens to `<table>_old` later (Q5).

⛔ Not built.

🔄 *(2026-11-17)* **Order amended** by [the-old-tables-own-foreign-keys-move-after-the-renames](#the-old-tables-own-foreign-keys-move-after-the-renames): the seed now runs after the renames. The verdict holds.

✅ **Built 2026-11-17** — `pdcgo/san_pgpartition@edefe45`: `convert.go`; `TestManagerPartitionExistTableSwapsAnEmptyTable`. 71 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## the-row-is-saved-last-in-the-same-transaction

> Owner (2026-11-17), in chat, answering Q7 (rest) (*where does "save to `partitioned_tables`" go — A: a last step after
> "rename `<table>_new` to `<table>`", in the same transaction as the whole flow, so the row and the swap commit together
> or not at all, and a second caller waits for the first and then gets "Already partitioned"; B: a first step in its own
> transaction as `converting`, changed to `done` at the end*): **"A"**, *as recommended*.

**The verdict.** The whole `PartitionExistTable` flow is ONE transaction, and its last step writes the table's row into
`<schemaconf>.partitioned_tables`. A failure anywhere leaves no `<table>_new`, no `<table>_old` and no row; there is no
"converting" state.

```mermaid
flowchart LR
  C["check partitioned_tables"] --> N["create table_new"] --> S["seed, when there is data"] --> R1["rename table to table_old"] --> R2["rename table_new to table"] --> W["insert row into partitioned_tables"] --> K["commit"]
```

| Point | Settled as |
| --- | --- |
| transaction | one, around every step |
| the registry row | written last, commits with the swap |
| two callers on the same table | the second waits for the first, then finds the row → "Already partitioned" error |

**What it does NOT settle**
- How writes from the app during the copy are kept (P2 — the copy alone holds only `AccessShareLock` on the old table).
- What the row stores beyond the table's name (its `PartitionRangeConfig`?).
- *(Not asked — the build's default: the second caller waits because the flow first locks the registry for that
  table; the exact lock is a build detail.)*

⛔ Not built.

🔄 *(2026-11-17)* **Order amended** by [the-old-tables-own-foreign-keys-move-after-the-renames](#the-old-tables-own-foreign-keys-move-after-the-renames): the seed now runs after the renames; the row is still written last.

✅ **Built 2026-11-17** — `pdcgo/san_pgpartition@edefe45`: `convert.go` (`register` last, one transaction); `TestManagerPartitionExistTableWritesTheRegistryRow`, `…RollsBackEverythingOnAFailureMidway`, `…ConcurrentCallersConvertOnce`. 71 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## the-new-table-gets-the-indexes-and-foreign-keys

> ⛔ **SUPERSEDED for the foreign keys only** *(2026-11-17)* by [the-old-tables-own-foreign-keys-move-after-the-renames](#the-old-tables-own-foreign-keys-move-after-the-renames): they are dropped from the old table and added to the new one after the renames. The index half of this entry holds.

> Owner (2026-11-17), in chat, while Q2 (*writes during the copy*) was asked: **"im edited again ## Flow
> PartitionExistTable. section"** — [context.md](./context.md)'s flow gained two steps between *"Create Table Partition
> [tablename]_new"* and *"is old table have data ?"*: **"Initiating index related. like unique and other"** →
> **"initiating foreign key"**. It is the owner's own rule on my P3/P4 (unique keys, foreign keys) and rules out Q3's C
> (*drop them and carry on*).

**The verdict.** The conversion re-creates the old table's indexes — unique ones included — and its foreign keys on
`<table>_new` before any data is seeded, so the swapped-in table keeps the old table's rules.

```mermaid
flowchart LR
  N["create table_new"] --> I["indexes, unique and others"] --> F["foreign keys"] --> D{"old table has data?"}
```

**What PostgreSQL 17 allows** (probed 2026-11-17 on a throwaway server, a table `PARTITION BY RANGE (created_at)`):

| On the partitioned `<table>_new` | Result |
| --- | --- |
| `PRIMARY KEY (id)` | refused — *unique constraint on partitioned table must include all partitioning columns* |
| `UNIQUE (username)` | refused — same error |
| `PRIMARY KEY (id, created_at)`, `UNIQUE (username, created_at)` | accepted |
| an ordinary index (`team_id`) | accepted |
| its own foreign key out (`team_id → teams(id)`) | accepted |
| another table's foreign key in, to `(id)` | refused — *there is no unique constraint matching given keys* |
| another table's foreign key in, to `(id, created_at)` | accepted — the other table must carry `created_at` too |

**What it does NOT settle**
- A primary or unique key that does not contain the partition key (most tables' `PRIMARY KEY (id)`): extend it, or stop.
- Other tables' foreign keys pointing IN at the table: after the renames they still point at `<table>_old` (probed).
- *(Not asked — order only)*: building the indexes and foreign keys before the seed checks every copied row against
  them; building them after the seed gives the same table and is usually faster on a big one.
- Q2 (writes during the copy) is still open.

⛔ Not built.

✅ **Built 2026-11-17** — `pdcgo/san_pgpartition@edefe45`: the index half: `index.go`; `TestManagerPartitionExistTableKeepsIndexNames`. 71 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## the-primary-key-gains-the-partition-key-other-unique-keys-stop-it

> ⛔ **SUPERSEDED for primary keys not fed by a sequence** *(2026-11-17)* by [only-a-sequence-fed-primary-key-is-extended](#only-a-sequence-fed-primary-key-is-extended): only a single-column, sequence-fed key is extended; any other stops the conversion. The rest of this entry holds.

> Owner (2026-11-17), in chat, answering Q3 (*a primary or unique key without the partition key — A: `PRIMARY KEY (id)`
> is extended to `(id, <Key>)` automatically, any other unique key without the partition key stops the conversion with an
> error naming it; B: every unique key gets the partition key added; C: any such key stops it, the primary key
> included*), after asking *"why your recomendation shape is (id, created_at) ?"*: **"yes, A"**, *as recommended*.

**The verdict.** When the old table's primary key lacks the partition key, the conversion builds `<table>_new` with
`PRIMARY KEY (<old key columns>, <Key>)` — the old columns first, the partition key last. Any OTHER unique key or unique
index that lacks the partition key stops the conversion before anything is created, with an error naming each one; the
caller changes it in its own migration first.

```mermaid
flowchart LR
  K{"primary key has Key?"} -- no --> X["extend: id, Key"]
  K -- yes --> U
  X --> U{"another unique key without Key?"}
  U -- yes --> E["error naming each one, nothing created"]
  U -- no --> G["go on: create table_new"]
```

| Point | Settled as |
| --- | --- |
| `PRIMARY KEY (id)`, partitioned on `created_at` | becomes `PRIMARY KEY (id, created_at)` |
| `UNIQUE (username)` | error — the caller drops it or reshapes it first |
| a unique key that already holds the partition key | copied as it is |

**What is given up** (probed 2026-11-17, PostgreSQL 17, 3 monthly partitions, 120,000 rows):
- PostgreSQL no longer refuses a repeated `id` on its own: `id = 999999` inserted in October and again in November were
  both accepted. `id` stays unique because the sequence never hands out a number twice; an explicit id (an import) is
  not checked.
- A lookup by `id` alone searches one index per partition (an `Append` over all 3); adding the partition key reaches one.
- `ON CONFLICT (id)` upserts stop working on that table.

Why `(id, <Key>)` and not B: `UNIQUE (username, created_at)` makes only the exact pair unique, so the same username with
any other `created_at` is accepted — the rule would quietly stop holding.

**What it does NOT settle**
- Other tables' foreign keys pointing IN at the table (they need `(id, <Key>)` on their side).

⛔ Not built.

✅ **Built 2026-11-17** — `pdcgo/san_pgpartition@edefe45`: `index.go`, `refusal.go`; `TestManagerPartitionExistTableRefusals` (unique-key cases), `…MonthlyInJakarta` (extended key). 71 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## the-old-tables-own-foreign-keys-move-after-the-renames

> Owner (2026-11-17), in chat, after I asked which foreign keys the new *"Is old have foreign Key ?"* step meant (Reading
> 1: the old table's OWN keys, `users.team_id → teams`; Reading 2: other tables' keys pointing at it, `orders.user_id →
> users`): **"im change ## Flow PartitionExistTable. section"**, then **"im edited again"** — the step now reads **"Is old
> table have foreign Key ?"** → yes → *"remove foreign key in old table"* → the two renames → *"add foreign key in new
> partitioned table"* → *"is old table have data ?"* → seed. That is Reading 1.

**The verdict.** The old table's own foreign keys (the ones it holds, pointing OUT at other tables) are moved, not
copied up front: they are dropped from the old table, the two renames run, and then they are added to the new
partitioned `<table>`. The seed now runs AFTER the renames and after those keys are back, so every copied row is checked
against them. A table with no foreign keys of its own skips the drop and the add. All of it stays one transaction
([the-row-is-saved-last-in-the-same-transaction](#the-row-is-saved-last-in-the-same-transaction)).

```mermaid
flowchart LR
  I["indexes on table_new"] --> F{"old table has own foreign keys?"}
  F -- yes --> D["drop them from the old table"] --> R["rename table to table_old, table_new to table"] --> A["add them to the new table"] --> S["seed, when there is data"]
  F -- no --> R2["the same two renames"] --> S
```

PostgreSQL 17 accepts a foreign key going OUT of a partitioned table (probed 2026-11-17, `team_id → teams(id)`).

**What it amends**
- [the-new-table-gets-the-indexes-and-foreign-keys](#the-new-table-gets-the-indexes-and-foreign-keys): its foreign-key half
  (*created on `<table>_new` before the renames*) — they are now moved after the renames. The index half holds.
- The order drawn in [an-empty-table-is-swapped-too](#an-empty-table-is-swapped-too) and
  [the-row-is-saved-last-in-the-same-transaction](#the-row-is-saved-last-in-the-same-transaction): the seed follows the
  renames now. Both verdicts still hold.

**What it does NOT settle**
- Q8: other tables' foreign keys pointing IN at the table — after the renames they still point at `<table>_old`.

⛔ Not built.

🔄 *(2026-11-17)* **Q8 settled in chat** — keys pointing IN stop the conversion: [superseded-a-foreign-key-pointing-in-stops-the-conversion](#superseded-a-foreign-key-pointing-in-stops-the-conversion).

✅ **Built 2026-11-17** — `pdcgo/san_pgpartition@edefe45`: `foreignkey.go`; `TestManagerPartitionExistTableMovesItsOwnForeignKeys`, `…ValidatesANotValidForeignKey`. 71 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## superseded-a-foreign-key-pointing-in-stops-the-conversion

> ⛔ **SUPERSEDED** *(2026-11-18)* by [foreign-keys-pointing-in-are-reshaped](#foreign-keys-pointing-in-are-reshaped): a foreign key pointing in no longer stops the conversion — the conversion reshapes the referencing table.

> Owner (2026-11-17), in chat, answering Q8 (*other tables' foreign keys pointing at the table being converted — A: any
> such key stops the conversion before anything is created, with an error naming each one, and the caller deals with
> them in its own migration first; B: the conversion drops them and carries on; C: the conversion reshapes the other
> tables itself — adds the key column, fills it, re-creates the key on `(id, <Key>)`*): **"A"**, *as recommended*.

**The verdict.** Before creating anything, the conversion looks for foreign keys held by OTHER tables that reference the
table being converted. If there is any, it returns an error naming each one (`<schema>.<table>.<constraint>`) and
creates, renames and copies nothing. The caller drops them, or reshapes the other table, in its own migration and calls
again.

```mermaid
flowchart LR
  C["check partitioned_tables"] --> F{"another table has a foreign key to it?"}
  F -- yes --> E["error naming each key, nothing created"]
  F -- no --> N["create table_new and go on"]
```

**Why** (probed 2026-11-17, PostgreSQL 17): after the renames such a key still points at `<table>_old` — a new `orders`
row for a new user failed with *Key (user_id)=(3) is not present in table "users_old"* — and it cannot be re-created
against the new table on `(id)` alone: *there is no unique constraint matching given keys*, because the primary key is
now `(id, <Key>)` ([the-primary-key-gains-the-partition-key-other-unique-keys-stop-it](#the-primary-key-gains-the-partition-key-other-unique-keys-stop-it)).
Only `(user_id, user_created_at) → users(id, created_at)` works, which needs a column on the other table.

**What is given up:** a table that others point at (revamp: `inventory_transactions` has 16 such keys, `batches` 7)
cannot be converted until the caller has removed or reshaped every one of them.

⛔ Not built.

✅ **Built 2026-11-17** — `pdcgo/san_pgpartition@edefe45`: `refusal.go` (`ErrReferencedByForeignKey`); `TestManagerPartitionExistTableRefusals`. 71 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## the-table-is-closed-to-reads-and-writes-during-the-copy

> Owner (2026-11-17), in chat, answering Q2 (*with the renames before the seed, the table is locked from the first
> rename to the commit — A: keep that order: nothing is lost, the table is down for reads and writes while the copy
> runs; B: seed before the renames under an `EXCLUSIVE` lock, so reads go on and only writes wait; C: no copy — the old
> table becomes one "history" partition*): **"A"**, *as recommended*.

**The verdict.** The order in [context.md](./context.md) stands: the renames run first, then the seed, all in one
transaction. From the first rename until the commit, every read and write of the table by the app waits. Nothing written
by the app is lost: a write that waited lands in the new partitioned table once the conversion commits.

**Probed** (2026-11-17, PostgreSQL 17 — renames, a 6-second seed, commit; the app working on `users` meanwhile):

| App call during the copy | Result |
| --- | --- |
| `INSERT INTO users …` | waited 4.1 s, then went into the NEW table (`users_202611`) |
| `SELECT count(*) FROM users` | waited 3.6 s |
| `pg_locks` meanwhile | `RowExclusiveLock` and `AccessShareLock` on `users`, not granted |

```mermaid
sequenceDiagram
  participant M as PartitionExistTable
  participant P as PostgreSQL
  participant A as the app
  M->>P: rename table to table_old, table_new to table
  A->>P: insert or select on table
  Note over A,P: waits
  M->>P: seed, then commit
  P-->>A: runs on the new partitioned table
```

**What is given up:** the table is unavailable for as long as the copy takes — seconds for a small table, longer for a
big one. Converting a big, busy table is a maintenance-window job.

⛔ Not built.

✅ **Built 2026-11-17** — `pdcgo/san_pgpartition@edefe45`: `convert.go` (renames before the seed); `TestManagerPartitionExistTableAppInsertDuringTheCopyLandsInTheNewTable`. 71 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## the-registry-row-keeps-the-whole-config

> Owner (2026-11-17), in chat, answering Q9 (*what a row in `partitioned_tables` stores — A: the table plus its whole
> config (`key`, `range_type`, `location` by name) and when it was converted, so a later "create the upcoming
> partitions" call needs only `ctx`; B: the table only, and every later call is given the config again*): **"A"**,
> *as recommended*.

**The verdict.** `<schemaconf>.partitioned_tables` holds one row per converted table: the table's schema and name, its
`PartitionRangeConfig` as given at conversion — `key`, `range_type`, `location` stored by its IANA name (e.g.
`Asia/Jakarta`) — and when it was converted. The config is given once, to `PartitionExistTable`; every later call reads
it from the row.

| Column (meaning) | Example |
| --- | --- |
| the table's schema and name | `public`, `stock_movements` |
| `key` | `created_at` |
| `range_type` | `monthly` |
| `location` | `Asia/Jakarta` |
| converted at | `2026-11-17 16:40 +07` |

*(Not asked — the build's defaults: the exact column names and types, and a unique key on the table's schema + name.)*

**What it does NOT settle**
- The call that creates upcoming partitions from these rows — its name, how far ahead, partition names (Q4).
- What a `fixed` (number) range stores — its size is not in `PartitionRangeConfig` yet.

⛔ Not built.

✅ **Built 2026-11-17** — `pdcgo/san_pgpartition@edefe45`: `manager.go` (registry created on the first call); `TestManagerPartitionExistTableWritesTheRegistryRow`, `TestManagerFirstCallsCreateTheRegistryOnce`. 71 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## children-up-front-maintain-provisions-ahead-and-empties-default

> Owner (2026-11-17), in chat. Asked Q4 (*partitions for the existing rows and the future*), the owner asked back
> *"so when we insert partition child table dont create automatically ?"* (answered: no — probed below), then proposed
> two scenarios of his own: **"scenario 1: 1. create default partition 2. when we call `MaintainPartition`, library
> create child table and data move to correct each child partition"** and **"scenario 2: 1. calculate range and created
> needed child table and move it there 2. when call `MaintainPartition`, its simply provisioning child table that handle
> range in the future ( for ex. 6 month next)"** — *"whats better scenario ?"*. Offered A: scenario 2 (recommended);
> B: scenario 1; C: scenario 2 plus a `DEFAULT` partition that normally stays empty, which `MaintainPartition` empties
> and reports. Answer: **"C"**, **against my recommendation** (A).

**The verdict.**
- **At conversion** (`PartitionExistTable`): the range the existing rows cover is calculated, one child is created per
  period over it (daily, monthly or yearly, in the table's `Location`), plus a `DEFAULT` partition, and the rows are
  seeded straight into their children.
- **Two maintenance calls**, both walking `partitioned_tables` — [context.md](./context.md) *General* §2 (edited by the
  owner just before this answer) lists *"`MaintainPartition`, to maintain partition table"* and
  *"`MaintainPartitionTableProvision`"*:
  - `MaintainPartitionTableProvision` creates the children missing up to the horizon ahead (*"for ex. 6 month next"*);
  - `MaintainPartition` moves any rows found in `DEFAULT` into the children of their periods (creating a child it
    needs), reporting how many rows it moved.

  ⚠ My reading of which call does which half — the draft names the second without a description; the owner may correct it.
- Inserts never fail for want of a partition: a row with no child lands in `DEFAULT` until the next `MaintainPartition`.

```mermaid
flowchart LR
  subgraph conv["PartitionExistTable"]
    R["range of the existing rows"] --> C1["one child per period"] --> D1["a DEFAULT partition"] --> S["seed into the children"]
  end
  subgraph prov["MaintainPartitionTableProvision - cron"]
    A["children up to the horizon"]
  end
  subgraph maint["MaintainPartition - cron"]
    M{"rows in DEFAULT?"} -- yes --> MV["move them to their periods' children, report the count"]
  end
  conv --> prov
  conv --> maint
```

**Probed** (2026-11-17, PostgreSQL 17, 1,000,000 rows over December and January):

| Case | Result |
| --- | --- |
| an insert with no matching child and no `DEFAULT` | *no partition of relation "m" found for row* — PostgreSQL never creates a child itself |
| a trigger creating the child during the insert | *cannot CREATE TABLE .. PARTITION OF "m" because it is being used by active queries in this session* |
| creating a child while `DEFAULT` holds rows of its period | *updated partition constraint for default partition "m_default" would be violated by some row* — so the rows are moved out first, in the same transaction |
| moving 505,358 rows out of `DEFAULT` into a new month | 2.1 s, the table closed to reads and writes meanwhile |
| creating an empty future month with 494,642 rows in `DEFAULT` / with no `DEFAULT` | 60 ms (PostgreSQL scans `DEFAULT`) / 4 ms |

**What is given up** (why A was recommended): a broken cron no longer fails inserts — it shows only in the count
`MaintainPartition` reports, while `DEFAULT` grows; and every move closes the table for as long as it takes (about
2 s per half a million rows, probed).

**What it does NOT settle**
- Rows in `DEFAULT` far outside the usual range (a back-dated import, a typo year): create a child for whatever period
  they fall in, or leave them.
- The horizon: *"for ex. 6 month next"* — one horizon for every table, or per table.
- The shape of the report `MaintainPartition` returns, and whether one call runs the other or the cron calls both.

⛔ Not built.

🔄 *(2026-11-17)* **Rows outside the range settled in chat** — they stay in `DEFAULT`: [default-rows-outside-the-range-stay-and-are-reported](#default-rows-outside-the-range-stay-and-are-reported).

🔄 *(2026-11-17)* **The horizon settled in chat** — per table, `FutureHorizon`: [superseded-each-table-sets-its-own-futurehorizon](#superseded-each-table-sets-its-own-futurehorizon).

🔄 *(2026-11-17)* **The horizon, again** — `FutureHorizon` withdrawn; the cron passes it to the call: [the-cron-gives-one-horizon-to-provision](#the-cron-gives-one-horizon-to-provision).

✅ **Built 2026-11-17** — `pdcgo/san_pgpartition@edefe45`: `convert.go` (children + `<table>_default`), `provision.go` `(*Manager).MaintainPartitionTableProvision`, `maintain.go` `(*Manager).MaintainPartition`; `TestManagerMaintainPartitionTableProvision*`, `TestManagerMaintainPartition*`. 71 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## default-rows-outside-the-range-stay-and-are-reported

> Owner (2026-11-17), in chat, answering Q10 (*a row in `DEFAULT` far outside the usual range — a 2019-03 import, a
> 2062-11 typo, on a monthly table with children 2024-01 … 2027-05 — A: create a child for whatever period a row falls in
> and move it, so `DEFAULT` always ends empty; B: move only rows between the oldest child and the horizon, leave the
> rest in `DEFAULT` and report them every run*): **"B"**, **against my recommendation** (A).

**The verdict.** `MaintainPartition` moves a `DEFAULT` row only when its period lies between the table's oldest child
and the provisioning horizon. A row before the oldest child or beyond the horizon stays in `DEFAULT`, creates no child,
and is reported on every run until someone deals with it.

| Row in `DEFAULT` (monthly, children 2024-01 … 2027-05) | `MaintainPartition` |
| --- | --- |
| 2026-12 (the cron missed it) | moved into `…_202612` |
| 2019-03 (back-dated import) | stays, reported |
| 2062-11 (typo) | stays, reported |

```mermaid
flowchart LR
  R["a row in DEFAULT"] --> W{"period between the oldest child and the horizon?"}
  W -- yes --> M["moved to its child"]
  W -- no --> S["stays in DEFAULT, reported every run"]
```

**What is given up:** `DEFAULT` may never empty, and every later child creation scans it (probed: 60 ms with 494,642
rows in `DEFAULT`, 4 ms with none); no odd child tables are created.

**A consequence, not asked — the build's default, to confirm:** a row left beyond the horizon blocks its period's child
when the horizon later reaches it (*"updated partition constraint for default partition … would be violated"*, probed).
So `MaintainPartitionTableProvision` moves the `DEFAULT` rows of each period it creates into that child, in the same
transaction.

⛔ Not built.

✅ **Built 2026-11-17** — `pdcgo/san_pgpartition@edefe45`: `maintain.go`, `plan.go`; `TestManagerMaintainPartitionMovesRowsBetweenTheOldestChildAndTheHorizon` (3 moved, 7 left, nothing on a second call), `TestManagerMaintainPartitionTableProvisionMovesDefaultRowsIn`. 71 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## the-old-table-is-kept-the-caller-drops-it

> Owner (2026-11-17), in chat, answering Q5 (*what happens to `<table>_old` after the swap — A: keep it, the caller
> drops it later in its own migration once satisfied; B: drop it in the same transaction*): **"A"**, *as recommended*.

**The verdict.** `PartitionExistTable` leaves `<table>_old` in place after the swap, holding every original row. The
package never drops it; the caller does, later, in its own migration. Until then the table's data takes its disk space
twice.

**Required for that later drop** (*the build's default — it follows from the verdict, not a separate question*): the
conversion moves the id sequence to the new table (`ALTER SEQUENCE … OWNED BY <table>.id`, same transaction). Probed
2026-11-17: without it, `DROP TABLE users_old` is refused — *default value for column id of table users depends on
sequence users_id_seq* — and `CASCADE` would strip the new table's id default.

```mermaid
flowchart LR
  C["PartitionExistTable commits"] --> O["table_old kept, sequence now owned by the new table"] --> D["the caller's later migration: DROP TABLE table_old"]
```

**What it does NOT settle**
- Whether `partitioned_tables` notes that `_old` is still there.

⛔ Not built.

✅ **Built 2026-11-17** — `pdcgo/san_pgpartition@edefe45`: `convert.go` (`moveSequences`); `TestManagerPartitionExistTableLetsTheCallerDropTheOldTable`. 71 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## the-range-types-are-daily-month-year-and-fixed

> Owner (2026-11-17), in chat, answering Q11 (*the range types — `yearly` was missing from the `const` list and
> `PartitionRangeConfig` had no size for `fixed`; A: add `RangeTypeYearly` and a `Size int64` for `fixed`, blocks
> `[0, Size)`, children `<table>_0_3`, provisioning keeps 2 blocks above the highest value; B: the caller gives `Size`
> and an `Ahead` per table*): **"i already edited"** — [context.md](./context.md)'s `const` list now reads
> `RangeTypeDaily = "daily"`, `RangeTypeMonthly = "month"`, `RangeTypeYearly = "year"`, `FixedRange = "fixed"`;
> `PartitionRangeConfig` is unchanged (`Location`, `RangeType`, `Key`).

**The verdict.** Four range types, with these exact stored values (they are what `partitioned_tables.range_type` holds —
[the-registry-row-keeps-the-whole-config](#the-registry-row-keeps-the-whole-config)):

| Go constant | Value | Key |
| --- | --- | --- |
| `RangeTypeDaily` | `daily` | a date/time column, days in `Location` |
| `RangeTypeMonthly` | `month` | a date/time column, months in `Location` |
| `RangeTypeYearly` | `year` | a date/time column, years in `Location` |
| `FixedRange` | `fixed` | a number column, *"for example 0 - 3, 4 - 7"* |

**What it does NOT settle**
- How `fixed` learns its block size — `PartitionRangeConfig` has no field for it — and its child names and how far
  ahead it is provisioned.
- *(Not asked — build detail)*: `enum RangeType string` is written as `type RangeType string` in Go.

⛔ Not built.

🔄 *(2026-11-17)* **The block size settled in chat** — [fixed-ranges-take-a-blocksize](#fixed-ranges-take-a-blocksize); the owner also wrote `type RangeType string` into the draft.

✅ **Built 2026-11-17** — `pdcgo/san_pgpartition@edefe45`: `config.go`; `TestRangeTypeValuesAreTheStoredOnes`, `TestManagerPartitionExistTableDaily` / `…Yearly` / `…Fixed`. 71 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## fixed-ranges-take-a-blocksize

> Owner (2026-11-17), in chat, answering Q12 (*how does `fixed` learn its block size — A: add `Size int64`, used only by
> `fixed` and stored in the table's row, blocks `[0, Size)`, `[Size, 2·Size)`, children `<table>_0_3`, provisioning keeps
> 2 blocks above the highest value; B: drop `fixed` for now*): **"check again"** — [context.md](./context.md)'s
> `PartitionRangeConfig` now has **`BlockSize int`** (between `RangeType` and `Key`), and `enum RangeType string` became
> `type RangeType string`. A's core, under the owner's name and type.

**The verdict.** `fixed` stays. Its block size is `PartitionRangeConfig.BlockSize int`, given at conversion and kept in
the table's row ([the-registry-row-keeps-the-whole-config](#the-registry-row-keeps-the-whole-config)). The blocks are
`[0, BlockSize)`, `[BlockSize, 2·BlockSize)`, … — `BlockSize: 4` gives the draft's *"0 - 3, 4 - 7"* (PostgreSQL range
bounds include FROM and exclude TO).

| `BlockSize` | Blocks |
| --- | --- |
| 4 | `[0, 4)` = 0–3, `[4, 8)` = 4–7, … |
| 1,000,000 | 0–999,999, 1,000,000–1,999,999, … |

*(Not asked — the build's defaults from A's text, which the edit neither took nor changed; to confirm:)* children named
`<table>_<first>_<last>` (`order_items_0_3`); `MaintainPartitionTableProvision` keeps 2 blocks ready above the highest
value in the table; `BlockSize` must be above 0 for `fixed` and is ignored by the date types; `Location` is ignored by
`fixed`.

⛔ Not built.

🔄 *(2026-11-17)* **Amended by [superseded-each-table-sets-its-own-futurehorizon](#superseded-each-table-sets-its-own-futurehorizon)**: how many blocks are kept ready is the table’s `FutureHorizon`, not the default 2.

🔄 *(2026-11-17)* **Amended again by [the-cron-gives-one-horizon-to-provision](#the-cron-gives-one-horizon-to-provision)**: `FutureHorizon` was withdrawn; how many blocks a `fixed` table keeps ready is still open there.

🔄 *(2026-11-17)* **Settled in chat** — a `fixed` table keeps as many blocks ready as the cron’s number: [the-horizon-counts-each-tables-own-periods](#the-horizon-counts-each-tables-own-periods).

✅ **Built 2026-11-17** — `pdcgo/san_pgpartition@edefe45`: `period.go`; `TestFixedChildren`, `TestManagerPartitionExistTableFixed` (`_0_3`, `_4_7`; negative blocks `_m4_m1`). 71 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## superseded-each-table-sets-its-own-futurehorizon

> ⛔ **WITHDRAWN** *(2026-11-17, minutes later, before it was built or committed)*: *"oh sorry, it seems C: a parameter of the call, MaintainPartitionTableProvision(ctx, 6 months), so the cron decides and every table gets the same. better"* — the owner also took `FutureHorizon` out of [context.md](./context.md). See [the-cron-gives-one-horizon-to-provision](#the-cron-gives-one-horizon-to-provision).

> Owner (2026-11-17), in chat, answering Q13 (*the horizon for date tables — A: one horizon for every date table, 6 months,
> built into the package; B: per table, an `Ahead` field in `PartitionRangeConfig` stored in the row; C: a parameter of
> `MaintainPartitionTableProvision`*): **"check again"** — [context.md](./context.md)'s `PartitionRangeConfig` now has
> **`FutureHorizon int`** (after `BlockSize`). That is B under the owner's name, **against my recommendation** (A).

**The verdict.** Each table sets how far ahead its children are kept ready: `PartitionRangeConfig.FutureHorizon int`,
given at conversion and kept in the table's row ([the-registry-row-keeps-the-whole-config](#the-registry-row-keeps-the-whole-config)).
`MaintainPartitionTableProvision` reads it per table.

⚠ My reading of the unit — the draft gives only `int`; the owner may correct it: `FutureHorizon` counts the table's own
periods.

| `RangeType` | `FutureHorizon: 6` keeps ready |
| --- | --- |
| `daily` | the next 6 days |
| `month` | the next 6 months — the owner's *"for ex. 6 month next"* |
| `year` | the next 6 years |
| `fixed` | 6 blocks above the highest value |

**What it amends:** the *(Not asked)* default in [fixed-ranges-take-a-blocksize](#fixed-ranges-take-a-blocksize) —
*"keeps 2 blocks ready above the highest value"* — gives way to the table's `FutureHorizon`.

**What is given up** (why A was recommended): one more setting every caller must choose per table, and a table whose
horizon is set too short fills `DEFAULT` sooner when the cron misses.

*(Not asked — the build's default, to confirm: `FutureHorizon` must be at least 1.)*

⛔ Not built.

---

## the-cron-gives-one-horizon-to-provision

> ⛔ **SUPERSEDED for the unit only** *(2026-11-17)* by [the-horizon-counts-each-tables-own-periods](#the-horizon-counts-each-tables-own-periods): the number counts each table’s own periods, not a span of months. The rest of this verdict holds.

> Owner (2026-11-17), in chat, minutes after answering Q13 with `FutureHorizon` (*the horizon for date tables — A: one
> horizon for every date table, 6 months, built into the package; B: per table, a field in `PartitionRangeConfig`
> stored in the row; C: a parameter of the call, `MaintainPartitionTableProvision(ctx, 6 months)`, so the cron decides
> and every table gets the same*): **"oh sorry, it seems C: a parameter of the call, MaintainPartitionTableProvision(ctx,
> 6 months), so the cron decides and every table gets the same. better"** — and took `FutureHorizon` back out of
> [context.md](./context.md). **Against my recommendation** (A). It withdraws
> [superseded-each-table-sets-its-own-futurehorizon](#superseded-each-table-sets-its-own-futurehorizon).

**The verdict.** How far ahead children are kept ready is a parameter of `MaintainPartitionTableProvision`, given by the
caller's cron on each call; every table it walks gets the same horizon. Nothing about the horizon is stored in
`partitioned_tables` or in `PartitionRangeConfig`.

| `RangeType` | `MaintainPartitionTableProvision(ctx, 6 months)` on 2026-11-17 keeps ready |
| --- | --- |
| `daily` | every day up to 2027-05-17 (about 180 children) |
| `month` | every month up to 2027-05 |
| `year` | 2027 (it starts within the 6 months) |

```mermaid
flowchart LR
  C["the caller's cron"] -->|"6 months"| P["MaintainPartitionTableProvision"] --> T["every table in partitioned_tables, the same horizon"]
```

**What is given up:** a table cannot keep a different horizon from the others (a busy daily table and a monthly one get
the same span), unless the caller runs separate managers.

**What it does NOT settle**
- `fixed` (number) tables: a span of time does not measure blocks.
- The parameter's Go type.

⛔ Not built.

✅ **Built 2026-11-17** — `pdcgo/san_pgpartition@edefe45`: `provision.go`; `TestProvisionDates`, `TestManagerMaintainPartitionTableProvisionMonthly`. 71 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## the-horizon-counts-each-tables-own-periods

> Owner (2026-11-17), in chat, answering Q14 (*how far ahead `fixed` tables provision — A: one value covering both,
> `Horizon{Months: 6, Blocks: 2}`; B: months only, fixed tables keep a built-in 2 blocks*) with a rule of his own,
> neither A nor B: **"MaintainPartitionTableProvision(ctx, 6). 6 is int, so when it month its 6 month, when it fixed it
> mean 6 block future"**.

**The verdict.** `MaintainPartitionTableProvision(ctx context.Context, <n> int)` — one `int`, given by the cron, the
same number for every table, counted in EACH TABLE'S OWN period.

| `RangeType` | `MaintainPartitionTableProvision(ctx, 6)` keeps ready |
| --- | --- |
| `month` | the next 6 months — the owner's words |
| `fixed` | 6 blocks above the highest value — the owner's words |
| `daily` | the next 6 days ⚠ |
| `year` | the next 6 years ⚠ |

⚠ My reading of `daily` and `year` — the owner named `month` and `fixed`; the same rule gives days and years. The owner
may correct it.

```mermaid
flowchart LR
  C["cron: MaintainPartitionTableProvision ctx, 6"] --> M["month: 6 months"]
  C --> F["fixed: 6 blocks"]
  C --> D["daily: 6 days"]
  C --> Y["year: 6 years"]
```

**What it amends:** the span-of-time reading in [the-cron-gives-one-horizon-to-provision](#the-cron-gives-one-horizon-to-provision) (*"6 months"* for every table, its table of ~180 daily
children) — the number now counts each table's own periods. Its verdict holds: the cron decides, every table gets the
same number, nothing is stored per table.

**What is given up:** a daily table gets only as many DAYS as a monthly table gets months — with `6`, a cron that stops
on a Friday leaves daily tables writing into `DEFAULT` from the next Thursday.

⛔ Not built.

🔄 *(2026-11-17)* The ⚠ reading (6 days, 6 years) was stated with the defaults list and not corrected: [the-build-defaults-are-confirmed](#the-build-defaults-are-confirmed).

✅ **Built 2026-11-17** — `pdcgo/san_pgpartition@edefe45`: `plan.go`, `provision.go`; `TestProvisionDates`, `TestProvisionBlocks`, `TestManagerMaintainPartitionTableProvisionDailyYearlyFixed`. 71 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## the-build-defaults-are-confirmed

> Owner (2026-11-17), in chat: **"ok"** — to the list of defaults no question had covered, sent as *"Reply "ok" for
> all, or the numbers you want changed"* (numbers kept from the first list; 1 and half of 5 had lapsed with the
> withdrawn `FutureHorizon`). The same message stated my reading that the provision number means 6 days on a `daily`
> table and 6 years on a `year` table ([the-horizon-counts-each-tables-own-periods](#the-horizon-counts-each-tables-own-periods)) — not corrected.

**The verdict.** These are confirmed as the build's behaviour:

| # | Default | Settles |
| --- | --- | --- |
| 2 | The built read-only check is renamed `PartitionAttached(ctx, db, parent, child) (bool, error)` and stays public; the owner's `examples/ensure/main.go` (his file) moves to the new name himself | [partitionexisttable-is-the-conversion](#partitionexisttable-is-the-conversion) |
| 3 | Step 1 also refuses a table PostgreSQL already shows as partitioned (`relkind = 'p'`), even with no row in `partitioned_tables` | [the-already-partitioned-check-reads-partitioned-tables](#the-already-partitioned-check-reads-partitioned-tables) |
| 4 | `MaintainPartitionTableProvision` moves the `DEFAULT` rows of each period it creates into that child, same transaction | [default-rows-outside-the-range-stay-and-are-reported](#default-rows-outside-the-range-stay-and-are-reported) |
| 5 | `fixed` children are named `<table>_<first>_<last>` (`order_items_0_3`); `BlockSize` and the provision number must be at least 1 | [fixed-ranges-take-a-blocksize](#fixed-ranges-take-a-blocksize) |
| 6 | The first call creates `<schemaconf>` and `partitioned_tables` when missing; `NewManager` touches nothing in the database | [the-registry-row-keeps-the-whole-config](#the-registry-row-keeps-the-whole-config) |
| 7 | The cron calls `MaintainPartitionTableProvision` first, then `MaintainPartition`; `MaintainPartition` returns a report per table: rows moved, rows left in `DEFAULT` | [children-up-front-maintain-provisions-ahead-and-empties-default](#children-up-front-maintain-provisions-ahead-and-empties-default) |
| 8 | `<table>_old`'s indexes take an `_old` suffix and the new table takes the original index names (index names are unique per schema), so name-based tools such as GORM `AutoMigrate` still find them | [the-old-table-is-kept-the-caller-drops-it](#the-old-table-is-kept-the-caller-drops-it) |

Date children are named `<table>_20261117` / `<table>_202611` / `<table>_2026` in the table's `Location` (offered with
Q4; scenario C kept it).

⛔ Not built. The package today: `PartitionExistTable` (the check), `PartitionNewTable`, `PartitionDropTable` — built
2026-11-17, uncommitted in the submodule; no manager.

✅ **Built 2026-11-17** — `pdcgo/san_pgpartition@edefe45`: all seven, across `attached.go`, `convert.go`, `provision.go`, `maintain.go`, `index.go`; the conversion and maintenance tests above. 71 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## only-a-sequence-fed-primary-key-is-extended

> Owner (2026-11-17), in chat, answering Q15 — raised in the pre-build review with a fact Q3 did not know (*which
> primary keys get the partition key added automatically — A: only a single-column primary key filled by a sequence,
> such as `id BIGSERIAL`; any other primary key stops the conversion with an error naming it, like other unique keys;
> B: keep it as decided, every primary key is extended*): **"A"**, *as recommended*. It narrows [the-primary-key-gains-the-partition-key-other-unique-keys-stop-it](#the-primary-key-gains-the-partition-key-other-unique-keys-stop-it).

**Why it was re-asked.** Q3's reason for extending the key was *"the sequence keeps `id` unique"* — true only for a key
the database generates. Revamp's `financial_account_event_logs` has `PRIMARY KEY (event_id)`, an id that arrives with
the event: `backend/pkgs/san_event/dedup.go` claims it with `ON CONFLICT (event_id) DO NOTHING`, and `san_event`'s
`ValidateSchema` (`schema.go`, `requireUniqueIndexOn`) refuses to boot unless `event_id` has a single-column unique
index. Extended to `(event_id, created_at)`, the service would refuse to start.

**The verdict.** The conversion extends the primary key to `(<column>, <Key>)` only when that key is ONE column whose
default draws from a sequence (`nextval(…)`, as `BIGSERIAL` gives). Any other primary key that lacks the partition key —
a column the application fills (`event_id`), or a composite key — stops the conversion before anything is created, with
an error naming it, exactly like another unique key.

| Primary key (table partitioned on `created_at`) | Conversion |
| --- | --- |
| `id BIGSERIAL` | becomes `(id, created_at)` |
| `event_id` (no sequence) | error, nothing created |
| `(warehouse_id, product_id)` | error, nothing created |
| any key that already holds `created_at` | kept as it is |

```mermaid
flowchart LR
  P{"primary key holds the partition key?"} -- yes --> K["kept"]
  P -- no --> S{"one column, default from a sequence?"}
  S -- yes --> X["extended: column, Key"]
  S -- no --> E["error naming it, nothing created"]
```

**What it amends:** [the-primary-key-gains-the-partition-key-other-unique-keys-stop-it](#the-primary-key-gains-the-partition-key-other-unique-keys-stop-it) — its first row (*`PRIMARY KEY (id)` becomes `(id, created_at)`*) now holds only for
a sequence-fed `id`.

⛔ Not built.

✅ **Built 2026-11-17** — `pdcgo/san_pgpartition@edefe45`: `refusal.go` (`ErrPrimaryKeyNotExtendable`); `TestManagerPartitionExistTableRefusals` (`event_id`-style and composite cases). 71 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## a-generic-library-first-no-table-converted-yet

> Owner (2026-11-17), in chat, answering Q16 from the pre-build review (*what is the package for first — A: a generic
> library now, no table converted; tests on throwaway tables shaped like revamp's real logs, e.g. `batch_logs`; a real
> table later, when one grows large in production; B: a named log table is the first target and the build converts it in
> revamp; C: `inventory_transactions` is the reason, so Q8 reopens first*): **"A"**, *as recommended*.

**The verdict.** The build delivers the library only, inside `backend/pkgs/san_pgpartition`. No revamp table is
converted and no revamp code calls it yet. Its PostgreSQL tests build throwaway tables shaped like revamp's append-only
logs (a `BIGSERIAL` id, `TIMESTAMPTZ NOT NULL created_at`, ordinary indexes, outgoing foreign keys), plus the refusal
shapes the review found (an incoming foreign key as on `inventory_transactions`, a non-sequence primary key as on
`financial_account_event_logs`, another unique key as on `settlement_logs`).

**The review it came from** (2026-11-17, revamp's local dev database read-only, PostgreSQL 17 probes): of 84 tables
with `created_at`, 24 convert as they are (mostly logs), 21 are refused for foreign keys pointing in
(`inventory_transactions` has 16), 39 for another unique key. Lookups by `id` alone on ~1,200 daily children: 257 ms
planning on a new connection's first query, ~30 ms after; on 40 monthly children ~0.9 ms; with the key 0.1 ms — so the
README advises `month` unless a table is huge and read by date.

*(Stated in the same review as the build's handling, not objected to:)* `ANALYZE` the new table after the seed
(PostgreSQL's docs: autovacuum does not analyze a partitioned parent — not probed); a named `ErrAlreadyPartitioned`;
the stored values stay `daily` / `month` / `year` as written; GORM's `HasTable` still finds a partitioned table (probed:
`information_schema.tables` reports it as `BASE TABLE`).

**What it does NOT settle**
- Deleting old data (retention) — no call drops a partition that holds rows.

⛔ Not built.

🔄 *(2026-11-17)* **Retention settled in chat** — it is in this build: [superseded-retention-drops-whole-old-children-for-opted-in-tables](#superseded-retention-drops-whole-old-children-for-opted-in-tables).

🔄 *(2026-11-17)* **Retention, again** — withdrawn: not in this build, [retention-is-not-in-this-build](#retention-is-not-in-this-build).

✅ **Built 2026-11-17** — `pdcgo/san_pgpartition@edefe45`: the library only, no revamp caller; `ANALYZE` (`TestManagerPartitionExistTableAnalyzesTheNewTable`), `ErrAlreadyPartitioned`, README advice on `month`. 71 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## superseded-retention-drops-whole-old-children-for-opted-in-tables

> ⛔ **WITHDRAWN** *(2026-11-17, minutes later, before it was built or committed)*: *"i change my mind, retention is not now"* — asked while Q18 (how a table opts in) was pending; Q18 is dropped. See [retention-is-not-in-this-build](#retention-is-not-in-this-build).

> Owner (2026-11-17), in chat, answering Q17 from the pre-build review (*deleting old data — A: not now, add a call
> when a table needs it; B: add it now as `MaintainPartitionRetention(ctx, n)`: it drops children entirely older than n
> of the table's periods, for tables that opted in, which needs a `retention` setting per table in `partitioned_tables`,
> plus a dry-run mode*): **"B"**, **against my recommendation** (A).

**The verdict.** The build adds `MaintainPartitionRetention(ctx, n)`, called by the caller's cron. For every table in
`partitioned_tables` that has opted in, it removes each child whose WHOLE range ends more than `n` of that table's
periods before now — a child is dropped as a table, never emptied row by row. A table that has not opted in is never
touched. The call has a dry-run mode that reports what it would drop and drops nothing.

| `MaintainPartitionRetention(ctx, 24)` on 2026-11-17 | Result |
| --- | --- |
| `order_event_logs` (month, opted in) | children up to `_202410` dropped; `_202411` onward kept |
| `financial_account_logs` (month, not opted in) | untouched |
| any table's `DEFAULT` partition, `<table>_old` | never dropped by this call |

```mermaid
flowchart LR
  C["cron: MaintainPartitionRetention ctx, n"] --> T{"table opted in?"}
  T -- no --> K["untouched"]
  T -- yes --> O{"child ends more than n periods ago?"}
  O -- no --> K2["kept"]
  O -- yes --> D["dropped, or listed in dry-run"]
```

**What is given up** (why A was recommended): data deletion enters the package before any table needs it; a wrong `n`
or a wrongly opted-in table deletes history for good.

*(Not asked — the build's defaults: a child is removed with DETACH then DROP, never `CASCADE` — the rules
`PartitionDropTable` already follows; `n` counts the table's own periods, as for provisioning.)*

**What it does NOT settle**
- How a table opts in (and out).
- The dry-run's shape (a flag, or a separate call) and what it reports.
- `fixed` (number) tables: what "older" means for blocks.

⛔ Not built.

---

## retention-is-not-in-this-build

> Owner (2026-11-17), in chat, minutes after answering Q17 with B (*retention in this build*), while Q18 (*how a table
> opts in*) was pending: **"i change my mind, retention is not now"** — Q17's A (*not now; add a call when a table
> actually needs it, decided then*), *as recommended*. It withdraws [superseded-retention-drops-whole-old-children-for-opted-in-tables](#superseded-retention-drops-whole-old-children-for-opted-in-tables).

**The verdict.** This build deletes no data that holds rows: there is no `MaintainPartitionRetention`, no retention
setting in `partitioned_tables`, no dry-run. Dropping old children by age is decided when a table actually needs it —
which tables, how long to keep, what happens to `_old` — as its own question then. `PartitionDropTable` keeps its
morning rule: it removes only EMPTY children the package created.

⛔ Not built (nothing to build).

---

## the-builds-own-choices-are-confirmed

> Owner (2026-11-18), in chat, after the build (`pdcgo/san_pgpartition@edefe45`, 2026-11-17) listed the choices no decision had
> covered and asked *"Reply “ok” to keep all 8, or give the numbers you want changed"*: **"ok"**.

**The verdict.** These stand as the package's behaviour:

| # | Choice |
| --- | --- |
| 1 | Beyond the decided refusals, the conversion also refuses a table with granted privileges, an owner other than the current user, row-level security switched on, an unlogged table, exclusion constraints, or extended statistics (plus triggers, views, rules, publications, identity columns, inheritance) |
| 2 | A NULL key under an extended primary key makes the conversion fail and roll back — no pre-check |
| 3 | A conversion creates one child per period from the oldest to the newest key value, empty periods in between included |
| 4 | `Location` is required for every date type, a `date` key too |
| 5 | `fixed` provisioning starts from the highest key in the children (never `DEFAULT`); no rows → block 0; negative blocks are named `_m4_m1` |
| 6 | Provisioning and `MaintainPartition` run each table in its own transaction; a failing table's error (naming it) is joined with the others' results |
| 7 | `MaintainPartition` on a table with no children moves only the current period's rows |
| 8 | Moving rows goes through a temporary table, so it needs the TEMP privilege |

✅ Built 2026-11-17 in `pdcgo/san_pgpartition@edefe45`.

---

## foreign-keys-pointing-in-are-reshaped

> Owner (2026-11-18), in chat. Asked *"can we detect that table that it primary key used in other table ?"* (answered:
> declared foreign keys exactly, from the catalog; id columns without one only by guessing names) and *"what if we have
> flow when table that will partitioned checking it reference on other table as foreign key or not"*, then Q20 (*when
> another table has a foreign key to the table being converted — A: keep it as built, stop with the list; B: the
> conversion drops those keys and returns the list; C: the conversion reshapes those tables — adds `user_created_at` to
> `orders`, fills it, re-creates the key on `(id, created_at)`*): **"C, but inventory_transactions is just example
> right ?"** — **against my recommendation** (A). (Yes: `inventory_transactions`, with 16 such keys in revamp's dev
> database, was only the example; the library is generic —
> [a-generic-library-first-no-table-converted-yet](#a-generic-library-first-no-table-converted-yet).)

**The verdict.** A foreign key held by another table and pointing at the table being converted no longer stops the
conversion. For each one, inside the conversion's transaction, the conversion reshapes the REFERENCING table: it adds a
column holding the referenced row's partition-key value, fills it from the table being converted, drops the old key
and creates a new one on `(<fk column>, <new column>)` → `(id, <Key>)`. Nothing is lost; the database keeps checking
the link.

| Before (`users` converted on `created_at`) | After |
| --- | --- |
| `orders.user_id` → `users(id)` | `orders.user_id` + a new `orders` column filled with each user's `created_at`; key `(user_id, <new column>)` → `users(id, created_at)` |

```mermaid
flowchart LR
  F{"another table has a foreign key to it?"} -- no --> G["go on"]
  F -- yes --> A["add a column for the key to that table"] --> L["fill it from the table"] --> R["replace its foreign key: fk column + new column to id + Key"] --> G
```

**It reverses** [superseded-a-foreign-key-pointing-in-stops-the-conversion](#superseded-a-foreign-key-pointing-in-stops-the-conversion)
(2026-11-17, Q8 A). **What is given up** (why A was recommended): the conversion writes into tables it was not asked
to convert — every row of each referencing table is updated, and those tables stay locked until the conversion
commits, inside the one long transaction.

**Probed** (2026-11-18, PostgreSQL 17) — what this means for rows the app writes AFTER the conversion:

| The app inserts an order without the new column | Result |
| --- | --- |
| key left at PostgreSQL's default (`MATCH SIMPLE`), user 999 does not exist | **accepted** — with one key column NULL the key is not checked at all |
| key declared `MATCH FULL` | refused: *MATCH FULL does not allow mixing of null and nonnull key values* |
| a trigger fills the column from `users` (user 1 exists) | filled with user 1's `created_at`, checked |

**What it does NOT settle**
- How rows written after the conversion get the new column (the app, a trigger, or `MATCH FULL`) — asked next.
- The new column's name; NOT NULL when the foreign-key column is NOT NULL; the old key's `ON DELETE` / `ON UPDATE`
  actions; a table's foreign key to ITSELF (today refused — the build's choice #1/#3); a key pointing at a unique key
  other than the primary key.

⛔ Not built. The package (`pdcgo/san_pgpartition@edefe45`) still refuses: `refusal.go` `refuseIncomingForeignKeys`
→ `ErrReferencedByForeignKey`; its README, doc comments and the refusal tests change with the build.

✅ **Built 2026-11-18** — `pdcgo/san_pgpartition@a60c054`: `incoming.go` (`planIncoming`, `reshape`, `repoint`), referencing tables locked in OID order before the renames; `TestManagerPartitionExistTable*` in `incoming_test.go` (basic reshape, several tables / schemas, re-point, rollback, partitioned referencing table, self-reference still refused) and `incoming_lock_test.go` (no deadlock with an app transaction). 88 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## a-trigger-fills-the-new-column-on-later-writes

> Owner (2026-11-18), in chat, answering Q21 (*how rows written after the conversion get the new column — A: the
> conversion adds a trigger to each referencing table that fills it on insert / update of the foreign-key column and
> refuses an id that does not exist; app unchanged, about 0.3 ms extra per write with monthly children, and the
> referencing table can no longer be converted itself; B: `MATCH FULL`, every app write must set the column; C:
> PostgreSQL's default, no trigger, rows without the column are not checked*), after asking *"when i choose A, how the
> trigger ?"* (answered with the trigger and the probe below): **"okay i choose A"**, *as recommended*.

**The verdict.** For every foreign key it reshapes
([foreign-keys-pointing-in-are-reshaped](#foreign-keys-pointing-in-are-reshaped)), the conversion also creates, in the
same transaction, a `BEFORE INSERT OR UPDATE OF <fk column>` row trigger on the referencing table (its function marked
`created by san_pgpartition`). It sets the new column from the converted table by the id — whatever the app sent —
leaves both NULL when the foreign-key column is NULL, and raises PostgreSQL's own foreign-key error
(`foreign_key_violation`, the old constraint's name) when the id does not exist. App code does not change.

```mermaid
flowchart LR
  W["app writes orders.user_id"] --> T{"user_id NULL?"}
  T -- yes --> N["new column NULL, no check"]
  T -- no --> L{"users has that id?"}
  L -- yes --> F["new column = that user's created_at, key checked"]
  L -- no --> E["foreign_key_violation, as before"]
```

**Probed** (2026-11-18, PostgreSQL 17; `users` in 40 monthly children with 200,000 rows, `orders` reshaped):

| App writes the old way (only `user_id`) | Result |
| --- | --- |
| an existing user | new column filled with that user's `created_at` |
| a user that does not exist | refused: *violates foreign key constraint "orders_user_id_fkey" — Key (user_id)=(999999) is not present* |
| NULL user | allowed, as before |
| a wrong value for the new column | overwritten with the real one |
| moving an order to another user | refilled |
| deleting a user an order points at | refused, as before |
| 20,000 inserts | 6.7 s with the trigger, 1.2 s without (≈ 0.3 ms per row extra) |

**What is given up:** every write of a referencing table's foreign-key column looks the row up by `id` alone across
the converted table's children (≈ 0.3 ms per row on 40 monthly children; by-id lookups on ~1,200 daily children
measured ≈ 11 ms); a referencing table then carries a trigger, so the conversion refuses it later (the build's choice
#1, [the-builds-own-choices-are-confirmed](#the-builds-own-choices-are-confirmed)).

**What it does NOT settle**
- A change of the converted row's key (`users.created_at`) while orders point at it — today refused (probed) — asked next.
- The new column's name; NOT NULL; the old key's `ON DELETE` action; a table's key to itself; a key to a unique key
  other than the primary key.

⛔ Not built.

🔄 *(2026-11-18)* **A key change settled in chat** — it cascades: [a-referenced-rows-key-change-cascades](#a-referenced-rows-key-change-cascades).

✅ **Built 2026-11-18** — `pdcgo/san_pgpartition@a60c054`: `incoming.go` `fillTrigger` (`<constraint>_fill`, `SECURITY DEFINER SET search_path = pg_catalog, pg_temp`, PostgreSQL’s own 23503 fields); the app-writes-the-old-way test (8 subtests) and the app-role-without-read test. 88 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## a-referenced-rows-key-change-cascades

> Owner (2026-11-18), in chat, answering Q22 (*when the partition key of a row others point at changes — A: the new
> foreign key gets `ON UPDATE CASCADE`, referencing rows follow; the old key's `ON DELETE` action is kept; side effect: a
> changed `id` would cascade too; B: keep the old key's `ON UPDATE` action exactly — by default the change is
> refused*): **"A"**, *as recommended*.

**The verdict.** Every foreign key the conversion re-creates on `(<fk column>, <new column>)` is declared
`ON UPDATE CASCADE`, whatever the old key's `ON UPDATE` was; its `ON DELETE` action (`NO ACTION`, `RESTRICT`,
`CASCADE`, `SET NULL`, `SET DEFAULT`) is copied from the old key.

| Probed (2026-11-18, PostgreSQL 17) | Result |
| --- | --- |
| user 1's `created_at` moved from November to October (another child) | the user moved to `users_202610`; the order's new column followed |
| user 2 deleted, the old key had `ON DELETE SET NULL` | the order's `user_id` and new column both NULL |
| the same change without `ON UPDATE CASCADE` | refused: *still referenced from table "orders"* |

**What is given up:** an `id` change of a referenced row now cascades instead of being refused (ids never change in
revamp — they come from a sequence).

⛔ Not built.

✅ **Built 2026-11-18** — `pdcgo/san_pgpartition@a60c054`: `incoming.go` (`ON UPDATE CASCADE` + the old `ON DELETE` with column lists + `DEFERRABLE`); the nine ON DELETE / DEFERRABLE / ON UPDATE cases, a cross-child key change cascading. 88 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## the-new-column-is-named-after-the-foreign-key

> Owner (2026-11-18), in chat, answering Q23 (*what the new column is called — A: the foreign-key column without
> `_id`, plus the partition key: `user_id` → `user_created_at`, `take_transaction_id` → `take_transaction_created_at`,
> a column not ending in `_id` gets `_<key>` added; a name already taken or over 63 bytes stops the conversion with an
> error naming it; B: a library prefix, `pgp_user_id_created_at`*): **"A"**, *as recommended*.

**The verdict.** The column the conversion adds to a referencing table is named `<fk column minus a trailing _id>_<Key>`,
or `<fk column>_<Key>` when it does not end in `_id`. A clash with an existing column, or a name over 63 bytes, refuses
the conversion before anything is created, naming the table and column.

| Foreign-key column (converted table keyed on `created_at`) | New column |
| --- | --- |
| `orders.user_id` | `orders.user_created_at` |
| `stock_moves.take_transaction_id` | `stock_moves.take_transaction_created_at` |
| `documents.owner` | `documents.owner_created_at` |

*(Stated with the question, not objected — revamp's dev database: 72 of 73 single-column foreign keys end in `_id`, 63
are NOT NULL, 1 points at a unique key other than the primary key, 2 point at their own table:)*
- the new column is NOT NULL exactly when the foreign-key column is;
- a foreign key to a unique key that already holds the partition key gets no new column — it is only re-pointed at the
  new table;
- a table's foreign key to itself stays refused (`categories.parent_id`, `regions.parent_code` — trees), as confirmed in
  [the-builds-own-choices-are-confirmed](#the-builds-own-choices-are-confirmed).

⛔ Not built.

✅ **Built 2026-11-18** — `pdcgo/san_pgpartition@a60c054`: `incoming.go` `referenceColumnName`, `ErrReferenceColumnTaken`, `ErrInvalidTableName`; seven name refusals leave every table unchanged. 88 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## a-move-out-of-default-lifts-the-keys-pointing-in

> Owner (2026-11-18), in chat, answering Q24 — raised by a bug found while checking the reshape against `DEFAULT` (*how
> a move out of `DEFAULT` treats foreign keys pointing at the table — A: in the move's transaction drop each such key,
> move the rows, add the keys back with the same names and actions; B: do not move — leave those rows in `DEFAULT`,
> report them, and provisioning errors for that period*): **"A"**, *as recommended*.

**The bug it fixes** (in the pushed package `pdcgo/san_pgpartition@edefe45`, `managed.go:375`): a move out of `DEFAULT`
is `DELETE … RETURNING` + re-`INSERT`, and a foreign key pointing at the table sees the DELETE. Probed 2026-11-18 on
PostgreSQL 17 — a user in `DEFAULT` with an order, then the move:

| The order's foreign key | After the move |
| --- | --- |
| `ON DELETE CASCADE` | the order is DELETED (2 orders → 1) |
| `ON DELETE SET NULL` | the order loses its user |
| `NO ACTION` (default) | the move fails: *still referenced from table "orders"* |
| the move drops the key first and adds it back | both orders kept, with their users |

Latent while the conversion refused such keys; live once any key points in — every key
[foreign-keys-pointing-in-are-reshaped](#foreign-keys-pointing-in-are-reshaped) creates.

**The verdict.** Whenever `MaintainPartitionTableProvision` or `MaintainPartition` moves rows out of `DEFAULT`, it first
drops every foreign key held by another table that points at the table, moves the rows, then adds each key back under
the same name with the same columns and `ON UPDATE` / `ON DELETE` actions — all in the move's transaction. Adding a key
back re-checks every row of its table, which stays locked until the move commits; a call that moves nothing touches no
key.

```mermaid
flowchart LR
  M{"rows of this period in DEFAULT?"} -- no --> C["create the child only"]
  M -- yes --> D["drop the keys pointing in"] --> V["move the rows"] --> A["add the keys back, same names and actions"]
```

**What is given up:** a move re-validates each referencing table in full and holds it locked meanwhile (only when
`DEFAULT` holds rows — a missed cron).

⛔ Not built.

✅ **Built 2026-11-18** — `pdcgo/san_pgpartition@a60c054`: `lift.go` (`liftKeys` / `restoreKeys`), wired into `managed.go`; `lift_test.go` — provisioning and `MaintainPartition` × CASCADE / SET NULL / NO ACTION keep every order, no key touched when nothing moves; mutation without the lift loses an order. 88 tests pass on PostgreSQL 17 with `-race` (verified by the parent).

---

## the-fill-function-runs-with-its-owners-rights

> Owner (2026-11-18), in chat, confirming Phase 3's build choice 1 as Q25 (*whose rights the fill function uses — A:
> the owner's rights (`SECURITY DEFINER`, as built), writes keep working for any role that could write before, the
> only new exposure is the copied `created_at`; B: the writer's rights — a role that can write `orders` but not read
> `users` breaks after a conversion; nothing changes with a single database user*): **"A"**, *as recommended*.

**The verdict.** Each `<constraint>_fill` function is `SECURITY DEFINER` with `SET search_path = pg_catalog, pg_temp`
(built in `pdcgo/san_pgpartition@a60c054`, `incoming.go` `fillTrigger`). Like PostgreSQL's own foreign-key check, its
lookup runs as the function's owner, so writing the referencing table needs no new privilege.

| | Result |
| --- | --- |
| an app role with INSERT on `orders` but no SELECT on `users` | writes keep working (tested; with the writer's rights it failed *permission denied for table users*) |
| calling the function directly | impossible — PostgreSQL runs trigger functions only as triggers; the body reads one key by id; `search_path` pinned |
| revamp's dev database | no difference: 124 tables, one owner, no grants |

**What is given up:** whoever can read the referencing table sees the referenced row's partition key (`created_at`),
copied into the new column.

✅ Built 2026-11-18 — already the behaviour of `a60c054`; nothing to change.

---

## the-fill-names-follow-the-key

> Owner (2026-11-18), in chat, confirming Phase 3's build choice 2 as Q26 (*keep the names — A: `<key>_fill` for the fill
> trigger and its function, a clash stops the conversion with `ErrReferenceColumnTaken`, an over-long name with
> `ErrInvalidTableName`; B: prefix with the table, `<table>_<key>_fill`*): **"A"**, *as recommended*.

**The verdict.** The fill trigger (on the referencing table) and its function (in that table's schema) are both named
`<foreign-key constraint>_fill` — `orders_user_id_fkey` → `orders_user_id_fkey_fill`. Before anything changes,
`ErrReferenceColumnTaken` refuses the conversion when the new column, the trigger or the function name already exists,
or when two keys would need the same new column or the same function name (function names are schema-wide); a name over
63 bytes refuses it with `ErrInvalidTableName`.

✅ Built 2026-11-18 — already the behaviour of `pdcgo/san_pgpartition@a60c054` (`incoming.go`, `errors.go`); the seven
name refusals are tested.

---

## orphans-under-a-not-valid-key-stop-the-conversion

> Owner (2026-11-18), in chat, confirming Phase 3's build choice 3 as Q27 (*orphans under an old `NOT VALID` key — A:
> stop, naming the key and one missing id, nothing changes, the caller cleans up; B: carry them over unchecked — their
> new column NULL, the column not NOT NULL on that table, the count reported*): **"A"**, *as recommended*.

**The verdict.** When a referencing table's old key is `NOT VALID` and some of its rows point at a row that does not
exist, the conversion refuses before anything changes, naming the key and one missing id. Every key it re-creates is
validated, so after a conversion each link is checked for every row.

*(Context: revamp's dev database has 74 foreign keys, none `NOT VALID`.)*

✅ Built 2026-11-18 — already the behaviour of `pdcgo/san_pgpartition@a60c054` (`incoming.go` `refuseMissing`); tested
(rollback with a missing id under a `NOT VALID` key leaves every table as it was).

---

## maintenance-locks-referencing-tables-only-as-hard-as-needed

> Owner (2026-11-18), in chat, on Phase 3's build choice 4 as Q28 (*how strongly maintenance locks the referencing
> tables — A: only as strongly as each job needs, referencing tables still first and in OID order: creating children
> takes PostgreSQL's own `SHARE ROW EXCLUSIVE` so the app keeps reading `orders`; a move that lifts keys and the
> conversion keep `ACCESS EXCLUSIVE`; B: keep it as built, `ACCESS EXCLUSIVE` on any child creation*): **"A"**,
> *as recommended*.

**Probed** (2026-11-18, PostgreSQL 17): creating a `users` child takes `ShareRowExclusiveLock` (+ `AccessShareLock`) on
`orders`, which holds a key to `users`; an app `SELECT count(*) FROM orders` answered in 0.08 s while that creation's
transaction was still open. The build (`pdcgo/san_pgpartition@a60c054`, `lift.go` `lockReferencing`, called from
`managed.go`) takes `ACCESS EXCLUSIVE` there, which also blocks reads.

**The verdict.** The lock ORDER stays (referencing tables first, one at a time by OID, then the converted table — the
deadlock guard). The lock STRENGTH follows the job:

| Job | Lock on each referencing table |
| --- | --- |
| provisioning / `MaintainPartition` creating children, nothing moved | `SHARE ROW EXCLUSIVE` — app reads go on, writes wait |
| a move out of `DEFAULT` (keys dropped and added back) | `ACCESS EXCLUSIVE` |
| the conversion (columns, keys, triggers added) | `ACCESS EXCLUSIVE` |

⛔ Not built. `a60c054` takes `ACCESS EXCLUSIVE` for every child creation; the change is in `lift.go` / `managed.go`,
with a test that reads `orders` while provisioning creates a child.

✅ **Built 2026-11-18** — `pdcgo/san_pgpartition@bc5b18e`: `managed.go` / `lift.go` decide once per table, before the first child, whether anything moves; nothing → `SHARE ROW EXCLUSIVE` on each referencing table; a move → a savepoint rolled back and `ACCESS EXCLUSIVE` re-taken in the same order (an in-place upgrade deadlocked, tested). `TestMaintenanceLocksLetTheAppReadAReferencingTableWhileOnlyCreating` (app read ≈ 10 ms), `…MakeTheAppWaitWhileMoving`, `…DecideBeforeTheFirstChild`. 93 tests pass with `-race` (verified by the parent). *(The build’s default: a call where only a LATER child moves holds `ACCESS EXCLUSIVE` for all of that table’s children.)*

---

## a-move-lifts-the-tables-keys-to-itself-too

> Owner (2026-11-18), in chat, on Phase 3's build choice 5 as Q29 (*during a move out of `DEFAULT`, are a table's keys
> to itself lifted too — A: yes, the same rule for every key pointing at the table: drop, move, add back; B: keep it as
> built, self-keys not lifted, the README warns*): **"A"**, *as recommended*.

**The verdict.** [a-move-out-of-default-lifts-the-keys-pointing-in](#a-move-out-of-default-lifts-the-keys-pointing-in)
covers EVERY foreign key that points at the table, its own included: a key the converted table holds on itself (added
by hand after the conversion — the conversion still refuses a table that has one) is dropped before a move and added
back after it, same name and definition, in the move's transaction. Adding it back re-checks the table against
itself, only when `DEFAULT` actually holds rows to move.

**Why:** a self-key with `ON DELETE CASCADE` would otherwise delete the rows pointing at a moved row — the same loss the
lift was built to stop.

⛔ Not built. `pdcgo/san_pgpartition@a60c054` lifts only other tables' keys (`lift.go` `readKeysPointingIn` filters
`conrelid <> table`); the README lists self-keys as out of scope.

✅ **Built 2026-11-18** — `pdcgo/san_pgpartition@bc5b18e`: `lift.go` `readKeysPointingIn` keeps the self-key; the table is locked last, as the parent. `TestMovesOutOfDefaultLiftTheTablesKeyToItself` (provisioning and `MaintainPartition`: parent and child rows in two periods both survive, the key comes back and still cascades), `TestMaintenanceLocksTakeATableWithASelfKeyLast`.
