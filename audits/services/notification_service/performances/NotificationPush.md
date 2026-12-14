# NotificationPush — performance audit

**Verdict:** 🟡 **heavy by the query count alone** (> 5 statements a call) — **not** by time, plan or growth. notification_service's
13 push routes (`/event/notification-<topic>/push`, `notification_service/push_handler.go`, backlog #331 P1b) are not RPCs:
Pub/Sub pushes one domain event, the handler asks the lookups what the event does not carry, then calls `Notify` once.
A two-warehouse event (a transfer's created / cancelled) issues **9** statements in **2.7 ms**; a cancelled restock **6** in
**1.8 ms**; every other topic **5** in **1.4 ms**. The count is FIXED by the event's shape — at most one record lookup, one
names read and three statements per receiving team (≤ 2) — and never grows with data: no N+1, every read an index scan
on a primary key. Nothing was changed; the options below are for discussion.

**Measured:** 2026-12-09 · through the REAL seams (`cmd/app_development/notification_lookups.go`: team_service's
`TeamByIds`, inventory's rows) · seed 20 000 restocks, 20 000 warehouse transfers, 2 000 teams beside the test's own, all
`ANALYZE`d · 20 warm runs per topic, each a NEW event so every run writes · `TestPerf_NotificationPush`
(`backend/cmd/app_development/notification_push_perf_test.go`, `-tags perfaudit`). `Notify`'s own statements at 10 000
items a team are part A's probe (`notification_v1/notification_perf_test.go`).

| event | statements | median wall | median db |
| --- | --- | --- | --- |
| `restock-created` (no lookup, one team) | 5 | 1.41 ms | 1.39 ms |
| `restock-cancelled` (the restock's warehouse, one team) | 6 | 1.77 ms | 1.67 ms |
| `warehouse-transfer-cancelled` (the transfer's A and B, two teams) | 9 | 2.74 ms | 2.72 ms |

## Queries — `warehouse-transfer-cancelled`, the heaviest

| # | What | Rows | Time | Verdict |
| --- | --- | --- | --- | --- |
| 1 | `SELECT id, from_warehouse_id, to_warehouse_id FROM warehouse_transfers WHERE id = ? LIMIT 1` (the lookup) | 1 | 0.02 ms — Index Scan on `warehouse_transfers_pkey` | ok |
| 2 | `SELECT * FROM teams WHERE id IN (actor, A, B) AND deleted = false` (TeamByIds, the names) | 3 | 0.04 ms — Index Scan on `teams_pkey` | ok |
| 3 | `SAVEPOINT` (BEGIN in production) | | | ok |
| 4, 7 | `SELECT last_seq FROM notification_heads WHERE team_id = ? FOR UPDATE` — once per team | 1 | < 0.6 ms | ok — the lock the mark-all rule stands on |
| 5, 8 | `INSERT INTO notifications … ON CONFLICT (event_id, team_id) DO NOTHING RETURNING …` | 1 | < 0.8 ms | ok |
| 6, 9 | `UPDATE notification_heads SET last_seq = ? WHERE team_id = ?` | 1 | < 0.6 ms | ok |

(`COMMIT` in production; a team's first notification adds an `INSERT … ON CONFLICT DO NOTHING` and a second lock read of
its head.)

## Findings and fixes (for discussion — none applied)

1. **The count is the three-statements-per-team shape of `Notify`, run twice for a transfer.** Options:
   - **A — accept it (recommended).** Bounded (≤ 9 + BEGIN/COMMIT), 2.7 ms, one event per human act; the bar's purpose —
     catching a count that grows with data — is not met.
   - **B — set-based `Notify` for several teams:** one `SELECT … WHERE team_id IN (…) ORDER BY team_id FOR UPDATE` (the
     same ascending lock order), one multi-row `INSERT … RETURNING`, one `UPDATE … FROM (VALUES …)` — 9 → 5 for a
     transfer. A write-path change to part A's `Notify` (its numbering and its `TestRace_TwoTransfersNeverDeadlock` /
     interleave proofs would have to be re-run) — not built.
2. **The two lookups add one statement each, at 0.02–0.04 ms.** Nothing to fix: both are primary-key probes, and the
   names read is one call for the actor and every other warehouse together.
