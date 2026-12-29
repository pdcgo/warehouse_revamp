-- +goose Up
-- +goose StatementBegin

-- A WAREHOUSE'S PRODUCT LIST IS ITS LINKS (a-warehouses-product-list-is-its-links, docs/business/inventory/
-- context_decision.md, backlog #563). The warehouse's Produk list reads `warehouse_products` now — every product linked
-- to the warehouse, at 0 too — no longer the batch ledger's distinct products. Links were only ever written by a
-- restock's create and edit (#142), a transfer's create and a return's accept, so a product held here before those
-- writers existed (or brought in another way) may have a batch and no link.
--
-- So that every product listed today stays listed, every (warehouse, product) a batch names gets its link, its owner the
-- batch's `team_id` — a batch carries its product's owner (a-batch-carries-its-owner), and a product has one owner
-- (the-warehouse-link-names-its-owner-team); were two teams' batches ever to name one product, the oldest batch's team is
-- taken. A link already stored stays exactly as it is, its owner included (ON CONFLICT DO NOTHING on
-- warehouse_products_unique). Every batch's `team_id` is > 0 (its CHECK), so `owner_team_id`'s CHECK holds.
--
-- revamp is not in production: only dev and e2e rows are filled.
INSERT INTO warehouse_products (warehouse_id, product_id, owner_team_id)
SELECT DISTINCT ON (b.warehouse_id, b.product_id) b.warehouse_id, b.product_id, b.team_id
FROM batches b
ORDER BY b.warehouse_id, b.product_id, b.id
ON CONFLICT (warehouse_id, product_id) DO NOTHING;

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
-- The links stay: one written here cannot be told from one a restock wrote, and nothing unlinks by itself
-- (a-warehouses-product-list-is-its-links).
SELECT 1;
-- +goose StatementEnd
