-- +goose Up
-- +goose StatementBegin
-- A RETURN NO LONGER WRITES THE DOOR REPORT (audits/services/inventory_service/performances/MetricData.md finding 7,
-- owner A 2026-12-23; #547). A return's accept added its broken and missing to inventory_door_daily_reports under
-- `source = 'return'` for Analytic's old Returned stock. Return Stock reads its own report since 00073
-- (inventory_return_reports — return-stock-is-the-owners-fourteen-fields) and Restock reads `source = 'restock'` only,
-- so nothing read those rows. The accept stops writing them (inventory_mutations/post_return.go), the rows written so
-- far go (revamp is undeployed: they are dev data), and the door report holds a restock's door alone: `source` is
-- 'restock' only (00042 let 'return' in too). The column stays in the key, as inventory_metric_transactions' does
-- (00072). 00072's restock_only_check stays as it is: with one source it holds on every row, and 00072's Down still
-- finds it.
-- The return's own door table, order_return_problem_items, is untouched: the accept still writes its broken and
-- missing there.
DELETE FROM inventory_door_daily_reports WHERE source = 'return';

ALTER TABLE inventory_door_daily_reports DROP CONSTRAINT inventory_door_daily_reports_source_check;
ALTER TABLE inventory_door_daily_reports ADD CONSTRAINT inventory_door_daily_reports_source_check CHECK (
    source IN ('restock'));
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
-- The rows the Up deleted stay gone (dev data); a return's source is let in again.
ALTER TABLE inventory_door_daily_reports DROP CONSTRAINT inventory_door_daily_reports_source_check;
ALTER TABLE inventory_door_daily_reports ADD CONSTRAINT inventory_door_daily_reports_source_check CHECK (
    source IN ('restock', 'return'));
-- +goose StatementEnd
