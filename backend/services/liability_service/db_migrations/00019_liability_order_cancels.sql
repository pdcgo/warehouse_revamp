-- +goose Up
-- +goose StatementBegin
-- AN ORDER'S CANCEL IS KEPT (ordering-is-each-services-job, backlog #549): one row per order liability was told
-- *Order Cancelled* for. The placement and the cancel ride two topics with no ordering key, so the cancel can arrive
-- first — it then finds no fee to reverse. Kept here, the late placement reads it once its fees are posted and reverses
-- them, named by the canceller: the same ledger as when the two arrive in order, never a cancelled order charged.
--
-- Written for EVERY cancel, before it reads what was charged, so a placement still posting its fees when the cancel lands
-- (one fee posted, the next not yet) finds it too. The first cancel of an order is the one kept: a redelivery inserts
-- nothing. Holds no money — the ledger stays liability_logs.
CREATE TABLE liability_order_cancels (
    order_id    BIGINT      PRIMARY KEY,
    -- The SELLING team — the debtor of every fee the order charges.
    team_id     BIGINT      NOT NULL,
    -- Who cancelled, and whether as an override — the reversals name them, never the placement's actor.
    actor_id    BIGINT      NOT NULL DEFAULT 0,
    is_override BOOLEAN     NOT NULL DEFAULT false,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE liability_order_cancels;
-- +goose StatementEnd
