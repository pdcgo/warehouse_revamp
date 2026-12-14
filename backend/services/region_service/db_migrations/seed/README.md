# `regions.csv` — Indonesian administrative regions seed (#113)

`regions.csv` is **generated, not hand-edited**. It is the reference data behind `region_service`:
every provinsi → kabupaten/kota → kecamatan → desa/kelurahan in Indonesia, with a kode pos on each
desa. The goose migration [`00003_seed_regions.sql`](../00003_seed_regions.sql) is **generated from it**
and holds every row, so every migrated database has the regions
([the-regions-are-seeded-by-a-migration](../../../../../docs/technical/development/workflow_decision.md#the-regions-are-seeded-by-a-migration)).

## Regenerate

From the repository root:

```sh
go run ./tools/san region build-seed
```

That is the whole step — it downloads the two pinned dumps, converts them, checks the result,
rewrites this file, and writes the migration from it — `00003_seed_regions.sql` the first time, a new
edition's diff migration after it (below). Same SHAs in, the same CSV and the same migration out, byte for
byte. Neither file is ever edited by hand: `TestRegionSeedMigrationIsTheCSVInTheTree`
(tools/san) fails when the CSV and the migrations disagree.

> **A new edition is a diff migration**
> ([a-new-region-edition-is-a-diff-migration](../../../../../docs/technical/development/workflow_decision.md#a-new-region-edition-is-a-diff-migration)).
> A migration never changes once applied, so `00003` is never rewritten. When the CSV is another edition than
> the generated migrations hold (`00003`, then every `*_seed_regions_diff.sql` after it), `build-seed` writes
> the **next-numbered** `<n>_seed_regions_diff.sql` holding only the difference — added and changed rows
> upserted, removed codes deleted; its down restores the edition before. The same CSV again writes nothing.
> `--from-csv <file>` takes an edition from a CSV of this shape instead of the download.

## Into a database

```sh
go run ./tools/san migrate up-all     # the table (00001) AND its 91.599 rows (00003)
```

`00003` is a batched `INSERT … ON CONFLICT (code) DO UPDATE` that skips a row already holding its
values, so a database whose rows were loaded by `region load-seed` before the migration existed
changes nothing. Its down deletes exactly those codes; `00001`'s down still drops the table.

`go run ./tools/san region load-seed` stays — an **idempotent upsert** on `code`, in one transaction,
that writes nothing over a migrated database — for a re-load by hand and for the **test databases**:
they migrate like every database, then swap the country for their own few rows with
`load-seed --file <fixture> --replace` (the e2e and speed-audit templates), or truncate it
(`san_testdb`, where each test inserts what it asserts on). *(A region REMOVED upstream is not
deleted by an upsert; a new edition's diff migration deletes it — `build-seed` writes one.)*

> **Why the rows ARE in a migration now.** They were kept out because Postgres in Docker cannot read
> a host file, so a server-side `COPY … FROM '<path>'` would not work. A migration that carries the
> rows as SQL needs no file on the server — and a database migrated with no separate step to forget
> (the stable database had **0** regions) is what the owner chose.

## Source

The Kemendagri-official, actively maintained pair by cahya dsn (MIT licensed):

| | Repo | Pinned commit |
| --- | --- | --- |
| regions | [`cahyadsn/wilayah`](https://github.com/cahyadsn/wilayah) | `d68e8d5516f969d1905d0b2940f20034becb0db7` |
| kode pos | [`cahyadsn/wilayah_kodepos`](https://github.com/cahyadsn/wilayah_kodepos) | `e007157ccd3b3fdade7277245a35cd9d89fbf15a` |

Both dumps declare **Kepmendagri No 300.2.2-2138 Tahun 2025**. Same maintainer and the same 10-digit
kode wilayah key, so a kode pos **joins onto its desa row** rather than being name-matched.

> **Pinned by commit SHA, never a branch.** `master` moves whenever the government revises the
> wilayah (roughly yearly). An unpinned fetch would silently change the country under us. Bumping the
> edition is a deliberate act: change the SHA constants in
> [`tools/san/region.go`](../../../../../tools/san/region.go) (or pass `--wilayah-sha` /
> `--kodepos-sha`), re-run, and review the diff.

> The #112 plan cites Kepmendagri "300.2.2-2430/2025"; what upstream actually ships is **2138/2025**,
> and its volume matches the plan's expected counts exactly (below). Flagged rather than silently
> reconciled.

## Shape

```
code,parent_code,level,name,kode_pos
11,,1,Aceh,
11.01,11,2,Kabupaten Aceh Selatan,
11.01.01,11.01,3,Bakongan,
11.01.01.2001,11.01.01,4,Keude Bakongan,23773
```

- `code` — the dotted kode wilayah; the primary key.
- `parent_code` — **empty for a provinsi**; otherwise the code with its last segment removed. The
  hierarchy is derived from the code itself, which is what makes the single self-referential
  `regions` table (plan §4.2 option A) a near-verbatim load of the source.
- `level` — `1` provinsi · `2` kabupaten/kota · `3` kecamatan · `4` desa/kelurahan.
- `kode_pos` — **level 4 only**, empty elsewhere.

Rows are sorted by `code`, so the file is deterministic **and** every parent appears before its
children.

## What the generator guarantees

- **No silent row loss.** 475 names contain an apostrophe, escaped SQL-style as a doubled quote
  (`'Pasi Kuala Ba''u'`). A name pattern that forbids quotes parses the file happily and drops all
  475 villages. The parser therefore counts the dump's tuple lines and **fails** unless it produced
  exactly that many rows — so a future upstream quoting change breaks loudly instead of seeding a
  country with holes in it.
- **The tree hangs together.** Every non-provinsi row's `parent_code` must exist and sit exactly one
  level up; no duplicate codes. An orphan is a picker that dead-ends.

## Current contents (edition 300.2.2-2138/2025)

| Level | Rows |
| --- | --- |
| provinsi | 38 |
| kabupaten/kota | 514 |
| kecamatan | 7 285 |
| desa/kelurahan | 83 762 |
| **total** | **91 599** |

Kode pos covers **83 762 of 83 762 desa** — complete for this edition. (The plan expected a few to
lack one; none do. The generator prints the shortfall, so a future edition's gaps will show up.)

Officially one kode pos per desa/kelurahan, so it is a **column on the desa row**, not a table. In
big cities a kelurahan can span several postcodes — the source maps one best-effort code per desa,
which is fine for shipping. A precise multi-postcode model needs PT Pos data and is out of scope
(plan §3).
