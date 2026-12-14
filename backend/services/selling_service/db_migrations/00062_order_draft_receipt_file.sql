-- +goose Up
-- A DRAFT CARRIES THE LABEL FILE (docs/technical/frontend/san_warehouse_extension_decision.md#the-panel-uploads-the-label-file,
-- owner A, 2026-12-09): the courier's label the side panel uploaded beside the resi (00061), so the order form opened
-- from the draft starts its File resi with it. The order's own shape (00010, orders.receipt_document_id and its two
-- labels): a document_service id plus a SNAPSHOT of what it was called and what kind of file it is, so a draft names
-- its file without calling another service. '' is none — every draft before this has none, so the default is already
-- true to them.
--
-- No FK and no check of the id (HARD RULE 3; OrderCreate does not check an order's either). No index: nothing reads
-- drafts by their file.
ALTER TABLE order_drafts
    ADD COLUMN receipt_document_id TEXT NOT NULL DEFAULT '',
    ADD COLUMN receipt_filename    TEXT NOT NULL DEFAULT '',
    ADD COLUMN receipt_mime_type   TEXT NOT NULL DEFAULT '';

-- +goose Down
ALTER TABLE order_drafts
    DROP COLUMN receipt_document_id,
    DROP COLUMN receipt_filename,
    DROP COLUMN receipt_mime_type;
