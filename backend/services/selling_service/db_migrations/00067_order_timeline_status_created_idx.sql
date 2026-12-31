-- +goose Up
-- +goose StatementBegin
-- THE STATUS-DATE WINDOW'S INDEX (audits/services/selling_service/performances/OrderList.md finding 5, backlog #579 —
-- the owner's A, 2026-12-31): the order list's and OrderStat's seven status dates (the-order-list-filters-by-seven-dates,
-- the-warehouse-lists-date-has-a-type-per-status) narrow to the orders whose FIRST timeline row into a status falls in
-- the window (selling_v1.dateEnteredWindow: `tl.status = ? AND tl.created_at BETWEEN …`). The table's only index starts
-- with order_id, so without this every such window read every team's whole timeline to find one week.
--
-- One b-tree on two narrow columns, written once per timeline row (every move and every note). A note row has
-- `status = ''` and lands in one '' bucket no window reads. Plain CREATE INDEX, as every index migration here: revamp
-- is not deployed, so nothing holds the table while it builds. The write cost, measured before it shipped, is in
-- order_timeline_status_index_perf_test.go and the audit's finding 5.
CREATE INDEX order_timeline_logs_status_created_idx ON order_timeline_logs (status, created_at);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP INDEX IF EXISTS order_timeline_logs_status_created_idx;
-- +goose StatementEnd
