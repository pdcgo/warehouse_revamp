-- +goose Up
-- +goose StatementBegin
-- THE DRAFTS LIST'S SEARCH INDEXES (the-drafts-list-searches-and-filters-by-shop; measured in
-- audits/services/selling_service/performances/OrderDraftList.md): OrderDraftList's search is `ILIKE '%term%'` over the
-- draft's marketplace order number, buyer username and resi (`order_drafts`), the buyer's name and phone (the draft's one
-- `order_draft_addresses` row) and the product titles on its lines (`order_draft_items`). No b-tree serves an infix
-- match, so without these every search reads every one of the caller's drafts, their address rows and all their lines.
-- A GIN trigram index per table serves its ILIKEs, the order search's own indexes (00048) for the drafts.
--
-- pg_trgm is a TRUSTED extension (Postgres 13+), so the migrating role needs no superuser. IF NOT EXISTS: an extension is
-- the database's, not this service's — 00048 created it already on any database migrated this far.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX order_drafts_search_trgm_idx
    ON order_drafts USING gin (external_id gin_trgm_ops, buyer_username gin_trgm_ops, receipt_code gin_trgm_ops);

CREATE INDEX order_draft_addresses_customer_trgm_idx
    ON order_draft_addresses USING gin (customer_name gin_trgm_ops, customer_phone gin_trgm_ops);

CREATE INDEX order_draft_items_name_trgm_idx
    ON order_draft_items USING gin (external_name gin_trgm_ops);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
-- The extension stays: it is the database's, and the order search's indexes (00048) use it.
DROP INDEX IF EXISTS order_draft_items_name_trgm_idx;
DROP INDEX IF EXISTS order_draft_addresses_customer_trgm_idx;
DROP INDEX IF EXISTS order_drafts_search_trgm_idx;
-- +goose StatementEnd
