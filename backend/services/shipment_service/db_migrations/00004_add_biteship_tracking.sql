-- +goose Up
-- +goose StatementBegin

-- Tracking through Biteship — docs/business/shipment/context_decision.md (an-orders-tracking-is-read-through-biteship):
-- the aggregator is Biteship, shipment owns the read and keeps the last answer per courier + resi.

-- WHICH COURIER: the code Biteship knows each channel by. '' = Biteship cannot track it, and that courier's orders keep
-- the link only (an-orders-resi-links-to-the-couriers-tracking-page). Root keeps it, like the tracking link
-- (only-root-manages-channels). The CHECK is the table's last word on its shape: lower-case letters, digits and _,
-- up to 50 — every existing row is '' or one of the seeds below and passes.
ALTER TABLE shipment_channels
    ADD COLUMN biteship_courier_code TEXT NOT NULL DEFAULT '';

ALTER TABLE shipment_channels
    ADD CONSTRAINT shipment_channels_biteship_courier_code_shape CHECK (
        biteship_courier_code ~ '^[a-z0-9_]{0,50}$'
    );

-- Seeded exactly as the decision's *which courier* row says: the eight Biteship lists under the same code, GoSend as
-- gojek and GrabExpress as grab. spx and lex are not on Biteship's courier list and stay ''; so does any courier root
-- added. A DELETED channel is seeded too — its old orders still read their tracking
-- (a-deleted-channel-still-resolves-by-id).
UPDATE shipment_channels
SET biteship_courier_code = CASE code
        WHEN 'jne' THEN 'jne'
        WHEN 'jnt' THEN 'jnt'
        WHEN 'sicepat' THEN 'sicepat'
        WHEN 'anteraja' THEN 'anteraja'
        WHEN 'idexpress' THEN 'idexpress'
        WHEN 'pos' THEN 'pos'
        WHEN 'jntcargo' THEN 'jntcargo'
        WHEN 'gosend' THEN 'gojek'
        WHEN 'grabexpress' THEN 'grab'
    END
WHERE code IN ('jne', 'jnt', 'sicepat', 'anteraja', 'idexpress', 'pos', 'jntcargo', 'gosend', 'grabexpress');

-- WHAT IS KEPT: one row per courier code + resi (trimmed, case kept) — Biteship's last answer and when it was read.
-- A copy read in the last 30 minutes, or one whose status is final, answers without a lookup. `history` is the events
-- as Biteship sent them, `[{"at", "status", "note"}]`; the read orders them newest first. The UNIQUE key is the read's
-- one lookup and the upsert's ON CONFLICT target, so two opens at the same second leave one row.
CREATE TABLE shipment_trackings (
    id           BIGSERIAL PRIMARY KEY,
    courier_code TEXT        NOT NULL,
    resi         TEXT        NOT NULL,
    status       TEXT        NOT NULL DEFAULT '',
    link         TEXT        NOT NULL DEFAULT '',
    history      JSONB       NOT NULL DEFAULT '[]'::jsonb,
    read_at      TIMESTAMPTZ NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT shipment_trackings_courier_resi_key UNIQUE (courier_code, resi)
);

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE shipment_trackings;

ALTER TABLE shipment_channels
    DROP CONSTRAINT shipment_channels_biteship_courier_code_shape;

ALTER TABLE shipment_channels
    DROP COLUMN biteship_courier_code;
-- +goose StatementEnd
