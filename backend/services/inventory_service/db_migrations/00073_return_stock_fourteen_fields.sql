-- +goose Up
-- +goose StatementBegin
-- RETURN STOCK IS THE OWNER'S FOURTEEN FIELDS (docs/business/analytic/rpc_provide_decision.md —
-- return-stock-is-the-owners-fourteen-fields): created count · amount · transaction · accepted count · amount · COD ·
-- transaction · missing count · amount · broken count · amount · cancel count · amount · transaction — grouped by team,
-- shop, user (the order's creator), product, warehouse and time; no supplier.
--
-- 1. THE RETURN ON THE WAY (00071) learns what Return Stock needs from selling's events, never selling's tables
--    (a-composite-metric-reads-another-services-metric-through-rpc):
--      shop_id / user_id  the order's shop and creator, named by OrderStatusChanged into `return` (fields 9–10)
--      lost_at            the move `return → lost` — the return that never arrives, Return Stock's CANCEL
--                         (a-return-that-never-arrives-goes-lost); ended_at keeps either end for Ongoing Stock
--      cod_amount         the courier's ask at the return door, named by OrderReturnAccepted — the ACCEPTED COD
--    The take is how the accept (which knows only the take) finds the order's row.
ALTER TABLE inventory_ongoing_returns
    ADD COLUMN shop_id    BIGINT           NOT NULL DEFAULT 0,
    ADD COLUMN user_id    BIGINT           NOT NULL DEFAULT 0,
    ADD COLUMN lost_at    TIMESTAMPTZ,
    ADD COLUMN cod_amount DOUBLE PRECISION NOT NULL DEFAULT 0;

CREATE INDEX inventory_ongoing_returns_take_idx ON inventory_ongoing_returns (take_transaction_id)
    WHERE take_transaction_id > 0;

-- 2. THE RETURN'S DOOR ROWS (00040) name the product the units come back as — a borrowed line's own mapped product
--    (a-returned-borrowed-unit-is-relabelled-at-the-accept), which Return Stock's missing and broken sit under, as the
--    door report always had them. Rows written before this carry their own product (dev data: a borrowed line's
--    relabel was not kept).
ALTER TABLE order_return_problem_items ADD COLUMN return_product_id BIGINT NOT NULL DEFAULT 0;

UPDATE order_return_problem_items SET return_product_id = product_id WHERE return_product_id = 0;

ALTER TABLE order_return_problem_items ADD CONSTRAINT order_return_problem_items_return_product_check
    CHECK (return_product_id > 0);

-- 3. RETURN STOCK'S REPORT — one row per return (its take: an order has one), Jakarta day, warehouse and product, with
--    the order's team, shop and creator. Every figure is that return's on that day:
--      created_*    the mark day, under the return warehouse: the take's units netted per batch, at the batch price
--      accepted_*   the accept day, under the accepting warehouse: the sound units minted back, at their batches' price
--      missing_* / broken_*  the accept day, the door's rows at the price the order took
--      cod_amount   the accept day: the courier's ask, spread over the accept's products by their units
--      cancel_*     the day it is marked lost, under the return warehouse: the take's units again
--    and its MARKS — 1 on the row(s) where the return was created, accepted or cancelled: the metric counts each return
--    once in each row it touches (the distinct takes with the mark). Written by the accept in its stock transaction and
--    by the three event listeners, each serialised on the take's row (inventory_v1/return_metric_fold.go).
CREATE TABLE inventory_return_reports (
    day                 DATE             NOT NULL,
    take_transaction_id BIGINT           NOT NULL CHECK (take_transaction_id > 0),
    warehouse_id        BIGINT           NOT NULL DEFAULT 0,
    product_id          BIGINT           NOT NULL CHECK (product_id > 0),
    team_id             BIGINT           NOT NULL DEFAULT 0,
    shop_id             BIGINT           NOT NULL DEFAULT 0,
    -- The order's creator (a-metrics-user-is-the-orders-creator); 0 = the mark has not arrived.
    user_id             BIGINT           NOT NULL DEFAULT 0,
    created_count       BIGINT           NOT NULL DEFAULT 0,
    created_value       DOUBLE PRECISION NOT NULL DEFAULT 0,
    accepted_count      BIGINT           NOT NULL DEFAULT 0,
    accepted_value      DOUBLE PRECISION NOT NULL DEFAULT 0,
    cod_amount          DOUBLE PRECISION NOT NULL DEFAULT 0,
    missing_count       BIGINT           NOT NULL DEFAULT 0,
    missing_value       DOUBLE PRECISION NOT NULL DEFAULT 0,
    broken_count        BIGINT           NOT NULL DEFAULT 0,
    broken_value        DOUBLE PRECISION NOT NULL DEFAULT 0,
    cancel_count        BIGINT           NOT NULL DEFAULT 0,
    cancel_value        DOUBLE PRECISION NOT NULL DEFAULT 0,
    created             BIGINT           NOT NULL DEFAULT 0 CHECK (created >= 0),
    accepted            BIGINT           NOT NULL DEFAULT 0 CHECK (accepted >= 0),
    cancelled           BIGINT           NOT NULL DEFAULT 0 CHECK (cancelled >= 0),
    last_updated        TIMESTAMPTZ      NOT NULL DEFAULT NOW(),

    PRIMARY KEY (day, take_transaction_id, warehouse_id, product_id)
);

-- The metric's read: the window, narrowed to a team or a warehouse (the reader); root reads the window (the key).
CREATE INDEX inventory_return_reports_team_day_idx ON inventory_return_reports (team_id, day);
CREATE INDEX inventory_return_reports_warehouse_day_idx ON inventory_return_reports (warehouse_id, day);
-- The writes: a return's rows (its COD spread, its shop and creator once the mark arrives).
CREATE INDEX inventory_return_reports_take_idx ON inventory_return_reports (take_transaction_id);

-- 4. THE RE-FOLD — every return's rows rebuilt from what inventory holds (revamp is undeployed: its rows are dev data,
--    the decision's "re-fold from existing rows"). Returns marked before 00071 have no row of their mark, so no created
--    or cancel (no backfill); an end recorded before this migration is read as LOST when the take was never accepted.
--    The accept's day is its return transaction's (the stock transaction's own moment in production). Money is the
--    exact double (the-backend-never-rounds-money), each figure summed as the writes sum it. From here on every write
--    keeps the rows (return_metric_fold.go) — the same figures (return_metric_refold_migration_test.go).
-- +goose StatementEnd
-- +goose StatementBegin
-- RE-FOLD BEGIN
UPDATE inventory_ongoing_returns o
SET lost_at = o.ended_at
WHERE o.lost_at IS NULL AND o.ended_at IS NOT NULL AND o.take_transaction_id > 0
  AND NOT EXISTS (SELECT 1 FROM order_return_checks c WHERE c.take_transaction_id = o.take_transaction_id);

DELETE FROM inventory_return_reports;

INSERT INTO inventory_return_reports
    (day, take_transaction_id, warehouse_id, product_id, team_id, shop_id, user_id,
     created_count, created_value, accepted_count, accepted_value, cod_amount, missing_count, missing_value,
     broken_count, broken_value, cancel_count, cancel_value, created, accepted, cancelled)
WITH marked AS (
    SELECT o.take_transaction_id AS take, o.team_id, o.warehouse_id, o.cod_amount,
           (o.marked_at AT TIME ZONE 'Asia/Jakarta')::date AS marked_day,
           (o.lost_at AT TIME ZONE 'Asia/Jakarta')::date AS lost_day
    FROM inventory_ongoing_returns o
    WHERE o.marked_at IS NOT NULL AND o.take_transaction_id > 0
),
took AS (
    -- the take's units and value per product, netted per batch (a rolled-back take nets to nothing)
    SELECT n.take, b.product_id, -SUM(n.units) AS units, -SUM(n.value) AS value
    FROM (
        SELECT l.transaction_id AS take, l.batch_id, SUM(l.change_count) AS units, SUM(l.change_valuation) AS value
        FROM marked m
        JOIN batch_logs l ON l.transaction_id = m.take
        GROUP BY l.transaction_id, l.batch_id
        HAVING SUM(l.change_count) < 0
    ) n
    JOIN batches b ON b.id = n.batch_id
    GROUP BY n.take, b.product_id
),
door AS (
    -- the accept: the sound units minted back and the door's missing and broken, per product they come back as
    SELECT c.take_transaction_id AS take, (t.created_at AT TIME ZONE 'Asia/Jakarta')::date AS day, t.warehouse_id,
           t.team_id, f.product_id,
           SUM(f.accepted) AS accepted, SUM(f.accepted_value) AS accepted_value,
           SUM(f.missing) AS missing, SUM(f.missing_value) AS missing_value,
           SUM(f.broken) AS broken, SUM(f.broken_value) AS broken_value
    FROM order_return_checks c
    JOIN inventory_transactions t ON t.id = c.transaction_id
    JOIN (
        SELECT l.transaction_id AS tx, b.product_id, l.change_count AS accepted, l.change_valuation AS accepted_value,
               0::bigint AS missing, 0::float8 AS missing_value, 0::bigint AS broken, 0::float8 AS broken_value
        FROM order_return_checks c2
        JOIN batch_logs l ON l.transaction_id = c2.transaction_id AND l.change_count > 0
        JOIN batches b ON b.id = l.batch_id
        UNION ALL
        SELECT p.transaction_id, p.return_product_id, 0, 0,
               CASE WHEN p.problem_type = 'missing' THEN p.count ELSE 0 END,
               CASE WHEN p.problem_type = 'missing' THEN p.total ELSE 0 END,
               CASE WHEN p.problem_type = 'broken' THEN p.count ELSE 0 END,
               CASE WHEN p.problem_type = 'broken' THEN p.total ELSE 0 END
        FROM order_return_problem_items p
    ) f ON f.tx = c.transaction_id
    GROUP BY c.take_transaction_id, t.created_at, t.warehouse_id, t.team_id, f.product_id
),
facts AS (
    -- created, the mark day
    SELECT m.marked_day AS day, m.take, m.warehouse_id, k.product_id, m.team_id,
           k.units AS created_count, k.value AS created_value, 0::bigint AS accepted_count,
           0::float8 AS accepted_value, 0::float8 AS cod_amount, 0::bigint AS missing_count, 0::float8 AS missing_value,
           0::bigint AS broken_count, 0::float8 AS broken_value, 0::bigint AS cancel_count, 0::float8 AS cancel_value,
           1 AS created, 0 AS accepted, 0 AS cancelled
    FROM marked m
    JOIN took k ON k.take = m.take
    UNION ALL
    -- cancel, the day it is marked lost
    SELECT m.lost_day, m.take, m.warehouse_id, k.product_id, m.team_id,
           0, 0, 0, 0, 0, 0, 0, 0, 0, k.units, k.value, 0, 0, 1
    FROM marked m
    JOIN took k ON k.take = m.take
    WHERE m.lost_day IS NOT NULL
    UNION ALL
    -- the door, the accept day
    SELECT d.day, d.take, d.warehouse_id, d.product_id, d.team_id,
           0, 0, d.accepted, d.accepted_value, 0, d.missing, d.missing_value, d.broken, d.broken_value, 0, 0, 0, 1, 0
    FROM door d
    UNION ALL
    -- the courier's ask, spread over the accept's products by their units
    SELECT d.day, d.take, d.warehouse_id, d.product_id, d.team_id,
           0, 0, 0, 0,
           m.cod_amount * (d.accepted + d.missing + d.broken)::float8
               / (SUM(d.accepted + d.missing + d.broken) OVER (PARTITION BY d.take))::float8,
           0, 0, 0, 0, 0, 0, 0, 0, 0
    FROM door d
    JOIN marked m ON m.take = d.take
    WHERE m.cod_amount <> 0
)
SELECT x.day, x.take, x.warehouse_id, x.product_id, MAX(x.team_id), COALESCE(MAX(o.shop_id), 0),
       COALESCE(MAX(o.user_id), 0),
       SUM(x.created_count), SUM(x.created_value), SUM(x.accepted_count), SUM(x.accepted_value), SUM(x.cod_amount),
       SUM(x.missing_count), SUM(x.missing_value), SUM(x.broken_count), SUM(x.broken_value), SUM(x.cancel_count),
       SUM(x.cancel_value), SUM(x.created), SUM(x.accepted), SUM(x.cancelled)
FROM facts x
LEFT JOIN inventory_ongoing_returns o ON o.take_transaction_id = x.take
GROUP BY x.day, x.take, x.warehouse_id, x.product_id;
-- RE-FOLD END
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE inventory_return_reports;

ALTER TABLE order_return_problem_items DROP CONSTRAINT order_return_problem_items_return_product_check;
ALTER TABLE order_return_problem_items DROP COLUMN return_product_id;

DROP INDEX inventory_ongoing_returns_take_idx;

ALTER TABLE inventory_ongoing_returns
    DROP COLUMN cod_amount,
    DROP COLUMN lost_at,
    DROP COLUMN user_id,
    DROP COLUMN shop_id;
-- +goose StatementEnd
