-- +goose Up
-- +goose StatementBegin
-- A RETURN ON THE WAY (docs/business/analytic/rpc_provide_decision.md — analytic-gains-an-assets-category): an order's
-- returned parcel from the order's `return` mark until the return warehouse accepts it, for Analytic's Assets ▸ Ongoing
-- Stock (`metrics/inventory/ongoing`). Inventory does not own orders: it learns the mark from selling's
-- OrderStatusChanged (a move into `return` — the event names the order's take and the selling team's return warehouse)
-- and the end from OrderReturnAccepted or a move `return → lost` (the parcel never came back), each through its own
-- push subscription — never a read of selling's tables (a-composite-metric-reads-another-services-metric-through-rpc).
--
-- ONE ROW PER ORDER (an order is marked return at most once: no move leads back into it). Events may arrive in any order
-- (ordering-is-each-services-job), so each writer fills only its own columns and keeps what is already there: the mark
-- writes team, warehouse, take and marked_at; the end writes ended_at (and the team, when it comes first). A row counts
-- as on the way at an instant T when marked_at <= T and (ended_at IS NULL OR ended_at > T) — a row whose mark has not
-- arrived yet counts nowhere.
--
-- The units, products, suppliers and value are NOT copied here: they are the take's own `batch_logs` rows
-- (transaction_id = take_transaction_id, change_count < 0) and their batches — the batch price the order took, as the
-- accept mints it back (a-return-mints-one-batch-per-batch-the-order-took). No backfill: returns marked before this
-- table have no row (revamp is undeployed). Every *_id is another service's or a key: no FK.
CREATE TABLE inventory_ongoing_returns (
    order_id            BIGINT      PRIMARY KEY,
    -- The SELLING team that owns the order — the Penjual of the metric.
    team_id             BIGINT      NOT NULL DEFAULT 0,
    -- Where the parcel heads: the selling team's configured return warehouse at the mark (0 = none configured).
    warehouse_id        BIGINT      NOT NULL DEFAULT 0,
    -- The order's take (inventory_transactions.id); 0 = not known yet (the end arrived before the mark).
    take_transaction_id BIGINT      NOT NULL DEFAULT 0,
    -- The move into `return` (the event's occurred_at); NULL = the mark has not arrived yet.
    marked_at           TIMESTAMPTZ,
    -- The accept, or the move `return → lost`; NULL = still on the way.
    ended_at            TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE inventory_ongoing_returns;
-- +goose StatementEnd
