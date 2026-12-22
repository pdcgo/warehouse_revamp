# notification_service — RPC flows

notification_service owns the **teams' notification feeds**
([the-bell-is-a-teams-notification-feed](../../business/notification/context_decision.md#the-bell-is-a-teams-notification-feed)):
another team's act that concerns a team, written ONCE per receiving team from the domain event that announced it, read
by every member of that team with their own read/unread. A notification is deleted 3 months after it happened
([notifications-and-device-tokens-are-cleaned-up-after-three-months](../../business/notification/context_decision.md#notifications-and-device-tokens-are-cleaned-up-after-three-months)),
and each written one is pushed after its commit to the receiving team's members' devices
([the-notifications-are-pushed-through-fcm](../../business/notification/context_decision.md#the-notifications-are-pushed-through-fcm),
*sending* — FCM, or the fake in dev and e2e; [The push](#the-push--sender--the-members-devices)).

| RPC / method | access | what |
| --- | --- | --- |
| `NotificationList` | scoped `team_id`; ROOT, ADMINISTRATOR, the 3 selling and 3 warehouse roles; `NO_SIDE_EFFECTS` (the admin team's monitor reads) | the team's items, NEWEST FIRST (`occurred_at DESC, id DESC`), paged (`CommonPagination` → `PageInfo`); each item's `read` is the CALLER's. `unread_only` — the Notifikasi page's *Belum dibaca* ([notifications-open-from-a-menu-item-and-their-page](../../business/notification/context_decision.md#notifications-open-from-a-menu-item-and-their-page)) — pages the caller's unread alone by `NotificationUnreadCount`'s own conditions (its total IS that count); none for a non-member |
| `NotificationUnreadCount` | as `NotificationList` | the menu's *Notifikasi* figure — the caller's unread items in the team, exact (the screen draws `9+`); 0 for a non-member |
| `NotificationMarkRead` | as `NotificationList`, a write (the monitor is refused) | the tap: 1..100 ids marked read for the caller only; idempotent; an id that is not this team's item is SKIPPED, never written, never refusing the batch (as `OrderStatusChange` moves what it can) |
| `NotificationMarkAllRead` | as `NotificationMarkRead` | *Tandai semua dibaca* for the caller only: every item the team has when it runs; one still being written stays unread |
| `/event/notification-<topic>/push` — 13 push routes, not RPCs | Pub/Sub's push, one subscription per notifying topic (`push_handler.go`, `tools/san/pubsub.go`); the roling ACL does not reach them — restricted at the ingress | maps the event per the decision's ⚠ topic → team table, asks what it does not carry, calls `Notify` |
| `Notify` — Go, not an RPC | in-process: the service's own push handlers | writes one row per (event, receiving team), idempotent; hands each WRITTEN row to the Sender after the commit |
| `SweepNotifications` — Go, not an RPC | the server's daily ticker (`cmd/app_development/app.go`) | deletes every notification that happened > 3 months ago, read or unread, its read rows with it |
| `NotificationDeviceRegister` · `NotificationDeviceUnregister` · `NotificationPushSettingGet` (`NO_SIDE_EFFECTS`) · `NotificationPushSettingSet` | any signed-in person, on THEMSELVES — `allow_only_authenticated`, no team scope | the caller's push devices and *Notifikasi push* switch — [A person's devices and push switch](#a-persons-devices-and-push-switch) |
| `SweepDevices` — Go, not an RPC | the same daily run, before the notifications' sweep | deletes every device token the app has not registered for 3 months |
| `GET /dev/notification-pushes?token=` — dev and e2e only | mounted only when the fake is the push transport (no `FIREBASE_PROJECT_ID`) | what the fake recorded for one device — [The push](#the-push--sender--the-members-devices) |

Pinned through the real interceptor by
[`notification_push_access_matrix_test.go`](../../../backend/cmd/app_development/notification_push_access_matrix_test.go):
every role, the monitor, Root and the Administrator register, unregister, read and set their OWN; no token is refused;
another person's token named in an unregister is untouched; a notification reaches each device of every member with push
on — the real members' read over seeded `user_team_roles` — naming the team, never another team's member, the monitor or
Root; a moved token follows its new holder.

## Read or unread — per person

| an item is read for a person when … | from |
| --- | --- |
| they tapped it | a `notification_reads` row (theirs — another member's row never counts) |
| their *Tandai semua dibaca* covers it | `seq <= notification_read_marks.read_through_seq` (theirs, in this team) |
| it happened before they joined the team | `occurred_at < user_team_roles.created_at` — user_service's membership row, read in-process at the composition root (`notification_deps.go`, `Members.MemberSince`); kept across a role change, restarted by a removal and a new add |
| they are not a member of the team | Root acting inside it, the root team's Administrator, the admin team's monitor: EVERY item reads as read and the count is 0 |

Pinned through the real interceptor by
[`notification_access_matrix_test.go`](../../../backend/cmd/app_development/notification_access_matrix_test.go): each
selling and warehouse role reads and marks its own team (a member who joined between two items reads the older one as
read), a member of another team is refused, the monitor reads every item read with a count of 0 and is refused both
marks with nothing written, Root and the Administrator read and mark in any team.

## The push handlers — event → lookups → Notify

One push subscription per notifying topic of the decision's ⚠ *topic → team table*
([the-bell-is-a-teams-notification-feed](../../business/notification/context_decision.md#the-bell-is-a-teams-notification-feed)),
each its own route `/event/<sub>/push` and its own delivery state beside the ledgers' and the folds' subscriptions on the
same topics; all thirteen go to ONE handler, which dispatches on the event's variant. The publishing services are
unchanged. The decision's 14 *not notified* topics have no subscription (`tools/san/pubsub_notification_test.go`).

| topic | kind | told (one item each) | acting team | asked of the lookups |
| --- | --- | --- | --- | --- |
| `restock-created` | `RESTOCK_CREATED` | `warehouse_id` | `team_id` | the names |
| `restock-cancelled` | `RESTOCK_CANCELLED` | the restock's warehouse | `team_id` | the restock's warehouse, the names |
| `restock-accepted`, `restock-received-count-corrected` | `RESTOCK_ACCEPTED`, `…_RECEIVED_COUNT_CORRECTED` | `team_id` | `warehouse_id` | the names |
| `warehouse-transfer-created` | `WAREHOUSE_TRANSFER_CREATED` | A and B, each naming the other | `team_id` | the names |
| `warehouse-transfer-cancelled` | `WAREHOUSE_TRANSFER_CANCELLED` | the transfer's A and B, each naming the other | `team_id` | the transfer's warehouses, the names |
| `warehouse-transfer-accepted` | `WAREHOUSE_TRANSFER_ACCEPTED` | `team_id`, naming A | B (`to_warehouse_id`) | the names |
| `custom-shipment-created`, `-cancelled` | `CUSTOM_SHIPMENT_CREATED`, `_CANCELLED` | `warehouse_id` | `team_id` | the names |
| `custom-shipment-handed-over`, `-received` | `CUSTOM_SHIPMENT_HANDED_OVER`, `_RECEIVED` | `team_id` | `warehouse_id` | the names |
| `order-return-accepted` | `ORDER_RETURN_ACCEPTED` (record: the order) | `team_id` | `warehouse_id` | the names |
| `liability-payment-accepted` | `LIABILITY_PAYMENT_ACCEPTED` (record: the payment) | `payer_team_id` | `creditor_team_id` | the names |

The item's event id is the envelope's `event_id` (already one per act — `restock-accepted:<id>`), its time the envelope's
`occurred_at`; `actor_is_override` is never read (Root acting is still the acting side's act); a told team that IS the
acting team is skipped by `Notify`. The lookups are interfaces answered in-process at the composition root
([`notification_lookups.go`](../../../backend/cmd/app_development/notification_lookups.go)): the names through
team_service's `TeamByIds` (the reader liability's creditor names use — one call per event, the acting team and every
other warehouse together), a restock's or transfer's warehouses from inventory's own rows through its models package.

| what happens | the answer | so |
| --- | --- | --- |
| written, or a redelivery (`Notify` writes and sends nothing) | 2xx | ACKed |
| a lookup fails, or `Notify` fails | non-2xx | Pub/Sub redelivers, and dead-letters it after 5 attempts |
| the cancelled restock or transfer cannot be found | 2xx, logged (`slog.Warn`), nothing written | a redelivery would not find it either |
| a team that no longer exists | its name `""` — the item is still written | the bell names no one rather than losing the item |
| a variant that notifies nobody reaches a route | 2xx, nothing written | the subscription's filter normally stops it |

```mermaid
sequenceDiagram
    autonumber
    participant PS as Pub/Sub push
    participant R as /event/notification-topic/push
    participant H as the push handler
    participant L as lookups - in-process at the composition root
    participant N as Notify
    participant S as Sender - PushSender, see The push below
    PS->>R: POST the encoded envelope
    R->>R: decode and validate (400 if it cannot)
    R->>H: the decoded event
    H->>H: switch on the variant - the told teams, the kind, the record, the acting team
    opt restock-cancelled or warehouse-transfer-cancelled
        H->>L: the restock's warehouse, or the transfer's A and B
        L-->>H: not found - log it, ACK, write nothing
    end
    H->>L: TeamNames(the acting team, each other warehouse) - one call
    L-->>H: the names now - a team that no longer exists is absent
    H->>N: one item per told team
    N->>N: one transaction, ON CONFLICT (event_id, team_id) DO NOTHING, COMMIT
    N->>S: each row THIS call wrote, after the commit
    N-->>H: written rows, or none for a redelivery
    H-->>R: nil, or the error of a lookup or Notify
    R-->>PS: 200 ACK, or 500 so Pub/Sub redelivers
```

Pinned by [`push_handler_test.go`](../../../backend/services/notification_service/push_handler_test.go) (each topic
through its route, delivered twice: the rows, one Sender call per row, an override act alike; a lookup error, a missing
record, a team gone), [`register_test.go`](../../../backend/services/notification_service/register_test.go) (every route
answers), [`push_handler_race_test.go`](../../../backend/services/notification_service/push_handler_race_test.go)
(`raceaudit`: a redelivery released beside the first delivery writes once) and
[`notification_lookups_test.go`](../../../backend/cmd/app_development/notification_lookups_test.go) (the real seams).

## Notify → commit → Sender

ONE transaction per call. Each receiving team's turn locks the team's head row, numbers each new item from it, writes it
`ON CONFLICT (event_id, team_id) DO NOTHING` and moves the head past what it wrote — teams in ascending id, so two calls
naming the same two warehouses (a transfer's A and B) never deadlock. Only AFTER the commit is each written row handed to
the Sender: a push never runs inside the write, and a failed push is logged (`slog.Warn`) and never fails or undoes it.

```mermaid
sequenceDiagram
    autonumber
    participant H as a push handler
    participant N as Notify
    participant DB as notification_heads, notifications
    participant S as Sender - PushSender, see The push below
    H->>N: items for one event - one per receiving team
    N->>N: refuse an incomplete item (INVALID_ARGUMENT, NotificationServiceError.notification_invalid, nothing written) - skip one for the acting team itself
    N->>DB: BEGIN
    loop each receiving team, ascending id
        N->>DB: SELECT last_seq FROM notification_heads FOR UPDATE (made first for a team never notified)
        N->>DB: INSERT item, seq = last + 1, ON CONFLICT (event_id, team_id) DO NOTHING RETURNING
        Note over N,DB: no row back = a redelivery - no number used, nothing sent
        N->>DB: UPDATE notification_heads SET last_seq (only when something was written)
    end
    N->>DB: COMMIT
    loop each row written by THIS call
        N->>S: Send(row)
        Note over N,S: an error is logged - the notification stays saved
    end
    N-->>H: the written rows (empty on a redelivery)
```

## The push — Sender → the members' devices

[the-notifications-are-pushed-through-fcm](../../business/notification/context_decision.md#the-notifications-are-pushed-through-fcm)
(backlog #334). The composition root wires `PushSender` (`notification_v1/push.go`) as the Sender: one written row goes
to every device of every member of the receiving team who has push on — a person in several teams hears from each, the
push naming the team. The members (`user_team_roles`, user_service's) and the team's name (TeamByIds) are read
in-process at the composition root (`notificationPushTeams`, `cmd/app_development/notification_deps.go`); the devices
and the switches are this service's own tables.

```mermaid
sequenceDiagram
    autonumber
    participant N as Notify - after its COMMIT
    participant P as PushSender
    participant R as the composition root - members and names
    participant DB as notification_devices, notification_push_settings
    participant T as the transport - FCM or the fake
    N->>P: Send(row) - its own 20 s, not cut short with the delivery's request
    P->>R: TeamMembers(team) - every person holding a role, read ONCE
    Note over P,R: none - nothing sent
    P->>DB: SELECT the members' devices WHERE NOT EXISTS a switch set off
    Note over P,DB: none - nothing sent, the name never read
    P->>R: TeamName(team) - the push names it
    P->>T: one NotificationPush per device - a DATA message, its protojson under the key push
    T-->>P: one answer per device - sent, dead, or failed
    P->>DB: DELETE the devices whose token is dead - at once
    P-->>N: the failures joined - Notify logs them, the notification stays saved
```

- **What a device gets** — `NotificationPush`: the receiving team's id and name, and the item as the list shows it
  (`read` false, the frozen names, no money). FCM carries it as a **data** message (`Urgency: high`), so the web app's
  service worker (#335) builds the sentence in the person's language exactly as the list does.
- **FCM** (`push_fcm.go`) — the Firebase Admin SDK for Go (`firebase.google.com/go/v4`), `SendEach` in calls of at most
  500, on the runtime's Google credentials; on only when `FIREBASE_PROJECT_ID` names the project. A token FCM answers
  `UNREGISTERED` or `SENDER_ID_MISMATCH` is **dead** and deleted; any other failure is that push's error — never a
  deletion (`INVALID_ARGUMENT` can be the message, not the token). The SDK retries an outage with backoff, inside the
  20 s.
- **The fake** (`push_fake.go`, dev and e2e — no `FIREBASE_PROJECT_ID`): sends nothing, logs each push, and keeps the
  last 5,000 in memory, readable by one device's token at **`GET /dev/notification-pushes?token=<token>`** →
  `{"pushes": [{token, user_id, platform, push, sent_at}]}` oldest first (400 with no token; the route exists only with
  the fake). A token starting `fake-dead-` is answered dead (its device is deleted), one starting `fake-fail-` fails
  (logged, the notification kept) — so e2e reaches both.
- **A member removed mid-send** still gets that one push (the members were read when it started), never a later one —
  `TestRace_PushAMemberRemovedMidSend`.

## A person's devices and push switch

Four RPCs on the CALLER alone — `allow_only_authenticated`, no team scope; a caller with no person (id 0) is refused.

| RPC | what it does |
| --- | --- |
| `NotificationDeviceRegister` | the app calls it on every open with push allowed: `INSERT … ON CONFLICT (token) DO UPDATE` — one row per token, its `last_used_at` refreshed (`clock_timestamp()`), and MOVED to the caller when another person held it (signing in as someone else on that device); then the caller's devices past their 20 most recently used are removed (⚠ a guard on the fan-out) |
| `NotificationDeviceUnregister` | sign-out: deletes the token only while the CALLER holds it — another person's token is never touched, and the answer says nothing about it |
| `NotificationPushSettingGet` | the *Notifikasi push* switch — no row reads ON (`NO_SIDE_EFFECTS`) |
| `NotificationPushSettingSet` | on or off, every device and every team; the devices stay registered |

Two registers of one token at once leave ONE row (the second waits on the first's insert, then updates it) —
`TestRace_PushOneTokenRegisteredAtOnceByOnePerson` / `…ByTwoPeople`.

## Tandai semua dibaca — the committed head, no lock

The mark stores the team's COMMITTED head as the person's read-through mark, in ONE statement (`INSERT … SELECT
last_seq FROM notification_heads … ON CONFLICT DO UPDATE SET read_through_seq = GREATEST(old, new)`). It takes no lock and
waits for no write. Its safety is the WRITE's lock: a write holds its team's head from the moment it takes a number until
it commits, so a second write waits and the numbers are handed out in commit order — every number up to the committed
head belongs to a committed item, and an item still being written is numbered past it, so it stays unread (the
decision's ⚠ *Tandai semua dibaca* line). A `max(id)` watermark would be wrong: a sequence hands id 10 to a write that
commits after id 11's, and a mark between the two commits would cover 10 before it existed.

```mermaid
sequenceDiagram
    autonumber
    participant A as write A
    participant B as write B
    participant M as mark-all (a member)
    participant H as notification_heads (last_seq 1)
    A->>H: SELECT FOR UPDATE - last 1, A takes number 2
    B->>H: SELECT FOR UPDATE - waits on A
    M->>H: INSERT mark SELECT last_seq - reads the committed 1 at once
    Note over M: mark = 1 - A's item 2 stays unread
    A->>H: UPDATE last_seq 2, COMMIT
    H-->>B: released - last 2, B takes number 3
    B->>H: UPDATE last_seq 3, COMMIT
    Note over M,H: the member's unread = items numbered past 1 - both new items
```

Proved by `TestInterleave_MarkAllNeverReachesAnOpenWrite` (this schedule, run step by step on the real statements) and
`TestRace_MarkAllBesideNotify` (40 rounds of two writes and a mark released at once); removing the head's `FOR UPDATE`
fails both — the second write takes the first's number (`notifications_team_seq_key` refuses it).

## The daily sweep — 3 months after it happened

`SweepNotificationsEvery` is started by `cmd/app_development/app.go` beside the generated-file sweep: a first run a minute
after start, then every `NOTIFICATION_SWEEP_EVERY` (default `24h`, `0` turns it off), timed from the end of the last
run. One run deletes at most 50,000, oldest first, 1,000 per transaction; two instances never sweep at once (an advisory
lock — the second stops with `ErrNotificationSweepRunning`); a run in flight when the server stops rolls its batch back.

```mermaid
flowchart TD
    T["the ticker - a minute after start, then daily"] --> L{"pg_try_advisory_xact_lock - notification-sweep"}
    L -->|"held elsewhere"| X["stop - another instance sweeps"]
    L -->|"taken"| D["DELETE the 1,000 oldest with occurred_at before now minus 3 months - FOR UPDATE SKIP LOCKED"]
    D --> C["their read rows go with them - ON DELETE CASCADE"]
    C --> K{"a full batch, under the run's limit?"}
    K -->|"yes"| L
    K -->|"no"| E["log swept, more, cutoff"]
```

A row another transaction holds (a tap writing its read row locks it for the foreign key) is skipped, never waited on —
the next run takes it. A tap racing the sweep on the same item retries once and skips it: the item is gone.

**The devices' half** (`SweepDevices`, backlog #334) runs first in the same daily run: it deletes, 1,000 per statement
until none is left, every device whose `last_used_at` — the app's last register of the token, on every open — is more
than 3 months old (`FOR UPDATE SKIP LOCKED`, no advisory lock: two instances split the rows). A register racing the
delete of its own row waits for it, then writes the token anew — a device in use is never lost
(`TestInterleave_DeviceSweptWhileRegistered`). A dead token is not left for it: the push deletes it at once. Measured at
75,000 devices (`push_perf_test.go`): 18,250 swept in 19 statements, 366 ms.
