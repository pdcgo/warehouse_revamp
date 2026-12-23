-- +goose Up
-- +goose StatementBegin
-- WAREHOUSE TRANSFER IS THE OWNER'S SIXTEEN FIELDS (docs/business/analytic/rpc_provide_decision.md —
-- warehouse-transfer-is-the-owners-sixteen-fields): transfer out created count · amount · transaction · transfer in
-- created count · amount · transaction · transfer out accepted count · amount · transaction · transfer in accepted
-- count · amount · transaction · missing count · amount · broken count · amount — grouped by team, product, warehouse
-- and time; no supplier, no in transit (Assets ▸ Ongoing Stock).
--
-- WAREHOUSE TRANSFER'S REPORT — one row per transfer, Jakarta day, warehouse and product, under the team owning the
-- goods. Out sits under the SENDING warehouse, in under the RECEIVING one (a transfer never goes to its own warehouse,
-- so a row is one side's):
--   out_created_* / in_created_*    the create day: the units the out-leg took, at the price they left with (its
--                                   batch rows); a cancel takes them back on the cancel day — the out-leg's reversal,
--                                   negative (the owner's A: no cancel fields)
--   out_accepted_* / in_accepted_*  the accept day: the good units the in-leg minted at B, at their batches' price (the
--                                   price they left with); a received-count correction moves them on ITS day, signed
--                                   (a-received-count-correction-counts-on-its-own-day)
--   missing_* / broken_*            the receiving side only, the accept day: the door's warehouse_transfer_problem_items
--                                   rows, priced from the layers they came off; a correction moves missing against
--                                   accepted on its day
-- and its MARKS — the transaction counts: out_created / in_created +1 on the create day and −1 on the cancel day,
-- out_accepted / in_accepted +1 on the accept day, each on every product row the act touched. The metric counts the
-- SIGN of a transfer's marks in a row (a transaction once in each row it touches). A transfer set lost writes nothing.
-- Written by the create, the cancel, the accept and a received-count correction, each in its own stock transaction
-- under the transfer row's lock (inventory_v1/transfer_metric_fold.go).
CREATE TABLE inventory_transfer_reports (
    day                DATE             NOT NULL,
    transfer_id        BIGINT           NOT NULL CHECK (transfer_id > 0),
    warehouse_id       BIGINT           NOT NULL CHECK (warehouse_id > 0),
    product_id         BIGINT           NOT NULL CHECK (product_id > 0),
    team_id            BIGINT           NOT NULL DEFAULT 0,
    out_created_count  BIGINT           NOT NULL DEFAULT 0,
    out_created_value  DOUBLE PRECISION NOT NULL DEFAULT 0,
    in_created_count   BIGINT           NOT NULL DEFAULT 0,
    in_created_value   DOUBLE PRECISION NOT NULL DEFAULT 0,
    out_accepted_count BIGINT           NOT NULL DEFAULT 0,
    out_accepted_value DOUBLE PRECISION NOT NULL DEFAULT 0,
    in_accepted_count  BIGINT           NOT NULL DEFAULT 0,
    in_accepted_value  DOUBLE PRECISION NOT NULL DEFAULT 0,
    missing_count      BIGINT           NOT NULL DEFAULT 0,
    missing_value      DOUBLE PRECISION NOT NULL DEFAULT 0,
    broken_count       BIGINT           NOT NULL DEFAULT 0,
    broken_value       DOUBLE PRECISION NOT NULL DEFAULT 0,
    -- The marks: signed for created (a cancel takes its transaction back), never negative for accepted.
    out_created        BIGINT           NOT NULL DEFAULT 0,
    in_created         BIGINT           NOT NULL DEFAULT 0,
    out_accepted       BIGINT           NOT NULL DEFAULT 0 CHECK (out_accepted >= 0),
    in_accepted        BIGINT           NOT NULL DEFAULT 0 CHECK (in_accepted >= 0),
    last_updated       TIMESTAMPTZ      NOT NULL DEFAULT NOW(),

    PRIMARY KEY (day, transfer_id, warehouse_id, product_id)
);

-- The metric's read: the window, narrowed to a team or a warehouse (the reader); root reads the window (the key's day).
CREATE INDEX inventory_transfer_reports_team_day_idx ON inventory_transfer_reports (team_id, day);
CREATE INDEX inventory_transfer_reports_warehouse_day_idx ON inventory_transfer_reports (warehouse_id, day);

-- THE RE-FOLD — every transfer's rows rebuilt from what inventory holds (revamp is undeployed: its rows are dev data,
-- the card's "re-fold from existing rows"). Each act on its own day, as the writes stamp it: the out-leg's batch rows
-- on theirs (the take on the create day, a cancel's reversal on the cancel day — the stock transaction's clock stamps
-- each), the accept on `accepted_at` (the same clock), a correction's batch rows on theirs. Money is the exact double
-- (the-backend-never-rounds-money), each figure summed as the writes sum it. From here on every write keeps the rows
-- (transfer_metric_fold.go) — the same figures (transfer_metric_refold_migration_test.go).
-- +goose StatementEnd
-- +goose StatementBegin
-- RE-FOLD BEGIN
DELETE FROM inventory_transfer_reports;

INSERT INTO inventory_transfer_reports
    (day, transfer_id, warehouse_id, product_id, team_id,
     out_created_count, out_created_value, in_created_count, in_created_value,
     out_accepted_count, out_accepted_value, in_accepted_count, in_accepted_value,
     missing_count, missing_value, broken_count, broken_value,
     out_created, in_created, out_accepted, in_accepted)
WITH created AS (
    -- the out-leg's rows per day and product: the take (units out, mark +1), a cancel's reversal (units back, mark −1)
    SELECT t.id AS transfer_id, t.team_id, t.from_warehouse_id, t.to_warehouse_id,
           (l.created_at AT TIME ZONE 'Asia/Jakarta')::date AS day, b.product_id,
           -SUM(l.change_count) AS units, -SUM(l.change_valuation) AS value,
           (BOOL_OR(l.change_count < 0))::int - (BOOL_OR(l.change_count > 0))::int AS mark
    FROM warehouse_transfers t
    JOIN batch_logs l ON l.transaction_id = t.outbound_transaction_id
    JOIN batches b ON b.id = l.batch_id
    WHERE t.outbound_transaction_id IS NOT NULL
    GROUP BY t.id, t.team_id, t.from_warehouse_id, t.to_warehouse_id, 5, b.product_id
),
accepted AS (
    -- the accept, every line: the good units the in-leg minted at B, the door's missing and broken
    SELECT t.id AS transfer_id, t.team_id, t.from_warehouse_id, t.to_warehouse_id,
           (t.accepted_at AT TIME ZONE 'Asia/Jakarta')::date AS day, i.product_id,
           COALESCE(g.units, 0) AS good, COALESCE(g.value, 0) AS good_value,
           COALESCE(p.missing, 0) AS missing, COALESCE(p.missing_value, 0) AS missing_value,
           COALESCE(p.broken, 0) AS broken, COALESCE(p.broken_value, 0) AS broken_value
    FROM warehouse_transfers t
    JOIN warehouse_transfer_items i ON i.transfer_id = t.id
    LEFT JOIN (
        SELECT l.transaction_id, b.product_id, SUM(l.change_count) AS units, SUM(l.change_valuation) AS value
        FROM batch_logs l
        JOIN batches b ON b.id = l.batch_id
        WHERE l.transaction_id IN (SELECT inbound_transaction_id FROM warehouse_transfers WHERE inbound_transaction_id IS NOT NULL)
        GROUP BY l.transaction_id, b.product_id
    ) g ON g.transaction_id = t.inbound_transaction_id AND g.product_id = i.product_id
    LEFT JOIN (
        SELECT transfer_id, product_id,
               SUM(count) FILTER (WHERE problem_type = 'missing') AS missing,
               SUM(total) FILTER (WHERE problem_type = 'missing') AS missing_value,
               SUM(count) FILTER (WHERE problem_type = 'broken') AS broken,
               SUM(total) FILTER (WHERE problem_type = 'broken') AS broken_value
        FROM warehouse_transfer_problem_items
        GROUP BY transfer_id, product_id
    ) p ON p.transfer_id = t.id AND p.product_id = i.product_id
    WHERE t.inbound_transaction_id IS NOT NULL AND t.accepted_at IS NOT NULL
),
corrected AS (
    -- a received-count correction's batch rows per day and product: + more good (missing less), − fewer good
    SELECT t.id AS transfer_id, t.team_id, t.from_warehouse_id, t.to_warehouse_id,
           (l.created_at AT TIME ZONE 'Asia/Jakarta')::date AS day, b.product_id,
           SUM(l.change_count) AS units, SUM(l.change_valuation) AS value
    FROM (SELECT DISTINCT transfer_id, transaction_id FROM warehouse_transfer_count_corrections) c
    JOIN warehouse_transfers t ON t.id = c.transfer_id
    JOIN batch_logs l ON l.transaction_id = c.transaction_id
    JOIN batches b ON b.id = l.batch_id
    GROUP BY t.id, t.team_id, t.from_warehouse_id, t.to_warehouse_id, 5, b.product_id
),
facts AS (
    -- out created, under the sender
    SELECT c.day, c.transfer_id, c.from_warehouse_id AS warehouse_id, c.product_id, c.team_id,
           c.units AS out_created_count, c.value AS out_created_value, 0::bigint AS in_created_count,
           0::float8 AS in_created_value, 0::bigint AS out_accepted_count, 0::float8 AS out_accepted_value,
           0::bigint AS in_accepted_count, 0::float8 AS in_accepted_value, 0::bigint AS missing_count,
           0::float8 AS missing_value, 0::bigint AS broken_count, 0::float8 AS broken_value,
           c.mark AS out_created, 0 AS in_created, 0 AS out_accepted, 0 AS in_accepted
    FROM created c
    UNION ALL
    -- in created, under the receiver
    SELECT c.day, c.transfer_id, c.to_warehouse_id, c.product_id, c.team_id,
           0, 0, c.units, c.value, 0, 0, 0, 0, 0, 0, 0, 0, 0, c.mark, 0, 0
    FROM created c
    UNION ALL
    -- out accepted, under the sender
    SELECT a.day, a.transfer_id, a.from_warehouse_id, a.product_id, a.team_id,
           0, 0, 0, 0, a.good, a.good_value, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0
    FROM accepted a
    UNION ALL
    -- in accepted and the door's missing and broken, under the receiver
    SELECT a.day, a.transfer_id, a.to_warehouse_id, a.product_id, a.team_id,
           0, 0, 0, 0, 0, 0, a.good, a.good_value, a.missing, a.missing_value, a.broken, a.broken_value, 0, 0, 0, 1
    FROM accepted a
    UNION ALL
    -- a correction: accepted under the sender
    SELECT r.day, r.transfer_id, r.from_warehouse_id, r.product_id, r.team_id,
           0, 0, 0, 0, r.units, r.value, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0
    FROM corrected r
    UNION ALL
    -- a correction: accepted against missing under the receiver
    SELECT r.day, r.transfer_id, r.to_warehouse_id, r.product_id, r.team_id,
           0, 0, 0, 0, 0, 0, r.units, r.value, -r.units, -r.value, 0, 0, 0, 0, 0, 0
    FROM corrected r
)
SELECT x.day, x.transfer_id, x.warehouse_id, x.product_id, MAX(x.team_id),
       SUM(x.out_created_count), SUM(x.out_created_value), SUM(x.in_created_count), SUM(x.in_created_value),
       SUM(x.out_accepted_count), SUM(x.out_accepted_value), SUM(x.in_accepted_count), SUM(x.in_accepted_value),
       SUM(x.missing_count), SUM(x.missing_value), SUM(x.broken_count), SUM(x.broken_value),
       SUM(x.out_created), SUM(x.in_created), SUM(x.out_accepted), SUM(x.in_accepted)
FROM facts x
GROUP BY x.day, x.transfer_id, x.warehouse_id, x.product_id;
-- RE-FOLD END
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE inventory_transfer_reports;
-- +goose StatementEnd
