# notification_service — lock order

The service-wide matrix the `audit-sql` skill writes unconditionally. Not a finding — the reference the next write (the
push handlers of backlog #331 P1b, the device tokens of #334) is checked against.

**Verdict: safe.** The one explicit lock is the team's head row (`notification_heads`, `SELECT … FOR UPDATE`), taken by
`Notify` for each receiving team in ASCENDING team id and held to its commit — which is what hands one team's numbers out
in commit order. The mark-all takes no lock (it stores the committed head); the tap and the sweep lock only the rows
they write.

| Handler | What it writes | Lock order |
| --- | --- | --- |
| `Notify` (Go, in-process) | one transaction: per receiving team (ascending id) → `notification_heads` row `FOR UPDATE` (made first by `INSERT … ON CONFLICT DO NOTHING` for a team never notified) → `notifications` insert `ON CONFLICT (event_id, team_id) DO NOTHING` → the head's `last_seq` moved. The Sender runs AFTER the commit, holding nothing | heads in ascending team id, each followed by its team's notification keys; two calls naming the same two teams in opposite orders take them in one order — no cycle |
| the 13 push handlers (`/event/notification-<topic>/push`, #331 P1b) | nothing of their own: plain reads first, OUTSIDE any transaction (the names through `TeamByIds`, a cancelled restock's or transfer's warehouses from inventory's rows), then ONE `Notify` call for the event | `Notify`'s order; no lock is held while the lookups run, and a redelivery beside the first delivery waits on the head row and writes nothing |
| `NotificationMarkRead` | one statement: `notification_reads` insert `SELECT … FROM notifications WHERE team_id AND id IN …` `ON CONFLICT DO NOTHING` | the foreign key's `FOR KEY SHARE` on each named notification, then the read row's key |
| `NotificationMarkAllRead` | one statement: `notification_read_marks` upsert `SELECT last_seq FROM notification_heads` (no lock — the committed value), `GREATEST(old, new)` | the person's mark row only; never waits on a write |
| `SweepNotifications` (Go, the daily ticker) | one transaction per batch: `pg_try_advisory_xact_lock(notification-sweep)` → `DELETE FROM notifications WHERE id IN (… FOR UPDATE SKIP LOCKED)` → its `notification_reads` by CASCADE | the advisory lock, then notification rows (skipping any a tap holds), then their read rows |

No handler takes a notification row and THEN a head: the sweep never touches `notification_heads`, and `Notify` locks
heads before it inserts — no cycle between the write and the sweep. The tap's `FOR KEY SHARE` and the sweep's
`FOR UPDATE SKIP LOCKED` never wait on each other (the sweep skips; a tap whose item the sweep deleted first retries once
and skips it).

Evidence: [`notification_race_test.go`](../../../../backend/services/notification_service/notification_v1/notification_race_test.go)
and [`notification_interleave_test.go`](../../../../backend/services/notification_service/notification_v1/notification_interleave_test.go)
(`raceaudit`).

| proved | how |
| --- | --- |
| the same event delivered twice at once writes one row and pushes once | `TestRace_TheSameEventTwiceWritesOnce`: 8 simultaneous Notify of one (event, team) → 1 row, head 1, Sender called once, 0 errors |
| a mark-all beside writes never covers an uncommitted item | `TestRace_MarkAllBesideNotify`: 40 rounds × (two Notifies + one mark-all) released at once → every call succeeds, the team's numbers stay 1..N with the head at N, the member's unread = exactly the items numbered past their mark |
| the head row serialises the writes, and the mark waits for none | `TestInterleave_MarkAllNeverReachesAnOpenWrite`: A numbers its item (head held) → B BLOCKS on the head → the mark answers at once with the committed head (1) → A commits → B takes number 3 → the mark stays 1, both new items unread |
| two transfers naming the same two warehouses never deadlock | `TestRace_TwoTransfersNeverDeadlock`: 30 rounds × 2 Notifies with the teams given in opposite orders → 0 deadlocks, both warehouses numbered 1..60 |
| a redelivery pushed beside the first delivery writes once, through the route | `TestRace_ARedeliveryBesideTheFirstDeliveryWritesOnce` ([`push_handler_race_test.go`](../../../../backend/services/notification_service/push_handler_race_test.go)): 25 rounds × the same *Warehouse Transfer Created* pushed twice at once → both ACKed, 2 rows per round (A and B), the Sender once per row, each warehouse numbered 1..25 with the head at 25 |

Mutation-checked: without the head's `FOR UPDATE` the interleave and the mark-all race fail (the second write takes the
first's number — `notifications_team_seq_key` refuses it); without the ascending-team sort the two-transfers race
fails.

| History | |
| --- | --- |
| 2026-12-09 | first matrix — notification_service built (#331 P1a): `Notify`, `NotificationMarkRead`, `NotificationMarkAllRead`, the sweep: safe |
| 2026-12-09 | the 13 push handlers (#331 P1b): reads outside any transaction, then one `Notify` — no new lock: safe |
