-- +goose Up
-- +goose StatementBegin
-- THE RESTOCK METRIC IS THE OWNER'S FOURTEEN FIELDS (docs/business/analytic/rpc_provide_decision.md —
-- the-restock-metric-is-the-owners-fourteen-fields): created count · amount · transaction · accepted count · amount ·
-- COD · transaction · missing count · amount · broken count · amount · cancel count · amount · transaction.
--
-- 1. THE DOOR REPORT (00042, widened by 00056) gains what the restock's door and cancel now carry, and loses lost on the
--    way (the owner's B — a restock lost on the way is in no field):
--      broken_value / missing_value  the accept day (a correction's day for missing, signed): the units' share of the
--                                    restock's total — the goods plus the shipping its team paid, spread over the units
--                                    ORDERED as the landed price spreads it; never the courier's COD. A return's door
--                                    carries none yet.
--      cancel_count / cancel_value   the cancel day: every line's units and its share of the total. ≥ 0.
--    ordered_count / ordered_value read CREATED: the create day, an edit's difference on the edit day — and a cancel no
--    longer takes them back (the owner's A).
ALTER TABLE inventory_door_daily_reports DROP CONSTRAINT inventory_door_daily_reports_restock_only_check;

ALTER TABLE inventory_door_daily_reports
    DROP COLUMN lost_count,
    DROP COLUMN lost_value,
    ADD COLUMN broken_value  DOUBLE PRECISION NOT NULL DEFAULT 0,
    ADD COLUMN missing_value DOUBLE PRECISION NOT NULL DEFAULT 0,
    ADD COLUMN cancel_count  BIGINT           NOT NULL DEFAULT 0,
    ADD COLUMN cancel_value  DOUBLE PRECISION NOT NULL DEFAULT 0;

ALTER TABLE inventory_door_daily_reports ADD CONSTRAINT inventory_door_daily_reports_restock_only_check CHECK (
    source = 'restock'
    OR (ordered_count = 0 AND ordered_value = 0 AND cancel_count = 0 AND cancel_value = 0 AND cod_amount = 0));

ALTER TABLE inventory_door_daily_reports ADD CONSTRAINT inventory_door_daily_reports_cancel_count_check CHECK (cancel_count >= 0);

-- 2. A RESTOCK'S TRANSACTIONS (inventory_ledgers/metric_transactions.go). A count of restocks cannot ride the door
--    report — one restock lands in a row per product and supplier there — so each write that makes or moves a
--    transaction keeps a MARK per restock and key it touches: created +1 on the create day (a warehouse change −1 under
--    the old warehouse and +1 under the new, on the edit day), accepted +1 on the accept day, cancelled +1 on the cancel
--    day. The metric counts each restock once in each row it touches — the sign of its marks' sum there. Written by the
--    stock transaction as its last statements, after the door rows (keys sorted). `source` leaves room for a return's
--    or a transfer's own transactions later; `ref_id` is the restock.
CREATE TABLE inventory_metric_transactions (
    day          DATE        NOT NULL,
    source       TEXT        NOT NULL CHECK (source IN ('restock')),
    ref_id       BIGINT      NOT NULL CHECK (ref_id > 0),
    warehouse_id BIGINT      NOT NULL CHECK (warehouse_id > 0),
    team_id      BIGINT      NOT NULL CHECK (team_id > 0),
    product_id   BIGINT      NOT NULL CHECK (product_id > 0),
    supplier_id  BIGINT      NOT NULL DEFAULT 0 CHECK (supplier_id >= 0),
    created      BIGINT      NOT NULL DEFAULT 0,
    accepted     BIGINT      NOT NULL DEFAULT 0 CHECK (accepted >= 0),
    cancelled    BIGINT      NOT NULL DEFAULT 0 CHECK (cancelled >= 0),
    last_updated TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    PRIMARY KEY (day, source, ref_id, warehouse_id, team_id, product_id, supplier_id)
);

-- The metric's read is the door report's: the window, narrowed to a team or a warehouse (the reader).
CREATE INDEX inventory_metric_transactions_team_day_idx ON inventory_metric_transactions (team_id, day);
CREATE INDEX inventory_metric_transactions_warehouse_day_idx ON inventory_metric_transactions (warehouse_id, day);
-- A warehouse change reads where the restock's created transaction sits now.
CREATE INDEX inventory_metric_transactions_ref_idx ON inventory_metric_transactions (source, ref_id);

-- 3. THE RE-FOLD — the restock rows of both reports rebuilt from the restocks themselves (revamp is undeployed: its rows
--    are dev data, the-restock-metric-is-the-owners-fourteen-fields' "re-fold the report rows from the restocks"). Each
--    restock as it stands now: created on its create day (its lines and warehouse as they are — an earlier edit's
--    difference and a warehouse change land on the create day, not their own), cancelled on its cancel day, the door's
--    broken and missing (the accept's problem rows) with their amounts and the courier's COD on the accept day, each
--    received-count correction's missing on its own day; the marks the same way. From here on every write keeps them
--    on their own days. Money is the exact double (the-backend-never-rounds-money), each line's share computed as the
--    writes compute it: goods + shipping × the line's units ÷ every unit ordered.
DELETE FROM inventory_door_daily_reports WHERE source = 'restock';

CREATE TEMPORARY TABLE restock_refold_lines ON COMMIT DROP AS
SELECT r.id AS restock_id, r.warehouse_id, r.team_id, i.id AS item_id, i.product_id,
       COALESCE(i.supplier_id, 0) AS supplier_id, i.count,
       i.total + CASE WHEN u.units > 0
                      THEN r.shipment_cost * i.count::float8 / u.units::float8
                      ELSE 0 END AS share,
       u.units, r.warehouse_additional_cost AS cod,
       (r.created_at AT TIME ZONE 'Asia/Jakarta')::date AS created_day,
       (r.accepted_at AT TIME ZONE 'Asia/Jakarta')::date AS accepted_day,
       (r.cancelled_at AT TIME ZONE 'Asia/Jakarta')::date AS cancelled_day
FROM restocks r
JOIN restock_items i ON i.restock_id = r.id
JOIN (SELECT restock_id, SUM(count) AS units FROM restock_items GROUP BY restock_id) u ON u.restock_id = r.id
WHERE r.warehouse_id > 0 AND r.team_id > 0 AND i.product_id > 0;

INSERT INTO inventory_door_daily_reports
    (day, warehouse_id, team_id, product_id, supplier_id, source, broken_count, missing_count, broken_value,
     missing_value, ordered_count, ordered_value, cancel_count, cancel_value, cod_amount)
SELECT f.day, f.warehouse_id, f.team_id, f.product_id, f.supplier_id, 'restock',
       SUM(f.broken), SUM(f.missing), SUM(f.broken_value), SUM(f.missing_value),
       SUM(f.ordered), SUM(f.ordered_value), SUM(f.cancel), SUM(f.cancel_value), SUM(f.cod)
FROM (
    -- created, the create day
    SELECT l.created_day AS day, l.warehouse_id, l.team_id, l.product_id, l.supplier_id,
           0::bigint AS broken, 0::bigint AS missing, 0::float8 AS broken_value, 0::float8 AS missing_value,
           l.count AS ordered, l.share AS ordered_value, 0::bigint AS cancel, 0::float8 AS cancel_value,
           0::float8 AS cod
    FROM restock_refold_lines l
    UNION ALL
    -- cancel, the cancel day
    SELECT l.cancelled_day, l.warehouse_id, l.team_id, l.product_id, l.supplier_id,
           0, 0, 0, 0, 0, 0, l.count, l.share, 0
    FROM restock_refold_lines l
    WHERE l.cancelled_day IS NOT NULL
    UNION ALL
    -- the door and the courier's COD, the accept day
    SELECT l.accepted_day, l.warehouse_id, l.team_id, l.product_id, l.supplier_id,
           COALESCE(b.count, 0), COALESCE(m.count, 0),
           CASE WHEN l.count > 0 THEN l.share * COALESCE(b.count, 0)::float8 / l.count::float8 ELSE 0 END,
           CASE WHEN l.count > 0 THEN l.share * COALESCE(m.count, 0)::float8 / l.count::float8 ELSE 0 END,
           0, 0, 0, 0,
           CASE WHEN l.units > 0 AND l.cod > 0 THEN l.cod * l.count::float8 / l.units::float8 ELSE 0 END
    FROM restock_refold_lines l
    LEFT JOIN restock_problem_items b
           ON b.restock_id = l.restock_id AND b.product_id = l.product_id AND b.problem_type = 'broken'
    LEFT JOIN restock_problem_items m
           ON m.restock_id = l.restock_id AND m.product_id = l.product_id AND m.problem_type = 'missing'
    WHERE l.accepted_day IS NOT NULL
    UNION ALL
    -- a received-count correction's missing, its own day, signed
    SELECT (c.created_at AT TIME ZONE 'Asia/Jakarta')::date, c.warehouse_id, c.team_id, l.product_id, l.supplier_id,
           0, c.units_out, 0,
           CASE WHEN l.count > 0 THEN l.share * c.units_out::float8 / l.count::float8 ELSE 0 END,
           0, 0, 0, 0, 0
    FROM restock_count_corrections c
    JOIN restock_refold_lines l ON l.item_id = c.restock_item_id
) f
GROUP BY f.day, f.warehouse_id, f.team_id, f.product_id, f.supplier_id
HAVING SUM(f.broken) <> 0 OR SUM(f.missing) <> 0 OR SUM(f.ordered) <> 0 OR SUM(f.cancel) <> 0
    OR abs(SUM(f.ordered_value)) >= 0.00005 OR abs(SUM(f.cod)) >= 0.00005;

INSERT INTO inventory_metric_transactions
    (day, source, ref_id, warehouse_id, team_id, product_id, supplier_id, created, accepted, cancelled)
SELECT f.day, 'restock', f.restock_id, f.warehouse_id, f.team_id, f.product_id, f.supplier_id,
       SUM(f.created), SUM(f.accepted), SUM(f.cancelled)
FROM (
    SELECT l.created_day AS day, l.restock_id, l.warehouse_id, l.team_id, l.product_id, l.supplier_id,
           1 AS created, 0 AS accepted, 0 AS cancelled
    FROM restock_refold_lines l
    UNION ALL
    SELECT l.accepted_day, l.restock_id, l.warehouse_id, l.team_id, l.product_id, l.supplier_id, 0, 1, 0
    FROM restock_refold_lines l
    WHERE l.accepted_day IS NOT NULL
    UNION ALL
    SELECT l.cancelled_day, l.restock_id, l.warehouse_id, l.team_id, l.product_id, l.supplier_id, 0, 0, 1
    FROM restock_refold_lines l
    WHERE l.cancelled_day IS NOT NULL
) f
GROUP BY f.day, f.restock_id, f.warehouse_id, f.team_id, f.product_id, f.supplier_id;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
-- The rows re-folded by the Up stay as they are (dev data); lost on the way comes back empty, as 00056 began it.
DROP TABLE inventory_metric_transactions;

ALTER TABLE inventory_door_daily_reports DROP CONSTRAINT inventory_door_daily_reports_cancel_count_check;
ALTER TABLE inventory_door_daily_reports DROP CONSTRAINT inventory_door_daily_reports_restock_only_check;

ALTER TABLE inventory_door_daily_reports
    DROP COLUMN cancel_value,
    DROP COLUMN cancel_count,
    DROP COLUMN missing_value,
    DROP COLUMN broken_value,
    ADD COLUMN lost_count BIGINT           NOT NULL DEFAULT 0,
    ADD COLUMN lost_value DOUBLE PRECISION NOT NULL DEFAULT 0;

ALTER TABLE inventory_door_daily_reports ADD CONSTRAINT inventory_door_daily_reports_restock_only_check CHECK (
    source = 'restock'
    OR (ordered_count = 0 AND ordered_value = 0 AND lost_count = 0 AND lost_value = 0 AND cod_amount = 0));
-- +goose StatementEnd
