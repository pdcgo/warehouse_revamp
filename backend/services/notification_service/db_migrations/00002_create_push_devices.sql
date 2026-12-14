-- +goose Up
-- +goose StatementBegin
-- PUSH (the-notifications-are-pushed-through-fcm) — where a written notification is pushed: each person's devices, and
-- the person's push switch. No foreign key to `users`: it belongs to user_service (HARD RULE 3), the id is opaque here.
--
-- A DEVICE (notification_devices) is one FCM registration token — its own row, with the person who holds it, the
-- platform it came from and its LAST-USED time (notifications-and-device-tokens-are-cleaned-up-after-three-months: *the
-- person, the token, the platform, its last-used time*). A token belongs to ONE person (UNIQUE token): registering it
-- again — the app does on every open — refreshes last_used_at, and registering it as another person moves the row to
-- them. Removed when the person signs out, at once when FCM reports it dead, and by the daily sweep once unused for 3
-- months.
CREATE TABLE notification_devices (
    id           BIGSERIAL   PRIMARY KEY,
    user_id      BIGINT      NOT NULL,
    token        TEXT        NOT NULL,
    -- warehouse.notification.v1.NotificationDevicePlatform, the raw number.
    platform     SMALLINT    NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- The last time the app registered this token — not the last push sent to it. The 3-month clean-up counts from it.
    last_used_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT notification_devices_user_set CHECK (user_id > 0),
    CONSTRAINT notification_devices_token_set CHECK (token <> ''),
    CONSTRAINT notification_devices_platform_set CHECK (platform > 0)
);

-- One row per token: a second register of the same token updates this row (ON CONFLICT), never a second row.
CREATE UNIQUE INDEX notification_devices_token_key ON notification_devices (token);

-- A person's devices: the push's fan-out to a team's members, the per-person cap, and sign-out. last_used_at is in NO
-- index, so the register on every open changes no indexed column (HOT when the page has room).
CREATE INDEX notification_devices_user_idx ON notification_devices (user_id);

-- A person's push switch (*Notifikasi push* on the profile page). NO ROW = ON — the default; a row is written the first
-- time they set it.
CREATE TABLE notification_push_settings (
    user_id    BIGINT      PRIMARY KEY,
    push_on    BOOLEAN     NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT notification_push_settings_user_set CHECK (user_id > 0)
);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE notification_push_settings;
DROP TABLE notification_devices;
-- +goose StatementEnd
