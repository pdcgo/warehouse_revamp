-- +goose Up
-- +goose StatementBegin
-- THE EXTENSION'S TIKTOK SYNC (docs/business/settlement/settlement_importer_decision.md#the-extension-syncs-tiktok-statement-transactions):
-- "SYNCED ALREADY" for the TikTok rows on the panel's screen — TiktokStatementSyncState asks, once per call, which of up
-- to 200 keys (tiktok:statement:<statement_detail_id>) a sync of the shop posted. The same partial index 00006 gave the
-- Shopee wallet's keys, over the TikTok sync's own sheet ('Transaksi', Seller Center's page they are read from): a
-- file's lines and Shopee's synced lines never enter it. Its predicate is repeated as a LITERAL in the read
-- (syncedKeys), or a generic plan cannot prove it applies. Lines are written once and never updated, so only a TikTok
-- sync pays one small index insert per line.
CREATE INDEX uploaded_file_lines_tiktok_statement_key_idx ON uploaded_file_lines (unique_id) WHERE sheet = 'Transaksi';
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP INDEX IF EXISTS uploaded_file_lines_tiktok_statement_key_idx;
-- +goose StatementEnd
