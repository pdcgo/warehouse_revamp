-- +goose Up
-- +goose StatementBegin
-- THE TEAM'S NOTIFICATION FEED (the-bell-is-a-teams-notification-feed) — notification_service's first tables. Another
-- team's act that concerns a team is written ONCE per receiving team from the domain event that announced it; every
-- member of that team sees it, each with their own read/unread. No foreign key to `teams` or `users`: both belong to
-- other services (HARD RULE 3), their ids are opaque here.
--
-- THE HEAD (notification_heads) — one row per team, its last running number. A write takes the row FOR UPDATE and numbers
-- its items from it (`seq`), so one team's items are numbered in the order their writes COMMIT. Tandai semua dibaca
-- stores the committed head as the person's read-through mark (notification_read_marks): every item numbered up to it
-- existed when the mark ran, and one still being written is numbered past it — it stays unread. A plain max(id) could
-- not do this: a sequence hands id 10 to a write that commits after id 11's.
--
-- READ is per person: an item is read for a person when they marked it (notification_reads), when their read-through
-- mark covers its number, or when it happened before they joined the team (decided at read time from the membership's
-- own start — user_service's, asked in-process).
--
-- KEPT 3 MONTHS (notifications-and-device-tokens-are-cleaned-up-after-three-months): the daily sweep deletes an item 3
-- months after it happened (occurred_at), read or unread; its read rows go with it (ON DELETE CASCADE).
CREATE TABLE notification_heads (
    team_id  BIGINT PRIMARY KEY,
    last_seq BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT notification_heads_team_set CHECK (team_id > 0),
    CONSTRAINT notification_heads_seq_valid CHECK (last_seq >= 0)
);

CREATE TABLE notifications (
    id              BIGSERIAL   PRIMARY KEY,
    -- The RECEIVING team.
    team_id         BIGINT      NOT NULL,
    -- The team's running number, from its head row (see above).
    seq             BIGINT      NOT NULL,
    -- warehouse.notification.v1.NotificationKind, the raw number — no list here, so a new kind is a proto value only.
    kind            SMALLINT    NOT NULL,
    -- The domain event's envelope id (warehouse.events.v1.Event.event_id), e.g. `restock-accepted:41`.
    event_id        TEXT        NOT NULL,
    -- The record the act was on: the restock, transfer, parcel, order or payment, by the kind.
    record_id       BIGINT      NOT NULL,
    -- The acting team and its name AS IT WAS when written — a later rename never rewrites the history.
    actor_team_id   BIGINT      NOT NULL,
    actor_team_name TEXT        NOT NULL DEFAULT '',
    -- A transfer's other warehouse and its name then; 0 and '' for every other kind.
    other_team_id   BIGINT      NOT NULL DEFAULT 0,
    other_team_name TEXT        NOT NULL DEFAULT '',
    -- When the act HAPPENED (the event's occurred_at): the list's order, the member-since rule and the clean-up count
    -- from it.
    occurred_at     TIMESTAMPTZ NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT notifications_team_set CHECK (team_id > 0),
    CONSTRAINT notifications_seq_valid CHECK (seq > 0),
    CONSTRAINT notifications_kind_set CHECK (kind > 0),
    CONSTRAINT notifications_event_set CHECK (event_id <> ''),
    CONSTRAINT notifications_record_set CHECK (record_id > 0),
    CONSTRAINT notifications_actor_set CHECK (actor_team_id > 0),
    -- Never the actor's own team (the decision's *what notifies*: an act of ANOTHER team).
    CONSTRAINT notifications_not_the_actor CHECK (team_id <> actor_team_id)
);

-- One event notifies each receiving team once: a transfer's A and B are two rows, a redelivery writes nothing.
CREATE UNIQUE INDEX notifications_event_team_key ON notifications (event_id, team_id);

-- One number per team — the head row hands each out once. Also the unread count's range (seq past the person's mark).
CREATE UNIQUE INDEX notifications_team_seq_key ON notifications (team_id, seq);

-- The team's feed, newest first: by when the act happened, then the newest written.
CREATE INDEX notifications_team_list ON notifications (team_id, occurred_at DESC, id DESC);

-- The daily sweep, oldest first across every team.
CREATE INDEX notifications_occurred_idx ON notifications (occurred_at, id);

-- One person read one item (the tap). Its primary key is also the unread count's per-item probe.
CREATE TABLE notification_reads (
    notification_id BIGINT      NOT NULL REFERENCES notifications (id) ON DELETE CASCADE,
    user_id         BIGINT      NOT NULL,
    read_at         TIMESTAMPTZ NOT NULL DEFAULT now(),

    PRIMARY KEY (notification_id, user_id),
    CONSTRAINT notification_reads_user_set CHECK (user_id > 0)
);

-- One person's reads, by person: the unread count and the list's `read` take this person's rows in one index-only scan,
-- never a scan of every team's reads (measured: the audit's perf test, BEFORE → AFTER).
CREATE INDEX notification_reads_user_idx ON notification_reads (user_id, notification_id);

-- One person's last Tandai semua dibaca in one team: every item numbered up to read_through_seq reads as read for them.
CREATE TABLE notification_read_marks (
    team_id          BIGINT      NOT NULL,
    user_id          BIGINT      NOT NULL,
    read_through_seq BIGINT      NOT NULL,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),

    PRIMARY KEY (team_id, user_id),
    CONSTRAINT notification_read_marks_user_set CHECK (user_id > 0),
    CONSTRAINT notification_read_marks_seq_valid CHECK (read_through_seq >= 0)
);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE notification_read_marks;
DROP TABLE notification_reads;
DROP TABLE notifications;
DROP TABLE notification_heads;
-- +goose StatementEnd
