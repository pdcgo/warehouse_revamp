-- +goose Up
-- +goose StatementBegin

-- cari-resi-memakai-indeks-trigram (business/stock_thoni/context_decision.md): RestockList's search is
-- `lower(receipt) LIKE '%term%' OR lower(order_id) LIKE '%term%'`. No b-tree serves an infix match, so every search read
-- every restock in the team's scope. Measured 2026-11-13 on 500k rows: a team with 50k restocks 45 ms -> 0.6 ms, a warehouse
-- with 200k 150 ms -> 0.7 ms; a term matching nearly everything falls back to the scope index, no slower than before.
-- The expressions match the query's exactly, or the planner cannot use the index.
--
-- Built now, while the table is small: a plain CREATE INDEX blocks inserts while it builds (~10 s at 500k rows), and
-- adding it later would need CREATE INDEX CONCURRENTLY outside goose's transaction.
--
-- pg_trgm is a TRUSTED extension (Postgres 13+), so the migrating role needs no superuser. IF NOT EXISTS: an extension is
-- the database's, not this service's, and another service may have created it first.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX stock_transactions_receipt_order_trgm
    ON stock_transactions USING gin (lower(receipt) gin_trgm_ops, lower(order_id) gin_trgm_ops);

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
-- The extension stays: it is the database's, and another service's index may use it.
DROP INDEX IF EXISTS stock_transactions_receipt_order_trgm;
-- +goose StatementEnd
