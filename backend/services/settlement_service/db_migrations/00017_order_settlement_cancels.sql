-- +goose Up
-- +goose StatementBegin
-- AN ORDER'S CANCEL IS KEPT (ordering-is-each-services-job, backlog #549): one row per order settlement was told
-- *Order Cancelled* for. The placement and the cancel ride two topics with no ordering key, so the cancel can arrive
-- first — it then finds no live sale to cancel. Kept here, the late placement reads it once its own rows are posted and
-- closes them the way the cancel would have: the same rows, keys, days and actors as when the two arrive in order. The
-- ledger itself stays append-only; this table holds no money.
--
-- Written for EVERY cancel, before it posts anything, so a placement still posting its rows when the cancel lands (its
-- sale posted, its deductions not yet) finds it too. The first cancel of an order is the one kept: a redelivery inserts
-- nothing.
CREATE TABLE order_settlement_cancels (
    order_id    BIGINT      PRIMARY KEY,
    team_id     BIGINT      NOT NULL,
    -- The shop the cancel named — a late event after a shop fix lands on the account's shop as any order event does.
    shop_id     BIGINT      NOT NULL,
    -- The cancel's ACT date (Jakarta), the event's occurred_at: the day its rows count on, and the date in their keys
    -- (the-cancel-key-is-order-plus-act-date), so the rows a late placement closes are the rows the cancel would post.
    occurred_on DATE        NOT NULL,
    -- Who cancelled, and whether as an override — the cancel's rows name them, never the placement's actor.
    actor_id    BIGINT      NOT NULL DEFAULT 0,
    is_override BOOLEAN     NOT NULL DEFAULT false,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE order_settlement_cancels;
-- +goose StatementEnd
