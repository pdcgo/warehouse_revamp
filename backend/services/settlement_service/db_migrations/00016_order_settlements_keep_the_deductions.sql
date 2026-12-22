-- +goose Up
-- +goose StatementBegin
-- THE ACCOUNT KEEPS ITS CREATE DEDUCTIONS' SUM (an-order-carries-its-marketplace-deductions — #497's rework). Each
-- `deduction` row is part of the order's ESTIMATE: it moves `last_balance` and never `initial_total`, so "what reached
-- us" read as `last_balance + initial_total` counted the deductions as received (Dana cair 88.000 read as 100.000).
-- `deduction_total` is their live sum in the MARKETPLACE's sign — the inverse of the rows, as `initial_total` is —
-- so what reached us is `last_balance + initial_total + deduction_total` in one row's read, the list's sort included.
--
-- EXISTING ROWS are filled from the log (dev and e2e data only — nothing is in production): −Σ change of each order's
-- `deduction` rows, the same formula the post keeps. An order with none stays 0, which is exact.
ALTER TABLE order_settlements
    ADD COLUMN deduction_total double precision NOT NULL DEFAULT 0;

UPDATE order_settlements o
SET deduction_total = d.total
FROM (
    -- `0 - SUM`, never `-SUM`: an order whose deductions were all reversed sums to 0, and Postgres keeps the sign of a
    -- negated zero (−0) — the post's own running figure ends on +0.
    SELECT order_id, 0 - SUM(change) AS total
    FROM settlement_logs
    WHERE settlement_type = 'deduction'
      AND order_id IS NOT NULL
    GROUP BY order_id
) d
WHERE o.order_id = d.order_id;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
ALTER TABLE order_settlements
    DROP COLUMN deduction_total;
-- +goose StatementEnd
