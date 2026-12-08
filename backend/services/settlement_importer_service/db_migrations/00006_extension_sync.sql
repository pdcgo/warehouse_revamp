-- +goose Up
-- +goose StatementBegin
-- THE EXTENSION'S SYNC (docs/business/settlement/settlement_importer_decision.md#the-extension-syncs-shopee-wallet-transactions):
-- a CS posts Shopee wallet transactions from the extension, one by one, under Shopee's own transaction id. Each call is
-- KEPT LIKE AN UPLOAD — an uploaded_files row of kind 'extension', its lines with their outcomes — so the import pages
-- show it and the panel's state read answers "synced" from these tables (settlement has no lookup by unique id).
--
-- An extension row stores no document: its document_id and content_sha256 are '' — the empty value the file page already
-- reads as "no original to download" — so neither column changes.
ALTER TABLE uploaded_files ADD COLUMN kind TEXT NOT NULL DEFAULT 'file';
ALTER TABLE uploaded_files ADD CONSTRAINT uploaded_files_kind_check CHECK (kind IN ('file', 'extension'));

-- THE MOMENT a line happened — the statement's "Tanggal Transaksi", a wallet transaction's create_time. occurred_on keeps
-- its Jakarta day; this is what the two sources' DATE LINE compares, to the second: a transaction at or before the shop's
-- newest Shopee FILE line cannot be synced, and a file row at or after the shop's earliest synced transaction is skipped.
ALTER TABLE uploaded_file_lines ADD COLUMN occurred_at TIMESTAMPTZ;

-- ⚠ A LINE WRITTEN BEFORE THIS has only its day. It gets the END of that Jakarta day, 23:59:59 WIB — the latest it can
-- have happened — so the file line it draws is never earlier than the truth: a wallet transaction later that day reads
-- "before the file line" and comes in by file, rather than being posted a second time under another key.
UPDATE uploaded_file_lines
SET occurred_at = ((occurred_on + 1)::timestamp - interval '7 hours 1 second') AT TIME ZONE 'UTC'
WHERE occurred_on IS NOT NULL AND occurred_at IS NULL;

-- THE DATE LINE's two reads — the newest moment of a shop's FILE lines, the earliest of its SYNCED lines — are one probe
-- per upload of the shop (a LATERAL ... ORDER BY occurred_at LIMIT 1), over only the lines that posted or were already
-- there. Lines are written once and never updated, so the partial predicate costs no update.
CREATE INDEX uploaded_file_lines_file_at_idx ON uploaded_file_lines (uploaded_file_id, occurred_at)
    WHERE outcome IN ('posted', 'existing') AND occurred_at IS NOT NULL;

-- "SYNCED ALREADY" — the panel's rows by key, among synced lines only (sheet 'Saldo Saya', the wallet page they are read
-- from). A file's lines never enter it.
CREATE INDEX uploaded_file_lines_wallet_key_idx ON uploaded_file_lines (unique_id) WHERE sheet = 'Saldo Saya';
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP INDEX IF EXISTS uploaded_file_lines_wallet_key_idx;
DROP INDEX IF EXISTS uploaded_file_lines_file_at_idx;
ALTER TABLE uploaded_file_lines DROP COLUMN occurred_at;
ALTER TABLE uploaded_files DROP CONSTRAINT uploaded_files_kind_check;
ALTER TABLE uploaded_files DROP COLUMN kind;
-- +goose StatementEnd
