-- +goose Up
-- +goose StatementBegin

-- model.md (2026-11-13): a restock may carry a photo of its receipt, and a line may name the supplier's store it was
-- bought from. Both optional — NULL means no photo / bought offline.
--
-- receipt_image_url holds the PRIVATE document_service id the screen uploaded (a link is minted on click), not a URL.
ALTER TABLE stock_transactions ADD COLUMN receipt_image_url TEXT;

-- Must be a store of the line's supplier_id — checked against supplier_service at create, so no foreign key here.
ALTER TABLE stock_transaction_items ADD COLUMN supplier_channel_id BIGINT;

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
ALTER TABLE stock_transaction_items DROP COLUMN supplier_channel_id;
ALTER TABLE stock_transactions DROP COLUMN receipt_image_url;
-- +goose StatementEnd
